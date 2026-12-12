import test from 'node:test';
import assert from 'node:assert/strict';
import { safeCalc, convert, nowText, normalizeDigits, createSkills } from '../assets/skills.js';

function makeSkills() {
  const memory = [], notes = [];
  const sk = createSkills({
    getMemory: () => memory,
    addMemory: t => { const i = { text: t }; memory.push(i); return i; },
    getNotes: () => notes,
    addNote: (n, b) => { const x = { name: n, body: b }; notes.push(x); return x; },
    searchPrompts: q => [{ title: 'ريل', text: 'فكرة ريل' }].filter(p => !q || p.title.includes(q))
  });
  return { sk, memory, notes };
}

test('الحاسبة: العمليات الأساسية', () => {
  assert.equal(safeCalc('2+3'), 5);
  assert.equal(safeCalc('1250*8+300'), 10300);
  assert.equal(safeCalc('(12+8)/4'), 5);
  assert.equal(safeCalc('2^10'), 1024);
  assert.equal(safeCalc('10%3'), 1);
  assert.equal(safeCalc('sqrt(144)'), 12);
});

test('الحاسبة: سالب أحادي وأرقام عربية', () => {
  assert.equal(safeCalc('-5+3'), -2);
  assert.equal(safeCalc('3*-2'), -6);
  assert.equal(safeCalc('١٢*٣'), 36);
  assert.equal(safeCalc('2 × 3'), 6);
  assert.equal(safeCalc('10 ÷ 4'), 2.5);
});

test('الحاسبة: حالات فشل واضحة', () => {
  assert.throws(() => safeCalc('2+*3'));
  assert.throws(() => safeCalc('1/0'));
  assert.throws(() => safeCalc('(2+3'));
  assert.throws(() => safeCalc('2+3)'));
  assert.throws(() => safeCalc('alert(1)'));
  assert.throws(() => safeCalc(''));
});

test('تحويل الوحدات', () => {
  assert.equal(Math.round(convert(12, 'km', 'mile') * 1e6) / 1e6, 7.456454);
  assert.equal(convert(30, 'c', 'f'), 86);
  assert.equal(convert(86, 'f', 'c'), 30);
  assert.equal(convert(2, 'gb', 'mb'), 2048);
  assert.throws(() => convert(1, 'km', 'kg'));
  assert.throws(() => convert(1, 'km', 'zz'));
});

test('الوقت بيتكتب بالعربي', () => {
  const t = nowText(new Date('2026-12-12T06:51:00+02:00'));
  assert.match(t, /السبت/);
  assert.match(t, /ديسمبر/);
  assert.match(t, /2026/);
});

test('الأرقام العربية بتتحول', () => {
  assert.equal(normalizeDigits('١٢٣'), '123');
  assert.equal(normalizeDigits('۱۲۳'), '123');
});

test('كل مهارة ليها عقد كامل', () => {
  const { sk } = makeSkills();
  assert.equal(sk.list.length, 20);
  for (const s of sk.list) {
    assert.ok(s.id && /^[a-z_]+$/.test(s.id), 'id غلط: ' + s.id);
    assert.ok(s.title && s.desc, 'مهارة من غير عنوان أو وصف: ' + s.id);
    assert.equal(typeof s.run, 'function');
  }
});

test('مهارة الحاسبة بترجع نص فيه الناتج', () => {
  const { sk } = makeSkills();
  const r = sk.run('calc', '1250*8+300');
  assert.equal(r.ok, true);
  assert.match(r.text, /10300/);
});

test('الملاحظات والذاكرة بيحفظوا ويرجعوا', () => {
  const { sk, notes, memory } = makeSkills();
  assert.equal(sk.run('note', 'تكلفة الشهر | 10300').ok, true);
  assert.equal(notes.length, 1);
  assert.match(sk.run('notes_list', '').text, /تكلفة الشهر/);
  assert.equal(sk.run('remember', 'بدرس في برج العرب').ok, true);
  assert.equal(memory.length, 1);
  assert.match(sk.run('recall', '').text, /برج العرب/);
});

