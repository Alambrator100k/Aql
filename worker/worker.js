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

// أقصى وقت نستناه لمزود واحد في الشات: بعد كده بنسيب الموديل ونكمل على اللي بعده.
const CHAT_UPSTREAM_MS = 25000;
// عدّاد دوران بسيط: بيخلّي كل طلب يبدأ من مزود بديل مختلف (توزيع حمل)
let CHAT_ROTATION = 0;
// طلبات شغالة دلوقتي: نفس الطلب من نفس الجلسة بيتشارك نفس النداء (دوسة مرتين ما تحسبش مرتين)
const CHAT_INFLIGHT = new Map();

// أصوات ElevenLabs المتاحة على الخطة المجانية (اتجربت لايف ٢٠ ديسمبر ٢٠٢٦):
// Sarah / Liam / Daniel / Adam بيرجعوا 200، وRachel (21m00Tcm4TlvDq8ikWAM) بقى 402 مدفوع.
export const TTS_DEFAULT_VOICE = 'EXAVITQu4vr4xnSDxMaL';
export const TTS_VOICES = [
  { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah', note: 'أنثى، هادية' },
  { id: 'TX3LPaxmHKxFdv7VOQHJ', name: 'Liam', note: 'ذكر، شاب' },
  { id: 'onwK4e9ZLuTAKqWW03F9', name: 'Daniel', note: 'ذكر، خبري' },
  { id: 'pNInz6obpgDQGcFmaJgB', name: 'Adam', note: 'ذكر، عميق' }
];

export const PROVIDERS = {
  groq: {
    base: 'https://api.groq.com/openai/v1',
    env: 'GROQ_API_KEY',
    // اتأكدنا من الأسماء على مزود Groq نفسه: gpt-oss-20b ردّ فعلًا، وllama-3.3-70b-versatile
    // وllama-3.1-8b-instant بيرجعوا 404 رغم إنهم في التوثيق — كل اسم هنا لازم يتجرب على المزود.
    // الترتيب: الأسرع الأول (قياس ١٦ ديسمبر ٢٠٢٦ بطلب صغير).
    models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']
  },
  openrouter: {
    base: 'https://openrouter.ai/api/v1',
    env: 'OPENROUTER_API_KEY',
    // meta/muse-ember-1.1:free اتشال لأنه بقى بيرد 404 «unavailable for free».
    models: [
      'nvidia/nemotron-3.5-super-vl:free',
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
      'liquid/lfm-3-1.7b:free'
    ]
  },
  cohere: {
    base: 'https://api.cohere.ai/compatibility/v1',
    env: 'COHERE_API_KEY',
    models: ['command-a-03-2025', 'command-r-plus-08-2024']
  },
  // Workers AI على نفس حساب Cloudflare (خطة مجانية: 10,000 Neuron في اليوم).
  // مش محتاج مفتاح: بيتكلم مع الـAI binding مباشرة، فالكتالوج هنا هو أكبر حاجة مجانية عندنا.
  cf: {
    base: 'workers-ai',
    env: 'CF_AI_BINDING',
    models: [
      '@cf/qwen/qwen2.5-coder-32b-instruct',
      '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      '@cf/mistralai/mistral-small-3.1-24b-instruct',
      '@cf/ibm-granite/granite-4.0-h-micro',
      '@cf/openai/gpt-oss-20b',
      '@cf/openai/gpt-oss-120b',
      '@cf/meta/llama-4-scout-17b-16e-instruct',
      '@cf/qwen/qwen3.8-27b'
    ]
  },
  // NVIDIA NIM: نفس صيغة OpenAI (integrate.api.nvidia.com). الخطة المجانية بتدي كريدتس،
  // والمفتاح بيتولد من build.nvidia.com. كل اسم هنا لازم يرد رد حقيقي قبل ما يفضل في الكتالوج.
  nvidia: {
    base: 'https://integrate.api.nvidia.com/v1',
    env: 'NVIDIA_API_KEY',
    models: [
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
      'nvidia/nemotron-3.5-super-vl-120b-a12b'
    ]
  },
  // Gemini آخر خيار: بطيء (قياس ١٩.٩ ثانية على طلب صغير)، فمش في أي سلسلة بدائل.
  gemini: {
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    env: 'GEMINI_API_KEY',
    // gemini-2.5-flash اتشال: المزود رد 404 «no longer available to new users».
    // جيل Gemini 4 (١٩ ديسمبر ٢٠٢٦): helium ردّ رد حقيقي على الحصة المجانية، والباقي لأ:
    // hydrogen = 503 «high demand» وعلّق بعدها، carbon وneon = 429 «quota exceeded» على الخطة المجانية.
    // helium اتشال ٢٥ ديسمبر: 503 في طلب، و50.2 و6.0 و3.0 ثانية في التلاتة اللي بعده —
    // يعني أغلب الطلبات كانت هتتقطع عند سقف الـ25 ثانية وتتحول لموديل تاني من غير علم المستخدم.
    models: ['gemini-3.5-flash-lite']
  }
};

// موديلات بتشوف الصور: البوابة بتقفلها على مزودها (شوف منطق pin تحت).
// لازم تتحدّث يدويًا لما نضيف موديل جديد بيشوف.
// موديلات بتشوف الصور — دي بس اللي ردّت على صورة حقيقية (اختبار ٢٠ ديسمبر ٢٠٢٦):
// mistral-small 1759ms وgemini-flash-lite 3902ms. التلاتة التانية (nemotron super-vl من nvidia
// وopenrouter الاتنين) بيرجعوا 503 «Provider returned error» أو «content safety screening» مش متاح.
export const VISION_MODELS = [
  'cf/@cf/mistralai/mistral-small-3.1-24b-instruct',
  'gemini/gemini-3.5-flash-lite'
];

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
// البدائل كلها من أسرع مزودين ردّوا فعلًا. Gemini مش هنا بقصد: بطيء جدًا (٢٠ ثانية).
const FALLBACKS = {
  groq: ['cf/@cf/meta/llama-3.3-70b-instruct-fp8-fast', 'openrouter/nvidia/nemotron-3.5-super-vl:free'],
  gemini: ['groq/openai/gpt-oss-20b', 'cf/@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
  cohere: ['groq/openai/gpt-oss-20b', 'cf/@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
  openrouter: ['groq/openai/gpt-oss-20b', 'cf/@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
  cf: ['groq/openai/gpt-oss-20b']
};

// حقول بتاعتنا إحنا (البروكسي) مش بتاعة المزود: لازم تتشال قبل ما الطلب يطلع بره.
// ده اللي كان بيكسر طلبات الصور: حقل fallback كان بيوصل لـ Gemini فيرد 400.
const PROXY_OWNED = ['user', 'fallback', 'pin', 'pinProvider', 'pin_provider', 'provider', 'aql', 'debug'];

// هل الطلب فيه صورة؟ (صيغة OpenAI: content: [{type:'image_url'...}] وأي صيغة قريبة)
function payloadHasImage(body) {
  const msgs = Array.isArray(body && body.messages) ? body.messages : [];
  for (const m of msgs) {
    const c = m && m.content;
    if (!Array.isArray(c)) continue;
    for (const part of c) {
      if (!part || typeof part !== 'object') continue;
      const t = String(part.type || '');
      if (t === 'image_url' || t === 'image' || t === 'input_image') return true;
      if (part.image_url || part.image || part.inline_data || part.inlineData) return true;
    }
  }
  return false;
}

// نص قصير من رد المزود عشان رسالة الخطأ تبقى مفيدة من غير ما ترجّع صفحة كاملة
function upstreamDetail(raw) {
  if (!raw) return '';
  let m = '';
  try {
    const j = JSON.parse(raw);
    const first = Array.isArray(j) ? j[0] : j;
    m = (first && first.error && (first.error.message || first.error.status)) || (first && first.message) || '';
  } catch (e) {
    m = String(raw);
  }
  m = String(m).replace(/\s+/g, ' ').trim();
  return m.length > 300 ? m.slice(0, 300) + '...' : m;
}

const DEFAULT_ORIGINS = ['https://alambrator100k.github.io'];
const MAX_BODY_BYTES = 64 * 1024;
const CHALLENGE_TTL = 120;

// مفاتيح متعددة لكل مزود: GROQ_API_KEYS="k1,k2,k3" أو مفتاح واحد في GROQ_API_KEY
export function keysFor(env, def) {
  // Workers AI مش مزود HTTP: مفيش مفتاح، فيه binding. بنعامله كأنه مفتاح واحد ثابت.
  if (def.env === 'CF_AI_BINDING') return env.AI ? ['binding'] : [];
  // بنجمع الاتنين: GEMINI_API_KEYS (مفصولة بفاصلة) + GEMINI_API_KEY، من غير تكرار
  const parts = [];
  for (const v of [env[def.env + 'S'], env[def.env]]) {
    if (!v) continue;
    for (const k of String(v).split(',')) {
      const t = k.trim();
      if (t && !parts.includes(t)) parts.push(t);
    }
  }
  return parts;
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

// زمن الرد المقاس (متوسط ٣ نداءات، ١٩ ديسمبر ٢٠٢٦) بالمللي ثانية.
// الترتيب ده هو اللي الواجهة بتعرضه، والأسرع هو الافتراضي لو المستخدم مش مختار.
export const SPEED_MS = {
  'groq/openai/gpt-oss-120b': 914,
  'cf/@cf/meta/llama-3.3-70b-instruct-fp8-fast': 1003,
  'gemini/gemini-3.5-flash-lite': 1116,
  'groq/openai/gpt-oss-20b': 1117,
  'cf/@cf/qwen/qwen2.5-coder-32b-instruct': 1181,
  'openrouter/liquid/lfm-3-1.7b:free': 1182,
  'cf/@cf/openai/gpt-oss-20b': 1195,
  'cf/@cf/mistralai/mistral-small-3.1-24b-instruct': 1395,
  'openrouter/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free': 1432,
  'cohere/command-r-plus-08-2024': 1465,
  'cf/@cf/openai/gpt-oss-120b': 1665,
  'nvidia/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning': 1692,
  'openrouter/nvidia/nemotron-3.5-super-vl:free': 1981,
  'cohere/command-a-03-2025': 1983,
  'cf/@cf/qwen/qwen3.8-27b': 1997,
  'cf/@cf/ibm-granite/granite-4.0-h-micro': 2846,
  'nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b': 3381,
  'cf/@cf/meta/llama-4-scout-17b-16e-instruct': 4114,
};

export function allowedModels() {
  const out = [];
  for (const [id, def] of Object.entries(PROVIDERS)) {
    for (const m of def.models) out.push(id + '/' + m);
  }
  // الأسرع الأول: الواجهة بتعرض القايمة بترتيبها، فالترتيب هنا = ترتيب المستخدم
  return out.sort((a, b) => (SPEED_MS[a] || 99999) - (SPEED_MS[b] || 99999));
}

// اختيار الموديل لما المستخدم مش محدد: رسالة قصيرة → الأسرع، رسالة محتاجة تفكير → أقوى موديل
export function pickAutoModel(messages = [], hasImage = false) {
  if (hasImage) return VISION_MODELS[0];
  const text = String((messages[messages.length - 1] || {}).content || '');
  const simple = text.length <= 220 && !/\b(اشرح|فسر|قارن|حلل|اكتب كود|برنامج|خطة|مقال|لخص|translate|explain|analyze|compare|write code|plan|essay)\b/i.test(text);
  return simple ? 'groq/openai/gpt-oss-120b' : 'cohere/command-r-plus-08-2024';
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


// ---- فحص بلا مفاتيح: مصادر مفتوحة + قواعد واضحة، وكل رد بيقول مصدره ----
// مفيش مزوّد مدفوع ولا مفتاح هنا: OpenPhish feed، قوايم abuse.ch المفتوحة، وRDAP لعمر الدومين.
const BRANDS = ['google','facebook','paypal','microsoft','apple','amazon','whatsapp','instagram','netflix','linkedin','twitter','youtube','telegram','tiktok','binance','coinbase','vodafone','etisalat','instapay','fawry','nbe','banquemisr','stripe','dropbox','outlook','office365','icloud','steam','dhl','aramex'];
const SUSPICIOUS_TLDS = ['.zip','.mov','.top','.xyz','.tk','.ml','.ga','.cf','.gq','.work','.click','.link','.country','.kim','.loan','.download','.review','.stream','.gdn','.icu','.cam','.rest','.cyou','.monster','.quest','.buzz','.bar','.beauty'];
const SHORTENERS = ['bit.ly','tinyurl.com','t.co','goo.gl','ow.ly','is.gd','buff.ly','cutt.ly','rb.gy','shorturl.at','tiny.cc','bit.do','s.id'];
const FEED_CACHE = new Map();  // url -> {at, lines:Set} في ذاكرة الـisolate بس

async function fetchText(url, ms = 6000, extraHeaders = null) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const headers = { 'User-Agent': 'aql-proxy/1.0 (+scan)' };
    if (extraHeaders) for (const [k, v] of Object.entries(extraHeaders)) if (v) headers[k] = v;
    const res = await fetch(url, { signal: ctl.signal, headers });
    if (!res.ok) return { ok: false, status: res.status, text: '' };
    const text = await res.text();
    return { ok: true, status: res.status, text };
  } catch (e) {
    return { ok: false, status: 0, text: '', error: String((e && e.name) || e) };
  } finally {
    clearTimeout(t);
  }
}

async function feedSet(url, ttlMs) {
  const hit = FEED_CACHE.get(url);
  const now = Date.now();
  if (hit && now - hit.at < ttlMs) return { ok: true, cached: true, lines: hit.lines };
  const r = await fetchText(url);
  if (!r.ok) return { ok: false, cached: false, lines: new Set(), status: r.status, error: r.error };
  const lines = new Set(r.text.split('\n').map(x => x.trim()).filter(x => x && !x.startsWith('#')));
  FEED_CACHE.set(url, { at: now, lines });
  return { ok: true, cached: false, lines };
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    const tmp = prev; prev = cur; cur = tmp;
  }
  return prev[n];
}

async function rdapAgeDays(domain) {
  const r = await fetchText('https://rdap.org/domain/' + encodeURIComponent(domain), 6000);
  if (!r.ok) return { ok: false, status: r.status, error: r.error || 'http ' + r.status };
  let j;
  try { j = JSON.parse(r.text); } catch (e) { return { ok: false, error: 'bad json' }; }
  const events = Array.isArray(j.events) ? j.events : [];
  const reg = events.find(e => /registration/i.test(String(e.eventAction || '')));
  if (!reg || !reg.eventDate) return { ok: false, error: 'no registration event' };
  const days = Math.floor((Date.now() - Date.parse(reg.eventDate)) / 86400000);
  return { ok: true, days, registered: reg.eventDate, registrar: (Array.isArray(j.entities) ? '' : '') };
}


// ---------- /v1/scan/file: فحص ملف ببصمته على أكتر من مصدر ----------
// كل مصدر بيظهر في صف لوحده، واللي مش متظبط أو مردّش بياخد ok:false ومش بيوقف الرد.
// الحكم النهائي من المحركات بس — مفيش أي درجة محلية.
const SCAN_FILE_CACHE_HOURS = 6;

// Team Cymru Malware Hash Registry: DNS TXT، مجاني ومن غير مفتاح.
// الرد وقت آخر مشاهدة + عدد الأيام اللي المحرك شافه فيها.
export async function teamCymruHash(hash) {
  const name = hash + '.malware.hash.cymru.com';
  const txt = await dohLookup(name, 'TXT');
  const a = await dohLookup(name, 'A');
  const known = (a.values || []).some(v => String(v).startsWith('127.0.0.2'));
  if (!txt.ok) return { ok: false, error: txt.error || 'dns fail' };
  const line = (txt.values || []).map(v => String(v).replace(/"/g, '')).find(Boolean) || '';
  const parts = line.trim().split(/\s+/);
  const ts = Number(parts[0]);
  const days = Number(parts[1]);
  if (!known && !Number.isFinite(days)) return { ok: true, known: false };
  return { ok: true, known: true, lastSeen: Number.isFinite(ts) ? new Date(ts * 1000).toISOString() : null, detections: Number.isFinite(days) ? days : null };
}

// ---- مصادر فحص الملفات بالبصمة: كل واحد بيرجع صف واحد في sources ----
async function fetchJson(url, opts, ms = 9000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    const text = await r.text();
    let j = null;
    try { j = JSON.parse(text); } catch (e) { j = null; }
    return { status: r.status, ok: r.ok, json: j, text };
  } catch (e) {
    return { status: 0, ok: false, json: null, text: '', error: String((e && e.name) || e) };
  } finally { clearTimeout(t); }
}

// نفس fetchJson بس بيرجع البايتات base64 — لملفات الصوت اللي بترجع من ElevenLabs وDeepgram.
async function fetchB64(url, opts, ms = 30000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    const buf = await r.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return {
      status: r.status,
      ok: r.ok,
      b64: bytes.length ? btoa(bin) : '',
      bytes: bytes.length,
      contentType: r.headers.get('content-type') || '',
      text: r.ok ? '' : new TextDecoder().decode(bytes.slice(0, 400))
    };
  } catch (e) {
    return { status: 0, ok: false, b64: '', bytes: 0, contentType: '', text: '', error: String((e && e.name) || e) };
  } finally { clearTimeout(t); }
}

// ---- AbuseIPDB: سمعة IP (مع كاش ٦ ساعات عشان الحصة اليومية) ----
async function abuseIpdb(env, ip, st) {
  if (!env.ABUSEIPDB_API_KEY) return { ok: false, status: 0, data: null, reason: 'no_key' };
  const key = 'abuse:' + ip;
  const cached = await kvGet(env, key, st);
  if (cached) {
    try { return { ok: true, data: JSON.parse(cached), cached: true }; } catch (e) {}
  }
  const r = await fetchJson('https://api.abuseipdb.com/api/v2/check?ipAddress=' + encodeURIComponent(ip) + '&maxAgeInDays=90', {
    headers: { Key: env.ABUSEIPDB_API_KEY, Accept: 'application/json' }
  }, 12000);
  const d = r.json && r.json.data;
  if (!r.ok || !d) return { ok: false, status: r.status, data: null, reason: r.text ? String(r.text).slice(0, 120) : 'no_data' };
  const out = {
    ip: d.ipAddress || ip,
    score: typeof d.abuseConfidenceScore === 'number' ? d.abuseConfidenceScore : null,
    reports: d.totalReports || 0,
    country: d.countryCode || null,
    isp: d.isp || null,
    domain: d.domain || null,
    usage: d.usageType || null,
    distinct_users: d.numDistinctUsers || 0,
    last_reported: d.lastReportedAt || null,
    whitelisted: !!d.isWhitelisted,
    verdict: (d.abuseConfidenceScore >= 75) ? 'خطر' : (d.abuseConfidenceScore >= 25) ? 'مشبوه' : 'نضيف'
  };
  try { await kvPut(env, key, JSON.stringify(out), { expirationTtl: 21600 }, st); } catch (e) {}
  return { ok: true, data: out, cached: false };
}

// تحويل دومين لعنوان IP عبر DNS-over-HTTPS بتاع Cloudflare (مفيش DNS مباشر في Workers).
async function resolveIpv4(host) {
  const r = await fetchJson('https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(host) + '&type=A', {
    headers: { Accept: 'application/dns-json' }
  }, 8000);
  const answers = (r.json && r.json.Answer) || [];
  const a = answers.find(x => x.type === 1 && /^[0-9.]+$/.test(String(x.data || '')));
  return a ? String(a.data) : null;
}

// اختيار الحكم من تقارير Hybrid Analysis: التقارير الفاشلة (state=ERROR) بتتطنش
export function verdictFromHaReports(reports) {
  const rp = (reports || []).filter(x => x && String(x.state || '').toUpperCase() === 'SUCCESS' && x.verdict);
  if (!rp.length) return { verdict: 'مش معروف', detail: 'مفيش تحليل مكتمل للبصمة عندهم', malicious: false, raw: null };
  // الأشد الأول: malicious > suspicious > no specific threat
  const rank = { malicious: 3, suspicious: 2 };
  const best = rp.slice().sort((a, b) => (rank[String(b.verdict).toLowerCase()] || 1) - (rank[String(a.verdict).toLowerCase()] || 1))[0];
  const v = String(best.verdict || '').toLowerCase();
  const verdict = v === 'malicious' ? 'خبيث' : (v === 'suspicious' ? 'مشبوه' : 'نظيف');
  const bits = [v];
  if (best.threat_score != null && Number.isFinite(Number(best.threat_score))) bits.push('threat score ' + best.threat_score);
  if (best.av_detect != null && Number.isFinite(Number(best.av_detect))) bits.push(best.av_detect + ' محرك');
  if (best.vx_family) bits.push(String(best.vx_family).slice(0, 30));
  return { verdict, detail: bits.filter(Boolean).join(' — '), malicious: verdict === 'خبيث', raw: v };
}

// Hybrid Analysis (CrowdStrike Falcon Sandbox): بحث بالبصمة
async function hybridAnalysisHash(key, hash) {
  // التوثيق بيقول POST /search/hash اتشال، والبديل GET /search/hash
  const r = await fetchJson('https://hybrid-analysis.com/api/v2/search/hash?hash=' + encodeURIComponent(hash), {
    method: 'GET',
    headers: { 'api-key': key, 'User-Agent': 'Falcon Sandbox', 'Accept': 'application/json' }
  });
  if (r.status === 404) return { ok: true, verdict: 'مش معروف', detail: 'البصمة مش موجودة عندهم' };
  if (!r.ok) {
    const msg = (r.json && (r.json.message || (r.json.error && r.json.error.message))) || '';
    return { ok: false, error: 'http ' + r.status + (msg ? ': ' + String(msg).slice(0, 70) : '') };
  }
  const j = r.json;
  // الرد الجديد GET: { sha256s: [...], reports: [...] } — فيه تقارير فاشلة كتير (state=ERROR)
  // والترتيب مش مضمون، فبنختار أحسن تقارير ناجحة بنفسنا.
  return { ok: true, ...verdictFromHaReports(j && j.reports) };
}

// MetaDefender Cloud: /v4/hash/{hash}
async function metaDefenderHash(key, hash) {
  const r = await fetchJson('https://api.metadefender.com/v4/hash/' + encodeURIComponent(hash), {
    headers: { apikey: key }
  });
  if (r.status === 404) return { ok: true, verdict: 'مش معروف', detail: 'البصمة مش موجودة عندهم' };
  if (!r.ok) return { ok: false, error: 'http ' + r.status };
  const sr = (r.json && r.json.scan_results) || {};
  const res = String(sr.scan_all_result_a || '');
  const detected = Number(sr.total_detected_avs);
  const total = Number(sr.total_avs);
  const malicious = /infected|malicious/i.test(res) || (Number.isFinite(detected) && detected > 0);
  return {
    ok: true,
    verdict: malicious ? 'خبيث' : (res ? 'نظيف' : 'مش معروف'),
    detail: Number.isFinite(detected) && Number.isFinite(total) ? detected + ' من ' + total + ' محرك' : (res || 'رد من غير أرقام'),
    malicious
  };
}

// Kaspersky OpenTIP: /api/v1/search/hash
async function openTipHash(key, hash) {
  const r = await fetchJson('https://opentip.kaspersky.com/api/v1/search/hash?request=' + encodeURIComponent(hash), {
    headers: { 'x-api-key': key, 'Accept': 'application/json' }
  });
  if (r.status === 404) return { ok: true, verdict: 'مش معروف', detail: 'البصمة مش موجودة عندهم' };
  if (!r.ok) return { ok: false, error: 'http ' + r.status };
  const j = r.json || {};
  const zoneRaw = String(j.Zone || '');
  const zone = zoneRaw.toLowerCase();
  const statusRaw = String((j.FileGeneralInfo && j.FileGeneralInfo.FileStatus) || '');
  const status = statusRaw.toLowerCase();
  let verdict = 'مش معروف';
  if (zone === 'red' || status === 'malware') verdict = 'خبيث';
  else if (zone === 'orange' || zone === 'yellow' || status === 'adware' || status === 'riskware' || status === 'suspicious') verdict = 'مشبوه';
  else if (zone === 'green' || status === 'clean') verdict = 'نظيف';
  const bits = [];
  if (zoneRaw) bits.push('منطقة ' + zoneRaw);
  if (statusRaw) bits.push(statusRaw);
  return {
    ok: true,
    verdict,
    detail: bits.length ? bits.join(' — ') : 'رد من غير تصنيف',
    malicious: verdict === 'خبيث'
  };
}

// MalwareBazaar (abuse.ch): POST data=query&hash=
async function malwareBazaarHash(key, hash) {
  const r = await fetchJson('https://mb-api.abuse.ch/api/v1/', {
    method: 'POST',
    headers: { 'Auth-Key': key, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ query: 'get_info', hash }).toString()
  }, 10000);
  if (!r.ok) return { ok: false, error: 'http ' + r.status };
  const st = String((r.json && r.json.query_status) || '');
  if (st === 'hash_not_found') return { ok: true, verdict: 'مش معروف', detail: 'البصمة مش موجودة عندهم' };
  if (st !== 'ok') return { ok: false, error: st || 'رد غير متوقع' };
  const d = (r.json.data && r.json.data[0]) || {};
  return {
    ok: true,
    verdict: 'خبيث',
    detail: [d.signature || d.file_type_mime || 'عينة مسجلة', d.first_seen ? 'أول ظهور ' + String(d.first_seen).slice(0, 10) : ''].filter(Boolean).join(' — '),
    malicious: true,
    tags: Array.isArray(d.tags) ? d.tags.slice(0, 5) : []
  };
}

export async function scanFileMulti(env, body, st) {
  const t0 = Date.now();
  // البصمة ممكن تيجي md5 أو sha1 أو sha256 في أي حقل، والنوع بيتحدد من الطول.
  const norm = (v) => String(v || '').trim().toLowerCase();
  const isHex = (h, n) => new RegExp('^[a-f0-9]{' + n + '}$').test(h);
  const given = {
    md5: norm(body && body.md5),
    sha1: norm(body && body.sha1),
    sha256: norm(body && body.sha256)
  };
  const any = norm(body && body.hash);
  const sha256 = isHex(given.sha256, 64) ? given.sha256 : (isHex(any, 64) ? any : '');
  const sha1 = isHex(given.sha1, 40) ? given.sha1 : (isHex(any, 40) ? any : '');
  const md5 = isHex(given.md5, 32) ? given.md5 : (isHex(any, 32) ? any : '');
  const hash = sha256 || sha1 || md5 || norm(body && (body.hash || body.sha256 || body.sha1 || body.md5));
  const out = {
    ok: true, hash, hashes: { md5: md5 || null, sha1: sha1 || null, sha256: sha256 || null }, verdict: 'مش معروف',
    engines: { total: 0, malicious: 0, flagged: 0 },
    detections: [], sources: [],
    file: { names: [], first_seen: null, last_seen: null, size: Number.isFinite(Number(body && body.size)) ? Number(body.size) : null, type: (body && body.type) || null, tags: [] },
    quota: { cached: false, cache_hours: SCAN_FILE_CACHE_HOURS }, note: ''
  };
  if (!sha256 && !sha1 && !md5) {
    return { ...out, ok: false, error: { code: 'bad_hash', message: 'لازم بصمة MD5 (32) أو SHA-1 (40) أو SHA-256 (64) بالهيكس.' } };
  }

  // الكاش بالمفاتيح اللي اتبعتت كلها — نفس الـsha256 مع md5 مختلف لازم يبقى نتيجة تانية
  const cacheKey = 'scanfile:v24:' + hash + ':' + (md5 || '-') + ':' + (sha1 || '-');
  try {
    const hit = await kvGet(env, cacheKey, st);
    if (hit) {
      const c = JSON.parse(hit);
      c.quota = { ...(c.quota || {}), cached: true, cache_hours: SCAN_FILE_CACHE_HOURS };
      return c;
    }
  } catch (e) {}

  const add = (name, ok, verdict, detail, ms, note) => out.sources.push({ name, ok, verdict: verdict || null, detail: detail || null, ms: ms || 0, note: note || null });
  const notConfigured = (name, envName) => add(name, false, 'مش متاح', null, 0, 'المفتاح مش متظبط (' + envName + ')');

  // 1) VirusTotal
  {
    const s0 = Date.now();
    try {
      const vt = await scanVirusTotalHash(env, hash, st);
      const eng = (vt && vt.engines) || {};
      if (vt && vt.ok) {
        add('virustotal', true, vt.verdict || null, (eng.flagged || 0) + ' محرك من ' + (eng.total || 0), Date.now() - s0, null);
        out.engines.total += Number(eng.total || 0);
        out.engines.malicious += Number(eng.malicious || 0);
        out.engines.flagged += Number(eng.flagged || 0);
        for (const d of (vt.detections || [])) out.detections.push({ engine: d.engine || d.category || 'vt', result: d.result || '' });
        if (vt.names && vt.names.length) out.file.names = vt.names.slice(0, 10);
        if (vt.first_seen) out.file.first_seen = vt.first_seen;
        if (vt.last_seen) out.file.last_seen = vt.last_seen;
        if (vt.type_description && !out.file.type) out.file.type = vt.type_description;
        if (vt.tags && vt.tags.length) out.file.tags = vt.tags.slice(0, 10);
      } else {
        const msg = (vt && vt.error && vt.error.message) || 'مردّش';
        add('virustotal', false, 'مش متاح', null, Date.now() - s0, msg.slice(0, 90));
      }
    } catch (e) {
      add('virustotal', false, 'مش متاح', null, Date.now() - s0, String((e && e.message) || e).slice(0, 90));
    }
  }

  // 2) Team Cymru Malware Hash Registry — DNS، من غير مفتاح
  // القايمة مبنية على MD5، واسم الـDNS أقصى طوله ٦٣ حرف، فSHA-256 (٦٤ حرف) مستحيل يتسأل عنها أصلًا.
  const mhrHash = md5 || (hash.length === 32 ? hash : '');
  if (!mhrHash) {
    add('team-cymru-mhr', true, 'مش معروف', null, 0, 'القايمة بتشتغل بـMD5 بس — ابعت md5 في الطلب عشان تتسأل');
  } else {
    const s0 = Date.now();
    try {
      const tc = await teamCymruHash(mhrHash);
      if (tc.ok) {
        if (tc.known) {
          add('team-cymru-mhr', true, 'خبيث', 'شوهد في ' + (tc.detections || 0) + ' يوم محرك', Date.now() - s0, null);
          // أرقام engines بتاعة VirusTotal بس — عشان اللي فوق يطابق صف VirusTotal بالحرف
          if (tc.lastSeen) out.file.last_seen = out.file.last_seen || tc.lastSeen;
        } else {
          add('team-cymru-mhr', true, 'مش معروف', 'البصمة مش موجودة في القايمة', Date.now() - s0, null);
        }
      } else {
        add('team-cymru-mhr', false, 'مش متاح', null, Date.now() - s0, String(tc.error || 'dns fail').slice(0, 90));
      }
    } catch (e) {
      add('team-cymru-mhr', false, 'مش متاح', null, Date.now() - s0, String((e && e.message) || e).slice(0, 90));
    }
  }

  // 3) Hybrid Analysis
  if (!env.HYBRID_API_KEY) notConfigured('hybrid-analysis', 'HYBRID_API_KEY');
  else {
    const s0 = Date.now();
    try {
      const r = await hybridAnalysisHash(env.HYBRID_API_KEY, hash);
      add('hybrid-analysis', r.ok, r.ok ? r.verdict : 'مش متاح', r.ok ? r.detail : null, Date.now() - s0, r.ok ? null : String(r.error || '').slice(0, 90));
    } catch (e) { add('hybrid-analysis', false, 'مش متاح', null, Date.now() - s0, String((e && e.message) || e).slice(0, 90)); }
  }
  // 4) MetaDefender Cloud
  if (!env.METADEFENDER_API_KEY) notConfigured('metadefender', 'METADEFENDER_API_KEY');
  else {
    const s0 = Date.now();
    try {
      const r = await metaDefenderHash(env.METADEFENDER_API_KEY, hash);
      add('metadefender', r.ok, r.ok ? r.verdict : 'مش متاح', r.ok ? r.detail : null, Date.now() - s0, r.ok ? null : String(r.error || '').slice(0, 90));
    } catch (e) { add('metadefender', false, 'مش متاح', null, Date.now() - s0, String((e && e.message) || e).slice(0, 90)); }
  }
  // 5) Kaspersky OpenTIP
  if (!env.OPENTIP_API_KEY) notConfigured('kaspersky-opentip', 'OPENTIP_API_KEY');
  else {
    const s0 = Date.now();
    try {
      const r = await openTipHash(env.OPENTIP_API_KEY, hash);
      add('kaspersky-opentip', r.ok, r.ok ? r.verdict : 'مش متاح', r.ok ? r.detail : null, Date.now() - s0, r.ok ? null : String(r.error || '').slice(0, 90));
    } catch (e) { add('kaspersky-opentip', false, 'مش متاح', null, Date.now() - s0, String((e && e.message) || e).slice(0, 90)); }
  }
  // 6) MalwareBazaar (abuse.ch)
  if (!env.ABUSE_CH_AUTH_KEY) notConfigured('malwarebazaar', 'ABUSE_CH_AUTH_KEY');
  else {
    const s0 = Date.now();
    try {
      const r = await malwareBazaarHash(env.ABUSE_CH_AUTH_KEY, hash);
      add('malwarebazaar', r.ok, r.ok ? r.verdict : 'مش متاح', r.ok ? r.detail : null, Date.now() - s0, r.ok ? null : String(r.error || '').slice(0, 90));
      if (r.ok && r.tags && r.tags.length) out.file.tags = [...new Set([...(out.file.tags || []), ...r.tags])].slice(0, 10);
    } catch (e) { add('malwarebazaar', false, 'مش متاح', null, Date.now() - s0, String((e && e.message) || e).slice(0, 90)); }
  }

  // الحكم: من المحركات بس
  const flagged = out.engines.flagged || out.sources.some(x => x.ok && x.verdict === 'خبيث');
  const suspicious = out.sources.some(x => x.ok && x.verdict === 'مشبوه');
  const answered = out.sources.filter(s => s.ok).length;
  if (flagged > 0) out.verdict = 'خبيث';
  else if (suspicious) out.verdict = 'مشبوه';
  else if (out.engines.total > 0 && answered > 0) out.verdict = 'نظيف';
  else out.verdict = 'مش معروف';

  out.note = flagged > 0
    ? 'الحكم من المحركات اللي كشفت الملف، مش من أي تحليل محلي.'
    : (suspicious
      ? 'مفيش محرك كشف الملف، بس فيه مصدر شايفه مشبوه — شوف التفاصيل تحت.'
      : (out.engines.total > 0 ? 'مفيش محرك كشف الملف لحد دلوقتي — ده مش دليل إنه آمن.' : 'مفيش مصدر عرف البصمة دي.'));
  out.quota.ms = Date.now() - t0;
  try { await kvPut(env, cacheKey, JSON.stringify(out), { expirationTtl: SCAN_FILE_CACHE_HOURS * 3600 }, st); } catch (e) {}
  return out;
}

// ---------- /v1/lookup/domain: بيانات الموقع نفسه ----------
// كل مصدر هنا مجاني ومن غير مفتاح، وكل واحد بيظهر في sources لوحده؛ اللي ميردّش بياخد ok:false
// ومش بيفشّل الرد كله. النتيجة بتتخزن ٦ ساعات في KV عشان مانضربش حدود الخدمات المجانية.
const LOOKUP_CACHE_HOURS = 6;
const IPAPI_PER_MINUTE = 45;

const HOSTING_HINTS = [
  [/cloudflare/i, 'Cloudflare'],
  [/github/i, 'GitHub Pages'],
  [/amazon|aws|ec2/i, 'AWS'],
  [/google|gcp/i, 'Google Cloud'],
  [/microsoft|azure/i, 'Azure'],
  [/digitalocean/i, 'DigitalOcean'],
  [/linode|akamai/i, 'Akamai / Linode'],
  [/hetzner/i, 'Hetzner'],
  [/ovh/i, 'OVH'],
  [/contabo/i, 'Contabo'],
  [/oracle/i, 'Oracle Cloud'],
  [/vultr|choopa/i, 'Vultr'],
  [/hostinger/i, 'Hostinger'],
  [/godaddy/i, 'GoDaddy'],
  [/namecheap/i, 'Namecheap'],
  [/vercel/i, 'Vercel'],
  [/netlify/i, 'Netlify'],
  [/fastly/i, 'Fastly'],
  [/alibaba|aliyun/i, 'Alibaba Cloud'],
  [/tencent/i, 'Tencent Cloud'],
  [/starlink|spacex/i, 'Starlink'],
  [/etisalat|orange|vodafone|telecom|te-data|link\.net|we\.eg/i, 'مزود إنترنت محلي'],
  [/israel|bezeq|hotnet/i, 'مزود إنترنت محلي']
];

// اسم استضافة مفهوم بدل ASN خام
export function hostingLabel({ org, isp, asname, country }) {
  const hay = [org, isp, asname].filter(Boolean).join(' ');
  for (const [rx, label] of HOSTING_HINTS) if (rx.test(hay)) return label;
  if (org) return org;
  if (isp) return isp;
  if (asname) return asname;
  return country ? 'مش معروف (غالبًا استضافة في ' + country + ')' : 'مش معروف';
}

async function dohLookup(name, type) {
  const r = await fetchText('https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(name) + '&type=' + type + '&ct=application/dns-json', 7000, { 'Accept': 'application/dns-json' });
  if (!r.ok) return { ok: false, error: r.error || ('http ' + r.status), values: [] };
  let j = null;
  try { j = JSON.parse(r.text); } catch (e) { return { ok: false, error: 'bad json', values: [] }; }
  const ans = Array.isArray(j.Answer) ? j.Answer : [];
  const values = ans.filter(a => a && a.data).map(a => String(a.data));
  return { ok: true, values };
}

// أرقام عربية + نص عمر مفهوم
export function arDigits(n) {
  return String(n).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

export function ageText(days) {
  if (!Number.isFinite(days) || days < 0) return null;
  if (days < 1) return 'أقل من يوم';
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  const rest = days % 30;
  const parts = [];
  if (years === 1) parts.push('سنة');
  else if (years === 2) parts.push('سنتين');
  else if (years > 2) parts.push(arDigits(years) + ' سنين');
  if (months === 1) parts.push('شهر');
  else if (months === 2) parts.push('شهرين');
  else if (months > 2) parts.push(arDigits(months) + ' شهور');
  if (!years && rest > 0) parts.push(arDigits(rest) + ' يوم');
  if (!parts.length) parts.push(arDigits(days) + ' يوم');
  return parts.join(' و');
}

export function daysBetween(fromIso, toMs = Date.now()) {
  const t = Date.parse(String(fromIso || ''));
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((toMs - t) / 86400000));
}

// RDAP للـIP: بيعطينا أول تاريخ تسجيل بلوك الـIP (تقدير لعمر الاستضافة)
async function rdapIpLookup(ip) {
  const r = await fetchText('https://rdap.org/ip/' + encodeURIComponent(ip), 9000, { 'Accept': 'application/rdap+json' });
  if (!r.ok) return { ok: false, error: r.error || ('http ' + r.status) };
  let j = null;
  try { j = JSON.parse(r.text); } catch (e) { return { ok: false, error: 'bad json' }; }
  let created = null;
  for (const e of (Array.isArray(j.events) ? j.events : [])) {
    const a = String(e.eventAction || '').toLowerCase();
    if (a === 'registration' && e.eventDate) created = e.eventDate;
  }
  return { ok: true, created, handle: j.handle || null, name: j.name || null };
}

async function rdapDomainLookup(domain) {
  const r = await fetchText('https://rdap.org/domain/' + encodeURIComponent(domain), 9000, { 'Accept': 'application/rdap+json' });
  if (!r.ok) return { ok: false, error: r.error || ('http ' + r.status) };
  let j = null;
  try { j = JSON.parse(r.text); } catch (e) { return { ok: false, error: 'bad json' }; }
  const ev = {};
  for (const e of (Array.isArray(j.events) ? j.events : [])) {
    const a = String(e.eventAction || '').toLowerCase();
    if (a === 'registration') ev.created = e.eventDate || null;
    else if (a === 'expiration') ev.expires = e.eventDate || null;
    else if (a === 'last changed' || a === 'last update of rdap database') ev.updated = ev.updated || e.eventDate || null;
  }
  let registrar = null;
  const ents = Array.isArray(j.entities) ? j.entities : [];
  for (const en of ents) {
    const roles = Array.isArray(en.roles) ? en.roles : [];
    if (roles.includes('registrar')) {
      const v = (en.vcardArray && en.vcardArray[1]) || [];
      for (const item of v) if (Array.isArray(item) && item[0] === 'fn' && item[3]) registrar = String(item[3]);
      if (!registrar && en.handle) registrar = String(en.handle);
      break;
    }
  }
  return { ok: true, registrar, created: ev.created || null, expires: ev.expires || null, updated: ev.updated || null };
}

async function ipApiLookup(ip) {
  const fields = 'status,message,country,countryCode,regionName,city,isp,org,as,asname,hosting,query';
  const r = await fetchText('http://ip-api.com/json/' + encodeURIComponent(ip) + '?fields=' + fields, 8000);
  if (!r.ok) return { ok: false, error: r.error || ('http ' + r.status) };
  let j = null;
  try { j = JSON.parse(r.text); } catch (e) { return { ok: false, error: 'bad json' }; }
  if (j.status !== 'success') return { ok: false, error: String(j.message || 'fail') };
  return { ok: true, raw: j };
}

// شهادة TLS: مفيش وصول لشهادة الاتصال نفسها من الـWorker، فبنقرا أحدث شهادة صادرة للدومين
// من CertSpotter (سريع) ولو مردّش بنجرب crt.sh.
async function certLookup(domain) {
  const cs = await fetchText('https://api.certspotter.com/v1/issuances?domain=' + encodeURIComponent(domain) + '&include_subdomains=false&expand=issuer&expand=dns_names', 8000, { 'Accept': 'application/json' });
  if (cs.ok) {
    let arr = null;
    try { arr = JSON.parse(cs.text); } catch (e) { arr = null; }
    if (Array.isArray(arr) && arr.length) {
      const best = arr.reduce((a, b) => (String(b.not_after || '') > String(a.not_after || '') ? b : a), arr[0]);
      const iss = best.issuer || {};
      return { ok: true, issuer: iss.name || iss.friendly_name || null, subject: (best.dns_names || [])[0] || null, valid_from: best.not_before || null, valid_to: best.not_after || null };
    }
  }
  return certLookupCrtSh(domain);
}

// شهادة TLS: crt.sh بيدّي أحدث شهادة صادرة للدومين (مفيش وصول لشهادة الاتصال نفسها من الـWorker)
async function certLookupCrtSh(domain) {
  const r = await fetchText('https://crt.sh/?q=' + encodeURIComponent(domain) + '&output=json&exclude=expired&deduplicate=Y', 9000);
  if (!r.ok) return { ok: false, error: r.error || ('http ' + r.status) };
  let arr = null;
  try { arr = JSON.parse(r.text); } catch (e) { return { ok: false, error: 'bad json' }; }
  if (!Array.isArray(arr) || !arr.length) return { ok: false, error: 'مفيش شهادات مسجلة' };
  const best = arr.reduce((a, b) => (String(b.not_after || '') > String(a.not_after || '') ? b : a), arr[0]);
  return { ok: true, issuer: best.issuer_name || null, subject: best.common_name || null, valid_from: best.not_before || null, valid_to: best.not_after || null };
}

// فحص HTTP من البروكسي نفسه: كود الرد، السيرفر، سلسلة التحويلات
async function httpProbe(startUrl) {
  const redirects = [];
  let url = startUrl;
  let res = null;
  for (let i = 0; i < 6; i++) {
    let r;
    try {
      r = await fetch(url, { method: 'GET', redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; aql-lookup/1.0)' } });
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e).slice(0, 120), redirects, final_url: url };
    }
    res = r;
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc && i < 5) {
      redirects.push({ from: url, to: loc, status: r.status });
      try { url = new URL(loc, url).toString(); } catch (e) { break; }
      continue;
    }
    break;
  }
  return {
    ok: true,
    status: res ? res.status : 0,
    server: (res && res.headers.get('server')) || null,
    final_url: url,
    redirects,
    tls_version: null
  };
}

