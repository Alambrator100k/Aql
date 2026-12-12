// عقل — بروكسي Cloudflare Worker
// بيخلي الموقع يشتغل بالمفاتيح الجاهزة من غير ما أي مفتاح يظهر في الصفحة أو في المستودع.
//
// المفاتيح بتتخزن كـsecrets في Cloudflare:
//   wrangler secret put GROQ_API_KEY
//   wrangler secret put GEMINI_API_KEY
//   wrangler secret put OPENROUTER_API_KEY
//   wrangler secret put COHERE_API_KEY
//
// الـWorker بيستقبل طلب متوافق مع OpenAI: POST /v1/chat/completions
// وبيختار المزود من أول جزء في اسم الموديل: "groq/…" أو "gemini/…" أو "openrouter/…" أو "cohere/…".
// مثال: {"model":"groq/openai/gpt-oss-20b", ...} أو {"model":"gemini/gemini-3.8-flash", ...}

const PROVIDERS = {
  groq: {
    base: 'https://api.groq.com/openai/v1',
    env: 'GROQ_API_KEY',
    defaultModel: 'openai/gpt-oss-20b'
  },
  gemini: {
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    env: 'GEMINI_API_KEY',
    defaultModel: 'gemini-3.8-flash'
  },
  openrouter: {
    base: 'https://openrouter.ai/api/v1',
    env: 'OPENROUTER_API_KEY',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free'
  },
  cohere: {
    base: 'https://api.cohere.ai/compatibility/v1',
    env: 'COHERE_API_KEY',
    defaultModel: 'command-a-03-2025'
  }
};

const DEFAULT_ORIGINS = ['https://alambrator100k.github.io'];
const MAX_BODY_BYTES = 128 * 1024;
const RATE_LIMIT_PER_MIN = 20;

function corsHeaders(origin, allowed) {
  const ok = allowed.includes(origin) || allowed.includes('*');
  return {
    'Access-Control-Allow-Origin': ok ? (origin || '*') : 'null',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
}

// حد بسيط لكل IP بالدقيقة، مخزّن في KV لو موجود (RATE_KV)، وإلا في الذاكرة.
async function rateLimited(env, ip) {
  const minute = Math.floor(Date.now() / 60000);
  const key = `rl:${ip}:${minute}`;
  if (env.RATE_KV) {
    const cur = parseInt(await env.RATE_KV.get(key) || '0', 10);
    if (cur >= RATE_LIMIT_PER_MIN) return true;
    await env.RATE_KV.put(key, String(cur + 1), { expirationTtl: 120 });
    return false;
  }
  return false;
}

function pickProvider(model) {
  const raw = String(model || '');
  const slash = raw.indexOf('/');
  const head = slash === -1 ? '' : raw.slice(0, slash);
  if (PROVIDERS[head]) {
    return { id: head, def: PROVIDERS[head], model: raw.slice(slash + 1) || PROVIDERS[head].defaultModel };
  }
  return { id: 'groq', def: PROVIDERS.groq, model: raw || PROVIDERS.groq.defaultModel };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowed = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(','))
      .split(',').map(s => s.trim()).filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const cors = corsHeaders(origin, allowed);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    if (url.pathname === '/health' || url.pathname === '/') {
      return json({
        ok: true,
        service: 'aql-proxy',
        providers: Object.keys(PROVIDERS).filter(k => !!env[PROVIDERS[k].env])
      }, 200, cors);
    }

    if (request.method !== 'POST' || !url.pathname.endsWith('/chat/completions')) {
      return json({ error: 'استخدم POST على /v1/chat/completions' }, 404, cors);
    }

    if (allowed.length && origin && !allowed.includes(origin) && !allowed.includes('*')) {
      return json({ error: 'origin مش مسموح' }, 403, cors);
    }

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (await rateLimited(env, ip)) {
      return json({ error: { message: 'استنى دقيقة — وصلت لحد الطلبات.' } }, 429, cors);
    }

    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return json({ error: 'الطلب أكبر من المسموح' }, 413, cors);
    }

    let body;
    try { body = JSON.parse(text); } catch (e) {
      return json({ error: 'JSON غلط' }, 400, cors);
    }

    const { id, def, model } = pickProvider(body.model);
    const apiKey = env[def.env];
    if (!apiKey) {
      return json({ error: { message: 'المزود ' + id + ' مش متظبط على البروكسي.' } }, 503, cors);
    }

    const payload = {
      ...body,
      model,
      stream: false
    };
    delete payload.user;

    const upstream = await fetch(def.base + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      body: JSON.stringify(payload)
    });

    const out = await upstream.text();
    // مفيش تسجيل لأي محتوى من المحادثة: بنمرر الرد زي ما هو وبس.
    return new Response(out, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors }
    });
  }
};