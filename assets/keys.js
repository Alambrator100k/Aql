// مدير المفاتيح — منطق نقي (بدون DOM) عشان يتختبر.
// كل مفتاح بيفضل على جهاز المستخدم في localStorage. مفيش مفتاح بيدخل المستودع.

import { PROVIDERS as CATALOG } from './remote.js';
import { proofFor } from './proof.js?v=0412d';

function fromCatalog(id, name) {
  const p = CATALOG.find(x => x.id === id);
  return { id, name, base: p.base, model: p.model, needsKey: true, keyUrl: p.keyUrl, note: p.note };
}

export const KEY_PROVIDERS = [
  fromCatalog('groq', 'Groq'),
  {
    id: 'gemini',
    name: 'Gemini',
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-3.8-flash',
    needsKey: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    note: 'مفتاح مجاني من Google AI Studio. اسم الموديل بيتغير، عدّله لو الاختبار رفض.'
  },
  fromCatalog('openrouter', 'OpenRouter'),
  {
    id: 'cohere',
    name: 'Cohere',
    base: 'https://api.cohere.ai/compatibility/v1',
    model: 'command-a-03-2025',
    needsKey: true,
    keyUrl: 'https://dashboard.cohere.com/api-keys',
    note: 'خطة تجريبية مجانية بحدود استخدام.'
  },
  {
    id: 'proxy',
    name: 'بروكسي Cloudflare',
    base: '',
    model: 'openai/gpt-oss-20b',
    needsKey: false,
    note: 'تحط هنا رابط الـWorker بتاعك. المفتاح الحقيقي محفوظ جوه Cloudflare، مش في المتصفح.'
  },
  {
    id: 'custom',
    name: 'أي خدمة متوافقة',
    base: '',
    model: '',
    needsKey: true,
    note: 'أي API متوافق مع OpenAI: انت بتكتب العنوان والموديل.'
  }
];

export const PROVIDER_MODELS = {
  groq: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
  gemini: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'],
  openrouter: ['meta-llama/llama-3.3-70b-instruct:free', 'google/gemini-2.0-flash-exp:free'],
  cohere: ['command-a-03-2025', 'command-r-plus-08-2024'],
  proxy: ['groq/openai/gpt-oss-20b', 'groq/openai/gpt-oss-120b', 'gemini/gemini-3.8-flash', 'cohere/command-a-03-2025'],
  custom: []
};

export function modelsFor(id) {
  return PROVIDER_MODELS[id] || [];
}

export function provider(id) {
  return KEY_PROVIDERS.find(p => p.id === id) || null;
}

export function maskKey(key) {
  const k = String(key || '');
  if (!k) return '(من غير مفتاح)';
  if (k.length <= 6) return '••••';
  return '••••' + k.slice(-4);
}

let counter = 0;
function newId() {
  counter += 1;
  return 'k' + Date.now().toString(36) + counter.toString(36);
}

