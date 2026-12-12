import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEY_PROVIDERS, provider, maskKey, validateEntry, makeEntry, upsertKey, removeKey,
  keysByScope, activeKey, describeActive, engineConfigFromKey, testKey
} from '../assets/keys.js';

const base = {
  label: 'مفتاح العمل',
  provider: 'groq',
  key: 'gsk_1234567890abcdef',
  base: 'https://api.groq.com/openai/v1',
  model: 'openai/gpt-oss-20b',
  scope: 'private'
};

test('كتالوج المزودين فيه الأربعة + بروكسي + مخصص', () => {
  const ids = KEY_PROVIDERS.map(p => p.id);
  for (const id of ['groq', 'gemini', 'openrouter', 'cohere', 'proxy', 'custom']) {
    assert.ok(ids.includes(id), 'مزود ناقص: ' + id);
  }
  for (const p of KEY_PROVIDERS) assert.ok(p.name, 'اسم ناقص: ' + p.id);
  assert.equal(provider('gemini').base, 'https://generativelanguage.googleapis.com/v1beta/openai');
  assert.equal(provider('cohere').base, 'https://api.cohere.ai/compatibility/v1');
  assert.equal(provider('proxy').needsKey, false);
});

test('إخفاء المفتاح بيسيب آخر ٤ حروف بس', () => {
  assert.equal(maskKey('gsk_1234567890abcdef'), '••••cdef');
  assert.equal(maskKey(''), '(من غير مفتاح)');
  assert.equal(maskKey('abc'), '••••');
});

test('التحقق بيرفض المدخلات الناقصة', () => {
  assert.equal(validateEntry({}).ok, false);
  assert.equal(validateEntry({ ...base, label: '' }).errors.some(e => /اسم/.test(e)), true);
  assert.equal(validateEntry({ ...base, base: 'http://x' }).errors.some(e => /https/.test(e)), true);
  assert.equal(validateEntry({ ...base, model: '', provider: 'custom' }).errors.some(e => /موديل/.test(e)), true);
  assert.equal(makeEntry({ ...base, model: '' }).entry.model, 'openai/gpt-oss-20b');
  assert.equal(validateEntry({ ...base, key: 'abc def' }).errors.some(e => /مسافة/.test(e)), true);
  assert.equal(validateEntry({ ...base, scope: 'x' }).ok, false);
  assert.equal(validateEntry(base).ok, true);
});

test('البروكسي مش محتاج مفتاح', () => {
  const e = makeEntry({ label: 'بروكسي مشترك', provider: 'proxy', base: 'https://aql.example.workers.dev/v1', model: 'openai/gpt-oss-20b', scope: 'shared' });
  assert.equal(e.ok, true);
  assert.equal(e.entry.key, '');
});

test('makeEntry بينضف العنوان ويولّد id', () => {
  const e = makeEntry({ ...base, base: 'https://api.groq.com/openai/v1/' });
  assert.equal(e.ok, true);
  assert.equal(e.entry.base, 'https://api.groq.com/openai/v1');
  assert.ok(e.entry.id);
  assert.ok(e.entry.createdAt);
});

test('الإضافة والتعديل والحذف', () => {
  const a = makeEntry({ ...base, label: 'أ' }).entry;
  const b = makeEntry({ ...base, label: 'ب' }).entry;
  let list = upsertKey([], a);
  list = upsertKey(list, b);
  assert.equal(list.length, 2);
  list = upsertKey(list, { ...a, label: 'أ محدث' });
  assert.equal(list.length, 2);
  assert.equal(list.find(k => k.id === a.id).label, 'أ محدث');
  list = removeKey(list, b.id);
  assert.deepEqual(list.map(k => k.id), [a.id]);
});

test('فصل المفاتيح الخاصة عن المشتركة', () => {
  const mine = makeEntry({ ...base, label: 'خاص', scope: 'private' }).entry;
  const shared = makeEntry({ ...base, label: 'مشترك', scope: 'shared' }).entry;
  const list = [mine, shared];
  assert.deepEqual(keysByScope(list, 'private').map(k => k.label), ['خاص']);
  assert.deepEqual(keysByScope(list, 'shared').map(k => k.label), ['مشترك']);
});

