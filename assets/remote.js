// المحرك السحابي — إعدادات جاهزة لمزودين بمفتاح مجاني.
// كل الحسابات هنا نقية (بتاخد fetch كمدخل) عشان تتختبر من غير شبكة.
// ملاحظة أمنية: المفتاح بيفضل في localStorage على جهاز المستخدم، ومش بيتحط في الكود ولا في المستودع.

export const PROVIDERS = [
  {
    id: 'groq',
    title: 'Groq — مفتاح مجاني',
    base: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-20b',
    keyUrl: 'https://console.groq.com/keys',
    note: 'خطة مجانية بحدود استخدام، وسرعة رد عالية. الموديل الافتراضي gpt-oss-20b.'
  },
  {
    id: 'openrouter',
    title: 'OpenRouter — مفتاح مجاني',
    base: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    keyUrl: 'https://openrouter.ai/keys',
    note: 'فيه موديلات مجانية كتير، وأسماءها بتتغير؛ لو السيرفر رفض الاسم غيّره من إعدادات الموديل.'
  }
];

export function getProvider(id) {
  return PROVIDERS.find(p => p.id === id) || null;
}

export function isConfigured(s = {}) {
  return !!(s.apiBase && s.apiKey && s.apiModel);
}

// بيرجّع نسخة جديدة من الإعدادات بمزود معيّن مطبّق عليها.
export function applyProvider(settings = {}, id) {
  const p = getProvider(id);
  if (!p) return { ...settings };
  return { ...settings, engine: 'remote', apiBase: p.base, apiModel: p.model };
}

export async function testConnection(settings = {}, fetchImpl = globalThis.fetch) {
  if (!isConfigured(settings)) {
    return { ok: false, message: 'كمّل العنوان والمفتاح واسم الموديل الأول.' };
  }
  const base = String(settings.apiBase).replace(/\/+$/, '');
  try {
    const res = await fetchImpl(base + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + settings.apiKey
      },
      body: JSON.stringify({
        model: settings.apiModel,
        messages: [{ role: 'user', content: 'قول: تمام' }],
        max_tokens: 8,
        stream: false
      })
    });
    if (!res || !res.ok) {
      const code = res ? res.status : '?';
      const body = res && res.text ? await res.text().catch(() => '') : '';
      const hint = code === 401 || code === 403
        ? 'المفتاح مرفوض — تأكد إنك نسخته كامل.'
        : code === 404
          ? 'العنوان أو اسم الموديل غلط.'
          : code === 429
            ? 'وصلت لحد الاستخدام المجاني دلوقتي — استنى شوية.'
            : '';
      return { ok: false, message: `السيرفر رجّع ${code}. ${hint} ${String(body).slice(0, 140)}`.trim() };
    }
    const j = await res.json();
    const txt = (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
    return { ok: true, message: 'الاتصال شغال. رد الموديل: ' + (txt.trim() || '(رد فاضي)') };
  } catch (e) {
    return { ok: false, message: 'مش قادر أوصل للسيرفر: ' + (e && e.message ? e.message : String(e)) };
  }
}