// التحقق من مدخلات المفتاح قبل الحفظ.
export function validateEntry(input = {}) {
  const errors = [];
  const p = provider(input.provider);
  if (!p) errors.push('اختار مزود.');
  const label = String(input.label || '').trim();
  if (!label) errors.push('اكتب اسم للمفتاح عشان تعرفه بعدين.');
  const base = String(input.base || (p ? p.base : '')).trim();
  const model = String(input.model || (p ? p.model : '')).trim();
  const key = String(input.key || '').trim();
  if (!base) errors.push('العنوان (base URL) مطلوب.');
  else if (!/^https:\/\//i.test(base)) errors.push('العنوان لازم يبدأ بـhttps://');
  if (!model) errors.push('اسم الموديل مطلوب.');
  if (p && p.needsKey && !key) errors.push('المفتاح مطلوب للمزود ده.');
  if (key && /\s/.test(key)) errors.push('المفتاح فيه مسافة — تأكد إنك نسخته كامل.');
  if (!['private', 'shared'].includes(input.scope)) errors.push('حدد نوع المفتاح: خاص ولا مشترك.');
  return { ok: errors.length === 0, errors };
}

export function makeEntry(input = {}) {
  const v = validateEntry(input);
  if (!v.ok) return { ok: false, errors: v.errors };
  const p = provider(input.provider);
  return {
    ok: true,
    entry: {
      id: input.id || newId(),
      label: String(input.label).trim(),
      provider: input.provider,
      base: String(input.base || p.base).trim().replace(/\/+$/, ''),
      model: String(input.model || p.model).trim(),
      key: String(input.key || '').trim(),
      scope: input.scope,
      createdAt: input.createdAt || Date.now(),
      lastTest: input.lastTest || null
    }
  };
}

export function upsertKey(list = [], entry) {
  const i = list.findIndex(k => k.id === entry.id);
  if (i === -1) return [...list, entry];
  const out = list.slice();
  out[i] = entry;
  return out;
}

export function removeKey(list = [], id) {
  return list.filter(k => k.id !== id);
}

export function keysByScope(list = [], scope) {
  return list.filter(k => k.scope === scope);
}

export function activeKey(state = {}) {
  const keys = state.keys || [];
  return keys.find(k => k.id === state.activeKeyId) || null;
}

export function describeActive(state = {}) {
  if (state.settings && state.settings.engine === 'local') return 'المحرك المحلي على جهازك';
  const k = activeKey(state);
  if (!k) return 'مفيش مفتاح نشط';
  const slot = k.scope === 'shared' ? 'مفاتيح مشتركة' : 'مفاتيحك';
  const p = provider(k.provider);
  return slot + ' › ' + (p ? p.name : k.provider) + ' — ' + k.label;
}

// بيحوّل المفتاح النشط لإعدادات المحرك السحابي.
export function engineConfigFromKey(entry) {
  if (!entry) return null;
  return { apiBase: entry.base, apiKey: entry.key || '', apiModel: entry.model };
}

// نداء واحد حقيقي لاختبار المفتاح.
export async function testKey(entry, fetchImpl = globalThis.fetch) {
  if (!entry) return { ok: false, message: 'مفيش مفتاح متسجل.' };
  const p = provider(entry.provider);
  const needsKey = p ? p.needsKey : true;
  if (needsKey && !entry.key) return { ok: false, message: 'المفتاح فاضي.' };
  const base = String(entry.base || '').replace(/\/+$/, '');
  if (!base) return { ok: false, message: 'مفيش عنوان للسيرفر.' };
  try {
    const proof = await proofFor(base, fetchImpl);
    const res = await fetchImpl(base + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(entry.key ? { 'Authorization': 'Bearer ' + entry.key } : {}),
        ...(proof ? { 'X-Aql-Proof': proof } : {})
      },
      body: JSON.stringify({
        model: entry.model,
        messages: [{ role: 'user', content: 'قول: تمام' }],
        max_tokens: 8,
        stream: false
      })
    });
    if (!res || !res.ok) {
      const code = res ? res.status : '?';
      const body = res && res.text ? await res.text().catch(() => '') : '';
      const hint =
        code === 401 || code === 403 ? 'المفتاح مرفوض — تأكد إنك نسخته كامل.' :
        code === 404 ? 'العنوان أو اسم الموديل غلط.' :
        code === 429 ? 'وصلت لحد الاستخدام المجاني دلوقتي.' :
        code === 400 ? 'الطلب مرفوض — غالبًا اسم الموديل.' : '';
      return { ok: false, message: `السيرفر رجّع ${code}. ${hint} ${String(body).slice(0, 120)}`.trim() };
    }
    const j = await res.json();
    const txt = (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
    return { ok: true, message: 'شغال. رد الموديل: ' + (String(txt).trim() || '(رد فاضي)') };
  } catch (e) {
    return { ok: false, message: 'مش قادر أوصل للسيرفر: ' + (e && e.message ? e.message : String(e)) };
  }
}

// ترتيب الأولوية: مفتاح المستخدم الخاص أولًا، وبعده البروكسي المشترك، وبعده مفيش.
export function resolveEngine(state = {}, sharedProxyUrl = '') {
  const k = activeKey(state);
  if (k && k.scope === 'private') {
    return { source: 'own', config: engineConfigFromKey(k), entry: k };
  }
  const proxy = keysByScope(state.keys || [], 'shared').find(x => x.provider === 'proxy' && x.base);
  if (proxy) {
    return { source: 'shared', config: { apiBase: proxy.base, apiKey: '', apiModel: proxy.model }, entry: proxy };
  }
  if (sharedProxyUrl) {
    return { source: 'shared', config: { apiBase: sharedProxyUrl, apiKey: '', apiModel: (state.settings && state.settings.sharedModel) || '' }, entry: null };
  }
  return { source: 'none', config: null, entry: null };
}