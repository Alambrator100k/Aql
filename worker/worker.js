var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
var CHAT_UPSTREAM_MS = 25e3;
var CHAT_ROTATION = 0;
var CHAT_INFLIGHT = /* @__PURE__ */ new Map();
var TTS_DEFAULT_VOICE = "EXAVITQu4vr4xnSDxMaL";
var TTS_VOICES = [
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah", note: "\u0623\u0646\u062B\u0649\u060C \u0647\u0627\u062F\u064A\u0629" },
  { id: "TX3LPaxmHKxFdv7VOQHJ", name: "Liam", note: "\u0630\u0643\u0631\u060C \u0634\u0627\u0628" },
  { id: "onwK4e9ZLuTAKqWW03F9", name: "Daniel", note: "\u0630\u0643\u0631\u060C \u062E\u0628\u0631\u064A" },
  { id: "pNInz6obpgDQGcFmaJgB", name: "Adam", note: "\u0630\u0643\u0631\u060C \u0639\u0645\u064A\u0642" }
];
var PROVIDERS = {
  groq: {
    base: "https://api.groq.com/openai/v1",
    env: "GROQ_API_KEY",
    // اتأكدنا من الأسماء على مزود Groq نفسه: gpt-oss-20b ردّ فعلًا، وllama-3.3-70b-versatile
    // وllama-3.1-8b-instant بيرجعوا 404 رغم إنهم في التوثيق — كل اسم هنا لازم يتجرب على المزود.
    // الترتيب: الأسرع الأول (قياس ١٦ ديسمبر ٢٠٢٦ بطلب صغير).
    models: ["openai/gpt-oss-20b", "openai/gpt-oss-120b"]
  },
  openrouter: {
    base: "https://openrouter.ai/api/v1",
    env: "OPENROUTER_API_KEY",
    // meta/muse-ember-1.1:free اتشال لأنه بقى بيرد 404 «unavailable for free».
    models: [
      "nvidia/nemotron-3.5-super-vl:free",
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
      "liquid/lfm-3-1.7b:free"
    ]
  },
  cohere: {
    base: "https://api.cohere.ai/compatibility/v1",
    env: "COHERE_API_KEY",
    models: ["command-a-03-2025", "command-r-plus-08-2024"]
  },
  // Workers AI على نفس حساب Cloudflare (خطة مجانية: 10,000 Neuron في اليوم).
  // مش محتاج مفتاح: بيتكلم مع الـAI binding مباشرة، فالكتالوج هنا هو أكبر حاجة مجانية عندنا.
  cf: {
    base: "workers-ai",
    env: "CF_AI_BINDING",
    models: [
      "@cf/qwen/qwen2.5-coder-32b-instruct",
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "@cf/mistralai/mistral-small-3.1-24b-instruct",
      "@cf/ibm-granite/granite-4.0-h-micro",
      "@cf/openai/gpt-oss-20b",
      "@cf/openai/gpt-oss-120b",
      "@cf/meta/llama-4-scout-17b-16e-instruct",
      "@cf/qwen/qwen3.8-27b"
    ]
  },
  // NVIDIA NIM: نفس صيغة OpenAI (integrate.api.nvidia.com). الخطة المجانية بتدي كريدتس،
  // والمفتاح بيتولد من build.nvidia.com. كل اسم هنا لازم يرد رد حقيقي قبل ما يفضل في الكتالوج.
  nvidia: {
    base: "https://integrate.api.nvidia.com/v1",
    env: "NVIDIA_API_KEY",
    models: [
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
      "nvidia/nemotron-3.5-super-vl-120b-a12b"
    ]
  },
  // Gemini آخر خيار: بطيء (قياس ١٩.٩ ثانية على طلب صغير)، فمش في أي سلسلة بدائل.
  gemini: {
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    env: "GEMINI_API_KEY",
    // gemini-2.5-flash اتشال: المزود رد 404 «no longer available to new users».
    // جيل Gemini 4 (١٩ ديسمبر ٢٠٢٦): helium ردّ رد حقيقي على الحصة المجانية، والباقي لأ:
    // hydrogen = 503 «high demand» وعلّق بعدها، carbon وneon = 429 «quota exceeded» على الخطة المجانية.
    // helium اتشال ٢٥ ديسمبر: 503 في طلب، و50.2 و6.0 و3.0 ثانية في التلاتة اللي بعده —
    // يعني أغلب الطلبات كانت هتتقطع عند سقف الـ25 ثانية وتتحول لموديل تاني من غير علم المستخدم.
    models: ["gemini-3.5-flash-lite"]
  }
};
var VISION_MODELS = [
  "cf/@cf/mistralai/mistral-small-3.1-24b-instruct",
  "gemini/gemini-3.5-flash-lite"
];
var IMAGE_MODELS = {
  "flux-1-schnell": { id: "@cf/black-forest-labs/flux-1-schnell", sized: false, mime: "image/jpeg" }
};
var ASPECTS = {
  "1:1": [1024, 1024],
  "16:9": [1024, 576],
  "9:16": [576, 1024],
  "4:3": [1024, 768],
  "3:4": [768, 1024]
};
var FALLBACKS = {
  groq: ["cf/@cf/meta/llama-3.3-70b-instruct-fp8-fast", "openrouter/nvidia/nemotron-3.5-super-vl:free"],
  gemini: ["groq/openai/gpt-oss-20b", "cf/@cf/meta/llama-3.3-70b-instruct-fp8-fast"],
  cohere: ["groq/openai/gpt-oss-20b", "cf/@cf/meta/llama-3.3-70b-instruct-fp8-fast"],
  openrouter: ["groq/openai/gpt-oss-20b", "cf/@cf/meta/llama-3.3-70b-instruct-fp8-fast"],
  cf: ["groq/openai/gpt-oss-20b"]
};
var PROXY_OWNED = ["user", "fallback", "pin", "pinProvider", "pin_provider", "provider", "aql", "debug"];
function payloadHasImage(body) {
  const msgs = Array.isArray(body && body.messages) ? body.messages : [];
  for (const m of msgs) {
    const c = m && m.content;
    if (!Array.isArray(c)) continue;
    for (const part of c) {
      if (!part || typeof part !== "object") continue;
      const t = String(part.type || "");
      if (t === "image_url" || t === "image" || t === "input_image") return true;
      if (part.image_url || part.image || part.inline_data || part.inlineData) return true;
    }
  }
  return false;
}
__name(payloadHasImage, "payloadHasImage");
function upstreamDetail(raw) {
  if (!raw) return "";
  let m = "";
  try {
    const j = JSON.parse(raw);
    const first = Array.isArray(j) ? j[0] : j;
    m = first && first.error && (first.error.message || first.error.status) || first && first.message || "";
  } catch (e) {
    m = String(raw);
  }
  m = String(m).replace(/\s+/g, " ").trim();
  return m.length > 300 ? m.slice(0, 300) + "..." : m;
}
__name(upstreamDetail, "upstreamDetail");
var DEFAULT_ORIGINS = ["https://alambrator100k.github.io"];
var MAX_BODY_BYTES = 64 * 1024;
var CHALLENGE_TTL = 120;
function keysFor(env, def) {
  if (def.env === "CF_AI_BINDING") return env.AI ? ["binding"] : [];
  const csv = env[def.env + "S"];
  const raw = [csv, env[def.env]].filter(Boolean).join(",");
  return String(raw).split(",").map((x) => x.trim()).filter(Boolean);
}
__name(keysFor, "keysFor");
function num(v, d) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : d;
}
__name(num, "num");
function corsHeaders(origin, allowed) {
  const ok = !origin || allowed.includes("*") || allowed.includes(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin || allowed[0] || "*" : "null",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Aql-Proof",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
}
__name(corsHeaders, "corsHeaders");
function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}
__name(json, "json");
async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(sha256Hex, "sha256Hex");
function dayKey() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
}
__name(dayKey, "dayKey");
function pickProvider(model) {
  const raw = String(model || "");
  const slash = raw.indexOf("/");
  const head = slash === -1 ? "" : raw.slice(0, slash);
  const def = PROVIDERS[head];
  if (!def) return { id: null, def: null, model: raw };
  const rest = raw.slice(slash + 1);
  return { id: head, def, model: rest || def.models[0] };
}
__name(pickProvider, "pickProvider");
var SPEED_MS = {
  "groq/openai/gpt-oss-120b": 914,
  "cf/@cf/meta/llama-3.3-70b-instruct-fp8-fast": 1003,
  "gemini/gemini-3.5-flash-lite": 1116,
  "groq/openai/gpt-oss-20b": 1117,
  "cf/@cf/qwen/qwen2.5-coder-32b-instruct": 1181,
  "openrouter/liquid/lfm-3-1.7b:free": 1182,
  "cf/@cf/openai/gpt-oss-20b": 1195,
  "cf/@cf/mistralai/mistral-small-3.1-24b-instruct": 1395,
  "openrouter/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free": 1432,
  "cohere/command-r-plus-08-2024": 1465,
  "cf/@cf/openai/gpt-oss-120b": 1665,
  "nvidia/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning": 1692,
  "openrouter/nvidia/nemotron-3.5-super-vl:free": 1981,
  "cohere/command-a-03-2025": 1983,
  "cf/@cf/qwen/qwen3.8-27b": 1997,
  "cf/@cf/ibm-granite/granite-4.0-h-micro": 2846,
  "nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b": 3381,
  "cf/@cf/meta/llama-4-scout-17b-16e-instruct": 4114
};
function allowedModels() {
  const out = [];
  for (const [id, def] of Object.entries(PROVIDERS)) {
    for (const m of def.models) out.push(id + "/" + m);
  }
  return out.sort((a, b) => (SPEED_MS[a] || 99999) - (SPEED_MS[b] || 99999));
}
__name(allowedModels, "allowedModels");
function pickAutoModel(messages = [], hasImage = false) {
  if (hasImage) return VISION_MODELS[0];
  const text = String((messages[messages.length - 1] || {}).content || "");
  const simple = text.length <= 220 && !/\b(اشرح|فسر|قارن|حلل|اكتب كود|برنامج|خطة|مقال|لخص|translate|explain|analyze|compare|write code|plan|essay)\b/i.test(text);
  return simple ? "groq/openai/gpt-oss-120b" : "cohere/command-r-plus-08-2024";
}
__name(pickAutoModel, "pickAutoModel");
var NON_LATIN = /[\u0600-\u06FF\u0590-\u05FF\u4E00-\u9FFF]/;
async function promptToEnglish(env, prompt) {
  try {
    const out = await env.AI.run("@cf/meta/llama-4-scout-17b-16e-instruct", {
      messages: [
        { role: "system", content: "You turn image prompts into English. Reply with the English image prompt only, no quotes and no explanation." },
        { role: "user", content: prompt }
      ],
      max_tokens: 200
    });
    const text = String(out && (out.response || out.result || "") || "").trim().replace(/^["'`]+|["'`]+$/g, "");
    const clean = text.replace(/\s+/g, " ").slice(0, 400);
    return { text: clean, error: clean ? "" : "empty translation" };
  } catch (e) {
    return { text: "", error: String(e && e.message || e).replace(/[^\x20-\x7E]/g, " ").slice(0, 160) };
  }
}
__name(promptToEnglish, "promptToEnglish");
async function handleImage(env, body, cors, st) {
  if (!env.AI) {
    return json({ error: { message: "\u062A\u0648\u0644\u064A\u062F \u0627\u0644\u0635\u0648\u0631 \u0645\u0634 \u0645\u062A\u0638\u0628\u0637: binding \u0627\u0633\u0645\u0647 AI \u0645\u0634 \u0645\u0631\u0628\u0648\u0637." } }, 503, cors);
  }
  const prompt = String(body.prompt || "").trim();
  if (!prompt) return json({ error: { message: "prompt \u0645\u0637\u0644\u0648\u0628." } }, 400, cors);
  if (prompt.length > 2048) return json({ error: { message: "prompt \u0623\u0637\u0648\u0644 \u0645\u0646 \u0662\u0660\u0664\u0668 \u062D\u0631\u0641." } }, 400, cors);
  const name = String(body.model || "flux-1-schnell");
  const def = IMAGE_MODELS[name];
  if (!def) {
    return json({ error: { message: "\u0627\u0644\u0645\u0648\u062F\u064A\u0644 \u062F\u0647 \u0645\u0634 \u0645\u0633\u0645\u0648\u062D \u0644\u0644\u0635\u0648\u0631: " + Object.keys(IMAGE_MODELS).join(" / ") } }, 400, cors);
  }
  const aspect = body.aspect_ratio ? String(body.aspect_ratio) : "";
  if (aspect && !ASPECTS[aspect]) {
    return json({ error: { message: "aspect_ratio \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0648\u0627\u062D\u062F \u0645\u0646: " + Object.keys(ASPECTS).join(" / ") } }, 400, cors);
  }
  const limit = num(env.IMAGE_DAILY, 40);
  const q = await hotBump(env, `q:img:${dayKey()}`, limit, 172800, st);
  if (!q.ok) {
    return json({ error: { message: "\u062E\u0644\u0635 \u062D\u062F \u0627\u0644\u0635\u0648\u0631 \u0627\u0644\u0646\u0647\u0627\u0631\u062F\u0629 (" + limit + " \u0635\u0648\u0631\u0629). \u062C\u0631\u0651\u0628 \u0628\u0643\u0631\u0629." } }, 429, cors);
  }
  let finalPrompt = prompt;
  let translated = "";
  let translateError = "";
  if (body.translate !== false && NON_LATIN.test(prompt)) {
    const tr = await promptToEnglish(env, prompt);
    if (tr.text) {
      finalPrompt = tr.text;
      translated = tr.text;
    } else {
      translateError = tr.error || "translation failed";
    }
  }
  const params = { prompt: finalPrompt };
  let note = "";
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
    if (aspect) note = "aspect_ratio ignored: " + name + " always returns 1024x1024";
  }
  let out;
  try {
    out = await env.AI.run(def.id, params);
  } catch (e) {
    return json({ error: { message: "\u0627\u0644\u0645\u0648\u062F\u064A\u0644 \u0631\u0641\u0636 \u0627\u0644\u0637\u0644\u0628: " + String(e && e.message || e) } }, 502, cors);
  }
  const headers = { ...cors, "X-Image-Model": name, "Cache-Control": "no-store", "X-Aql-Kv": kvHeader(st) };
  if (note) headers["X-Image-Note"] = note;
  if (translated) headers["X-Image-Prompt-En"] = translated;
  if (translateError) headers["X-Image-Translate"] = translateError;
  if (out && typeof out.image === "string") {
    const bin = atob(out.image);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new Response(bytes, { status: 200, headers: { ...headers, "Content-Type": def.mime } });
  }
  if (out instanceof ReadableStream) {
    return new Response(out, { status: 200, headers: { ...headers, "Content-Type": def.mime } });
  }
  if (out instanceof Response) {
    const buf = await out.arrayBuffer();
    return new Response(buf, {
      status: 200,
      headers: { ...headers, "Content-Type": out.headers.get("content-type") || def.mime }
    });
  }
  return json({ error: { message: "\u0631\u062F \u063A\u064A\u0631 \u0645\u062A\u0648\u0642\u0639 \u0645\u0646 \u0645\u0648\u062F\u064A\u0644 \u0627\u0644\u0635\u0648\u0631." } }, 502, cors);
}
__name(handleImage, "handleImage");
function timingSafeEqual(a, b) {
  const x = String(a || "").toLowerCase();
  const y = String(b || "").toLowerCase();
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length, 1);
  for (let i = 0; i < n; i++) {
    diff |= (x.charCodeAt(i % (x.length || 1)) || 0) ^ (y.charCodeAt(i % (y.length || 1)) || 0);
  }
  return diff === 0;
}
__name(timingSafeEqual, "timingSafeEqual");
async function handleUnlock(request, env, cors) {
  const expected = String(env.TEAM_PASSWORD_SHA256 || "").trim().toLowerCase();
  if (!expected) {
    return json({ ok: false, error: { message: "\u0642\u0641\u0644 \u0627\u0644\u0641\u0631\u064A\u0642 \u0645\u0634 \u0645\u062A\u0638\u0628\u0637: TEAM_PASSWORD_SHA256 \u0646\u0627\u0642\u0635." } }, 503, cors);
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const rl = ipMinuteBump(env, "unlock:" + ip, num(env.UNLOCK_PER_MINUTE, 10));
  if (!rl.ok) {
    return json({ ok: false, error: { message: "\u0645\u062D\u0627\u0648\u0644\u0627\u062A \u0643\u062A\u064A\u0631 \u0639\u0644\u0649 \u0643\u0644\u0645\u0629 \u0627\u0644\u0633\u0631. \u0627\u0633\u062A\u0646\u0649 \u062F\u0642\u064A\u0642\u0629." } }, 429, cors);
  }
  let body = null;
  try {
    body = await request.json();
  } catch (e) {
    body = null;
  }
  const password = String(body && body.password || "");
  if (!password) return json({ ok: false }, 200, cors);
  const digest = await sha256Hex(password);
  return json({ ok: timingSafeEqual(digest, expected) }, 200, cors);
}
__name(handleUnlock, "handleUnlock");
var BRANDS = ["google", "facebook", "paypal", "microsoft", "apple", "amazon", "whatsapp", "instagram", "netflix", "linkedin", "twitter", "youtube", "telegram", "tiktok", "binance", "coinbase", "vodafone", "etisalat", "instapay", "fawry", "nbe", "banquemisr", "stripe", "dropbox", "outlook", "office365", "icloud", "steam", "dhl", "aramex"];
var SUSPICIOUS_TLDS = [".zip", ".mov", ".top", ".xyz", ".tk", ".ml", ".ga", ".cf", ".gq", ".work", ".click", ".link", ".country", ".kim", ".loan", ".download", ".review", ".stream", ".gdn", ".icu", ".cam", ".rest", ".cyou", ".monster", ".quest", ".buzz", ".bar", ".beauty"];
var SHORTENERS = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "cutt.ly", "rb.gy", "shorturl.at", "tiny.cc", "bit.do", "s.id"];
var FEED_CACHE = /* @__PURE__ */ new Map();
async function fetchText(url, ms = 6e3, extraHeaders = null) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const headers = { "User-Agent": "aql-proxy/1.0 (+scan)" };
    if (extraHeaders) {
      for (const [k, v] of Object.entries(extraHeaders)) if (v) headers[k] = v;
    }
    const res = await fetch(url, { signal: ctl.signal, headers });
    if (!res.ok) return { ok: false, status: res.status, text: "" };
    const text = await res.text();
    return { ok: true, status: res.status, text };
  } catch (e) {
    return { ok: false, status: 0, text: "", error: String(e && e.name || e) };
  } finally {
    clearTimeout(t);
  }
}
__name(fetchText, "fetchText");
async function feedSet(url, ttlMs) {
  const hit = FEED_CACHE.get(url);
  const now = Date.now();
  if (hit && now - hit.at < ttlMs) return { ok: true, cached: true, lines: hit.lines };
  const r = await fetchText(url);
  if (!r.ok) return { ok: false, cached: false, lines: /* @__PURE__ */ new Set(), status: r.status, error: r.error };
  const lines = new Set(r.text.split("\n").map((x) => x.trim()).filter((x) => x && !x.startsWith("#")));
  FEED_CACHE.set(url, { at: now, lines });
  return { ok: true, cached: false, lines };
}
__name(feedSet, "feedSet");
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
    const tmp = prev;
    prev = cur;
    cur = tmp;
  }
  return prev[n];
}
__name(levenshtein, "levenshtein");
async function rdapAgeDays(domain) {
  const r = await fetchText("https://rdap.org/domain/" + encodeURIComponent(domain), 6e3);
  if (!r.ok) return { ok: false, status: r.status, error: r.error || "http " + r.status };
  let j;
  try {
    j = JSON.parse(r.text);
  } catch (e) {
    return { ok: false, error: "bad json" };
  }
  const events = Array.isArray(j.events) ? j.events : [];
  const reg = events.find((e) => /registration/i.test(String(e.eventAction || "")));
  if (!reg || !reg.eventDate) return { ok: false, error: "no registration event" };
  const days = Math.floor((Date.now() - Date.parse(reg.eventDate)) / 864e5);
  return { ok: true, days, registered: reg.eventDate, registrar: Array.isArray(j.entities) ? "" : "" };
}
__name(rdapAgeDays, "rdapAgeDays");
var SCAN_FILE_CACHE_HOURS = 6;
async function teamCymruHash(hash) {
  const name = hash + ".malware.hash.cymru.com";
  const txt = await dohLookup(name, "TXT");
  const a = await dohLookup(name, "A");
  const known = (a.values || []).some((v) => String(v).startsWith("127.0.0.2"));
  if (!txt.ok) return { ok: false, error: txt.error || "dns fail" };
  const line = (txt.values || []).map((v) => String(v).replace(/"/g, "")).find(Boolean) || "";
  const parts = line.trim().split(/\s+/);
  const ts = Number(parts[0]);
  const days = Number(parts[1]);
  if (!known && !Number.isFinite(days)) return { ok: true, known: false };
  return { ok: true, known: true, lastSeen: Number.isFinite(ts) ? new Date(ts * 1e3).toISOString() : null, detections: Number.isFinite(days) ? days : null };
}
__name(teamCymruHash, "teamCymruHash");
async function fetchJson(url, opts, ms = 9e3) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    const text = await r.text();
    let j = null;
    try {
      j = JSON.parse(text);
    } catch (e) {
      j = null;
    }
    return { status: r.status, ok: r.ok, json: j, text };
  } catch (e) {
    return { status: 0, ok: false, json: null, text: "", error: String(e && e.name || e) };
  } finally {
    clearTimeout(t);
  }
}
__name(fetchJson, "fetchJson");
async function fetchB64(url, opts, ms = 3e4) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    const buf = await r.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return {
      status: r.status,
      ok: r.ok,
      b64: bytes.length ? btoa(bin) : "",
      bytes: bytes.length,
      contentType: r.headers.get("content-type") || "",
      text: r.ok ? "" : new TextDecoder().decode(bytes.slice(0, 400))
    };
  } catch (e) {
    return { status: 0, ok: false, b64: "", bytes: 0, contentType: "", text: "", error: String(e && e.name || e) };
  } finally {
    clearTimeout(t);
  }
}
__name(fetchB64, "fetchB64");
async function abuseIpdb(env, ip, st) {
  if (!env.ABUSEIPDB_API_KEY) return { ok: false, status: 0, data: null, reason: "no_key" };
  const key = "abuse:" + ip;
  const cached = await kvGet(env, key, st);
  if (cached) {
    try {
      return { ok: true, data: JSON.parse(cached), cached: true };
    } catch (e) {
    }
  }
  const r = await fetchJson("https://api.abuseipdb.com/api/v2/check?ipAddress=" + encodeURIComponent(ip) + "&maxAgeInDays=90", {
    headers: { Key: env.ABUSEIPDB_API_KEY, Accept: "application/json" }
  }, 12e3);
  const d = r.json && r.json.data;
  if (!r.ok || !d) return { ok: false, status: r.status, data: null, reason: r.text ? String(r.text).slice(0, 120) : "no_data" };
  const out = {
    ip: d.ipAddress || ip,
    score: typeof d.abuseConfidenceScore === "number" ? d.abuseConfidenceScore : null,
    reports: d.totalReports || 0,
    country: d.countryCode || null,
    isp: d.isp || null,
    domain: d.domain || null,
    usage: d.usageType || null,
    distinct_users: d.numDistinctUsers || 0,
    last_reported: d.lastReportedAt || null,
    whitelisted: !!d.isWhitelisted,
    verdict: d.abuseConfidenceScore >= 75 ? "\u062E\u0637\u0631" : d.abuseConfidenceScore >= 25 ? "\u0645\u0634\u0628\u0648\u0647" : "\u0646\u0636\u064A\u0641"
  };
  try {
    await kvPut(env, key, JSON.stringify(out), { expirationTtl: 21600 }, st);
  } catch (e) {
  }
  return { ok: true, data: out, cached: false };
}
__name(abuseIpdb, "abuseIpdb");
async function resolveIpv4(host) {
  const r = await fetchJson("https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(host) + "&type=A", {
    headers: { Accept: "application/dns-json" }
  }, 8e3);
  const answers = r.json && r.json.Answer || [];
  const a = answers.find((x) => x.type === 1 && /^[0-9.]+$/.test(String(x.data || "")));
  return a ? String(a.data) : null;
}
__name(resolveIpv4, "resolveIpv4");
function verdictFromHaReports(reports) {
  const rp = (reports || []).filter((x) => x && String(x.state || "").toUpperCase() === "SUCCESS" && x.verdict);
  if (!rp.length) return { verdict: "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641", detail: "\u0645\u0641\u064A\u0634 \u062A\u062D\u0644\u064A\u0644 \u0645\u0643\u062A\u0645\u0644 \u0644\u0644\u0628\u0635\u0645\u0629 \u0639\u0646\u062F\u0647\u0645", malicious: false, raw: null };
  const rank = { malicious: 3, suspicious: 2 };
  const best = rp.slice().sort((a, b) => (rank[String(b.verdict).toLowerCase()] || 1) - (rank[String(a.verdict).toLowerCase()] || 1))[0];
  const v = String(best.verdict || "").toLowerCase();
  const verdict = v === "malicious" ? "\u062E\u0628\u064A\u062B" : v === "suspicious" ? "\u0645\u0634\u0628\u0648\u0647" : "\u0646\u0638\u064A\u0641";
  const bits = [v];
  if (best.threat_score != null && Number.isFinite(Number(best.threat_score))) bits.push("threat score " + best.threat_score);
  if (best.av_detect != null && Number.isFinite(Number(best.av_detect))) bits.push(best.av_detect + " \u0645\u062D\u0631\u0643");
  if (best.vx_family) bits.push(String(best.vx_family).slice(0, 30));
  return { verdict, detail: bits.filter(Boolean).join(" \u2014 "), malicious: verdict === "\u062E\u0628\u064A\u062B", raw: v };
}
__name(verdictFromHaReports, "verdictFromHaReports");
async function hybridAnalysisHash(key, hash) {
  const r = await fetchJson("https://hybrid-analysis.com/api/v2/search/hash?hash=" + encodeURIComponent(hash), {
    method: "GET",
    headers: { "api-key": key, "User-Agent": "Falcon Sandbox", "Accept": "application/json" }
  });
  if (r.status === 404) return { ok: true, verdict: "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641", detail: "\u0627\u0644\u0628\u0635\u0645\u0629 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F\u0629 \u0639\u0646\u062F\u0647\u0645" };
  if (!r.ok) {
    const msg = r.json && (r.json.message || r.json.error && r.json.error.message) || "";
    return { ok: false, error: "http " + r.status + (msg ? ": " + String(msg).slice(0, 70) : "") };
  }
  const j = r.json;
  return { ok: true, ...verdictFromHaReports(j && j.reports) };
}
__name(hybridAnalysisHash, "hybridAnalysisHash");
async function metaDefenderHash(key, hash) {
  const r = await fetchJson("https://api.metadefender.com/v4/hash/" + encodeURIComponent(hash), {
    headers: { apikey: key }
  });
  if (r.status === 404) return { ok: true, verdict: "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641", detail: "\u0627\u0644\u0628\u0635\u0645\u0629 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F\u0629 \u0639\u0646\u062F\u0647\u0645" };
  if (!r.ok) return { ok: false, error: "http " + r.status };
  const sr = r.json && r.json.scan_results || {};
  const res = String(sr.scan_all_result_a || "");
  const detected = Number(sr.total_detected_avs);
  const total = Number(sr.total_avs);
  const malicious = /infected|malicious/i.test(res) || Number.isFinite(detected) && detected > 0;
  return {
    ok: true,
    verdict: malicious ? "\u062E\u0628\u064A\u062B" : res ? "\u0646\u0638\u064A\u0641" : "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641",
    detail: Number.isFinite(detected) && Number.isFinite(total) ? detected + " \u0645\u0646 " + total + " \u0645\u062D\u0631\u0643" : res || "\u0631\u062F \u0645\u0646 \u063A\u064A\u0631 \u0623\u0631\u0642\u0627\u0645",
    malicious
  };
}
__name(metaDefenderHash, "metaDefenderHash");
async function openTipHash(key, hash) {
  const r = await fetchJson("https://opentip.kaspersky.com/api/v1/search/hash?request=" + encodeURIComponent(hash), {
    headers: { "x-api-key": key, "Accept": "application/json" }
  });
  if (r.status === 404) return { ok: true, verdict: "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641", detail: "\u0627\u0644\u0628\u0635\u0645\u0629 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F\u0629 \u0639\u0646\u062F\u0647\u0645" };
  if (!r.ok) return { ok: false, error: "http " + r.status };
  const j = r.json || {};
  const zoneRaw = String(j.Zone || "");
  const zone = zoneRaw.toLowerCase();
  const statusRaw = String(j.FileGeneralInfo && j.FileGeneralInfo.FileStatus || "");
  const status = statusRaw.toLowerCase();
  let verdict = "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641";
  if (zone === "red" || status === "malware") verdict = "\u062E\u0628\u064A\u062B";
  else if (zone === "orange" || zone === "yellow" || status === "adware" || status === "riskware" || status === "suspicious") verdict = "\u0645\u0634\u0628\u0648\u0647";
  else if (zone === "green" || status === "clean") verdict = "\u0646\u0638\u064A\u0641";
  const bits = [];
  if (zoneRaw) bits.push("\u0645\u0646\u0637\u0642\u0629 " + zoneRaw);
  if (statusRaw) bits.push(statusRaw);
  return {
    ok: true,
    verdict,
    detail: bits.length ? bits.join(" \u2014 ") : "\u0631\u062F \u0645\u0646 \u063A\u064A\u0631 \u062A\u0635\u0646\u064A\u0641",
    malicious: verdict === "\u062E\u0628\u064A\u062B"
  };
}
__name(openTipHash, "openTipHash");
async function malwareBazaarHash(key, hash) {
  const r = await fetchJson("https://mb-api.abuse.ch/api/v1/", {
    method: "POST",
    headers: { "Auth-Key": key, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ query: "get_info", hash }).toString()
  }, 1e4);
  if (!r.ok) return { ok: false, error: "http " + r.status };
  const st = String(r.json && r.json.query_status || "");
  if (st === "hash_not_found") return { ok: true, verdict: "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641", detail: "\u0627\u0644\u0628\u0635\u0645\u0629 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F\u0629 \u0639\u0646\u062F\u0647\u0645" };
  if (st !== "ok") return { ok: false, error: st || "\u0631\u062F \u063A\u064A\u0631 \u0645\u062A\u0648\u0642\u0639" };
  const d = r.json.data && r.json.data[0] || {};
  return {
    ok: true,
    verdict: "\u062E\u0628\u064A\u062B",
    detail: [d.signature || d.file_type_mime || "\u0639\u064A\u0646\u0629 \u0645\u0633\u062C\u0644\u0629", d.first_seen ? "\u0623\u0648\u0644 \u0638\u0647\u0648\u0631 " + String(d.first_seen).slice(0, 10) : ""].filter(Boolean).join(" \u2014 "),
    malicious: true,
    tags: Array.isArray(d.tags) ? d.tags.slice(0, 5) : []
  };
}
__name(malwareBazaarHash, "malwareBazaarHash");
async function scanFileMulti(env, body, st) {
  const t0 = Date.now();
  const norm = /* @__PURE__ */ __name((v) => String(v || "").trim().toLowerCase(), "norm");
  const isHex = /* @__PURE__ */ __name((h, n) => new RegExp("^[a-f0-9]{" + n + "}$").test(h), "isHex");
  const given = {
    md5: norm(body && body.md5),
    sha1: norm(body && body.sha1),
    sha256: norm(body && body.sha256)
  };
  const any = norm(body && body.hash);
  const sha256 = isHex(given.sha256, 64) ? given.sha256 : isHex(any, 64) ? any : "";
  const sha1 = isHex(given.sha1, 40) ? given.sha1 : isHex(any, 40) ? any : "";
  const md5 = isHex(given.md5, 32) ? given.md5 : isHex(any, 32) ? any : "";
  const hash = sha256 || sha1 || md5 || norm(body && (body.hash || body.sha256 || body.sha1 || body.md5));
  const out = {
    ok: true,
    hash,
    hashes: { md5: md5 || null, sha1: sha1 || null, sha256: sha256 || null },
    verdict: "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641",
    engines: { total: 0, malicious: 0, flagged: 0 },
    detections: [],
    sources: [],
    file: { names: [], first_seen: null, last_seen: null, size: Number.isFinite(Number(body && body.size)) ? Number(body.size) : null, type: body && body.type || null, tags: [] },
    quota: { cached: false, cache_hours: SCAN_FILE_CACHE_HOURS },
    note: ""
  };
  if (!sha256 && !sha1 && !md5) {
    return { ...out, ok: false, error: { code: "bad_hash", message: "\u0644\u0627\u0632\u0645 \u0628\u0635\u0645\u0629 MD5 (32) \u0623\u0648 SHA-1 (40) \u0623\u0648 SHA-256 (64) \u0628\u0627\u0644\u0647\u064A\u0643\u0633." } };
  }
  const cacheKey = "scanfile:v24:" + hash + ":" + (md5 || "-") + ":" + (sha1 || "-");
  try {
    const hit = await kvGet(env, cacheKey, st);
    if (hit) {
      const c = JSON.parse(hit);
      c.quota = { ...c.quota || {}, cached: true, cache_hours: SCAN_FILE_CACHE_HOURS };
      return c;
    }
  } catch (e) {
  }
  const add = /* @__PURE__ */ __name((name, ok, verdict, detail, ms, note) => out.sources.push({ name, ok, verdict: verdict || null, detail: detail || null, ms: ms || 0, note: note || null }), "add");
  const notConfigured = /* @__PURE__ */ __name((name, envName) => add(name, false, "\u0645\u0634 \u0645\u062A\u0627\u062D", null, 0, "\u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0645\u0634 \u0645\u062A\u0638\u0628\u0637 (" + envName + ")"), "notConfigured");
  {
    const s0 = Date.now();
    try {
      const vt = await scanVirusTotalHash(env, hash, st);
      const eng = vt && vt.engines || {};
      if (vt && vt.ok) {
        add("virustotal", true, vt.verdict || null, (eng.flagged || 0) + " \u0645\u062D\u0631\u0643 \u0645\u0646 " + (eng.total || 0), Date.now() - s0, null);
        out.engines.total += Number(eng.total || 0);
        out.engines.malicious += Number(eng.malicious || 0);
        out.engines.flagged += Number(eng.flagged || 0);
        for (const d of vt.detections || []) out.detections.push({ engine: d.engine || d.category || "vt", result: d.result || "" });
        if (vt.names && vt.names.length) out.file.names = vt.names.slice(0, 10);
        if (vt.first_seen) out.file.first_seen = vt.first_seen;
        if (vt.last_seen) out.file.last_seen = vt.last_seen;
        if (vt.type_description && !out.file.type) out.file.type = vt.type_description;
        if (vt.tags && vt.tags.length) out.file.tags = vt.tags.slice(0, 10);
      } else {
        const msg = vt && vt.error && vt.error.message || "\u0645\u0631\u062F\u0651\u0634";
        add("virustotal", false, "\u0645\u0634 \u0645\u062A\u0627\u062D", null, Date.now() - s0, msg.slice(0, 90));
      }
    } catch (e) {
      add("virustotal", false, "\u0645\u0634 \u0645\u062A\u0627\u062D", null, Date.now() - s0, String(e && e.message || e).slice(0, 90));
    }
  }
  const mhrHash = md5 || (hash.length === 32 ? hash : "");
  if (!mhrHash) {
    add("team-cymru-mhr", true, "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641", null, 0, "\u0627\u0644\u0642\u0627\u064A\u0645\u0629 \u0628\u062A\u0634\u062A\u063A\u0644 \u0628\u0640MD5 \u0628\u0633 \u2014 \u0627\u0628\u0639\u062A md5 \u0641\u064A \u0627\u0644\u0637\u0644\u0628 \u0639\u0634\u0627\u0646 \u062A\u062A\u0633\u0623\u0644");
  } else {
    const s0 = Date.now();
    try {
      const tc = await teamCymruHash(mhrHash);
      if (tc.ok) {
        if (tc.known) {
          add("team-cymru-mhr", true, "\u062E\u0628\u064A\u062B", "\u0634\u0648\u0647\u062F \u0641\u064A " + (tc.detections || 0) + " \u064A\u0648\u0645 \u0645\u062D\u0631\u0643", Date.now() - s0, null);
          if (tc.lastSeen) out.file.last_seen = out.file.last_seen || tc.lastSeen;
        } else {
          add("team-cymru-mhr", true, "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641", "\u0627\u0644\u0628\u0635\u0645\u0629 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F\u0629 \u0641\u064A \u0627\u0644\u0642\u0627\u064A\u0645\u0629", Date.now() - s0, null);
        }
      } else {
        add("team-cymru-mhr", false, "\u0645\u0634 \u0645\u062A\u0627\u062D", null, Date.now() - s0, String(tc.error || "dns fail").slice(0, 90));
      }
    } catch (e) {
      add("team-cymru-mhr", false, "\u0645\u0634 \u0645\u062A\u0627\u062D", null, Date.now() - s0, String(e && e.message || e).slice(0, 90));
    }
  }
  if (!env.HYBRID_API_KEY) notConfigured("hybrid-analysis", "HYBRID_API_KEY");
  else {
    const s0 = Date.now();
    try {
      const r = await hybridAnalysisHash(env.HYBRID_API_KEY, hash);
      add("hybrid-analysis", r.ok, r.ok ? r.verdict : "\u0645\u0634 \u0645\u062A\u0627\u062D", r.ok ? r.detail : null, Date.now() - s0, r.ok ? null : String(r.error || "").slice(0, 90));
    } catch (e) {
      add("hybrid-analysis", false, "\u0645\u0634 \u0645\u062A\u0627\u062D", null, Date.now() - s0, String(e && e.message || e).slice(0, 90));
    }
  }
  if (!env.METADEFENDER_API_KEY) notConfigured("metadefender", "METADEFENDER_API_KEY");
  else {
    const s0 = Date.now();
    try {
      const r = await metaDefenderHash(env.METADEFENDER_API_KEY, hash);
      add("metadefender", r.ok, r.ok ? r.verdict : "\u0645\u0634 \u0645\u062A\u0627\u062D", r.ok ? r.detail : null, Date.now() - s0, r.ok ? null : String(r.error || "").slice(0, 90));
    } catch (e) {
      add("metadefender", false, "\u0645\u0634 \u0645\u062A\u0627\u062D", null, Date.now() - s0, String(e && e.message || e).slice(0, 90));
    }
  }
  if (!env.OPENTIP_API_KEY) notConfigured("kaspersky-opentip", "OPENTIP_API_KEY");
  else {
    const s0 = Date.now();
    try {
      const r = await openTipHash(env.OPENTIP_API_KEY, hash);
      add("kaspersky-opentip", r.ok, r.ok ? r.verdict : "\u0645\u0634 \u0645\u062A\u0627\u062D", r.ok ? r.detail : null, Date.now() - s0, r.ok ? null : String(r.error || "").slice(0, 90));
    } catch (e) {
      add("kaspersky-opentip", false, "\u0645\u0634 \u0645\u062A\u0627\u062D", null, Date.now() - s0, String(e && e.message || e).slice(0, 90));
    }
  }
  if (!env.ABUSE_CH_AUTH_KEY) notConfigured("malwarebazaar", "ABUSE_CH_AUTH_KEY");
  else {
    const s0 = Date.now();
    try {
      const r = await malwareBazaarHash(env.ABUSE_CH_AUTH_KEY, hash);
      add("malwarebazaar", r.ok, r.ok ? r.verdict : "\u0645\u0634 \u0645\u062A\u0627\u062D", r.ok ? r.detail : null, Date.now() - s0, r.ok ? null : String(r.error || "").slice(0, 90));
      if (r.ok && r.tags && r.tags.length) out.file.tags = [.../* @__PURE__ */ new Set([...out.file.tags || [], ...r.tags])].slice(0, 10);
    } catch (e) {
      add("malwarebazaar", false, "\u0645\u0634 \u0645\u062A\u0627\u062D", null, Date.now() - s0, String(e && e.message || e).slice(0, 90));
    }
  }
  const flagged = out.engines.flagged || out.sources.some((x) => x.ok && x.verdict === "\u062E\u0628\u064A\u062B");
  const suspicious = out.sources.some((x) => x.ok && x.verdict === "\u0645\u0634\u0628\u0648\u0647");
  const answered = out.sources.filter((s) => s.ok).length;
  if (flagged > 0) out.verdict = "\u062E\u0628\u064A\u062B";
  else if (suspicious) out.verdict = "\u0645\u0634\u0628\u0648\u0647";
  else if (out.engines.total > 0 && answered > 0) out.verdict = "\u0646\u0638\u064A\u0641";
  else out.verdict = "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641";
  out.note = flagged > 0 ? "\u0627\u0644\u062D\u0643\u0645 \u0645\u0646 \u0627\u0644\u0645\u062D\u0631\u0643\u0627\u062A \u0627\u0644\u0644\u064A \u0643\u0634\u0641\u062A \u0627\u0644\u0645\u0644\u0641\u060C \u0645\u0634 \u0645\u0646 \u0623\u064A \u062A\u062D\u0644\u064A\u0644 \u0645\u062D\u0644\u064A." : suspicious ? "\u0645\u0641\u064A\u0634 \u0645\u062D\u0631\u0643 \u0643\u0634\u0641 \u0627\u0644\u0645\u0644\u0641\u060C \u0628\u0633 \u0641\u064A\u0647 \u0645\u0635\u062F\u0631 \u0634\u0627\u064A\u0641\u0647 \u0645\u0634\u0628\u0648\u0647 \u2014 \u0634\u0648\u0641 \u0627\u0644\u062A\u0641\u0627\u0635\u064A\u0644 \u062A\u062D\u062A." : out.engines.total > 0 ? "\u0645\u0641\u064A\u0634 \u0645\u062D\u0631\u0643 \u0643\u0634\u0641 \u0627\u0644\u0645\u0644\u0641 \u0644\u062D\u062F \u062F\u0644\u0648\u0642\u062A\u064A \u2014 \u062F\u0647 \u0645\u0634 \u062F\u0644\u064A\u0644 \u0625\u0646\u0647 \u0622\u0645\u0646." : "\u0645\u0641\u064A\u0634 \u0645\u0635\u062F\u0631 \u0639\u0631\u0641 \u0627\u0644\u0628\u0635\u0645\u0629 \u062F\u064A.";
  out.quota.ms = Date.now() - t0;
  try {
    await kvPut(env, cacheKey, JSON.stringify(out), { expirationTtl: SCAN_FILE_CACHE_HOURS * 3600 }, st);
  } catch (e) {
  }
  return out;
}
__name(scanFileMulti, "scanFileMulti");
var LOOKUP_CACHE_HOURS = 6;
var IPAPI_PER_MINUTE = 45;
var HOSTING_HINTS = [
  [/cloudflare/i, "Cloudflare"],
  [/github/i, "GitHub Pages"],
  [/amazon|aws|ec2/i, "AWS"],
  [/google|gcp/i, "Google Cloud"],
  [/microsoft|azure/i, "Azure"],
  [/digitalocean/i, "DigitalOcean"],
  [/linode|akamai/i, "Akamai / Linode"],
  [/hetzner/i, "Hetzner"],
  [/ovh/i, "OVH"],
  [/contabo/i, "Contabo"],
  [/oracle/i, "Oracle Cloud"],
  [/vultr|choopa/i, "Vultr"],
  [/hostinger/i, "Hostinger"],
  [/godaddy/i, "GoDaddy"],
  [/namecheap/i, "Namecheap"],
  [/vercel/i, "Vercel"],
  [/netlify/i, "Netlify"],
  [/fastly/i, "Fastly"],
  [/alibaba|aliyun/i, "Alibaba Cloud"],
  [/tencent/i, "Tencent Cloud"],
  [/starlink|spacex/i, "Starlink"],
  [/etisalat|orange|vodafone|telecom|te-data|link\.net|we\.eg/i, "\u0645\u0632\u0648\u062F \u0625\u0646\u062A\u0631\u0646\u062A \u0645\u062D\u0644\u064A"],
  [/israel|bezeq|hotnet/i, "\u0645\u0632\u0648\u062F \u0625\u0646\u062A\u0631\u0646\u062A \u0645\u062D\u0644\u064A"]
];
function hostingLabel({ org, isp, asname, country }) {
  const hay = [org, isp, asname].filter(Boolean).join(" ");
  for (const [rx, label] of HOSTING_HINTS) if (rx.test(hay)) return label;
  if (org) return org;
  if (isp) return isp;
  if (asname) return asname;
  return country ? "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641 (\u063A\u0627\u0644\u0628\u064B\u0627 \u0627\u0633\u062A\u0636\u0627\u0641\u0629 \u0641\u064A " + country + ")" : "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641";
}
__name(hostingLabel, "hostingLabel");
async function dohLookup(name, type) {
  const r = await fetchText("https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(name) + "&type=" + type + "&ct=application/dns-json", 7e3, { "Accept": "application/dns-json" });
  if (!r.ok) return { ok: false, error: r.error || "http " + r.status, values: [] };
  let j = null;
  try {
    j = JSON.parse(r.text);
  } catch (e) {
    return { ok: false, error: "bad json", values: [] };
  }
  const ans = Array.isArray(j.Answer) ? j.Answer : [];
  const values = ans.filter((a) => a && a.data).map((a) => String(a.data));
  return { ok: true, values };
}
__name(dohLookup, "dohLookup");
function arDigits(n) {
  return String(n).replace(/[0-9]/g, (d) => "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669"[Number(d)]);
}
__name(arDigits, "arDigits");
function ageText(days) {
  if (!Number.isFinite(days) || days < 0) return null;
  if (days < 1) return "\u0623\u0642\u0644 \u0645\u0646 \u064A\u0648\u0645";
  const years = Math.floor(days / 365);
  const months = Math.floor(days % 365 / 30);
  const rest = days % 30;
  const parts = [];
  if (years === 1) parts.push("\u0633\u0646\u0629");
  else if (years === 2) parts.push("\u0633\u0646\u062A\u064A\u0646");
  else if (years > 2) parts.push(arDigits(years) + " \u0633\u0646\u064A\u0646");
  if (months === 1) parts.push("\u0634\u0647\u0631");
  else if (months === 2) parts.push("\u0634\u0647\u0631\u064A\u0646");
  else if (months > 2) parts.push(arDigits(months) + " \u0634\u0647\u0648\u0631");
  if (!years && rest > 0) parts.push(arDigits(rest) + " \u064A\u0648\u0645");
  if (!parts.length) parts.push(arDigits(days) + " \u064A\u0648\u0645");
  return parts.join(" \u0648");
}
__name(ageText, "ageText");
function daysBetween(fromIso, toMs = Date.now()) {
  const t = Date.parse(String(fromIso || ""));
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((toMs - t) / 864e5));
}
__name(daysBetween, "daysBetween");
async function rdapIpLookup(ip) {
  const r = await fetchText("https://rdap.org/ip/" + encodeURIComponent(ip), 9e3, { "Accept": "application/rdap+json" });
  if (!r.ok) return { ok: false, error: r.error || "http " + r.status };
  let j = null;
  try {
    j = JSON.parse(r.text);
  } catch (e) {
    return { ok: false, error: "bad json" };
  }
  let created = null;
  for (const e of Array.isArray(j.events) ? j.events : []) {
    const a = String(e.eventAction || "").toLowerCase();
    if (a === "registration" && e.eventDate) created = e.eventDate;
  }
  return { ok: true, created, handle: j.handle || null, name: j.name || null };
}
__name(rdapIpLookup, "rdapIpLookup");
async function rdapDomainLookup(domain) {
  const r = await fetchText("https://rdap.org/domain/" + encodeURIComponent(domain), 9e3, { "Accept": "application/rdap+json" });
  if (!r.ok) return { ok: false, error: r.error || "http " + r.status };
  let j = null;
  try {
    j = JSON.parse(r.text);
  } catch (e) {
    return { ok: false, error: "bad json" };
  }
  const ev = {};
  for (const e of Array.isArray(j.events) ? j.events : []) {
    const a = String(e.eventAction || "").toLowerCase();
    if (a === "registration") ev.created = e.eventDate || null;
    else if (a === "expiration") ev.expires = e.eventDate || null;
    else if (a === "last changed" || a === "last update of rdap database") ev.updated = ev.updated || e.eventDate || null;
  }
  let registrar = null;
  const ents = Array.isArray(j.entities) ? j.entities : [];
  for (const en of ents) {
    const roles = Array.isArray(en.roles) ? en.roles : [];
    if (roles.includes("registrar")) {
      const v = en.vcardArray && en.vcardArray[1] || [];
      for (const item of v) if (Array.isArray(item) && item[0] === "fn" && item[3]) registrar = String(item[3]);
      if (!registrar && en.handle) registrar = String(en.handle);
      break;
    }
  }
  return { ok: true, registrar, created: ev.created || null, expires: ev.expires || null, updated: ev.updated || null };
}
__name(rdapDomainLookup, "rdapDomainLookup");
async function ipApiLookup(ip) {
  const fields = "status,message,country,countryCode,regionName,city,isp,org,as,asname,hosting,query";
  const r = await fetchText("http://ip-api.com/json/" + encodeURIComponent(ip) + "?fields=" + fields, 8e3);
  if (!r.ok) return { ok: false, error: r.error || "http " + r.status };
  let j = null;
  try {
    j = JSON.parse(r.text);
  } catch (e) {
    return { ok: false, error: "bad json" };
  }
  if (j.status !== "success") return { ok: false, error: String(j.message || "fail") };
  return { ok: true, raw: j };
}
__name(ipApiLookup, "ipApiLookup");
async function certLookup(domain) {
  const cs = await fetchText("https://api.certspotter.com/v1/issuances?domain=" + encodeURIComponent(domain) + "&include_subdomains=false&expand=issuer&expand=dns_names", 8e3, { "Accept": "application/json" });
  if (cs.ok) {
    let arr = null;
    try {
      arr = JSON.parse(cs.text);
    } catch (e) {
      arr = null;
    }
    if (Array.isArray(arr) && arr.length) {
      const best = arr.reduce((a, b) => String(b.not_after || "") > String(a.not_after || "") ? b : a, arr[0]);
      const iss = best.issuer || {};
      return { ok: true, issuer: iss.name || iss.friendly_name || null, subject: (best.dns_names || [])[0] || null, valid_from: best.not_before || null, valid_to: best.not_after || null };
    }
  }
  return certLookupCrtSh(domain);
}
__name(certLookup, "certLookup");
async function certLookupCrtSh(domain) {
  const r = await fetchText("https://crt.sh/?q=" + encodeURIComponent(domain) + "&output=json&exclude=expired&deduplicate=Y", 9e3);
  if (!r.ok) return { ok: false, error: r.error || "http " + r.status };
  let arr = null;
  try {
    arr = JSON.parse(r.text);
  } catch (e) {
    return { ok: false, error: "bad json" };
  }
  if (!Array.isArray(arr) || !arr.length) return { ok: false, error: "\u0645\u0641\u064A\u0634 \u0634\u0647\u0627\u062F\u0627\u062A \u0645\u0633\u062C\u0644\u0629" };
  const best = arr.reduce((a, b) => String(b.not_after || "") > String(a.not_after || "") ? b : a, arr[0]);
  return { ok: true, issuer: best.issuer_name || null, subject: best.common_name || null, valid_from: best.not_before || null, valid_to: best.not_after || null };
}
__name(certLookupCrtSh, "certLookupCrtSh");
async function httpProbe(startUrl) {
  const redirects = [];
  let url = startUrl;
  let res = null;
  for (let i = 0; i < 6; i++) {
    let r;
    try {
      r = await fetch(url, { method: "GET", redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 (compatible; aql-lookup/1.0)" } });
    } catch (e) {
      return { ok: false, error: String(e && e.message || e).slice(0, 120), redirects, final_url: url };
    }
    res = r;
    const loc = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && loc && i < 5) {
      redirects.push({ from: url, to: loc, status: r.status });
      try {
        url = new URL(loc, url).toString();
      } catch (e) {
        break;
      }
      continue;
    }
    break;
  }
  return {
    ok: true,
    status: res ? res.status : 0,
    server: res && res.headers.get("server") || null,
    final_url: url,
    redirects,
    tls_version: null
  };
}
__name(httpProbe, "httpProbe");
async function lookupDomain(env, rawUrl, st, fresh = false) {
  const out = {
    ok: true,
    domain: null,
    ip: null,
    ipv6: null,
    asn: null,
    org: null,
    isp: null,
    hosting: null,
    country: null,
    country_code: null,
    city: null,
    dns: { a: [], aaaa: [], mx: [], ns: [], txt_count: 0 },
    whois: { registrar: null, created: null, expires: null, updated: null },
    http: { status: null, server: null, final_url: null, redirects: [], tls_version: null },
    cert: { issuer: null, subject: null, valid_from: null, valid_to: null },
    age: { domain_days: null, domain_text: null, hosting_days: null, hosting_text: null, cert_days_left: null, cert_text: null },
    sources: [],
    quota: { cached: false, cache_hours: LOOKUP_CACHE_HOURS, ip_api_per_minute: IPAPI_PER_MINUTE }
  };
  let u = null;
  try {
    u = new URL(String(rawUrl || ""));
  } catch (e) {
    u = null;
  }
  if (!u || !/^https?:$/.test(u.protocol)) {
    return { ok: false, error: { message: "\u0627\u0644\u0631\u0627\u0628\u0637 \u0645\u0634 \u0635\u0627\u0644\u062D \u2014 \u0644\u0627\u0632\u0645 \u064A\u0628\u062F\u0623 \u0628\u0640http \u0623\u0648 https" } };
  }
  const host = u.hostname.toLowerCase();
  const labels = host.split(".");
  const domain = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ? host : labels.slice(-2).join(".");
  out.domain = domain;
  const cacheKey = "lookup:" + domain;
  try {
    const hit = fresh ? null : await kvGet(env, cacheKey, st);
    if (hit) {
      const parsed = JSON.parse(hit);
      parsed.quota = { ...parsed.quota || {}, cached: true, cache_hours: LOOKUP_CACHE_HOURS };
      return parsed;
    }
  } catch (e) {
  }
  const t0 = Date.now();
  const timed = /* @__PURE__ */ __name(async (name, fn) => {
    const s0 = Date.now();
    try {
      const r = await fn();
      out.sources.push({ name, ok: !!r.ok, ms: Date.now() - s0, note: r.ok ? r.note || "\u0631\u062F" : String(r.error || "\u0645\u0631\u062F\u0651\u0634").slice(0, 90) });
      return r;
    } catch (e) {
      out.sources.push({ name, ok: false, ms: Date.now() - s0, note: String(e && e.message || e).slice(0, 90) });
      return { ok: false };
    }
  }, "timed");
  const [aRes, aaaaRes, mxRes, nsRes, txtRes, rdapRes, httpRes] = await Promise.all([
    timed("cloudflare-doh-A", () => dohLookup(domain, "A")),
    timed("cloudflare-doh-AAAA", () => dohLookup(domain, "AAAA")),
    timed("cloudflare-doh-MX", () => dohLookup(domain, "MX")),
    timed("cloudflare-doh-NS", () => dohLookup(domain, "NS")),
    timed("cloudflare-doh-TXT", () => dohLookup(domain, "TXT")),
    timed("rdap.org", () => rdapDomainLookup(domain)),
    timed("http", () => httpProbe(u.toString()))
  ]);
  out.dns.a = (aRes.values || []).filter((x) => /^\d{1,3}(\.\d{1,3}){3}$/.test(x));
  out.dns.aaaa = (aaaaRes.values || []).filter((x) => x.includes(":"));
  out.dns.mx = (mxRes.values || []).map((x) => String(x).replace(/\.$/, ""));
  out.dns.ns = (nsRes.values || []).map((x) => String(x).replace(/\.$/, ""));
  out.dns.txt_count = (txtRes.values || []).length;
  out.ip = out.dns.a[0] || null;
  out.ipv6 = out.dns.aaaa[0] || null;
  if (rdapRes.ok) {
    out.whois = { registrar: rdapRes.registrar || null, created: rdapRes.created || null, expires: rdapRes.expires || null, updated: rdapRes.updated || null };
  }
  if (httpRes.ok) {
    out.http = { status: httpRes.status || null, server: httpRes.server || null, final_url: httpRes.final_url || null, redirects: httpRes.redirects || [], tls_version: httpRes.tls_version || null };
  }
  if (out.ip) {
    const minute = (/* @__PURE__ */ new Date()).toISOString().slice(0, 16);
    const q = await hotBump(env, "q:ipapi:" + minute, IPAPI_PER_MINUTE, 300, st);
    out.quota.ip_api_used = q && q.count || null;
    if (!q || q.ok !== false) {
      const ipRes = await timed("ip-api.com", () => ipApiLookup(out.ip));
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
      out.sources.push({ name: "ip-api.com", ok: false, ms: 0, note: "\u0648\u0635\u0644\u0646\u0627 \u062D\u062F \u0664\u0665 \u0637\u0644\u0628 \u0641\u064A \u0627\u0644\u062F\u0642\u064A\u0642\u0629 \u2014 \u062C\u0631\u0651\u0628 \u0628\u0639\u062F \u0634\u0648\u064A\u0629" });
    }
  }
  if (out.whois && out.whois.created) {
    out.age.domain_days = daysBetween(out.whois.created);
    out.age.domain_text = ageText(out.age.domain_days);
  }
  const [ipRdap, certRes] = await Promise.all([
    out.ip ? timed("rdap.org-ip", () => rdapIpLookup(out.ip)) : Promise.resolve({ ok: false }),
    timed("certspotter/crt.sh", () => certLookup(domain))
  ]);
  if (ipRdap && ipRdap.ok && ipRdap.created) {
    out.age.hosting_days = daysBetween(ipRdap.created);
    out.age.hosting_text = ageText(out.age.hosting_days) || null;
    out.age.hosting_since = ipRdap.created;
  }
  if (out.age.hosting_days === null) out.age.hosting_text = "\u0645\u0634 \u0645\u062A\u0627\u062D";
  if (certRes.ok) {
    out.cert = { issuer: certRes.issuer || null, subject: certRes.subject || null, valid_from: certRes.valid_from || null, valid_to: certRes.valid_to || null };
    const endMs = Date.parse(String(certRes.valid_to || ""));
    if (Number.isFinite(endMs)) {
      out.age.cert_days_left = Math.max(0, Math.floor((endMs - Date.now()) / 864e5));
      out.age.cert_text = "\u0641\u0627\u0636\u0644 " + ageText(out.age.cert_days_left);
      if (out.age.cert_days_left === 0) out.age.cert_text = "\u062E\u0644\u0635\u0627\u0646 \u0623\u0648 \u0628\u064A\u062E\u0644\u0635 \u0627\u0644\u0646\u0647\u0627\u0631\u062F\u0629";
    }
  }
  if (!out.hosting) out.hosting = hostingLabel({ org: out.org, isp: out.isp, country: out.country });
  out.quota.ms = Date.now() - t0;
  try {
    await kvPut(env, cacheKey, JSON.stringify(out), { expirationTtl: LOOKUP_CACHE_HOURS * 3600 }, st);
  } catch (e) {
  }
  return out;
}
__name(lookupDomain, "lookupDomain");
async function urlscanLookup(domain, apiKey) {
  const r = await fetchText("https://urlscan.io/api/v1/search/?q=" + encodeURIComponent("domain:" + domain) + "&size=100", 8e3, apiKey ? { "api-key": apiKey } : null);
  if (!r.ok) return { ok: false, error: r.error || "http " + r.status };
  let j;
  try {
    j = JSON.parse(r.text);
  } catch (e) {
    return { ok: false, error: "bad json" };
  }
  const results = Array.isArray(j.results) ? j.results : [];
  const malicious = results.filter((x) => x && x.verdicts && (x.verdicts.overall && x.verdicts.overall.malicious || x.verdicts.urlscan && x.verdicts.urlscan.malicious));
  const last = results.map((x) => x.task && x.task.time).filter(Boolean).sort().pop() || null;
  return { ok: true, total: j.total || results.length, scanned: results.length, malicious: malicious.length, lastScan: last };
}
__name(urlscanLookup, "urlscanLookup");
var BRAND_DOMAINS = {
  google: ["google.com", "google.co.uk", "google.de", "google.fr", "google.eg", "google.es", "google.it", "google.ca", "google.com.au", "googleapis.com", "googleusercontent.com", "gstatic.com", "youtube.com", "youtu.be", "goo.gl", "withgoogle.com", "android.com"],
  paypal: ["paypal.com", "paypal.me", "paypalobjects.com", "paypal.co.uk", "paypal.de"],
  microsoft: ["microsoft.com", "live.com", "office.com", "office365.com", "outlook.com", "hotmail.com", "msn.com", "bing.com", "windows.com", "azure.com", "sharepoint.com", "microsoftonline.com", "microsoftstore.com", "skype.com", "xbox.com"],
  apple: ["apple.com", "icloud.com", "apple.co", "me.com", "appstore.com"],
  facebook: ["facebook.com", "fb.com", "fbcdn.net", "messenger.com", "facebook.net"],
  whatsapp: ["whatsapp.com", "whatsapp.net"],
  instagram: ["instagram.com", "cdninstagram.com"],
  amazon: ["amazon.com", "amazon.co.uk", "amazon.de", "amazon.eg", "amazon.ae", "amazon.sa", "amazonaws.com", "media-amazon.com", "amzn.to", "audible.com"],
  netflix: ["netflix.com", "nflxvideo.net", "nflximg.net"],
  linkedin: ["linkedin.com", "licdn.com"],
  twitter: ["twitter.com", "x.com", "t.co", "twimg.com"],
  youtube: ["youtube.com", "youtu.be", "ytimg.com"],
  telegram: ["telegram.org", "t.me", "telegram.me", "telesco.pe"],
  tiktok: ["tiktok.com", "tiktokcdn.com", "musical.ly"],
  binance: ["binance.com", "binance.us", "bnbstatic.com"],
  coinbase: ["coinbase.com", "coinbase.co.uk"],
  stripe: ["stripe.com", "stripe.network"],
  dropbox: ["dropbox.com", "dropboxstatic.com", "dropboxusercontent.com"],
  vodafone: ["vodafone.com", "vodafone.com.eg", "vodafone.co.uk"],
  etisalat: ["etisalat.ae", "etisalat.eg"],
  instapay: ["instapay.today", "instapay.com.eg"],
  fawry: ["fawry.com"],
  nbe: ["nbe.com.eg"],
  banquemisr: ["banquemisr.com"],
  dhl: ["dhl.com", "dhl.de", "dhlparcel.com"],
  aramex: ["aramex.com"],
  steam: ["steampowered.com", "steamcommunity.com", "valvesoftware.com"]
};
function isOfficialHost(host) {
  const h = String(host || "").toLowerCase().replace(/\.$/, "");
  for (const list of Object.values(BRAND_DOMAINS)) {
    for (const d of list) {
      if (h === d || h.endsWith("." + d)) return true;
    }
  }
  return false;
}
__name(isOfficialHost, "isOfficialHost");
async function scanUrl(rawUrl, env = null) {
  const out = { url: rawUrl, verdict: "unknown", score: 0, reasons: [], sources: {} };
  let u;
  try {
    u = new URL(rawUrl);
  } catch (e) {
    out.reasons.push({ id: "invalid_url", weight: 0, detail: "\u0627\u0644\u0631\u0627\u0628\u0637 \u0645\u0634 \u0635\u0627\u0644\u062D" });
    out.verdict = "invalid";
    return out;
  }
  if (!/^https?:$/.test(u.protocol)) {
    out.reasons.push({ id: "bad_scheme", weight: 30, detail: "\u0627\u0644\u0645\u062E\u0637\u0637 \u0645\u0634 http/https: " + u.protocol });
  }
  const host = u.hostname.toLowerCase();
  const labels = host.split(".");
  const domain = labels.slice(-2).join(".");
  const add = /* @__PURE__ */ __name((id, weight, detail) => {
    out.reasons.push({ id, weight, detail });
    out.score += weight;
  }, "add");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) {
    add("ip_literal_host", 30, "\u0627\u0644\u0645\u0636\u064A\u0641 \u0639\u0646\u0648\u0627\u0646 IP \u0645\u0634 \u0627\u0633\u0645 \u062F\u0648\u0645\u064A\u0646");
  }
  if (host.includes("xn--")) add("punycode_host", 35, "\u0627\u0644\u062F\u0648\u0645\u064A\u0646 \u0645\u0643\u062A\u0648\u0628 \u0628\u062A\u0631\u0645\u064A\u0632 punycode (\u062D\u0631\u0648\u0641 \u0645\u0634 \u0644\u0627\u062A\u064A\u0646\u064A\u0629 \u0645\u062A\u062E\u0641\u064A\u0629)");
  if (u.username || u.password) add("credentials_in_url", 40, "\u0627\u0644\u0631\u0627\u0628\u0637 \u0641\u064A\u0647 \u0627\u0633\u0645 \u0645\u0633\u062A\u062E\u062F\u0645/\u0628\u0627\u0633\u0648\u0631\u062F \u062C\u0648\u0627\u0647");
  if (u.port && !["", "80", "443"].includes(u.port)) add("odd_port", 20, "\u0628\u0648\u0631\u062A \u063A\u064A\u0631 \u0645\u0639\u062A\u0627\u062F: " + u.port);
  if (labels.length >= 5) add("many_subdomains", 15, "\u0639\u062F\u062F \u0623\u062C\u0632\u0627\u0621 \u0627\u0644\u0645\u0636\u064A\u0641 " + labels.length);
  const tld = "." + labels[labels.length - 1];
  if (SUSPICIOUS_TLDS.includes(tld)) add("suspicious_tld", 25, "\u0627\u0645\u062A\u062F\u0627\u062F \u0645\u0634\u0628\u0648\u0647: " + tld);
  if (SHORTENERS.includes(domain)) add("url_shortener", 10, "\u062E\u062F\u0645\u0629 \u0627\u062E\u062A\u0635\u0627\u0631 \u0631\u0648\u0627\u0628\u0637 \u062A\u062E\u0641\u064A \u0627\u0644\u0648\u062C\u0647\u0629: " + domain);
  const official = isOfficialHost(host);
  if (official) {
    out.reasons.push({ id: "official_brand_domain", weight: 0, detail: "\u0627\u0644\u0645\u0636\u064A\u0641 \u062F\u0648\u0645\u064A\u0646 \u0631\u0633\u0645\u064A \u0644\u0628\u0631\u0627\u0646\u062F \u0645\u0639\u0631\u0648\u0641: " + host });
  }
  const nameOnly = labels[labels.length - 2] || "";
  const deleet = /* @__PURE__ */ __name((x) => x.replace(/1/g, "l").replace(/0/g, "o").replace(/3/g, "e").replace(/5/g, "s").replace(/\$/g, "s").replace(/@/g, "a"), "deleet");
  const tokens = nameOnly.split(/[-_.]+/).filter(Boolean);
  let brandHit = "";
  for (const b of official ? [] : BRANDS) {
    if (nameOnly === b) {
      brandHit = "";
      break;
    }
    for (const tok of tokens) {
      const norm = deleet(tok);
      if (norm === b) {
        brandHit = b + "|exact_token";
        break;
      }
      if (norm.length >= 4) {
        const d = levenshtein(norm, b);
        if (d > 0 && d <= 2 && Math.abs(norm.length - b.length) <= 2) {
          brandHit = b + "|typo";
          break;
        }
      }
      if (norm.length > b.length + 1 && norm.includes(b)) {
        brandHit = b + "|contains";
        break;
      }
    }
    if (brandHit) break;
  }
  if (brandHit) {
    const parts = brandHit.split("|");
    add("brand_impersonation", parts[1] === "exact_token" ? 30 : 35, "\u0627\u0644\u062F\u0648\u0645\u064A\u0646 " + domain + " \u0628\u064A\u0633\u062A\u062E\u062F\u0645 \u0627\u0633\u0645 " + parts[0] + " (" + parts[1] + ")");
  }
  const path = u.pathname + u.search;
  if (path.length > 60 && /[A-Za-z0-9]{20,}/.test(path)) add("long_random_path", 10, "\u0645\u0633\u0627\u0631 \u0637\u0648\u064A\u0644 \u0639\u0634\u0648\u0627\u0626\u064A (" + path.length + " \u062D\u0631\u0641)");
  const feed = await feedSet("https://openphish.com/feed.txt", 10 * 60 * 1e3);
  if (feed.ok) {
    const normalized = (rawUrl || "").trim();
    const hit = feed.lines.has(normalized) || feed.lines.has(normalized.replace(/\/$/, "")) || [...feed.lines].some((x) => x === normalized || x.replace(/\/$/, "") === normalized.replace(/\/$/, ""));
    out.sources.openphish = { ok: true, entries: feed.lines.size, cached: feed.cached, hit };
    if (hit) add("feed_hit_openphish", 60, "\u0627\u0644\u0631\u0627\u0628\u0637 \u0645\u0648\u062C\u0648\u062F \u0641\u064A \u0642\u0627\u064A\u0645\u0629 OpenPhish \u0627\u0644\u062D\u064A\u0629");
  } else {
    out.sources.openphish = { ok: false, error: feed.error || "http " + feed.status };
  }
  if (labels.length >= 2) {
    const us = await urlscanLookup(domain, String(env && env.URLSCAN_API_KEY || "").trim());
    out.sources.urlscan = us;
    if (us.ok && us.malicious > 0) add("urlscan_malicious", 45, "urlscan.io \u0639\u0646\u062F\u0647 " + us.malicious + " \u0633\u0643\u0627\u0646 \u0645\u0635\u0646\u0651\u0641 \u062E\u0628\u064A\u062B \u0644\u0644\u062F\u0648\u0645\u064A\u0646 \u062F\u0647");
    else if (us.ok && us.scanned === 0) out.reasons.push({ id: "urlscan_no_scans", weight: 0, detail: "\u0645\u0641\u064A\u0634 \u0633\u0643\u0627\u0646\u0627\u062A \u0633\u0627\u0628\u0642\u0629 \u0639\u0644\u0649 urlscan \u0644\u0644\u062F\u0648\u0645\u064A\u0646" });
  }
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && labels.length >= 2) {
    let age = { ok: false, error: "unavailable" };
    try {
      age = await rdapAgeDays(domain);
    } catch (e) {
      age = { ok: false, error: String(e && e.message || e).slice(0, 80) };
    }
    if (age.ok) {
      out.sources.rdap = { ok: true, domain, ageDays: age.days, registered: age.registered };
      if (age.days <= 30) add("new_domain", 40, "\u0627\u0644\u062F\u0648\u0645\u064A\u0646 \u0645\u062A\u0633\u062C\u0644 \u0645\u0646 " + age.days + " \u064A\u0648\u0645 \u0628\u0633");
      else if (age.days <= 90) add("young_domain", 15, "\u0627\u0644\u062F\u0648\u0645\u064A\u0646 \u0639\u0645\u0631\u0647 " + age.days + " \u064A\u0648\u0645");
    } else {
      out.sources.rdap = { ok: false, domain, error: age.error || "unavailable" };
    }
  }
  if (env && env.ABUSEIPDB_API_KEY && !/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    try {
      const ip = await resolveIpv4(domain);
      if (ip) {
        const rep = await abuseIpdb(env, ip, null);
        if (rep.ok) {
          out.sources.abuseipdb = { ok: true, ip, ...rep.data };
          if (rep.data.score >= 75) add("ip_reputation_bad", 35, "\u0627\u0644\u0640IP \u0628\u062A\u0627\u0639 \u0627\u0644\u062F\u0648\u0645\u064A\u0646 (" + ip + ") \u0639\u0644\u064A\u0647 " + rep.data.reports + " \u062A\u0642\u0631\u064A\u0631 \u0625\u0633\u0627\u0621\u0629 \u0648\u062F\u0631\u062C\u0629 \u062B\u0642\u0629 " + rep.data.score + "\u066A");
          else if (rep.data.score >= 25) out.reasons.push({ id: "ip_reputation_mid", weight: 10, detail: "\u0633\u0645\u0639\u0629 \u0627\u0644\u0640IP (" + ip + ") \u0645\u062A\u0648\u0633\u0637\u0629: \u062F\u0631\u062C\u0629 " + rep.data.score + "\u066A \u0648" + rep.data.reports + " \u062A\u0642\u0631\u064A\u0631" });
        } else {
          out.sources.abuseipdb = { ok: false, ip, error: rep.reason || "unavailable" };
        }
      } else {
        out.sources.abuseipdb = { ok: false, error: "\u0645\u0634 \u0644\u0627\u0642\u064A IP \u0644\u0644\u062F\u0648\u0645\u064A\u0646" };
        out.reasons.push({ id: "no_dns", weight: 5, detail: "\u0627\u0644\u062F\u0648\u0645\u064A\u0646 \u0645\u0634 \u0628\u064A\u0631\u062F\u0634 \u0639\u0644\u0649 \u0627\u0633\u062A\u0639\u0644\u0627\u0645 DNS (\u0645\u0641\u064A\u0634 \u0639\u0646\u0648\u0627\u0646 IP)" });
      }
    } catch (e) {
      out.sources.abuseipdb = { ok: false, error: String(e && e.message || e).slice(0, 80) };
    }
  }
  out.score = Math.min(100, out.score);
  out.verdict = out.score >= 60 ? "malicious" : out.score >= 25 ? "suspicious" : "low_risk";
  out.note = "\u0627\u0644\u0646\u062A\u064A\u062C\u0629 \u0645\u0646 \u0642\u0648\u0627\u0639\u062F \u0645\u0641\u062A\u0648\u062D\u0629 (\u0645\u0635\u0627\u062F\u0631 \u0645\u0641\u062A\u0648\u062D\u0629 \u0648RDAP) \u0645\u0634 \u0645\u0646 \u0645\u062D\u0631\u0643 \u062A\u062C\u0627\u0631\u064A\u061B \u0627\u0642\u0631\u0627 \u0627\u0644\u0623\u0633\u0628\u0627\u0628 \u0628\u0646\u0641\u0633\u0643.";
  return out;
}
__name(scanUrl, "scanUrl");
var VT_API = "https://www.virustotal.com/api/v3";
var VT_CACHE_SECONDS = 6 * 60 * 60;
function vtUrlId(rawUrl) {
  const bytes = new TextEncoder().encode(String(rawUrl || ""));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
__name(vtUrlId, "vtUrlId");
function verdictFromVtStats(stats) {
  const mal = num(stats && stats.malicious, 0);
  const sus = num(stats && stats.suspicious, 0);
  const clean = num(stats && stats.harmless, 0) + num(stats && stats.undetected, 0);
  if (mal >= 3) return "\u062E\u0628\u064A\u062B";
  if (mal + sus >= 1) return "\u0645\u0634\u0628\u0648\u0647";
  if (clean > 0) return "\u0646\u0638\u064A\u0641";
  return "\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u062D\u0643\u0645";
}
__name(verdictFromVtStats, "verdictFromVtStats");
function summarizeVtReport(report, rawUrl, id) {
  const attrs = report && report.data && report.data.attributes || {};
  const stats = attrs.last_analysis_stats || {};
  const results = attrs.last_analysis_results || {};
  const detections = [];
  for (const engine of Object.keys(results)) {
    const r = results[engine] || {};
    if (r.category === "malicious" || r.category === "suspicious") {
      detections.push({ engine, category: r.category, result: r.result || null });
    }
  }
  detections.sort((a, b) => a.category === b.category ? 0 : a.category === "malicious" ? -1 : 1);
  const malicious = num(stats.malicious, 0);
  const suspicious = num(stats.suspicious, 0);
  const harmless = num(stats.harmless, 0);
  const undetected = num(stats.undetected, 0);
  const timeout = num(stats.timeout, 0);
  const total = malicious + suspicious + harmless + undetected + timeout;
  return {
    url: String(rawUrl || ""),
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
    last_analysis_date: attrs.last_analysis_date ? new Date(attrs.last_analysis_date * 1e3).toISOString() : null,
    times_submitted: typeof attrs.times_submitted === "number" ? attrs.times_submitted : null,
    final_url: attrs.last_final_url || null,
    vt_link: "https://www.virustotal.com/gui/url/" + id,
    note: "\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u062F\u064A \u0645\u0646 VirusTotal \u0646\u0641\u0633\u0647 \u0648\u0642\u062A \u0622\u062E\u0631 \u062A\u062D\u0644\u064A\u0644. \u0639\u062F\u0645 \u0643\u0634\u0641 \u0627\u0644\u0645\u062D\u0631\u0643\u0627\u062A \u0645\u0634 \u0636\u0645\u0627\u0646 \u0625\u0646 \u0627\u0644\u0631\u0627\u0628\u0637 \u0646\u0636\u064A\u0641."
  };
}
__name(summarizeVtReport, "summarizeVtReport");
async function scanVirusTotal(env, rawUrl, st) {
  const checked_at = (/* @__PURE__ */ new Date()).toISOString();
  const url = String(rawUrl || "").trim();
  const base = { ok: true, source: "virustotal", url, checked_at };
  if (!env.VT_API_KEY) {
    return { ...base, ok: false, verdict: "\u0645\u0634 \u0645\u062A\u0627\u062D", error: { code: "not_configured", message: "\u0645\u0641\u062A\u0627\u062D VirusTotal \u0645\u0634 \u0645\u062A\u0638\u0628\u0637 \u0639\u0644\u0649 \u0627\u0644\u0628\u0631\u0648\u0643\u0633\u064A." } };
  }
  if (!url || url.length > 2048) {
    return { ...base, ok: false, verdict: "\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u062D\u0643\u0645", error: { code: "bad_url", message: "\u0627\u0644\u0631\u0627\u0628\u0637 \u0641\u0627\u0636\u064A \u0623\u0648 \u0623\u0637\u0648\u0644 \u0645\u0646 \u0662\u0660\u0664\u0668 \u062D\u0631\u0641." } };
  }
  let parsed = null;
  try {
    parsed = new URL(url);
  } catch (e) {
    parsed = null;
  }
  if (!parsed || !/^https?:$/.test(parsed.protocol)) {
    return { ...base, ok: false, verdict: "\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u062D\u0643\u0645", error: { code: "bad_url", message: "\u0644\u0627\u0632\u0645 \u0631\u0627\u0628\u0637 http \u0623\u0648 https \u0635\u0627\u0644\u062D." } };
  }
  const id = vtUrlId(url);
  const cacheKey = "vt:url:" + id;
  const cached = await kvGet(env, cacheKey, st);
  if (cached) {
    try {
      const c = JSON.parse(cached);
      if (c && c.ok) return { ...c, cached: true, checked_at };
    } catch (e) {
    }
  }
  const perMinute = num(env.VT_PER_MINUTE, 4);
  const minute = Math.floor(Date.now() / 6e4);
  const m = await hotBump(env, `vt:m:${minute}`, perMinute, 180, st);
  if (!m.ok) {
    return { ...base, ok: false, status: 429, verdict: "\u0645\u0634 \u0645\u062A\u0627\u062D", error: { code: "rate_limited", message: `\u062D\u062F VirusTotal \u0627\u0644\u0645\u062C\u0627\u0646\u064A ${perMinute} \u0637\u0644\u0628\u0627\u062A \u0641\u064A \u0627\u0644\u062F\u0642\u064A\u0642\u0629. \u062C\u0631\u0651\u0628 \u0628\u0639\u062F \u062F\u0642\u064A\u0642\u0629.` } };
  }
  const dailyLimit = num(env.VT_DAILY, 400);
  const d = await hotBump(env, `vt:d:${dayKey()}`, dailyLimit, 172800, st);
  if (!d.ok) {
    return { ...base, ok: false, status: 429, verdict: "\u0645\u0634 \u0645\u062A\u0627\u062D", error: { code: "quota", message: "\u062E\u0644\u0635 \u0633\u0642\u0641 \u0641\u062D\u0635 VirusTotal \u0627\u0644\u0646\u0647\u0627\u0631\u062F\u0629 \u0639\u0644\u0649 \u0627\u0644\u0628\u0631\u0648\u0643\u0633\u064A. \u062C\u0631\u0651\u0628 \u0628\u0643\u0631\u0629." } };
  }
  const quota = { per_minute: perMinute, daily_limit: dailyLimit, daily_used: d.used };
  const look = await withTimeout(15e3, async (signal) => {
    const r = await fetch(`${VT_API}/urls/${id}`, { headers: { "x-apikey": String(env.VT_API_KEY) }, signal });
    const text = await r.text();
    let j = null;
    try {
      j = JSON.parse(text);
    } catch (e) {
      j = null;
    }
    return { status: r.status, ok: r.ok, j };
  }).catch((e) => ({ status: 0, ok: false, j: null, netError: String(e && e.name || e) }));
  if (look.status === 404) {
    const sub = await withTimeout(15e3, async (signal) => {
      const fd = new FormData();
      fd.append("url", url);
      const r = await fetch(`${VT_API}/urls`, { method: "POST", headers: { "x-apikey": String(env.VT_API_KEY) }, body: fd, signal });
      const text = await r.text();
      let j = null;
      try {
        j = JSON.parse(text);
      } catch (e) {
        j = null;
      }
      return { status: r.status, ok: r.ok, j };
    }).catch((e) => ({ status: 0, ok: false, j: null }));
    if (!sub.ok) {
      return { ...base, ok: false, status: 502, verdict: "\u0645\u0634 \u0645\u062A\u0627\u062D", quota, error: { code: "submit_failed", message: "VirusTotal \u0631\u0641\u0636 \u0637\u0644\u0628 \u0627\u0644\u062A\u062D\u0644\u064A\u0644 (http " + sub.status + ")." } };
    }
    const analysisId = sub.j && sub.j.data && sub.j.data.id ? sub.j.data.id : null;
    return {
      ...base,
      ok: true,
      verdict: "\u0642\u064A\u062F \u0627\u0644\u062A\u062D\u0644\u064A\u0644",
      analysis_id: analysisId,
      vt_link: "https://www.virustotal.com/gui/url/" + id,
      quota,
      note: "\u0627\u0644\u0631\u0627\u0628\u0637 \u062F\u0647 \u0645\u0643\u0646\u0634 \u0645\u062A\u0641\u062D\u0635 \u0642\u0628\u0644 \u0643\u062F\u0647\u060C \u0641\u0627\u062A\u0628\u0639\u062A \u0644\u062A\u062D\u0644\u064A\u0644 VirusTotal. \u0627\u0644\u0646\u062A\u064A\u062C\u0629 \u0628\u062A\u0638\u0647\u0631 \u0628\u0639\u062F \u062F\u0642\u064A\u0642\u0629 \u062A\u0642\u0631\u064A\u0628\u064B\u0627\u060C \u062C\u0631\u0651\u0628 \u062A\u0627\u0646\u064A."
    };
  }
  if (!look.ok) {
    const upstream = look.j && look.j.error && look.j.error.message ? String(look.j.error.message).slice(0, 160) : look.netError || "http " + look.status;
    const auth = look.status === 401 || look.status === 403;
    return {
      ...base,
      ok: false,
      status: auth ? 502 : look.status === 429 ? 429 : 502,
      verdict: "\u0645\u0634 \u0645\u062A\u0627\u062D",
      quota,
      error: { code: auth ? "auth" : "upstream", message: auth ? "VirusTotal \u0631\u0641\u0636 \u0627\u0644\u0645\u0641\u062A\u0627\u062D (401/403)." : upstream }
    };
  }
  const out = { ...base, ...summarizeVtReport(look.j, url, id), cached: false, quota };
  try {
    await kvPut(env, cacheKey, JSON.stringify(out), { expirationTtl: num(env.VT_CACHE_TTL, VT_CACHE_SECONDS) }, st);
  } catch (e) {
  }
  return out;
}
__name(scanVirusTotal, "scanVirusTotal");
function verdictFromVtFileStats(stats) {
  const mal = num(stats && stats.malicious, 0);
  const sus = num(stats && stats.suspicious, 0);
  const clean = num(stats && stats.harmless, 0) + num(stats && stats.undetected, 0);
  if (mal >= 3) return "\u062E\u0628\u064A\u062B";
  if (mal + sus >= 1) return "\u0645\u0634\u0628\u0648\u0647";
  if (clean > 0) return "\u0646\u0638\u064A\u0641";
  return "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641";
}
__name(verdictFromVtFileStats, "verdictFromVtFileStats");
function summarizeVtFile(report, hash) {
  const attrs = report && report.data && report.data.attributes || {};
  const stats = attrs.last_analysis_stats || {};
  const results = attrs.last_analysis_results || {};
  const detections = [];
  for (const engine of Object.keys(results)) {
    const r = results[engine] || {};
    if (r.category === "malicious" || r.category === "suspicious") {
      detections.push({ engine, category: r.category, result: r.result || null });
    }
  }
  detections.sort((a, b) => a.category === b.category ? 0 : a.category === "malicious" ? -1 : 1);
  const malicious = num(stats.malicious, 0);
  const suspicious = num(stats.suspicious, 0);
  const harmless = num(stats.harmless, 0);
  const undetected = num(stats.undetected, 0);
  const timeout = num(stats.timeout, 0);
  return {
    ok: true,
    source: "virustotal",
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
    last_analysis_date: attrs.last_analysis_date ? new Date(attrs.last_analysis_date * 1e3).toISOString() : null,
    names: Array.isArray(attrs.names) ? attrs.names.slice(0, 5) : [],
    vt_link: "https://www.virustotal.com/gui/file/" + hash,
    note: "\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u062F\u064A \u0645\u0646 VirusTotal \u0646\u0641\u0633\u0647 \u0644\u0622\u062E\u0631 \u062A\u062D\u0644\u064A\u0644 \u0644\u0644\u0628\u0635\u0645\u0629. \u0639\u062F\u0645 \u0643\u0634\u0641 \u0627\u0644\u0645\u062D\u0631\u0643\u0627\u062A \u0645\u0634 \u0636\u0645\u0627\u0646 \u0625\u0646 \u0627\u0644\u0645\u0644\u0641 \u0646\u0636\u064A\u0641."
  };
}
__name(summarizeVtFile, "summarizeVtFile");
async function scanVirusTotalHash(env, rawHash, st) {
  const checked_at = (/* @__PURE__ */ new Date()).toISOString();
  const hash = String(rawHash || "").trim().toLowerCase();
  const base = { ok: true, source: "virustotal", hash };
  if (!env.VT_API_KEY) {
    return { ...base, ok: false, verdict: "\u0645\u0634 \u0645\u062A\u0627\u062D", error: { code: "not_configured", message: "\u0645\u0641\u062A\u0627\u062D VirusTotal \u0645\u0634 \u0645\u062A\u0638\u0628\u0637 \u0639\u0644\u0649 \u0627\u0644\u0628\u0631\u0648\u0643\u0633\u064A." } };
  }
  if (!/^[a-f0-9]{32}$|^[a-f0-9]{40}$|^[a-f0-9]{64}$/.test(hash)) {
    return { ...base, ok: false, verdict: "\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u062D\u0643\u0645", error: { code: "bad_hash", message: "\u0644\u0627\u0632\u0645 \u0628\u0635\u0645\u0629 MD5 (32) \u0623\u0648 SHA-1 (40) \u0623\u0648 SHA-256 (64) \u0628\u0627\u0644\u0647\u064A\u0643\u0633." } };
  }
  const cacheKey = "vt:file:v2:" + hash;
  const cached = await kvGet(env, cacheKey, st);
  if (cached) {
    try {
      const c = JSON.parse(cached);
      if (c && c.ok) return { ...c, cached: true, checked_at };
    } catch (e) {
    }
  }
  const perMinute = num(env.VT_PER_MINUTE, 4);
  const minute = Math.floor(Date.now() / 6e4);
  const m = await hotBump(env, `vt:m:${minute}`, perMinute, 180, st);
  if (!m.ok) {
    return { ...base, ok: false, status: 429, verdict: "\u0645\u0634 \u0645\u062A\u0627\u062D", error: { code: "rate_limited", message: `\u062D\u062F VirusTotal \u0627\u0644\u0645\u062C\u0627\u0646\u064A ${perMinute} \u0637\u0644\u0628\u0627\u062A \u0641\u064A \u0627\u0644\u062F\u0642\u064A\u0642\u0629. \u062C\u0631\u0651\u0628 \u0628\u0639\u062F \u062F\u0642\u064A\u0642\u0629.` } };
  }
  const dailyLimit = num(env.VT_DAILY, 400);
  const d = await hotBump(env, `vt:d:${dayKey()}`, dailyLimit, 172800, st);
  if (!d.ok) {
    return { ...base, ok: false, status: 429, verdict: "\u0645\u0634 \u0645\u062A\u0627\u062D", error: { code: "quota", message: "\u062E\u0644\u0635 \u0633\u0642\u0641 \u0641\u062D\u0635 VirusTotal \u0627\u0644\u0646\u0647\u0627\u0631\u062F\u0629 \u0639\u0644\u0649 \u0627\u0644\u0628\u0631\u0648\u0643\u0633\u064A. \u062C\u0631\u0651\u0628 \u0628\u0643\u0631\u0629." } };
  }
  const quota = { per_minute: perMinute, daily_limit: dailyLimit, daily_used: d.used };
  const look = await withTimeout(15e3, async (signal) => {
    const r = await fetch(`${VT_API}/files/${hash}`, { headers: { "x-apikey": String(env.VT_API_KEY) }, signal });
    const text = await r.text();
    let j = null;
    try {
      j = JSON.parse(text);
    } catch (e) {
      j = null;
    }
    return { status: r.status, ok: r.ok, j };
  }).catch((e) => ({ status: 0, ok: false, j: null, netError: String(e && e.name || e) }));
  if (look.status === 404) {
    return {
      ...base,
      verdict: "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641",
      engines: { total: 0, malicious: 0, suspicious: 0, flagged: 0, harmless: 0, undetected: 0 },
      detections: [],
      last_analysis_date: null,
      names: [],
      vt_link: "https://www.virustotal.com/gui/file/" + hash,
      quota,
      note: "\u0627\u0644\u0628\u0635\u0645\u0629 \u062F\u064A \u0645\u0634 \u0645\u0648\u062C\u0648\u062F\u0629 \u0641\u064A VirusTotal\u060C \u064A\u0639\u0646\u064A \u0645\u062D\u062F\u0634 \u0631\u0641\u0639 \u0627\u0644\u0645\u0644\u0641 \u0642\u0628\u0644 \u0643\u062F\u0647. \u062F\u0647 \u0645\u0634 \u062F\u0644\u064A\u0644 \u0625\u0646\u0647 \u0646\u0636\u064A\u0641 \u0648\u0644\u0627 \u062E\u0628\u064A\u062B \u2014 \u0627\u0644\u0628\u0631\u0648\u0643\u0633\u064A \u0645\u0634 \u0628\u064A\u0631\u0641\u0639 \u0627\u0644\u0645\u0644\u0641\u0627\u062A."
    };
  }
  if (!look.ok) {
    const upstream = look.j && look.j.error && look.j.error.message ? String(look.j.error.message).slice(0, 160) : look.netError || "http " + look.status;
    const auth = look.status === 401 || look.status === 403;
    return {
      ...base,
      ok: false,
      status: auth ? 502 : look.status === 429 ? 429 : 502,
      verdict: "\u0645\u0634 \u0645\u062A\u0627\u062D",
      quota,
      error: { code: auth ? "auth" : "upstream", message: auth ? "VirusTotal \u0631\u0641\u0636 \u0627\u0644\u0645\u0641\u062A\u0627\u062D (401/403)." : upstream }
    };
  }
  const out = { ...base, ...summarizeVtFile(look.j, hash), quota };
  try {
    await kvPut(env, cacheKey, JSON.stringify(out), { expirationTtl: num(env.VT_CACHE_TTL, VT_CACHE_SECONDS) }, st);
  } catch (e) {
  }
  return out;
}
__name(scanVirusTotalHash, "scanVirusTotalHash");
async function scanHash(rawHash) {
  const hash = String(rawHash || "").trim().toLowerCase();
  const out = { hash, verdict: "unknown", score: 0, reasons: [], sources: {} };
  if (!/^[a-f0-9]{32}$|^[a-f0-9]{40}$|^[a-f0-9]{64}$/.test(hash)) {
    out.verdict = "invalid";
    out.reasons.push({ id: "bad_hash", weight: 0, detail: "\u0645\u0634 MD5/SHA1/SHA256 \u0635\u0627\u0644\u062D" });
    return out;
  }
  const feed = await feedSet("https://bazaar.abuse.ch/export/txt/sha256/recent/", 30 * 60 * 1e3);
  if (feed.ok) {
    const hit = feed.lines.has(hash);
    out.sources.malwarebazaar_recent = { ok: true, entries: feed.lines.size, cached: feed.cached, hit };
    if (hit) {
      out.reasons.push({ id: "hash_feed_hit", weight: 80, detail: "\u0627\u0644\u0647\u0627\u0634 \u0645\u0648\u062C\u0648\u062F \u0641\u064A \u0642\u0627\u064A\u0645\u0629 MalwareBazaar \u0627\u0644\u062D\u062F\u064A\u062B\u0629" });
      out.score = 80;
    }
  } else {
    out.sources.malwarebazaar_recent = { ok: false, error: feed.error || "http " + feed.status };
  }
  if (out.score === 0) out.reasons.push({ id: "no_feed_hit", weight: 0, detail: "\u0645\u0634 \u0645\u0648\u062C\u0648\u062F \u0641\u064A \u0627\u0644\u0642\u0627\u064A\u0645\u0629 \u0627\u0644\u062D\u062F\u064A\u062B\u0629 (\u062F\u0647 \u0645\u0634 \u062F\u0644\u064A\u0644 \u0625\u0646\u0647 \u0646\u0636\u064A\u0641)" });
  out.verdict = out.score >= 60 ? "malicious" : "unknown";
  out.note = "\u063A\u064A\u0627\u0628 \u0627\u0644\u0647\u0627\u0634 \u0645\u0646 \u0627\u0644\u0642\u0627\u064A\u0645\u0629 \u0627\u0644\u062D\u062F\u064A\u062B\u0629 \u0645\u0634 \u0645\u0639\u0646\u0627\u0647 \u0625\u0646\u0647 \u0646\u0636\u064A\u0641\u061B \u0627\u0644\u0642\u0627\u064A\u0645\u0629 \u0628\u062A\u063A\u0637\u064A \u0622\u062E\u0631 \u0641\u062A\u0631\u0629 \u0628\u0633.";
  return out;
}
__name(scanHash, "scanHash");
var SIGHTENGINE_CHECK_URL = "https://api.sightengine.com/1.0/check.json";
var HF_SPACE = "https://wiltodelta-ai-image-detector.hf.space";
var HF_SPACE_MODEL = "wiltodelta/AI-image-detector";
var HF_SPACE_ENDPOINT = "/gradio_api/call/classify_image";
var IMAGE_SCAN_MAX_BYTES = 5 * 1024 * 1024;
var VERDICT_AI = "\u0645\u0648\u0644\u0651\u062F\u0629 \u0628\u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A";
var VERDICT_REAL = "\u062D\u0642\u064A\u0642\u064A\u0629";
var VERDICT_UNKNOWN = "\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u062D\u0643\u0645";
var VERDICT_UNAVAILABLE = "\u0645\u0634 \u0645\u062A\u0627\u062D";
var AI_HI = 0.65;
var AI_LO = 0.35;
function verdictFor(score) {
  if (!Number.isFinite(score)) return VERDICT_UNKNOWN;
  if (score >= AI_HI) return VERDICT_AI;
  if (score <= AI_LO) return VERDICT_REAL;
  return VERDICT_UNKNOWN;
}
__name(verdictFor, "verdictFor");
function base64ToBytes(b64) {
  const clean = String(b64 || "").replace(/^data:[^,]*,/, "");
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
__name(base64ToBytes, "base64ToBytes");
async function imageInputFromBody(body) {
  if (!body || typeof body !== "object") return { error: "no_input" };
  if (typeof body.image_b64 === "string" && body.image_b64) {
    try {
      const bytes = base64ToBytes(body.image_b64);
      if (!bytes.length) return { error: "no_input" };
      return { bytes, contentType: String(body.content_type || body.contentType || "application/octet-stream") };
    } catch (e) {
      return { error: "bad_base64" };
    }
  }
  return { error: "no_input" };
}
__name(imageInputFromBody, "imageInputFromBody");
async function withTimeout(ms, fn) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fn(ctl.signal);
  } finally {
    clearTimeout(timer);
  }
}
__name(withTimeout, "withTimeout");
async function sightengineEngine(env, input) {
  const user = String(env.SIGHTENGINE_USER || "");
  const secret = String(env.SIGHTENGINE_SECRET || "");
  const name = "sightengine";
  if (!user || !secret) {
    return { name, verdict: VERDICT_UNAVAILABLE, score_pct: null, error: { code: "not_configured", message: "\u0645\u0641\u0627\u062A\u064A\u062D Sightengine \u0645\u0634 \u0645\u062A\u0638\u0628\u0637\u0629" } };
  }
  const fd = new FormData();
  fd.append("models", "genai");
  fd.append("api_user", user);
  fd.append("api_secret", secret);
  fd.append("media", new Blob([input.bytes], { type: input.contentType || "application/octet-stream" }), input.filename || "image");
  const t0 = Date.now();
  try {
    return await withTimeout(2e4, async (signal) => {
      const res = await fetch(SIGHTENGINE_CHECK_URL, { method: "POST", body: fd, signal });
      const text = await res.text();
      let j = null;
      try {
        j = JSON.parse(text);
      } catch (e) {
        j = null;
      }
      const st = j ? typeof j.status === "string" ? j.status : j.status && j.status.status : null;
      if (!res.ok || !j || st === "failure" || j.error) {
        const why = j && (j.error && j.error.message || j.status && j.status.error && j.status.error.message) || "http " + res.status;
        return { name, verdict: VERDICT_UNAVAILABLE, score_pct: null, error: { code: "upstream", message: String(why).slice(0, 140) } };
      }
      const raw = j && j.type ? Number(j.type.ai_generated) : NaN;
      const score = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : null;
      return { name, verdict: verdictFor(score), score_pct: score === null ? null : Math.round(score * 100), ms: Date.now() - t0, model: "genai" };
    });
  } catch (e) {
    return { name, verdict: VERDICT_UNAVAILABLE, score_pct: null, error: { code: "network", message: String(e && e.name || e) } };
  }
}
__name(sightengineEngine, "sightengineEngine");
function scoreFromGradioSse(sse) {
  const lines = String(sse || "").split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "null") continue;
    let arr = null;
    try {
      arr = JSON.parse(payload);
    } catch (e) {
      continue;
    }
    if (!Array.isArray(arr) || !arr.length) continue;
    const first = arr[0];
    const text = typeof first === "string" ? first : first && typeof first === "object" ? JSON.stringify(first) : "";
    const m = text.match(/(\d+(?:\.\d+)?)\s*%/);
    if (!m) continue;
    const pct = Number(m[1]);
    if (!Number.isFinite(pct)) continue;
    return Math.min(1, Math.max(0, pct / 100));
  }
  return null;
}
__name(scoreFromGradioSse, "scoreFromGradioSse");
function parseGradioReply(sse) {
  const lines = String(sse || "").split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "null") continue;
    let arr = null;
    try {
      arr = JSON.parse(payload);
    } catch (e) {
      continue;
    }
    if (!Array.isArray(arr) || !arr.length) continue;
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const p = Number(item.synthetic_probability);
      if (!Number.isFinite(p)) continue;
      if (item.reason === "feature_unavailable") {
        return { error: "\u0627\u0644\u0645\u062D\u0631\u0643 \u0645\u0634 \u0642\u0627\u062F\u0631 \u064A\u0642\u064A\u0633 \u0627\u0644\u0635\u0648\u0631\u0629 \u062F\u064A (\u0623\u0642\u0644 \u0645\u0646 \u0662\u0665\u0666\xD7\u0662\u0665\u0666 \u0623\u0648 \u0645\u0634 \u0648\u0627\u0636\u062D\u0629)" };
      }
      return { score: Math.min(1, Math.max(0, p)) };
    }
    const old = scoreFromGradioSse(sse);
    if (old !== null) return { score: old };
    return { error: "\u0627\u0644\u0631\u062F \u0645\u0641\u064A\u0647\u0648\u0634 \u0646\u0633\u0628\u0629 \u0645\u0641\u0647\u0648\u0645\u0629" };
  }
  return { error: "\u0627\u0644\u0631\u062F \u0641\u0627\u0636\u064A \u0645\u0646 \u0627\u0644\u0640Space" };
}
__name(parseGradioReply, "parseGradioReply");
async function huggingfaceEngine(env, input) {
  const name = "huggingface";
  const t0 = Date.now();
  const ct = input.contentType && /^image\//i.test(input.contentType) ? input.contentType : "image/jpeg";
  let lastErr = null;
  try {
    const score = await withTimeout(45e3, async (signal) => {
      const fd = new FormData();
      fd.append("files", new File([input.bytes], "image", { type: ct }));
      const up = await fetch(HF_SPACE + "/gradio_api/upload", { method: "POST", body: fd, signal });
      const upText = await up.text();
      if (!up.ok) throw new Error("upload http " + up.status);
      let paths = null;
      try {
        paths = JSON.parse(upText);
      } catch (e) {
        paths = null;
      }
      const path = Array.isArray(paths) ? paths[0] : null;
      if (!path) throw new Error("\u0627\u0644\u0631\u0641\u0639 \u0645\u0631\u062C\u0651\u0639\u0634 \u0645\u0633\u0627\u0631");
      const call = await fetch(HF_SPACE + HF_SPACE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: [{ path, meta: { _type: "gradio.FileData" } }] }),
        signal
      });
      const callText = await call.text();
      if (!call.ok) throw new Error("call http " + call.status);
      let eventId = null;
      try {
        eventId = (JSON.parse(callText) || {}).event_id || null;
      } catch (e) {
        eventId = null;
      }
      if (!eventId) throw new Error("\u0645\u0641\u064A\u0634 event_id \u0645\u0646 \u0627\u0644\u0640Space");
      const out = await fetch(HF_SPACE + HF_SPACE_ENDPOINT + "/" + encodeURIComponent(eventId), { signal });
      if (!out.ok) throw new Error("stream http " + out.status);
      const sse = await out.text();
      const parsed = parseGradioReply(sse);
      if (parsed.error) throw new Error(parsed.error);
      return parsed.score;
    });
    return { name, verdict: verdictFor(score), score_pct: Math.round(score * 100), ms: Date.now() - t0, model: HF_SPACE_MODEL };
  } catch (e) {
    lastErr = { code: "upstream", message: String(e && e.message || e).slice(0, 140) };
  }
  return { name, verdict: VERDICT_UNAVAILABLE, score_pct: null, error: lastErr || { code: "unknown", message: "\u0645\u0641\u064A\u0634 \u0631\u062F" } };
}
__name(huggingfaceEngine, "huggingfaceEngine");
function consensusOf(results) {
  const ok = results.filter((r) => Number.isFinite(r.score_pct));
  if (!ok.length) {
    return { verdict: VERDICT_UNKNOWN, score_pct: null, ai_generated: null, engines_responded: 0, reason: "\u0645\u0641\u064A\u0634 \u0645\u062D\u0631\u0643 \u0631\u062F \u0628\u0646\u062A\u064A\u062C\u0629" };
  }
  const scores = ok.map((r) => r.score_pct / 100);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const spread = Math.max(...scores) - Math.min(...scores);
  const verdict = spread > 0.5 ? VERDICT_UNKNOWN : verdictFor(mean);
  return {
    verdict,
    score_pct: Math.round(mean * 100),
    ai_generated: Math.round(mean * 1e3) / 1e3,
    engines_responded: ok.length,
    reason: spread > 0.5 ? "\u0627\u0644\u0645\u062D\u0631\u0643\u0627\u062A \u0645\u062A\u0636\u0627\u0631\u0628\u0629 (\u0641\u0631\u0642 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0665\u0660 \u0646\u0642\u0637\u0629)" : null
  };
}
__name(consensusOf, "consensusOf");
async function scanImage(env, input) {
  const checked_at = (/* @__PURE__ */ new Date()).toISOString();
  const empty = {
    ok: false,
    verdict: VERDICT_UNKNOWN,
    ai_generated: null,
    score_pct: null,
    models_used: [],
    engines: [],
    engines_responded: 0,
    checked_at
  };
  if (!input || !input.bytes || !input.bytes.length) {
    return { ...empty, error: { code: "no_input", message: "\u0627\u0628\u0639\u062A \u0635\u0648\u0631\u0629 (multipart \u0623\u0648 image_b64)." } };
  }
  if (input.bytes.length > IMAGE_SCAN_MAX_BYTES) {
    return { ...empty, error: { code: "too_large", message: "\u0627\u0644\u0635\u0648\u0631\u0629 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0665 \u0645\u064A\u062C\u0627." } };
  }
  const results = await Promise.all([
    sightengineEngine(env, input),
    huggingfaceEngine(env, input)
  ]);
  const con = consensusOf(results);
  const models_used = results.filter((r) => Number.isFinite(r.score_pct)).map((r) => r.name + ":" + (r.model || ""));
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
    note: "\u0627\u0644\u062D\u0643\u0645 \u0645\u062C\u0645\u0651\u0639 \u0645\u0646 \u0627\u0644\u0645\u062D\u0631\u0643\u0627\u062A \u0627\u0644\u0644\u064A \u0631\u062F\u0651\u062A \u0628\u0633. \u0627\u0644\u0645\u062D\u0631\u0643\u0627\u062A \u0627\u0644\u0644\u064A \u0641\u0634\u0644\u062A \u0623\u0648 \u0645\u0634 \u0645\u062A\u0638\u0628\u0637\u0629 \u0628\u062A\u0638\u0647\u0631 \xAB\u0645\u0634 \u0645\u062A\u0627\u062D\xBB. \u0627\u0644\u0635\u0648\u0631 \u0627\u0644\u0645\u0639\u062F\u0651\u0644\u0629 \u0623\u0648 \u0627\u0644\u0645\u0636\u063A\u0648\u0637\u0629 \u0645\u0645\u0643\u0646 \u062A\u0642\u0644 \u062B\u0642\u0629 \u0627\u0644\u0645\u0648\u062F\u064A\u0644\u0627\u062A."
  };
}
__name(scanImage, "scanImage");
var HOT_STATES = /* @__PURE__ */ new WeakMap();
function hotState(env) {
  const k = env && env.RATE_KV;
  let s = HOT_STATES.get(k);
  if (!s) {
    s = { day: "", counters: /* @__PURE__ */ new Map(), ipMinute: /* @__PURE__ */ new Map() };
    HOT_STATES.set(k, s);
  }
  return s;
}
__name(hotState, "hotState");
function kvStat(st, kind) {
  if (st) st[kind] = (st[kind] || 0) + 1;
}
__name(kvStat, "kvStat");
async function kvGet(env, key, st) {
  kvStat(st, "r");
  return env.RATE_KV.get(key);
}
__name(kvGet, "kvGet");
async function kvPut(env, key, value, opts, st) {
  kvStat(st, "w");
  return env.RATE_KV.put(key, value, opts);
}
__name(kvPut, "kvPut");
async function kvDelete(env, key, st) {
  kvStat(st, "d");
  return env.RATE_KV.delete(key);
}
__name(kvDelete, "kvDelete");
function kvHeader(st) {
  return "w=" + (st && st.w || 0) + " d=" + (st && st.d || 0) + " r=" + (st && st.r || 0);
}
__name(kvHeader, "kvHeader");
async function flushCounter(env, key, c, ttl, st) {
  const delta = c.local;
  c.local = 0;
  c.lastFlush = Date.now();
  if (!delta) return;
  try {
    const cur = parseInt(await kvGet(env, key, st) || "0", 10);
    const base = Math.max(Number.isFinite(cur) ? cur : 0, c.base) + delta;
    c.base = base;
    await kvPut(env, key, String(base), { expirationTtl: ttl }, st);
  } catch (e) {
    c.local += delta;
  }
}
__name(flushCounter, "flushCounter");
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
  const cur = parseInt(await kvGet(env, key, st) || "0", 10);
  if (Number.isFinite(cur) && cur > c.base) c.base = cur;
  const used = c.base + c.local;
  if (used >= limit) {
    await flushCounter(env, key, c, ttl, st);
    return { ok: false, used };
  }
  c.local++;
  if (c.local >= num(env.FLUSH_EVERY, 20) || Date.now() - c.lastFlush >= num(env.FLUSH_MS, 6e4)) {
    await flushCounter(env, key, c, ttl, st);
  }
  return { ok: true, used: used + 1 };
}
__name(hotBump, "hotBump");
function ipMinuteBump(env, ip, limit) {
  const hot = hotState(env);
  const minute = Math.floor(Date.now() / 6e4);
  const key = ip + ":" + minute;
  const used = (hot.ipMinute.get(key) || 0) + 1;
  hot.ipMinute.set(key, used);
  if (hot.ipMinute.size > 5e3) {
    for (const k of hot.ipMinute.keys()) {
      if (!k.endsWith(":" + minute)) hot.ipMinute.delete(k);
    }
  }
  return { ok: used <= limit, used };
}
__name(ipMinuteBump, "ipMinuteBump");
function cfParams(payload) {
  const msgs = (Array.isArray(payload.messages) ? payload.messages : []).map((m) => {
    if (typeof m.content === "string") return { role: m.role, content: m.content };
    const parts = [];
    for (const p of Array.isArray(m.content) ? m.content : []) {
      if (!p || typeof p !== "object") continue;
      if (p.type === "text") parts.push({ type: "text", text: String(p.text || "") });
      else if (p.type === "image_url" && p.image_url && p.image_url.url) {
        const part = { type: "image_url", image_url: { url: String(p.image_url.url) } };
        if (p.image_url.detail) part.image_url.detail = p.image_url.detail;
        parts.push(part);
      } else if (p.type === "image" && p.image) parts.push(p);
    }
    return { role: m.role, content: parts.length ? parts : String(m.content || "") };
  });
  const out = { messages: msgs };
  for (const k of ["max_tokens", "temperature", "top_p", "top_k", "seed", "response_format"]) {
    if (payload[k] != null) out[k] = payload[k];
  }
  if (out.max_tokens == null) out.max_tokens = 1024;
  return out;
}
__name(cfParams, "cfParams");
function cfText(out) {
  if (typeof out === "string") return out;
  if (!out || typeof out !== "object") return "";
  const r = out.result;
  const cand = [
    out.response,
    typeof r === "string" ? r : r && r.response,
    out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content,
    r && r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content,
    out.output_text
  ];
  for (const c of cand) if (typeof c === "string" && c.trim()) return c;
  return "";
}
__name(cfText, "cfText");
var VERIFIED_KEY = "verified:v1";
var VERIFIED_FLUSH_MS = 10 * 60 * 1e3;
async function loadVerified(env) {
  const hot = hotState(env);
  if (hot.verified) return hot.verified;
  let m = {};
  try {
    const raw = await env.RATE_KV.get(VERIFIED_KEY);
    m = raw ? JSON.parse(raw) || {} : {};
  } catch (e) {
    m = {};
  }
  hot.verified = m;
  hot.verifiedFlush = 0;
  return m;
}
__name(loadVerified, "loadVerified");
async function saveVerified(env) {
  const hot = hotState(env);
  if (!hot.verified) return;
  try {
    let disk = {};
    try {
      disk = JSON.parse(await env.RATE_KV.get(VERIFIED_KEY) || "{}") || {};
    } catch (e) {
      disk = {};
    }
    for (const [k, v] of Object.entries(hot.verified)) {
      if (!disk[k] || (v.ts || 0) >= (disk[k].ts || 0)) disk[k] = v;
    }
    const live = new Set(allowedModels());
    for (const k of Object.keys(disk)) if (!live.has(k)) delete disk[k];
    hot.verified = disk;
    await env.RATE_KV.put(VERIFIED_KEY, JSON.stringify(disk));
    hot.verifiedFlush = Date.now();
  } catch (e) {
  }
}
__name(saveVerified, "saveVerified");
async function markVerified(env, id, ms) {
  const m = await loadVerified(env);
  const prev = m[id];
  const now = Date.now();
  m[id] = { ts: now, ms: Math.round(ms || 0) };
  const stale = !prev || now - (prev.ts || 0) > VERIFIED_FLUSH_MS;
  if (stale) await saveVerified(env);
}
__name(markVerified, "markVerified");
async function probe(env, id) {
  const { id: pid, def, model } = pickProvider(id);
  if (!pid || !def) return { ok: false, status: 0, err: "unknown provider" };
  const t0 = Date.now();
  const tiny = { messages: [{ role: "user", content: "Reply with the single word: ok" }], max_tokens: 400 };
  try {
    if (pid === "cf") {
      if (!env.AI) return { ok: false, status: 0, err: "no AI binding" };
      const out = await env.AI.run(model, tiny);
      const txt = cfText(out).trim();
      return txt ? { ok: true, ms: Date.now() - t0 } : { ok: false, status: 200, err: "empty response" };
    }
    const keys = keysFor(env, def);
    if (!keys.length) return { ok: false, status: 0, err: "no key" };
    const r = await fetch(def.base + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + keys[0] },
      body: JSON.stringify({ ...tiny, model, stream: false })
    });
    const t = await r.text();
    if (r.status === 200) return { ok: true, ms: Date.now() - t0 };
    return { ok: false, status: r.status, err: upstreamDetail(t).slice(0, 160) };
  } catch (e) {
    return { ok: false, status: 0, err: String(e && e.message || e).slice(0, 160) };
  }
}
__name(probe, "probe");
async function verifyAll(env, budgetMs = 45e3, conc = 4) {
  const ids = allowedModels();
  const deadline = Date.now() + budgetMs;
  const out = [];
  let i = 0;
  const workers = Array.from({ length: Math.min(conc, ids.length) }, async () => {
    while (i < ids.length) {
      const id = ids[i++];
      if (Date.now() > deadline) {
        out.push({ id, ok: false, skipped: true });
        continue;
      }
      const r = await probe(env, id);
      if (r.ok) await markVerified(env, id, r.ms);
      out.push({ id, ...r });
    }
  });
  await Promise.all(workers);
  await saveVerified(env);
  return out.sort((a, b) => a.id.localeCompare(b.id));
}
__name(verifyAll, "verifyAll");
var worker_default = {
  // self-check يومي: طلب واحد لكل موديل، فالقايمة المتحققة ما تبُقاش قديمة في السكات
  async scheduled(event, env, ctx) {
    ctx.waitUntil(verifyAll(env, 24e4, 3));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowed = String(env.ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin, allowed);
    const st = { r: 0, w: 0, d: 0 };
    const difficulty = num(env.PROOF_DIFFICULTY, 4);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (!env.RATE_KV) {
      return json({ error: { message: "\u0627\u0644\u0628\u0631\u0648\u0643\u0633\u064A \u0645\u0634 \u0645\u062A\u0638\u0628\u0637: RATE_KV \u0645\u0634 \u0645\u0631\u0628\u0648\u0637. \u0627\u0644\u062E\u062F\u0645\u0629 \u0645\u0642\u0641\u0648\u0644\u0629 \u0644\u062D\u062F \u0645\u0627 \u064A\u062A\u0638\u0628\u0637." } }, 503, cors);
    }
    if (url.pathname === "/health") {
      const ver = await loadVerified(env);
      const allowedNow = new Set(allowedModels());
      for (const id2 of Object.keys(ver)) if (!allowedNow.has(id2)) delete ver[id2];
      const vision2 = new Set(VISION_MODELS);
      const verified = Object.entries(ver).map(([id2, v]) => ({
        id: id2,
        provider: id2.slice(0, id2.indexOf("/")),
        model: id2.slice(id2.indexOf("/") + 1),
        vision: vision2.has(id2),
        lastOkAt: new Date(v.ts).toISOString(),
        ms: v.ms || 0
      })).sort((a, b) => a.id.localeCompare(b.id));
      return json({
        ok: true,
        service: "aql-proxy",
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
          tts: { enabled: !!(env.ELEVENLABS_API_KEY || env.DEEPGRAM_API_KEY), engines: [env.ELEVENLABS_API_KEY ? "elevenlabs" : null, env.DEEPGRAM_API_KEY ? "deepgram" : null].filter(Boolean), default_voice: TTS_DEFAULT_VOICE, voices: TTS_VOICES, fallback_voice: "aura-asteria-en" },
          stt: { enabled: !!env.DEEPGRAM_API_KEY, model: "nova-3" },
          iprep: { enabled: !!env.ABUSEIPDB_API_KEY, engine: "abuseipdb" },
          embed: { enabled: !!env.AI, model: "@cf/baai/bge-base-en-v1.5" }
        },
        images: { enabled: !!env.AI, models: Object.keys(IMAGE_MODELS), aspects: Object.keys(ASPECTS) },
        scan: {
          image: {
            enabled: true,
            engines: [
              { name: "sightengine", enabled: !!(env.SIGHTENGINE_USER && env.SIGHTENGINE_SECRET), models: ["genai"] },
              { name: "huggingface", enabled: true, models: [HF_SPACE_MODEL], via: "space" }
            ],
            maxBytes: IMAGE_SCAN_MAX_BYTES,
            daily: num(env.SIGHTENGINE_DAILY, 80)
          },
          virustotal: {
            enabled: !!env.VT_API_KEY,
            endpoint: "/v1/scan/virustotal",
            file_endpoint: "/v1/scan/virustotal/file",
            per_minute: num(env.VT_PER_MINUTE, 4),
            daily: num(env.VT_DAILY, 400),
            cache_hours: 6
          }
        },
        pinning: { imageAlwaysPins: true, field: "pin" },
        providers: Object.keys(PROVIDERS).filter((k) => keysFor(env, PROVIDERS[k]).length > 0),
        keyCounts: Object.fromEntries(Object.keys(PROVIDERS).map((k) => [k, keysFor(env, PROVIDERS[k]).length])),
        models: allowedModels(),
        vision: VISION_MODELS,
        verified,
        verifiedByProvider: verified.reduce((acc, v) => {
          (acc[v.provider] = acc[v.provider] || []).push(v.model);
          return acc;
        }, {}),
        verifiedAt: verified.length ? verified.map((v) => v.lastOkAt).sort().slice(-1)[0] : null
      }, 200, cors);
    }
    if (url.pathname === "/challenge" && request.method === "GET") {
      const challenge2 = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
      await kvPut(env, "ch:" + challenge2, "1", { expirationTtl: CHALLENGE_TTL }, st);
      return json({ challenge: challenge2, difficulty, expiresIn: CHALLENGE_TTL }, 200, cors);
    }
    const rotation = ++CHAT_ROTATION;
    const isChat = url.pathname.endsWith("/chat/completions");
    const isImage = url.pathname === "/v1/images" || url.pathname === "/images";
    if (url.pathname === "/v1/team/unlock" && request.method === "POST") {
      return handleUnlock(request, env, cors);
    }
    const isScan = url.pathname.startsWith("/v1/scan/") || url.pathname.startsWith("/scan/") || url.pathname.startsWith("/v1/lookup/") || url.pathname.startsWith("/lookup/");
    const isTool = url.pathname.startsWith("/v1/tool/") || url.pathname.startsWith("/tool/") || url.pathname === "/v1/audit/site" || url.pathname === "/audit/site";
    const isAdmin = url.pathname === "/v1/admin/verify";
    if (request.method !== "POST" || !isChat && !isImage && !isScan && !isTool && !isAdmin) {
      return json({ error: { message: "\u0627\u0633\u062A\u062E\u062F\u0645 POST \u0639\u0644\u0649 /v1/chat/completions \u0623\u0648 /v1/images \u0623\u0648 /v1/tool/tts \u0623\u0648 /v1/tool/stt \u0623\u0648 /v1/tool/embed \u0623\u0648 /v1/scan/url \u0623\u0648 /v1/scan/image \u0623\u0648 /v1/scan/hash" } }, 404, cors);
    }
    if (origin && !allowed.includes("*") && !allowed.includes(origin)) {
      return json({ error: { message: "origin \u0645\u0634 \u0645\u0633\u0645\u0648\u062D" } }, 403, cors);
    }
    const proof = request.headers.get("X-Aql-Proof") || "";
    const [challenge, nonce] = proof.split(".");
    if (!challenge || !nonce || !/^[a-f0-9]{32}$/.test(challenge) || !/^\d{1,12}$/.test(nonce)) {
      return json({ error: { message: "\u0645\u0641\u064A\u0634 \u062A\u062D\u062F\u064A \u0635\u062D\u064A\u062D. \u0627\u0637\u0644\u0628 /challenge \u0627\u0644\u0623\u0648\u0644." } }, 401, cors);
    }
    const stored = await kvGet(env, "ch:" + challenge, st);
    if (!stored) {
      return json({ error: { message: "\u0627\u0644\u062A\u062D\u062F\u064A \u0645\u0646\u062A\u0647\u064A \u0623\u0648 \u0645\u0633\u062A\u062E\u062F\u0645 \u0642\u0628\u0644 \u0643\u062F\u0647." } }, 401, cors);
    }
    const digest = await sha256Hex(challenge + "." + nonce);
    if (!digest.startsWith("0".repeat(difficulty))) {
      return json({ error: { message: "\u062D\u0644 \u0627\u0644\u062A\u062D\u062F\u064A \u063A\u0644\u0637." } }, 401, cors);
    }
    await kvDelete(env, "ch:" + challenge, st);
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    let rl = ipMinuteBump(env, ip, num(env.PER_IP_MINUTE, 20));
    if (!rl.ok) {
      for (let i = 0; i < 4 && !rl.ok; i++) {
        await new Promise((res) => setTimeout(res, 2e3));
        rl = ipMinuteBump(env, ip, num(env.PER_IP_MINUTE, 20));
      }
      if (!rl.ok) {
        return json({ error: { message: "\u0627\u0644\u0637\u0627\u0628\u0648\u0631 \u0645\u0644\u064A\u0627\u0646 \u062F\u0644\u0648\u0642\u062A\u064A \u2014 \u062C\u0631\u0651\u0628 \u0628\u0639\u062F \u062F\u0642\u064A\u0642\u0629.", queued: true, retry_after: 60 } }, 429, { ...cors, "Retry-After": "60" });
      }
    }
    if (isAdmin) {
      const expected = String(env.TEAM_PASSWORD_SHA256 || "").trim().toLowerCase();
      if (!expected) return json({ error: { message: "TEAM_PASSWORD_SHA256 \u0646\u0627\u0642\u0635\u060C \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0634 \u0645\u062A\u0627\u062D." } }, 503, cors);
      const given = await sha256Hex(String(request.headers.get("X-Aql-Team") || ""));
      if (!timingSafeEqual(given, expected)) return json({ error: { message: "\u0643\u0644\u0645\u0629 \u0633\u0631 \u0627\u0644\u0641\u0631\u064A\u0642 \u063A\u0644\u0637." } }, 403, cors);
      const results = await verifyAll(env, 45e3, 4);
      const ok = results.filter((r) => r.ok);
      return json({
        ok: true,
        checked: results.length,
        passed: ok.length,
        failed: results.filter((r) => !r.ok),
        verified: ok.map((r) => ({ id: r.id, ms: r.ms }))
      }, 200, cors);
    }
    const toolPath = url.pathname.replace(/^\/v1/, "");
    if (toolPath === "/tool/search" || toolPath === "/tool/ocr" || toolPath === "/tool/ip" || toolPath === "/tool/tts" || toolPath === "/tool/stt" || toolPath === "/tool/embed" || toolPath === "/tool/iprep" || toolPath === "/tool/probe" || toolPath === "/audit/site") {
      let body2 = {};
      try {
        body2 = await request.json();
      } catch (e) {
        body2 = {};
      }
      if (toolPath === "/tool/search") {
        if (!env.TAVILY_API_KEY) return json({ error: { message: "\u0623\u062F\u0627\u0629 \u0627\u0644\u0628\u062D\u062B \u0645\u0634 \u0645\u062A\u0627\u062D\u0629 (\u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0645\u0634 \u0645\u062A\u0638\u0628\u0637)." } }, 503, cors);
        const q = String(body2 && body2.query || "").trim().slice(0, 400);
        if (!q) return json({ error: { message: "\u0627\u0628\u0639\u062A query." } }, 400, cors);
        const r = await fetchJson("https://api.tavily.com/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ api_key: env.TAVILY_API_KEY, query: q, max_results: Math.min(Number(body2.limit) || 5, 8), include_answer: true, search_depth: "basic" })
        }, 15e3);
        if (!r.ok) return json({ error: { message: "\u0627\u0644\u0628\u062D\u062B \u0645\u0631\u062F\u0651\u0634 (" + r.status + ")" } }, 502, cors);
        const j = r.json || {};
        return json({
          ok: true,
          query: q,
          answer: j.answer || null,
          results: (j.results || []).map((x) => ({ title: x.title || "", url: x.url || "", snippet: String(x.content || "").slice(0, 400) }))
        }, 200, cors);
      }
      if (toolPath === "/tool/ip") {
        if (!env.IPINFO_TOKEN) return json({ error: { message: "\u0623\u062F\u0627\u0629 IP \u0645\u0634 \u0645\u062A\u0627\u062D\u0629 (\u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0645\u0634 \u0645\u062A\u0638\u0628\u0637)." } }, 503, cors);
        const ip2 = String(body2 && body2.ip || "").trim();
        if (!/^[0-9a-fA-F:.]{3,45}$/.test(ip2)) return json({ error: { message: "\u0627\u0628\u0639\u062A ip \u0635\u0627\u0644\u062D." } }, 400, cors);
        const r = await fetchJson("https://ipinfo.io/" + encodeURIComponent(ip2) + "/json?token=" + encodeURIComponent(env.IPINFO_TOKEN), { headers: { Accept: "application/json" } }, 9e3);
        if (!r.ok) return json({ error: { message: "IPinfo \u0645\u0631\u062F\u0651\u0634 (" + r.status + ")" } }, 502, cors);
        const j = r.json || {};
        const out = { ok: true, ip: j.ip || ip2, city: j.city || null, region: j.region || null, country: j.country || null, org: j.org || null, hostname: j.hostname || null, loc: j.loc || null, timezone: j.timezone || null };
        const rep = await abuseIpdb(env, out.ip, st);
        out.reputation = rep.ok ? rep.data : rep.reason === "no_key" ? null : { error: "AbuseIPDB \u0645\u0631\u062F\u0651\u0634 (" + rep.status + ")" };
        return json(out, 200, cors);
      }
      if (toolPath === "/tool/probe") {
        const id2 = String(body2 && body2.model || "").trim();
        const known = allowedModels();
        if (!known.includes(id2)) return json({ error: { message: "\u0645\u0648\u062F\u064A\u0644 \u0645\u0634 \u0641\u064A \u0627\u0644\u0643\u0627\u062A\u0627\u0644\u0648\u062C: " + id2, count: known.length } }, 400, cors);
        const q = await hotBump(env, "q:probe:" + dayKey(), num(env.PROBE_DAILY, 120), 172800, st);
        if (!q.ok) return json({ error: { message: "\u062D\u062F \u0627\u0644\u0641\u062D\u0635 \u0627\u0644\u064A\u0648\u0645\u064A \u062E\u0644\u0635." } }, 429, cors);
        const r = await probe(env, id2);
        if (r.ok) await markVerified(env, id2, r.ms);
        return json({ ok: !!r.ok, model: id2, status: r.status || 200, ms: r.ms || null, error: r.err || null }, 200, cors);
      }
      if (toolPath === "/tool/iprep") {
        if (!env.ABUSEIPDB_API_KEY) return json({ error: { message: "\u0623\u062F\u0627\u0629 \u0633\u0645\u0639\u0629 \u0627\u0644\u0640IP \u0645\u0634 \u0645\u062A\u0627\u062D\u0629 (\u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0645\u0634 \u0645\u062A\u0638\u0628\u0637)." } }, 503, cors);
        const ip2 = String(body2 && body2.ip || "").trim();
        if (!/^[0-9a-fA-F:.]{3,45}$/.test(ip2)) return json({ error: { message: "\u0627\u0628\u0639\u062A ip \u0635\u0627\u0644\u062D." } }, 400, cors);
        const daily = num(env.IPREP_DAILY, 300);
        const q = await hotBump(env, "q:iprep:" + dayKey(), daily, 172800, st);
        if (!q.ok) return json({ error: { message: "\u062D\u062F \u0633\u0645\u0639\u0629 \u0627\u0644\u0640IP \u0627\u0644\u064A\u0648\u0645\u064A \u062E\u0644\u0635 (" + daily + " \u0627\u0633\u062A\u0639\u0644\u0627\u0645).", daily } }, 429, cors);
        const rep = await abuseIpdb(env, ip2, st);
        if (!rep.ok) return json({ error: { message: "AbuseIPDB \u0645\u0631\u062F\u0651\u0634 (" + rep.status + ")" } }, 502, cors);
        return json({ ok: true, ...rep.data, cached: rep.cached }, 200, cors);
      }
      if (toolPath === "/tool/ocr") {
        if (!env.OCR_SPACE_API_KEY) return json({ error: { message: "\u0623\u062F\u0627\u0629 OCR \u0645\u0634 \u0645\u062A\u0627\u062D\u0629 (\u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0645\u0634 \u0645\u062A\u0638\u0628\u0637)." } }, 503, cors);
        const b64 = String(body2 && (body2.image_b64 || body2.image) || "").replace(/^data:[^,]+,/, "");
        if (!b64 || b64.length < 100) return json({ error: { message: "\u0627\u0628\u0639\u062A image_b64 (\u0635\u0648\u0631\u0629 \u0635\u063A\u064A\u0631\u0629\u060C \u0623\u0642\u0644 \u0645\u0646 \u0661 \u0645\u064A\u062C\u0627)." } }, 400, cors);
        if (b64.length > 14e5) return json({ error: { message: "\u0627\u0644\u0635\u0648\u0631\u0629 \u0643\u0628\u064A\u0631\u0629 \u2014 \u062E\u0644\u0651\u064A\u0647\u0627 \u0623\u0642\u0644 \u0645\u0646 \u0661 \u0645\u064A\u062C\u0627." } }, 413, cors);
        const form = new FormData();
        form.append("base64Image", "data:image/png;base64," + b64);
        form.append("language", String(body2 && body2.lang || "ara"));
        form.append("OCREngine", "2");
        form.append("isOverlayRequired", "false");
        const r = await fetchJson("https://api.ocr.space/parse/image", {
          method: "POST",
          headers: { apikey: env.OCR_SPACE_API_KEY },
          body: form
        }, 2e4);
        const j = r.json || {};
        const parsed = (j.ParsedResults || [])[0] || {};
        if (j.IsErroredOnProcessing) return json({ error: { message: String(j.ErrorMessage && (Array.isArray(j.ErrorMessage) ? j.ErrorMessage[0] : j.ErrorMessage) || "OCR \u0641\u0634\u0644").slice(0, 120) } }, 502, cors);
        return json({ ok: true, text: String(parsed.ParsedText || "").slice(0, 8e3), lang: body2 && body2.lang || "ara" }, 200, cors);
      }
      if (toolPath === "/tool/tts") {
        const text2 = String(body2 && body2.text || "").trim().slice(0, 5e3);
        if (!text2) return json({ error: { message: "\u0627\u0628\u0639\u062A text (\u0623\u0642\u0635\u0649 \u0665\u0660\u0660\u0660 \u062D\u0631\u0641)." } }, 400, cors);
        const daily = num(env.TTS_DAILY, 60);
        const q = await hotBump(env, "q:tts:" + dayKey(), daily, 172800, st);
        if (!q.ok) return json({ error: { message: "\u062D\u062F \u0627\u0644\u0635\u0648\u062A \u0627\u0644\u064A\u0648\u0645\u064A \u062E\u0644\u0635 (" + daily + " \u0637\u0644\u0628).", daily, retry_after: 3600 } }, 429, cors);
        if (!env.ELEVENLABS_API_KEY && !env.DEEPGRAM_API_KEY) {
          return json({ error: { message: "\u0623\u062F\u0627\u0629 \u0627\u0644\u0635\u0648\u062A \u0645\u0634 \u0645\u062A\u0627\u062D\u0629 (\u0645\u0641\u064A\u0634 \u0645\u0641\u062A\u0627\u062D \u0645\u062A\u0638\u0628\u0637)." } }, 503, cors);
        }
        const engine = String(body2 && body2.engine || "auto").toLowerCase();
        const tried = [];
        if (engine !== "deepgram") {
          if (!env.ELEVENLABS_API_KEY) {
            tried.push({ engine: "elevenlabs", status: 0, error: "\u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0645\u0634 \u0645\u062A\u0638\u0628\u0637" });
          } else {
            const voice = String(body2 && body2.voice_id || TTS_DEFAULT_VOICE);
            const r = await fetchB64("https://api.elevenlabs.io/v1/text-to-speech/" + encodeURIComponent(voice) + "?output_format=mp3_44100_128", {
              method: "POST",
              headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "Content-Type": "application/json", Accept: "audio/mpeg" },
              body: JSON.stringify({ text: text2, model_id: String(body2 && body2.model_id || "eleven_multilingual_v2"), voice_settings: { stability: 0.5, similarity_boost: 0.75 } })
            }, 3e4);
            if (r.ok && r.bytes > 1e3) {
              return json({ ok: true, engine: "elevenlabs", voice_id: voice, mime: "audio/mpeg", bytes: r.bytes, audio_b64: r.b64 }, 200, cors);
            }
            const paid = r.status === 402 || r.status === 403;
            tried.push({ engine: "elevenlabs", status: r.status, error: paid ? "\u0627\u0644\u0635\u0648\u062A \u062F\u0647 \u0645\u0634 \u0639\u0644\u0649 \u0627\u0644\u062E\u0637\u0629 \u0627\u0644\u0645\u062C\u0627\u0646\u064A\u0629 \u2014 \u0627\u0633\u062A\u062E\u062F\u0645 \u0635\u0648\u062A premade." : "\u0641\u0634\u0644 (" + r.status + ")" });
          }
        }
        if (env.DEEPGRAM_API_KEY && engine !== "elevenlabs") {
          const dmodel = String(body2 && body2.dg_model || "aura-asteria-en");
          const r = await fetchB64("https://api.deepgram.com/v1/speak?model=" + encodeURIComponent(dmodel), {
            method: "POST",
            headers: { Authorization: "Token " + env.DEEPGRAM_API_KEY, "Content-Type": "application/json" },
            body: JSON.stringify({ text: text2 })
          }, 3e4);
          if (r.ok && r.bytes > 1e3) {
            return json({ ok: true, engine: "deepgram", voice_id: dmodel, mime: r.contentType || "audio/mpeg", bytes: r.bytes, audio_b64: r.b64, fallback_from: tried.length ? tried : null }, 200, cors);
          }
          tried.push({ engine: "deepgram", status: r.status, error: "\u0641\u0634\u0644 (" + r.status + ")" });
        }
        if (!tried.length) return json({ error: { message: "\u0623\u062F\u0627\u0629 \u0627\u0644\u0635\u0648\u062A \u0645\u0634 \u0645\u062A\u0627\u062D\u0629 (\u0645\u0641\u064A\u0634 \u0645\u0641\u062A\u0627\u062D \u0645\u062A\u0638\u0628\u0637)." } }, 503, cors);
        return json({ error: { message: "\u0627\u0644\u0635\u0648\u062A \u0645\u0634 \u0631\u0627\u0636\u064A \u064A\u062A\u0648\u0644\u062F \u062F\u0644\u0648\u0642\u062A\u064A \u2014 \u062C\u0631\u0651\u0628 \u0635\u0648\u062A premade \u062A\u0627\u0646\u064A \u0623\u0648 \u0628\u0639\u062F \u0634\u0648\u064A\u0629.", tried } }, 502, cors);
      }
      if (toolPath === "/tool/stt") {
        if (!env.DEEPGRAM_API_KEY) return json({ error: { message: "\u0623\u062F\u0627\u0629 \u0627\u0644\u0635\u0648\u062A\u2192\u0646\u0635 \u0645\u0634 \u0645\u062A\u0627\u062D\u0629 (\u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0645\u0634 \u0645\u062A\u0638\u0628\u0637)." } }, 503, cors);
        const b64 = String(body2 && (body2.audio_b64 || body2.audio) || "").replace(/^data:[^,]+,/, "");
        if (!b64 || b64.length < 100) return json({ error: { message: "\u0627\u0628\u0639\u062A audio_b64 (\u0635\u0648\u062A \u0635\u063A\u064A\u0631\u060C \u0623\u0642\u0644 \u0645\u0646 \u0664 \u0645\u064A\u062C\u0627)." } }, 400, cors);
        if (b64.length > 56e5) return json({ error: { message: "\u0627\u0644\u0635\u0648\u062A \u0643\u0628\u064A\u0631 \u2014 \u062E\u0644\u0651\u064A\u0647 \u0623\u0642\u0644 \u0645\u0646 \u0664 \u0645\u064A\u062C\u0627." } }, 413, cors);
        const daily = num(env.STT_DAILY, 60);
        const q = await hotBump(env, "q:stt:" + dayKey(), daily, 172800, st);
        if (!q.ok) return json({ error: { message: "\u062D\u062F \u0627\u0644\u062A\u0641\u0631\u064A\u063A \u0627\u0644\u0635\u0648\u062A\u064A \u0627\u0644\u064A\u0648\u0645\u064A \u062E\u0644\u0635 (" + daily + " \u0637\u0644\u0628).", daily, retry_after: 3600 } }, 429, cors);
        let bin;
        try {
          bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        } catch (e) {
          return json({ error: { message: "audio_b64 \u0645\u0634 base64 \u0635\u0627\u0644\u062D." } }, 400, cors);
        }
        const lang = String(body2 && body2.lang || "ar");
        const model2 = String(body2 && body2.model || "nova-3");
        const target = "https://api.deepgram.com/v1/listen?model=" + encodeURIComponent(model2) + "&smart_format=true&language=" + encodeURIComponent(lang);
        const r = await fetchJson(target, {
          method: "POST",
          headers: { Authorization: "Token " + env.DEEPGRAM_API_KEY, "Content-Type": String(body2 && body2.mime || "audio/wav") },
          body: bin
        }, 3e4);
        if (!r.ok) return json({ error: { message: "Deepgram \u0645\u0631\u062F\u0651\u0634 (" + r.status + ")" } }, 502, cors);
        const j = r.json || {};
        const channel = ((j.results || {}).channels || [])[0] || {};
        const best = (channel.alternatives || [])[0] || {};
        return json({
          ok: true,
          text: String(best.transcript || "").slice(0, 8e3),
          confidence: typeof best.confidence === "number" ? best.confidence : null,
          words: (best.words || []).length,
          lang,
          model: model2,
          duration: (j.metadata || {}).duration || null
        }, 200, cors);
      }
      if (toolPath === "/tool/embed") {
        if (!env.AI) return json({ error: { message: "Workers AI \u0645\u0634 \u0645\u0631\u0628\u0648\u0637 \u0639\u0644\u0649 \u0627\u0644\u0640worker." } }, 503, cors);
        const raw = body2 && (body2.text || body2.input);
        const list = (Array.isArray(raw) ? raw : [raw]).map((x) => String(x || "").trim().slice(0, 2e3)).filter(Boolean).slice(0, 16);
        if (!list.length) return json({ error: { message: "\u0627\u0628\u0639\u062A text \u0623\u0648 input (\u0646\u0635\u060C \u0623\u0648 \u0645\u0635\u0641\u0648\u0641\u0629 \u0646\u0635\u0648\u0635 \u0644\u062D\u062F \u0661\u0666)." } }, 400, cors);
        const daily = num(env.EMBED_DAILY, 200);
        const q = await hotBump(env, "q:embed:" + dayKey(), daily, 172800, st);
        if (!q.ok) return json({ error: { message: "\u062D\u062F \u0627\u0644\u062A\u0645\u062B\u064A\u0644\u0627\u062A \u0627\u0644\u064A\u0648\u0645\u064A \u062E\u0644\u0635 (" + daily + " \u0637\u0644\u0628).", daily } }, 429, cors);
        let out;
        try {
          out = await env.AI.run("@cf/baai/bge-base-en-v1.5", { text: list });
        } catch (e) {
          return json({ error: { message: "Workers AI \u0645\u0631\u062F\u0651\u0634: " + String(e && e.message || e).slice(0, 120) } }, 502, cors);
        }
        const vecs = out && (out.data || out.result && out.result.data) || [];
        return json({
          ok: true,
          model: "@cf/baai/bge-base-en-v1.5",
          count: vecs.length,
          dims: (vecs[0] || []).length,
          embeddings: vecs.map((v) => Array.from(v).map((x) => Math.round(Number(x) * 1e6) / 1e6))
        }, 200, cors);
      }
      if (toolPath === "/audit/site") {
        let target = String(body2 && body2.url || "").trim();
        if (!/^https?:\/\//i.test(target)) return json({ error: { message: "\u0644\u0627\u0632\u0645 URL \u064A\u0628\u062F\u0623 \u0628\u0640http:// \u0623\u0648 https://" } }, 400, cors);
        let u;
        try {
          u = new URL(target);
        } catch (e) {
          return json({ error: { message: "URL \u063A\u0644\u0637" } }, 400, cors);
        }
        if (!/^https?:$/.test(u.protocol)) return json({ error: { message: "\u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 \u0645\u0634 \u0645\u0633\u0645\u0648\u062D" } }, 400, cors);
        const UA = { "User-Agent": "aql-audit/1.0" };
        const base = u.origin;
        const host = u.hostname;
        const redirects = [];
        let res = null, cur = u.href;
        for (let i = 0; i < 5; i++) {
          const r = await fetch(cur, { method: "GET", redirect: "manual", headers: UA });
          redirects.push({ url: cur, status: r.status, location: r.headers.get("location") || null });
          if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
            cur = new URL(r.headers.get("location"), cur).href;
            if (!/^https?:/i.test(cur)) break;
            continue;
          }
          res = r;
          break;
        }
        const headers = {};
        if (res) for (const [k, v] of res.headers.entries()) headers[k.toLowerCase()] = v;
        const setCookie = res ? res.headers.getSetCookie ? res.headers.getSetCookie() : [] : [];
        const cookies = setCookie.map((c) => {
          const parts = c.split(";").map((x) => x.trim());
          const name = parts[0].split("=")[0];
          const low = parts.map((x) => x.toLowerCase());
          return { name, secure: low.includes("secure"), http_only: low.includes("httponly"), same_site: (low.find((x) => x.startsWith("samesite=")) || "").split("=")[1] || null };
        });
        let html = "";
        if (res) {
          try {
            html = await res.text();
          } catch (e) {
          }
        }
        const probePaths = [
          "/.git/config",
          "/.env",
          "/backup.zip",
          "/admin",
          "/phpinfo.php",
          "/server-status",
          "/.svn/entries",
          "/db.sql",
          "/wp-config.php.bak",
          "/crossdomain.xml",
          "/.well-known/security.txt",
          "/robots.txt",
          "/sitemap.xml"
        ];
        const probes = await Promise.all(probePaths.map(async (path) => {
          try {
            const r = await fetch(base + path, { method: "GET", redirect: "manual", headers: UA });
            let snippet = "";
            if (r.status === 200) {
              try {
                snippet = (await r.text()).slice(0, 160).replace(/\s+/g, " ");
              } catch (e) {
              }
            }
            return { path, status: r.status, exposed: r.status === 200, snippet };
          } catch (e) {
            return { path, status: 0, exposed: false, snippet: "" };
          }
        }));
        const dirs = await Promise.all(["/assets/", "/img/"].map(async (path) => {
          try {
            const r = await fetch(base + path, { method: "GET", redirect: "manual", headers: UA });
            let listing = false, sample = "";
            if (r.status === 200) {
              const t = (await r.text()).slice(0, 3e3);
              listing = /<title>\s*Index of|Directory listing for|\[To Parent Directory\]/i.test(t);
              sample = (t.match(/<a [^>]*href="[^"]+"/g) || []).slice(0, 5).join(" ");
            }
            return { path, status: r.status, listing, sample: sample.slice(0, 200) };
          } catch (e) {
            return { path, status: 0, listing: false, sample: "" };
          }
        }));
        const wwwHost = /^www\./i.test(host) ? host.replace(/^www\./i, "") : "www." + host;
        let www = null;
        try {
          const r = await fetch("https://" + wwwHost + "/", { method: "GET", redirect: "manual", headers: UA });
          www = { host: wwwHost, resolves: true, status: r.status, location: r.headers.get("location") || null };
        } catch (e) {
          www = { host: wwwHost, resolves: false, status: 0, location: null };
        }
        let httpProbe2 = null;
        try {
          const r = await fetch("http://" + host + "/", { method: "GET", redirect: "manual", headers: UA });
          httpProbe2 = { status: r.status, location: r.headers.get("location") || null, to_https: /^https:/i.test(r.headers.get("location") || "") };
        } catch (e) {
          httpProbe2 = { status: 0, location: null, to_https: false };
        }
        const rnd = Math.random().toString(36).slice(2, 10);
        let notFound = { path: "/pg-404-test-" + rnd, status: 0, leaks: [], body_bytes: 0 };
        try {
          const r = await fetch(base + "/pg-404-test-" + rnd, { method: "GET", redirect: "manual", headers: UA });
          const t = await r.text();
          const leaks = [];
          if (/\b(nginx|apache|iis|lighttpd|caddy)\/[\d.]+/i.test(t)) leaks.push("\u0646\u0633\u062E\u0629 \u0627\u0644\u0633\u064A\u0631\u0641\u0631 \u0641\u064A \u0627\u0644\u0631\u062F");
          if (/stack trace|at [\w$.]+ \(.*:\d+:\d+\)/i.test(t)) leaks.push("stack trace");
          if (/\/(var|home|usr|srv)\/[\w./-]+/.test(t)) leaks.push("\u0645\u0633\u0627\u0631 \u0643\u0627\u0645\u0644 \u0639\u0644\u0649 \u0627\u0644\u0633\u064A\u0631\u0641\u0631");
          if (/SQL syntax|mysql_|pg_query|ORA-\d{5}/i.test(t)) leaks.push("\u0623\u062E\u0637\u0627\u0621 \u0642\u0627\u0639\u062F\u0629 \u0628\u064A\u0627\u0646\u0627\u062A");
          if (/PHP Warning|Notice:|Fatal error/i.test(t)) leaks.push("\u0623\u062E\u0637\u0627\u0621 PHP");
          notFound = { path: "/pg-404-test-" + rnd, status: r.status, leaks, body_bytes: t.length };
        } catch (e) {
        }
        let openRedirect = null;
        try {
          const probe2 = base + "/?next=https://example.org&redirect=https://example.org&url=https://example.org";
          const r = await fetch(probe2, { method: "GET", redirect: "manual", headers: UA });
          const loc = r.headers.get("location") || "";
          let offsite = false;
          try {
            offsite = !!loc && new URL(loc, base).hostname !== host;
          } catch (e) {
          }
          openRedirect = { status: r.status, location: loc || null, offsite };
        } catch (e) {
          openRedirect = null;
        }
        let methods = null;
        try {
          const r = await fetch(base + "/", { method: "OPTIONS", headers: UA });
          methods = { status: r.status, allow: r.headers.get("allow") || null, acao: r.headers.get("access-control-allow-origin") || null, acam: r.headers.get("access-control-allow-methods") || null };
        } catch (e) {
        }
        const corsProbe = await (async () => {
          try {
            const r = await fetch(base + "/", { headers: { Origin: "https://audit.example", "User-Agent": "aql-audit/1.0" } });
            return { status: r.status, allow_origin: r.headers.get("access-control-allow-origin") || null, allow_credentials: r.headers.get("access-control-allow-credentials") || null };
          } catch (e) {
            return null;
          }
        })();
        const pick = /* @__PURE__ */ __name((re) => {
          const m = html.match(re);
          return m ? m[1].trim().slice(0, 200) : null;
        }, "pick");
        const all = /* @__PURE__ */ __name((re) => html.match(re) || [], "all");
        const imgTags = all(/<img\b[^>]*>/gi);
        const extScripts = all(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi).map((tag) => {
          const src = (tag.match(/src=["']([^"']+)["']/i) || [])[1] || "";
          let h = "";
          try {
            h = new URL(src, base).hostname;
          } catch (e) {
          }
          const integrity = (tag.match(/integrity=["']([^"']+)["']/i) || [])[1] || null;
          return { src: src.slice(0, 200), host: h, integrity };
        }).slice(0, 20);
        const forms = all(/<form\b[^>]*>/gi).map((tag) => {
          const action = (tag.match(/action=["']([^"']*)["']/i) || [])[1] || "";
          const method = ((tag.match(/method=["']([^"']*)["']/i) || [])[1] || "get").toLowerCase();
          let insecure = false;
          try {
            const a = new URL(action || "", u.href);
            insecure = a.protocol === "http:";
          } catch (e) {
          }
          return { action: action.slice(0, 200), method, insecure };
        }).slice(0, 10);
        const emails = [...new Set(all(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi))].slice(0, 5);
        const libs = [];
        for (const [name, re] of [["jquery", /jquery[.-]?v?([\d.]+)/i], ["bootstrap", /bootstrap[.-]?v?([\d.]+)/i], ["react", /react@?([\d.]+)/i], ["vue", /vue@?([\d.]+)/i], ["angular", /angular[.-]?v?([\d.]+)/i], ["fontawesome", /font-?awesome[.-]?v?([\d.]+)/i]]) {
          const m = html.match(re);
          if (m) libs.push({ name, version: m[1] || null });
        }
        const comments = all(/<!--([\s\S]{0,120}?)-->/g).map((c) => c.replace(/<!--|-->/g, "").trim()).filter(Boolean).slice(0, 5);
        const content = {
          html_bytes: html.length,
          lang: pick(/<html[^>]*\blang=["']([^"']+)["']/i),
          title: pick(/<title[^>]*>([^<]{0,200})/i),
          meta_description: pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i),
          meta_viewport: pick(/<meta[^>]+name=["']viewport["'][^>]+content=["']([^"']*)["']/i),
          images_total: imgTags.length,
          images_no_alt: imgTags.filter((t) => !/\balt=/i.test(t)).length,
          inline_scripts: all(/<script\b(?![^>]*\bsrc=)[^>]*>/gi).length,
          external_scripts: extScripts,
          forms,
          emails,
          generator: pick(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']*)["']/i),
          libs,
          comments
        };
        const cache = {
          "cache-control": headers["cache-control"] || null,
          expires: headers["expires"] || null,
          etag: headers["etag"] || null,
          age: headers["age"] || null
        };
        const findings = [];
        if (u.protocol === "http:") findings.push({ level: "high", text: "\u0627\u0644\u0645\u0648\u0642\u0639 \u0628\u064A\u0634\u062A\u063A\u0644 \u0639\u0644\u0649 HTTP \u0645\u0646 \u063A\u064A\u0631 \u062A\u0634\u0641\u064A\u0631." });
        if (httpProbe2 && httpProbe2.status && !httpProbe2.to_https) findings.push({ level: "high", text: "\u0646\u0633\u062E\u0629 http \u0645\u0634 \u0628\u062A\u062D\u0648\u0651\u0644 \u0644\u0640https." });
        if (!headers["strict-transport-security"] && u.protocol === "https:") findings.push({ level: "medium", text: "HSTS \u0645\u0634 \u0645\u062A\u0638\u0628\u0637." });
        if (!headers["content-security-policy"]) findings.push({ level: "low", text: "\u0645\u0641\u064A\u0634 Content-Security-Policy." });
        if (!headers["x-content-type-options"]) findings.push({ level: "low", text: "\u0645\u0641\u064A\u0634 X-Content-Type-Options: nosniff." });
        if (!headers["x-frame-options"] && !(headers["content-security-policy"] || "").includes("frame-ancestors")) findings.push({ level: "low", text: "\u0645\u0641\u064A\u0634 X-Frame-Options \u0648\u0644\u0627 frame-ancestors (\u0642\u0627\u0628\u0644 \u0644\u0644\u062A\u0636\u0645\u064A\u0646 \u0641\u064A iframe)." });
        if (!headers["referrer-policy"]) findings.push({ level: "low", text: "\u0645\u0641\u064A\u0634 Referrer-Policy." });
        if (headers["x-powered-by"]) findings.push({ level: "low", text: "\u0627\u0644\u0633\u064A\u0631\u0641\u0631 \u0628\u064A\u0641\u0635\u062D \u0639\u0646 \u062A\u0642\u0646\u064A\u062A\u0647: " + headers["x-powered-by"] });
        for (const c of cookies) {
          if (!c.secure) findings.push({ level: "medium", text: "\u0643\u0648\u0643\u064A \xAB" + c.name + "\xBB \u0645\u0634 Secure." });
          if (!c.http_only) findings.push({ level: "medium", text: "\u0643\u0648\u0643\u064A \xAB" + c.name + "\xBB \u0645\u0634 HttpOnly." });
        }
        for (const p of probes) if (p.exposed) findings.push({ level: "high", text: "\u0645\u0633\u0627\u0631 \u0645\u0643\u0634\u0648\u0641: " + p.path });
        for (const d of dirs) if (d.listing) findings.push({ level: "high", text: "\u0641\u0647\u0631\u0633 \u0645\u062C\u0644\u062F \u0645\u0641\u062A\u0648\u062D: " + d.path });
        if (corsProbe && corsProbe.allow_origin === "*") findings.push({ level: "medium", text: "CORS \u0645\u0641\u062A\u0648\u062D \u0644\u0644\u0643\u0644 (*)." });
        if (methods && methods.allow && /TRACE|PUT|DELETE/i.test(methods.allow)) findings.push({ level: "medium", text: "\u0637\u0631\u0642 \u0648\u0627\u0633\u0639\u0629 \u0645\u0633\u0645\u0648\u062D\u0629: " + methods.allow });
        if (openRedirect && openRedirect.offsite) findings.push({ level: "high", text: "open redirect: \u0627\u0644\u0628\u0627\u0631\u0627\u0645\u062A\u0631 \u0628\u064A\u0631\u062C\u0651\u0639 Location \u0628\u0631\u0651\u0647 \u0627\u0644\u062F\u0648\u0645\u064A\u0646." });
        for (const l of notFound.leaks) findings.push({ level: "medium", text: "\u0635\u0641\u062D\u0629 \u0627\u0644\u062E\u0637\u0623 \u0628\u062A\u0633\u0631\u0651\u0628: " + l });
        if (content.images_no_alt > 0) findings.push({ level: "low", text: content.images_no_alt + " \u0635\u0648\u0631\u0629 \u0645\u0646 \u063A\u064A\u0631 alt." });
        for (const s of content.external_scripts) if (!s.integrity && s.host && s.host !== host) findings.push({ level: "low", text: "\u0633\u0643\u0631\u0628\u062A \u062E\u0627\u0631\u062C\u064A \u0645\u0646 \u063A\u064A\u0631 integrity: " + s.host });
        for (const f of content.forms) if (f.insecure) findings.push({ level: "high", text: "\u0641\u0648\u0631\u0645 \u0628\u064A\u0628\u0639\u062A \u0639\u0644\u0649 http: " + f.action });
        return json({
          ok: true,
          url: u.href,
          final_url: redirects.length ? redirects[redirects.length - 1].url : u.href,
          status: res ? res.status : null,
          redirects,
          headers,
          cookies,
          probes,
          dirs,
          www,
          http: httpProbe2,
          not_found: notFound,
          open_redirect: openRedirect,
          methods,
          cors: corsProbe,
          content,
          cache,
          title: content.title,
          findings,
          note: "TLS/\u0627\u0644\u0634\u0647\u0627\u062F\u0629 \u0648\u0625\u0635\u062F\u0627\u0631\u0627\u062A \u0627\u0644\u0634\u064A\u0641\u0631\u0629 \u0645\u0634 \u0628\u062A\u062A\u0642\u0631\u064A \u0645\u0646 \u0627\u0644\u0640worker (\u0645\u0641\u064A\u0634 \u0648\u0635\u0648\u0644 \u0644\u0644\u0634\u0647\u0627\u062F\u0629) \u2014 \u062A\u062A\u062C\u0627\u0628 \u0645\u0646 crt.sh \u0623\u0648 \u0627\u0644\u0645\u062A\u0635\u0641\u062D. Google Safe Browsing \u0645\u0634 \u0645\u062A\u0627\u062D \u0645\u062C\u0627\u0646\u064B\u0627."
        }, 200, cors);
      }
    }
    const isScanImage = url.pathname === "/v1/scan/image" || url.pathname === "/scan/image";
    if (isScanImage) {
      const ctype = String(request.headers.get("Content-Type") || "").toLowerCase();
      let input = null;
      if (ctype.startsWith("multipart/form-data")) {
        const declared = num(request.headers.get("Content-Length"), 0);
        if (declared > IMAGE_SCAN_MAX_BYTES + 8192) {
          return json({ error: { message: "\u0627\u0644\u0635\u0648\u0631\u0629 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0665 \u0645\u064A\u062C\u0627." } }, 413, cors);
        }
        let form = null;
        try {
          form = await request.formData();
        } catch (e) {
          return json({ error: { message: "multipart \u063A\u0644\u0637" } }, 400, cors);
        }
        const file = form.get("image") || form.get("file") || form.get("media");
        if (!file || typeof file !== "object" || typeof file.arrayBuffer !== "function") {
          return json({ error: { message: "\u0645\u0641\u064A\u0634 \u0635\u0648\u0631\u0629 \u0641\u064A \u0627\u0644\u0637\u0644\u0628 (\u0627\u0633\u0645 \u0627\u0644\u062D\u0642\u0644: image \u0623\u0648 file)." } }, 400, cors);
        }
        const buf = new Uint8Array(await file.arrayBuffer());
        if (buf.length > IMAGE_SCAN_MAX_BYTES) {
          return json({ error: { message: "\u0627\u0644\u0635\u0648\u0631\u0629 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0665 \u0645\u064A\u062C\u0627." } }, 413, cors);
        }
        input = { bytes: buf, contentType: file.type || "application/octet-stream", filename: file.name || "image" };
      } else {
        const raw = await request.text();
        if (raw.length > Math.ceil(IMAGE_SCAN_MAX_BYTES * 4 / 3) + 8192) {
          return json({ error: { message: "\u0627\u0644\u0635\u0648\u0631\u0629 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0665 \u0645\u064A\u062C\u0627." } }, 413, cors);
        }
        let imgBody = null;
        try {
          imgBody = JSON.parse(raw);
        } catch (e) {
          return json({ error: { message: "JSON \u063A\u0644\u0637" } }, 400, cors);
        }
        const got = await imageInputFromBody(imgBody);
        if (got.error) {
          return json({ error: { message: got.error === "bad_base64" ? "\u0627\u0644\u0635\u0648\u0631\u0629 \u0645\u0634 base64 \u0635\u0627\u0644\u062D" : "\u0627\u0628\u0639\u062A \u0635\u0648\u0631\u0629 multipart \u0623\u0648 image_b64" } }, 400, cors);
        }
        if (got.bytes.length > IMAGE_SCAN_MAX_BYTES) {
          return json({ error: { message: "\u0627\u0644\u0635\u0648\u0631\u0629 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0665 \u0645\u064A\u062C\u0627." } }, 413, cors);
        }
        input = got;
      }
      const quota = await hotBump(env, "q:sightengine:" + dayKey(), num(env.SIGHTENGINE_DAILY, 80), 172800, st);
      if (!quota.ok) {
        return json({
          verdict: VERDICT_UNKNOWN,
          ai_generated: null,
          score_pct: null,
          models_used: [],
          checked_at: (/* @__PURE__ */ new Date()).toISOString(),
          error: { message: "\u0648\u0635\u0644\u0646\u0627 \u0633\u0642\u0641 \u0641\u062D\u0635 \u0627\u0644\u0635\u0648\u0631 \u0627\u0644\u0646\u0647\u0627\u0631\u062F\u0629. \u062C\u0631\u0651\u0628 \u0628\u0643\u0631\u0629." }
        }, 429, cors);
      }
      const r = await scanImage(env, input);
      return json(r, 200, { ...cors, "X-Aql-Kv": kvHeader(st) });
    }
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return json({ error: { message: "\u0627\u0644\u0637\u0644\u0628 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0627\u0644\u0645\u0633\u0645\u0648\u062D (\u0666\u0664 \u0643\u064A\u0644\u0648)." } }, 413, cors);
    }
    let body;
    try {
      body = JSON.parse(text);
    } catch (e) {
      return json({ error: { message: "JSON \u063A\u0644\u0637" } }, 400, cors);
    }
    const vision = payloadHasImage(body);
    if (url.pathname === "/v1/lookup/domain" || url.pathname === "/lookup/domain") {
      const r = await lookupDomain(env, String(body.url || ""), st, !!body.fresh);
      const code = r.ok ? 200 : 400;
      return json(r, code, { ...cors, "X-Aql-Kv": kvHeader(st) });
    }
    if (url.pathname === "/v1/scan/url" || url.pathname === "/scan/url") {
      let r;
      try {
        r = await scanUrl(String(body.url || ""), env);
      } catch (e) {
        r = {
          url: String(body.url || ""),
          verdict: "unknown",
          score: 0,
          reasons: [],
          sources: {},
          error: { message: "\u0641\u062D\u0635 \u0627\u0644\u0631\u0627\u0628\u0637 \u0648\u0642\u0639 \u0641\u064A \u0627\u0644\u0628\u0631\u0648\u0643\u0633\u064A: " + String(e && e.message || e).slice(0, 120) }
        };
      }
      return json(r, 200, { ...cors, "X-Aql-Kv": kvHeader(st) });
    }
    if (url.pathname === "/v1/scan/virustotal" || url.pathname === "/scan/virustotal") {
      const r = await scanVirusTotal(env, String(body.url || ""), st);
      const bad = r.error && r.error.code === "bad_url";
      const code = r.status || (r.ok ? 200 : bad ? 400 : 502);
      return json(r, code, { ...cors, "X-Aql-Kv": kvHeader(st) });
    }
    if (url.pathname === "/v1/scan/virustotal/file" || url.pathname === "/scan/virustotal/file") {
      const r = await scanVirusTotalHash(env, String(body.hash || body.sha256 || ""), st);
      const bad = r.error && r.error.code === "bad_hash";
      const code = r.status || (r.ok ? 200 : bad ? 400 : 502);
      return json(r, code, { ...cors, "X-Aql-Kv": kvHeader(st) });
    }
    if (url.pathname === "/v1/scan/file" || url.pathname === "/scan/file") {
      let r;
      try {
        r = await scanFileMulti(env, body, st);
      } catch (e) {
        r = { ok: false, hash: String(body.hash || ""), error: { message: "\u0641\u062D\u0635 \u0627\u0644\u0645\u0644\u0641 \u0648\u0642\u0639 \u0641\u064A \u0627\u0644\u0628\u0631\u0648\u0643\u0633\u064A: " + String(e && e.message || e).slice(0, 120) } };
      }
      return json(r, r.ok ? 200 : 400, { ...cors, "X-Aql-Kv": kvHeader(st) });
    }
    if (url.pathname === "/v1/scan/hash" || url.pathname === "/scan/hash") {
      const r = await scanHash(String(body.hash || ""));
      return json(r, 200, { ...cors, "X-Aql-Kv": kvHeader(st) });
    }
    if (isImage) return handleImage(env, body, cors, st);
    if (Array.isArray(body.messages) && body.messages.length) {
      const lastMsg = body.messages[body.messages.length - 1] || {};
      const rawText = typeof lastMsg.content === "string" ? lastMsg.content : Array.isArray(lastMsg.content) ? lastMsg.content.filter((p) => p && p.type === "text").map((p) => p.text || "").join(" ") : "";
      const urls = [...new Set(String(rawText).match(/https?:\/\/[^\s<>"')\]]+/gi) || [])].slice(0, 2);
      if (urls.length) {
        const lines = [];
        for (const u of urls) {
          try {
            const r = await Promise.race([scanUrl(u, env), new Promise((res) => setTimeout(() => res(null), 6e3))]);
            if (!r) {
              lines.push("- " + u + ": \u0627\u0644\u0641\u062D\u0635 \u062E\u062F \u0648\u0642\u062A \u0623\u0637\u0648\u0644 \u0645\u0646 \u0666 \u062B\u0648\u0627\u0646\u064A.");
              continue;
            }
            const label = { malicious: "\u062E\u0628\u064A\u062B", suspicious: "\u0645\u0634\u0628\u0648\u0647", clean: "\u0645\u0641\u064A\u0647\u0648\u0634 \u062D\u0627\u062C\u0629 \u0638\u0627\u0647\u0631\u0629", unknown: "\u0645\u0634 \u0645\u0639\u0631\u0648\u0641", invalid: "\u0631\u0627\u0628\u0637 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D" }[r.verdict] || r.verdict;
            const why = (r.reasons || []).filter((x) => x && x.weight > 0).slice(0, 3).map((x) => x.detail).join("\u061B ");
            lines.push("- " + u + ": " + label + (why ? " \u2014 " + why : ""));
          } catch (e) {
            lines.push("- " + u + ": \u0627\u0644\u0641\u062D\u0635 \u0648\u0642\u0639 (" + String(e && e.message || e).slice(0, 60) + ")");
          }
        }
        body.messages = [
          { role: "system", content: "\u0646\u062A\u064A\u062C\u0629 \u0641\u062D\u0635 \u0627\u0644\u0631\u0648\u0627\u0628\u0637 \u0627\u0644\u0644\u064A \u0641\u064A \u0631\u0633\u0627\u0644\u0629 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 (\u0645\u062D\u0631\u0643 PhoneGuard\u060C \u0646\u062A\u064A\u062C\u0629 \u0622\u0644\u064A\u0629 \u0645\u0634 \u062D\u0643\u0645 \u0646\u0647\u0627\u0626\u064A):\n" + lines.join("\n") + "\n\u0644\u062E\u0651\u0635\u0647\u0627 \u0641\u064A \u0633\u0637\u0631\u064A\u0646 \u0628\u0627\u0644\u0639\u0631\u0628\u064A \u0641\u064A \u0622\u062E\u0631 \u0631\u062F\u0643\u060C \u0648\u0642\u0648\u0644 \u0625\u0646\u0647\u0627 \u0646\u062A\u064A\u062C\u0629 \u0641\u062D\u0635 \u0622\u0644\u064A." },
          ...body.messages
        ];
      }
    }
    if (!body.model || String(body.model).toLowerCase() === "auto") {
      const msgs = Array.isArray(body.messages) ? body.messages : [];
      const hasImg = msgs.some((m) => Array.isArray(m && m.content) && m.content.some((p) => p && p.type === "image_url"));
      body.model = pickAutoModel(msgs, hasImg);
    }
    const { id, def, model } = pickProvider(body.model);
    if (!id || !def) {
      return json({ error: { message: "\u0627\u0633\u0645 \u0627\u0644\u0645\u0648\u062F\u064A\u0644 \u0644\u0627\u0632\u0645 \u064A\u0628\u062F\u0623 \u0628\u0645\u0632\u0648\u062F \u0645\u0639\u0631\u0648\u0641: " + Object.keys(PROVIDERS).join(" / ") } }, 400, cors);
    }
    if (!def.models.includes(model)) {
      return json({ error: { message: "\u0627\u0644\u0645\u0648\u062F\u064A\u0644 \u062F\u0647 \u0645\u0634 \u0645\u0633\u0645\u0648\u062D \u0639\u0644\u0649 \u0627\u0644\u0628\u0631\u0648\u0643\u0633\u064A: " + model } }, 400, cors);
    }
    const pool = keysFor(env, def);
    if (!pool.length) {
      return json({ error: { message: "\u0627\u0644\u0645\u0632\u0648\u062F " + id + " \u0645\u0634 \u0645\u062A\u0638\u0628\u0637 \u0639\u0644\u0649 \u0627\u0644\u0628\u0631\u0648\u0643\u0633\u064A." } }, 503, cors);
    }
    const day = dayKey();
    const globalLimit = num(env.GLOBAL_DAILY, 800);
    const perKeyLimit = num(env.PER_KEY_DAILY, 150);
    const g = await hotBump(env, `q:global:${day}`, globalLimit, 172800, st);
    if (!g.ok) {
      return json({ error: { message: "\u062E\u0644\u0635 \u062D\u062F \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645 \u0627\u0644\u064A\u0648\u0645\u064A \u0644\u0644\u0628\u0631\u0648\u0643\u0633\u064A \u0643\u0644\u0647. \u062C\u0631\u0651\u0628 \u0628\u0643\u0631\u0629 \u0623\u0648 \u062D\u0637 \u0645\u0641\u062A\u0627\u062D\u0643 \u0645\u0646 \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A." } }, 429, cors);
    }
    const hot = hotState(env);
    const sessionId = String(request.headers.get("X-Aql-Session") || "");
    let dedupeKey = "";
    if (!vision && sessionId && body && Array.isArray(body.messages) && body.messages.length) {
      dedupeKey = await sha256Hex(sessionId + "|" + String(body.model || "") + "|" + JSON.stringify(body.messages));
      const running = CHAT_INFLIGHT.get(dedupeKey);
      if (running) {
        try {
          const shared = await running;
          return new Response(shared.body, { status: 200, headers: { ...shared.headers, ...cors, "X-Aql-Dedup": "1" } });
        } catch (e) {
        }
      }
    }
    const sick = hot.sick || (hot.sick = /* @__PURE__ */ new Map());
    const now = Date.now();
    const fingerprint = /* @__PURE__ */ __name((pid, i, key) => {
      let h = 2166136261;
      for (let j = 0; j < key.length; j++) {
        h ^= key.charCodeAt(j);
        h = Math.imul(h, 16777619);
      }
      return pid + ":" + i + ":" + (h >>> 0).toString(36);
    }, "fingerprint");
    const order = [];
    let sickSkipped = 0;
    const addProvider = /* @__PURE__ */ __name((pid, modelName, isFallback) => {
      const pdef = PROVIDERS[pid];
      if (!pdef || !pdef.models.includes(modelName)) return;
      keysFor(env, pdef).forEach((k, i) => {
        const fp = fingerprint(pid, i, k);
        const until = sick.get(fp) || 0;
        if (until > now) {
          if (!isFallback) sickSkipped++;
          return;
        }
        order.push({ pid, pdef, modelName, key: k, index: i, fp, fallback: isFallback });
      });
    }, "addProvider");
    const pinnedByCaller = body.pin === true || body.fallback === false;
    const pinned = vision || pinnedByCaller;
    addProvider(id, model, false);
    if (vision) {
      for (const vm of VISION_MODELS) {
        const cut = vm.indexOf("/");
        const vpid = vm.slice(0, cut);
        if (vpid === id && vm.slice(cut + 1) === model) continue;
        addProvider(vpid, vm.slice(cut + 1), true);
      }
    }
    if (!pinned || vision) {
      const fbs = (FALLBACKS[id] || []).slice();
      const shift = fbs.length ? rotation % fbs.length : 0;
      const rotated = fbs.slice(shift).concat(fbs.slice(0, shift));
      for (const fb of rotated) {
        const cut = fb.indexOf("/");
        addProvider(fb.slice(0, cut), fb.slice(cut + 1), true);
      }
    }
    if (body && typeof body.max_tokens === "number" && body.max_tokens > 0 && body.max_tokens < 400) body.max_tokens = 400;
    else if (body && body.max_tokens === void 0 && body.max_completion_tokens === void 0) body.max_tokens = 800;
    const upstreamBody = { ...body };
    for (const k of PROXY_OWNED) delete upstreamBody[k];
    delete upstreamBody.model;
    const baseHeaders = /* @__PURE__ */ __name(() => ({ "Content-Type": "application/json; charset=utf-8", "X-Aql-Kv": kvHeader(st) }), "baseHeaders");
    const runOne = /* @__PURE__ */ __name(async (a) => {
      const slot = await hotBump(env, `q:key:${a.pid}:${a.index}:${day}`, perKeyLimit, 172800, st);
      if (!slot.ok) return { quota: true };
      const t0 = Date.now();
      const payload = { ...upstreamBody, model: a.modelName, stream: false };
      if (a.pid === "cf") {
        let out2;
        try {
          out2 = await env.AI.run(a.modelName, cfParams(payload));
        } catch (e) {
          const msg = String(e && e.message || e).replace(/\s+/g, " ").slice(0, 240);
          return { status: 502, body: JSON.stringify({ error: { message: "Workers AI: " + msg } }) };
        }
        if (out2 && out2.choices) return { ok: true, body: JSON.stringify(out2), a, ms: Date.now() - t0 };
        const txt = cfText(out2);
        if (!txt) return { status: 502, body: JSON.stringify({ error: { message: "Workers AI: \u0631\u062F \u0641\u0627\u0636\u064A \u0645\u0646 " + a.modelName } }) };
        const shaped = {
          id: "cf-" + Date.now().toString(36),
          object: "chat.completion",
          model: a.modelName,
          choices: [{ index: 0, message: { role: "assistant", content: txt }, finish_reason: "stop" }],
          usage: out2 && out2.usage || void 0
        };
        return { ok: true, body: JSON.stringify(shaped), a, ms: Date.now() - t0 };
      }
      let upstream;
      try {
        const ctl = new AbortController();
        const to = setTimeout(() => ctl.abort(), CHAT_UPSTREAM_MS);
        try {
          upstream = await fetch(a.pdef.base + "/chat/completions", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": "Bearer " + a.key },
            body: JSON.stringify(payload),
            signal: ctl.signal
          });
        } finally {
          clearTimeout(to);
        }
      } catch (e) {
        const aborted = String(e && e.name || "") === "AbortError";
        return { status: aborted ? 504 : 502, body: JSON.stringify({ error: { message: aborted ? "\u0645\u0632\u0648\u062F " + a.pid + " \u062E\u062F \u0648\u0642\u062A \u0623\u0637\u0648\u0644 \u0645\u0646 " + Math.round(CHAT_UPSTREAM_MS / 1e3) + " \u062B\u0627\u0646\u064A\u0629" : "\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u0648\u0635\u0644 \u0644\u0645\u0632\u0648\u062F " + a.pid } }) };
      }
      const out = await upstream.text();
      if (upstream.status === 200) return { ok: true, body: out, a, ms: Date.now() - t0 };
      if (upstream.status === 401 || upstream.status === 403) {
        sick.set(a.fp, Date.now() + 30 * 60 * 1e3);
        return { status: upstream.status, body: out };
      }
      if (upstream.status === 429) {
        return { status: 429, body: out };
      }
      if (upstream.status >= 500) {
        return { status: upstream.status, body: out };
      }
      return { final: true, status: upstream.status, body: out };
    }, "runOne");
    const success = /* @__PURE__ */ __name(async (r, fallback) => {
      if (dedupeKey && r && r.body) {
        CHAT_INFLIGHT.set(dedupeKey, Promise.resolve({ body: r.body, headers: baseHeaders() }));
        setTimeout(() => CHAT_INFLIGHT.delete(dedupeKey), 15e3);
      }
      await markVerified(env, r.a.pid + "/" + r.a.modelName, r.ms || 0);
      const headers = { ...baseHeaders(), "X-Aql-Model-Used": r.a.pid + "/" + r.a.modelName };
      if (fallback) headers["X-Aql-Fallback"] = "1";
      if (pinned) headers["X-Aql-Pinned"] = "1";
      return new Response(r.body, { status: 200, headers: { ...headers, ...cors } });
    }, "success");
    let quotaSkipped = 0;
    let triedOwn = 0;
    let lastStatus = 0;
    let lastBody = "";
    for (const a of order) {
      if (a.fallback) continue;
      const r = await runOne(a);
      if (r.quota) {
        quotaSkipped++;
        continue;
      }
      triedOwn++;
      if (r.ok) return success(r, false);
      if (r.final) {
        return new Response(r.body, { status: r.status, headers: { ...baseHeaders(), ...pinned ? { "X-Aql-Pinned": "1" } : {}, ...cors } });
      }
      lastStatus = r.status;
      lastBody = r.body;
    }
    if (pinned && !vision) {
      const why = vision ? "\u0627\u0644\u0637\u0644\u0628 \u0641\u064A\u0647 \u0635\u0648\u0631\u0629\u060C \u0641\u0647\u0648 \u0645\u0642\u0641\u0648\u0644 \u0639\u0644\u0649 \u0627\u0644\u0645\u0632\u0648\u062F " + id + " \u0648\u0645\u0634 \u0628\u064A\u062A\u062D\u0648\u0651\u0644 \u0644\u0645\u0632\u0648\u062F \u062A\u0627\u0646\u064A." : "\u0627\u0644\u0637\u0644\u0628 \u0645\u0642\u0641\u0648\u0644 \u0639\u0644\u0649 \u0627\u0644\u0645\u0632\u0648\u062F " + id + " (pin) \u0648\u0645\u0634 \u0628\u064A\u062A\u062D\u0648\u0651\u0644 \u0644\u0645\u0632\u0648\u062F \u062A\u0627\u0646\u064A.";
      const outOfQuota = quotaSkipped && !triedOwn;
      const detail = upstreamDetail(lastBody);
      const msg = outOfQuota ? why + " \u0643\u0644 \u0645\u0641\u0627\u062A\u064A\u062D " + id + " \u062E\u0644\u0635\u062A \u062D\u0635\u062A\u0647\u0627 \u0627\u0644\u064A\u0648\u0645\u064A\u0629." : sickSkipped && !triedOwn ? why + " \u0627\u0644\u0645\u0632\u0648\u062F \u0645\u062A\u0639\u0644\u0651\u0645 \u0639\u0644\u064A\u0647 \u0645\u0624\u0642\u062A\u064B\u0627 \u0625\u0646\u0647 \u0648\u0627\u0642\u0639 (\u0641\u0634\u0644 \u0642\u0628\u0644 \u0643\u062F\u0647)\u060C \u0641\u0645\u0641\u064A\u0634 \u0645\u062D\u0627\u0648\u0644\u0629 \u0627\u062A\u0639\u0645\u0644\u062A \u062F\u0644\u0648\u0642\u062A\u064A. \u062C\u0631\u0651\u0628 \u062A\u0627\u0646\u064A \u0628\u0639\u062F \u0646\u0635 \u062F\u0642\u064A\u0642\u0629." : why + (lastStatus ? " \u0627\u0644\u0645\u0632\u0648\u062F \u0631\u062F " + lastStatus : " \u0645\u0641\u064A\u0634 \u0645\u0641\u062A\u0627\u062D \u0634\u063A\u0627\u0644 \u0644\u0644\u0645\u0632\u0648\u062F \u062F\u0647") + (detail ? ": " + detail : "");
      return json(
        { error: { message: msg, provider: id, pinned: true, vision } },
        outOfQuota ? 429 : lastStatus || 502,
        { ...cors, "X-Aql-Pinned": "1" }
      );
    }
    if (quotaSkipped && !triedOwn) {
      return json({ error: { message: "\u062E\u0644\u0635 \u062D\u062F \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645 \u0627\u0644\u064A\u0648\u0645\u064A \u0644\u0643\u0644 \u0645\u0641\u0627\u062A\u064A\u062D " + id + ". \u062C\u0631\u0651\u0628 \u0645\u0632\u0648\u062F \u062A\u0627\u0646\u064A \u0623\u0648 \u062D\u0637 \u0645\u0641\u062A\u0627\u062D\u0643 \u0645\u0646 \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A." } }, 429, cors);
    }
    for (const a of order) {
      if (!a.fallback) continue;
      const r = await runOne(a);
      if (r.quota) continue;
      if (r.ok) return success(r, true);
      if (r.final) return new Response(r.body, { status: r.status, headers: { ...baseHeaders(), ...cors } });
      lastStatus = r.status;
      lastBody = r.body;
    }
    const allFailMsg = vision ? "\u0645\u0648\u062F\u064A\u0644\u0627\u062A \u0627\u0644\u0635\u0648\u0631 \u0643\u0644\u0647\u0627 \u0645\u0631\u062F\u0651\u062A\u0634 \u062F\u0644\u0648\u0642\u062A\u064A (" + (lastStatus || "\u062E\u0637\u0623") + "). \u062C\u0631\u0651\u0628 \u062A\u0627\u0646\u064A \u0628\u0639\u062F \u0634\u0648\u064A\u0629." : "\u0643\u0644 \u0627\u0644\u0645\u0641\u0627\u062A\u064A\u062D \u0641\u0634\u0644\u062A. \u062C\u0631\u0651\u0628 \u0628\u0639\u062F \u0634\u0648\u064A\u0629 \u0623\u0648 \u062D\u0637 \u0645\u0641\u062A\u0627\u062D\u0643.";
    return new Response(lastBody || JSON.stringify({ error: { message: allFailMsg } }), {
      status: lastStatus || 503,
      headers: { ...baseHeaders(), ...cors, ...vision ? { "X-Aql-Pinned": "1" } : {} }
    });
  }
};
export {
  AI_HI,
  AI_LO,
  HF_SPACE,
  HF_SPACE_ENDPOINT,
  HF_SPACE_MODEL,
  IMAGE_MODELS,
  IMAGE_SCAN_MAX_BYTES,
  PROVIDERS,
  SPEED_MS,
  TTS_DEFAULT_VOICE,
  TTS_VOICES,
  VERDICT_AI,
  VERDICT_REAL,
  VERDICT_UNAVAILABLE,
  VERDICT_UNKNOWN,
  VISION_MODELS,
  VT_API,
  VT_CACHE_SECONDS,
  ageText,
  allowedModels,
  arDigits,
  consensusOf,
  daysBetween,
  worker_default as default,
  hostingLabel,
  imageInputFromBody,
  keysFor,
  lookupDomain,
  parseGradioReply,
  pickAutoModel,
  pickProvider,
  scanFileMulti,
  scanHash,
  scanImage,
  scanUrl,
  scanVirusTotal,
  scanVirusTotalHash,
  scoreFromGradioSse,
  summarizeVtFile,
  summarizeVtReport,
  teamCymruHash,
  verdictFor,
  verdictFromHaReports,
  verdictFromVtFileStats,
  verdictFromVtStats,
  vtUrlId
};
//# sourceMappingURL=worker.js.map
