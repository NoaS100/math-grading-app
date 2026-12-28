// "כמה עבד Claude" (cloud/design/concepts/usage.html, approved 27.12): what the work cost, in her words. In the cloud the
// work is paid by use, so the page shows money (an estimate: the list prices, PRICES in claude.js, and a rate of shekels per
// dollar, BODEKET_ILS_PER_USD), this month, per exam, per student, and what half price saved; the counts stay in "הפרטים".

/** the kind of work, in her words (the jobs of TIER in claude.js) */
export const KIND = {
  grade: 'בדיקת השאלות', map: 'איזו שאלה בכל דף', scorebox: 'איזו שאלה בכל דף', cross: 'מה התלמיד/ה מחק/ה',
  understand: 'קריאת המחוון והשאלון', transcribe: 'קריאת המחוון והשאלון', locate: 'קריאת המחוון והשאלון',
  reread: 'בדיקה חוזרת ותיקונים', compare: 'בדיקה חוזרת ותיקונים', fix: 'בדיקה חוזרת ותיקונים', refix: 'בדיקה חוזרת ותיקונים',
  feedback: 'הערות לתלמיד ודף הסיכום', summary: 'הערות לתלמיד ודף הסיכום', why: 'הערות לתלמיד ודף הסיכום', path: 'הערות לתלמיד ודף הסיכום',
  read: 'בכתב ברור', rulephrase: 'איך אני בודקת', skill: 'איך אני בודקת', rules: 'איך אני בודקת',
};
const kindOf = j => KIND[j] || 'עוד';
const z = () => ({ usd: 0, saved: 0, n: 0, images: 0, inTok: 0, outTok: 0, cacheRead: 0, cacheWrite: 0 });
const plus = (a, c) => { a.usd += c.usd || 0; a.saved += c.saved || 0; a.n += c.n || 0; a.images += c.images || 0; a.inTok += c.inTok || 0; a.outTok += c.outTok || 0; a.cacheRead += c.cacheRead || 0; a.cacheWrite += c.cacheWrite || 0; return a; };

/** days: the usage docs, newest last; exams: her exams; papersOf: eid → its papers; rate: shekels per dollar */
export function summary(days, exams, papersOf, { rate = 3.7, span = 30, today = new Date() } = {}) {
  const dates = Array.from({ length: span }, (_, i) => new Date(today.getTime() - (span - 1 - i) * 864e5).toISOString().slice(0, 10));
  const byDay = new Map(days.map(d => [d.day, d]));
  const total = z(), kinds = {}, ex = {};
  const perDay = dates.map(day => {
    const d = byDay.get(day), out = { day, usd: 0, batchUsd: 0 };
    for (const [j, c] of Object.entries(d?.jobs || {})) { plus(total, c); plus(kinds[kindOf(j)] ||= z(), c); out.usd += c.usd || 0; out.batchUsd += c.batchUsd || 0; }
    for (const [eid, c] of Object.entries(d?.exams || {})) { const e = ex[eid] ||= { ...z(), kinds: {} }; plus(e, c);
      for (const [j, cj] of Object.entries(d?.examJobs?.[eid] || {})) plus(e.kinds[kindOf(j)] ||= z(), cj); }
    return out;
  });
  const ils = usd => Math.round(usd * rate * 100) / 100;
  const names = new Map(exams.map(e => [e.id, e]));
  const list = Object.entries(ex).map(([eid, e]) => {
    const x = names.get(eid), papers = (papersOf(eid) || []).filter(s => s.status === 'review' || s.status === 'approved');
    // per paper: over every paper the money went to, the ones still being graded too (the Chrome pass: divided by 3 with work on 7)
    const worked = (papersOf(eid) || []).filter(s => s.status === 'review' || s.status === 'approved' || s.status === 'running' || s.map || s.batch).length;
    const pages = papers.map(s => s.pages?.length || 0);
    return { eid, title: x?.title || 'מבחן שנמחק', cls: x?.cls || '', gone: !x || !!x.deleted, papers: papers.length, ils: ils(e.usd), saved: ils(e.saved),
      perPaper: worked ? ils(e.usd / worked) : null, worked, batchPapers: papers.filter(s => s.batch || s.viaBatch).length,
      maxPages: pages.length ? Math.max(...pages) : 0, minPages: pages.length ? Math.min(...pages) : 0,
      kinds: Object.entries(e.kinds).map(([k, c]) => ({ kind: k, ils: ils(c.usd) })).sort((a, b) => b.ils - a.ils) };
  }).sort((a, b) => b.ils - a.ils);
  const papers = list.reduce((a, e) => a + e.papers, 0);
  return { rate, span, ils: ils(total.usd), usd: Math.round(total.usd * 100) / 100, saved: ils(total.saved), papers, exams: list,
    perPaper: list.some(e => e.worked) ? Math.round(list.reduce((a, e) => a + (e.worked ? e.ils : 0), 0) / list.reduce((a, e) => a + (e.worked || 0), 0) * 100) / 100 : null,
    days: perDay.map(d => ({ day: d.day, ils: ils(d.usd), batch: ils(d.batchUsd) })),
    kinds: Object.entries(kinds).map(([k, c]) => ({ kind: k, ils: ils(c.usd) })).filter(k => k.ils > 0).sort((a, b) => b.ils - a.ils),
    details: { requests: total.n, images: total.images, inTok: total.inTok, outTok: total.outTok, cacheRead: total.cacheRead, cacheWrite: total.cacheWrite } };
}