export async function lookupDomain(env, rawUrl, st, fresh = false) {
  const out = {
    ok: true, domain: null, ip: null, ipv6: null, asn: null, org: null, isp: null, hosting: null,
    country: null, country_code: null, city: null,
    dns: { a: [], aaaa: [], mx: [], ns: [], txt_count: 0 },
    whois: { registrar: null, created: null, expires: null, updated: null },
    http: { status: null, server: null, final_url: null, redirects: [], tls_version: null },
    cert: { issuer: null, subject: null, valid_from: null, valid_to: null },
    age: { domain_days: null, domain_text: null, hosting_days: null, hosting_text: null, cert_days_left: null, cert_text: null },
    sources: [],
    quota: { cached: false, cache_hours: LOOKUP_CACHE_HOURS, ip_api_per_minute: IPAPI_PER_MINUTE }
  };
  let u = null;
  try { u = new URL(String(rawUrl || '')); } catch (e) { u = null; }
  if (!u || !/^https?:$/.test(u.protocol)) {
    return { ok: false, error: { message: 'الرابط مش صالح — لازم يبدأ بـhttp أو https' } };
  }
  const host = u.hostname.toLowerCase();
  const labels = host.split('.');
  const domain = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ? host : labels.slice(-2).join('.');
  out.domain = domain;

  const cacheKey = 'lookup:' + domain;
  try {
    const hit = fresh ? null : await kvGet(env, cacheKey, st);
    if (hit) {
      const parsed = JSON.parse(hit);
      parsed.quota = { ...(parsed.quota || {}), cached: true, cache_hours: LOOKUP_CACHE_HOURS };
      return parsed;
    }
  } catch (e) {}

  const t0 = Date.now();
  const timed = async (name, fn) => {
    const s0 = Date.now();
    try {
      const r = await fn();
      out.sources.push({ name, ok: !!r.ok, ms: Date.now() - s0, note: r.ok ? (r.note || 'رد') : String(r.error || 'مردّش').slice(0, 90) });
      return r;
    } catch (e) {
      out.sources.push({ name, ok: false, ms: Date.now() - s0, note: String((e && e.message) || e).slice(0, 90) });
      return { ok: false };
    }
  };

  const [aRes, aaaaRes, mxRes, nsRes, txtRes, rdapRes, httpRes] = await Promise.all([
    timed('cloudflare-doh-A', () => dohLookup(domain, 'A')),
    timed('cloudflare-doh-AAAA', () => dohLookup(domain, 'AAAA')),
    timed('cloudflare-doh-MX', () => dohLookup(domain, 'MX')),
    timed('cloudflare-doh-NS', () => dohLookup(domain, 'NS')),
    timed('cloudflare-doh-TXT', () => dohLookup(domain, 'TXT')),
    timed('rdap.org', () => rdapDomainLookup(domain)),
    timed('http', () => httpProbe(u.toString()))
  ]);

  out.dns.a = (aRes.values || []).filter(x => /^\d{1,3}(\.\d{1,3}){3}$/.test(x));
  out.dns.aaaa = (aaaaRes.values || []).filter(x => x.includes(':'));
  out.dns.mx = (mxRes.values || []).map(x => String(x).replace(/\.$/, ''));
  out.dns.ns = (nsRes.values || []).map(x => String(x).replace(/\.$/, ''));
  out.dns.txt_count = (txtRes.values || []).length;
  out.ip = out.dns.a[0] || null;
  out.ipv6 = out.dns.aaaa[0] || null;

  if (rdapRes.ok) {
    out.whois = { registrar: rdapRes.registrar || null, created: rdapRes.created || null, expires: rdapRes.expires || null, updated: rdapRes.updated || null };
  }
  if (httpRes.ok) {
    out.http = { status: httpRes.status || null, server: httpRes.server || null, final_url: httpRes.final_url || null, redirects: httpRes.redirects || [], tls_version: httpRes.tls_version || null };
  }

  // بيانات الـIP: من ip-api بحد ٤٥ طلب/دقيقة (نفس الحد اللي الخطة المجانية بتسمح بيه)
  if (out.ip) {
    const minute = new Date().toISOString().slice(0, 16);
    const q = await hotBump(env, 'q:ipapi:' + minute, IPAPI_PER_MINUTE, 300, st);
    out.quota.ip_api_used = (q && q.count) || null;
    if (!q || q.ok !== false) {
      const ipRes = await timed('ip-api.com', () => ipApiLookup(out.ip));
      if (ipRes.ok && ipRes.raw) {
        const j = ipRes.raw;
        out.org = j.org || null;
        out.isp = j.isp || null;
        out.asn = j.as || null;
        out.country = j.country || null;
        out.country_code = j.countryCode || null;
        out.city = j.city || null;
        out.hosting = hostingLabel({ org: j.org, isp: j.isp, asname: j.asname, country: j.country });
      }
    } else {
      out.sources.push({ name: 'ip-api.com', ok: false, ms: 0, note: 'وصلنا حد ٤٥ طلب في الدقيقة — جرّب بعد شوية' });
    }
  }

  if (out.whois && out.whois.created) {
    out.age.domain_days = daysBetween(out.whois.created);
    out.age.domain_text = ageText(out.age.domain_days);
  }

  // عمر الاستضافة (RDAP للـIP) والشهادة بالتوازي: الاتنين خارجيين وبطيئين
  const [ipRdap, certRes] = await Promise.all([
    out.ip ? timed('rdap.org-ip', () => rdapIpLookup(out.ip)) : Promise.resolve({ ok: false }),
    timed('certspotter/crt.sh', () => certLookup(domain))
  ]);
  if (ipRdap && ipRdap.ok && ipRdap.created) {
    out.age.hosting_days = daysBetween(ipRdap.created);
    out.age.hosting_text = ageText(out.age.hosting_days) || null;
    out.age.hosting_since = ipRdap.created;
  }
  if (out.age.hosting_days === null) out.age.hosting_text = 'مش متاح';
  if (certRes.ok) {
    out.cert = { issuer: certRes.issuer || null, subject: certRes.subject || null, valid_from: certRes.valid_from || null, valid_to: certRes.valid_to || null };
    const endMs = Date.parse(String(certRes.valid_to || ''));
    if (Number.isFinite(endMs)) {
      out.age.cert_days_left = Math.max(0, Math.floor((endMs - Date.now()) / 86400000));
      out.age.cert_text = 'فاضل ' + ageText(out.age.cert_days_left);
      if (out.age.cert_days_left === 0) out.age.cert_text = 'خلصان أو بيخلص النهاردة';
    }
  }
  if (!out.hosting) out.hosting = hostingLabel({ org: out.org, isp: out.isp, country: out.country });

  out.quota.ms = Date.now() - t0;
  try { await kvPut(env, cacheKey, JSON.stringify(out), { expirationTtl: LOOKUP_CACHE_HOURS * 3600 }, st); } catch (e) {}
  return out;
}

