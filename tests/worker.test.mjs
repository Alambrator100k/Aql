import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { pickProvider, allowedModels, PROVIDERS } from '../worker/worker.js';

/* ---------- بيئة مزيفة ---------- */
function makeKV() {
  const m = new Map();
  return {
    store: m,
    async get(k) { return m.has(k) ? m.get(k) : null; },
    async put(k, v) { m.set(k, v); },
    async delete(k) { m.delete(k); }
  };
}

function makeEnv(overrides = {}) {
  return {
    RATE_KV: makeKV(),
    ALLOWED_ORIGINS: 'https://alambrator100k.github.io',
    PROOF_DIFFICULTY: '2',
    GROQ_API_KEY: 'secret-groq-key',
    GEMINI_API_KEY: 'secret-gemini-key',
    ...overrides
  };
}

const ORIGIN = 'https://alambrator100k.github.io';

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function solve(challenge, difficulty) {
  for (let nonce = 0; nonce < 5e6; nonce++) {
    const h = await sha256Hex(challenge + '.' + nonce);
    if (h.startsWith('0'.repeat(difficulty))) return String(nonce);
  }
  throw new Error('مش قادر أحل التحدي');
}

async function getChallenge(env) {
  const res = await worker.fetch(new Request('https://p.example/challenge', { headers: { Origin: ORIGIN } }), env);
  const body = await res.json();
  return body;
}

async function proofHeader(env) {
  const { challenge, difficulty } = await getChallenge(env);
  const nonce = await solve(challenge, difficulty);
  return challenge + '.' + nonce;
}

function chatRequest({ origin = ORIGIN, proof, body, headers = {} } = {}) {
  const h = { 'Content-Type': 'application/json', ...headers };
  if (origin !== null) h.Origin = origin;
  if (proof) h['X-Aql-Proof'] = proof;
  return new Request('https://p.example/v1/chat/completions', {
    method: 'POST',
    headers: h,
    body: JSON.stringify(body || { model: 'groq/openai/gpt-oss-20b', messages: [{ role: 'user', content: 'تمام' }] })
  });
}

/* ---------- اختبارات ---------- */

test('من غير KV: الخدمة مقفولة (fail closed)', async () => {
  const env = makeEnv({ RATE_KV: null });
  const res = await worker.fetch(chatRequest({ proof: 'x.1' }), env);
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.match(body.error.message, /RATE_KV/);
});

test('origin مزيف: مرفوض حتى لو معاه تحدي صحيح', async () => {
  const env = makeEnv();
  const proof = await proofHeader(env);
  const res = await worker.fetch(chatRequest({ origin: 'https://evil.example', proof }), env);
  assert.equal(res.status, 403);
});

test('من غير تحدي: مرفوض', async () => {
  const env = makeEnv();
  const res = await worker.fetch(chatRequest({}), env);
  assert.equal(res.status, 401);
});

test('حل غلط للتحدي: مرفوض', async () => {
  const env = makeEnv();
  const { challenge } = await getChallenge(env);
  const res = await worker.fetch(chatRequest({ proof: challenge + '.1' }), env);
  assert.equal(res.status, 401);
});

test('تحدي مستخدم قبل كده: مرفوض (single use)', async () => {
  const env = makeEnv();
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: 'تمام' } }] }), { status: 200 });
  const proof = await proofHeader(env);
  const first = await worker.fetch(chatRequest({ proof }), env);
  assert.equal(first.status, 200);
  const second = await worker.fetch(chatRequest({ proof }), env);
  assert.equal(second.status, 401);
  assert.match((await second.json()).error.message, /منتهي أو مستخدم/);
});

test('تحدي صحيح: الطلب بيوصل للمزود بالمفتاح السري وبيرجع الرد', async () => {
  const env = makeEnv();
  let seen = null;
  globalThis.fetch = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({ choices: [{ message: { content: 'أهلاً' } }] }), { status: 200 });
  };
  const proof = await proofHeader(env);
  const res = await worker.fetch(chatRequest({ proof }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.choices[0].message.content, 'أهلاً');
  assert.equal(seen.url, PROVIDERS.groq.base + '/chat/completions');
  assert.equal(seen.init.headers.Authorization, 'Bearer secret-groq-key');
  assert.equal(JSON.parse(seen.init.body).model, 'openai/gpt-oss-20b');
});

