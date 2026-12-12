import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crewReviewPrompt, pickReviewer, looksConflicted, crewSummary, crewHeadline } from '../assets/crew.js';

const A = { label: 'موديل أ', text: 'القاهرة عاصمة مصر.' };
const B = { label: 'موديل ب', text: 'القاهرة عاصمة مصر واكبر مدينة فيها.' };

test('برومبت المراجعة فيه السؤال والجوابين', () => {
  const p = crewReviewPrompt('ايه عاصمة مصر؟', A, B);
  assert.ok(p.includes('ايه عاصمة مصر؟'));
  assert.ok(p.includes('موديل أ'));
  assert.ok(p.includes('موديل ب'));
  assert.ok(p.includes('الحكم'));
  assert.ok(p.includes('متزوّدش معلومات'));
});

test('المراجع بيتعامل مع جواب فاشل', () => {
  const p = crewReviewPrompt('س', { label: 'أ', error: '401' }, B);
  assert.ok(p.includes('فشل'));
  assert.ok(p.includes('401'));
});

test('المراجع بيتقص الجواب الطويل', () => {
  const p = crewReviewPrompt('س', { label: 'أ', text: 'ا'.repeat(9000) }, B);
  assert.ok(p.length < 7000);
});

test('المراجع المفضل موديل تالت مش من الاتنين', () => {
  const cat = [
    { id: 'proxy:a', source: 'proxy' },
    { id: 'proxy:b', source: 'proxy' },
    { id: 'proxy:c', source: 'proxy' }
  ];
  assert.equal(pickReviewer(cat, 'proxy:a', 'proxy:b').id, 'proxy:c');
});

test('لو مفيش تالت يرجع واحد من الاتنين', () => {
  const cat = [{ id: 'proxy:a', source: 'proxy' }, { id: 'proxy:b', source: 'proxy' }];
  assert.equal(pickReviewer(cat, 'proxy:a', 'proxy:b').id, 'proxy:a');
});

test('المحلي مش مراجع، والكتالوج الفاضي بيرجع null', () => {
  const cat = [{ id: 'local:q', source: 'local' }];
  assert.equal(pickReviewer(cat, 'x', 'y'), null);
  assert.equal(pickReviewer([], 'x', 'y'), null);
});

test('كشف الخلاف من كلام المراجع', () => {
  assert.equal(looksConflicted('الحكم: خلاف\nالأول قال ٢ والتاني قال ٣'), true);
  assert.equal(looksConflicted('الحكم: متفقين\nالجواب كذا'), false);
  assert.equal(looksConflicted('فيه خلاف في التاريخ'), true);
  assert.equal(looksConflicted('الجواب بسيط'), false);
  assert.equal(looksConflicted(''), false);
});

test('ملخص الفريق بيعد الفشل والخلاف', () => {
  const ok = crewSummary(A, B, { label: 'مراجع', text: 'الحكم: متفقين' });
  assert.deepEqual(ok.failed, []);
  assert.equal(ok.conflicted, false);
  assert.equal(ok.compared, true);

  const bad = crewSummary(A, { label: 'ب', error: 'x' }, { label: 'م', error: 'y' });
  assert.deepEqual(bad.failed, ['ب', 'م']);
  assert.equal(bad.compared, false);
});

test('العنوان بيوصف الحالة بصراحة', () => {
  assert.ok(crewHeadline({ failed: [], conflicted: false }).includes('اتفقوا'));
  assert.ok(crewHeadline({ failed: [], conflicted: true }).includes('اختلفوا'));
  assert.ok(crewHeadline({ failed: ['ب'], conflicted: false }).includes('فشل'));
  assert.ok(crewHeadline({ failed: ['أ', 'ب'], conflicted: false }).includes('جواب واحد'));
});