// بحث urlscan.io العام: بيرجع سكانات موجودة عن الدومين من غير أي مفتاح
async function urlscanLookup(domain, apiKey) {
  const r = await fetchText('https://urlscan.io/api/v1/search/?q=' + encodeURIComponent('domain:' + domain) + '&size=100', 8000, apiKey ? { 'api-key': apiKey } : null);
  if (!r.ok) return { ok: false, error: r.error || ('http ' + r.status) };
  let j;
  try { j = JSON.parse(r.text); } catch (e) { return { ok: false, error: 'bad json' }; }
  const results = Array.isArray(j.results) ? j.results : [];
  const malicious = results.filter(x => x && x.verdicts && (x.verdicts.overall && x.verdicts.overall.malicious || x.verdicts.urlscan && x.verdicts.urlscan.malicious));
  const last = results.map(x => x.task && x.task.time).filter(Boolean).sort().pop() || null;
  return { ok: true, total: j.total || results.length, scanned: results.length, malicious: malicious.length, lastScan: last };
}


// الدومينات الرسمية لكل براند: لو المضيف هو الدومين الرسمي أو subdomain منه،
// ممنوع تتهمه بالتقليد. القاعدة بتشتغل بس على اللي شبهه ومش هو.
const BRAND_DOMAINS = {
  google: ['google.com', 'google.co.uk', 'google.de', 'google.fr', 'google.eg', 'google.es', 'google.it', 'google.ca', 'google.com.au', 'googleapis.com', 'googleusercontent.com', 'gstatic.com', 'youtube.com', 'youtu.be', 'goo.gl', 'withgoogle.com', 'android.com'],
  paypal: ['paypal.com', 'paypal.me', 'paypalobjects.com', 'paypal.co.uk', 'paypal.de'],
  microsoft: ['microsoft.com', 'live.com', 'office.com', 'office365.com', 'outlook.com', 'hotmail.com', 'msn.com', 'bing.com', 'windows.com', 'azure.com', 'sharepoint.com', 'microsoftonline.com', 'microsoftstore.com', 'skype.com', 'xbox.com'],
  apple: ['apple.com', 'icloud.com', 'apple.co', 'me.com', 'appstore.com'],
  facebook: ['facebook.com', 'fb.com', 'fbcdn.net', 'messenger.com', 'facebook.net'],
  whatsapp: ['whatsapp.com', 'whatsapp.net'],
  instagram: ['instagram.com', 'cdninstagram.com'],
  amazon: ['amazon.com', 'amazon.co.uk', 'amazon.de', 'amazon.eg', 'amazon.ae', 'amazon.sa', 'amazonaws.com', 'media-amazon.com', 'amzn.to', 'audible.com'],
  netflix: ['netflix.com', 'nflxvideo.net', 'nflximg.net'],
  linkedin: ['linkedin.com', 'licdn.com'],
  twitter: ['twitter.com', 'x.com', 't.co', 'twimg.com'],
  youtube: ['youtube.com', 'youtu.be', 'ytimg.com'],
  telegram: ['telegram.org', 't.me', 'telegram.me', 'telesco.pe'],
  tiktok: ['tiktok.com', 'tiktokcdn.com', 'musical.ly'],
  binance: ['binance.com', 'binance.us', 'bnbstatic.com'],
  coinbase: ['coinbase.com', 'coinbase.co.uk'],
  stripe: ['stripe.com', 'stripe.network'],
  dropbox: ['dropbox.com', 'dropboxstatic.com', 'dropboxusercontent.com'],
  vodafone: ['vodafone.com', 'vodafone.com.eg', 'vodafone.co.uk'],
  etisalat: ['etisalat.ae', 'etisalat.eg'],
  instapay: ['instapay.today', 'instapay.com.eg'],
  fawry: ['fawry.com'],
  nbe: ['nbe.com.eg'],
  banquemisr: ['banquemisr.com'],
  dhl: ['dhl.com', 'dhl.de', 'dhlparcel.com'],
  aramex: ['aramex.com'],
  steam: ['steampowered.com', 'steamcommunity.com', 'valvesoftware.com']
};

function isOfficialHost(host) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '');
  for (const list of Object.values(BRAND_DOMAINS)) {
    for (const d of list) {
      if (h === d || h.endsWith('.' + d)) return true;
    }
  }
  return false;
}

