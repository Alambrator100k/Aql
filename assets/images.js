// توليد الصور — خدمة مجانية بدون مفتاح (Pollinations).
// الملف ده دوال نقية: مفيش DOM ومفيش شبكة، عشان يتختبر لوحده.

export const IMAGE_SERVICE = 'https://image.pollinations.ai/prompt/';
export const FREE_LIMIT_SECONDS = 45;

export const IMAGE_NOTICE =
  'الصورة بتتولد على خدمة مجانية عامة بدون مفتاح، يعني الوصف اللي بتكتبه بيخرج من جهازك للخدمة دي. مفيش صورة بتتحفظ عندنا.';

// الموديلات المتاحة على Workers AI بتاعنا (مفتوحة المصدر: FLUX.1 schnell من Black Forest Labs).
export const IMAGE_MODELS = [
  { id: 'flux-1-schnell', label: 'FLUX.1 schnell — سريع ومجاني' }
];

export const ASPECT_FOR_SIZE = { square: '1:1', portrait: '9:16', landscape: '16:9' };

export function imageRequestBody({ prompt = '', model = 'flux-1-schnell', aspect = '1:1', steps = 4, translate = true } = {}) {
  const text = String(prompt || '').trim();
  if (!text) throw new Error('اكتب وصف الصورة الأول.');
  if (text.length > 2048) throw new Error('الوصف أطول من ٢٠٤٨ حرف.');
  const m = IMAGE_MODELS.some(x => x.id === model) ? model : IMAGE_MODELS[0].id;
  const a = ASPECT_FOR_SIZE[aspect] || aspect || '1:1';
  return { prompt: text, model: m, aspect_ratio: a, steps, translate: translate !== false };
}

export const IMAGE_SIZES = [
  { id: 'square', label: 'مربع', w: 768, h: 768 },
  { id: 'portrait', label: 'طولي', w: 640, h: 896 },
  { id: 'landscape', label: 'عريض', w: 896, h: 640 }
];

export function clampDim(n, fallback = 768) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return fallback;
  return Math.min(1024, Math.max(256, Math.round(v / 8) * 8));
}

export function modelOf(id) {
  return IMAGE_MODELS.find(m => m.id === id) || IMAGE_MODELS[0];
}

export function sizeOf(id) {
  return IMAGE_SIZES.find(s => s.id === id) || IMAGE_SIZES[0];
}

export function buildImageUrl({ prompt = '', model = 'flux', width = 768, height = 768, seed = 42, nologo = true } = {}) {
  const text = String(prompt || '').trim().replace(/\s+/g, ' ');
  if (!text) throw new Error('اكتب وصف الصورة الأول.');
  if (text.length > 400) throw new Error('الوصف طويل أوي — ٤٠٠ حرف بالكتير.');
  const m = modelOf(model).id;
  const s = Number.isFinite(Number(seed)) ? Math.abs(Math.round(Number(seed))) % 2147483647 : 42;
  const params = new URLSearchParams();
  params.set('width', String(clampDim(width)));
  params.set('height', String(clampDim(height)));
  params.set('model', m);
  params.set('seed', String(s));
  if (nologo) params.set('nologo', 'true');
  return IMAGE_SERVICE + encodeURIComponent(text) + '?' + params.toString();
}

