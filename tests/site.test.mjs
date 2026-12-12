import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(root, p), 'utf8');

const html = read('index.html');
const appJs = read('assets/app.js');
const skillsJs = read('assets/skills.js');
const css = read('assets/app.css');

test('كل عنصر بيستخدمه الكود موجود في الصفحة', () => {
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
  const used = new Set([...appJs.matchAll(/\$\('#([A-Za-z0-9_-]+)'\)/g)].map(m => m[1]));
  const missing = [...used].filter(u => !ids.has(u));
  assert.deepEqual(missing, [], 'عناصر ناقصة في index.html: ' + missing.join(', '));
});

test('كل أيقونة مستخدمة معرّفة', () => {
  const used = new Set([...html.matchAll(/href="#(i-[a-z]+)"/g)].map(m => m[1]));
  const defined = new Set([...html.matchAll(/<symbol id="(i-[a-z]+)"/g)].map(m => m[1]));
  const missing = [...used].filter(u => !defined.has(u));
  assert.deepEqual(missing, [], 'أيقونات ناقصة: ' + missing.join(', '));
});

test('مفيش إيموجي في الواجهة', () => {
  assert.equal(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), false);
  assert.equal(/[\u{1F300}-\u{1FAFF}]/u.test(appJs), false);
});

test('الصفحة عربي وRTL وموبايل', () => {
  assert.match(html, /<html lang="ar" dir="rtl">/);
  assert.match(html, /name="viewport"/);
});

test('مفيش eval ولا new Function في الكود', () => {
  for (const src of [appJs, skillsJs]) {
    assert.equal(/\beval\s*\(/.test(src), false, 'فيه eval');
    assert.equal(/new Function\s*\(/.test(src), false, 'فيه new Function');
  }
});

test('الثيم النهاري والليلي معرّفين', () => {
  assert.match(css, /:root\{/);
  assert.match(css, /html\[data-theme="light"\]/);
  assert.match(css, /--ink:/);
});

test('كل مهارة في الكود مكتوبة في SKILLS.md', () => {
  const ids = [...skillsJs.matchAll(/^\s{6}id: '([a-z_]+)',/gm)].map(m => m[1]);
  const doc = read('SKILLS.md');
  const missing = ids.filter(id => !doc.includes('`' + id + '`'));
  assert.deepEqual(missing, [], 'مهارات مش موثقة: ' + missing.join(', '));
  assert.ok(ids.length >= 14, 'عدد المهارات أقل من المتوقع: ' + ids.length);
});

test('الملفات الأساسية موجودة', () => {
  for (const f of ['index.html', 'assets/app.css', 'assets/app.js', 'assets/engines.js', 'assets/skills.js', 'assets/prompts.js', 'README.md', 'ROADMAP.md', 'SKILLS.md']) {
    assert.ok(read(f).length > 100, 'ملف فاضي أو ناقص: ' + f);
  }
});