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
      // سالب أحادي
      if (tok.v === '-' && (prev === null || prev.t === 'op' || prev.t === 'lp')) {
        out.push({ t: 'num', v: 0 });
      }
      while (stack.length) {
        const top = stack[stack.length - 1];
        if (top.t === 'fn' || (top.t === 'op' && OPS[top.v] >= OPS[tok.v] && tok.v !== '^')) { out.push(stack.pop()); }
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
