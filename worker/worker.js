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
    // الاتنين اللي كانوا هنا ميتين عند المزود، ومفيش سلَغ مجاني متأكد منه لحد دلوقتي،
    // فالقايمة فاضية لحد ما نلاقي واحد يرد فعلًا ونتأكد منه بطلب حقيقي.
    models: []
  },
  cohere: {
    base: 'https://api.cohere.ai/compatibility/v1',
    env: 'COHERE_API_KEY',
    models: ['command-a-03-2025', 'command-r-plus-08-2024']
  }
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

async function bump(env, key, limit, ttl) {
  const cur = parseInt((await env.RATE_KV.get(key)) || '0', 10);
  if (cur >= limit) return { ok: false, used: cur };
  await env.RATE_KV.put(key, String(cur + 1), { expirationTtl: ttl });
  return { ok: true, used: cur + 1 };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowed = String(env.ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(','))
      .split(',').map(s => s.trim()).filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const cors = corsHeaders(origin, allowed);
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
          perIpMinute: num(env.PER_IP_MINUTE, 20)
        },
        providers: Object.keys(PROVIDERS).filter(k => keysFor(env, PROVIDERS[k]).length > 0),
        keyCounts: Object.fromEntries(Object.keys(PROVIDERS).map(k => [k, keysFor(env, PROVIDERS[k]).length])),
        models: allowedModels()
      }, 200, cors);
    }

    // تحدي Proof-of-Work: الصفحة لازم تحله قبل أي طلب
    if (url.pathname === '/challenge' && request.method === 'GET') {
      const challenge = [...crypto.getRandomValues(new Uint8Array(16))]
        .map(b => b.toString(16).padStart(2, '0')).join('');
      await env.RATE_KV.put('ch:' + challenge, '1', { expirationTtl: CHALLENGE_TTL });
      return json({ challenge, difficulty, expiresIn: CHALLENGE_TTL }, 200, cors);
    }

    if (request.method !== 'POST' || !url.pathname.endsWith('/chat/completions')) {
      return json({ error: { message: 'استخدم POST على /v1/chat/completions' } }, 404, cors);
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
    const stored = await env.RATE_KV.get('ch:' + challenge);
    if (!stored) {
      return json({ error: { message: 'التحدي منتهي أو مستخدم قبل كده.' } }, 401, cors);
    }
    const digest = await sha256Hex(challenge + '.' + nonce);
    if (!digest.startsWith('0'.repeat(difficulty))) {
      return json({ error: { message: 'حل التحدي غلط.' } }, 401, cors);
    }
    await env.RATE_KV.delete('ch:' + challenge);

    // حد لكل IP في الدقيقة
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const minute = Math.floor(Date.now() / 60000);
    const rl = await bump(env, `rl:${ip}:${minute}`, num(env.PER_IP_MINUTE, 20), 120);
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

    // حصص يومية: كلي أولًا، وبعدين لكل مفتاح
    const day = dayKey();
    const globalLimit = num(env.GLOBAL_DAILY, 800);
    const perKeyLimit = num(env.PER_KEY_DAILY, 150);
    const g = await bump(env, `q:global:${day}`, globalLimit, 172800);
    if (!g.ok) {
      return json({ error: { message: 'خلص حد الاستخدام اليومي للبروكسي كله. جرّب بكرة أو حط مفتاحك من الإعدادات.' } }, 429, cors);
    }
    // دور على أول مفتاح لسه فيه رصيد، وعدّ لكل مفتاح على حدة (مفيش تسريب لأي مفتاح في الرد)
    let apiKey = null;
    for (let i = 0; i < pool.length; i++) {
      const slot = await bump(env, `q:key:${id}:${i}:${day}`, perKeyLimit, 172800);
      if (slot.ok) { apiKey = pool[i]; break; }
    }
    if (!apiKey) {
      return json({ error: { message: 'خلص حد الاستخدام اليومي لكل مفاتيح ' + id + '. جرّب مزود تاني أو حط مفتاحك من الإعدادات.' } }, 429, cors);
    }

    const payload = { ...body, model, stream: false };
    delete payload.user;

    const upstream = await fetch(def.base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
      body: JSON.stringify(payload)
    });

    const out = await upstream.text();
    // مفيش أي تسجيل لمحتوى المحادثة
    return new Response(out, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors }
    });
  }
};
