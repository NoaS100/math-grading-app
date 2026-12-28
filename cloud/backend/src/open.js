// What still waits for her in one paper, in one place (CROSSREF ג1): every screen shows this, and approving checks it.
// The artifact's rule (app/screen-paper.js: decide + unclear + noWhy, and the track): a paper is approved only when
//   - every yellow decision is taken (pending, chosen == null),
//   - every hard-to-read place is gone over (an unclear entry, or an unclear frame on the page with no entry),
//   - every deduction has a reason (G.noReason),
//   - how the grade is counted is clear (G.grade ask: the track, or the first or the best when she answered more).
import { G } from './grading.js';

const near = (a, b) => a.page === b.page && Math.abs((a.box?.[1] || 0) - (b.box?.[1] || 0)) < 40;

/** the unclear frames on the page that no unclear entry stands for (they are gone over the same way) */
export const orphanUnclear = r => (r?.marks || []).map((m, k) => ({ m, k })).filter(x => x.m.kind === 'unclear' && !(r.unclear || []).some(u => near(u, x.m)));

export function openOf(s, ex) {
  const items = [];
  for (const [q0, r] of Object.entries(s?.results || {})) {
    if (!r?.parts) continue;
    const q = +q0;
    (r.pending || []).forEach((d, i) => { if (d.chosen == null) items.push({ kind: 'decide', q, i, part: d.part ?? '', step: d.step ?? 0, text: d.text || '' }); });
    (r.unclear || []).forEach((u, i) => items.push({ kind: 'unclear', q, i, part: u.part ?? (r.marks || []).find(m => m.kind === 'unclear' && near(u, m))?.part ?? '', page: u.page ?? null }));
    for (const x of orphanUnclear(r)) items.push({ kind: 'unclear', q, k: x.k, part: x.m.part ?? '', page: x.m.page ?? null });
    for (const x of G.noReason(r)) items.push({ kind: 'reason', q, k: x.i, part: x.m.part ?? '', page: x.m.page ?? null, amount: +x.m.amount || 0 });
  }
  const g = G.grade(s?.results || {}, s || {}, ex || {});
  if (g.ask) items.push({ kind: 'count' });
  const n = k => items.filter(x => x.kind === k).length;
  return { items, decide: n('decide'), unclear: n('unclear'), reason: n('reason'), count: n('count'), total: items.length };
}