export async function scanUrl(rawUrl, env = null) {
  const out = { url: rawUrl, verdict: 'unknown', score: 0, reasons: [], sources: {} };
  let u;
  try { u = new URL(rawUrl); } catch (e) {
    out.reasons.push({ id: 'invalid_url', weight: 0, detail: 'الرابط مش صالح' });
    out.verdict = 'invalid';
    return out;
  }
  if (!/^https?:$/.test(u.protocol)) {
    out.reasons.push({ id: 'bad_scheme', weight: 30, detail: 'المخطط مش http/https: ' + u.protocol });
  }
  const host = u.hostname.toLowerCase();
  const labels = host.split('.');
  const domain = labels.slice(-2).join('.');
  const add = (id, weight, detail) => { out.reasons.push({ id, weight, detail }); out.score += weight; };

  // 1) IP حرفي
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[')) {
    add('ip_literal_host', 30, 'المضيف عنوان IP مش اسم دومين');
  }
  // 2) punycode / حروف مختلطة
  if (host.includes('xn--')) add('punycode_host', 35, 'الدومين مكتوب بترميز punycode (حروف مش لاتينية متخفية)');
  // 3) علامات @ أو بورت غريب
  if (u.username || u.password) add('credentials_in_url', 40, 'الرابط فيه اسم مستخدم/باسورد جواه');
  if (u.port && !['', '80', '443'].includes(u.port)) add('odd_port', 20, 'بورت غير معتاد: ' + u.port);
  // 4) دومين فرعي كتير
  if (labels.length >= 5) add('many_subdomains', 15, 'عدد أجزاء المضيف ' + labels.length);
  // 5) TLD مشبوه
  const tld = '.' + labels[labels.length - 1];
  if (SUSPICIOUS_TLDS.includes(tld)) add('suspicious_tld', 25, 'امتداد مشبوه: ' + tld);
  // 6) اختصار روابط
  if (SHORTENERS.includes(domain)) add('url_shortener', 10, 'خدمة اختصار روابط تخفي الوجهة: ' + domain);
  // 7) تشابه مع براندات (typosquat)
  const official = isOfficialHost(host);
  if (official) {
    out.reasons.push({ id: 'official_brand_domain', weight: 0, detail: 'المضيف دومين رسمي لبراند معروف: ' + host });
  }
  const nameOnly = labels[labels.length - 2] || '';
  // الحروف اللي بتتشاف كأرقام: paypa1 -> paypal
  const deleet = (x) => x.replace(/1/g, 'l').replace(/0/g, 'o').replace(/3/g, 'e').replace(/5/g, 's').replace(/\$/g, 's').replace(/@/g, 'a');
  const tokens = nameOnly.split(/[-_.]+/).filter(Boolean);
  let brandHit = '';
  for (const b of (official ? [] : BRANDS)) {
    if (nameOnly === b) { brandHit = ''; break; }
    for (const tok of tokens) {
      const norm = deleet(tok);
      if (norm === b) { brandHit = b + '|exact_token'; break; }
      if (norm.length >= 4) {
        const d = levenshtein(norm, b);
        if (d > 0 && d <= 2 && Math.abs(norm.length - b.length) <= 2) { brandHit = b + '|typo'; break; }
      }
      if (norm.length > b.length + 1 && norm.includes(b)) { brandHit = b + '|contains'; break; }
    }
    if (brandHit) break;
  }
  if (brandHit) {
    const parts = brandHit.split('|');
    add('brand_impersonation', parts[1] === 'exact_token' ? 30 : 35, 'الدومين ' + domain + ' بيستخدم اسم ' + parts[0] + ' (' + parts[1] + ')');
  }
  // 8) مسار طويل عشوائي
  const path = u.pathname + u.search;
  if (path.length > 60 && /[A-Za-z0-9]{20,}/.test(path)) add('long_random_path', 10, 'مسار طويل عشوائي (' + path.length + ' حرف)');

  // 9) قايمة OpenPhish الحية
  const feed = await feedSet('https://openphish.com/feed.txt', 10 * 60 * 1000);
  if (feed.ok) {
    const normalized = (rawUrl || '').trim();
    const hit = feed.lines.has(normalized) || feed.lines.has(normalized.replace(/\/$/, '')) ||
      [...feed.lines].some(x => x === normalized || x.replace(/\/$/, '') === normalized.replace(/\/$/, ''));
    out.sources.openphish = { ok: true, entries: feed.lines.size, cached: feed.cached, hit };
    if (hit) add('feed_hit_openphish', 60, 'الرابط موجود في قايمة OpenPhish الحية');
  } else {
    out.sources.openphish = { ok: false, error: feed.error || ('http ' + feed.status) };
  }

  // 10) urlscan.io بحث عام (من غير مفتاح)
  if (labels.length >= 2) {
    const us = await urlscanLookup(domain, String((env && env.URLSCAN_API_KEY) || '').trim());
    out.sources.urlscan = us;
    if (us.ok && us.malicious > 0) add('urlscan_malicious', 45, 'urlscan.io عنده ' + us.malicious + ' سكان مصنّف خبيث للدومين ده');
    else if (us.ok && us.scanned === 0) out.reasons.push({ id: 'urlscan_no_scans', weight: 0, detail: 'مفيش سكانات سابقة على urlscan للدومين' });
  }

  // 11) عمر الدومين من RDAP
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && labels.length >= 2) {
    let age = { ok: false, error: 'unavailable' };
    try { age = await rdapAgeDays(domain); } catch (e) { age = { ok: false, error: String((e && e.message) || e).slice(0, 80) }; }
    if (age.ok) {
      out.sources.rdap = { ok: true, domain, ageDays: age.days, registered: age.registered };
      if (age.days <= 30) add('new_domain', 40, 'الدومين متسجل من ' + age.days + ' يوم بس');
      else if (age.days <= 90) add('young_domain', 15, 'الدومين عمره ' + age.days + ' يوم');
    } else {
      out.sources.rdap = { ok: false, domain, error: age.error || 'unavailable' };
    }
  }

  // 12) سمعة الـIP اللي الدومين واقف عليه (AbuseIPDB) — بند إضافي، ومش بيوقف الفحص لو فشل
  if (env && env.ABUSEIPDB_API_KEY && !/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    try {
      const ip = await resolveIpv4(domain);
      if (ip) {
        const rep = await abuseIpdb(env, ip, null);
        if (rep.ok) {
          out.sources.abuseipdb = { ok: true, ip, ...rep.data };
          if (rep.data.score >= 75) add('ip_reputation_bad', 35, 'الـIP بتاع الدومين (' + ip + ') عليه ' + rep.data.reports + ' تقرير إساءة ودرجة ثقة ' + rep.data.score + '٪');
          else if (rep.data.score >= 25) out.reasons.push({ id: 'ip_reputation_mid', weight: 10, detail: 'سمعة الـIP (' + ip + ') متوسطة: درجة ' + rep.data.score + '٪ و' + rep.data.reports + ' تقرير' });
        } else {
          out.sources.abuseipdb = { ok: false, ip, error: rep.reason || 'unavailable' };
        }
      } else {
        out.sources.abuseipdb = { ok: false, error: 'مش لاقي IP للدومين' };
        out.reasons.push({ id: 'no_dns', weight: 5, detail: 'الدومين مش بيردش على استعلام DNS (مفيش عنوان IP)' });
      }
    } catch (e) {
      out.sources.abuseipdb = { ok: false, error: String((e && e.message) || e).slice(0, 80) };
    }
  }

  out.score = Math.min(100, out.score);
  out.verdict = out.score >= 60 ? 'malicious' : out.score >= 25 ? 'suspicious' : 'low_risk';
  out.note = 'النتيجة من قواعد مفتوحة (مصادر مفتوحة وRDAP) مش من محرك تجاري؛ اقرا الأسباب بنفسك.';
  return out;
}

// ---- فحص الروابط بـVirusTotal (API v3) ----
// المفتاح سر على الـWorker: VT_API_KEY. الخطة المجانية: ٤ طلبات/دقيقة و٥٠٠/يوم،
// فبنخزّن نتيجة كل رابط ٦ ساعات وبنحط عدّاد دقيقة وعدّاد يومي قبل أي نداء.
export const VT_API = 'https://www.virustotal.com/api/v3';
export const VT_CACHE_SECONDS = 6 * 60 * 60;

// VirusTotal بيعرّف الرابط بـbase64url من غير padding.
export function vtUrlId(rawUrl) {
  const bytes = new TextEncoder().encode(String(rawUrl || ''));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function verdictFromVtStats(stats) {
  const mal = num(stats && stats.malicious, 0);
  const sus = num(stats && stats.suspicious, 0);
  const clean = num(stats && stats.harmless, 0) + num(stats && stats.undetected, 0);
  if (mal >= 3) return 'خبيث';
  if (mal + sus >= 1) return 'مشبوه';
  if (clean > 0) return 'نظيف';
  return 'مش قادر أحكم';
}

// ملخص التقرير: عدد المحركات اللي قالت خبيث/مشبوه من الإجمالي، وأسماء اللي كشفته.
export function summarizeVtReport(report, rawUrl, id) {
  const attrs = (report && report.data && report.data.attributes) || {};
  const stats = attrs.last_analysis_stats || {};
  const results = attrs.last_analysis_results || {};
  const detections = [];
  for (const engine of Object.keys(results)) {
    const r = results[engine] || {};
    if (r.category === 'malicious' || r.category === 'suspicious') {
      detections.push({ engine, category: r.category, result: r.result || null });
    }
  }
  detections.sort((a, b) => (a.category === b.category ? 0 : a.category === 'malicious' ? -1 : 1));
  const malicious = num(stats.malicious, 0);
  const suspicious = num(stats.suspicious, 0);
  const harmless = num(stats.harmless, 0);
  const undetected = num(stats.undetected, 0);
  const timeout = num(stats.timeout, 0);
  const total = malicious + suspicious + harmless + undetected + timeout;
  return {
    url: String(rawUrl || ''),
    verdict: verdictFromVtStats(stats),
    engines: {
      total,
      malicious,
      suspicious,
      flagged: malicious + suspicious,
      harmless,
      undetected,
      timeout
    },
    detections: detections.slice(0, 25),
    last_analysis_date: attrs.last_analysis_date ? new Date(attrs.last_analysis_date * 1000).toISOString() : null,
    times_submitted: typeof attrs.times_submitted === 'number' ? attrs.times_submitted : null,
    final_url: attrs.last_final_url || null,
    vt_link: 'https://www.virustotal.com/gui/url/' + id,
    note: 'الأرقام دي من VirusTotal نفسه وقت آخر تحليل. عدم كشف المحركات مش ضمان إن الرابط نضيف.'
  };
}

export async function scanVirusTotal(env, rawUrl, st) {
  const checked_at = new Date().toISOString();
  const url = String(rawUrl || '').trim();
  const base = { ok: true, source: 'virustotal', url, checked_at };

  if (!env.VT_API_KEY) {
    return { ...base, ok: false, verdict: 'مش متاح', error: { code: 'not_configured', message: 'مفتاح VirusTotal مش متظبط على البروكسي.' } };
  }
  if (!url || url.length > 2048) {
    return { ...base, ok: false, verdict: 'مش قادر أحكم', error: { code: 'bad_url', message: 'الرابط فاضي أو أطول من ٢٠٤٨ حرف.' } };
  }
  let parsed = null;
  try { parsed = new URL(url); } catch (e) { parsed = null; }
  if (!parsed || !/^https?:$/.test(parsed.protocol)) {
    return { ...base, ok: false, verdict: 'مش قادر أحكم', error: { code: 'bad_url', message: 'لازم رابط http أو https صالح.' } };
  }

  const id = vtUrlId(url);
  const cacheKey = 'vt:url:' + id;
  const cached = await kvGet(env, cacheKey, st);
  if (cached) {
    try {
      const c = JSON.parse(cached);
      if (c && c.ok) return { ...c, cached: true, checked_at };
    } catch (e) { /* كاش بايظ: نكمّل عادي */ }
  }

  const perMinute = num(env.VT_PER_MINUTE, 4);
  const minute = Math.floor(Date.now() / 60000);
  const m = await hotBump(env, `vt:m:${minute}`, perMinute, 180, st);
  if (!m.ok) {
    return { ...base, ok: false, status: 429, verdict: 'مش متاح', error: { code: 'rate_limited', message: `حد VirusTotal المجاني ${perMinute} طلبات في الدقيقة. جرّب بعد دقيقة.` } };
  }
  const dailyLimit = num(env.VT_DAILY, 400);
  const d = await hotBump(env, `vt:d:${dayKey()}`, dailyLimit, 172800, st);
  if (!d.ok) {
    return { ...base, ok: false, status: 429, verdict: 'مش متاح', error: { code: 'quota', message: 'خلص سقف فحص VirusTotal النهاردة على البروكسي. جرّب بكرة.' } };
  }
  const quota = { per_minute: perMinute, daily_limit: dailyLimit, daily_used: d.used };

  const look = await withTimeout(15000, async (signal) => {
    const r = await fetch(`${VT_API}/urls/${id}`, { headers: { 'x-apikey': String(env.VT_API_KEY) }, signal });
    const text = await r.text();
    let j = null;
    try { j = JSON.parse(text); } catch (e) { j = null; }
    return { status: r.status, ok: r.ok, j };
  }).catch(e => ({ status: 0, ok: false, j: null, netError: String((e && e.name) || e) }));

  if (look.status === 404) {
    const sub = await withTimeout(15000, async (signal) => {
      const fd = new FormData();
      fd.append('url', url);
      const r = await fetch(`${VT_API}/urls`, { method: 'POST', headers: { 'x-apikey': String(env.VT_API_KEY) }, body: fd, signal });
      const text = await r.text();
      let j = null;
      try { j = JSON.parse(text); } catch (e) { j = null; }
      return { status: r.status, ok: r.ok, j };
    }).catch(e => ({ status: 0, ok: false, j: null }));
    if (!sub.ok) {
      return { ...base, ok: false, status: 502, verdict: 'مش متاح', quota, error: { code: 'submit_failed', message: 'VirusTotal رفض طلب التحليل (http ' + sub.status + ').' } };
    }
    const analysisId = sub.j && sub.j.data && sub.j.data.id ? sub.j.data.id : null;
    return {
      ...base,
      ok: true,
      verdict: 'قيد التحليل',
      analysis_id: analysisId,
      vt_link: 'https://www.virustotal.com/gui/url/' + id,
      quota,
      note: 'الرابط ده مكنش متفحص قبل كده، فاتبعت لتحليل VirusTotal. النتيجة بتظهر بعد دقيقة تقريبًا، جرّب تاني.'
    };
  }
  if (!look.ok) {
    const upstream = look.j && look.j.error && look.j.error.message ? String(look.j.error.message).slice(0, 160) : (look.netError || ('http ' + look.status));
    const auth = look.status === 401 || look.status === 403;
    return {
      ...base,
      ok: false,
      status: auth ? 502 : (look.status === 429 ? 429 : 502),
      verdict: 'مش متاح',
      quota,
      error: { code: auth ? 'auth' : 'upstream', message: auth ? 'VirusTotal رفض المفتاح (401/403).' : upstream }
    };
  }

  const out = { ...base, ...summarizeVtReport(look.j, url, id), cached: false, quota };
  try { await kvPut(env, cacheKey, JSON.stringify(out), { expirationTtl: num(env.VT_CACHE_TTL, VT_CACHE_SECONDS) }, st); } catch (e) { /* الكاش مش حرج */ }
  return out;
}

// ---- فحص ملف ببصمته (SHA-256/MD5/SHA1) على VirusTotal من غير رفع الملف ----
// GET /files/{hash}. نفس الكاش والحدود بتاعة فحص الروابط (٤/دقيقة وVT_DAILY/يوم).
export function verdictFromVtFileStats(stats) {
  const mal = num(stats && stats.malicious, 0);
  const sus = num(stats && stats.suspicious, 0);
  const clean = num(stats && stats.harmless, 0) + num(stats && stats.undetected, 0);
  if (mal >= 3) return 'خبيث';
  if (mal + sus >= 1) return 'مشبوه';
  if (clean > 0) return 'نظيف';
  return 'مش معروف';
}

// نفس شكل رد فحص الروابط بالظبط (المفاتيح اللي الموقع بيقراها).
export function summarizeVtFile(report, hash) {
  const attrs = (report && report.data && report.data.attributes) || {};
  const stats = attrs.last_analysis_stats || {};
  const results = attrs.last_analysis_results || {};
  const detections = [];
  for (const engine of Object.keys(results)) {
    const r = results[engine] || {};
    if (r.category === 'malicious' || r.category === 'suspicious') {
      detections.push({ engine, category: r.category, result: r.result || null });
    }
  }
  detections.sort((a, b) => (a.category === b.category ? 0 : a.category === 'malicious' ? -1 : 1));
  const malicious = num(stats.malicious, 0);
  const suspicious = num(stats.suspicious, 0);
  const harmless = num(stats.harmless, 0);
  const undetected = num(stats.undetected, 0);
  const timeout = num(stats.timeout, 0);
  return {
    ok: true,
    source: 'virustotal',
    hash,
    verdict: verdictFromVtFileStats(stats),
    engines: {
      total: malicious + suspicious + harmless + undetected + timeout,
      malicious,
      suspicious,
      flagged: malicious + suspicious,
      harmless,
      undetected
    },
    detections: detections.slice(0, 25),
    last_analysis_date: attrs.last_analysis_date ? new Date(attrs.last_analysis_date * 1000).toISOString() : null,
    names: Array.isArray(attrs.names) ? attrs.names.slice(0, 5) : [],
    vt_link: 'https://www.virustotal.com/gui/file/' + hash,
    note: 'الأرقام دي من VirusTotal نفسه لآخر تحليل للبصمة. عدم كشف المحركات مش ضمان إن الملف نضيف.'
  };
}

export async function scanVirusTotalHash(env, rawHash, st) {
  const checked_at = new Date().toISOString();
  const hash = String(rawHash || '').trim().toLowerCase();
  const base = { ok: true, source: 'virustotal', hash };

  if (!env.VT_API_KEY) {
    return { ...base, ok: false, verdict: 'مش متاح', error: { code: 'not_configured', message: 'مفتاح VirusTotal مش متظبط على البروكسي.' } };
  }
  if (!/^[a-f0-9]{32}$|^[a-f0-9]{40}$|^[a-f0-9]{64}$/.test(hash)) {
    return { ...base, ok: false, verdict: 'مش قادر أحكم', error: { code: 'bad_hash', message: 'لازم بصمة MD5 (32) أو SHA-1 (40) أو SHA-256 (64) بالهيكس.' } };
  }

  const cacheKey = 'vt:file:v2:' + hash;
  const cached = await kvGet(env, cacheKey, st);
  if (cached) {
    try {
      const c = JSON.parse(cached);
      if (c && c.ok) return { ...c, cached: true, checked_at };
    } catch (e) { /* كاش بايظ */ }
  }

  const perMinute = num(env.VT_PER_MINUTE, 4);
  const minute = Math.floor(Date.now() / 60000);
  const m = await hotBump(env, `vt:m:${minute}`, perMinute, 180, st);
  if (!m.ok) {
    return { ...base, ok: false, status: 429, verdict: 'مش متاح', error: { code: 'rate_limited', message: `حد VirusTotal المجاني ${perMinute} طلبات في الدقيقة. جرّب بعد دقيقة.` } };
  }
  const dailyLimit = num(env.VT_DAILY, 400);
  const d = await hotBump(env, `vt:d:${dayKey()}`, dailyLimit, 172800, st);
  if (!d.ok) {
    return { ...base, ok: false, status: 429, verdict: 'مش متاح', error: { code: 'quota', message: 'خلص سقف فحص VirusTotal النهاردة على البروكسي. جرّب بكرة.' } };
  }
  const quota = { per_minute: perMinute, daily_limit: dailyLimit, daily_used: d.used };

  const look = await withTimeout(15000, async (signal) => {
    const r = await fetch(`${VT_API}/files/${hash}`, { headers: { 'x-apikey': String(env.VT_API_KEY) }, signal });
    const text = await r.text();
    let j = null;
    try { j = JSON.parse(text); } catch (e) { j = null; }
    return { status: r.status, ok: r.ok, j };
  }).catch(e => ({ status: 0, ok: false, j: null, netError: String((e && e.name) || e) }));

  if (look.status === 404) {
    return {
      ...base,
      verdict: 'مش معروف',
      engines: { total: 0, malicious: 0, suspicious: 0, flagged: 0, harmless: 0, undetected: 0 },
      detections: [],
      last_analysis_date: null,
      names: [],
      vt_link: 'https://www.virustotal.com/gui/file/' + hash,
      quota,
      note: 'البصمة دي مش موجودة في VirusTotal، يعني محدش رفع الملف قبل كده. ده مش دليل إنه نضيف ولا خبيث — البروكسي مش بيرفع الملفات.'
    };
  }
  if (!look.ok) {
    const upstream = look.j && look.j.error && look.j.error.message ? String(look.j.error.message).slice(0, 160) : (look.netError || ('http ' + look.status));
    const auth = look.status === 401 || look.status === 403;
    return {
      ...base,
      ok: false,
      status: auth ? 502 : (look.status === 429 ? 429 : 502),
      verdict: 'مش متاح',
      quota,
      error: { code: auth ? 'auth' : 'upstream', message: auth ? 'VirusTotal رفض المفتاح (401/403).' : upstream }
    };
  }

  const out = { ...base, ...summarizeVtFile(look.j, hash), quota };
  try { await kvPut(env, cacheKey, JSON.stringify(out), { expirationTtl: num(env.VT_CACHE_TTL, VT_CACHE_SECONDS) }, st); } catch (e) { /* الكاش مش حرج */ }
  return out;
}

export async function scanHash(rawHash) {
  const hash = String(rawHash || '').trim().toLowerCase();
  const out = { hash, verdict: 'unknown', score: 0, reasons: [], sources: {} };
  if (!/^[a-f0-9]{32}$|^[a-f0-9]{40}$|^[a-f0-9]{64}$/.test(hash)) {
    out.verdict = 'invalid';
    out.reasons.push({ id: 'bad_hash', weight: 0, detail: 'مش MD5/SHA1/SHA256 صالح' });
    return out;
  }
  const feed = await feedSet('https://bazaar.abuse.ch/export/txt/sha256/recent/', 30 * 60 * 1000);
  if (feed.ok) {
    const hit = feed.lines.has(hash);
    out.sources.malwarebazaar_recent = { ok: true, entries: feed.lines.size, cached: feed.cached, hit };
    if (hit) { out.reasons.push({ id: 'hash_feed_hit', weight: 80, detail: 'الهاش موجود في قايمة MalwareBazaar الحديثة' }); out.score = 80; }
  } else {
    out.sources.malwarebazaar_recent = { ok: false, error: feed.error || ('http ' + feed.status) };
  }
  if (out.score === 0) out.reasons.push({ id: 'no_feed_hit', weight: 0, detail: 'مش موجود في القايمة الحديثة (ده مش دليل إنه نضيف)' });
  out.verdict = out.score >= 60 ? 'malicious' : 'unknown';
  out.note = 'غياب الهاش من القايمة الحديثة مش معناه إنه نضيف؛ القايمة بتغطي آخر فترة بس.';
  return out;
}


// ---- فحص الصور المولّدة بالـAI: أكتر من محرك، والحكم مجمّع ----
// المحركين مجانيين ومن غير أي اشتراك مدفوع:
//   ١) Sightengine — موديل genai. المفاتيح أسرار على الـWorker (SIGHTENGINE_USER / SIGHTENGINE_SECRET)
//      ومش بتوصل للصفحة ولا للريبو.
//   ٢) موديل مفتوح على Hugging Face شغّال على Space عام (wiltodelta/AI-image-detector) — من غير توكن
//      ومن غير فلوس. (Inference Providers المدفوع مش مستخدم خالص.)
// كل نتيجة لازم تكون من ردّ حقيقي؛ أي محرك فشل أو مش متظبط بيظهر «مش متاح» مش صفر.
const SIGHTENGINE_CHECK_URL = 'https://api.sightengine.com/1.0/check.json';
export const HF_SPACE = 'https://wiltodelta-ai-image-detector.hf.space';
export const HF_SPACE_MODEL = 'wiltodelta/AI-image-detector';
export const HF_SPACE_ENDPOINT = '/gradio_api/call/classify_image';
export const IMAGE_SCAN_MAX_BYTES = 5 * 1024 * 1024;
export const VERDICT_AI = 'مولّدة بالذكاء الاصطناعي';
export const VERDICT_REAL = 'حقيقية';
export const VERDICT_UNKNOWN = 'مش قادر أحكم';
export const VERDICT_UNAVAILABLE = 'مش متاح';
// فوق 65%: مولّدة · تحت 35%: حقيقية · بينهم: مش قادر أحكم
export const AI_HI = 0.65;
export const AI_LO = 0.35;

export function verdictFor(score) {
  if (!Number.isFinite(score)) return VERDICT_UNKNOWN;
  if (score >= AI_HI) return VERDICT_AI;
  if (score <= AI_LO) return VERDICT_REAL;
  return VERDICT_UNKNOWN;
}

function base64ToBytes(b64) {
  const clean = String(b64 || '').replace(/^data:[^,]*,/, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function imageInputFromBody(body) {
  if (!body || typeof body !== 'object') return { error: 'no_input' };
  if (typeof body.image_b64 === 'string' && body.image_b64) {
    try {
      const bytes = base64ToBytes(body.image_b64);
      if (!bytes.length) return { error: 'no_input' };
      return { bytes, contentType: String(body.content_type || body.contentType || 'application/octet-stream') };
    } catch (e) {
      return { error: 'bad_base64' };
    }
  }
  return { error: 'no_input' };
}

async function withTimeout(ms, fn) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try { return await fn(ctl.signal); } finally { clearTimeout(timer); }
}

// المحرك ١: Sightengine — models=genai بيرجّع type.ai_generated (٠..١)
async function sightengineEngine(env, input) {
  const user = String(env.SIGHTENGINE_USER || '');
  const secret = String(env.SIGHTENGINE_SECRET || '');
  const name = 'sightengine';
  if (!user || !secret) {
    return { name, verdict: VERDICT_UNAVAILABLE, score_pct: null, error: { code: 'not_configured', message: 'مفاتيح Sightengine مش متظبطة' } };
  }
  const fd = new FormData();
  fd.append('models', 'genai');
  fd.append('api_user', user);
  fd.append('api_secret', secret);
  fd.append('media', new Blob([input.bytes], { type: input.contentType || 'application/octet-stream' }), input.filename || 'image');
  const t0 = Date.now();
  try {
    return await withTimeout(20000, async (signal) => {
      const res = await fetch(SIGHTENGINE_CHECK_URL, { method: 'POST', body: fd, signal });
      const text = await res.text();
      let j = null;
      try { j = JSON.parse(text); } catch (e) { j = null; }
      const st = j ? (typeof j.status === 'string' ? j.status : (j.status && j.status.status)) : null;
      if (!res.ok || !j || st === 'failure' || j.error) {
        const why = (j && ((j.error && j.error.message) || (j.status && j.status.error && j.status.error.message))) || ('http ' + res.status);
        return { name, verdict: VERDICT_UNAVAILABLE, score_pct: null, error: { code: 'upstream', message: String(why).slice(0, 140) } };
      }
      const raw = j && j.type ? Number(j.type.ai_generated) : NaN;
      const score = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : null;
      return { name, verdict: verdictFor(score), score_pct: score === null ? null : Math.round(score * 100), ms: Date.now() - t0, model: 'genai' };
    });
  } catch (e) {
    return { name, verdict: VERDICT_UNAVAILABLE, score_pct: null, error: { code: 'network', message: String((e && e.name) || e) } };
  }
}

// المحرك ٢: Hugging Face Inference API — موديل تصنيف بيرجّع [{label, score}]
function aiScoreFromLabels(labels) {
  const arr = (Array.isArray(labels) ? labels : []).filter(x => x && Number.isFinite(Number(x.score)));
  if (!arr.length) return null;
  const norm = arr.map(x => ({ label: String(x.label || '').toLowerCase(), score: Number(x.score) }));
  const ai = norm.find(x => /artificial|fake|ai|generated|sdxl|diffusion|machine/.test(x.label));
  const real = norm.find(x => /human|real|photo|authentic|natural/.test(x.label));
  if (ai && real) return ai.score >= real.score ? ai.score : 1 - real.score;
  if (ai) return ai.score;
  if (real) return 1 - real.score;
  return null;
}

// نسبة الاحتمال من رد الـSpace (SSE بتاع Gradio): «Likely AI-generated (98.2%)»
// أو «Likely real / non-AI (1.0% synthetic probability)» — الاتنين الرقم فيه نسبة التوليد.
export function scoreFromGradioSse(sse) {
  const lines = String(sse || '').split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === 'null') continue;
    let arr = null;
    try { arr = JSON.parse(payload); } catch (e) { continue; }
    if (!Array.isArray(arr) || !arr.length) continue;
    const first = arr[0];
    const text = typeof first === 'string' ? first : (first && typeof first === 'object' ? JSON.stringify(first) : '');
    const m = text.match(/(\d+(?:\.\d+)?)\s*%/);
    if (!m) continue;
    const pct = Number(m[1]);
    if (!Number.isFinite(pct)) continue;
    return Math.min(1, Math.max(0, pct / 100));
  }
  return null;
}

