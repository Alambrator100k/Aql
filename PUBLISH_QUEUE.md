# قائمة النشر

آخر نسخة على اللينك: **v0.8**
النسخة الجاهزة: **v0.8** — بروكسي شغال + توليد صور + فريق بمراجع + بدائل تلقائية

## دفعة v0.8

| الملف | إيه الجديد |
| --- | --- |
| `assets/config.js` | رابط البروكسي الحقيقي: https://aql-proxy.alambrator.workers.dev/v1 |
| `assets/catalog.js` | عرض اسم الموديل من غير بادئة المزود (`splitModel`) |
| `assets/images.js` | جديد: بناء رابط الصورة، رسائل الأخطاء، اسم الملف، كشف «ارسم …» |
| `assets/crew.js` | جديد: برومبت المراجع، اختيار المراجع، كشف الخلاف، ملخص الفريق |
| `assets/fallback.js` | جديد: سلسلة البدائل وسبب الفشل |
| `assets/changelog.js` | جديد: سجل الإصدارات اللي بيتعرض جوه الصفحة |
| `assets/app.js` | صور + فريق + بدائل + طول الرد والحرارة |
| `assets/app.css` | ستايل الصور وبطاقة المراجع وسجل الإصدارات |
| `index.html` | زر «صورة» و«فريق»، نافذة الصور، إعدادات الرد |
| `tests/images.test.mjs` | جديد: ١٢ اختبار |
| `tests/crew.test.mjs` | جديد: ١٠ اختبارات |
| `tests/fallback.test.mjs` | جديد: ٩ اختبارات |
| `CREDITS.md` | جديد: شكر وتراخيص المشاريع المفتوحة |
| `README.md` / `ROADMAP.md` | تحديث الحالة لـ v0.8 |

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
fdd32240662744c656fd56fc28995b0a0210bd3311c290ac2985e8c43b222637  index.html
27ec8db3d1f64c36225e370ed50c2070efb15411677e23a757ff0a3b829655b5  README.md
d2c0638cc813d5b6c5686817403d7549049a7abed79adfb4b13bfa27e15cb610  ROADMAP.md
92d73b29960f0577fa8d0af1b53df7a192782bc9fa4fd59fd280e4451ca0978b  SKILLS.md
40649d44fb3ee46b4824843d3e019581ae4a18fa5fad104097564f138882710b  package.json
90b018d2eb8d6bb6bc2d6fd5345a5eaecd54e72810cf35d0a0ca1ed768834c43  assets/router.js
a5c6d358faadf9db83b9d3f3194a9c52457fb69f33f7e6715b4dd617b12cb0ae  assets/keys.js
254ebafa9598226132ccc91f6bc614968aaf98baed250a050a058480fa5cfa4e  assets/catalog.js
470a9d01731c609fc1b0efa9dde81215d430d105a9d4f5f19dee236359bba114  assets/proof.js
b8e41aa4f347c8cae4daa12efba75189aeee94765ea040e34880f77784681b35  assets/config.js
baf383e7e6064eccceda3cfb52d3729a0d77d79190b04fb40a9e38868015cfb8  assets/app.js
610bf8f4044b561c76a4c535efc98153d10c5c0d5130d3d9116187fb04bb7ccc  assets/app.css
4de67284322a5ae5a800f2d8443d1d548c6c896da0b68018b24bc2c1eecb5a99  assets/skills.js
3b90e27f1cee89c2166e61c47c3b00fb61edfe20fd39651fe905089d786eb071  assets/engines.js
0c596169381e60e1bbc565120788aa3920821b4a2f6a2479186eba6a52f07c47  assets/prompts.js
00bd56b0251cc0c6ce2537da8fe5983d04cd5ff1baab552b1b5c7310562e25e5  tests/router.test.mjs
b8cb86b71dc73e52d18a55628fef3177192a4080e628349051ab8aab0fa14c70  tests/keys.test.mjs
e6e2e64949f2a1bc16383b55cf211d42df84705776d43246f2880af650bcbe63  tests/skills.test.mjs
0ab5363a878d2f27c7eea8c1c9d56ab82273191e29909c793a3bd078700c0364  tests/proof.test.mjs
161eee98fa831a46d47de2823ad55d7e6234158fd772e2130bf3103d9fb449d2  tests/worker.test.mjs
e2a0c8308b376e75a25f447a3c12a9757fa44c810041cda9ea6c8781702bb52f  tests/catalog.test.mjs
72c68d7fb61bb6d6278858428c0fc4c87a7407da217f66120457c8acb9ca9a5d  worker/worker.js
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