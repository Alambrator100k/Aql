// عقل — بروكسي Cloudflare Worker (مُحصّن)
//
// المفاتيح الجاهزة بتفضل جوه Cloudflare كـsecrets، ومش بتوصل للصفحة أبدًا.
// الحماية مش CORS لوحده: الصفحة لازم تحل تحدي Proof-of-Work، والـWorker بيرفض أي طلب من غير تحدي صحيح ومستخدم مرة واحدة.
//
// إعدادات إلزامية (bindings):
//   RATE_KV     — KV namespace للعدّاد والتحديات. من غيره الـWorker بيرفض يخدم (fail closed).
// إعدادات اختيارية ([vars]):
//   ALLOWED_ORIGINS     — أصول مسموحة (CORS)، مش وسيلة تحقق.
//   PER_KEY_DAILY       — حد الطلبات اليومي لكل مفتاح مزود (افتراضي 150).
//   GLOBAL_DAILY        — حد الطلبات اليومي الكلي (افتراضي 800).
//   PER_IP_MINUTE       — حد الطلبات لكل IP في الدقيقة (افتراضي 20).
//   PROOF_DIFFICULTY    — عدد الأصفار السداسية المطلوبة في التحدي (افتراضي 4).
//   IMAGE_DAILY         — حد الصور اليومي للبروكسي كله (افتراضي 40) عشان نيونز Workers AI تفضل في حدود الخطة المجانية.
//
// bindings اختيارية كمان:
//   AI          — Workers AI (binding اسمه AI) لتوليد الصور على /v1/images.
//
// أسرار المزودين:
//   GROQ_API_KEY · GEMINI_API_KEY · OPENROUTER_API_KEY · COHERE_API_KEY

export const PROVIDERS = {
  groq: {
    base: 'https://api.groq.com/openai/v1',
    env: 'GROQ_API_KEY',
    // اتأكدنا من الأسماء على مزود Groq نفسه يوم ١٢ ديسمبر ٢٠٢٦: gpt-oss-20b ردّ فعلًا،
    // وllama-3.3-70b-versatile وllama-3.1-8b-instant بيرجعوا 404 model_not_found
    // رغم إنهم مكتوبين في التوثيق — عشان كده كل اسم هنا لازم يتجرب على المزود مش على الورق.
    models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']
  },
  gemini: {
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    env: 'GEMINI_API_KEY',
    // gemini-2.5-flash اتشال: المزود رد 404 «no longer available to new users».
    models: ['gemini-3.8-flash', 'gemini-3.5-flash-lite']
  },
  openrouter: {
    base: 'https://openrouter.ai/api/v1',
    env: 'OPENROUTER_API_KEY',
    // الاتنين اللي كانوا هنا ميتين عند المزود، ومفيش سلَغ مجاني متأكد منه لسه.
    models: []
  },
  cohere: {
    base: 'https://api.cohere.ai/compatibility/v1',
    env: 'COHERE_API_KEY',
    models: ['command-a-03-2025', 'command-r-plus-08-2024']
  }
};

// ---- توليد الصور: Workers AI على الخطة المجانية (10,000 Neuron في اليوم، بتترجع 00:00 UTC) ----
// flux-1-schnell هو الأرخص والأحسن: 4.8 نيون للـ512x512 tile + 9.6 لكل خطوة (الصورة 1024x1024 = 4 tiles).
// موديلات SDXL (beta، سعرها 0 لكل خطوة) بتقبل width/height، عشان كده aspect_ratio بيشتغل عليها بس.
// موديلات flux-2-* و leonardo (lucid-origin / phoenix) partner ومحتاجة multipart أو بتاكل نيونز كتير، فمش مسموحة هنا.
// كل موديل هنا لازم يتجرب على الحساب نفسه قبل ما يتحط: SDXL base / SDXL-lightning / dreamshaper-8-lcm
// كلهم رجعوا 5028 deprecated في 12 ديسمبر 2026، وموديلات flux-2-* و leonardo partner (مش على الخطة المجانية العادية).
export const IMAGE_MODELS = {
  'flux-1-schnell': { id: '@cf/black-forest-labs/flux-1-schnell', sized: false, mime: 'image/jpeg' }
};

