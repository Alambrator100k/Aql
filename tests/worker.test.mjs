import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { pickProvider, allowedModels, PROVIDERS, scoreFromGradioSse, vtUrlId, verdictFromVtStats, summarizeVtReport, summarizeVtFile, verdictFromVtFileStats } from '../worker/worker.js';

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

/* ---------- فحص الصور المولّدة بالـAI (محركات متعددة) ---------- */
function scanRequest({ proof, body, headers = {} } = {}) {
  const h = { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers };
  if (proof) h['X-Aql-Proof'] = proof;
  return new Request('https://p.example/v1/scan/image', { method: 'POST', headers: h, body: JSON.stringify(body || {}) });
}

const TINY_B64 = Buffer.from('fake-jpeg-bytes-for-tests').toString('base64');
const SE_URL = 'https://api.sightengine.com/1.0/check.json';

// محاكاة الـSpace: رفع → call (event_id) → SSE فيه النسبة
function spaceSse(pct, kind) {
  const head = kind === 'real'
    ? '### Likely real / non-AI (' + pct + '% synthetic probability)'
    : '### Likely AI-generated (' + pct + '%)';
  return 'event: complete\ndata: ' + JSON.stringify([head, { label: 'unknown' }]) + '\n\n';
}

function mockEngines({ se, hf, hfKind = 'ai' }) {
  return async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith(SE_URL)) {
      if (se instanceof Error) throw se;
      if (se && se.status) return new Response(JSON.stringify(se.body), { status: se.status });
      return new Response(JSON.stringify({ status: { status: 'success' }, type: { ai_generated: se } }), { status: 200 });
    }
    if (u === 'https://wiltodelta-ai-image-detector.hf.space/gradio_api/upload') {
      if (hf instanceof Error) throw hf;
      return new Response(JSON.stringify(['/tmp/gradio/abc/image']), { status: 200 });
    }
    if (u === 'https://wiltodelta-ai-image-detector.hf.space/gradio_api/call/classify_image') {
      if (hf && hf.status) return new Response(JSON.stringify(hf.body || {}), { status: hf.status });
      return new Response(JSON.stringify({ event_id: 'ev1' }), { status: 200 });
    }
    if (u.startsWith('https://wiltodelta-ai-image-detector.hf.space/gradio_api/call/classify_image/ev1')) {
      return new Response(spaceSse(Math.round(hf * 1000) / 10, hfKind), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
}

test('من غير مفاتيح Sightengine: هو «مش متاح» والـSpace بيحكم لوحده', async () => {
  const env = makeEnv();
  globalThis.fetch = mockEngines({ hf: 0.91 });
  const res = await worker.fetch(scanRequest({ proof: await proofHeader(env), body: { image_b64: TINY_B64 } }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.engines.find(e => e.name === 'sightengine').verdict, 'مش متاح');
  assert.equal(body.engines.find(e => e.name === 'sightengine').score_pct, null);
  assert.equal(body.engines.find(e => e.name === 'huggingface').score_pct, 91);
  assert.equal(body.engines_responded, 1);
  assert.equal(body.verdict, 'مولّدة بالذكاء الاصطناعي');
});

test('المحركين فشلوا كلهم: الحكم «مش قادر أحكم» ومفيش أرقام ملفّقة', async () => {
  const env = makeEnv({ SIGHTENGINE_USER: 'u', SIGHTENGINE_SECRET: 's' });
  globalThis.fetch = mockEngines({ se: new Error('down'), hf: new Error('space down') });
  const body = await (await worker.fetch(scanRequest({ proof: await proofHeader(env), body: { image_b64: TINY_B64 } }), env)).json();
  assert.equal(body.verdict, 'مش قادر أحكم');
  assert.equal(body.engines_responded, 0);
  assert.deepEqual(body.engines.map(e => e.verdict), ['مش متاح', 'مش متاح']);
  assert.equal(body.engines.every(e => e.score_pct === null), true);
});

test('المحركين متفقين على إنها مولّدة: حكم مجمّع مولّدة', async () => {
  const env = makeEnv({ SIGHTENGINE_USER: 'u', SIGHTENGINE_SECRET: 's', HF_TOKEN: 'hf_x' });
  const seen = [];
  globalThis.fetch = async (url, init) => { seen.push({ url, init }); return mockEngines({ se: 0.9, hf: 0.86 })(url, init); };
  const body = await (await worker.fetch(scanRequest({ proof: await proofHeader(env), body: { image_b64: 'data:image/jpeg;base64,' + TINY_B64 } }), env)).json();
  assert.equal(body.verdict, 'مولّدة بالذكاء الاصطناعي');
  assert.equal(body.engines_responded, 2);
  assert.deepEqual(body.engines.map(e => e.name).sort(), ['huggingface', 'sightengine']);
  assert.equal(body.engines.find(e => e.name === 'sightengine').score_pct, 90);
  assert.equal(body.engines.find(e => e.name === 'huggingface').score_pct, 86);
  assert.equal(body.score_pct, 88);
  assert.match(body.checked_at, /^\d{4}-\d{2}-\d{2}T/);
  const seCall = seen.find(c => String(c.url).startsWith(SE_URL));
  assert.equal(seCall.init.body.get('api_user'), 'u');
  assert.equal(seCall.init.body.get('models'), 'genai');
});

test('صورة حقيقية: المحركين بيقولوا حقيقية', async () => {
  const env = makeEnv({ SIGHTENGINE_USER: 'u', SIGHTENGINE_SECRET: 's', HF_TOKEN: 'hf_x' });
  globalThis.fetch = mockEngines({ se: 0.04, hf: 0.1, hfKind: 'real' });
  const body = await (await worker.fetch(scanRequest({ proof: await proofHeader(env), body: { image_b64: TINY_B64 } }), env)).json();
  assert.equal(body.verdict, 'حقيقية');
  assert.equal(body.engines_responded, 2);
  assert.equal(body.engines.find(e => e.name === 'huggingface').score_pct, 10);
});

test('محرك واحد فشل: يظهر مش متاح والتاني بيحكم', async () => {
  const env = makeEnv({ SIGHTENGINE_USER: 'u', SIGHTENGINE_SECRET: 's', HF_TOKEN: 'hf_x' });
  globalThis.fetch = mockEngines({ se: { status: 502, body: { status: { status: 'failure', error: { message: 'quota' } } } }, hf: 0.93 });
  const body = await (await worker.fetch(scanRequest({ proof: await proofHeader(env), body: { image_b64: TINY_B64 } }), env)).json();
  const se = body.engines.find(e => e.name === 'sightengine');
  assert.equal(se.verdict, 'مش متاح');
  assert.equal(se.score_pct, null);
  assert.equal(body.engines.find(e => e.name === 'huggingface').score_pct, 93);
  assert.equal(body.engines_responded, 1);
  assert.equal(body.verdict, 'مولّدة بالذكاء الاصطناعي');
});

test('المحركين متضاربين: الحكم مش قادر أحكم مع سبب', async () => {
  const env = makeEnv({ SIGHTENGINE_USER: 'u', SIGHTENGINE_SECRET: 's', HF_TOKEN: 'hf_x' });
  globalThis.fetch = mockEngines({ se: 0.95, hf: 0.05 });
  const body = await (await worker.fetch(scanRequest({ proof: await proofHeader(env), body: { image_b64: TINY_B64 } }), env)).json();
  assert.equal(body.verdict, 'مش قادر أحكم');
  assert.match(body.consensus.reason, /متضاربة/);
});

test('صورة أكبر من ٥ ميجا: 413', async () => {
  const env = makeEnv({ SIGHTENGINE_USER: 'u', SIGHTENGINE_SECRET: 's' });
  const big = Buffer.alloc(5 * 1024 * 1024 + 10).toString('base64');
  const res = await worker.fetch(scanRequest({ proof: await proofHeader(env), body: { image_b64: big } }), env);
  assert.equal(res.status, 413);
});

test('multipart: بيقبل الصورة من حقل image', async () => {
  const env = makeEnv({ SIGHTENGINE_USER: 'u', SIGHTENGINE_SECRET: 's', HF_TOKEN: 'hf_x' });
  globalThis.fetch = mockEngines({ se: 0.88, hf: 0.8 });
  const fd = new FormData();
  fd.append('image', new Blob([Buffer.from('abc')], { type: 'image/jpeg' }), 'x.jpg');
  const req = new Request('https://p.example/v1/scan/image', { method: 'POST', headers: { Origin: ORIGIN, 'X-Aql-Proof': await proofHeader(env) }, body: fd });
  const res = await worker.fetch(req, env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.verdict, 'مولّدة بالذكاء الاصطناعي');
  assert.equal(body.engines_responded, 2);
});

test('السقف اليومي لفحص الصور: 429 بعد استهلاك الحد', async () => {
  const env = makeEnv({ SIGHTENGINE_USER: 'u', SIGHTENGINE_SECRET: 's', SIGHTENGINE_DAILY: '1' });
  globalThis.fetch = mockEngines({ se: 0.9, hf: 0.9 });
  const first = await worker.fetch(scanRequest({ proof: await proofHeader(env), body: { image_b64: TINY_B64 } }), env);
  assert.equal(first.status, 200);
  const second = await worker.fetch(scanRequest({ proof: await proofHeader(env), body: { image_b64: TINY_B64 } }), env);
  assert.equal(second.status, 429);
  assert.equal((await second.json()).verdict, 'مش قادر أحكم');
});

test('/health بيعلن عن محركات فحص الصور', async () => {
  const env = makeEnv({ SIGHTENGINE_USER: 'u', SIGHTENGINE_SECRET: 's' });
  const body = await (await worker.fetch(new Request('https://p.example/health', { headers: { Origin: ORIGIN } }), env)).json();
  assert.equal(body.scan.image.enabled, true);
  assert.deepEqual(body.scan.image.engines.map(e => e.name), ['sightengine', 'huggingface']);
  assert.equal(body.scan.image.engines[0].enabled, true);
  assert.equal(body.scan.image.engines[1].enabled, true);
  assert.equal(body.scan.image.engines[1].via, 'space');
});

test('قراءة النسبة من رد الـSpace في الحالتين', () => {
  assert.equal(scoreFromGradioSse(spaceSse(98.2, 'ai')), 0.982);
  assert.equal(scoreFromGradioSse(spaceSse(1.0, 'real')), 0.01);
  assert.equal(scoreFromGradioSse('event: complete\ndata: ["مفيش نسبة"]\n'), null);
  assert.equal(scoreFromGradioSse(''), null);
});

/* ---------- فحص الروابط بـVirusTotal ---------- */
const VT_BASE = 'https://www.virustotal.com/api/v3';

function vtRequest({ proof, body }) {
  return new Request('https://p.example/v1/scan/virustotal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'X-Aql-Proof': proof },
    body: JSON.stringify(body || {})
  });
}

function vtReport(malicious, suspicious, harmless, undetected) {
  const results = {};
  for (let i = 0; i < malicious; i++) results['bad' + i] = { category: 'malicious', result: 'phishing' };
  for (let i = 0; i < suspicious; i++) results['sus' + i] = { category: 'suspicious', result: 'suspicious' };
  for (let i = 0; i < harmless; i++) results['ok' + i] = { category: 'harmless', result: 'clean' };
  for (let i = 0; i < undetected; i++) results['un' + i] = { category: 'undetected', result: null };
  return {
    data: {
      attributes: {
        last_analysis_stats: { malicious, suspicious, harmless, undetected, timeout: 0 },
        last_analysis_results: results,
        last_analysis_date: 1797300000,
        times_submitted: 12,
        last_final_url: 'https://example.test/final'
      }
    }
  };
}

test('vtUrlId = base64url من غير padding', () => {
  assert.equal(vtUrlId('https://example.com'), 'aHR0cHM6Ly9leGFtcGxlLmNvbQ');
});

test('verdictFromVtStats: خبيث / مشبوه / نظيف / مش قادر أحكم', () => {
  assert.equal(verdictFromVtStats({ malicious: 5, suspicious: 0, harmless: 60 }), 'خبيث');
  assert.equal(verdictFromVtStats({ malicious: 1, suspicious: 2, harmless: 60 }), 'مشبوه');
  assert.equal(verdictFromVtStats({ malicious: 0, suspicious: 0, harmless: 60, undetected: 5 }), 'نظيف');
  assert.equal(verdictFromVtStats({}), 'مش قادر أحكم');
});

test('summarizeVtReport: بيعدّ المحركات ويسمّي اللي كشفته', () => {
  const s = summarizeVtReport(vtReport(3, 1, 60, 5), 'https://bad.example', 'ID123');
  assert.equal(s.engines.malicious, 3);
  assert.equal(s.engines.suspicious, 1);
  assert.equal(s.engines.flagged, 4);
  assert.equal(s.engines.total, 69);
  assert.equal(s.detections.length, 4);
  assert.equal(s.detections[0].category, 'malicious');
  assert.equal(s.vt_link, 'https://www.virustotal.com/gui/url/ID123');
  assert.equal(s.verdict, 'خبيث');
});

test('من غير مفتاح VT: «مش متاح» من غير أي رقم', async () => {
  const env = makeEnv();
  const res = await worker.fetch(vtRequest({ proof: await proofHeader(env), body: { url: 'https://example.com' } }), env);
  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.verdict, 'مش متاح');
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'not_configured');
  assert.equal(body.engines, undefined);
});