// رد الـSpace الجديد: [نص تفسيري, {synthetic_probability, label, reason}].
// الصيغة القديمة كانت نص فيه نسبة مكتوبة، فبنقبل الاتنين.
export function parseGradioReply(sse) {
  const lines = String(sse || '').split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === 'null') continue;
    let arr = null;
    try { arr = JSON.parse(payload); } catch (e) { continue; }
    if (!Array.isArray(arr) || !arr.length) continue;
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const p = Number(item.synthetic_probability);
      if (!Number.isFinite(p)) continue;
      if (item.reason === 'feature_unavailable') {
        return { error: 'المحرك مش قادر يقيس الصورة دي (أقل من ٢٥٦×٢٥٦ أو مش واضحة)' };
      }
      return { score: Math.min(1, Math.max(0, p)) };
    }
    const old = scoreFromGradioSse(sse);
    if (old !== null) return { score: old };
    return { error: 'الرد مفيهوش نسبة مفهومة' };
  }
  return { error: 'الرد فاضي من الـSpace' };
}

// المحرك ٢: موديل مفتوح على Hugging Face Space (Gradio API) — من غير توكن ولا فلوس.
// المسار: رفع الصورة → تشغيل classify_image → قراءة نسبة التوليد من الرد.
async function huggingfaceEngine(env, input) {
  const name = 'huggingface';
  const t0 = Date.now();
  const ct = input.contentType && /^image\//i.test(input.contentType) ? input.contentType : 'image/jpeg';
  let lastErr = null;
  try {
    const score = await withTimeout(45000, async (signal) => {
      const fd = new FormData();
      fd.append('files', new File([input.bytes], 'image', { type: ct }));
      const up = await fetch(HF_SPACE + '/gradio_api/upload', { method: 'POST', body: fd, signal });
      const upText = await up.text();
      if (!up.ok) throw new Error('upload http ' + up.status);
      let paths = null;
      try { paths = JSON.parse(upText); } catch (e) { paths = null; }
      const path = Array.isArray(paths) ? paths[0] : null;
      if (!path) throw new Error('الرفع مرجّعش مسار');
      const call = await fetch(HF_SPACE + HF_SPACE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: [{ path, meta: { _type: 'gradio.FileData' } }] }),
        signal
      });
      const callText = await call.text();
      if (!call.ok) throw new Error('call http ' + call.status);
      let eventId = null;
      try { eventId = (JSON.parse(callText) || {}).event_id || null; } catch (e) { eventId = null; }
      if (!eventId) throw new Error('مفيش event_id من الـSpace');
      const out = await fetch(HF_SPACE + HF_SPACE_ENDPOINT + '/' + encodeURIComponent(eventId), { signal });
      if (!out.ok) throw new Error('stream http ' + out.status);
      const sse = await out.text();
      const parsed = parseGradioReply(sse);
      if (parsed.error) throw new Error(parsed.error);
      return parsed.score;
    });
    return { name, verdict: verdictFor(score), score_pct: Math.round(score * 100), ms: Date.now() - t0, model: HF_SPACE_MODEL };
  } catch (e) {
    lastErr = { code: 'upstream', message: String((e && e.message) || e).slice(0, 140) };
  }
  return { name, verdict: VERDICT_UNAVAILABLE, score_pct: null, error: lastErr || { code: 'unknown', message: 'مفيش رد' } };
}

export function consensusOf(results) {
  const ok = results.filter(r => Number.isFinite(r.score_pct));
  if (!ok.length) {
    return { verdict: VERDICT_UNKNOWN, score_pct: null, ai_generated: null, engines_responded: 0, reason: 'مفيش محرك رد بنتيجة' };
  }
  const scores = ok.map(r => r.score_pct / 100);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const spread = Math.max(...scores) - Math.min(...scores);
  const verdict = spread > 0.5 ? VERDICT_UNKNOWN : verdictFor(mean);
  return {
    verdict,
    score_pct: Math.round(mean * 100),
    ai_generated: Math.round(mean * 1000) / 1000,
    engines_responded: ok.length,
    reason: spread > 0.5 ? 'المحركات متضاربة (فرق أكبر من ٥٠ نقطة)' : null
  };
}

export async function scanImage(env, input) {
  const checked_at = new Date().toISOString();
  const empty = {
    ok: false, verdict: VERDICT_UNKNOWN, ai_generated: null, score_pct: null,
    models_used: [], engines: [], engines_responded: 0, checked_at
  };
  if (!input || !input.bytes || !input.bytes.length) {
    return { ...empty, error: { code: 'no_input', message: 'ابعت صورة (multipart أو image_b64).' } };
  }
  if (input.bytes.length > IMAGE_SCAN_MAX_BYTES) {
    return { ...empty, error: { code: 'too_large', message: 'الصورة أكبر من ٥ ميجا.' } };
  }
  const results = await Promise.all([
    sightengineEngine(env, input),
    huggingfaceEngine(env, input)
  ]);
  const con = consensusOf(results);
  const models_used = results.filter(r => Number.isFinite(r.score_pct)).map(r => r.name + ':' + (r.model || ''));
  return {
    ok: con.engines_responded > 0,
    verdict: con.verdict,
    ai_generated: con.ai_generated,
    score_pct: con.score_pct,
    consensus: con,
    engines: results,
    engines_responded: con.engines_responded,
    engines_total: results.length,
    models_used,
    bytes: input.bytes.length,
    checked_at,
    note: 'الحكم مجمّع من المحركات اللي ردّت بس. المحركات اللي فشلت أو مش متظبطة بتظهر «مش متاح». الصور المعدّلة أو المضغوطة ممكن تقل ثقة الموديلات.'
  };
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

// ---- Workers AI: نفس صيغة OpenAI من بره، بس بينا وبين Cloudflare binding ----
function dataUrlBytes(u) {
  const s = String(u || '');
  const i = s.indexOf(',');
  if (!s.startsWith('data:') || i === -1) return null;
  try {
    const bin = atob(s.slice(i + 1));
    const out = new Array(bin.length);
    for (let j = 0; j < bin.length; j++) out[j] = bin.charCodeAt(j);
    return out;
  } catch (e) {
    return null;
  }
}

// الطلب اللي بيتبعت لـWorkers AI: رسايل، وصورة كـبايتس لو موجودة
function cfParams(payload) {
  const msgs = (Array.isArray(payload.messages) ? payload.messages : []).map(m => {
    if (typeof m.content === 'string') return { role: m.role, content: m.content };
    const parts = [];
    for (const p of (Array.isArray(m.content) ? m.content : [])) {
      if (!p || typeof p !== 'object') continue;
      if (p.type === 'text') parts.push({ type: 'text', text: String(p.text || '') });
      else if (p.type === 'image_url' && p.image_url && p.image_url.url) {
        // موديلات Workers AI الجديدة بتاخد image_url زي OpenAI بالظبط (data URL شغال)،
        // مش صيغة {type:'image', image:[bytes]} القديمة — جربناها وردّت 5006.
        const part = { type: 'image_url', image_url: { url: String(p.image_url.url) } };
        if (p.image_url.detail) part.image_url.detail = p.image_url.detail;
        parts.push(part);
      } else if (p.type === 'image' && p.image) parts.push(p);
    }
    return { role: m.role, content: parts.length ? parts : String(m.content || '') };
  });
  const out = { messages: msgs };
  for (const k of ['max_tokens', 'temperature', 'top_p', 'top_k', 'seed', 'response_format']) {
    if (payload[k] != null) out[k] = payload[k];
  }
  // لو الطالب مبعتش max_tokens: موديلات التفكير بتصرف التوكنز في reasoning وترجع محتوى فاضي
  // لما السقف يبقى صغير، فبنحط سقف افتراضي معقول.
  if (out.max_tokens == null) out.max_tokens = 1024;
  return out;
}

function cfText(out) {
  if (typeof out === 'string') return out;
  if (!out || typeof out !== 'object') return '';
  // Workers AI بيرجع أشكال مختلفة حسب الموديل: response، result نص، result.response،
  // أو choices بصيغة OpenAI (موديلات التفكير بترجع في choices). الأول اللي فيه نص فعلي بيفوز.
  const r = out.result;
  const cand = [
    out.response,
    typeof r === 'string' ? r : (r && r.response),
    out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content,
    r && r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content,
    out.output_text
  ];
  for (const c of cand) if (typeof c === 'string' && c.trim()) return c;
  return '';
}

// ---- قايمة الموديلات المتحققة: بتتكتب على KV بعد أي رد ناجح أو self-check ----
const VERIFIED_KEY = 'verified:v1';
const VERIFIED_FLUSH_MS = 10 * 60 * 1000;

async function loadVerified(env) {
  const hot = hotState(env);
  if (hot.verified) return hot.verified;
  let m = {};
  try {
    const raw = await env.RATE_KV.get(VERIFIED_KEY);
    m = raw ? (JSON.parse(raw) || {}) : {};
  } catch (e) {
    m = {};
  }
  hot.verified = m;
  hot.verifiedFlush = 0;
  return m;
}

async function saveVerified(env) {
  const hot = hotState(env);
  if (!hot.verified) return;
  try {
    // دمج مع اللي في KV مش استبدال: أكتر من isolate بيكتب، والاستبدال كان بيضيّع سجلات
    let disk = {};
    try { disk = JSON.parse((await env.RATE_KV.get(VERIFIED_KEY)) || '{}') || {}; } catch (e) { disk = {}; }
    for (const [k, v] of Object.entries(hot.verified)) {
      if (!disk[k] || (v.ts || 0) >= (disk[k].ts || 0)) disk[k] = v;
    }
    // نشيل أي موديل اتشال من الكتالوج، عشان القايمة ما تفضلش بتعرض موديل مش موجود
    const live = new Set(allowedModels());
    for (const k of Object.keys(disk)) if (!live.has(k)) delete disk[k];
    hot.verified = disk;
    await env.RATE_KV.put(VERIFIED_KEY, JSON.stringify(disk));
    hot.verifiedFlush = Date.now();
  } catch (e) {}
}

async function markVerified(env, id, ms) {
  const m = await loadVerified(env);
  const prev = m[id];
  const now = Date.now();
  m[id] = { ts: now, ms: Math.round(ms || 0) };
  // بنكتب على KV لو الموديل ده لسه مش متسجل أو سجله قديم:
  // كده القايمة بتفضل حديثة من غير ما نحرق حد الكتابة اليومي (1000 في اليوم)
  const stale = !prev || (now - (prev.ts || 0)) > VERIFIED_FLUSH_MS;
  if (stale) await saveVerified(env);
}

// طلب حقيقي واحد على موديل واحد، للمصادقة على إنه شغال
async function probe(env, id) {
  const { id: pid, def, model } = pickProvider(id);
  if (!pid || !def) return { ok: false, status: 0, err: 'unknown provider' };
  const t0 = Date.now();
  // ٤٠٠ توكن مش ٦٤: موديلات التفكير بترجع محتوى فاضي لو السقف صغير، وكانت بتتحسب «ميتة» غلط
  const tiny = { messages: [{ role: 'user', content: 'Reply with the single word: ok' }], max_tokens: 400 };
  try {
    if (pid === 'cf') {
      if (!env.AI) return { ok: false, status: 0, err: 'no AI binding' };
      const out = await env.AI.run(model, tiny);
      const txt = cfText(out).trim();
      return txt ? { ok: true, ms: Date.now() - t0 } : { ok: false, status: 200, err: 'empty response' };
    }
    const keys = keysFor(env, def);
    if (!keys.length) return { ok: false, status: 0, err: 'no key' };
    const r = await fetch(def.base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + keys[0] },
      body: JSON.stringify({ ...tiny, model, stream: false })
    });
    const t = await r.text();
    if (r.status === 200) return { ok: true, ms: Date.now() - t0 };
    return { ok: false, status: r.status, err: upstreamDetail(t).slice(0, 160) };
  } catch (e) {
    return { ok: false, status: 0, err: String((e && e.message) || e).slice(0, 160) };
  }
}

