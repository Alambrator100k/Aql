# قائمة النشر

آخر نسخة على اللينك: **v0.3**
النسخة الجاهزة: **v0.4** — مدير مفاتيح + كود بروكسي Cloudflare

## إزاي النشر بيحصل
كل ملف ليه issue عنوانه `LIBFILE:<path>:<n>` وجسمه محتوى الملف (من غير سطر أخير — الـworkflow بيلزق من غير ما يضيف).
الأحدث لكل (path, n) هو اللي يكسب. الـworkflow: `.github/workflows/libfile.yml`.

## الملفات في دفعة v0.2

| الملف | إيه الجديد |
| --- | --- |
| `assets/keys.js` | جديد: مدير المفاتيح (تحقق، أولويات، اختبار) |
| `assets/config.js` | جديد: مكان رابط البروكسي |
| `worker/worker.js` | جديد: بروكسي Cloudflare |
| `worker/wrangler.toml` | جديد: إعدادات النشر |
| `worker/README.md` | جديد: خطوات النشر |
| `tests/keys.test.mjs` | جديد: ١٣ اختبار للمفاتيح |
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
0321592efcaf4fa181f2488b9c1ab77ef26acd2a6e9dd6cc421d57715dc3f415  index.html
594fe087466cda7609f4626ad72dba316ce37cd5066d83464d6ce18872da7401  README.md
e31889fa435fa90611ef60bd54feb4daa00df11cd6cd56ea937fa26792a0aa1c  ROADMAP.md
4c17c45f88e531c510249bf5bbbe4c10aa3635243a5bfd03da0333aeb932c99d  SKILLS.md
40649d44fb3ee46b4824843d3e019581ae4a18fa5fad104097564f138882710b  package.json
d919b607fe4c1e8a0bb8d8e4b2e95f99d878d02bbb373b8acd00a1d9db9337d1  assets/router.js
99ed9fddb056b478e253fe1f05d2dae1a46e57ac7fecb736182db6fec491bd98  assets/keys.js
b8e41aa4f347c8cae4daa12efba75189aeee94765ea040e34880f77784681b35  assets/config.js
66e1dfcd0e88d2f40e6304ea260536d71c7fb977c06c716bbdd4bc201d954c39  assets/app.js
e8776f9b8b48e1bbe7cb0a509fc3c8051292c70151196e3c68a1dd66061d1726  assets/app.css
336212cf402537509c0a01a7897029e7c39968f7ae857f52a468ed424625860e  tests/router.test.mjs
784746245584ac5a8b9449f4a6a1a5351c2e7ed16b0e3b3740b7bdcd4f2b6dc8  tests/remote.test.mjs
7d11f60bf5a71439b1d24e5a717ca6e2a536041d2240cc1972bd1102bcc93f18  tests/keys.test.mjs
235178af6b63297c90eae1dbc4a46d68c04d28be1c9c3358ad4321342ea502d2  worker/worker.js
3f28c33140d2c796c79a016847a18e0fbb200e62dcbd4fbb84df9867974673b8  worker/wrangler.toml
f65ec3b273c0a59d1b0ad308e5223bbc6093f750f3da89f96f0ba0a5d9743446  worker/README.md
```

## درس اتعلمناه
جسم الـissue بيمر على JSON، وأي تسلسل «بايت-صفر» مكتوب في الكود بيتحوّل لبايت NUL حقيقي.
شالينا الحاجة دي من `app.js` (بقى بيستخدم `@@B` كعلامة مؤقتة)، وأي ملف جديد يتجنّب التسلسل ده.


## فحص بعد النشر

1. `curl -s -o /dev/null -w "%{http_code}" https://alambrator100k.github.io/Aql/assets/router.js` = 200.
2. اللينك الحي: `assets/app.js` لازم يحتوي `router.js`.
3. من الشات (بدون تحميل الموديل): `12 km to mile` يرد 7.456454، و`#e6c076` يرد rgb وhsl، و`2026-12-12 to 2027-01-15` يرد 34 يوم.
4. رسالة عادية قبل تحميل المحرك: رد يشرح التحميل ويقترح مهارات — من غير ما يبدأ تحميل.