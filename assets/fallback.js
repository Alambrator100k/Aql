// سلسلة البدائل — لو موديل فشل، بنجرّب اللي بعده تلقائيًا (فكرة من LiteLLM router).
// دوال نقية بدون DOM وبدون شبكة.

const RANK = { own: 0, proxy: 1, local: 2 };

// ترتيب المحاولة: المختار الأول، وبعده مفاتيح المستخدم، وبعده المفاتيح الجاهزة، وبعده المحلي.
export function buildChain(activeId, catalog = [], { localReady = false } = {}) {
  const usable = (catalog || []).filter(e => e && (e.source !== 'local' || localReady));
  const active = usable.find(e => e.id === activeId) || null;
  const rest = usable
    .filter(e => !active || e.id !== active.id)
    .slice()
    .sort((a, b) => (RANK[a.source] ?? 9) - (RANK[b.source] ?? 9));
  return active ? [active, ...rest] : rest;
}

export function nextCandidate(chain = [], tried = []) {
  return (chain || []).find(e => e && !tried.includes(e.id)) || null;
}

// الفشل ده يستاهل نجرّب غيره؟ الإلغاء من المستخدم لأ، والباقي أيوه.
export function shouldRetry(err) {
  if (!err) return true;
  const name = err.name || '';
  const msg = String(err.message || '');
  if (name === 'AbortError' || /aborted|interrupted/i.test(msg)) return false;
  return true;
}

export function shortReason(err) {
  const msg = String((err && err.message) || err || '').trim();
  if (!msg) return 'مفيش رد';
  return msg.replace(/\s+/g, ' ').slice(0, 90);
}

export function failureLine(label, err) {
  return `«${label}» مردّش (${shortReason(err)}) — جرّبت اللي بعده.`;
}

export function fallbackNote(fromLabel, toLabel) {
  return `الرد ده جاي من «${toLabel}» بعد ما «${fromLabel}» مردّش.`;
}