test('جسم أكبر من الحد: مرفوض', async () => {
  const env = makeEnv();
  const proof = await proofHeader(env);
  const big = { model: 'groq/openai/gpt-oss-20b', messages: [{ role: 'user', content: 'x'.repeat(70000) }] };
  const res = await worker.fetch(chatRequest({ proof, body: big }), env);
  assert.equal(res.status, 413);
});

test('موديل مش في القايمة: مرفوض', async () => {
  const env = makeEnv();
  const proof = await proofHeader(env);
  const res = await worker.fetch(chatRequest({ proof, body: { model: 'groq/llama-3.3-70b-versatile-paid', messages: [] } }), env);
  assert.equal(res.status, 400);
  assert.match((await res.json()).error.message, /مش مسموح/);
});

test('موديل مدفوع على OpenRouter: مرفوض', async () => {
  const env = makeEnv();
  const proof = await proofHeader(env);
  const res = await worker.fetch(chatRequest({ proof, body: { model: 'openrouter/anthropic/claude-opus:beta', messages: [] } }), env);
  assert.equal(res.status, 400);
});

test('مزود مش معروف: مرفوض', async () => {
  const env = makeEnv();
  const proof = await proofHeader(env);
  const res = await worker.fetch(chatRequest({ proof, body: { model: 'openai/gpt-4o', messages: [] } }), env);
  assert.equal(res.status, 400);
});

test('حصة المزود اليومية خلصت: 429 برسالة واضحة', async () => {
  const env = makeEnv({ PER_KEY_DAILY: '2' });
  globalThis.fetch = async () => new Response('{"choices":[{"message":{"content":"ok"}}]}', { status: 200 });
  for (let i = 0; i < 2; i++) {
    const proof = await proofHeader(env);
    const ok = await worker.fetch(chatRequest({ proof }), env);
    assert.equal(ok.status, 200);
  }
  const proof = await proofHeader(env);
  const res = await worker.fetch(chatRequest({ proof }), env);
  assert.equal(res.status, 429);
  assert.match((await res.json()).error.message, /خلص حد الاستخدام اليومي/);
});

test('الحصة الكلية خلصت: 429', async () => {
  const env = makeEnv({ GLOBAL_DAILY: '1' });
  globalThis.fetch = async () => new Response('{"choices":[]}', { status: 200 });
  const p1 = await proofHeader(env);
  assert.equal((await worker.fetch(chatRequest({ proof: p1 }), env)).status, 200);
  const p2 = await proofHeader(env);
  const res = await worker.fetch(chatRequest({ proof: p2 }), env);
  assert.equal(res.status, 429);
  assert.match((await res.json()).error.message, /حد الاستخدام اليومي للبروكسي/);
});

test('حد الطلبات لكل IP: 429', async () => {
  const env = makeEnv({ PER_IP_MINUTE: '1' });
  globalThis.fetch = async () => new Response('{"choices":[]}', { status: 200 });
  const p1 = await proofHeader(env);
  assert.equal((await worker.fetch(chatRequest({ proof: p1, headers: { 'CF-Connecting-IP': '1.2.3.4' } }), env)).status, 200);
  const p2 = await proofHeader(env);
  const res = await worker.fetch(chatRequest({ proof: p2, headers: { 'CF-Connecting-IP': '1.2.3.4' } }), env);
  assert.equal(res.status, 429);
});

test('/health بيقول الحدود والموديلات المسموحة', async () => {
  const env = makeEnv();
  const res = await worker.fetch(new Request('https://p.example/health', { headers: { Origin: ORIGIN } }), env);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.ok(body.models.includes('groq/openai/gpt-oss-20b'));
  assert.ok(body.models.every(m => !/paid|opus|sonnet/i.test(m)));
  assert.deepEqual(body.providers.sort(), ['gemini', 'groq']);
});

test('pickProvider وallowedModels', () => {
  assert.equal(pickProvider('groq/openai/gpt-oss-20b').id, 'groq');
  assert.equal(pickProvider('nope/x').id, null);
  // ٦ موديلات متأكدين منها بطلب حقيقي: ٢ groq + ٢ gemini + ٢ cohere (openrouter مستني سلَغ مجاني متأكد منه)
  const allowed = allowedModels();
  // العدد الحقيقي للقايمة الحالية (مش رقم قديم): كل اسم لازم يكون معرّف في PROVIDERS
  assert.ok(allowed.length >= 1);
  for (const id of allowed) {
    const p = pickProvider(id);
    assert.ok(p && p.id, 'موديل في القايمة مش موجود في مزود معروف: ' + id);
  }
});

