// كتالوج الموديلات — بيجمع كل اللي متاح للمستخدم في قايمة واحدة:
// موديلات محلية على الجهاز + موديلات المفاتيح الجاهزة (بروكسي) + موديلات مفاتيحه هو.
// دالة نقية عشان تتختبر من غير DOM.

// اسم الموديل الجاي من البروكسي بيبقى «مزود/موديل» — بنفصلهم لعرض أنضف.
export function splitModel(m = '') {
  const s = String(m || '');
  const i = s.indexOf('/');
  if (i < 1) return { provider: '', label: s };
  return { provider: s.slice(0, i), label: s.slice(i + 1) };
}

export function buildCatalog({ localSupported = false, localModels = [], proxyModels = [], ownEntries = [] } = {}) {
  const out = [];
  if (localSupported) {
    for (const m of localModels) {
      out.push({
        id: 'local:' + m.id,
        source: 'local',
        model: m.id,
        label: m.label || m.id,
        sub: 'على جهازك · ' + (m.size || ''),
        tag: m.tag || 'محلي'
      });
    }
  }
  for (const m of proxyModels) {
    const p = splitModel(m);
    out.push({
      id: 'proxy:' + m,
      source: 'proxy',
      model: m,
      label: p.label,
      sub: 'جاهز من غير مفتاح' + (p.provider ? ' · ' + p.provider : ''),
      tag: 'جاهز'
    });
  }
  for (const k of ownEntries.filter(x => x.scope !== 'shared')) {
    out.push({
      id: 'own:' + k.id,
      source: 'own',
      model: k.model,
      keyId: k.id,
      label: k.model,
      sub: 'مفتاحك · ' + k.label,
      tag: 'مفتاحك'
    });
  }
  return out;
}

export function findEntry(catalog = [], id) {
  return catalog.find(e => e.id === id) || null;
}

// مفتاح المستخدم أولًا، وبعده الموديل الجاهز المتأكد منه (preferred)، وبعده أول جاهز.
export function defaultEntry(catalog = [], preferred = '') {
  const own = catalog.find(e => e.source === 'own');
  if (own) return own;
  if (preferred) {
    const hit = catalog.find(e => e.model === preferred);
    if (hit) return hit;
  }
  return catalog.find(e => e.source === 'proxy') || catalog[0] || null;
}

// تحويل مدخل من الكتالوج لإعداد محرك فعلي.
export function enginePlan(entry, state = {}, sharedProxyUrl = '') {
  if (!entry) return null;
  if (entry.source === 'local') {
    return { kind: 'local', model: entry.model };
  }
  if (entry.source === 'own') {
    const k = (state.keys || []).find(x => x.id === entry.keyId);
    if (!k) return null;
    return { kind: 'remote', base: k.base, key: k.key, model: k.model, label: k.label };
  }
  const proxy = (state.keys || []).find(x => x.provider === 'proxy' && x.base);
  const base = proxy ? proxy.base : sharedProxyUrl;
  if (!base) return null;
  return { kind: 'remote', base, key: '', model: entry.model, label: 'جاهز' };
}

export function comparePairs(catalog = [], ids = []) {
  const picked = ids.map(id => findEntry(catalog, id)).filter(Boolean);
  return picked.slice(0, 3);
}

// هل نقدر نجاوب بالموديل المختار دلوقتي؟ الموديلات السحابية مش محتاجة تحميل مسبق،
// عشان كده اختيار موديل بروكسي أو مفتاحك يبقى جاهز من غير ما نطلب «حمّل المحرك».
export function canAnswer(entry, engineReady = false) {
  if (!entry) return !!engineReady;
  if (entry.source === 'local') return !!engineReady;
  return true;
}
