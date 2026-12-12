import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildChain, nextCandidate, shouldRetry, failureLine, fallbackNote, shortReason } from '../assets/fallback.js';

const cat = [
  { id: 'local:qwen', source: 'local', label: 'محلي' },
  { id: 'proxy:gpt-oss', source: 'proxy', label: 'جاهز' },
  { id: 'own:k1', source: 'own', label: 'مفتاحك' }
];

test('السلسلة بتبدأ بالمختار وبعده مفتاح المستخدم وبعده الجاهز', () => {
  const chain = buildChain('proxy:gpt-oss', cat, { localReady: true });
  assert.deepEqual(chain.map(e => e.id), ['proxy:gpt-oss', 'own:k1', 'local:qwen']);
});

test('المحلي مش داخل السلسلة لو مش محمّل', () => {
  const chain = buildChain('own:k1', cat, { localReady: false });
  assert.deepEqual(chain.map(e => e.id), ['own:k1', 'proxy:gpt-oss']);
});

test('مفيش موديل متاح خالص', () => {
  const chain = buildChain(null, [{ id: 'local:qwen', source: 'local' }], { localReady: false });
  assert.deepEqual(chain, []);
});

test('لو المختار مش موجود في الكتالوج السلسلة تفضل شغالة', () => {
  const chain = buildChain('own:محذوف', cat, { localReady: false });
  assert.equal(chain.length, 2);
  assert.ok(!chain.some(e => e.id === 'own:محذوف'));
});

test('الكتالوج الفاضي مبيكسرش', () => {
  assert.deepEqual(buildChain('x', [], {}), []);
  assert.deepEqual(buildChain('x', null), []);
});

test('nextCandidate بتتخطى اللي اتجرب', () => {
  const chain = buildChain('proxy:gpt-oss', cat, { localReady: false });
  assert.equal(nextCandidate(chain, ['proxy:gpt-oss']).id, 'own:k1');
  assert.equal(nextCandidate(chain, ['proxy:gpt-oss', 'own:k1']), null);
  assert.equal(nextCandidate([], []), null);
});

test('الإلغاء من المستخدم مش بيستاهل محاولة تانية', () => {
  const abort = new Error('The user aborted a request.');
  abort.name = 'AbortError';
  assert.equal(shouldRetry(abort), false);
  assert.equal(shouldRetry(new Error('السيرفر رجّع 401. token')), true);
  assert.equal(shouldRetry(new Error('network')), true);
  assert.equal(shouldRetry(null), true);
});

test('رسالة الفشل بتقول مين فشل ومختصرة', () => {
  const line = failureLine('جاهز', new Error('السيرفر رجّع 500. \n\n تفاصيل طويلة'));
  assert.ok(line.includes('جاهز'));
  assert.ok(line.includes('500'));
  assert.ok(!line.includes('\n'));
  assert.ok(line.length < 140);
  assert.ok(fallbackNote('جاهز', 'مفتاحك').includes('مفتاحك'));
});

test('shortReason بتتعامل مع القيم الفاضية', () => {
  assert.equal(shortReason(null), 'مفيش رد');
  assert.equal(shortReason(''), 'مفيش رد');
  assert.equal(shortReason('   '), 'مفيش رد');
  assert.ok(shortReason('x'.repeat(300)).length <= 90);
});