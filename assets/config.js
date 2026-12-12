// إعدادات النشر — مفيش أي مفتاح هنا، ولا هيتحط.
// SHARED_PROXY_URL: رابط Cloudflare Worker اللي بيحتفظ بالمفاتيح الجاهزة جوه Cloudflare.
// سيبها فاضية لحد ما الـWorker ينتشر؛ وقتها الموقع بيقول للمستخدم إن المفاتيح الجاهزة مش متوصلة.
export const SHARED_PROXY_URL = '';
export const SHARED_MODEL = 'openai/gpt-oss-20b';