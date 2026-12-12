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

  // ٢.٥) العمر — قبل التواريخ عشان «عمري 2007-11-12» ميتحسبش فرق تواريخ
  if (/(?:عمري|العمر|سنّي|سني)\s+\d{4}[-\/]/.test(t) || /^(?:عمري|العمر)\s*\d{4}[-\/]\d{1,2}[-\/]\d{1,2}/.test(t)) return { id: 'age', arg: t };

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

  // ٩.٥) نسبة وخصم — قبل الحاسبة عشان «800 - 15%» ميتحسبش طرح
  if (/^\d+(?:\.\d+)?\s*%\s*(?:من|of)\s*\d/i.test(t)) return { id: 'percent', arg: t };
  if (/^\d+(?:\.\d+)?\s*[+\-]\s*\d+(?:\.\d+)?\s*%$/.test(t)) return { id: 'percent', arg: t };

  // كتلة الجسم
  if (/^(?:bmi|كتلة)\s+\d/i.test(t)) return { id: 'bmi', arg: t.replace(/^(?:bmi|كتلة)\s+/i, '') };

  // تقسيم مبلغ
  if (/^\d+(?:\.\d+)?\s*(?:على|بين)\s*\d+$/.test(t)) return { id: 'split', arg: t };

  // اختيار عشوائي
  if (/^(?:من\s*\d+\s*(?:ل|إلى|الى)[ـ\s]*\d+|اختار|اختر|random)/i.test(t)) return { id: 'random', arg: t };

  // أرقام رومانية
  if (/^[IVXLCDM]{2,}$/.test(t) || /^(?:روماني|roman)\s/i.test(t)) return { id: 'roman', arg: t };

  // ١٠) حاسبة خالصة
  if (MATH_ONLY.test(t) && /[\d٠-٩]/.test(t) && HAS_MATH_OP.test(t)) return { id: 'calc', arg: t };

  return null;
}

/* ---------- رد بديل لما مفيش محرك ---------- */

const GREETING = /^(?:السلام|سلام|مرحب|أهل|اهل|هاي|هلا|hi|hello|hey|صباح|مساء|إزي|ازي|عامل|إيه الأخبار)/i;

export function isGreeting(text) {
  return GREETING.test(String(text || '').trim());
}

// بيرجّع نص الرد لما مفيش محرك جاهز. الحالة كلها بتتبعت كمدخلات عشان الدالة تفضل نقية وتتختبر.
export function fallbackReply({
  text = '',
  engineKind = 'local',
  engineReady = false,
  remoteConfigured = false,
  localSupported = true
} = {}) {
  const out = [];
  if (isGreeting(text)) out.push('وعليكم السلام ورحمة الله. أهلاً بيك في عقل.');
  if (!engineReady) {
    if (engineKind === 'remote') {
      out.push(remoteConfigured
        ? 'المحرك السحابي مش جاهز دلوقتي — راجع العنوان والمفتاح في الإعدادات.'
        : 'انت مختار المحرك السحابي، وبياناته لسه ناقصة (العنوان والمفتاح واسم الموديل). كمّلها من الإعدادات، أو ارجع للمحرك المحلي من فوق.');
    } else if (!localSupported) {
      out.push('المحرك المحلي مش مدعوم في المتصفح ده، فمش هقدر أرد على الكلام العادي هنا. لو فتحت اللينك في Chrome حديث ممكن يشتغل.');
    } else {
      out.push('المحرك المحلي لسه مش محمّل، فمش هقدر أرد على الكلام العادي. اضغط «حمّل المحرك» فوق — تحميل مرة واحدة وبعدها بيشتغل على جهازك.');
    }
  }
  out.push('');
  out.push('وفي كل الأحوال المهارات شغالة فورًا من غير موديل، جرّب:');
  out.push('- `1250*8+300`');
  out.push('- `2026-12-12 to 2027-01-15`');
  out.push('- `12 km to mile`');
  out.push('- `#e6c076`');
  out.push('- `https://example.com/login?u=a@b`');
  out.push('- `كلمة سر 20`');
  return out.join('\n');
}