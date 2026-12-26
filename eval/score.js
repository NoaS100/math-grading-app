/* Scoring one answer of the page-sorting step against the labels of a test paper.
 * Used by eval/map_eval.js (node) and by the test page (eval/page/index.html). */
(function (root) {
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const setOf = a => [...new Set((a || []).map(Number))].sort((x, y) => x - y);

  /* labels: {pages:[{page, questions, draft}], order:{q:[pages]}}; m: Claude's parsed answer (or null) */
  function score(labels, m) {
    const got = new Map((m?.pages || []).map(p => [+p.page, p]));
    const pages = labels.pages.map(lp => {
      const g = got.get(+lp.page) || {}, wantD = !!lp.draft, gotD = !!g.draft;
      const wantQ = wantD ? [] : setOf(lp.questions), gotQ = gotD ? [] : setOf(g.questions);
      return { page: +lp.page, ok: wantD === gotD && same(wantQ, gotQ), wantD, gotD, wantQ, gotQ, note: g.note || '', rotate: +g.rotate || 0 };
    });
    const gq = new Map((m?.questions || []).map(q => [+q.q, (q.pages || []).map(Number)]));
    const wantQs = {}, labeled = new Set(labels.pages.map(lp => +lp.page));
    for (const lp of labels.pages) if (!lp.draft) for (const q of lp.questions || []) (wantQs[q] = wantQs[q] || []).push(+lp.page);
    const questions = Object.entries(wantQs).map(([q, pgs]) => {
      const ord = labels.order?.[q], want = ord ? ord.map(Number) : pgs, g = (gq.get(+q) || []).filter(p => labeled.has(p));   // pages she did not label do not count
      return { q: +q, ok: ord ? same(want, g) : same(setOf(want), setOf(g)), want, got: g };
    });
    return {
      parsed: !!m, pages, questions,
      pageAcc: pages.length ? pages.filter(p => p.ok).length / pages.length : 0,
      wrongSkip: pages.filter(p => !p.wantD && p.gotD).length,     // a page with work on it, sorted as a draft
      missedDraft: pages.filter(p => p.wantD && !p.gotD).length,   // a draft, sorted as work
      qAcc: questions.length ? questions.filter(q => q.ok).length / questions.length : 1,
      notes: m?.notes || '',
    };
  }

  /* the summary per version: what the report table shows */
  function summary(runs) {
    const pages = runs.flatMap(x => x.s.pages), qs = runs.flatMap(x => x.s.questions);
    return {
      n: runs.length,
      pageAcc: pages.length ? pages.filter(p => p.ok).length / pages.length : 0,
      perfect: runs.filter(x => x.s.pageAcc === 1).length,
      wrongSkip: runs.reduce((a, x) => a + x.s.wrongSkip, 0),
      missedDraft: runs.reduce((a, x) => a + x.s.missedDraft, 0),
      qAcc: qs.length ? qs.filter(q => q.ok).length / qs.length : 1,
    };
  }

  const parse = t => { if (t && typeof t === 'object') return t; const s = String(t || ''), i = s.indexOf('{'), j = s.lastIndexOf('}'); try { return JSON.parse(s.slice(i, j + 1)); } catch { return null; } };
  const api = { score, summary, parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MapScore = api;
})(this);