test('رابط مش صالح: «مش قادر أحكم» برسالة واضحة', async () => {
  const env = makeEnv({ VT_API_KEY: 'k' });
  const body = await (await worker.fetch(vtRequest({ proof: await proofHeader(env), body: { url: 'ftp://x' } }), env)).json();
  assert.equal(body.ok, false);
  assert.equal(body.verdict, 'مش قادر أحكم');
  assert.equal(body.error.code, 'bad_url');
});

test('تقرير موجود: بيرجّع أرقام حقيقية + بيتخزن في الكاش', async () => {
  const env = makeEnv({ VT_API_KEY: 'k' });
  let calls = 0;
  globalThis.fetch = async (url, init = {}) => {
    calls++;
    assert.equal(String(url).startsWith(VT_BASE + '/urls/'), true);
    assert.equal(init.headers['x-apikey'], 'k');
    return new Response(JSON.stringify(vtReport(0, 0, 65, 4)), { status: 200 });
  };
  const first = await (await worker.fetch(vtRequest({ proof: await proofHeader(env), body: { url: 'https://example.com' } }), env)).json();
  assert.equal(first.ok, true);
  assert.equal(first.verdict, 'نظيف');
  assert.equal(first.engines.total, 69);
  assert.equal(first.engines.flagged, 0);
  assert.equal(first.cached, false);
  assert.equal(first.quota.per_minute, 4);
  const second = await (await worker.fetch(vtRequest({ proof: await proofHeader(env), body: { url: 'https://example.com' } }), env)).json();
  assert.equal(second.cached, true);
  assert.equal(calls, 1, 'الطلب التاني لازم ييجي من الكاش من غير نداء VT');
});

