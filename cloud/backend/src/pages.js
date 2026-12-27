// The page tools (the tools menu, "עריכת טופס הבחינה"): turn a page, put the pages in order, move a page that belongs to
// another student, add missing pages. Each of them only changes the pages, and leaves the paper marked pagesChanged:
// checking again costs Claude calls, so it is her press ("לבדוק מחדש", recheck below), never automatic.
// Checking again maps the paper anew and grades again only the questions whose pages changed. A question she has not
// opened is replaced; one she opened or approved gets a proposal (CLAUDE.md rule 2).
// Rotation is stored on the page (pages[].rotate, as the artifact does). The server's images hand the page to Claude as
// it is until the image library comes (task C4); the screens draw it turned.
import { G, mapPaper, saveMap, gradeAsk, gradingData, pageH } from './grading.js';
import { ClaudeError } from './claude.js';
import { propose } from './flow.js';

const untouched = (x, q) => !x.seen && !x.qSeen?.[q] && !x.qApproved?.[q] && x.status !== 'approved';

/** every page number in a result or a map, through f (null: the page is gone, and what was on it goes too) */
export function renumber(v, f) {
  if (Array.isArray(v)) return v.map(x => renumber(x, f)).filter(x => x !== undefined);
  if (!v || typeof v !== 'object') return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if ((k === 'page' || k === 'firstPage') && typeof x === 'number') { const n = f(x); if (n == null) { if (k === 'page' && ('box' in v || 'kind' in v)) return undefined; out[k] = null; } else out[k] = n; }
    else if (k === 'pages' && Array.isArray(x) && x.every(n => typeof n === 'number')) out[k] = x.map(f).filter(n => n != null);
    else out[k] = renumber(x, f);
  }
  return out;
}
const remap = (s, f) => ({ results: renumber(s.results || {}, f), map: s.map ? renumber(s.map, f) : s.map });
const changed = (s, what) => ({ pagesChanged: { at: Date.now(), what, pages: [...new Set([...(s.pagesChanged?.pages || []), ...what.pages])] } });

export function rotate(s, n, by) {
  if (!s.pages[n - 1]) throw Object.assign(new Error('no such page'), { code: 'not_found' });
  if (![90, 180, 270, -90].includes(by)) throw Object.assign(new Error('by is 90, 180 or 270'), { code: 'bad' });
  const pages = s.pages.map((p, i) => i === n - 1 ? { ...p, rotate: (((p.rotate || 0) + by) % 360 + 360) % 360 } : p);
  return { pages, ...changed(s, { kind: 'rotate', pages: [n] }) };
}
/** order: the page numbers as they are now, in the new order (a permutation) */
export function reorder(s, order) {
  const n = s.pages.length;
  if (!Array.isArray(order) || order.length !== n || new Set(order).size !== n || order.some(k => !(k >= 1 && k <= n)))
    throw Object.assign(new Error('order lists every page once'), { code: 'bad' });
  const to = new Map(order.map((old, i) => [old, i + 1]));
  const moved = order.map((old, i) => old !== i + 1 ? i + 1 : null).filter(Boolean);
  return { pages: order.map(k => s.pages[k - 1]), ...remap(s, k => to.get(k) ?? null), ...changed(s, { kind: 'order', pages: moved }) };
}
/** page n leaves s (the pages after it move up); it is added at the end of t */
export function movePage(s, t, n) {
  if (!s.pages[n - 1]) throw Object.assign(new Error('no such page'), { code: 'not_found' });
  if (s.pages.length < 2) throw Object.assign(new Error('a paper keeps at least one page'), { code: 'bad' });
  const f = k => k === n ? null : k > n ? k - 1 : k;
  const from = { pages: s.pages.filter((_, i) => i !== n - 1), ...remap(s, f), ...changed(s, { kind: 'move-out', pages: [] }) };
  const into = { pages: [...t.pages, s.pages[n - 1]], ...changed(t, { kind: 'move-in', pages: [t.pages.length + 1] }) };
  return { from, into };
}

/** "לבדוק מחדש": the job. args: { sid, all } */
export async function recheckJob(sp, job, ctx) {
  const ex = await sp.store.get(sp.T('exams', job.eid));
  if (!ex || ex.status !== 'ready') throw new ClaudeError('not_ready', 'the exam is not confirmed yet');
  const P = sp.T('exams', ex.id, 'papers', job.args.sid);
  let s = await sp.store.get(P); if (!s) throw new ClaudeError('not_found', 'no such paper');
  const forced = new Set(job.args.all ? s.pages.map((_, i) => i + 1) : s.pagesChanged?.pages || []);
  await ctx.progress({ now: `${s.name}: מזהה איזו שאלה בכל דף`, done: 0, total: 1 });
  const old = s.map, map = await mapPaper(sp, ex, s, ctx.signal);
  s = await saveMap(sp, ex, s, map);
  const pagesOf = (m, q) => JSON.stringify((m?.questions || []).find(x => x.q === q)?.pages || []);
  const data = await gradingData(sp, ex);
  const qs = (map.questions || []).filter(q => q.pages?.length && !(s.dropped || []).some(d => +d.q === q.q))
    .filter(q => job.args.all || !s.results?.[q.q] || pagesOf(old, q.q) !== pagesOf(map, q.q) || q.pages.some(p => forced.has(p)));
  let replaced = 0; const proposals = [];
  for (const [k, q] of qs.entries()) {
    if (await ctx.cancelled()) throw new ClaudeError('cancelled');
    await ctx.progress({ now: `${s.name}: שאלה ${q.q} (${k + 1} מתוך ${qs.length})`, total: qs.length, done: k });
    const a = await gradeAsk(sp, ex, s, q, data); if (!a) continue;
    const res = await sp.ask('grade', a.prompt, a.imgs, ctx.signal, ex.id);
    if (!Array.isArray(res?.parts)) throw new ClaudeError('invalid_json', 'no parts in the answer');
    G.toPage(res, a.used, a.pgs); res.q = q.q; res.firstPage = a.pgs[0];
    res.pending = (res.pending || []).map(d => { const c = { ...d }; delete c.chosen; delete c.by; return c; });
    G.tidy(res, n => pageH(s.pages[n - 1]));
    s = await sp.store.get(P);
    if (s.results?.[q.q] && JSON.stringify(G.compact(s.results[q.q])) === JSON.stringify(G.compact(res))) continue;   // the same as before: nothing to do
    if (!s.results?.[q.q] || untouched(s, q.q)) {
      s = await sp.store.patch(P, x => ({ results: { ...(x.results || {}), [q.q]: res }, qv: { ...(x.qv || {}), [q.q]: a.version },
        log: [...(x.log || []), { at: Date.now(), src: `נבדק מחדש אחרי שינוי בדפים (שאלה ${q.q})`, from: G.grade(x.results || {}, x, ex).round, to: G.grade({ ...x.results, [q.q]: res }, x, ex).round }].slice(-100) }));
      replaced++;
    } else proposals.push(await propose(sp.store, sp.T, ex, s, q.q, res, `נבדק מחדש אחרי שינוי בדפים`, `r${q.q}-${s.id}-${Date.now().toString(36)}`));
  }
  await sp.store.patch(P, x => ({ pagesChanged: null, skipDirty: [], ...(x.status === 'new' || x.status === 'error' ? { status: 'review', gradedAt: Date.now() } : {}) }));
  const gone = Object.keys(s.results || {}).map(Number).filter(k => !(map.questions || []).some(x => x.q === k && x.pages?.length));   // kept as they were
  return { questions: qs.length, replaced, proposals: proposals.length, gone };
}
