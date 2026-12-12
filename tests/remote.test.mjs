import test from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDERS, getProvider, isConfigured, applyProvider, testConnection } from '../assets/remote.js';

test('المزودين معرفين بعنوان وموديل وصفحة مفاتيح', () => {
  assert.ok(PROVIDERS.length >= 2);
  for (const p of PROVIDERS) {
    assert.match(p.base, /^https:\/\//);
    assert.ok(p.model && p.keyUrl.startsWith('https://'), 'بيانات ناقصة: ' + p.id);
    assert.ok(p.title && p.note);
  }
});

test('getProvider بيرجع null لاسم مش معروف', () => {
  assert.equal(getProvider('nope'), null);
  assert.equal(getProvider('groq').base, 'https://api.groq.com/openai/v1');
});

test('isConfigured بيطلب التلاتة', () => {
  assert.equal(isConfigured({}), false);
  assert.equal(isConfigured({ apiBase: 'https://x/v1', apiKey: 'k' }), false);
  assert.equal(isConfigured({ apiBase: 'https://x/v1', apiKey: 'k', apiModel: 'm' }), true);
});

test('applyProvider بيظبط العنوان والموديل ويحوّل للسحابي', () => {
  const out = applyProvider({ engine: 'local', theme: 'dark' }, 'groq');
  assert.equal(out.engine, 'remote');
  assert.equal(out.apiBase, 'https://api.groq.com/openai/v1');
  assert.equal(out.apiModel, 'openai/gpt-oss-20b');
  assert.equal(out.theme, 'dark', 'الإعدادات التانية لازم تفضل زي ما هي');
  assert.equal(applyProvider({}, 'nope').engine, undefined);
});

test('testConnection: إعدادات ناقصة', async () => {
  const r = await testConnection({}, async () => { throw new Error('مش المفروض يتنفّذ'); });
  assert.equal(r.ok, false);
  assert.match(r.message, /كمّل/);
});

test('testConnection: نجاح', async () => {
  let seen = null;
  const fake = async (url, init) => {
    seen = { url, init };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'تمام' } }] }) };
  };
  const r = await testConnection({ apiBase: 'https://api.test/v1/', apiKey: 'k', apiModel: 'm' }, fake);
  assert.equal(r.ok, true);
  assert.match(r.message, /تمام/);
  assert.equal(seen.url, 'https://api.test/v1/chat/completions');
  assert.equal(seen.init.headers.Authorization, 'Bearer k');
  assert.equal(JSON.parse(seen.init.body).model, 'm');
});

test('testConnection: مفتاح مرفوض برسالة مفهومة', async () => {
  const fake = async () => ({ ok: false, status: 401, text: async () => 'invalid api key' });
  const r = await testConnection({ apiBase: 'https://api.test/v1', apiKey: 'bad', apiModel: 'm' }, fake);
  assert.equal(r.ok, false);
  assert.match(r.message, /401/);
  assert.match(r.message, /مرفوض/);
});

test('testConnection: موديل غلط', async () => {
  const fake = async () => ({ ok: false, status: 404, text: async () => 'model_not_found' });
  const r = await testConnection({ apiBase: 'https://api.test/v1', apiKey: 'k', apiModel: 'x' }, fake);
  assert.match(r.message, /الموديل/);
});

test('testConnection: حد الاستخدام', async () => {
  const fake = async () => ({ ok: false, status: 429, text: async () => 'rate limit' });
  const r = await testConnection({ apiBase: 'https://api.test/v1', apiKey: 'k', apiModel: 'm' }, fake);
  assert.match(r.message, /الاستخدام/);
});

test('testConnection: الشبكة واقعة', async () => {
  const fake = async () => { throw new Error('Failed to fetch'); };
  const r = await testConnection({ apiBase: 'https://api.test/v1', apiKey: 'k', apiModel: 'm' }, fake);
  assert.equal(r.ok, false);
  assert.match(r.message, /Failed to fetch/);
});