const ASPECTS = {
  '1:1': [1024, 1024],
  '16:9': [1024, 576],
  '9:16': [576, 1024],
  '4:3': [1024, 768],
  '3:4': [768, 1024]
};

// بدائل لما مزود يقع بالكامل (مفتاح باظ أو حصة خلصت): بنجرب موديل مجاني على مزود تاني
// بدل ما الرسالة تقف. الرد بيرجع بهيدر X-Aql-Model-Used عشان يبان مين اللي رد فعلًا،
// وأي حد يقدر يقفلها بـ {"fallback": false} في جسم الطلب.
const FALLBACKS = {
  groq: ['gemini/gemini-3.5-flash-lite', 'cohere/command-a-03-2025'],
  gemini: ['groq/openai/gpt-oss-20b', 'cohere/command-a-03-2025'],
  cohere: ['groq/openai/gpt-oss-20b', 'gemini/gemini-3.5-flash-lite'],
  openrouter: ['groq/openai/gpt-oss-20b']
};

const DEFAULT_ORIGINS = ['https://alambrator100k.github.io'];
const MAX_BODY_BYTES = 64 * 1024;
const CHALLENGE_TTL = 120;

// مفاتيح متعددة لكل مزود: GROQ_API_KEYS="k1,k2,k3" أو مفتاح واحد في GROQ_API_KEY
export function keysFor(env, def) {
  const csv = env[def.env + 'S'];
  const raw = csv || env[def.env] || '';
  return String(raw).split(',').map(x => x.trim()).filter(Boolean);
}

function num(v, d) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : d;
}

