// مهارات عقل — كل مهارة دالة حقيقية بتشتغل على الجهاز من غير إنترنت.
// طريقة الإضافة: ضيف عنصر في المصفوفة بس، وسجّله في SKILLS.md.

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const AR_DIGITS_FA = '۰۱۲۳۴۵۶۷۸۹';

export function normalizeDigits(s) {
  return String(s)
    .replace(/[٠-٩]/g, d => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, d => String(AR_DIGITS_FA.indexOf(d)))
    .replace(/[،,]/g, ',')
    .replace(/[×xX]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-');
}

/* ---------- حاسبة آمنة: tokenizer + shunting-yard، بدون eval ---------- */
const OPS = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '^': 3 };

function tokenize(src) {
  const s = normalizeDigits(src).replace(/\s+/g, '');
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[0-9.]/.test(c)) {
      let n = '';
      while (i < s.length && /[0-9.]/.test(s[i])) n += s[i++];
      if ((n.match(/\./g) || []).length > 1) throw new Error('رقم غلط: ' + n);
      out.push({ t: 'num', v: parseFloat(n) });
      continue;
    }
    if (/[a-zA-Z]/.test(c)) {
      let n = '';
      while (i < s.length && /[a-zA-Z]/.test(s[i])) n += s[i++];
      const low = n.toLowerCase();
      if (low === 'pi') out.push({ t: 'num', v: Math.PI });
      else if (low === 'e') out.push({ t: 'num', v: Math.E });
      else if (low === 'sqrt') out.push({ t: 'fn', v: 'sqrt' });
      else if (low === 'abs') out.push({ t: 'fn', v: 'abs' });
      else throw new Error('رمز مش معروف: ' + n);
      continue;
    }
    if (OPS[c]) { out.push({ t: 'op', v: c }); i++; continue; }
    if (c === '(') { out.push({ t: 'lp' }); i++; continue; }
    if (c === ')') { out.push({ t: 'rp' }); i++; continue; }
    throw new Error('رمز مش مسموح: ' + c);
  }
  return out;
}