test('رابط متفحصش قبل كده (404): بيتبعت للتحليل وبيرجع «قيد التحليل»', async () => {
  const env = makeEnv({ VT_API_KEY: 'k' });
  const seen = [];
  globalThis.fetch = async (url, init = {}) => {
    seen.push({ url: String(url), method: (init.method || 'GET') });
    if (String(url).includes('/urls/')) return new Response(JSON.stringify({ error: { code: 'NotFoundError' } }), { status: 404 });
    return new Response(JSON.stringify({ data: { id: 'analysis-abc' } }), { status: 200 });
  };
  const body = await (await worker.fetch(vtRequest({ proof: await proofHeader(env), body: { url: 'https://new.example/x' } }), env)).json();
  assert.equal(body.ok, true);
  assert.equal(body.verdict, 'قيد التحليل');
  assert.equal(body.analysis_id, 'analysis-abc');
  assert.equal(seen.length, 2);
  assert.equal(seen[1].method, 'POST');
});

test('حد الدقيقة: 429 واضح بعد ٤ طلبات', async () => {
  const env = makeEnv({ VT_API_KEY: 'k' });
  globalThis.fetch = async () => new Response(JSON.stringify(vtReport(0, 0, 60, 3)), { status: 200 });
  const codes = [];
  for (let i = 0; i < 5; i++) {
    const res = await worker.fetch(vtRequest({ proof: await proofHeader(env), body: { url: 'https://example.com/p' + i } }), env);
    codes.push(res.status);
  }
  assert.deepEqual(codes, [200, 200, 200, 200, 429]);
});