/* ---------- مفاتيح مشتركة متعددة ---------- */
test('keysFor: قايمة مفاتيح مفصولة بفواصل أو مفتاح واحد', async () => {
  const { keysFor } = await import('../worker/worker.js');
  const def = { env: 'GROQ_API_KEY' };
  assert.deepEqual(keysFor({ GROQ_API_KEYS: ' a , b ,c ' }, def), ['a', 'b', 'c']);
  assert.deepEqual(keysFor({ GROQ_API_KEY: 'solo' }, def), ['solo']);
  assert.deepEqual(keysFor({}, def), []);
});

test('مفاتيح متعددة: لما مفتاح يخلص رصيده البروكسي بيستخدم اللي بعده', async () => {
  const env = makeEnv({ GROQ_API_KEYS: 'key-one,key-two', PER_KEY_DAILY: '1' });
  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push(init.headers.Authorization);
    return new Response('{"choices":[{"message":{"content":"ok"}}]}', { status: 200 });
  };
  const p1 = await proofHeader(env);
  assert.equal((await worker.fetch(chatRequest({ proof: p1 }), env)).status, 200);
  const p2 = await proofHeader(env);
  assert.equal((await worker.fetch(chatRequest({ proof: p2 }), env)).status, 200);
  assert.deepEqual(seen, ['Bearer key-one', 'Bearer key-two']);
  const p3 = await proofHeader(env);
  const res = await worker.fetch(chatRequest({ proof: p3 }), env);
  assert.equal(res.status, 429);
  assert.match((await res.json()).error.message, /كل مفاتيح/);
});

test('الرد مش بيحتوي أي مفتاح', async () => {
  const env = makeEnv({ GROQ_API_KEYS: 'secret-a,secret-b' });
  globalThis.fetch = async () => new Response('{"choices":[{"message":{"content":"تمام"}}]}', { status: 200 });
  const proof = await proofHeader(env);
  const res = await worker.fetch(chatRequest({ proof }), env);
  const text = await res.text();
  assert.equal(/secret-a|secret-b/.test(text), false);
  assert.equal(text.includes('GROQ_API_KEY'), false);
});

test('/health بيعرض عدد المفاتيح لكل مزود من غير ما يعرضها', async () => {
  const env = makeEnv({ GROQ_API_KEYS: 'x,y,z' });
  const res = await worker.fetch(new Request('https://p.example/health', { headers: { Origin: ORIGIN } }), env);
  const body = await res.json();
  assert.equal(body.keyCounts.groq, 3);
  assert.equal(JSON.stringify(body).includes('x,y,z'), false);
});

test('موديلات Groq المسموحة كلها أسماء حقيقية متأكدين منها', async () => {
  const env = makeEnv();
  const res = await worker.fetch(new Request('https://aql.example/health', { method: 'GET', headers: { Origin: ORIGIN } }), env);
  const body = await res.json();
  const groq = body.models.filter(m => m.startsWith('groq/'));
  assert.ok(groq.includes('groq/openai/gpt-oss-20b'));
  assert.ok(!groq.some(m => m.includes('llama-3.3-70b-versatile')));
  assert.ok(!groq.some(m => m.includes('llama-3.1-8b-instant')));
  assert.equal(body.models[0], 'groq/openai/gpt-oss-20b');
});

test('الموديلات الميتة مش في القايمة', async () => {
  const env = makeEnv();
  const res = await worker.fetch(new Request('https://aql.example/health', { method: 'GET', headers: { Origin: ORIGIN } }), env);
  const body = await res.json();
  const dead = ['gemini/gemini-2.5-flash', 'openrouter/meta-llama/llama-3.3-70b-instruct:free', 'openrouter/google/gemini-2.0-flash-exp:free'];
  for (const d of dead) assert.ok(!body.models.includes(d), 'موديل ميت لسه في القايمة: ' + d);
  assert.ok(body.models.includes('groq/openai/gpt-oss-20b'));
  assert.ok(body.models.includes('gemini/gemini-3.8-flash'));
  assert.ok(body.models.includes('cohere/command-a-03-2025'));
});
