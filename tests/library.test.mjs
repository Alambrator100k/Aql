import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAr, buildIndex, search, codeItem, kindLabel, itemLink, LIBRARY_BASE } from '../assets/library.js';

const skills = [
  { id: 1, name: 'ab-testing', desc: 'Plan A/B tests for any digital experience', cat: 'أعمال', src: 'VoltAgent', url: 'https://github.com/x/ab-testing' },
  { id: 2, name: 'hero-section', desc: 'قسم رئيسي بتصميم جذاب', cat: 'تصميم', src: 'Local' }
];
const animations = [
  { id: 'fade-up', ar: 'ظهور من تحت', en: 'Fade Up', cat: 'ظهور', desc: 'العنصر يطلع لفوق وهو بيظهر', css: '.anim-fade-up{animation:fade 600ms both}', tags: ['دخول', 'ناعم'] }
];
const prompts = [
  { title: 'نقد تصميم صادق', cat: 'تصميم واجهات', tool: 'عام', body: 'انت ناقد تصميم صارم. قيّم الشاشة في التسلسل البصري والتباين.' }
];

test('توحيد العربي بيشيل التشكيل والهمزات', () => {
  assert.equal(normalizeAr('أهلًا وسهلًا'), 'اهلا وسهلا');
  assert.equal(normalizeAr('مصطفى'), 'مصطفي');
  assert.equal(normalizeAr('مكتبة'), 'مكتبه');
  assert.equal(normalizeAr('  Fade   Up  '), 'fade up');
});

test('الفهرس بيجمع التلات أنواع بأدوارها', () => {
  const items = buildIndex({ skills, animations, prompts });
  assert.equal(items.length, 4);
  assert.deepEqual(items.map(i => i.kind), ['skill', 'skill', 'anim', 'prompt']);
  assert.ok(items[2].code.includes('animation'));
  assert.equal(kindLabel('anim'), 'أنيميشن');
});

test('بحث عربي بيلاقي العنصر العربي', () => {
  const items = buildIndex({ skills, animations, prompts });
  const r = search(items, 'ظهور');
  assert.ok(r.length >= 1);
  assert.equal(r[0].id, 'anim:fade-up');
  const r2 = search(items, 'انيميشن دخول');
  assert.ok(r2.some(x => x.id === 'anim:fade-up'));
});

test('بحث إنجليزي بيلاقي الإنجليزي', () => {
  const items = buildIndex({ skills, animations, prompts });
  const r = search(items, 'fade up');
  assert.equal(r[0].id, 'anim:fade-up');
  const r2 = search(items, 'ab testing');
  assert.equal(r2[0].id, 'skill:1');
});

test('كلمات مش موجودة بترجع فاضي', () => {
  const items = buildIndex({ skills, animations, prompts });
  assert.deepEqual(search(items, 'زبرجد'), []);
  assert.deepEqual(search(items, ''), []);
});

test('طلبات الكود بتختار عنصر كودي', () => {
  const items = buildIndex({ skills, animations, prompts });
  const hit = codeItem(items, 'عايز انيميشن ظهور');
  assert.ok(hit);
  assert.equal(hit.kind, 'anim');
  assert.ok(hit.code);
});

test('الرابط بييجي من العنصر أو من المكتبة', () => {
  const items = buildIndex({ skills, animations, prompts });
  assert.equal(itemLink(items[0]), 'https://github.com/x/ab-testing');
  assert.equal(itemLink(items[2]), LIBRARY_BASE);
  assert.equal(itemLink(null), '');
});