export function safeCalc(expr) {
  const tokens = tokenize(expr);
  if (!tokens.length) throw new Error('مفيش حاجة تتحسب');
  const out = [];
  const stack = [];
  let prev = null;
  for (const tok of tokens) {
    if (tok.t === 'num') {
      out.push(tok);
    } else if (tok.t === 'fn') {
      stack.push(tok);
    } else if (tok.t === 'op') {
      // سالب/موجب أحادي في أول المعادلة أو بعد عملية أو قوس
      const prefix = prev === null || prev.t === 'op' || prev.t === 'lp' || prev.t === 'unary';
      if (prefix && (tok.v === '-' || tok.v === '+')) {
        stack.push({ t: 'unary', v: tok.v });
        prev = tok;
        continue;
      }
      while (stack.length) {
        const top = stack[stack.length - 1];
        if (top.t === 'fn' || top.t === 'unary' || (top.t === 'op' && OPS[top.v] >= OPS[tok.v] && tok.v !== '^')) { out.push(stack.pop()); }
        else break;
      }
      stack.push(tok);
    } else if (tok.t === 'lp') {
      stack.push(tok);
    } else if (tok.t === 'rp') {
      while (stack.length && stack[stack.length - 1].t !== 'lp') out.push(stack.pop());
      if (!stack.length) throw new Error('قوس مقفول من غير فتح');
      stack.pop();
      if (stack.length && stack[stack.length - 1].t === 'fn') out.push(stack.pop());
      if (stack.length && stack[stack.length - 1].t === 'unary') out.push(stack.pop());
    }
    prev = tok;
  }
  while (stack.length) {
    const t = stack.pop();
    if (t.t === 'lp') throw new Error('قوس مفتوح من غير قفل');
    out.push(t);
  }
  const st = [];
  for (const t of out) {
    if (t.t === 'num') st.push(t.v);
    else if (t.t === 'unary') {
      const a = st.pop();
      if (a === undefined) throw new Error('إشارة من غير رقم');
      st.push(t.v === '-' ? -a : a);
    }
    else if (t.t === 'fn') {
      const a = st.pop();
      if (a === undefined) throw new Error('دالة من غير رقم');
      st.push(t.v === 'sqrt' ? Math.sqrt(a) : Math.abs(a));
    } else {
      const b = st.pop(), a = st.pop();
      if (a === undefined || b === undefined) throw new Error('معادلة ناقصة');
      switch (t.v) {
        case '+': st.push(a + b); break;
        case '-': st.push(a - b); break;
        case '*': st.push(a * b); break;
        case '/': if (b === 0) throw new Error('قسمة على صفر'); st.push(a / b); break;
        case '%': st.push(a % b); break;
        case '^': st.push(Math.pow(a, b)); break;
      }
    }
  }
  if (st.length !== 1 || !isFinite(st[0])) throw new Error('المعادلة مش مكتملة');
  return st[0];
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/* ---------- وحدات ---------- */
const UNITS = {
  // الطول بالمتر
  m: ['متر', 1, 'length'], km: ['كيلومتر', 1000, 'length'], cm: ['سنتيمتر', 0.01, 'length'],
  mm: ['ملليمتر', 0.001, 'length'], inch: ['بوصة', 0.0254, 'length'], ft: ['قدم', 0.3048, 'length'],
  mile: ['ميل', 1609.344, 'length'],
  // الوزن بالكيلو
  kg: ['كيلو', 1, 'mass'], g: ['جرام', 0.001, 'mass'], ton: ['طن', 1000, 'mass'],
  lb: ['باوند', 0.45359237, 'mass'],
  // الحجم باللتر
  l: ['لتر', 1, 'volume'], ml: ['مللي', 0.001, 'volume'], cup: ['كوباية', 0.24, 'volume'],
  // البيانات بالبايت
  b: ['بايت', 1, 'data'], kb: ['كيلوبايت', 1024, 'data'], mb: ['ميجا', 1048576, 'data'],
  gb: ['جيجا', 1073741824, 'data'], tb: ['تيرا', 1099511627776, 'data']
};

export function convert(value, from, to) {
  const f = String(from).toLowerCase(), t = String(to).toLowerCase();
  if (f === t) return value;
  if ((f === 'c' || f === '°c') && (t === 'f' || t === '°f')) return value * 9 / 5 + 32;
  if ((f === 'f' || f === '°f') && (t === 'c' || t === '°c')) return (value - 32) * 5 / 9;
  const a = UNITS[f], b = UNITS[t];
  if (!a || !b) throw new Error('وحدة مش معروفة: ' + (!a ? from : to));
  if (a[2] !== b[2]) throw new Error('الوحدتين مش من نفس النوع');
  return value * a[1] / b[1];
}

/* ---------- وقت ---------- */
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export function nowText(date = new Date()) {
  const d = date;
  const time = d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  return `${AR_DAYS[d.getDay()]} ${d.getDate()} ${AR_MONTHS[d.getMonth()]} ${d.getFullYear()} — الساعة ${time}`;
}

/* ---------- المهارات ---------- */
export function createSkills(ctx) {
  const list = [
    {
      id: 'calc',
      title: 'حاسبة',
      desc: 'بتحسب أي معادلة حسابية بأمان من غير eval.',
      example: '1250*8+300',
      run(arg) {
        const expr = typeof arg === 'string' ? arg : (arg.expr || arg.value || '');
        const v = safeCalc(expr);
        const rounded = Math.round(v * 1e10) / 1e10;
        return { ok: true, text: `${normalizeDigits(expr)} = ${rounded}`, data: rounded };
      }
    },
    {
      id: 'time',
      title: 'الوقت والتاريخ',
      desc: 'تاريخ النهاردة والساعة بتوقيت جهازك.',
      example: '',
      run() {
        return { ok: true, text: nowText() };
      }
    },
    {
      id: 'units',
      title: 'تحويل وحدات',
      desc: 'طول، وزن، حجم، بيانات، وحرارة. الشكل: 12 km to mile',
      example: '12 km to mile',
      run(arg) {
        let value, from, to;
        if (typeof arg === 'string') {
          const m = normalizeDigits(arg).match(/(-?[\d.]+)\s*([a-zA-Z°]+)\s*(?:to|في|إلى|الى)\s*([a-zA-Z°]+)/i);
          if (!m) throw new Error('اكتب بالشكل: 12 km to mile');
          value = parseFloat(m[1]); from = m[2]; to = m[3];
        } else {
          value = parseFloat(arg.value); from = arg.from; to = arg.to;
        }
        const v = convert(value, from, to);
        const r = Math.round(v * 1e6) / 1e6;
        return { ok: true, text: `${value} ${from} = ${r} ${to}`, data: r };
      }
    },
    {
      id: 'note',
      title: 'ملاحظة',
      desc: 'بتحفظ ملاحظة في جهازك. الشكل: اسم الملاحظة | النص',
      example: 'تكلفة الشهر | 10300',
      run(arg) {
        const raw = typeof arg === 'string' ? arg : (arg.text || '');
        const [name, ...rest] = raw.split('|');
        const body = rest.join('|').trim();
        if (!name || !name.trim()) throw new Error('اكتب اسم للملاحظة');
        const n = ctx.addNote(name.trim(), body || name.trim());
        return { ok: true, text: `اتحفظت ملاحظة «${n.name}»: ${n.body}` };
      }
    },
    {
      id: 'notes_list',
      title: 'اعرض الملاحظات',
      desc: 'بترجع كل الملاحظات المحفوظة.',
      example: '',
      run() {
        const notes = ctx.getNotes();
        if (!notes.length) return { ok: true, text: 'مفيش ملاحظات محفوظة لسه.' };
        return { ok: true, text: notes.map(n => `• ${n.name}: ${n.body}`).join('\n') };
      }
    },
    {
      id: 'remember',
      title: 'ذاكرة',
      desc: 'بتخزن معلومة عنك تفضل معايا في كل محادثة.',
      example: 'أنا بدرس في كلية تكنولوجيا الصناعة والطاقة ببرج العرب',
      run(arg) {
        const raw = typeof arg === 'string' ? arg : (arg.text || '');
        if (!raw || !raw.trim()) throw new Error('اكتب المعلومة اللي أحفظها');
        const item = ctx.addMemory(raw.trim());
        return { ok: true, text: `حفظتها في ذاكرتي: «${item.text}»` };
      }
    },
    {
      id: 'recall',
      title: 'افتح الذاكرة',
      desc: 'بترجع كل اللي أعرفه عنك.',
      example: '',
      run() {
        const mem = ctx.getMemory();
        if (!mem.length) return { ok: true, text: 'ذاكرتي عنك فاضية لسه.' };
        return { ok: true, text: mem.map(m => `• ${m.text}`).join('\n') };
      }
    },
    {
      id: 'text',
      title: 'إحصاء نص',
      desc: 'عدد الكلمات والحروف ووقت القراءة المتوقع.',
      example: 'النص اللي عايز أقيسه',
      run(arg) {
        const raw = typeof arg === 'string' ? arg : (arg.text || '');
        const words = raw.trim() ? raw.trim().split(/\s+/).length : 0;
        const chars = raw.length;
        const minutes = Math.max(1, Math.round(words / 180));
        return { ok: true, text: `${words} كلمة، ${chars} حرف، وقت قراءة تقريبي ${minutes} دقيقة` };
      }
    },
    {
      id: 'password',
      title: 'كلمة سر قوية',
      desc: 'بتولّد كلمة سر عشوائية حقيقية (crypto) أو بتقيس قوة كلمة انت كتبتها.',
      example: '18',
      run(arg) {
        const raw = typeof arg === 'string' ? arg.trim() : String(arg.length || '');
        const n = parseInt(normalizeDigits(raw), 10);
        if (n >= 8 && n <= 64) {
          const sets = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!@#$%^&*-_=+?'];
          const all = sets.join('');
          const pick = set => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
          let out = sets.map(pick).join('');
          while (out.length < n) out += pick(all);
          const arr = out.split('');
          for (let i = arr.length - 1; i > 0; i--) {
            const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
            [arr[i], arr[j]] = [arr[j], arr[i]];
          }
          return { ok: true, text: `كلمة سر ${n} حرف: ${arr.join('')}\n(اتولدت على جهازك، متخزنة فيش مكان غير الشات المحلي)` };
        }
        if (!raw) throw new Error('اكتب طول كلمة السر، مثال: 18');
        let score = 0;
        if (raw.length >= 12) score += 2; else if (raw.length >= 8) score += 1;
        if (/[a-z]/.test(raw)) score++;
        if (/[A-Z]/.test(raw)) score++;
        if (/[0-9]/.test(raw)) score++;
        if (/[^a-zA-Z0-9]/.test(raw)) score++;
        const label = score >= 6 ? 'قوية' : score >= 4 ? 'متوسطة' : 'ضعيفة';
        return { ok: true, text: `قوة «${raw}»: ${label} (${score}/6). الطول ${raw.length}.` };
      }
    },
    {
      id: 'dates',
      title: 'حساب تواريخ',
      desc: 'فرق بين تاريخين، أو تاريخ بعد عدد أيام. الشكل: 2026-12-12 to 2027-01-15 أو 2026-12-12 +45',
      example: '2026-12-12 to 2027-01-15',
      run(arg) {
        const s = normalizeDigits(typeof arg === 'string' ? arg : (arg.value || '')).trim();
        const D = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
        const parse = t => { const m = t.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/); return m ? D(+m[1], +m[2], +m[3]) : null; };
        const dates = s.match(/\d{4}[-/]\d{1,2}[-/]\d{1,2}/g) || [];
        if (dates.length >= 2) {
          const a = parse(dates[0]), b = parse(dates[1]);
          const days = Math.round((b - a) / 86400000);
          return { ok: true, text: `من ${dates[0]} لـ${dates[1]}: ${Math.abs(days)} يوم${days < 0 ? ' (التاريخ التاني قبل الأول)' : ''}` };
        }
        const plus = s.match(/(\d{4}[-/]\d{1,2}[-/]\d{1,2})\s*([+-])\s*(\d+)/);
        if (plus) {
          const base = parse(plus[1]);
          const n = parseInt(plus[3], 10) * (plus[2] === '-' ? -1 : 1);
          const t = new Date(base.getTime() + n * 86400000);
          return { ok: true, text: `${plus[1]} ${plus[2]} ${Math.abs(n)} يوم = ${t.toISOString().slice(0, 10)} (${AR_DAYS[t.getUTCDay()]})` };
        }
        throw new Error('اكتب تاريخين: 2026-12-12 to 2027-01-15، أو تاريخ وعدد أيام: 2026-12-12 +45');
      }
    },
    {
      id: 'url',
      title: 'تحليل لينك',
      desc: 'بيفكك اللينك ويقول علامات الشك (IP، @، نطاق طويل، بورت غريب) بدون ما يفتحه.',
      example: 'http://192.168.1.5:8080/login?u=a@b.com',
      run(arg) {
        const raw = (typeof arg === 'string' ? arg : (arg.url || '')).trim();
        if (!raw) throw new Error('اكتب اللينك');
        const withProto = /^[a-z]+:\/\//i.test(raw) ? raw : 'http://' + raw;
        let u;
        try { u = new URL(withProto); } catch (e) { throw new Error('اللينك مش صالح'); }
        const flags = [];
        if (/^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname)) flags.push('المضيف عنوان IP مش اسم نطاق');
        if (raw.includes('@')) flags.push('فيه @ في اللينك — ممكن يخفي النطاق الحقيقي');
        if (u.hostname.split('.').length > 4) flags.push('عدد نطاقات فرعي كبير');
        if (u.port && !['80', '443', ''].includes(u.port)) flags.push('بورت غير معتاد: ' + u.port);
        if (u.protocol === 'http:') flags.push('من غير تشفير (http)');
        if (/xn--/i.test(u.hostname)) flags.push('نطاق بحروف مش لاتينية (punycode)');
        if (u.hostname.length > 30) flags.push('اسم النطاق طويل');
        const q = [...u.searchParams.keys()];
        return {
          ok: true,
          text: `المضيف: ${u.hostname}\nالمسار: ${u.pathname || '/'}\nبارامترات: ${q.length ? q.join(', ') : 'مفيش'}\n` +
                (flags.length ? 'علامات تستاهل شك:\n- ' + flags.join('\n- ') : 'مفيش علامات شكلية واضحة (ده مش معناه إنه آمن)')
        };
      }
    },
    {
      id: 'color',
      title: 'تحويل ألوان',
      desc: 'بين hex و rgb و hsl. مثال: #e6c076 أو 230,192,118',
      example: '#e6c076',
      run(arg) {
        const raw = (typeof arg === 'string' ? arg : (arg.value || '')).trim();
        let r, g, b;
        const hex = raw.match(/^#?([0-9a-f]{6})$/i);
        const rgb = raw.match(/(\d{1,3})\D+(\d{1,3})\D+(\d{1,3})/);
        if (hex) { r = parseInt(hex[1].slice(0, 2), 16); g = parseInt(hex[1].slice(2, 4), 16); b = parseInt(hex[1].slice(4, 6), 16); }
        else if (rgb) { r = +rgb[1]; g = +rgb[2]; b = +rgb[3]; }
        else throw new Error('اكتب لون بالشكل #e6c076 أو 230,192,118');
        if ([r, g, b].some(v => v < 0 || v > 255)) throw new Error('قيم RGB من ٠ لـ٢٥٥');
        const toHex = v => v.toString(16).padStart(2, '0');
        const rn = r / 255, gn = g / 255, bn = b / 255;
        const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
        const l = (max + min) / 2;
        let h = 0, sat = 0;
        if (max !== min) {
          const d = max - min;
          sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
          if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0));
          else if (max === gn) h = (bn - rn) / d + 2;
          else h = (rn - gn) / d + 4;
          h *= 60;
        }
        return { ok: true, text: `#${toHex(r)}${toHex(g)}${toHex(b)}\nrgb(${r}, ${g}, ${b})\nhsl(${Math.round(h)}, ${Math.round(sat * 100)}%, ${Math.round(l * 100)}%)` };
      }
    },
    {
      id: 'json',
      title: 'فحص JSON',
      desc: 'بيتحقق من صحة JSON وبيعد مفاتيحه، وبيطلعه منسق.',
      example: '{"a":1,"b":[2,3]}',
      run(arg) {
        const raw = (typeof arg === 'string' ? arg : (arg.text || '')).trim();
        if (!raw) throw new Error('الصق JSON');
        let obj;
        try { obj = JSON.parse(raw); } catch (e) { throw new Error('JSON غلط: ' + e.message); }
        const count = o => Array.isArray(o) ? o.reduce((n, x) => n + count(x), 0) : (o && typeof o === 'object' ? Object.keys(o).reduce((n, k) => n + 1 + count(o[k]), 0) : 0);
        const pretty = JSON.stringify(obj, null, 2);
        return { ok: true, text: `صالح ✓ — ${count(obj)} مفتاح\n\n${pretty.slice(0, 1200)}${pretty.length > 1200 ? '\n…' : ''}` };
      }
    },
    {
      id: 'percent',
      title: 'نسبة وخصم',
      desc: 'نسبة من رقم، أو خصم/زيادة بنسبة. أمثلة: 20% من 1500 · 800 - 15% · 500 + 10%',
      example: '800 - 15%',
      run(arg) {
        const t = normalizeDigits(typeof arg === 'string' ? arg : (arg.text || '')).trim();
        let m = t.match(/^(\d+(?:\.\d+)?)\s*%\s*(?:من|of)\s*(\d+(?:\.\d+)?)$/i);
        if (m) {
          const pct = +m[1], base = +m[2];
          return { ok: true, text: `${pct}% من ${base} = ${round2(base * pct / 100)}` };
        }
        m = t.match(/^(\d+(?:\.\d+)?)\s*([+\-])\s*(\d+(?:\.\d+)?)\s*%$/);
        if (m) {
          const base = +m[1], pct = +m[3], sign = m[2];
          const delta = base * pct / 100;
          const total = sign === '+' ? base + delta : base - delta;
          return { ok: true, text: `${base} ${sign} ${pct}% = ${round2(total)} (الفرق ${round2(delta)})` };
        }
        throw new Error('اكتب بالشكل: 20% من 1500، أو 800 - 15%، أو 500 + 10%');
      }
    },
    {
      id: 'bmi',
      title: 'كتلة الجسم BMI',
      desc: 'الوزن بالكيلو والطول بالسنتيمتر. مثال: 80 180',
      example: '80 180',
      run(arg) {
        const t = normalizeDigits(typeof arg === 'string' ? arg : (arg.text || ''));
        const m = t.match(/(\d+(?:\.\d+)?)\D+(\d{2,3})/);
        if (!m) throw new Error('اكتب الوزن والطول: 80 180');
        const kg = +m[1], cm = +m[2];
        if (kg < 25 || kg > 300) throw new Error('الوزن مش منطقي');
        if (cm < 80 || cm > 250) throw new Error('الطول بالسنتيمتر (مثال 180)');
        const h = cm / 100;
        const bmi = kg / (h * h);
        const cat = bmi < 18.5 ? 'نقص في الوزن' : bmi < 25 ? 'وزن طبيعي' : bmi < 30 ? 'زيادة' : 'سمنة';
        return { ok: true, text: `BMI = ${round2(bmi)} — ${cat}` };
      }
    },
    {
      id: 'age',
      title: 'العمر من تاريخ',
      desc: 'العمر بالسنين والشهور والأيام من تاريخ الميلاد. مثال: 2007-11-12',
      example: '2007-11-12',
      run(arg) {
        const t = normalizeDigits(typeof arg === 'string' ? arg : (arg.text || ''));
        const m = t.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
        if (!m) throw new Error('اكتب تاريخ الميلاد: 2007-11-12');
        const b = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
        const now = new Date();
        if (b > now) throw new Error('التاريخ في المستقبل');
        let years = now.getUTCFullYear() - b.getUTCFullYear();
        let months = now.getUTCMonth() - b.getUTCMonth();
        let days = now.getUTCDate() - b.getUTCDate();
        if (days < 0) { months -= 1; days += new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)).getUTCDate(); }
        if (months < 0) { years -= 1; months += 12; }
        const totalDays = Math.floor((now - b) / 86400000);
        return { ok: true, text: `${years} سنة و${months} شهر و${days} يوم (${totalDays} يوم)` };
      }
    },
    {
      id: 'split',
      title: 'تقسيم مبلغ',
      desc: 'تقسيم فاتورة على عدد أشخاص. مثال: 1200 على 5',
      example: '1200 على 5',
      run(arg) {
        const t = normalizeDigits(typeof arg === 'string' ? arg : (arg.text || ''));
        const m = t.match(/(\d+(?:\.\d+)?)\D+(?:على|بين)\s*(\d+)/);
        if (!m) throw new Error('اكتب بالشكل: 1200 على 5');
        const total = +m[1], n = +m[2];
        if (n < 1) throw new Error('عدد الأشخاص لازم يبقى ١ على الأقل');
        const each = Math.floor((total / n) * 100) / 100;
        const rem = round2(total - each * n);
        return { ok: true, text: `كل واحد ${each}${rem ? ` (وفاضل ${rem})` : ''} — الإجمالي ${total} على ${n}` };
      }
    },
    {
      id: 'random',
      title: 'اختيار عشوائي',
      desc: 'رقم عشوائي بين رقمين، أو اختيار من قائمة. مثال: من 1 لـ 100 · اختار أ، ب، ج',
      example: 'من 1 لـ 100',
      run(arg) {
        const t = normalizeDigits(typeof arg === 'string' ? arg : (arg.text || '')).trim();
        const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
        let m = t.match(/(?:من|بين)\s*(\d+)\s*(?:ل|إلى|الى|و)[ـ\s]*(\d+)/);
        if (m) {
          const a = +m[1], b = +m[2];
          const lo = Math.min(a, b), hi = Math.max(a, b);
          return { ok: true, text: `رقم عشوائي: ${lo + rnd(hi - lo + 1)}` };
        }
        m = t.match(/(?:اختار|اختر|random)\s*(?:من\s*)?([\s\S]+)/i);
        if (m) {
          const items = m[1].split(/[،,|\/]|\s+أو\s+/).map(x => x.trim()).filter(Boolean);
          if (items.length < 2) throw new Error('اكتب عنصرين على الأقل مفصولين بفاصلة');
          return { ok: true, text: `اختيار: ${items[rnd(items.length)]}` };
        }
        throw new Error('اكتب: من 1 لـ 100، أو اختار أ، ب، ج');
      }
    },
    {
      id: 'roman',
      title: 'أرقام رومانية',
      desc: 'تحويل بين الأرقام العربية والرومانية. مثال: 1987 أو MCMLXXXVII',
      example: '1987',
      run(arg) {
        const raw = String(typeof arg === 'string' ? arg : (arg.text || '')).trim();
        const t = raw.replace(/[٠-٩]/g, d => String(AR_DIGITS.indexOf(d))).replace(/[۰-۹]/g, d => String(AR_DIGITS_FA.indexOf(d))).toUpperCase();
        const map = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
        if (/^\d+$/.test(t)) {
          const n = parseInt(t, 10);
          if (n < 1 || n > 3999) throw new Error('من ١ لـ ٣٩٩٩ بس');
          const table = [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
          let out = '', rest = n;
          for (const [v, sym] of table) { while (rest >= v) { out += sym; rest -= v; } }
          return { ok: true, text: `${n} = ${out}` };
        }
        if (/^[IVXLCDM]+$/.test(t)) {
          let total = 0;
          for (let i = 0; i < t.length; i++) {
            const cur = map[t[i]], next = map[t[i + 1]] || 0;
            total += cur < next ? -cur : cur;
          }
          return { ok: true, text: `${t} = ${total}` };
        }
        throw new Error('اكتب رقم عربي (1987) أو روماني (MCMLXXXVII)');
      }
    },
    {
      id: 'prompt',
      title: 'دور في البرومتات',
      desc: 'بيدور في مكتبة البرومتات الجاهزة.',
      example: 'ريل',
      run(arg) {
        const q = typeof arg === 'string' ? arg : (arg.q || arg.text || '');
        const found = ctx.searchPrompts(q).slice(0, 5);
        if (!found.length) return { ok: true, text: 'مفيش برومت مطابق في المكتبة.' };
        return { ok: true, text: found.map(p => `• ${p.title}: ${p.text}`).join('\n') };
      }
    }
  ];

  const byId = new Map(list.map(s => [s.id, s]));
  return {
    list,
    has: id => byId.has(id),
    run(id, arg) {
      const skill = byId.get(id);
      if (!skill) return { ok: false, text: `مفيش مهارة اسمها «${id}»` };
      try {
        const res = skill.run(arg);
        return res || { ok: true, text: '' };
      } catch (e) {
        return { ok: false, text: 'المهارة محتاجة مدخل تاني: ' + (e && e.message ? e.message : String(e)) };
      }
    }
  };
}