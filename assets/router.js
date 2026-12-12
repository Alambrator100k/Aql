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

// فحص اللينك على جهاز المستخدم (متضمّن هنا لأن router.js من الملفات المسموح نشرها) — قواعد شفافة بدون سيرفر.
// كل قاعدة ليها سبب مكتوب بالمصري، عشان الحكم يبقى مفهوم ومش صندوق أسود.

const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'cutt.ly', 'rb.gy', 'is.gd', 'shorturl.at', 'tiny.cc', 'bitly.com'];
const RISKY_TLDS = ['zip', 'mov', 'top', 'xyz', 'click', 'link', 'gq', 'tk', 'ml', 'cf', 'work', 'rest', 'buzz', 'monster'];
const BRANDS = ['google', 'facebook', 'whatsapp', 'telegram', 'instagram', 'paypal', 'microsoft', 'apple', 'amazon', 'netflix', 'binance', 'vodafone', 'instapay', 'gmail'];
const LOGIN_WORDS = ['login', 'signin', 'verify', 'secure', 'update', 'account', 'wallet', 'password', 'confirm', 'bank', 'auth'];

// استبدال الحروف المتشابهة (homoglyph) بأصلها اللاتيني.
const HOMO = { '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '$': 's', '@': 'a', 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j' };

export function deHomoglyph(s = '') {
  return String(s).toLowerCase().split('').map(ch => HOMO[ch] || ch).join('');
}

export function levenshtein(a = '', b = '') {
  const s = String(a), t = String(b);
  const m = s.length, n = t.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev; prev = cur; cur = tmp;
  }
  return prev[n];
}

function brandInHost(host = '') {
  const flat = deHomoglyph(host.replace(/[.\-_]/g, ''));
  for (const b of BRANDS) {
    if (flat.includes(b) && !host.endsWith(b + '.com')) return b;
  }
  return '';
}

// بيرجّع { verdict, level, score, reasons[] } — level من 0 (هادي) لـ3 (خطر عالي).
export function scanUrl(input = '', { sites = [] } = {}) {
  const reasons = [];
  let score = 0;
  const raw = String(input || '').trim();
  let u;
  try { u = new URL(raw); } catch (e) { return { verdict: 'اللينك مش صالح', level: 1, score: 1, reasons: ['مش لينك مفهوم، مش هقدر أفحصه.'], parsed: null }; }

  const host = u.hostname.toLowerCase();
  const path = (u.pathname || '').toLowerCase();
  const query = (u.search || '').toLowerCase();

  if (u.protocol !== 'https:') { score += 2; reasons.push('اللينك مش مشفّر (http) — أي بيانات تكتبها ممكن تتشاف في الطريق.'); }

  if (host.startsWith('xn--') || /[^\x00-\x7F]/.test(host)) {
    score += 3;
    reasons.push('اسم الموقع فيه حروف مش لاتينية أو مشفّر (punycode) — دي طريقة معروفة لانتحال شكل مواقع كبيرة.');
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    score += 2;
    reasons.push('اللينك بيروح على عنوان IP مش اسم موقع — نادر جدًا في الخدمات الحقيقية.');
  }

  if (raw.includes('@') && raw.indexOf('@') < raw.indexOf(host) + host.length) {
    score += 3;
    reasons.push('فيه علامة @ قبل اسم الموقع — خدعة بتخلي المتصفح يروح لمكان تاني غير اللي مكتوب.');
  }

  const tld = host.split('.').pop();
  if (RISKY_TLDS.includes(tld)) { score += 2; reasons.push('امتداد الموقع (' + tld + ') من الامتدادات اللي بتستخدم كتير في صفحات النصب.'); }

  if (SHORTENERS.includes(host)) { score += 1; reasons.push('ده لينك مختصر، بيخفي المكان الحقيقي اللي هتروحله.'); }

  const brand = brandInHost(host);
  if (brand) { score += 3; reasons.push('اسم الموقع فيه اسم "' + brand + '" وهو مش الموقع الرسمي بتاعه — احتمال انتحال.'); }

  for (const site of sites || []) {
    try {
      const realHost = new URL(site.url).hostname.toLowerCase();
      if (host === realHost) continue;
      if (levenshtein(deHomoglyph(host), deHomoglyph(realHost)) <= 2 && host !== realHost) {
        score += 3;
        reasons.push('اسم الموقع قريب جدًا من «' + site.name + '» (' + realHost + ') بفرق حرف أو اتنين — ده تشابه مقصود.');
        break;
      }
    } catch (e) { /* موقع مش صالح */ }
  }

  const labels = host.split('.').filter(Boolean);
  if (labels.length >= 4) { score += 1; reasons.push('اسم الموقع فيه ' + labels.length + ' أجزاء — بيتستخدم لتضليل القراءة السريعة.'); }

  if (host.length >= 40) { score += 1; reasons.push('اسم الموقع طويل بشكل غير معتاد (' + host.length + ' حرف).'); }

  const loginHit = LOGIN_WORDS.find(w => path.includes(w) || query.includes(w));
  if (loginHit) { score += 1; reasons.push('المسار أو الباراميترز فيها كلمة «' + loginHit + '» — نمط شائع في صفحات سرقة الحسابات.'); }

  if (/[?&](u|email|mail|user)=/.test(query)) { score += 1; reasons.push('اللينك شايل بريد أو اسم مستخدم جوه الباراميترز.'); }

  if (/\d{4,}/.test(path) && path.length > 24) { score += 1; reasons.push('المسار فيه أرقام طويلة — شكله مسار مولّد آليًا.'); }

  let verdict, level;
  if (score >= 6) { verdict = 'خطر عالي — متفتحوش من هنا'; level = 3; }
  else if (score >= 3) { verdict = 'مشبوه — خد حذرك'; level = 2; }
  else if (score >= 1) { verdict = 'محتاج تدقيق'; level = 1; }
  else { verdict = 'مفيش علامات خطر واضحة من الفحص المحلي'; level = 0; }

  if (!reasons.length) reasons.push('مفيش حاجة غريبة في شكل اللينك: مشفّر، اسمه معقول، ومفيش خدع معروفة.');

  return { verdict, level, score, reasons, parsed: { host, protocol: u.protocol, tld } };
}
