import { proofFor } from './proof.js?v=0414k';

// محركات عقل — محلي على الجهاز (WebGPU عبر WebLLM) أو سيرفر بمفتاحك (OpenAI-compatible).

export const MODELS = [
  { id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', label: 'سريع — كيوين ٠.٥ مليار', size: '≈ ٤٠٠ ميجا', ram: '٢ جيجا رام', tag: 'خفيف' },
  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', label: 'متوازن — لاما ٣.٢ مليار/١', size: '≈ ٨٠٠ ميجا', ram: '٣ جيجا رام', tag: 'الأفضل للموبايل' },
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', label: 'أذكى — كيوين ١.٥ مليار', size: '≈ ١.١ جيجا', ram: '٤ جيجا رام', tag: 'عربي أحسن' },
  { id: 'Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC', label: 'للبرمجة — كيوين كودر ١.٥', size: '≈ ١.١ جيجا', ram: '٤ جيجا رام', tag: 'كود' },
  { id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', label: 'للكمبيوتر — كيوين ٣ مليار', size: '≈ ٢ جيجا', ram: '٦ جيجا رام', tag: 'ثقيل' }
];

const CDNS = [
  'https://esm.run/@mlc-ai/web-llm',
  'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm/+esm'
];

let webllmPromise = null;
async function importWebLLM() {
  if (!webllmPromise) {
    webllmPromise = (async () => {
      let lastErr = null;
      for (const url of CDNS) {
        try { return await import(/* @vite-ignore */ url); }
        catch (e) { lastErr = e; }
      }
      webllmPromise = null;
      throw new Error('مش قادر أحمّل مكتبة المحرك: ' + (lastErr && lastErr.message ? lastErr.message : ''));
    })();
  }
  return webllmPromise;
}

export class LocalEngine {
  constructor() {
    this.kind = 'local';
    this.engine = null;
    this.modelId = null;
    this.busy = false;
  }

  static async supported() {
    try {
      if (!navigator.gpu) return { ok: false, reason: 'المتصفح ده مش بيدعم WebGPU. استخدم Chrome حديث أو Edge.' };
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) return { ok: false, reason: 'مفيش كارت شاشة متاح للمتصفح.' };
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: 'WebGPU مش شغال هنا.' };
    }
  }

  get ready() { return !!this.engine; }

  async load(modelId, onProgress) {
    if (this.engine && this.modelId === modelId) return;
    if (this.engine) { try { await this.engine.unload(); } catch (e) {} this.engine = null; }
    const webllm = await importWebLLM();
    this.engine = await webllm.CreateMLCEngine(modelId, {
      initProgressCallback: p => { if (onProgress) onProgress(p); }
    });
    this.modelId = modelId;
  }

  async *stream(messages, opts = {}) {
    if (!this.engine) throw new Error('المحرك المحلي مش محمّل.');
    const chunks = await this.engine.chat.completions.create({
      messages,
      stream: true,
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens ?? 900
    });
    for await (const chunk of chunks) {
      const delta = chunk.choices && chunk.choices[0] && chunk.choices[0].delta;
      if (delta && delta.content) yield delta.content;
    }
  }

  stop() {
    try { this.engine && this.engine.interruptGenerate && this.engine.interruptGenerate(); } catch (e) {}
  }
}

export class RemoteEngine {
  constructor({ base, key, model }) {
    this.kind = 'remote';
    this.base = (base || '').replace(/\/+$/, '');
    this.key = key || '';
    this.model = model || '';
    this.abort = null;
  }

  // البروكسي المشترك بيشتغل من غير مفتاح في الصفحة، فالمفتاح اختياري — العنوان والموديل هما الأساس.
  get ready() { return !!(this.base && this.model); }

  async *stream(messages, opts = {}) {
    if (!this.ready) throw new Error('كمّل بيانات السيرفر في الإعدادات (العنوان، المفتاح، الموديل).');
    this.abort = new AbortController();
    const proof = await proofFor(this.base);
    const res = await fetch(this.base + '/chat/completions', {
      method: 'POST',
      signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(90000)]),
      headers: {
        'Content-Type': 'application/json',
        ...(this.key ? { 'Authorization': 'Bearer ' + this.key } : {}),
        ...(proof ? { 'X-Aql-Proof': proof } : {})
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        stream: true,
        temperature: opts.temperature ?? 0.7
      })
    });
    if (!res.ok || !res.body) {
      const t = await res.text().catch(() => '');
      throw new Error(`السيرفر رجّع ${res.status}. ${t.slice(0, 200)}`);
    }
    const ctype = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
    if (ctype.includes('application/json')) {
      const j = await res.json();
      const t = (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
      if (t) yield t;
      return;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n');
      buf = parts.pop() || '';
      for (const part of parts) {
        for (const line of part.split('\n')) {
          const s = line.trim();
          if (!s.startsWith('data:')) continue;
          const payload = s.slice(5).trim();
          if (payload === '[DONE]') return;
          try {
            const j = JSON.parse(payload);
            const d = j.choices && j.choices[0] && (j.choices[0].delta || j.choices[0].message);
            if (d && d.content) yield d.content;
          } catch (e) { /* سطر مش مكتمل */ }
        }
      }
    }
  }

  stop() { try { this.abort && this.abort.abort(); } catch (e) {} }
}