// رسالة عربية مفهومة من رد الخدمة. بتقبل نص الرد لأن الخدمة بترجّع JSON مع كود 402.
export function imageError(status, bodyText = '') {
  const body = String(bodyText || '');
  let retry = 0;
  let code = '';
  try {
    const j = JSON.parse(body);
    code = (j && j.error && j.error.code) || '';
    const msg = (j && j.error && j.error.message) || '';
    const m = /retry after\s+(\d+)\s*s/i.exec(msg);
    if (m) retry = Number(m[1]);
    if (code === 'FREE_LIMIT' && !retry) retry = FREE_LIMIT_SECONDS;
  } catch (e) { /* مش JSON */ }

  if (status === 402 || code === 'FREE_LIMIT') {
    const wait = retry || FREE_LIMIT_SECONDS;
    return { retryAfter: wait, message: `الخدمة المجانية بتسمح بصورة كل ${FREE_LIMIT_SECONDS} ثانية. استنى ${wait} ثانية وجرّب تاني.` };
  }
  if (status === 429) {
    return { retryAfter: retry || FREE_LIMIT_SECONDS, message: 'طلبات كتير على الخدمة المجانية دلوقتي. استنى شوية وجرّب تاني.' };
  }
  if (status >= 500) {
    return { retryAfter: 0, message: `خدمة الصور واقعة دلوقتي (${status}). جرّب بعد شوية.` };
  }
  if (status === 400) {
    return { retryAfter: 0, message: 'الوصف مش مقبول. بسّطه وجرّب تاني.' };
  }
  return { retryAfter: 0, message: `توليد الصورة فشل (${status || 'شبكة'}). جرّب تاني.` };
}

export function fileNameFor(prompt = '', seed = 42) {
  const words = String(prompt || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2)
    .slice(0, 4);
  const slug = words.length ? words.join('-') : 'aql-image';
  return `${slug}-${seed}.jpg`;
}

// «ارسم …» أو «صمم صورة …» → وصف الصورة
const IMAGE_INTENT = /^(?:ارسم|إرسم|ارسمل|صمم|اعمل)\s+(?:لي|لى)?\s*(?:صورة|صوره|صور)\s*(?:عن|لـ|ل|بتاعة|بـ)?\s*([\s\S]+)$/i;
const IMAGE_INTENT2 = /^(?:صورة|صوره)\s+(?:عن|لـ|ل|بتاعة)\s*([\s\S]+)$/i;
const IMAGE_INTENT3 = /^(?:ارسم|إرسم)\s+([\s\S]+)$/i;
// «ارسم خطة» مش صورة، دي كلمة مجازية.
const NOT_IMAGE = /^(?:لي|لى|خطة|خطه|لنا|كروكي|مخطط\s+شغل)/;

export function imageIntent(text) {
  const t = String(text || '').trim();
  const m = IMAGE_INTENT.exec(t) || IMAGE_INTENT2.exec(t);
  if (m) {
    const prompt = m[1].trim();
    return prompt.length > 2 ? prompt : null;
  }
  const m3 = IMAGE_INTENT3.exec(t);
  if (!m3) return null;
  const prompt = m3[1].trim();
  if (prompt.length < 3 || NOT_IMAGE.test(prompt)) return null;
  return prompt;
}

// مزودات الصور: اللي شغال مجانًا فعلًا، واللي مش متاح مجانًا.
export const IMAGE_PROVIDERS = [
  { id: 'pollinations', label: 'Pollinations', free: true, note: 'مجاني وبدون مفتاح' },
  { id: 'gemini', label: 'Gemini', free: false, note: 'موديلات الصور عند جوجل مش متاحة على الخطة المجانية' },
  { id: 'openrouter', label: 'OpenRouter', free: false, note: 'كل موديلات الصور عنده بفلوس' },
  { id: 'groq', label: 'Groq', free: false, note: 'Groq عنده نص وصوت بس، مفيش توليد صور' }
];

// الوصف العربي بيتوه في موديلات الصور، فلازم يتترجم لإنجليزي قبل ما يتبعت.
export function hasArabic(text = '') {
  return /[\u0600-\u06FF]/.test(String(text || ''));
}

export function translationPrompt(prompt = '') {
  return [
    'Translate this image description into English for an image generation model.',
    'Reply with the English description only, one line, no quotes, no explanation, no extra words.',
    'Keep it visual and concrete.',
    '',
    String(prompt || '')
  ].join('\n');
}

// ينضّف رد الترجمة: يشيل علامات التنصيص والأسطر الزيادة.
export function cleanPrompt(text = '') {
  return String(text || '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/^["'«»“”]+|["'«»“”]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
}
