// راوتر المهارات — دالة نقية (بدون DOM وبدون شبكة) عشان تتختبر لوحدها.
// بيرجّع { id, arg } لو الرسالة بتاعة مهارة، أو null لو محتاجة الموديل.

const MATH_ONLY = /^[\d\s+\-*/^%().٠-٩×÷,]+$/;
const HAS_MATH_OP = /[+\-*/^×÷]/;

export function detectSkill(text) {
  const t = String(text || '').trim();
  if (!t) return null;

  // ١) ذاكرة: «افتكر إن…»
  const mem = t.match(/^(?:افتكر|اتذكر|تذكر|خد بالك)\s+(?:إن|ان|أن)?\s*([\s\S]+)$/);
  if (mem && mem[1].trim().length > 2) return { id: 'remember', arg: mem[1].trim() };

  // ٢) الوقت والتاريخ
  if (/^(الوقت|الساعة|التاريخ|النهاردة|اليوم)(\s|$|\؟|\?)/.test(t) && t.length < 24) return { id: 'time', arg: '' };

  // ٣) تواريخ — قبل الحاسبة عشان «2026-12-12» ميتحسبش طرح
  if (/\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(t) && /(to|\+|-|إلى|الى)/i.test(t)) return { id: 'dates', arg: t };

  // ٤) تحويل وحدات: «12 km to mile»
  if (/\d\s*[a-zA-Z°]{1,5}\s*(?:to|في|إلى|الى)\s*[a-zA-Z°]{1,5}/i.test(t) && t.length < 48) {
    return { id: 'units', arg: t };
  }

  // ٥) لينك
  if (/^https?:\/\/\S+$/i.test(t) || /^www\.\S+\.\S+/i.test(t) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t)) {
    return { id: 'url', arg: t };
  }

  // ٦) لون
  if (/^#?[0-9a-f]{6}$/i.test(t) || /^\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}$/.test(t)) {
    return { id: 'color', arg: t };
  }

  // ٧) JSON
  if (/^[[{]/.test(t) && /[\]}]$/.test(t) && t.length > 3) return { id: 'json', arg: t };

  // ٨) توليد كلمة سر
  const pw = t.match(/^(?:كلمة\s*سر|باسورد|password)\s*(\d{1,2})?$/i);
  if (pw) return { id: 'password', arg: pw[1] || '18' };

  // ٩) إحصاء نص
  const cnt = t.match(/^(?:عد|احسب)\s+(?:الكلمات|كلمات)\s*[:：]?\s*([\s\S]+)$/);
  if (cnt) return { id: 'text', arg: cnt[1] };

  // ١٠) حاسبة خالصة
  if (MATH_ONLY.test(t) && /[\d٠-٩]/.test(t) && HAS_MATH_OP.test(t)) return { id: 'calc', arg: t };

  return null;
}