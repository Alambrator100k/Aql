# قائمة النشر

آخر نسخة على اللينك: **v0.1.1** (متحقق منها)
النسخة الجاهزة: **v0.2** — المهارات شغالة فورًا من غير موديل

## إزاي النشر بيحصل
كل ملف ليه issue عنوانه `LIBFILE:<path>:<n>` وجسمه محتوى الملف (من غير سطر أخير — الـworkflow بيلزق من غير ما يضيف).
الأحدث لكل (path, n) هو اللي يكسب. الـworkflow: `.github/workflows/libfile.yml`.

## الملفات في دفعة v0.2

| الملف | إيه الجديد |
| --- | --- |
| `assets/router.js` | جديد: راوتر المهارات (دالة نقية بدون DOM) |
| `assets/app.js` | بيستخدم الراوتر + رد واضح لو المحرك مش محمّل بدل ما يبدأ تحميل من نفسه |
| `tests/router.test.mjs` | جديد: ١٢ اختبار للراوتر |
| `README.md` | قسم الاختبارات + جدول الميزات (١٤ مهارة، مهارات فورية) |
| `ROADMAP.md` | سجل v0.2 |
| `package.json` | الإصدار 0.2.0 |

## البصمات

```
SHA256 (بايتات الملف المحلي؛ الملف على جيت هاب أقل بايت واحد = السطر الأخير)
de451099adc9ef4d3a64c461b55f1e97c9915a21e9e0596e07d27da73620206f  index.html
6fd04aa65101fd45c2122fafe9db452304308ad8d3b353a7f0fa3c8e784d7b19  README.md
8657f1fec36d1d55ebd4cbabcd90172c7f093c75bf1f46c2fa2ae361cc61833b  ROADMAP.md
4c17c45f88e531c510249bf5bbbe4c10aa3635243a5bfd03da0333aeb932c99d  SKILLS.md
40649d44fb3ee46b4824843d3e019581ae4a18fa5fad104097564f138882710b  package.json
86b966536b6d278a59e249b730f047b5f502b14466b1a806ebea71a329c6258f  router.js
db45eb2ca6b4a9c3952743479fd2bb6698c4d38ea4f08a888870175c8208a203  app.js
1419bc2e0681ceca1d5e494f8ee5c89fc4d876606cce6857a6ee4a1fe6a5295b  router.test.mjs
```

## فحص بعد النشر

1. `curl -s -o /dev/null -w "%{http_code}" https://alambrator100k.github.io/Aql/assets/router.js` = 200.
2. اللينك الحي: `assets/app.js` لازم يحتوي `router.js`.
3. من الشات (بدون تحميل الموديل): `12 km to mile` يرد 7.456454، و`#e6c076` يرد rgb وhsl، و`2026-12-12 to 2027-01-15` يرد 34 يوم.
4. رسالة عادية قبل تحميل المحرك: رد يشرح التحميل ويقترح مهارات — من غير ما يبدأ تحميل.