import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSkill } from '../assets/router.js';

const id = t => { const r = detectSkill(t); return r ? r.id : null; };

test('الحساب الصافي بيتوجّه للحاسبة', () => {
  assert.equal(id('1250*8+300'), 'calc');
  assert.equal(id('2+2'), 'calc');
  assert.equal(id('١٢*٣'), 'calc');
  assert.equal(detectSkill('1250*8+300').arg, '1250*8+300');
});

test('التاريخ ميتحسبش طرح', () => {
  assert.equal(id('2026-12-12'), 'dates');
  assert.equal(id('2026-12-12 to 2027-01-15'), 'dates');
  assert.equal(id('2026-12-12 +45'), 'dates');
  assert.equal(id('5-3'), 'calc');
});

test('الوقت بيتعرف عليه', () => {
  assert.equal(id('الساعة كام'), 'time');
  assert.equal(id('الوقت'), 'time');
  assert.equal(id('التاريخ النهاردة'), 'time');
});

test('تحويل الوحدات', () => {
  assert.equal(id('12 km to mile'), 'units');
  assert.equal(id('30 c to f'), 'units');
  assert.equal(id('5 kg في lb'), 'units');
});

test('اللينك بيتحلل', () => {
  assert.equal(id('https://github.com/Alambrator100k/Aql'), 'url');
  assert.equal(id('www.example.com/login'), 'url');
  assert.equal(id('example.com/a?b=1'), 'url');
});

test('اللون', () => {
  assert.equal(id('#e6c076'), 'color');
  assert.equal(id('230,192,118'), 'color');
});

test('JSON', () => {
  assert.equal(id('{"a":1}'), 'json');
  assert.equal(id('[1,2,3]'), 'json');
});

test('كلمة السر', () => {
  assert.equal(id('كلمة سر'), 'password');
  assert.equal(id('كلمة سر 24'), 'password');
  assert.equal(detectSkill('كلمة سر 24').arg, '24');
  assert.equal(detectSkill('كلمة سر').arg, '18');
});

test('الذاكرة', () => {
  assert.equal(id('افتكر إن بحب القهوة السادة'), 'remember');
  assert.equal(detectSkill('افتكر إن بحب القهوة').arg, 'بحب القهوة');
});

test('إحصاء نص', () => {
  assert.equal(id('عد الكلمات: كلمة كلمة كلمة'), 'text');
});

test('الكلام العادي بيرجع null عشان الموديل يرد', () => {
  assert.equal(detectSkill('اشرحلي يعني إيه ذكاء اصطناعي'), null);
  assert.equal(detectSkill('اكتبلي خطة مراجعة'), null);
  assert.equal(detectSkill(''), null);
  assert.equal(detectSkill('   '), null);
  assert.equal(detectSkill('؟؟؟'), null);
});

test('كل نتيجة من الراوتر ليها مهارة موجودة فعلًا', async () => {
  const { createSkills } = await import('../assets/skills.js');
  const sk = createSkills({
    getMemory: () => [], addMemory: t => ({ text: t }),
    getNotes: () => [], addNote: (n, b) => ({ name: n, body: b }),
    searchPrompts: () => []
  });
  const samples = ['2+2', '2026-12-12 to 2027-01-15', 'الساعة كام', '12 km to mile',
    'https://a.b/c', '#e6c076', '{"a":1}', 'كلمة سر 20', 'افتكر إن بحب القهوة',
    'عد الكلمات: أ ب ج'];
  for (const s of samples) {
    const hit = detectSkill(s);
    assert.ok(hit, 'الراوتر مرجّعش حاجة لـ: ' + s);
    assert.ok(sk.has(hit.id), 'مهارة مش موجودة: ' + hit.id);
  }
});

/* ---------- الرد البديل لما مفيش محرك ---------- */
import { fallbackReply, isGreeting } from '../assets/router.js';

test('التحية بتتعرف', () => {
  assert.equal(isGreeting('السلام عليكم'), true);
  assert.equal(isGreeting('مرحبا'), true);
  assert.equal(isGreeting('ازيك'), true);
  assert.equal(isGreeting('احسب 2+2'), false);
});

test('تحية ومحرك مش محمّل: ترحيب + طلب تحميل + مهارات، بدون أي ذكر للسيرفر', () => {
  const r = fallbackReply({ text: 'السلام عليكم', engineKind: 'local', engineReady: false, localSupported: true });
  assert.match(r, /وعليكم السلام/);
  assert.match(r, /حمّل المحرك/);
  assert.match(r, /12 km to mile/);
  assert.equal(/السيرفر|المفتاح|العنوان/.test(r), false, 'الرد بيطلب بيانات سيرفر والمستخدم مختارش السحابي');
});

