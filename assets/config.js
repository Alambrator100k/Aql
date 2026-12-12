// إعدادات النشر — مفيش أي مفتاح هنا، ولا هيتحط.
// SHARED_PROXY_URL: رابط Cloudflare Worker اللي بيحتفظ بالمفاتيح الجاهزة جوه Cloudflare.
// الـWorker بيطلب تحدي Proof-of-Work قبل كل طلب، وبيتحقق من الحصص والكوتا اليومية.
export const SHARED_PROXY_URL = 'https://aql-proxy.alambrator.workers.dev/v1';
export const SHARED_MODEL = 'groq/openai/gpt-oss-20b';

// مواقع أيمن — كل رابط هنا اتأكد إنه بيرد 200 قبل ما يتكتب (١٢ ديسمبر ٢٠٢٦).
export const SITES = [
  {
    id: 'portfolio',
    name: 'البورتفوليو',
    url: 'https://alambrator100k.github.io/',
    desc: 'البورتفوليو السينمائي بتاع أيمن، بأسلوب مظلم وأقسام شغل.',
    tags: ['بورتفوليو', 'تصميم', 'portfolio']
  },
  {
    id: 'personal',
    name: 'الموقع الشخصي',
    url: 'https://alambrator100k.github.io/Ayman-Abu-Zeid/',
    desc: 'صفحة تعريف بأيمن: مطور سوفت ويير ومهتم بالأمن السيبراني.',
    tags: ['شخصي', 'تعريف', 'personal']
  },
  {
    id: 'borg-el-arab',
    name: 'منصة برج العرب',
    url: 'https://alambrator100k.github.io/For-technology-/',
    desc: 'منصة كلية تكنولوجيا الصناعة والطاقة ببرج العرب، دفعة ٢٠٢٦/٢٠٢٧.',
    tags: ['دراسة', 'كلية', 'برج العرب']
  },
  {
    id: 'inventory-pro',
    name: 'Inventory Pro',
    url: 'https://alambrator100k.github.io/inventory-pro/',
    desc: 'منصة إدارة مخازن وصيدليات ومحلات: أصناف وكميات وتقارير.',
    tags: ['أدوات', 'مخازن', 'إدارة']
  },
  {
    id: 'kashkouli',
    name: 'كشكولي',
    url: 'https://alambrator100k.github.io/Mohammed-Fare/',
    desc: 'برنامج إدارة محل ملابس: مبيعات وحسابات.',
    tags: ['أدوات', 'بيع', 'محل']
  },
  {
    id: 'math-master',
    name: 'أكاديمية الرياضيات',
    url: 'https://alambrator100k.github.io/-MATH-MASTER/',
    desc: 'منصة رياضيات بتدريبات ومستويات تقدّم.',
    tags: ['دراسة', 'رياضيات', 'تدريب']
  },
  {
    id: 'nafas',
    name: 'نَفَس',
    url: 'https://alambrator100k.github.io/NFC/',
    desc: 'موقع مساعدة على الإقلاع عن التدخين بـ١٠٠ يوم.',
    tags: ['صحة', 'تدخين', 'nafas']
  },
  {
    id: 'nafas-pro',
    name: 'نَفَس برو',
    url: 'https://alambrator100k.github.io/same/',
    desc: 'نسخة تانية من نَفَس: ١٠٠ يوم بلا دخان.',
    tags: ['صحة', 'تدخين', 'nafas']
  },
  {
    id: 'rat-as',
    name: 'RAT-AS',
    url: 'https://alambrator100k.github.io/RAT-AS/',
    desc: 'مختبر محاكاة أمن سيبراني وتوعية بالمخاطر.',
    tags: ['أمن', 'محاكاة', 'سيبراني']
  },
  {
    id: 'workshops',
    name: 'الورش التأسيسية',
    url: 'https://alambrator100k.github.io/Workshops/',
    desc: 'منصة مذاكرة وورش تأسيسية للمواد.',
    tags: ['دراسة', 'ورش', 'مذاكرة']
  }
];
