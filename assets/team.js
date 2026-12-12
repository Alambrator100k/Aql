// الفريق — تلات خطوات على تلات موديلات: مسودة، نقد وإعادة كتابة، مراجعة نهائية.
// دوال نقية بدون DOM، عشان تتختبر لوحدها.

export const TEAM_STEPS = [
  { id: 'draft', n: '١', label: 'مسودة' },
  { id: 'critique', n: '٢', label: 'نقد وإعادة كتابة' },
  { id: 'review', n: '٣', label: 'مراجعة نهائية' }
];

// التحقق من الباسورد بيحصل عند الـworker: الصفحة مبتحتفظش بأي حاجة عنه ولا بتقارن حاجة.
export async function unlockTeam(base, password, proofFor, fetchImpl = globalThis.fetch) {
  const origin = new URL(String(base || '')).origin;
  const proof = proofFor ? await proofFor(base) : null;
  const res = await fetchImpl(origin + '/v1/team/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(proof ? { 'X-Aql-Proof': proof } : {}) },
    body: JSON.stringify({ password: String(password) })
  });
  if (!res || !res.ok) return { ok: false, status: res ? res.status : 0 };
  const j = await res.json().catch(() => ({}));
  return { ok: !!(j && j.ok), status: res.status };
}

export function draftMessages(question) {
  return [
    { role: 'system', content: 'انت أول عضو في فريق من تلات موديلات. اكتب مسودة جواب دقيقة ومختصرة على السؤال، بالعربي المصري، من غير مقدمات. المسودة دي هتتراجع بعدين، فخلّي كل نقطة واضحة.' },
    { role: 'user', content: String(question || '') }
  ];
}

export function critiqueMessages(question, draft) {
  return [
    { role: 'system', content: 'انت العضو التاني في الفريق. مهمتك تنقد مسودة زميلك: صحّح أي غلط، كمّل الناقص، وابعد عن أي معلومة مش متأكد منها. بعد النقد اكتب نسخة محسّنة كاملة من الجواب (مش تعليق بس).' },
    { role: 'user', content: 'السؤال:\n' + String(question || '') + '\n\nالمسودة:\n' + String(draft || '').slice(0, 3000) }
  ];
}

export function reviewMessages(question, draft, critique) {
  return [
    { role: 'system', content: 'انت المراجع الأخير في الفريق. قدامك السؤال، والمسودة، والنسخة المحسّنة. طلّع الجواب النهائي بالمصري: لو الاتنين متفقين، اكتبه مختصر ومظبوط. لو في خلاف، اذكر الخلاف في سطرين وبعدين الجواب اللي تشوفه صح وليه. متزوّدش معلومات من عندك.' },
    {
      role: 'user',
      content: 'السؤال:\n' + String(question || '') +
        '\n\nالمسودة:\n' + String(draft || '').slice(0, 2500) +
        '\n\nالنسخة المحسّنة:\n' + String(critique || '').slice(0, 2500)
    }
  ];
}

// تلات موديلات مختلفة قدر الإمكان، كلهم سحابيون (المحلي مش بيشارك في الفريق).
export function pickThree(catalog = []) {
  const usable = (catalog || []).filter(e => e && e.source !== 'local');
  const seen = new Set();
  const out = [];
  for (const e of usable) {
    const key = e.model || e.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
    if (out.length === 3) break;
  }
  return out;
}

export function stepLabel(index) {
  return TEAM_STEPS[index] ? TEAM_STEPS[index].n + ') ' + TEAM_STEPS[index].label : '';
}