test('كلام عادي ومحرك مش محمّل: مفيش ترحيب، بس طلب تحميل ومهارات', () => {
  const r = fallbackReply({ text: 'اشرحلي يعني إيه ذكاء اصطناعي', engineKind: 'local', engineReady: false, localSupported: true });
  assert.equal(/وعليكم السلام/.test(r), false);
  assert.match(r, /حمّل المحرك/);
  assert.match(r, /كلمة سر 20/);
});

test('متصفح مش داعم: بيقول كده ويفضل يعرض المهارات', () => {
  const r = fallbackReply({ text: 'مرحبا', engineKind: 'local', engineReady: false, localSupported: false });
  assert.match(r, /مش مدعوم/);
  assert.match(r, /Chrome/);
  assert.equal(/السيرفر|المفتاح/.test(r), false);
});

test('السحابي المختار وبياناته ناقصة: هنا بس بيتكلم عن الإعدادات', () => {
  const r = fallbackReply({ text: 'مرحبا', engineKind: 'remote', engineReady: false, remoteConfigured: false });
  assert.match(r, /بياناته لسه ناقصة/);
  assert.match(r, /الإعدادات/);
});

test('السحابي مكتمل بس مش جاهز: رسالة مختلفة', () => {
  const r = fallbackReply({ text: 'مرحبا', engineKind: 'remote', engineReady: false, remoteConfigured: true });
  assert.match(r, /مش جاهز دلوقتي/);
});

test('لو المحرك جاهز مفيش رد بديل', () => {
  const r = fallbackReply({ text: 'السلام عليكم', engineKind: 'local', engineReady: true });
  assert.equal(/حمّل المحرك/.test(r), false);
});

test('المهارات الجديدة بتتوجّه صح', () => {
  assert.equal(id('20% من 1500'), 'percent');
  assert.equal(id('800 - 15%'), 'percent');
  assert.equal(id('bmi 80 180'), 'bmi');
  assert.equal(id('عمري 2007-11-12'), 'age');
  assert.equal(id('1200 على 5'), 'split');
  assert.equal(id('من 1 لـ 100'), 'random');
  assert.equal(id('اختار أ، ب، ج'), 'random');
  assert.equal(id('MCMLXXXVII'), 'roman');
  assert.equal(id('1987'), null, 'الرقم العادي مش روماني');
});

test('فحص اللينك: لينك نضيف مفيش عليه علامات', async () => {
  const { scanUrl } = await import('../assets/router.js');
  const r = scanUrl('https://example.com/about');
  assert.equal(r.level, 0);
  assert.ok(r.verdict.includes('مفيش علامات'));
  assert.ok(r.reasons.length >= 1);
});

test('فحص اللينك: http وامتداد خطر وIP بيزودوا الخطر', async () => {
  const { scanUrl } = await import('../assets/router.js');
  assert.ok(scanUrl('http://example.com').score >= 2);
  assert.ok(scanUrl('https://site.zip/login').level >= 2);
  assert.ok(scanUrl('http://192.168.1.1/verify').level >= 2);
});

test('فحص اللينك: انتحال علامة معروفة', async () => {
  const { scanUrl } = await import('../assets/router.js');
  const r = scanUrl('https://paypal-secure-login.top/verify');
  assert.equal(r.level, 3);
  assert.ok(r.reasons.some(x => x.includes('انتحال') || x.includes('paypal')));
});

test('فحص اللينك: تشابه مع مواقع أيمن نفسه', async () => {
  const { scanUrl } = await import('../assets/router.js');
  const sites = [{ name: 'كشكولي', url: 'https://alambrator100k.github.io/Mohammed-Fare/' }];
  const r = scanUrl('https://alambrator100k.github.io/Mohammed-Fare/login', { sites });
  assert.ok(r.reasons.some(x => x.includes('كلمة') || x.includes('login')) || r.level >= 1);
});

test('فحص اللينك: homoglyph وpunycode', async () => {
  const { scanUrl, deHomoglyph, levenshtein } = await import('../assets/router.js');
  assert.equal(deHomoglyph('g00gle'), 'google');
  assert.equal(levenshtein('gogle', 'google'), 1);
  const r = scanUrl('https://xn--pypal-4ve.com/');
  assert.ok(r.level >= 2);
  assert.ok(r.reasons.some(x => x.includes('punycode') || x.includes('انتحال')));
});

test('فحص اللينك: علامة @ في اللينك', async () => {
  const { scanUrl } = await import('../assets/router.js');
  const r = scanUrl('https://user@evil.example.com/');
  assert.ok(r.reasons.some(x => x.includes('@')));
});

test('فحص اللينك: لينك غلط بيرجع حكم مفهوم', async () => {
  const { scanUrl } = await import('../assets/router.js');
  const r = scanUrl('مش لينك');
  assert.ok(r.verdict.includes('مش صالح'));
});