// self-check: طلب واحد لكل موديل، بتوازي محدود وبسقف وقت
async function verifyAll(env, budgetMs = 45000, conc = 4) {
  const ids = allowedModels();
  const deadline = Date.now() + budgetMs;
  const out = [];
  let i = 0;
  const workers = Array.from({ length: Math.min(conc, ids.length) }, async () => {
    while (i < ids.length) {
      const id = ids[i++];
      if (Date.now() > deadline) { out.push({ id, ok: false, skipped: true }); continue; }
      const r = await probe(env, id);
      if (r.ok) await markVerified(env, id, r.ms);
      out.push({ id, ...r });
    }
  });
  await Promise.all(workers);
  await saveVerified(env);
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export default {
  // self-check يومي: طلب واحد لكل موديل، فالقايمة المتحققة ما تبُقاش قديمة في السكات
  async scheduled(event, env, ctx) {
    ctx.waitUntil(verifyAll(env, 240000, 3));
  },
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
      // قايمة الموديلات اللي ردّت رد حقيقي فعلًا (بعد آخر self-check أو آخر رد ناجح)
      const ver = await loadVerified(env);
      // الموديلات اللي اتشالت من الكاتالوج ما تفضلش ظاهرة كـ«متحقق منها»: القايمة في الصفحة بتتبني من هنا
      const allowedNow = new Set(allowedModels());
      for (const id of Object.keys(ver)) if (!allowedNow.has(id)) delete ver[id];
      const vision = new Set(VISION_MODELS);
      const verified = Object.entries(ver)
        .map(([id, v]) => ({
          id,
          provider: id.slice(0, id.indexOf('/')),
          model: id.slice(id.indexOf('/') + 1),
          vision: vision.has(id),
          lastOkAt: new Date(v.ts).toISOString(),
          ms: v.ms || 0
        }))
        .sort((a, b) => a.id.localeCompare(b.id));
      return json({
        ok: true,
        service: 'aql-proxy',
        difficulty,
        limits: {
          perKeyDaily: num(env.PER_KEY_DAILY, 150),
          globalDaily: num(env.GLOBAL_DAILY, 800),
          perIpMinute: num(env.PER_IP_MINUTE, 20),
          imageDaily: num(env.IMAGE_DAILY, 40),
          ttsDaily: num(env.TTS_DAILY, 60),
          sttDaily: num(env.STT_DAILY, 60),
          embedDaily: num(env.EMBED_DAILY, 200),
          iprepDaily: num(env.IPREP_DAILY, 300)
        },
        tools: {
          search: !!env.TAVILY_API_KEY,
          ocr: !!env.OCR_SPACE_API_KEY,
          ip: !!env.IPINFO_TOKEN,
          tts: { enabled: !!(env.ELEVENLABS_API_KEY || env.DEEPGRAM_API_KEY), engines: [env.ELEVENLABS_API_KEY ? 'elevenlabs' : null, env.DEEPGRAM_API_KEY ? 'deepgram' : null].filter(Boolean), default_voice: TTS_DEFAULT_VOICE, voices: TTS_VOICES, fallback_voice: 'aura-asteria-en' },
          stt: { enabled: !!env.DEEPGRAM_API_KEY, model: 'nova-3' },
          iprep: { enabled: !!env.ABUSEIPDB_API_KEY, engine: 'abuseipdb' },
          embed: { enabled: !!env.AI, model: '@cf/baai/bge-base-en-v1.5' }
        },
        images: { enabled: !!env.AI, models: Object.keys(IMAGE_MODELS), aspects: Object.keys(ASPECTS) },
        scan: {
          image: {
            enabled: true,
            engines: [
              { name: 'sightengine', enabled: !!(env.SIGHTENGINE_USER && env.SIGHTENGINE_SECRET), models: ['genai'] },
              { name: 'huggingface', enabled: true, models: [HF_SPACE_MODEL], via: 'space' }
            ],
            maxBytes: IMAGE_SCAN_MAX_BYTES,
            daily: num(env.SIGHTENGINE_DAILY, 80)
          },
          virustotal: {
            enabled: !!env.VT_API_KEY,
            endpoint: '/v1/scan/virustotal',
            file_endpoint: '/v1/scan/virustotal/file',
            per_minute: num(env.VT_PER_MINUTE, 4),
            daily: num(env.VT_DAILY, 400),
            cache_hours: 6
          }
        },
        pinning: { imageAlwaysPins: true, field: 'pin' },
        providers: Object.keys(PROVIDERS).filter(k => keysFor(env, PROVIDERS[k]).length > 0),
        keyCounts: Object.fromEntries(Object.keys(PROVIDERS).map(k => [k, keysFor(env, PROVIDERS[k]).length])),
        models: allowedModels(),
        vision: VISION_MODELS,
        verified,
        verifiedByProvider: verified.reduce((acc, v) => {
          (acc[v.provider] = acc[v.provider] || []).push(v.model);
          return acc;
        }, {}),
        verifiedAt: verified.length ? verified.map(v => v.lastOkAt).sort().slice(-1)[0] : null
      }, 200, cors);
    }

    // تحدي Proof-of-Work: الصفحة لازم تحله قبل أي طلب
    if (url.pathname === '/challenge' && request.method === 'GET') {
      const challenge = [...crypto.getRandomValues(new Uint8Array(16))]
        .map(b => b.toString(16).padStart(2, '0')).join('');
      await kvPut(env, 'ch:' + challenge, '1', { expirationTtl: CHALLENGE_TTL }, st);
      return json({ challenge, difficulty, expiresIn: CHALLENGE_TTL }, 200, cors);
    }

    // ---- توزيع الحمل: دوران على البدائل + منع تكرار الطلب + طابور قصير بدل الرفض ----
    const rotation = ++CHAT_ROTATION;

    const isChat = url.pathname.endsWith('/chat/completions');
    const isImage = url.pathname === '/v1/images' || url.pathname === '/images';
    // قفل الفريق: من غير تحدي PoW، لكن بحد محاولات قاسي لكل IP
    if (url.pathname === '/v1/team/unlock' && request.method === 'POST') {
      return handleUnlock(request, env, cors);
    }

    const isScan = url.pathname.startsWith('/v1/scan/') || url.pathname.startsWith('/scan/') || url.pathname.startsWith('/v1/lookup/') || url.pathname.startsWith('/lookup/');
    const isTool = url.pathname.startsWith('/v1/tool/') || url.pathname.startsWith('/tool/') || url.pathname === '/v1/audit/site' || url.pathname === '/audit/site';
    const isAdmin = url.pathname === '/v1/admin/verify';
    if (request.method !== 'POST' || (!isChat && !isImage && !isScan && !isTool && !isAdmin)) {
      return json({ error: { message: 'استخدم POST على /v1/chat/completions أو /v1/images أو /v1/tool/tts أو /v1/tool/stt أو /v1/tool/embed أو /v1/scan/url أو /v1/scan/image أو /v1/scan/hash' } }, 404, cors);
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
    // طابور قصير: لو الجهاز وصل حده في الدقيقة، بنستنى شوية ونحاول تاني
    // بدل ما نرمي الطلب على طول. أقصى استنى ~8 ثواني، وبعدها رسالة واضحة.
    let rl = ipMinuteBump(env, ip, num(env.PER_IP_MINUTE, 20));
    if (!rl.ok) {
      for (let i = 0; i < 4 && !rl.ok; i++) {
        await new Promise(res => setTimeout(res, 2000));
        rl = ipMinuteBump(env, ip, num(env.PER_IP_MINUTE, 20));
      }
      if (!rl.ok) {
        return json({ error: { message: 'الطابور مليان دلوقتي — جرّب بعد دقيقة.', queued: true, retry_after: 60 } }, 429, { ...cors, 'Retry-After': '60' });
      }
    }

    if (isAdmin) {
      // self-check على الطلب: كلمة سر الفريق + تحدي PoW، عشان محدش يحرق النيونز
      const expected = String(env.TEAM_PASSWORD_SHA256 || '').trim().toLowerCase();
      if (!expected) return json({ error: { message: 'TEAM_PASSWORD_SHA256 ناقص، التحقق مش متاح.' } }, 503, cors);
      const given = await sha256Hex(String(request.headers.get('X-Aql-Team') || ''));
      if (!timingSafeEqual(given, expected)) return json({ error: { message: 'كلمة سر الفريق غلط.' } }, 403, cors);
      const results = await verifyAll(env, 45000, 4);
      const ok = results.filter(r => r.ok);
      return json({
        ok: true,
        checked: results.length,
        passed: ok.length,
        failed: results.filter(r => !r.ok),
        verified: ok.map(r => ({ id: r.id, ms: r.ms }))
      }, 200, cors);
    }

    // ---- أدوات الشات: بحث ويب (Tavily)، قراءة نص من صورة (OCR.space)، بيانات IP (IPinfo) ----
    const toolPath = url.pathname.replace(/^\/v1/, '');
    if (toolPath === '/tool/search' || toolPath === '/tool/ocr' || toolPath === '/tool/ip' || toolPath === '/tool/tts' || toolPath === '/tool/stt' || toolPath === '/tool/embed' || toolPath === '/tool/iprep' || toolPath === '/tool/probe' || toolPath === '/audit/site') {
      let body = {};
      try { body = await request.json(); } catch (e) { body = {}; }
      if (toolPath === '/tool/search') {
        if (!env.TAVILY_API_KEY) return json({ error: { message: 'أداة البحث مش متاحة (المفتاح مش متظبط).' } }, 503, cors);
        const q = String((body && body.query) || '').trim().slice(0, 400);
        if (!q) return json({ error: { message: 'ابعت query.' } }, 400, cors);
        const r = await fetchJson('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: env.TAVILY_API_KEY, query: q, max_results: Math.min(Number(body.limit) || 5, 8), include_answer: true, search_depth: 'basic' })
        }, 15000);
        if (!r.ok) return json({ error: { message: 'البحث مردّش (' + r.status + ')' } }, 502, cors);
        const j = r.json || {};
        return json({
          ok: true, query: q, answer: j.answer || null,
          results: (j.results || []).map(x => ({ title: x.title || '', url: x.url || '', snippet: String(x.content || '').slice(0, 400) }))
        }, 200, cors);
      }
      if (toolPath === '/tool/ip') {
        if (!env.IPINFO_TOKEN) return json({ error: { message: 'أداة IP مش متاحة (المفتاح مش متظبط).' } }, 503, cors);
        const ip = String((body && body.ip) || '').trim();
        if (!/^[0-9a-fA-F:.]{3,45}$/.test(ip)) return json({ error: { message: 'ابعت ip صالح.' } }, 400, cors);
        const r = await fetchJson('https://ipinfo.io/' + encodeURIComponent(ip) + '/json?token=' + encodeURIComponent(env.IPINFO_TOKEN), { headers: { Accept: 'application/json' } }, 9000);
        if (!r.ok) return json({ error: { message: 'IPinfo مردّش (' + r.status + ')' } }, 502, cors);
        const j = r.json || {};
        const out = { ok: true, ip: j.ip || ip, city: j.city || null, region: j.region || null, country: j.country || null, org: j.org || null, hostname: j.hostname || null, loc: j.loc || null, timezone: j.timezone || null };
        // دمج سمعة AbuseIPDB في نفس الرد لو المفتاح متظبط
        const rep = await abuseIpdb(env, out.ip, st);
        out.reputation = rep.ok ? rep.data : (rep.reason === 'no_key' ? null : { error: 'AbuseIPDB مردّش (' + rep.status + ')' });
        return json(out, 200, cors);
      }
      // /tool/probe — نداء حقيقي واحد على موديل واحد من غير أي بديل: بيقول حالته الحقيقية عند المزود
      if (toolPath === '/tool/probe') {
        const id = String((body && body.model) || '').trim();
        const known = allowedModels();
        if (!known.includes(id)) return json({ error: { message: 'موديل مش في الكاتالوج: ' + id, count: known.length } }, 400, cors);
        const q = await hotBump(env, 'q:probe:' + dayKey(), num(env.PROBE_DAILY, 120), 172800, st);
        if (!q.ok) return json({ error: { message: 'حد الفحص اليومي خلص.' } }, 429, cors);
        const r = await probe(env, id);
        if (r.ok) await markVerified(env, id, r.ms);
        return json({ ok: !!r.ok, model: id, status: r.status || 200, ms: r.ms || null, error: r.err || null }, 200, cors);
      }

      // /tool/iprep — سمعة IP لوحدها على AbuseIPDB
      if (toolPath === '/tool/iprep') {
        if (!env.ABUSEIPDB_API_KEY) return json({ error: { message: 'أداة سمعة الـIP مش متاحة (المفتاح مش متظبط).' } }, 503, cors);
        const ip = String((body && body.ip) || '').trim();
        if (!/^[0-9a-fA-F:.]{3,45}$/.test(ip)) return json({ error: { message: 'ابعت ip صالح.' } }, 400, cors);
        const daily = num(env.IPREP_DAILY, 300);
        const q = await hotBump(env, 'q:iprep:' + dayKey(), daily, 172800, st);
        if (!q.ok) return json({ error: { message: 'حد سمعة الـIP اليومي خلص (' + daily + ' استعلام).', daily } }, 429, cors);
        const rep = await abuseIpdb(env, ip, st);
        if (!rep.ok) return json({ error: { message: 'AbuseIPDB مردّش (' + rep.status + ')' } }, 502, cors);
        return json({ ok: true, ...rep.data, cached: rep.cached }, 200, cors);
      }

      if (toolPath === '/tool/ocr') {
        if (!env.OCR_SPACE_API_KEY) return json({ error: { message: 'أداة OCR مش متاحة (المفتاح مش متظبط).' } }, 503, cors);
        const b64 = String((body && (body.image_b64 || body.image)) || '').replace(/^data:[^,]+,/, '');
        if (!b64 || b64.length < 100) return json({ error: { message: 'ابعت image_b64 (صورة صغيرة، أقل من ١ ميجا).' } }, 400, cors);
        if (b64.length > 1400000) return json({ error: { message: 'الصورة كبيرة — خلّيها أقل من ١ ميجا.' } }, 413, cors);
        const form = new FormData();
        form.append('base64Image', 'data:image/png;base64,' + b64);
        form.append('language', String((body && body.lang) || 'ara'));
        form.append('OCREngine', '2');
        form.append('isOverlayRequired', 'false');
        const r = await fetchJson('https://api.ocr.space/parse/image', {
          method: 'POST', headers: { apikey: env.OCR_SPACE_API_KEY }, body: form
        }, 20000);
        const j = r.json || {};
        const parsed = (j.ParsedResults || [])[0] || {};
        if (j.IsErroredOnProcessing) return json({ error: { message: String((j.ErrorMessage && (Array.isArray(j.ErrorMessage) ? j.ErrorMessage[0] : j.ErrorMessage)) || 'OCR فشل').slice(0, 120) } }, 502, cors);
        return json({ ok: true, text: String(parsed.ParsedText || '').slice(0, 8000), lang: (body && body.lang) || 'ara' }, 200, cors);
      }
      // /tool/tts — نص → صوت. ElevenLabs بالأصوات الـpremade الأول، ولو وقع أو الصوت مدفوع بنجرّب Deepgram aura.
      if (toolPath === '/tool/tts') {
        const text = String((body && body.text) || '').trim().slice(0, 5000);
        if (!text) return json({ error: { message: 'ابعت text (أقصى ٥٠٠٠ حرف).' } }, 400, cors);
        const daily = num(env.TTS_DAILY, 60);
        const q = await hotBump(env, 'q:tts:' + dayKey(), daily, 172800, st);
        if (!q.ok) return json({ error: { message: 'حد الصوت اليومي خلص (' + daily + ' طلب).', daily, retry_after: 3600 } }, 429, cors);
        if (!env.ELEVENLABS_API_KEY && !env.DEEPGRAM_API_KEY) {
          return json({ error: { message: 'أداة الصوت مش متاحة (مفيش مفتاح متظبط).' } }, 503, cors);
        }
        const engine = String((body && body.engine) || 'auto').toLowerCase();
        const tried = [];
        if (engine !== 'deepgram') {
          if (!env.ELEVENLABS_API_KEY) {
            tried.push({ engine: 'elevenlabs', status: 0, error: 'المفتاح مش متظبط' });
          } else {
            const voice = String((body && body.voice_id) || TTS_DEFAULT_VOICE);
            const r = await fetchB64('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(voice) + '?output_format=mp3_44100_128', {
              method: 'POST',
              headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
              body: JSON.stringify({ text, model_id: String((body && body.model_id) || 'eleven_multilingual_v2'), voice_settings: { stability: 0.5, similarity_boost: 0.75 } })
            }, 30000);
            if (r.ok && r.bytes > 1000) {
              return json({ ok: true, engine: 'elevenlabs', voice_id: voice, mime: 'audio/mpeg', bytes: r.bytes, audio_b64: r.b64 }, 200, cors);
            }
            const paid = r.status === 402 || r.status === 403;
            tried.push({ engine: 'elevenlabs', status: r.status, error: paid ? 'الصوت ده مش على الخطة المجانية — استخدم صوت premade.' : ('فشل (' + r.status + ')') });
          }
        }
        if (env.DEEPGRAM_API_KEY && engine !== 'elevenlabs') {
          const dmodel = String((body && body.dg_model) || 'aura-asteria-en');
          const r = await fetchB64('https://api.deepgram.com/v1/speak?model=' + encodeURIComponent(dmodel), {
            method: 'POST',
            headers: { Authorization: 'Token ' + env.DEEPGRAM_API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ text })
          }, 30000);
          if (r.ok && r.bytes > 1000) {
            return json({ ok: true, engine: 'deepgram', voice_id: dmodel, mime: r.contentType || 'audio/mpeg', bytes: r.bytes, audio_b64: r.b64, fallback_from: tried.length ? tried : null }, 200, cors);
          }
          tried.push({ engine: 'deepgram', status: r.status, error: 'فشل (' + r.status + ')' });
        }
        if (!tried.length) return json({ error: { message: 'أداة الصوت مش متاحة (مفيش مفتاح متظبط).' } }, 503, cors);
        return json({ error: { message: 'الصوت مش راضي يتولد دلوقتي — جرّب صوت premade تاني أو بعد شوية.', tried } }, 502, cors);
      }

      // /tool/stt — صوت → نص على Deepgram (nova-3 افتراضيًا)
      if (toolPath === '/tool/stt') {
        if (!env.DEEPGRAM_API_KEY) return json({ error: { message: 'أداة الصوت→نص مش متاحة (المفتاح مش متظبط).' } }, 503, cors);
        const b64 = String((body && (body.audio_b64 || body.audio)) || '').replace(/^data:[^,]+,/, '');
        if (!b64 || b64.length < 100) return json({ error: { message: 'ابعت audio_b64 (صوت صغير، أقل من ٤ ميجا).' } }, 400, cors);
        if (b64.length > 5600000) return json({ error: { message: 'الصوت كبير — خلّيه أقل من ٤ ميجا.' } }, 413, cors);
        const daily = num(env.STT_DAILY, 60);
        const q = await hotBump(env, 'q:stt:' + dayKey(), daily, 172800, st);
        if (!q.ok) return json({ error: { message: 'حد التفريغ الصوتي اليومي خلص (' + daily + ' طلب).', daily, retry_after: 3600 } }, 429, cors);
        let bin;
        try { bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); } catch (e) { return json({ error: { message: 'audio_b64 مش base64 صالح.' } }, 400, cors); }
        const lang = String((body && body.lang) || 'ar');
        const model = String((body && body.model) || 'nova-3');
        const target = 'https://api.deepgram.com/v1/listen?model=' + encodeURIComponent(model) + '&smart_format=true&language=' + encodeURIComponent(lang);
        const r = await fetchJson(target, {
          method: 'POST',
          headers: { Authorization: 'Token ' + env.DEEPGRAM_API_KEY, 'Content-Type': String((body && body.mime) || 'audio/wav') },
          body: bin
        }, 30000);
        if (!r.ok) return json({ error: { message: 'Deepgram مردّش (' + r.status + ')' } }, 502, cors);
        const j = r.json || {};
        const channel = ((j.results || {}).channels || [])[0] || {};
        const best = (channel.alternatives || [])[0] || {};
        return json({
          ok: true, text: String(best.transcript || '').slice(0, 8000),
          confidence: typeof best.confidence === 'number' ? best.confidence : null,
          words: (best.words || []).length, lang, model,
          duration: (j.metadata || {}).duration || null
        }, 200, cors);
      }

      // /tool/embed — تمثيلات نصية على Workers AI (bge-base-en-v1.5)، من غير مفتاح
      if (toolPath === '/tool/embed') {
        if (!env.AI) return json({ error: { message: 'Workers AI مش مربوط على الـworker.' } }, 503, cors);
        const raw = body && (body.text || body.input);
        const list = (Array.isArray(raw) ? raw : [raw]).map(x => String(x || '').trim().slice(0, 2000)).filter(Boolean).slice(0, 16);
        if (!list.length) return json({ error: { message: 'ابعت text أو input (نص، أو مصفوفة نصوص لحد ١٦).' } }, 400, cors);
        const daily = num(env.EMBED_DAILY, 200);
        const q = await hotBump(env, 'q:embed:' + dayKey(), daily, 172800, st);
        if (!q.ok) return json({ error: { message: 'حد التمثيلات اليومي خلص (' + daily + ' طلب).', daily } }, 429, cors);
        let out;
        try { out = await env.AI.run('@cf/baai/bge-base-en-v1.5', { text: list }); }
        catch (e) { return json({ error: { message: 'Workers AI مردّش: ' + String((e && e.message) || e).slice(0, 120) } }, 502, cors); }
        const vecs = (out && (out.data || (out.result && out.result.data))) || [];
        return json({
          ok: true, model: '@cf/baai/bge-base-en-v1.5',
          count: vecs.length, dims: (vecs[0] || []).length,
          embeddings: vecs.map(v => Array.from(v).map(x => Math.round(Number(x) * 1e6) / 1e6))
        }, 200, cors);
      }

      // /audit/site — فحص إعدادات موقع: هيدرز، تحويلات، كوكيز، مسارات مكشوفة، طرق، CORS، محتوى، كاش
      if (toolPath === '/audit/site') {
        let target = String((body && body.url) || '').trim();
        if (!/^https?:\/\//i.test(target)) return json({ error: { message: 'لازم URL يبدأ بـhttp:// أو https://' } }, 400, cors);
        let u;
        try { u = new URL(target); } catch (e) { return json({ error: { message: 'URL غلط' } }, 400, cors); }
        if (!/^https?:$/.test(u.protocol)) return json({ error: { message: 'بروتوكول مش مسموح' } }, 400, cors);
        const UA = { 'User-Agent': 'aql-audit/1.0' };
        const base = u.origin;
        const host = u.hostname;

        // 1) سلسلة التحويلات + الهيدرز النهائية
        const redirects = [];
        let res = null, cur = u.href;
        for (let i = 0; i < 5; i++) {
          const r = await fetch(cur, { method: 'GET', redirect: 'manual', headers: UA });
          redirects.push({ url: cur, status: r.status, location: r.headers.get('location') || null });
          if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
            cur = new URL(r.headers.get('location'), cur).href;
            if (!/^https?:/i.test(cur)) break;
            continue;
          }
          res = r; break;
        }
        const headers = {};
        if (res) for (const [k, v] of res.headers.entries()) headers[k.toLowerCase()] = v;
        const setCookie = res ? (res.headers.getSetCookie ? res.headers.getSetCookie() : []) : [];
        const cookies = setCookie.map(c => {
          const parts = c.split(';').map(x => x.trim());
          const name = parts[0].split('=')[0];
          const low = parts.map(x => x.toLowerCase());
          return { name, secure: low.includes('secure'), http_only: low.includes('httponly'), same_site: (low.find(x => x.startsWith('samesite=')) || '').split('=')[1] || null };
        });
        let html = '';
        if (res) { try { html = await res.text(); } catch (e) {} }

        // 2) مسارات مكشوفة + قوائم مجلدات + robots/sitemap/security.txt
        const probePaths = ['/.git/config', '/.env', '/backup.zip', '/admin', '/phpinfo.php', '/server-status',
          '/.svn/entries', '/db.sql', '/wp-config.php.bak', '/crossdomain.xml', '/.well-known/security.txt', '/robots.txt', '/sitemap.xml'];
        const probes = await Promise.all(probePaths.map(async path => {
          try {
            const r = await fetch(base + path, { method: 'GET', redirect: 'manual', headers: UA });
            let snippet = '';
            if (r.status === 200) { try { snippet = (await r.text()).slice(0, 160).replace(/\s+/g, ' '); } catch (e) {} }
            return { path, status: r.status, exposed: r.status === 200, snippet };
          } catch (e) { return { path, status: 0, exposed: false, snippet: '' }; }
        }));
        const dirs = await Promise.all(['/assets/', '/img/'].map(async path => {
          try {
            const r = await fetch(base + path, { method: 'GET', redirect: 'manual', headers: UA });
            let listing = false, sample = '';
            if (r.status === 200) {
              const t = (await r.text()).slice(0, 3000);
              listing = /<title>\s*Index of|Directory listing for|\[To Parent Directory\]/i.test(t);
              sample = (t.match(/<a [^>]*href="[^"]+"/g) || []).slice(0, 5).join(' ');
            }
            return { path, status: r.status, listing, sample: sample.slice(0, 200) };
          } catch (e) { return { path, status: 0, listing: false, sample: '' }; }
        }));

        // 3) www + http
        const wwwHost = /^www\./i.test(host) ? host.replace(/^www\./i, '') : 'www.' + host;
        let www = null;
        try {
          const r = await fetch('https://' + wwwHost + '/', { method: 'GET', redirect: 'manual', headers: UA });
          www = { host: wwwHost, resolves: true, status: r.status, location: r.headers.get('location') || null };
        } catch (e) { www = { host: wwwHost, resolves: false, status: 0, location: null }; }
        let httpProbe = null;
        try {
          const r = await fetch('http://' + host + '/', { method: 'GET', redirect: 'manual', headers: UA });
          httpProbe = { status: r.status, location: r.headers.get('location') || null, to_https: /^https:/i.test(r.headers.get('location') || '') };
        } catch (e) { httpProbe = { status: 0, location: null, to_https: false }; }

        // 4) صفحة الخطأ: هل بتسرّب معلومات
        const rnd = Math.random().toString(36).slice(2, 10);
        let notFound = { path: '/pg-404-test-' + rnd, status: 0, leaks: [], body_bytes: 0 };
        try {
          const r = await fetch(base + '/pg-404-test-' + rnd, { method: 'GET', redirect: 'manual', headers: UA });
          const t = await r.text();
          const leaks = [];
          if (/\b(nginx|apache|iis|lighttpd|caddy)\/[\d.]+/i.test(t)) leaks.push('نسخة السيرفر في الرد');
          if (/stack trace|at [\w$.]+ \(.*:\d+:\d+\)/i.test(t)) leaks.push('stack trace');
          if (/\/(var|home|usr|srv)\/[\w./-]+/.test(t)) leaks.push('مسار كامل على السيرفر');
          if (/SQL syntax|mysql_|pg_query|ORA-\d{5}/i.test(t)) leaks.push('أخطاء قاعدة بيانات');
          if (/PHP Warning|Notice:|Fatal error/i.test(t)) leaks.push('أخطاء PHP');
          notFound = { path: '/pg-404-test-' + rnd, status: r.status, leaks, body_bytes: t.length };
        } catch (e) {}

        // 5) open redirect
        let openRedirect = null;
        try {
          const probe = base + '/?next=https://example.org&redirect=https://example.org&url=https://example.org';
          const r = await fetch(probe, { method: 'GET', redirect: 'manual', headers: UA });
          const loc = r.headers.get('location') || '';
          let offsite = false;
          try { offsite = !!loc && new URL(loc, base).hostname !== host; } catch (e) {}
          openRedirect = { status: r.status, location: loc || null, offsite };
        } catch (e) { openRedirect = null; }

        // 6) الطرق المسموحة + CORS
        let methods = null;
        try {
          const r = await fetch(base + '/', { method: 'OPTIONS', headers: UA });
          methods = { status: r.status, allow: r.headers.get('allow') || null, acao: r.headers.get('access-control-allow-origin') || null, acam: r.headers.get('access-control-allow-methods') || null };
        } catch (e) {}
        const corsProbe = await (async () => {
          try {
            const r = await fetch(base + '/', { headers: { Origin: 'https://audit.example', 'User-Agent': 'aql-audit/1.0' } });
            return { status: r.status, allow_origin: r.headers.get('access-control-allow-origin') || null, allow_credentials: r.headers.get('access-control-allow-credentials') || null };
          } catch (e) { return null; }
        })();

        // 7) محتوى الصفحة (حقائق مش HTML)
        const pick = (re) => { const m = html.match(re); return m ? m[1].trim().slice(0, 200) : null; };
        const all = (re) => html.match(re) || [];
        const imgTags = all(/<img\b[^>]*>/gi);
        const extScripts = all(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi).map(tag => {
          const src = (tag.match(/src=["']([^"']+)["']/i) || [])[1] || '';
          let h = '';
          try { h = new URL(src, base).hostname; } catch (e) {}
          const integrity = (tag.match(/integrity=["']([^"']+)["']/i) || [])[1] || null;
          return { src: src.slice(0, 200), host: h, integrity };
        }).slice(0, 20);
        const forms = all(/<form\b[^>]*>/gi).map(tag => {
          const action = (tag.match(/action=["']([^"']*)["']/i) || [])[1] || '';
          const method = ((tag.match(/method=["']([^"']*)["']/i) || [])[1] || 'get').toLowerCase();
          let insecure = false;
          try { const a = new URL(action || '', u.href); insecure = a.protocol === 'http:'; } catch (e) {}
          return { action: action.slice(0, 200), method, insecure };
        }).slice(0, 10);
        const emails = [...new Set(all(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi))].slice(0, 5);
        const libs = [];
        for (const [name, re] of [['jquery', /jquery[.-]?v?([\d.]+)/i], ['bootstrap', /bootstrap[.-]?v?([\d.]+)/i], ['react', /react@?([\d.]+)/i], ['vue', /vue@?([\d.]+)/i], ['angular', /angular[.-]?v?([\d.]+)/i], ['fontawesome', /font-?awesome[.-]?v?([\d.]+)/i]]) {
          const m = html.match(re);
          if (m) libs.push({ name, version: m[1] || null });
        }
        const comments = all(/<!--([\s\S]{0,120}?)-->/g).map(c => c.replace(/<!--|-->/g, '').trim()).filter(Boolean).slice(0, 5);
        const content = {
          html_bytes: html.length,
          lang: pick(/<html[^>]*\blang=["']([^"']+)["']/i),
          title: pick(/<title[^>]*>([^<]{0,200})/i),
          meta_description: pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i),
          meta_viewport: pick(/<meta[^>]+name=["']viewport["'][^>]+content=["']([^"']*)["']/i),
          images_total: imgTags.length,
          images_no_alt: imgTags.filter(t => !/\balt=/i.test(t)).length,
          inline_scripts: all(/<script\b(?![^>]*\bsrc=)[^>]*>/gi).length,
          external_scripts: extScripts,
          forms,
          emails,
          generator: pick(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']*)["']/i),
          libs,
          comments
        };
        const cache = {
          'cache-control': headers['cache-control'] || null,
          expires: headers['expires'] || null,
          etag: headers['etag'] || null,
          age: headers['age'] || null
        };

        // 8) الملاحظات
        const findings = [];
        if (u.protocol === 'http:') findings.push({ level: 'high', text: 'الموقع بيشتغل على HTTP من غير تشفير.' });
        if (httpProbe && httpProbe.status && !httpProbe.to_https) findings.push({ level: 'high', text: 'نسخة http مش بتحوّل لـhttps.' });
        if (!headers['strict-transport-security'] && u.protocol === 'https:') findings.push({ level: 'medium', text: 'HSTS مش متظبط.' });
        if (!headers['content-security-policy']) findings.push({ level: 'low', text: 'مفيش Content-Security-Policy.' });
        if (!headers['x-content-type-options']) findings.push({ level: 'low', text: 'مفيش X-Content-Type-Options: nosniff.' });
        if (!headers['x-frame-options'] && !(headers['content-security-policy'] || '').includes('frame-ancestors')) findings.push({ level: 'low', text: 'مفيش X-Frame-Options ولا frame-ancestors (قابل للتضمين في iframe).' });
        if (!headers['referrer-policy']) findings.push({ level: 'low', text: 'مفيش Referrer-Policy.' });
        if (headers['x-powered-by']) findings.push({ level: 'low', text: 'السيرفر بيفصح عن تقنيته: ' + headers['x-powered-by'] });
        for (const c of cookies) {
          if (!c.secure) findings.push({ level: 'medium', text: 'كوكي «' + c.name + '» مش Secure.' });
          if (!c.http_only) findings.push({ level: 'medium', text: 'كوكي «' + c.name + '» مش HttpOnly.' });
        }
        for (const p of probes) if (p.exposed) findings.push({ level: 'high', text: 'مسار مكشوف: ' + p.path });
        for (const d of dirs) if (d.listing) findings.push({ level: 'high', text: 'فهرس مجلد مفتوح: ' + d.path });
        if (corsProbe && corsProbe.allow_origin === '*') findings.push({ level: 'medium', text: 'CORS مفتوح للكل (*).' });
        if (methods && methods.allow && /TRACE|PUT|DELETE/i.test(methods.allow)) findings.push({ level: 'medium', text: 'طرق واسعة مسموحة: ' + methods.allow });
        if (openRedirect && openRedirect.offsite) findings.push({ level: 'high', text: 'open redirect: البارامتر بيرجّع Location برّه الدومين.' });
        for (const l of notFound.leaks) findings.push({ level: 'medium', text: 'صفحة الخطأ بتسرّب: ' + l });
        if (content.images_no_alt > 0) findings.push({ level: 'low', text: content.images_no_alt + ' صورة من غير alt.' });
        for (const s of content.external_scripts) if (!s.integrity && s.host && s.host !== host) findings.push({ level: 'low', text: 'سكربت خارجي من غير integrity: ' + s.host });
        for (const f of content.forms) if (f.insecure) findings.push({ level: 'high', text: 'فورم بيبعت على http: ' + f.action });

        return json({
          ok: true, url: u.href, final_url: redirects.length ? redirects[redirects.length - 1].url : u.href,
          status: res ? res.status : null, redirects, headers, cookies, probes, dirs, www, http: httpProbe,
          not_found: notFound, open_redirect: openRedirect, methods, cors: corsProbe,
          content, cache, title: content.title, findings,
          note: 'TLS/الشهادة وإصدارات الشيفرة مش بتتقري من الـworker (مفيش وصول للشهادة) — تتجاب من crt.sh أو المتصفح. Google Safe Browsing مش متاح مجانًا.'
        }, 200, cors);
      }
    }

    // فحص صورة: نقبل multipart (حقل image أو file) أو JSON فيه image_b64، والسقف ٥ ميجا
    const isScanImage = url.pathname === '/v1/scan/image' || url.pathname === '/scan/image';
    if (isScanImage) {
      const ctype = String(request.headers.get('Content-Type') || '').toLowerCase();
      let input = null;
      if (ctype.startsWith('multipart/form-data')) {
        const declared = num(request.headers.get('Content-Length'), 0);
        if (declared > IMAGE_SCAN_MAX_BYTES + 8192) {
          return json({ error: { message: 'الصورة أكبر من ٥ ميجا.' } }, 413, cors);
        }
        let form = null;
        try { form = await request.formData(); } catch (e) {
          return json({ error: { message: 'multipart غلط' } }, 400, cors);
        }
        const file = form.get('image') || form.get('file') || form.get('media');
        if (!file || typeof file !== 'object' || typeof file.arrayBuffer !== 'function') {
          return json({ error: { message: 'مفيش صورة في الطلب (اسم الحقل: image أو file).' } }, 400, cors);
        }
        const buf = new Uint8Array(await file.arrayBuffer());
        if (buf.length > IMAGE_SCAN_MAX_BYTES) {
          return json({ error: { message: 'الصورة أكبر من ٥ ميجا.' } }, 413, cors);
        }
        input = { bytes: buf, contentType: file.type || 'application/octet-stream', filename: file.name || 'image' };
      } else {
        const raw = await request.text();
        // base64 بياخد حوالي ٤/٣ الحجم، فالسقف هنا أوسع شوية
        if (raw.length > Math.ceil(IMAGE_SCAN_MAX_BYTES * 4 / 3) + 8192) {
          return json({ error: { message: 'الصورة أكبر من ٥ ميجا.' } }, 413, cors);
        }
        let imgBody = null;
        try { imgBody = JSON.parse(raw); } catch (e) {
          return json({ error: { message: 'JSON غلط' } }, 400, cors);
        }
        const got = await imageInputFromBody(imgBody);
        if (got.error) {
          return json({ error: { message: got.error === 'bad_base64' ? 'الصورة مش base64 صالح' : 'ابعت صورة multipart أو image_b64' } }, 400, cors);
        }
        if (got.bytes.length > IMAGE_SCAN_MAX_BYTES) {
          return json({ error: { message: 'الصورة أكبر من ٥ ميجا.' } }, 413, cors);
        }
        input = got;
      }
      // سقف يومي على البروكسي كله عشان الخطة المجانية (٥٠٠ عملية/يوم عند Sightengine)
      const quota = await hotBump(env, 'q:sightengine:' + dayKey(), num(env.SIGHTENGINE_DAILY, 80), 172800, st);
      if (!quota.ok) {
        return json({
          verdict: VERDICT_UNKNOWN, ai_generated: null, score_pct: null, models_used: [],
          checked_at: new Date().toISOString(),
          error: { message: 'وصلنا سقف فحص الصور النهاردة. جرّب بكرة.' }
        }, 429, cors);
      }
      const r = await scanImage(env, input);
      return json(r, 200, { ...cors, 'X-Aql-Kv': kvHeader(st) });
    }

    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return json({ error: { message: 'الطلب أكبر من المسموح (٦٤ كيلو).' } }, 413, cors);
    }

    let body;
    try { body = JSON.parse(text); } catch (e) {
      return json({ error: { message: 'JSON غلط' } }, 400, cors);
    }

    // طلب فيه صورة: بيتقفل على مزوده، مش بيتحوّل لغيره. شوف الشرح عند ترتيب المحاولات تحت.
    const vision = payloadHasImage(body);

    if (url.pathname === '/v1/lookup/domain' || url.pathname === '/lookup/domain') {
      const r = await lookupDomain(env, String(body.url || ''), st, !!body.fresh);
      const code = r.ok ? 200 : 400;
      return json(r, code, { ...cors, 'X-Aql-Kv': kvHeader(st) });
    }
    if (url.pathname === '/v1/scan/url' || url.pathname === '/scan/url') {
      let r;
      try { r = await scanUrl(String(body.url || ''), env); }
      catch (e) {
        r = { url: String(body.url || ''), verdict: 'unknown', score: 0, reasons: [], sources: {},
          error: { message: 'فحص الرابط وقع في البروكسي: ' + String((e && e.message) || e).slice(0, 120) } };
      }
      return json(r, 200, { ...cors, 'X-Aql-Kv': kvHeader(st) });
    }
    if (url.pathname === '/v1/scan/virustotal' || url.pathname === '/scan/virustotal') {
      const r = await scanVirusTotal(env, String(body.url || ''), st);
      const bad = r.error && r.error.code === 'bad_url';
      const code = r.status || (r.ok ? 200 : (bad ? 400 : 502));
      return json(r, code, { ...cors, 'X-Aql-Kv': kvHeader(st) });
    }
    if (url.pathname === '/v1/scan/virustotal/file' || url.pathname === '/scan/virustotal/file') {
      const r = await scanVirusTotalHash(env, String(body.hash || body.sha256 || ''), st);
      const bad = r.error && r.error.code === 'bad_hash';
      const code = r.status || (r.ok ? 200 : (bad ? 400 : 502));
      return json(r, code, { ...cors, 'X-Aql-Kv': kvHeader(st) });
    }
    if (url.pathname === '/v1/scan/file' || url.pathname === '/scan/file') {
      let r;
      try { r = await scanFileMulti(env, body, st); }
      catch (e) { r = { ok: false, hash: String(body.hash || ''), error: { message: 'فحص الملف وقع في البروكسي: ' + String((e && e.message) || e).slice(0, 120) } }; }
      return json(r, r.ok ? 200 : 400, { ...cors, 'X-Aql-Kv': kvHeader(st) });
    }
    if (url.pathname === '/v1/scan/hash' || url.pathname === '/scan/hash') {
      const r = await scanHash(String(body.hash || ''));
      return json(r, 200, { ...cors, 'X-Aql-Kv': kvHeader(st) });
    }

    if (isImage) return handleImage(env, body, cors, st);

    // فحص أي رابط في رسالة المستخدم تلقائيًا (نفس محرك فحص الروابط) ونلخّصه للرد
    if (Array.isArray(body.messages) && body.messages.length) {
      const lastMsg = body.messages[body.messages.length - 1] || {};
      const rawText = typeof lastMsg.content === 'string'
        ? lastMsg.content
        : (Array.isArray(lastMsg.content) ? lastMsg.content.filter(p => p && p.type === 'text').map(p => p.text || '').join(' ') : '');
      const urls = [...new Set((String(rawText).match(/https?:\/\/[^\s<>"')\]]+/gi) || []))].slice(0, 2);
      if (urls.length) {
        const lines = [];
        for (const u of urls) {
          try {
            const r = await Promise.race([scanUrl(u, env), new Promise(res => setTimeout(() => res(null), 6000))]);
            if (!r) { lines.push('- ' + u + ': الفحص خد وقت أطول من ٦ ثواني.'); continue; }
            const label = { malicious: 'خبيث', suspicious: 'مشبوه', clean: 'مفيهوش حاجة ظاهرة', unknown: 'مش معروف', invalid: 'رابط غير صالح' }[r.verdict] || r.verdict;
            const why = (r.reasons || []).filter(x => x && x.weight > 0).slice(0, 3).map(x => x.detail).join('؛ ');
            lines.push('- ' + u + ': ' + label + (why ? ' — ' + why : ''));
          } catch (e) { lines.push('- ' + u + ': الفحص وقع (' + String((e && e.message) || e).slice(0, 60) + ')'); }
        }
        body.messages = [
          { role: 'system', content: 'نتيجة فحص الروابط اللي في رسالة المستخدم (محرك PhoneGuard، نتيجة آلية مش حكم نهائي):\n' + lines.join('\n') + '\nلخّصها في سطرين بالعربي في آخر ردك، وقول إنها نتيجة فحص آلي.' },
          ...body.messages
        ];
      }
    }

    // «auto» أو من غير موديل: نختار حسب طول الرسالة (سريع للقصير، أقوى للطويل)
    if (!body.model || String(body.model).toLowerCase() === 'auto') {
      const msgs = Array.isArray(body.messages) ? body.messages : [];
      const hasImg = msgs.some(m => Array.isArray(m && m.content) && m.content.some(p => p && p.type === 'image_url'));
      body.model = pickAutoModel(msgs, hasImg);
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

    // حصة كلية يومية للبروكسي كله
    const day = dayKey();
    const globalLimit = num(env.GLOBAL_DAILY, 800);
    const perKeyLimit = num(env.PER_KEY_DAILY, 150);
    const g = await hotBump(env, `q:global:${day}`, globalLimit, 172800, st);
    if (!g.ok) {
      return json({ error: { message: 'خلص حد الاستخدام اليومي للبروكسي كله. جرّب بكرة أو حط مفتاحك من الإعدادات.' } }, 429, cors);
    }

    const hot = hotState(env);
    // منع الطلب المكرر: نفس الرسايل ونفس الموديل ونفس الجلسة = نفس النداء
    const sessionId = String(request.headers.get('X-Aql-Session') || '');
    let dedupeKey = '';
    if (!vision && sessionId && body && Array.isArray(body.messages) && body.messages.length) {
      dedupeKey = await sha256Hex(sessionId + '|' + String(body.model || '') + '|' + JSON.stringify(body.messages));
      const running = CHAT_INFLIGHT.get(dedupeKey);
      if (running) {
        try {
          const shared = await running;
          return new Response(shared.body, { status: 200, headers: { ...shared.headers, ...cors, 'X-Aql-Dedup': '1' } });
        } catch (e) { /* النداء الأصلي فشل: نكمل عادي */ }
      }
    }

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
    let sickSkipped = 0;
    const addProvider = (pid, modelName, isFallback) => {
      const pdef = PROVIDERS[pid];
      if (!pdef || !pdef.models.includes(modelName)) return;
      keysFor(env, pdef).forEach((k, i) => {
        const fp = fingerprint(pid, i, k);
        const until = sick.get(fp) || 0;
        if (until > now) { if (!isFallback) sickSkipped++; return; }
        order.push({ pid, pdef, modelName, key: k, index: i, fp, fallback: isFallback });
      });
    };
    // القفل: طلب فيه صورة، أو الطالب قفل بنفسه ({"pin": true} أو {"fallback": false}).
    // الصورة لازم تروح للمزود اللي بيشوفها فعلًا؛ التحويل الصامت لمزود نصي معناه
    // إن المستخدم اقاله حاجة واتعملت حاجة تانية. فلو المزود وقع، بنرجّع خطأ واضح.
    const pinnedByCaller = body.pin === true || body.fallback === false;
    const pinned = vision || pinnedByCaller;

    addProvider(id, model, false);
    // الصورة: لو الموديل المطلوب وقع، بنجرب موديل vision تاني بدل ما نرفض الصورة
    if (vision) {
      for (const vm of VISION_MODELS) {
        const cut = vm.indexOf('/');
        const vpid = vm.slice(0, cut);
        if (vpid === id && vm.slice(cut + 1) === model) continue;
        addProvider(vpid, vm.slice(cut + 1), true);
      }
    }
    if (!pinned || vision) {
      const fbs = (FALLBACKS[id] || []).slice();
      // دوران: كل طلب يبدأ من مزود مختلف عشان الحمل يتوزّع مش يقع كله على الأول
      const shift = fbs.length ? (rotation % fbs.length) : 0;
      const rotated = fbs.slice(shift).concat(fbs.slice(0, shift));
      for (const fb of rotated) {
        const cut = fb.indexOf('/');
        addProvider(fb.slice(0, cut), fb.slice(cut + 1), true);
      }
    }

    // نسخة نضيفة من الطلب تطلع للمزود: من غير حقول البروكسي، ومن غير الموديل
    // (الموديل بيتحدد في كل محاولة على حدة)
    // سقف توكينات صغير جدًا بيخلّي موديلات الاستدلال ترد فاضي (كل التوكينات تروح للتفكير)
    if (body && typeof body.max_tokens === 'number' && body.max_tokens > 0 && body.max_tokens < 400) body.max_tokens = 400;
    else if (body && body.max_tokens === undefined && body.max_completion_tokens === undefined) body.max_tokens = 800;
    const upstreamBody = { ...body };
    for (const k of PROXY_OWNED) delete upstreamBody[k];
    delete upstreamBody.model;

    const baseHeaders = () => ({ 'Content-Type': 'application/json; charset=utf-8', 'X-Aql-Kv': kvHeader(st) });

    // محاولة واحدة على مفتاح واحد. بترجع:
    //   {ok, body, a}        = نجحت
    //   {quota:true}         = المفتاح خلص رصيده اليومي عندنا
    //   {status, body}       = فشل مفتاح (401/403) أو المزود مشغول (429) -> نجرب اللي بعده
    //   {final:true, ...}    = خطأ مش بتاع مفتاح (400/404/5xx) -> يترجع زي ما هو
    const runOne = async (a) => {
      const slot = await hotBump(env, `q:key:${a.pid}:${a.index}:${day}`, perKeyLimit, 172800, st);
      if (!slot.ok) return { quota: true };
      const t0 = Date.now();
      const payload = { ...upstreamBody, model: a.modelName, stream: false };

      // Workers AI: مفيش HTTP، فيه binding. بنحوّل الرد لصيغة OpenAI عشان الواجهة ما تفرقش.
      if (a.pid === 'cf') {
        let out;
        try {
          out = await env.AI.run(a.modelName, cfParams(payload));
        } catch (e) {
          const msg = String((e && e.message) || e).replace(/\s+/g, ' ').slice(0, 240);
          return { status: 502, body: JSON.stringify({ error: { message: 'Workers AI: ' + msg } }) };
        }
        if (out && out.choices) return { ok: true, body: JSON.stringify(out), a, ms: Date.now() - t0 };        const txt = cfText(out);
        if (!txt) return { status: 502, body: JSON.stringify({ error: { message: 'Workers AI: رد فاضي من ' + a.modelName } }) };
        const shaped = {
          id: 'cf-' + Date.now().toString(36),
          object: 'chat.completion',
          model: a.modelName,
          choices: [{ index: 0, message: { role: 'assistant', content: txt }, finish_reason: 'stop' }],
          usage: (out && out.usage) || undefined
        };
        return { ok: true, body: JSON.stringify(shaped), a, ms: Date.now() - t0 };
      }

      let upstream;
      try {
        const ctl = new AbortController();
        const to = setTimeout(() => ctl.abort(), CHAT_UPSTREAM_MS);
        try {
          upstream = await fetch(a.pdef.base + '/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + a.key },
            body: JSON.stringify(payload),
            signal: ctl.signal
          });
        } finally { clearTimeout(to); }
      } catch (e) {
        const aborted = String((e && e.name) || '') === 'AbortError';
        // موديل علّق: بنسيبه ونكمل على اللي بعده بدل ما الواجهة تستنى لدقيقة
        return { status: aborted ? 504 : 502, body: JSON.stringify({ error: { message: aborted ? ('مزود ' + a.pid + ' خد وقت أطول من ' + Math.round(CHAT_UPSTREAM_MS / 1000) + ' ثانية') : ('مش قادر أوصل لمزود ' + a.pid) } }) };
      }
      const out = await upstream.text();
      if (upstream.status === 200) return { ok: true, body: out, a, ms: Date.now() - t0 };
      if (upstream.status === 401 || upstream.status === 403) {
        // مفتاح مرفوض: منحاولش فيه تاني نص ساعة
        sick.set(a.fp, Date.now() + 30 * 60 * 1000);
        return { status: upstream.status, body: out };
      }
      if (upstream.status === 429) {
        // المزود بيرفض مؤقتًا (زحمة أو حصة دقيقة): منعلّمش المفتاح إنه باظ،
        // لأن 429 بتيجي على موديل واحد بس غالبًا — ولو علّمناه كانت كل موديلات
        // نفس المزود بتقف ٦٠ ثانية بعد أول 429.
        return { status: 429, body: out };
      }
      if (upstream.status >= 500) {
        // 5xx من المزود = عطل عنده (مش خطأ في الطلب): نكمل على مزود تاني.
        // ده اللي Gemini بيرجّعه كتير: 503 «high demand» في وقت الزحمة.
        // من غير ما نعلّم المفتاح إنه باظ: العطل في الموديل مش في المفتاح،
        // ولو علّمناه طلب صورة بعده بلحظة كان هيتقفل من غير محاولة.
        return { status: upstream.status, body: out };
      }
      return { final: true, status: upstream.status, body: out };
    };

    const success = async (r, fallback) => {
      if (dedupeKey && r && r.body) {
        CHAT_INFLIGHT.set(dedupeKey, Promise.resolve({ body: r.body, headers: baseHeaders() }));
        setTimeout(() => CHAT_INFLIGHT.delete(dedupeKey), 15000);
      }
      // الموديل ده رد رد حقيقي: يتسجل في قايمة المتحقق منهم
      await markVerified(env, r.a.pid + '/' + r.a.modelName, r.ms || 0);
      const headers = { ...baseHeaders(), 'X-Aql-Model-Used': r.a.pid + '/' + r.a.modelName };
      if (fallback) headers['X-Aql-Fallback'] = '1';
      if (pinned) headers['X-Aql-Pinned'] = '1';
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
      if (r.final) {
        return new Response(r.body, { status: r.status, headers: { ...baseHeaders(), ...(pinned ? { 'X-Aql-Pinned': '1' } : {}), ...cors } });
      }
      lastStatus = r.status;
      lastBody = r.body;
    }

    // مقفول بـpin من العميل: مفيش بدائل. أما الصورة فبنجرب موديل vision تاني قبل ما نرفض.
    if (pinned && !vision) {
      const why = vision
        ? 'الطلب فيه صورة، فهو مقفول على المزود ' + id + ' ومش بيتحوّل لمزود تاني.'
        : 'الطلب مقفول على المزود ' + id + ' (pin) ومش بيتحوّل لمزود تاني.';
      const outOfQuota = quotaSkipped && !triedOwn;
      const detail = upstreamDetail(lastBody);
      const msg = outOfQuota
        ? why + ' كل مفاتيح ' + id + ' خلصت حصتها اليومية.'
        : (sickSkipped && !triedOwn)
          ? why + ' المزود متعلّم عليه مؤقتًا إنه واقع (فشل قبل كده)، فمفيش محاولة اتعملت دلوقتي. جرّب تاني بعد نص دقيقة.'
          : why + (lastStatus ? ' المزود رد ' + lastStatus : ' مفيش مفتاح شغال للمزود ده') + (detail ? ': ' + detail : '');
      return json(
        { error: { message: msg, provider: id, pinned: true, vision } },
        outOfQuota ? 429 : (lastStatus || 502),
        { ...cors, 'X-Aql-Pinned': '1' }
      );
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

    const allFailMsg = vision
      ? 'موديلات الصور كلها مردّتش دلوقتي (' + (lastStatus || 'خطأ') + '). جرّب تاني بعد شوية.'
      : 'كل المفاتيح فشلت. جرّب بعد شوية أو حط مفتاحك.';
    return new Response(lastBody || JSON.stringify({ error: { message: allFailMsg } }), {
      status: lastStatus || 503,
      headers: { ...baseHeaders(), ...cors, ...(vision ? { 'X-Aql-Pinned': '1' } : {}) }
    });
  }
};