test('المفتاح النشط والوصف بيوضحوا مصدر الرد', () => {
  const mine = makeEntry({ ...base, label: 'مفتاح العمل', scope: 'private' }).entry;
  const shared = makeEntry({ ...base, label: 'مفتاح للناس', scope: 'shared' }).entry;
  const state = { keys: [mine, shared], activeKeyId: shared.id, settings: { engine: 'remote' } };
  assert.equal(activeKey(state).id, shared.id);
  assert.match(describeActive(state), /مفاتيح مشتركة/);
  assert.match(describeActive(state), /Groq/);
  assert.match(describeActive(state), /مفتاح للناس/);
  assert.equal(describeActive({ keys: [], settings: { engine: 'local' } }), 'المحرك المحلي على جهازك');
  assert.equal(describeActive({ keys: [], settings: { engine: 'remote' } }), 'مفيش مفتاح نشط');
});

test('تحويل المفتاح النشط لإعدادات المحرك', () => {
  const k = makeEntry({ ...base }).entry;
  assert.deepEqual(engineConfigFromKey(k), {
    apiBase: 'https://api.groq.com/openai/v1',
    apiKey: base.key,
    apiModel: 'openai/gpt-oss-20b'
  });
  assert.equal(engineConfigFromKey(null), null);
});

test('testKey: نجاح بيبعت المفتاح الصح', async () => {
  let seen = null;
  const fake = async (url, init) => {
    seen = { url, init };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'تمام' } }] }) };
  };
  const k = makeEntry(base).entry;
  const r = await testKey(k, fake);
  assert.equal(r.ok, true);
  assert.match(r.message, /تمام/);
  assert.equal(seen.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(seen.init.headers.Authorization, 'Bearer ' + base.key);
});

test('testKey: أخطاء مفهومة', async () => {
  const k = makeEntry(base).entry;
  const make = status => async () => ({ ok: false, status, text: async () => 'err' });
  assert.match((await testKey(k, make(401))).message, /مرفوض/);
  assert.match((await testKey(k, make(404))).message, /الموديل/);
  assert.match((await testKey(k, make(429))).message, /الاستخدام/);
  const net = async () => { throw new Error('Failed to fetch'); };
  assert.match((await testKey(k, net)).message, /Failed to fetch/);
  assert.match((await testKey(null)).message, /مفيش مفتاح/);
});

test('ترتيب الأولوية: مفتاح المستخدم قبل البروكسي المشترك', async () => {
  const { resolveEngine } = await import('../assets/keys.js');
  const mine = makeEntry({ ...base, label: 'خاصي', scope: 'private' }).entry;
  const proxy = makeEntry({ label: 'بروكسي', provider: 'proxy', base: 'https://p.example/v1', model: 'openai/gpt-oss-20b', scope: 'shared' }).entry;
  const stateOwn = { keys: [mine, proxy], activeKeyId: mine.id, settings: { engine: 'remote' } };
  assert.equal(resolveEngine(stateOwn, 'https://shared.example/v1').source, 'own');
  assert.equal(resolveEngine(stateOwn, '').config.apiKey, base.key);

  const stateShared = { keys: [proxy], activeKeyId: proxy.id, settings: { engine: 'remote' } };
  assert.equal(resolveEngine(stateShared, '').source, 'shared');
  assert.equal(resolveEngine(stateShared, '').config.apiKey, '');
  assert.equal(resolveEngine(stateShared, '').config.apiBase, 'https://p.example/v1');

  assert.equal(resolveEngine({ keys: [], settings: { engine: 'remote' } }, 'https://shared.example/v1').source, 'shared');
  assert.equal(resolveEngine({ keys: [], settings: { engine: 'remote' } }, '').source, 'none');
});

test('اقتراحات الموديلات لكل مزود', async () => {
  const { modelsFor } = await import('../assets/keys.js');
  for (const id of ['groq', 'gemini', 'openrouter', 'cohere', 'proxy']) {
    assert.ok(modelsFor(id).length > 0, 'مفيش موديلات لـ' + id);
  }
  assert.ok(modelsFor('groq').includes('openai/gpt-oss-20b'));
  assert.deepEqual(modelsFor('custom'), []);
});