test('/health بيعلن عن فحص VirusTotal', async () => {
  const env = makeEnv({ VT_API_KEY: 'k' });
  const body = await (await worker.fetch(new Request('https://p.example/health', { headers: { Origin: ORIGIN } }), env)).json();
  assert.equal(body.scan.virustotal.enabled, true);
  assert.equal(body.scan.virustotal.endpoint, '/v1/scan/virustotal');
  assert.equal(body.scan.virustotal.per_minute, 4);
});

/* ---------- فحص ملف ببصمته على VirusTotal ---------- */
function vtFileRequest({ proof, body }) {
  return new Request('https://p.example/v1/scan/virustotal/file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'X-Aql-Proof': proof },
    body: JSON.stringify(body || {})
  });
}
const EICAR_SHA256 = '275a021bbfb6489e54d471899f7db9d16' + '63fc695ec2fe2a2c4538aabf651fd0f';

test('summarizeVtFile: بيعدّ المحركات ويجيب بيانات الملف', () => {
  const report = { data: { attributes: {
    last_analysis_stats: { malicious: 60, suspicious: 0, harmless: 3, undetected: 1, timeout: 0 },
    last_analysis_results: { A: { category: 'malicious', result: 'EICAR-Test-File' }, B: { category: 'harmless', result: 'clean' } },
    last_analysis_date: 1797300000, times_submitted: 999, type_description: 'EICAR', size: 68, names: ['eicar.com']
  } } };
  const out = summarizeVtFile(report, EICAR_SHA256);
  assert.equal(out.engines.total, 64);
  assert.equal(out.engines.flagged, 60);
  assert.equal(out.verdict, 'خبيث');
  assert.equal(out.detections.length, 1);
  assert.equal(out.vt_link, 'https://www.virustotal.com/gui/file/' + EICAR_SHA256);
});

