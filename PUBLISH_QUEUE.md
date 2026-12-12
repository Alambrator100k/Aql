# قائمة النشر

آخر نسخة منشورة فعليًا على اللينك: **v0.1** — https://alambrator100k.github.io/Aql/
النسخة المحلية الجاهزة للنشر: **v0.1.1** (+ اختبارات)

## إزاي النشر بيحصل
كل ملف ليه issue عنوانه `LIBFILE:<path>:<n>` وجسمه محتوى الملف (أجزاء مرقّمة لو الملف كبير).
workflow في `.github/workflows/libfile.yml` بيقرا الـissues، بيرتب الأجزاء، بيلزقهم، ويكوميت على `main`.

## الملفات في الدفعة

| الملف | إيه الجديد |
| --- | --- |
| `assets/skills.js` | ٥ مهارات جديدة (password, dates, url, color, json) + إصلاح باج السالب الأحادي في الحاسبة |
| `SKILLS.md` | جدول المهارات الجديد + قاعدة «مهارة أمنية بدون شبكة» |
| `ROADMAP.md` | سجل v0.1.1 + عدد المهارات |
| `index.html` | نص شريط المهارات تحت خانة الكتابة |
| `README.md` | قسم الاختبارات |
| `package.json` | تعريف المشروع وأمر `npm test` |
| `tests/skills.test.mjs` | ١٤ اختبار للمهارات |
| `tests/site.test.mjs` | ٨ اختبارات للصفحة (عناصر، أيقونات، إيموجي، eval، توثيق المهارات) |

## البصمات (للتحقق بعد النشر)

```
SHA256
de451099adc9ef4d3a64c461b55f1e97c9915a21e9e0596e07d27da73620206f  index.html
a8949493fbff3643cdac2c673886ed539f3e3d26200421a44b1bf739a86c74f3  README.md
612d8460f3445784abe6491dacd140635fb1bd16baf9c3477a01d745956d7f77  ROADMAP.md
4c17c45f88e531c510249bf5bbbe4c10aa3635243a5bfd03da0333aeb932c99d  SKILLS.md
7a61e9e695c2ed8812dbe7da07858646d878bf87175659d528f474d293bd64b6  package.json
9e32df04d11407a5939603f2b62a9770b1eb96f54bcaec18e15cce63d29f6f13  PUBLISH_QUEUE.md
79192881a7cd83826dd57bccf810f96af3b306260ecd416225da39acfb01faab  app.js
a1b0f4bb975ea8388c1611e1dc06d0493b9cdd491fa2b5a6df07fbc5f2c06cf8  engines.js
0c596169381e60e1bbc565120788aa3920821b4a2f6a2479186eba6a52f07c47  prompts.js
833d96dddccdea1aa4733a64796167a71817718a23958228a28e67e419707b22  skills.js
8b67434bf87137e0c8eab82d2da57bd5a376d11c91a019ffd32cea85a9dc45fa  app.css
88bb26e0eb46b2c468534d045cecd2035ffd9e439d65c33f309eb92784719753  site.test.mjs
dbaf34f75c744b904e3a7f8d6dabd68f42537ce18bfc00ddb66519af17390586  skills.test.mjs
7beb77787b7c93dfcb13c881406fde73a18295c099dfdf2bec84741d0e304228  .github/workflows/libfile.yml
```

## فحص ما بعد النشر

1. `curl -s https://raw.githubusercontent.com/Alambrator100k/Aql/main/assets/skills.js | sha256sum` لازم يطابق السطر بتاع skills.js.
2. `curl -s -o /dev/null -w "%{http_code}" https://alambrator100k.github.io/Aql/assets/skills.js` = 200.
3. في الموقع: نافذة الأدوات لازم تعرض ١٤ مهارة.
4. من الشات: `3*-2` لازم يرد `-6` (الباج القديم كان بيرد -2).