test('تحليل اللينك بيكشف العلامات', () => {
  const { sk } = makeSkills();
  const bad = sk.run('url', 'http://192.168.1.5:8080/login?u=a@b.com');
  assert.equal(bad.ok, true);
  assert.match(bad.text, /IP/);
  assert.match(bad.text, /@/);
  assert.match(bad.text, /8080/);
  const good = sk.run('url', 'https://github.com/Alambrator100k/Aql?tab=1');
  assert.equal(good.ok, true);
  assert.match(good.text, /github\.com/);
  assert.equal(sk.run('url', 'not a url').ok, false);
});

test('كلمة السر: توليد وتقييم', () => {
  const { sk } = makeSkills();
  const gen = sk.run('password', '20');
  assert.equal(gen.ok, true);
  const pw = gen.text.match(/: (\S+)/)[1];
  assert.equal(pw.length, 20);
  assert.equal(sk.run('password', 'abc').ok, true);
  assert.match(sk.run('password', 'abc').text, /ضعيفة/);
  assert.equal(sk.run('password', '').ok, false);
});

test('حساب التواريخ', () => {
  const { sk } = makeSkills();
  assert.match(sk.run('dates', '2026-12-12 to 2027-01-15').text, /34 يوم/);
  assert.match(sk.run('dates', '2026-12-12 +45').text, /2027-01-26/);
  assert.match(sk.run('dates', '2026-12-12 -30').text, /2026-11-12/);
  assert.equal(sk.run('dates', 'bla').ok, false);
});

test('تحويل الألوان وفحص JSON', () => {
  const { sk } = makeSkills();
  const c = sk.run('color', '#e6c076');
  assert.match(c.text, /rgb\(230, 192, 118\)/);
  assert.match(c.text, /hsl\(40, 69%, 68%\)/);
  const j = sk.run('json', '{"a":1,"b":[2,3]}');
  assert.match(j.text, /صالح/);
  assert.equal(sk.run('json', '{bad}').ok, false);
});

test('مهارة مش موجودة بترجع خطأ مش استثناء', () => {
  const { sk } = makeSkills();
  const r = sk.run('nope', '');
  assert.equal(r.ok, false);
  assert.match(r.text, /مفيش مهارة/);
});

/* ---------- المهارات الجديدة ---------- */
test('نسبة وخصم', () => {
  const { sk } = makeSkills();
  assert.match(sk.run('percent', '20% من 1500').text, /300/);
  assert.match(sk.run('percent', '800 - 15%').text, /680/);
  assert.match(sk.run('percent', '500 + 10%').text, /550/);
  assert.equal(sk.run('percent', 'bla').ok, false);
});

test('كتلة الجسم', () => {
  const { sk } = makeSkills();
  const r = sk.run('bmi', '80 180');
  assert.match(r.text, /24\.69/);
  assert.match(r.text, /طبيعي/);
  assert.equal(sk.run('bmi', 'x').ok, false);
});

test('العمر من تاريخ ميلاد', () => {
  const { sk } = makeSkills();
  const r = sk.run('age', '2007-11-12');
  assert.equal(r.ok, true);
  assert.match(r.text, /سنة/);
  assert.equal(sk.run('age', '2099-01-01').ok, false);
});

test('تقسيم مبلغ', () => {
  const { sk } = makeSkills();
  assert.match(sk.run('split', '1200 على 5').text, /240/);
  assert.match(sk.run('split', '100 على 3').text, /فاضل/);
  assert.equal(sk.run('split', 'x').ok, false);
});

test('اختيار عشوائي', () => {
  const { sk } = makeSkills();
  const n = sk.run('random', 'من 1 لـ 10');
  assert.equal(n.ok, true);
  assert.match(n.text, /رقم عشوائي/);
  const pick = sk.run('random', 'اختار قهوة، شاي، عصير');
  assert.equal(pick.ok, true);
  assert.match(pick.text, /(قهوة|شاي|عصير)/);
});

test('أرقام رومانية في الاتجاهين', () => {
  const { sk } = makeSkills();
  assert.match(sk.run('roman', '1987').text, /MCMLXXXVII/);
  assert.match(sk.run('roman', 'MCMLXXXVII').text, /1987/);
  assert.equal(sk.run('roman', '4000').ok, false);
});