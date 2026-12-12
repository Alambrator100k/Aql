// فريق الموديلات — اتنين يجاوبوا وواحد يراجع، زي شغل الـcrew.
// دوال نقية بدون DOM وبدون شبكة.

export function crewReviewPrompt(question, a = {}, b = {}) {
  const cut = (x, n) => (x || '').slice(0, n);
  const side = (x, name) => (x && x.error)
    ? `(${name} فشل: ${x.error})`
    : cut(x && x.text, 2500) || '(رد فاضي)';
  return [
    'السؤال الأصلي: ' + question,
    '',
    `جواب أول (${a.label || 'A'}):`,
    side(a, a.label || 'A'),
    '',
    `جواب تاني (${b.label || 'B'}):`,
    side(b, b.label || 'B'),
    '',
    'انت المراجع. قارن الجوابين بالمصري، ومتزوّدش معلومات من عندك.',
    'لو متفقين في الجوهر: اكتب سطر «الحكم: متفقين» وبعده الجواب النهائي في ٢–٤ جمل.',
    'لو في خلاف حقيقي: اكتب سطر «الحكم: خلاف» وبعده نقط الخلاف بالظبط، ومتختارش واحد فيهم من غير ما تقول السبب.',
    'لو واحد منهم غلط في حاجة تقنية واضحة، قول الغلط فين.'
  ].join('\n');
}

// المراجع: موديل تالت لو موجود، وإلا واحد من الاتنين.
export function pickReviewer(catalog = [], aId = '', bId = '') {
  const usable = (catalog || []).filter(e => e && e.source !== 'local');
  return usable.find(e => e.id !== aId && e.id !== bId)
    || usable.find(e => e.id === aId)
    || usable[0]
    || null;
}

export function looksConflicted(text = '') {
  const t = String(text || '');
  if (/الحكم\s*:\s*خلاف/.test(t)) return true;
  if (/الحكم\s*:\s*متفقين/.test(t)) return false;
  return /(?:في|يوجد|فيه)\s*(?:خلاف|اختلاف)|بيختلفوا|مختلفين/.test(t);
}

export function crewSummary(a = {}, b = {}, review = {}) {
  const failed = [];
  if (!a || a.error) failed.push((a && a.label) || 'الأول');
  if (!b || b.error) failed.push((b && b.label) || 'التاني');
  if (!review || review.error) failed.push((review && review.label) || 'المراجع');
  const bothOk = !!(a && a.text && !a.error) && !!(b && b.text && !b.error);
  return {
    failed,
    conflicted: looksConflicted(review && review.text),
    compared: bothOk
  };
}

export function crewHeadline(summary = {}) {
  const failed = summary.failed || [];
  if (failed.length >= 2) return 'مقدرتش أجيب غير جواب واحد — الباقي فشل: ' + failed.join('، ');
  if (summary.conflicted) return 'الموديلين اختلفوا — الاتنين تحت، والمراجع بيشرح الخلاف.';
  if (failed.length === 1) return 'واحد من التلاتة فشل (' + failed[0] + ')، والباقي تحت.';
  return 'الموديلين اتفقوا، والمراجع أكد.';
}