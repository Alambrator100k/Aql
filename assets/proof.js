// تحدي Proof-of-Work للبروكسي المشترك.
// الصفحة بتطلب تحدي، بتحله محليًا (SHA-256 لحد ما يطلع عدد أصفار مطلوب)، وبتبعت الحل مع الطلب.
// ده مش سر — لكنه بيمنع أي حد يبعت طلبات بالهبل من غير تكلفة، وبيكمّل حد الطلبات والحصص اليومية.

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function solvePow(challenge, difficulty, maxIterations = 3000000) {
  const zeros = '0'.repeat(Math.max(1, Number(difficulty) || 4));
  for (let nonce = 0; nonce < maxIterations; nonce++) {
    const h = await sha256Hex(challenge + '.' + nonce);
    if (h.startsWith(zeros)) return String(nonce);
  }
  throw new Error('مش قادر أحل التحدي');
}

export function challengeUrl(base) {
  try {
    const u = new URL(base);
    return u.origin + '/challenge';
  } catch (e) {
    return null;
  }
}

// بيرجّع "challenge.nonce" لو البروكسي بيطلب تحدي، أو null لو السيرفر مش بروكسي عقل.
export async function proofFor(base, fetchImpl = globalThis.fetch) {
  const url = challengeUrl(base);
  if (!url) return null;
  try {
    const res = await fetchImpl(url, { method: 'GET' });
    if (!res || !res.ok) return null;
    const j = await res.json();
    if (!j || !j.challenge) return null;
    const nonce = await solvePow(j.challenge, j.difficulty);
    return j.challenge + '.' + nonce;
  } catch (e) {
    return null;
  }
}