import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCatalog, findEntry, defaultEntry, enginePlan, comparePairs } from '../assets/catalog.js';

const localModels = [{ id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', label: 'سريع', size: '٤٠٠ ميجا', tag: 'خفيف' }];
const ownKeys = [
  { id: 'k1', label: 'مفتاحي', provider: 'groq', base: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-20b', key: 'secret', scope: 'private' },
  { id: 'k2', label: 'مشترك', provider: 'proxy', base: 'https://p.example/v1', model: 'groq/openai/gpt-oss-20b', key: '', scope: 'shared' }
];

test('الكتالوج بيضم التلاتة مصادر', () => {
  const cat = buildCatalog({ localSupported: true, localModels, proxyModels: ['groq/openai/gpt-oss-20b'], ownEntries: ownKeys });
  assert.equal(cat.length, 3);
  assert.deepEqual(cat.map(e => e.source), ['local', 'proxy', 'own']);
  assert.ok(cat.every(e => e.id && e.label && e.sub));
});

test('من غير دعم محلي: مفيش مدخلات محلية', () => {
  const cat = buildCatalog({ localSupported: false, localModels, proxyModels: ['groq/x'], ownEntries: [] });
  assert.equal(cat.some(e => e.source === 'local'), false);
});

test('الافتراضي: مفتاح المستخدم أولًا، وبعده البروكسي', () => {
  const cat = buildCatalog({ localSupported: true, localModels, proxyModels: ['groq/x'], ownEntries: ownKeys.slice(0, 1) });
  assert.equal(defaultEntry(cat).source, 'own');
  const cat2 = buildCatalog({ localSupported: true, localModels, proxyModels: ['groq/x'], ownEntries: [] });
  assert.equal(defaultEntry(cat2).source, 'proxy');
});

test('enginePlan: محلي، مفتاح خاص، وبروكسي', () => {
  const cat = buildCatalog({ localSupported: true, localModels, proxyModels: ['groq/openai/gpt-oss-20b'], ownEntries: ownKeys });
  const state = { keys: ownKeys };
  const local = enginePlan(findEntry(cat, 'local:Qwen2.5-0.5B-Instruct-q4f16_1-MLC'), state, '');
  assert.deepEqual(local, { kind: 'local', model: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC' });

  const own = enginePlan(findEntry(cat, 'own:k1'), state, '');
  assert.equal(own.kind, 'remote');
  assert.equal(own.key, 'secret');
  assert.equal(own.base, 'https://api.groq.com/openai/v1');

  const proxy = enginePlan(findEntry(cat, 'proxy:groq/openai/gpt-oss-20b'), state, '');
  assert.equal(proxy.kind, 'remote');
  assert.equal(proxy.key, '');
  assert.equal(proxy.base, 'https://p.example/v1');
});

test('enginePlan للبروكسي بيستخدم رابط الإعدادات لو مفيش مفتاح بروكسي محفوظ', () => {
  const cat = buildCatalog({ proxyModels: ['gemini/gemini-3.8-flash'] });
  const plan = enginePlan(findEntry(cat, 'proxy:gemini/gemini-3.8-flash'), { keys: [] }, 'https://shared.example/v1');
  assert.equal(plan.base, 'https://shared.example/v1');
  assert.equal(plan.key, '');
});

test('من غير بروكسي ولا مفتاح: مفيش خطة', () => {
  const cat = buildCatalog({ proxyModels: ['groq/x'] });
  assert.equal(enginePlan(findEntry(cat, 'proxy:groq/x'), { keys: [] }, ''), null);
  assert.equal(enginePlan(null, {}, ''), null);
});

test('comparePairs بياخد لحد ٣ وبيتجاهل الغلط', () => {
  const cat = buildCatalog({ proxyModels: ['a/1', 'b/2', 'c/3'], ownEntries: ownKeys.slice(0, 1) });
  const ids = ['proxy:a/1', 'proxy:b/2', 'nope', 'own:k1'];
  const picked = comparePairs(cat, ids);
  assert.equal(picked.length, 3);
  assert.deepEqual(picked.map(p => p.id), ['proxy:a/1', 'proxy:b/2', 'own:k1']);
});

test('موديل البروكسي بيتعرض من غير بادئة المزود', async () => {
  const { buildCatalog, splitModel } = await import('../assets/catalog.js');
  assert.deepEqual(splitModel('groq/openai/gpt-oss-20b'), { provider: 'groq', label: 'openai/gpt-oss-20b' });
  assert.deepEqual(splitModel('بدون-مزود'), { provider: '', label: 'بدون-مزود' });
  const cat = buildCatalog({ proxyModels: ['groq/openai/gpt-oss-20b', 'cohere/command-r'] });
  assert.equal(cat[0].model, 'groq/openai/gpt-oss-20b');
  assert.equal(cat[0].label, 'openai/gpt-oss-20b');
  assert.ok(cat[0].sub.includes('groq'));
  assert.equal(cat[1].label, 'command-r');
});