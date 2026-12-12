# قائمة النشر

آخر نسخة على اللينك: **v0.5**
النسخة الجاهزة: **v0.6** — تحصين البروكسي (تحدي + حصص + قايمة موديلات)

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
f6670b209a9a762c8a4054bba834f9853c846cc961a268c7e60c1a36819606cb  index.html
ec67154420792b4a114d2e72ed1c3a4db57ebd1e29fe58a24fdd2fd8885c7d76  README.md
262346a89618be790d73ad86f7620eb4555c15d01fec18128837d9d005ec6c5f  ROADMAP.md
92d73b29960f0577fa8d0af1b53df7a192782bc9fa4fd59fd280e4451ca0978b  SKILLS.md
40649d44fb3ee46b4824843d3e019581ae4a18fa5fad104097564f138882710b  package.json
90b018d2eb8d6bb6bc2d6fd5345a5eaecd54e72810cf35d0a0ca1ed768834c43  assets/router.js
c82ddb2d3cf77696b542eb775ecd9a251de64fa7f4e0fc0a9cb297541284787c  assets/keys.js
b8e41aa4f347c8cae4daa12efba75189aeee94765ea040e34880f77784681b35  assets/config.js
470a9d01731c609fc1b0efa9dde81215d430d105a9d4f5f19dee236359bba114  assets/proof.js
9f3bf239a5b236f6df14add2f1427f36ac03311575e1cd978c5bb1fd30a8b858  assets/app.js
e8776f9b8b48e1bbe7cb0a509fc3c8051292c70151196e3c68a1dd66061d1726  assets/app.css
4de67284322a5ae5a800f2d8443d1d548c6c896da0b68018b24bc2c1eecb5a99  assets/skills.js
230e73624502b376c518a08b23b89a89193cdcf8c73f8d45f9e2423cea1c9fc4  assets/engines.js
0c596169381e60e1bbc565120788aa3920821b4a2f6a2479186eba6a52f07c47  assets/prompts.js
00bd56b0251cc0c6ce2537da8fe5983d04cd5ff1baab552b1b5c7310562e25e5  tests/router.test.mjs
b8cb86b71dc73e52d18a55628fef3177192a4080e628349051ab8aab0fa14c70  tests/keys.test.mjs
e6e2e64949f2a1bc16383b55cf211d42df84705776d43246f2880af650bcbe63  tests/skills.test.mjs
0ab5363a878d2f27c7eea8c1c9d56ab82273191e29909c793a3bd078700c0364  tests/proof.test.mjs
8a2736e0d4543193479f986d34f324ab759d6884767d528f328cd03ed6e61d3d  tests/worker.test.mjs
7f5345cb8a4692d0e1ba406b82ab8bfd56d2a95d152d3f1a214d2bd96eb51050  worker/worker.js
ab9e408427c4692a51e597ec35e6b8c75865e81ceb3436ada5a6756e7e80aff7  worker/wrangler.toml
cc4b7b06c001dd081f89b9bb6ce1a8064fd02d2162f14355081ca788693dc3f8  worker/README.md
```

## درس اتعلمناه
جسم الـissue بيمر على JSON، وأي تسلسل «بايت-صفر» مكتوب في الكود بيتحوّل لبايت NUL حقيقي.
شالينا الحاجة دي من `app.js` (بقى بيستخدم `@@B` كعلامة مؤقتة)، وأي ملف جديد يتجنّب التسلسل ده.


## فحص بعد النشر

1. `curl -s -o /dev/null -w "%{http_code}" https://alambrator100k.github.io/Aql/assets/router.js` = 200.
2. اللينك الحي: `assets/app.js` لازم يحتوي `router.js`.
3. من الشات (بدون تحميل الموديل): `12 km to mile` يرد 7.456454، و`#e6c076` يرد rgb وhsl، و`2026-12-12 to 2027-01-15` يرد 34 يوم.
4. رسالة عادية قبل تحميل المحرك: رد يشرح التحميل ويقترح مهارات — من غير ما يبدأ تحميل.