// إعدادات النشر — مفيش أي مفتاح هنا، ولا هيتحط.
// SHARED_PROXY_URL: رابط Cloudflare Worker اللي بيحتفظ بالمفاتيح الجاهزة جوه Cloudflare.
// الـWorker بيطلب تحدي Proof-of-Work قبل كل طلب، وبيتحقق من الحصص والكوتا اليومية.
export const SHARED_PROXY_URL = 'https://aql-proxy.alambrator.workers.dev/v1';
export const SHARED_MODEL = 'groq/openai/gpt-oss-20b';