function corsHeaders(origin, allowed) {
  const ok = !origin || allowed.includes('*') || allowed.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? (origin || allowed[0] || '*') : 'null',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Aql-Proof',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function dayKey() {
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

export function pickProvider(model) {
  const raw = String(model || '');
  const slash = raw.indexOf('/');
  const head = slash === -1 ? '' : raw.slice(0, slash);
  const def = PROVIDERS[head];
  if (!def) return { id: null, def: null, model: raw };
  const rest = raw.slice(slash + 1);
  return { id: head, def, model: rest || def.models[0] };
}

export function allowedModels() {
  const out = [];
  for (const [id, def] of Object.entries(PROVIDERS)) {
    for (const m of def.models) out.push(id + '/' + m);
  }
  return out;
}

// FLUX/SDXL مش بيفهموا العربي خالص (جربناها: "قطة سوداء على كنبة" طلعت صورة أكل،
// و"اعمل صورة للاهرامات" طلعت منظر بحيرة). عشان كده لو البرومبت فيه حروف عربية
// بنترجمه للإنجليزي بموديل نصي صغير على Workers AI قبل التوليد، وبنسجّل الترجمة في هيدر.
const NON_LATIN = /[\u0600-\u06FF\u0590-\u05FF\u4E00-\u9FFF]/;

async function promptToEnglish(env, prompt) {
  try {
    const out = await env.AI.run('@cf/meta/llama-4-scout-17b-16e-instruct', {
      messages: [
        { role: 'system', content: 'You turn image prompts into English. Reply with the English image prompt only, no quotes and no explanation.' },
        { role: 'user', content: prompt }
      ],
      max_tokens: 200
    });
    const text = String((out && (out.response || out.result || '')) || '').trim().replace(/^["'`]+|["'`]+$/g, '');
    const clean = text.replace(/\s+/g, ' ').slice(0, 400);
    return { text: clean, error: clean ? '' : 'empty translation' };
  } catch (e) {
    return { text: '', error: String((e && e.message) || e).replace(/[^\x20-\x7E]/g, ' ').slice(0, 160) };
  }
}

async function handleImage(env, body, cors, st) {
  if (!env.AI) {
    return json({ error: { message: 'توليد الصور مش متظبط: binding اسمه AI مش مربوط.' } }, 503, cors);
  }
  const prompt = String(body.prompt || '').trim();
  if (!prompt) return json({ error: { message: 'prompt مطلوب.' } }, 400, cors);
  if (prompt.length > 2048) return json({ error: { message: 'prompt أطول من ٢٠٤٨ حرف.' } }, 400, cors);

  const name = String(body.model || 'flux-1-schnell');
  const def = IMAGE_MODELS[name];
  if (!def) {
    return json({ error: { message: 'الموديل ده مش مسموح للصور: ' + Object.keys(IMAGE_MODELS).join(' / ') } }, 400, cors);
  }

  const aspect = body.aspect_ratio ? String(body.aspect_ratio) : '';
  if (aspect && !ASPECTS[aspect]) {
    return json({ error: { message: 'aspect_ratio لازم يكون واحد من: ' + Object.keys(ASPECTS).join(' / ') } }, 400, cors);
  }

  // حد يومي للصور: كل صورة flux بتاكل ~172 نيون، والخطة المجانية 10,000 في اليوم
  const limit = num(env.IMAGE_DAILY, 40);
  const q = await hotBump(env, `q:img:${dayKey()}`, limit, 172800, st);
  if (!q.ok) {
    return json({ error: { message: 'خلص حد الصور النهاردة (' + limit + ' صورة). جرّب بكرة.' } }, 429, cors);
  }

  // ترجمة البرومبت العربي للإنجليزي (موديلات الصور هنا إنجليزي فقط)
  let finalPrompt = prompt;
  let translated = '';
  let translateError = '';
  if (body.translate !== false && NON_LATIN.test(prompt)) {
    const tr = await promptToEnglish(env, prompt);
    if (tr.text) {
      finalPrompt = tr.text;
      translated = tr.text;
    } else {
      translateError = tr.error || 'translation failed';
    }
  }

  const params = { prompt: finalPrompt };
  let note = '';
  const steps = parseInt(body.steps, 10);
  if (def.sized) {
    if (Number.isFinite(steps)) params.num_steps = Math.max(1, Math.min(20, steps));
    if (aspect) {
      const [w, h] = ASPECTS[aspect];
      params.width = w;
      params.height = h;
    }
  } else {
    if (Number.isFinite(steps)) params.steps = Math.max(1, Math.min(8, steps));
    if (aspect) note = 'aspect_ratio ignored: ' + name + ' always returns 1024x1024';
  }

  let out;
  try {
    out = await env.AI.run(def.id, params);
  } catch (e) {
    return json({ error: { message: 'الموديل رفض الطلب: ' + String((e && e.message) || e) } }, 502, cors);
  }

  const headers = { ...cors, 'X-Image-Model': name, 'Cache-Control': 'no-store', 'X-Aql-Kv': kvHeader(st) };
  if (note) headers['X-Image-Note'] = note;
  if (translated) headers['X-Image-Prompt-En'] = translated;
  if (translateError) headers['X-Image-Translate'] = translateError;

  // flux-1-schnell بيرجع JSON فيه صورة base64
  if (out && typeof out.image === 'string') {
    const bin = atob(out.image);
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return new Response(bytes, { status: 200, headers: { ...headers, 'Content-Type': def.mime } });
  }
  // موديلات SDXL بترجع ReadableStream فيه PNG
  if (out instanceof ReadableStream) {
    return new Response(out, { status: 200, headers: { ...headers, 'Content-Type': def.mime } });
  }
  if (out instanceof Response) {
    const buf = await out.arrayBuffer();
    return new Response(buf, {
      status: 200,
      headers: { ...headers, 'Content-Type': out.headers.get('content-type') || def.mime }
    });
  }
  return json({ error: { message: 'رد غير متوقع من موديل الصور.' } }, 502, cors);
}

// ---- قفل الفريق: التحقق من الباسورد هنا في السيرفر، عشان ما يبقاش في ملف منشور ----
function timingSafeEqual(a, b) {
  const x = String(a || '').toLowerCase();
  const y = String(b || '').toLowerCase();
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length, 1);
  for (let i = 0; i < n; i++) {
    diff |= (x.charCodeAt(i % (x.length || 1)) || 0) ^ (y.charCodeAt(i % (y.length || 1)) || 0);
  }
  return diff === 0;
}

async function handleUnlock(request, env, cors) {
  const expected = String(env.TEAM_PASSWORD_SHA256 || '').trim().toLowerCase();
  if (!expected) {
    return json({ ok: false, error: { message: 'قفل الفريق مش متظبط: TEAM_PASSWORD_SHA256 ناقص.' } }, 503, cors);
  }
  // حد قاسي لكل IP: 10 محاولات في الدقيقة
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const rl = ipMinuteBump(env, 'unlock:' + ip, num(env.UNLOCK_PER_MINUTE, 10));
  if (!rl.ok) {
    return json({ ok: false, error: { message: 'محاولات كتير على كلمة السر. استنى دقيقة.' } }, 429, cors);
  }
  let body = null;
  try { body = await request.json(); } catch (e) { body = null; }
  const password = String((body && body.password) || '');
  if (!password) return json({ ok: false }, 200, cors);
  const digest = await sha256Hex(password);
  // مفيش أي تسجيل للقيمة اللي اتكتبت ولا للـhash
  return json({ ok: timingSafeEqual(digest, expected) }, 200, cors);
}

// ---- عدادات ساخنة في ذاكرة الـisolate، والسكب على KV كل شوية ----
// الخطة المجانية من KV: 100,000 قراءة و1,000 كتابة في اليوم (و1,000 مسح).
// لو كتبنا على KV مع كل طلب، السعة الحقيقية تبقى ~200 طلب في اليوم مهما كتبنا في wrangler.toml.
// فبنقرا أساس العداد من KV مرة واحدة لكل isolate، وبنعدّ في الذاكرة، وبنسكب الفرق
// كل FLUSH_EVERY طلب أو كل FLUSH_MS مللي ثانية، أيهما أسبق. الحصص تبقى تقريبية،
// لكن البوابة الحقيقية هي تحدي الـPoW + حد الـIP، والسعة الحقيقية تقرب من المعلن.
// الحالة مربوطة بالـKV binding نفسه (WeakMap)، مش بمتغير عام:
// في الإنتاج الـbinding ثابت داخل الـisolate، وفي الاختبارات كل env جديد بياخد حالته لوحده.
const HOT_STATES = new WeakMap();
function hotState(env) {
  const k = env && env.RATE_KV;
  let s = HOT_STATES.get(k);
  if (!s) {
    s = { day: '', counters: new Map(), ipMinute: new Map() };
    HOT_STATES.set(k, s);
  }
  return s;
}

function kvStat(st, kind) { if (st) st[kind] = (st[kind] || 0) + 1; }

async function kvGet(env, key, st) {
  kvStat(st, 'r');
  return env.RATE_KV.get(key);
}

async function kvPut(env, key, value, opts, st) {
  kvStat(st, 'w');
  return env.RATE_KV.put(key, value, opts);
}

async function kvDelete(env, key, st) {
  kvStat(st, 'd');
  return env.RATE_KV.delete(key);
}

function kvHeader(st) {
  return 'w=' + ((st && st.w) || 0) + ' d=' + ((st && st.d) || 0) + ' r=' + ((st && st.r) || 0);
}

async function flushCounter(env, key, c, ttl, st) {
  const delta = c.local;
  c.local = 0;
  c.lastFlush = Date.now();
  if (!delta) return;
  try {
    const cur = parseInt((await kvGet(env, key, st)) || '0', 10);
    const base = Math.max(Number.isFinite(cur) ? cur : 0, c.base) + delta;
    c.base = base;
    await kvPut(env, key, String(base), { expirationTtl: ttl }, st);
  } catch (e) {
    c.local += delta;
  }
}

async function hotBump(env, key, limit, ttl, st) {
  const hot = hotState(env);
  const day = dayKey();
  if (hot.day !== day) {
    hot.day = day;
    hot.counters.clear();
  }
  let c = hot.counters.get(key);
  if (!c) {
    c = { base: 0, local: 0, lastFlush: Date.now() };
    hot.counters.set(key, c);
  }
  // القراءة رخيصة (100,000 في اليوم) والكتابة هي الغالية (1,000)، فبنقرا كل طلب
  // عشان العداد يفضل مطابق للي في KV، وبنكتب بس لما نجمّع دفعة.
  const cur = parseInt((await kvGet(env, key, st)) || '0', 10);
  if (Number.isFinite(cur) && cur > c.base) c.base = cur;
  const used = c.base + c.local;
  if (used >= limit) {
    await flushCounter(env, key, c, ttl, st);
    return { ok: false, used };
  }
  c.local++;
  if (c.local >= num(env.FLUSH_EVERY, 20) || Date.now() - c.lastFlush >= num(env.FLUSH_MS, 60000)) {
    await flushCounter(env, key, c, ttl, st);
  }
  return { ok: true, used: used + 1 };
}

// حد لكل IP في الدقيقة: في الذاكرة بس، من غير أي كتابة على KV.
// كل isolate بيعد لوحده، وده مقبول: الهدف سدّ الجهاز اللي بيضرب بسرعة،
// والبوابة الحقيقية هي الـPoW (كل طلب لازم يحل تحدي SHA-256 جديد).
function ipMinuteBump(env, ip, limit) {
  const hot = hotState(env);
  const minute = Math.floor(Date.now() / 60000);
  const key = ip + ':' + minute;
  const used = (hot.ipMinute.get(key) || 0) + 1;
  hot.ipMinute.set(key, used);
  if (hot.ipMinute.size > 5000) {
    for (const k of hot.ipMinute.keys()) {
      if (!k.endsWith(':' + minute)) hot.ipMinute.delete(k);
    }
  }
  return { ok: used <= limit, used };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowed = String(env.ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(','))
      .split(',').map(s => s.trim()).filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const cors = corsHeaders(origin, allowed);
    const st = { r: 0, w: 0, d: 0 };
    const difficulty = num(env.PROOF_DIFFICULTY, 4);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    // fail closed: من غير KV مفيش عدّاد ولا تحدي، فمفيش خدمة
    if (!env.RATE_KV) {
      return json({ error: { message: 'البروكسي مش متظبط: RATE_KV مش مربوط. الخدمة مقفولة لحد ما يتظبط.' } }, 503, cors);
    }

    if (url.pathname === '/health') {
      return json({
        ok: true,
        service: 'aql-proxy',
        difficulty,
        limits: {
          perKeyDaily: num(env.PER_KEY_DAILY, 150),
          globalDaily: num(env.GLOBAL_DAILY, 800),
          perIpMinute: num(env.PER_IP_MINUTE, 20),
          imageDaily: num(env.IMAGE_DAILY, 40)
        },
        images: { enabled: !!env.AI, models: Object.keys(IMAGE_MODELS), aspects: Object.keys(ASPECTS) },
        providers: Object.keys(PROVIDERS).filter(k => keysFor(env, PROVIDERS[k]).length > 0),
        keyCounts: Object.fromEntries(Object.keys(PROVIDERS).map(k => [k, keysFor(env, PROVIDERS[k]).length])),
        models: allowedModels()
      }, 200, cors);
    }

    // تحدي Proof-of-Work: الصفحة لازم تحله قبل أي طلب
    if (url.pathname === '/challenge' && request.method === 'GET') {
      const challenge = [...crypto.getRandomValues(new Uint8Array(16))]
        .map(b => b.toString(16).padStart(2, '0')).join('');
      await kvPut(env, 'ch:' + challenge, '1', { expirationTtl: CHALLENGE_TTL }, st);
      return json({ challenge, difficulty, expiresIn: CHALLENGE_TTL }, 200, cors);
    }

    const isChat = url.pathname.endsWith('/chat/completions');
    const isImage = url.pathname === '/v1/images' || url.pathname === '/images';
    // قفل الفريق: من غير تحدي PoW، لكن بحد محاولات قاسي لكل IP
    if (url.pathname === '/v1/team/unlock' && request.method === 'POST') {
      return handleUnlock(request, env, cors);
    }

    if (request.method !== 'POST' || (!isChat && !isImage)) {
      return json({ error: { message: 'استخدم POST على /v1/chat/completions أو /v1/images' } }, 404, cors);
    }

    // CORS طبقة واحدة بس، مش التحقق الأساسي
    if (origin && !allowed.includes('*') && !allowed.includes(origin)) {
      return json({ error: { message: 'origin مش مسموح' } }, 403, cors);
    }

    // التحقق الأساسي: تحدي صحيح، غير مستخدم، وغير منتهي
    const proof = request.headers.get('X-Aql-Proof') || '';
    const [challenge, nonce] = proof.split('.');
    if (!challenge || !nonce || !/^[a-f0-9]{32}$/.test(challenge) || !/^\d{1,12}$/.test(nonce)) {
      return json({ error: { message: 'مفيش تحدي صحيح. اطلب /challenge الأول.' } }, 401, cors);
    }
    const stored = await kvGet(env, 'ch:' + challenge, st);
    if (!stored) {
      return json({ error: { message: 'التحدي منتهي أو مستخدم قبل كده.' } }, 401, cors);
    }
    const digest = await sha256Hex(challenge + '.' + nonce);
    if (!digest.startsWith('0'.repeat(difficulty))) {
      return json({ error: { message: 'حل التحدي غلط.' } }, 401, cors);
    }
    await kvDelete(env, 'ch:' + challenge, st);

    // حد لكل IP في الدقيقة (في الذاكرة، من غير كتابة على KV)
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const rl = ipMinuteBump(env, ip, num(env.PER_IP_MINUTE, 20));
    if (!rl.ok) {
      return json({ error: { message: 'استنى دقيقة — وصلت لحد الطلبات من نفس الجهاز.' } }, 429, cors);
    }

    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return json({ error: { message: 'الطلب أكبر من المسموح (٦٤ كيلو).' } }, 413, cors);
    }

    let body;
    try { body = JSON.parse(text); } catch (e) {
      return json({ error: { message: 'JSON غلط' } }, 400, cors);
    }

    if (isImage) return handleImage(env, body, cors, st);

    const { id, def, model } = pickProvider(body.model);
    if (!id || !def) {
      return json({ error: { message: 'اسم الموديل لازم يبدأ بمزود معروف: ' + Object.keys(PROVIDERS).join(' / ') } }, 400, cors);
    }
    if (!def.models.includes(model)) {
      return json({ error: { message: 'الموديل ده مش مسموح على البروكسي: ' + model } }, 400, cors);
    }
    const pool = keysFor(env, def);
    if (!pool.length) {
      return json({ error: { message: 'المزود ' + id + ' مش متظبط على البروكسي.' } }, 503, cors);
    }

    // حصة كلية يومية للبروكسي كله
    const day = dayKey();
    const globalLimit = num(env.GLOBAL_DAILY, 800);
    const perKeyLimit = num(env.PER_KEY_DAILY, 150);
    const g = await hotBump(env, `q:global:${day}`, globalLimit, 172800, st);
    if (!g.ok) {
      return json({ error: { message: 'خلص حد الاستخدام اليومي للبروكسي كله. جرّب بكرة أو حط مفتاحك من الإعدادات.' } }, 429, cors);
    }

    const hot = hotState(env);
    const sick = hot.sick || (hot.sick = new Map());
    const now = Date.now();
    // بصمة المفتاح (FNV-1a) عشان نعلّم المفتاح الباظ نفسه، مش مكانه في القايمة
    const fingerprint = (pid, i, key) => {
      let h = 2166136261;
      for (let j = 0; j < key.length; j++) {
        h ^= key.charCodeAt(j);
        h = Math.imul(h, 16777619);
      }
      return pid + ':' + i + ':' + (h >>> 0).toString(36);
    };

    // ترتيب المحاولات: المزود المطلوب بكل مفاتيحه (ماعدا اللي باظ لسه)، وبعده بدائل
    const order = [];
    const addProvider = (pid, modelName, isFallback) => {
      const pdef = PROVIDERS[pid];
      if (!pdef || !pdef.models.includes(modelName)) return;
      keysFor(env, pdef).forEach((k, i) => {
        const fp = fingerprint(pid, i, k);
        const until = sick.get(fp) || 0;
        if (until > now) return;
        order.push({ pid, pdef, modelName, key: k, index: i, fp, fallback: isFallback });
      });
    };
    addProvider(id, model, false);
    if (body.fallback !== false) {
      for (const fb of (FALLBACKS[id] || [])) {
        const cut = fb.indexOf('/');
        addProvider(fb.slice(0, cut), fb.slice(cut + 1), true);
      }
    }

    const baseHeaders = () => ({ 'Content-Type': 'application/json; charset=utf-8', 'X-Aql-Kv': kvHeader(st) });

    // محاولة واحدة على مفتاح واحد. بترجع:
    //   {ok, body, a}        = نجحت
    //   {quota:true}         = المفتاح خلص رصيده اليومي عندنا
    //   {status, body}       = فشل مفتاح (401/403) أو المزود مشغول (429) -> نجرب اللي بعده
    //   {final:true, ...}    = خطأ مش بتاع مفتاح (400/404/5xx) -> يترجع زي ما هو
    const runOne = async (a) => {
      const slot = await hotBump(env, `q:key:${a.pid}:${a.index}:${day}`, perKeyLimit, 172800, st);
      if (!slot.ok) return { quota: true };
      const payload = { ...body, model: a.modelName, stream: false };
      delete payload.user;
      let upstream;
      try {
        upstream = await fetch(a.pdef.base + '/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + a.key },
          body: JSON.stringify(payload)
        });
      } catch (e) {
        return { status: 502, body: JSON.stringify({ error: { message: 'مش قادر أوصل لمزود ' + a.pid } }) };
      }
      const out = await upstream.text();
      if (upstream.status === 200) return { ok: true, body: out, a };
      if (upstream.status === 401 || upstream.status === 403) {
        // مفتاح مرفوض: منحاولش فيه تاني نص ساعة
        sick.set(a.fp, Date.now() + 30 * 60 * 1000);
        return { status: upstream.status, body: out };
      }
      if (upstream.status === 429) {
        // المزود بيرفض مؤقتًا: نستريح منه دقيقة ونجرب اللي بعده
        sick.set(a.fp, Date.now() + 60 * 1000);
        return { status: 429, body: out };
      }
      return { final: true, status: upstream.status, body: out };
    };

    const success = (r, fallback) => {
      const headers = { ...baseHeaders(), 'X-Aql-Model-Used': r.a.pid + '/' + r.a.modelName };
      if (fallback) headers['X-Aql-Fallback'] = '1';
      return new Response(r.body, { status: 200, headers: { ...headers, ...cors } });
    };

    let quotaSkipped = 0;
    let triedOwn = 0;
    let lastStatus = 0;
    let lastBody = '';

    // 1) المزود المطلوب: كل مفاتيحه بالترتيب
    for (const a of order) {
      if (a.fallback) continue;
      const r = await runOne(a);
      if (r.quota) { quotaSkipped++; continue; }
      triedOwn++;
      if (r.ok) return success(r, false);
      if (r.final) return new Response(r.body, { status: r.status, headers: { ...baseHeaders(), ...cors } });
      lastStatus = r.status;
      lastBody = r.body;
    }

    // كل مفاتيح المزود المطلوب خلصت حصتها اليومية: ده حد مقصود، مش عطل مفتاح
    if (quotaSkipped && !triedOwn) {
      return json({ error: { message: 'خلص حد الاستخدام اليومي لكل مفاتيح ' + id + '. جرّب مزود تاني أو حط مفتاحك من الإعدادات.' } }, 429, cors);
    }

    // 2) بدائل على مزودين تانيين، عشان مفتاح باظ ما يوقفش الرسالة
    for (const a of order) {
      if (!a.fallback) continue;
      const r = await runOne(a);
      if (r.quota) continue;
      if (r.ok) return success(r, true);
      if (r.final) return new Response(r.body, { status: r.status, headers: { ...baseHeaders(), ...cors } });
      lastStatus = r.status;
      lastBody = r.body;
    }

    return new Response(lastBody || JSON.stringify({ error: { message: 'كل المفاتيح فشلت. جرّب بعد شوية أو حط مفتاحك.' } }), {
      status: lastStatus || 503,
      headers: { ...baseHeaders(), ...cors }
    });
  }
};
