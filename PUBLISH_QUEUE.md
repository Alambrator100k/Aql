# قائمة النشر

آخر نسخة على اللينك: **v0.2.1**
النسخة الجاهزة: **v0.3** — المحرك السحابي بمفتاح مجاني كمسار أول

## إزاي النشر بيحصل
كل ملف ليه issue عنوانه `LIBFILE:<path>:<n>` وجسمه محتوى الملف (من غير سطر أخير — الـworkflow بيلزق من غير ما يضيف).
الأحدث لكل (path, n) هو اللي يكسب. الـworkflow: `.github/workflows/libfile.yml`.

## الملفات في دفعة v0.2

| الملف | إيه الجديد |
| --- | --- |
| `assets/remote.js` | جديد: مزودين مجانيين + اختتبار الاتصال (دالة نقية) |
| `assets/router.js` | راوتر المهارات + الرد البديل لما مفيش محرك |
| `assets/app.js` | بيستخدم الراوتر + رد واضح لو المحرك مش محمّل بدل ما يبدأ تحميل من نفسه |
| `tests/router.test.mjs` | ١٩ اختبار للراوتر (توجيه + الرد البديل) |
| `tests/remote.test.mjs` | جديد: ١٠ اختبارات للمحرك السحابي |
| `assets/app.css` | ستايل أزرار المزودين وشرح المفتاح |
| `README.md` | قسم الاختبارات + جدول الميزات (١٤ مهارة، مهارات فورية) |
| `ROADMAP.md` | سجل v0.2 |
| `package.json` | الإصدار 0.2.0 |

## البصمات

```
SHA256 (بايتات الملف المحلي؛ الملف على جيت هاب أقل بايت واحد = السطر الأخير)
6fa93fdabb6562ff3708a6c187ac49f06565a793ded4ee719683a75f9320f3be  index.html
01208b3caec9c19c2bee50def5d72ca3c78a96b0670d0f6d0c9cf78fceeb108e  README.md
9eb51fa4f8ea6462d6e95f015c5f1edf1b542cd5f314d39e2841c0775686530c  ROADMAP.md
4c17c45f88e531c510249bf5bbbe4c10aa3635243a5bfd03da0333aeb932c99d  SKILLS.md
40649d44fb3ee46b4824843d3e019581ae4a18fa5fad104097564f138882710b  package.json
d919b607fe4c1e8a0bb8d8e4b2e95f99d878d02bbb373b8acd00a1d9db9337d1  router.js
d022c3133843f62da35747ee07acfc0bb4419f9cd5656ba7b66a8887ae630e9e  remote.js
0ec220958c6bd88c0e1a658b24a5ffc83b54ef9db70c02e568700292e33a7428  app.js
186a8ba98c20107f1b57df9cf5e44ac5b58cfd781b10dec142ed006b6d21ed67  app.css
336212cf402537509c0a01a7897029e7c39968f7ae857f52a468ed424625860e  router.test.mjs
784746245584ac5a8b9449f4a6a1a5351c2e7ed16b0e3b3740b7bdcd4f2b6dc8  remote.test.mjs
```

## درس اتعلمناه
جسم الـissue بيمر على JSON، وأي تسلسل «بايت-صفر» مكتوب في الكود بيتحوّل لبايت NUL حقيقي.
شالينا الحاجة دي من `app.js` (بقى بيستخدم `@@B` كعلامة مؤقتة)، وأي ملف جديد يتجنّب التسلسل ده.


## فحص بعد النشر

1. `curl -s -o /dev/null -w "%{http_code}" https://alambrator100k.github.io/Aql/assets/router.js` = 200.
2. اللينك الحي: `assets/app.js` لازم يحتوي `router.js`.
3. من الشات (بدون تحميل الموديل): `12 km to mile` يرد 7.456454، و`#e6c076` يرد rgb وhsl، و`2026-12-12 to 2027-01-15` يرد 34 يوم.
4. رسالة عادية قبل تحميل المحرك: رد يشرح التحميل ويقترح مهارات — من غير ما يبدأ تحميل.