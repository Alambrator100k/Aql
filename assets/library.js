// مكتبة المهارات — مصدر حقيقي لـعقل: مهارات وأنيميشن وبرومبتات جاهزة.
// كل الدوال نقية (ماعدا التحميل)، عشان البحث يتختبر من غير شبكة.

export const LIBRARY_BASE = 'https://alambrator100k.github.io/Skills-Library/';
export const LIBRARY_FILES = [
  'skills.json',
  'animations.json',
  'animations-2.json',
  'animations-3.json',
  'animations-4.json',
  'animations-5.json',
  'animations-6.json',
  'animations-7.json',
  'prompts.json'
];
export const LIBRARY_CACHE = 'aql-library-v1';

// توحيد العربي: همزات وألف مقصورة وتاء مربوطة وتشكيل، عشان البحث العربي يشتغل.
export function normalizeAr(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[ؤئ]/g, 'ء')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function shortId(kind, raw, i) {
  const base = raw && (raw.id || raw.title || raw.name) ? String(raw.id || raw.title || raw.name) : String(i);
  return kind + ':' + base;
}

export function buildIndex({ skills = [], animations = [], prompts = [] } = {}) {
  const items = [];
  for (const s of skills || []) {
    items.push({
      kind: 'skill',
      id: shortId('skill', s, items.length),
      title: s.name || s.title || '',
      desc: s.desc || '',
      url: s.url || s.repo || '',
      code: '',
      raw: s,
      titleN: normalizeAr(s.name || s.title || ''),
      hay: normalizeAr([s.name, s.desc, s.cat, s.src, s.repo].join(' '))
    });
  }
  for (const a of animations || []) {
    items.push({
      kind: 'anim',
      id: shortId('anim', a, items.length),
      title: a.ar || a.en || a.id || '',
      desc: a.desc || '',
      url: '',
      code: a.css || '',
      raw: a,
      titleN: normalizeAr([a.ar, a.en].join(' ')),
      hay: normalizeAr([a.ar, a.en, a.cat, a.desc, (a.tags || []).join(' ')].join(' '))
    });
  }
  for (const p of prompts || []) {
    items.push({
      kind: 'prompt',
      id: shortId('prompt', p, items.length),
      title: p.title || '',
      desc: String(p.body || '').replace(/\s+/g, ' ').slice(0, 140),
      url: '',
      code: '',
      raw: p,
      titleN: normalizeAr(p.title || ''),
      hay: normalizeAr([p.title, p.cat, p.tool, p.body].join(' '))
    });
  }
  return items;
}

// بحث فوري: كل الكلمات لازم تتحقق، والعنوان بياخد وزن أعلى من الوصف.
export function search(items = [], query = '', limit = 20) {
  const q = normalizeAr(query);
  if (!q) return [];
  const terms = q.split(' ').filter(t => t.length > 0);
  if (!terms.length) return [];
  const out = [];
  for (const it of items) {
    let score = 0;
    let matched = 0;
    for (const t of terms) {
      const inTitle = it.titleN.includes(t);
      const inHay = it.hay.includes(t);
      if (!inTitle && !inHay) continue;
      matched++;
      score += inTitle ? 4 : 1;
      if (it.titleN.startsWith(t)) score += 3;
      if (it.titleN === t) score += 5;
    }
    if (!matched) continue;
    if (matched === terms.length) score += 6;
    out.push({ item: it, score });
  }
  out.sort((a, b) => b.score - a.score || String(a.item.title).length - String(b.item.title).length);
  return out.slice(0, limit).map(x => x.item);
}

export function kindLabel(kind) {
  return kind === 'skill' ? 'مهارة' : kind === 'anim' ? 'أنيميشن' : kind === 'prompt' ? 'برومبت' : 'عنصر';
}

// بيرجّع أول عنصر كودي (أنيميشن) لطلبات الكود.
export function codeItem(items = [], query = '') {
  const hits = search(items, query, 12);
  return hits.find(h => h.kind === 'anim' && h.code) || hits.find(h => h.kind === 'skill') || null;
}

export function itemLink(item, base = LIBRARY_BASE) {
  if (!item) return '';
  if (item.url) return item.url;
  return base;
}

// تحميل مرة واحدة: من الكاش لو موجود، وإلا من الشبكة وبعدها يتخزن.
export async function loadLibrary({ fetchImpl = globalThis.fetch, cacheStorage = globalThis.caches, onProgress } = {}) {
  const out = { skills: [], animations: [], prompts: [], ok: false, errors: [] };
  const cache = cacheStorage && cacheStorage.open ? await cacheStorage.open(LIBRARY_CACHE).catch(() => null) : null;
  let loaded = 0;
  for (const f of LIBRARY_FILES) {
    const url = LIBRARY_BASE + f;
    let data = null;
    try {
      const hit = cache ? await cache.match(url) : null;
      if (hit) {
        data = await hit.json();
      } else {
        const res = await fetchImpl(url);
        if (res && res.ok) {
          data = await res.json();
          if (cache && res.clone) { try { await cache.put(url, res.clone()); } catch (e) {} }
        } else {
          out.errors.push(f + ':' + (res ? res.status : 'no-response'));
        }
      }
    } catch (e) {
      out.errors.push(f + ':' + ((e && e.message) || 'error'));
    }
    if (!Array.isArray(data)) continue;
    if (f === 'skills.json') out.skills = data;
    else if (f === 'prompts.json') out.prompts = data;
    else out.animations = out.animations.concat(data);
    loaded++;
    if (onProgress) onProgress(loaded, LIBRARY_FILES.length);
  }
  out.ok = loaded > 0;
  return out;
}