test('بصمة غلط: 400 و«مش قادر أحكم»', async () => {
  const env = makeEnv({ VT_API_KEY: 'k' });
  const res = await worker.fetch(vtFileRequest({ proof: await proofHeader(env), body: { hash: 'xyz' } }), env);
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.code, 'bad_hash');
});

test('بصمة مش موجودة في VT: «مش متفحص قبل كده» مع كود not_seen مش 500', async () => {
  const env = makeEnv({ VT_API_KEY: 'k' });
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 'NotFoundError' } }), { status: 404 });
  const res = await worker.fetch(vtFileRequest({ proof: await proofHeader(env), body: { hash: EICAR_SHA256 } }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.verdict, 'مش معروف');
  assert.equal(body.engines.flagged, 0);
});

test('بصمة معروفة: أرقام حقيقية + كاش في الطلب التاني', async () => {
  const env = makeEnv({ VT_API_KEY: 'k' });
  let calls = 0;
  globalThis.fetch = async (url, init = {}) => {
    calls++;
    assert.equal(String(url).endsWith('/files/' + EICAR_SHA256), true);
    assert.equal(init.headers['x-apikey'], 'k');
    return new Response(JSON.stringify({ data: { attributes: {
      last_analysis_stats: { malicious: 60, suspicious: 0, harmless: 3, undetected: 1, timeout: 0 },
      last_analysis_results: { A: { category: 'malicious', result: 'EICAR-Test-File' } },
      last_analysis_date: 1797300000, type_description: 'EICAR'
    } } }), { status: 200 });
  };
  const first = await (await worker.fetch(vtFileRequest({ proof: await proofHeader(env), body: { hash: EICAR_SHA256.toUpperCase() } }), env)).json();
  assert.equal(first.ok, true);
  assert.equal(first.verdict, 'خبيث');
  assert.equal(first.engines.malicious, 60);
  assert.equal(first.hash, EICAR_SHA256, 'البصمة بتتطبّع لحروف صغيرة');
  const second = await (await worker.fetch(vtFileRequest({ proof: await proofHeader(env), body: { hash: EICAR_SHA256 } }), env)).json();
  assert.equal(calls, 1, 'الطلب التاني من الكاش');
});

test('verdictFromVtFileStats: مش معروف لما مفيش بيانات', () => {
  assert.equal(verdictFromVtFileStats({}), 'مش معروف');
  assert.equal(verdictFromVtFileStats({ malicious: 0, suspicious: 0, harmless: 40 }), 'نظيف');
  assert.equal(verdictFromVtFileStats({ malicious: 0, suspicious: 2, harmless: 40 }), 'مشبوه');
  assert.equal(verdictFromVtFileStats({ malicious: 10, harmless: 30 }), 'خبيث');
});
