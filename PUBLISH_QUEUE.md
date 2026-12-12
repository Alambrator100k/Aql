# قائمة النشر

آخر نسخة على اللينك: **v0.4**
النسخة الجاهزة: **v0.5** — ٢٠ مهارة + قايمة موديلات لكل مزود + كاش الأصول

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
9e855e2e4ed7c9fa85ed6c09a156df1baf9a0a108465e486e6be5ceb37efed47  index.html
7c6ec62a3dd33aad5d7b36fde16b12ad15a11fc5920cf307f203a89fbd54fa5d  README.md
3a73b26c0d809be3feea6ef14c522633b134a0aeeb76853c70fe8a7c91b6f8a8  ROADMAP.md
92d73b29960f0577fa8d0af1b53df7a192782bc9fa4fd59fd280e4451ca0978b  SKILLS.md
40649d44fb3ee46b4824843d3e019581ae4a18fa5fad104097564f138882710b  package.json
90b018d2eb8d6bb6bc2d6fd5345a5eaecd54e72810cf35d0a0ca1ed768834c43  assets/router.js
a1d36ab98fcf44d151b3516c8a65c2307dc7e44d31106baadcf2ee31401a50d9  assets/keys.js
b8e41aa4f347c8cae4daa12efba75189aeee94765ea040e34880f77784681b35  assets/config.js
6ab1e480bd7b895e69e62b20c4d4ed92c7748af8ee8c24348e0798881da720f0  assets/app.js
e8776f9b8b48e1bbe7cb0a509fc3c8051292c70151196e3c68a1dd66061d1726  assets/app.css
4de67284322a5ae5a800f2d8443d1d548c6c896da0b68018b24bc2c1eecb5a99  assets/skills.js
0c596169381e60e1bbc565120788aa3920821b4a2f6a2479186eba6a52f07c47  assets/prompts.js
a1b0f4bb975ea8388c1611e1dc06d0493b9cdd491fa2b5a6df07fbc5f2c06cf8  assets/engines.js
00bd56b0251cc0c6ce2537da8fe5983d04cd5ff1baab552b1b5c7310562e25e5  tests/router.test.mjs
b8cb86b71dc73e52d18a55628fef3177192a4080e628349051ab8aab0fa14c70  tests/keys.test.mjs
e6e2e64949f2a1bc16383b55cf211d42df84705776d43246f2880af650bcbe63  tests/skills.test.mjs
784746245584ac5a8b9449f4a6a1a5351c2e7ed16b0e3b3740b7bdcd4f2b6dc8  tests/remote.test.mjs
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