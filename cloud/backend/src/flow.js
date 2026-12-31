// The by-question flow (the screen the owner approved, cloud/design/concepts/byq2.html): for one question, everything that
// waits for the teacher across the class, in the order of the solution, in three tiers (cloud/docs/ux-research.md §4ד):
//   1. shared  — a mistake two students or more made: the same part and step lost points (one decision for all of them)
//   2. her     — one student's item she must look at: a big deduction, one Claude added by itself (auto), a yellow decision,
//                unclear writing
//   3. rubric  — one student, a small deduction (up to SMALL % of the question), Claude sure: one list, one press
// Grouping is by code (same part and step), not by a model. A model that groups by meaning is task C5.
// Her decision on an item sets the step's points on each paper (the scores are the truth; G.normalize makes the marks follow).
// A paper whose question she approved, or the whole paper approved, is not changed: it gets a proposal (CLAUDE.md rule 2).
import crypto from 'node:crypto';
import { G } from './grading.js';
import { orphanUnclear } from './open.js';

export const SMALL = 10;                               // "a small deduction": up to 10% of the question (the owner, 27.12)
const hash = v => crypto.createHash('sha256').update(JSON.stringify(v ?? null)).digest('hex').slice(0, 20);
const approvedQ = (s, q) => !!s.qApproved?.[q] || s.status === 'approved';
const stateOf = (s, q) => approvedQ(s, q) ? 'approved' : s.qSeen?.[q] || s.seen ? 'opened' : 'graded';
const partOrder = res => (res.parts || []).map(p => p.part);
const common = xs => { const n = new Map(); for (const x of xs) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };

/** where a decision is on the paper (the owner, 28.12: "always a place on the page"). Its own box when it has one (a hard-to-read
 * line); a yellow decision has none (G's grading gives it a part and a step only), so: the mark on the same step, else the place
 * where the part's work starts, else the top of the question's page. approx: said so on the screen. */
export function placeOf(s, res, q, part, step, d = {}) {
  if (d.page && d.box) return { page: d.page, box: d.box };
  const marks = (res?.marks || []).filter(m => m.page && m.box && m.part === part);
  const m = marks.find(x => (+x.step || 0) === (+step || 0)) || marks[0];
  if (m) return { page: m.page, box: m.box, approx: 'mark' };
  const p = (res?.parts || []).find(x => x.part === part && x.page);
  if (p) { const y = Math.max(0, +p.y || 0); return { page: p.page, box: [40, Math.max(0, y - 15), 960, y + 120], approx: 'part' }; }
  const qp = (s.map?.questions || []).find(x => +x.q === +q)?.pages?.[0];
  return qp ? { page: qp, box: [40, 20, 960, 170], approx: 'page' } : { page: null, box: null };
}

/** the flow of question q over the papers (sorted by her order) and what she already decided (done: { key: {...} }) */
export function flow(papers, q, done = {}) {
  q = +q;
  const graded = papers.filter(s => s.status !== 'error' && s.results?.[q]);
  const order = [];                                         // parts in the rubric's order, as the papers have them
  for (const s of graded) for (const p of partOrder(s.results[q])) if (!order.includes(p)) order.push(p);
  const pos = (part, step) => (order.indexOf(part) + 1) * 100 + (+step || 0);
  const member = (s, m, extra = {}) => ({ sid: s.id, name: s.name, state: stateOf(s, q), page: m.page ?? null, box: m.box || null, approx: m.approx || null,
    rotate: s.pages?.[(m.page ?? 0) - 1]?.rotate || 0, pagesChanged: !!s.pagesChanged,
    qpage: (s.map?.questions || []).find(x => +x.q === q)?.pages?.[0] ?? null,          // where the question is, when the mark has no place of its own
    qrotate: s.pages?.[((s.map?.questions || []).find(x => +x.q === q)?.pages?.[0] ?? 0) - 1]?.rotate || 0,
    amount: m.amount ?? null, why: m.why || m.text || '', read: s.results[q].parts?.find(p => p.part === m.part)?.steps?.[m.step ?? 0]?.read || '', ...extra });
  const byStep = new Map(), single = [];
  for (const s of graded) {
    const res = s.results[q];
    (res.marks || []).forEach((m, mi) => {
      if (m.kind !== 'deduct' || !(+m.amount > 0)) return;
      const k = `${m.part}|${m.step ?? 0}`;
      if (!byStep.has(k)) byStep.set(k, []);
      byStep.get(k).push({ s, m, mi });
    });
    (res.pending || []).forEach((d, i) => { if (d.chosen == null) single.push({ s, kind: 'pending', d, i }); });
    (res.unclear || []).forEach((u, i) => single.push({ s, kind: 'unclear', d: u, i }));
    // a hard-to-read frame on the page with no entry (open.js): gone over the same way, else it could never be closed
    for (const x of orphanUnclear(res)) single.push({ s, kind: 'unclear', d: { page: x.m.page, box: x.m.box, part: x.m.part, read: String(x.m.fix || '').replace(/^\?\s*פוענח כ:\s*/, ''), sure: 'low' }, i: -1, mk: x.k });
  }
  const items = [];
  for (const [k, all] of byStep) {
    // one member per student: two marks on the same step of one paper are one deduction (the amounts add up)
    const list = []; for (const x of all) { const have = list.find(y => y.s.id === x.s.id); if (have) have.m = { ...have.m, amount: (+have.m.amount || 0) + (+x.m.amount || 0) }; else list.push({ ...x }); }
    const [part, step] = [k.split('|')[0], +k.split('|')[1]];
    const stepName = list[0].s.results[q].parts?.find(p => p.part === part)?.steps?.[step]?.name || '';
    const weight = +list[0].s.results[q].parts?.find(p => p.part === part)?.steps?.[step]?.weight || null;   // the most this step can lose (% of the question)
    // she took a student out of the shared decision ("בהחלטה הזו"): that one waits for her alone (BYQ3.md §5)
    const out = new Set(done[hash(`shared:${k}`).slice(0, 12)]?.out || []);
    for (const x of list.filter(y => out.has(y.s.id))) items.push({ key: `out:${x.s.id}:${k}`, tier: 'her', reason: 'out', kind: 'deduct', part, step, stepName, weight, pos: pos(part, step),
      why: x.m.why || '', amount: +x.m.amount, members: [member(x.s, x.m, { k: x.mi })] });
    if (out.size) list.splice(0, list.length, ...list.filter(y => !out.has(y.s.id)));
    if (!list.length) continue;
    if (new Set(list.map(x => x.s.id)).size >= 2 || out.size) {
      items.push({ key: `shared:${k}`, tier: 'shared', kind: 'deduct', part, step, stepName, weight, pos: pos(part, step),
        why: common(list.map(x => x.m.why || '')) || '', amount: common(list.map(x => +x.m.amount)),
        members: list.map(x => member(x.s, x.m, { k: x.mi })) });
    } else {
      const { s, m, mi } = list[0];
      const big = +m.amount > SMALL, reason = m.auto ? 'auto' : big ? 'big' : null;
      items.push({ key: `one:${s.id}:${k}`, tier: reason ? 'her' : 'rubric', reason, kind: 'deduct', part, step, stepName, weight, pos: pos(part, step),
        why: m.why || '', amount: +m.amount, members: [member(s, m, { k: mi })] });
    }
  }
  for (const x of single) {
    // a hard-to-read place: its part from its frame on the page when it does not say; its key by where it is, so closing one does not pass its "done" to the next
    const near = x.kind === 'unclear' ? (x.s.results[q].marks || []).find(k => k.kind === 'unclear' && k.page === x.d.page && Math.abs((k.box?.[1] || 0) - (x.d.box?.[1] || 0)) < 40) : null;
    const part = x.d.part ?? near?.part ?? '', step = x.d.step ?? near?.step ?? 0;
    items.push({ key: x.kind === 'unclear' ? `unclear:${x.s.id}:${x.d.page}:${(x.d.box || []).join(',')}:${x.d.read || ''}` : `${x.kind}:${x.s.id}:${x.i}`, tier: 'her', reason: x.kind, kind: x.kind, part, step, pos: pos(part, step),
      why: x.d.text || x.d.why || '', options: x.kind === 'pending' ? (x.d.options || []).map(o => ({ label: o.label, score: o.score })) : undefined,
      ...(x.kind === 'unclear' ? { read: x.d.read || '', ifOther: x.d.ifOther || '', sure: x.d.sure || '' } : {}),
      ...(x.kind === 'pending' ? { weight: +x.s.results[q]?.parts?.find(p => p.part === part)?.steps?.[step]?.weight || null, stepName: x.s.results[q]?.parts?.find(p => p.part === part)?.steps?.[step]?.name || '' } : {}),   // how it was read, and what changes if it says something else
      members: [member(x.s, { ...placeOf(x.s, x.s.results[q], q, part, step, x.d), part, step, why: x.d.text || x.d.why }, { i: x.i, ...(x.mk != null ? { mk: x.mk } : {}) })] });
  }
  const tierN = { shared: 0, her: 1, rubric: 2 };
  items.sort((a, b) => tierN[a.tier] - tierN[b.tier] || a.pos - b.pos || a.key.localeCompare(b.key));
  for (const it of items) { it.id = hash(it.key).slice(0, 12); it.done = done[it.id] || null; delete it.pos; }
  const count = t => items.filter(i => i.tier === t).length;
  return { q, papers: graded.length, counts: { shared: count('shared'), her: count('her'), rubric: count('rubric') }, items };
}

/** one paper's result with one step deducted `amount` (% of the question) instead of what it lost: the marks follow */
export function withDeduction(res, part, step, amount, why = null) {
  const r = structuredClone(res), p = r.parts?.find(x => x.part === part), st = p?.steps?.[step];
  if (!st) return null;
  const w = +st.weight || 0, now = (r.marks || []).filter(m => m.kind === 'deduct' && m.part === part && (m.step ?? 0) === step).reduce((a, m) => a + (+m.amount || 0), 0);
  st.score = Math.max(0, Math.min(w, (+st.score || 0) + now - amount));
  // the deduction marks of this step take the new amount (the first one carries it, the others go); G.normalize fixes the rest
  let first = true;
  r.marks = (r.marks || []).filter(m => {
    if (m.kind !== 'deduct' || m.part !== part || (m.step ?? 0) !== step) return true;
    if (!first) return false;
    first = false; m.amount = Math.min(w, amount); m.edited = true; if (why != null && String(why).trim()) { m.why = String(why).trim().slice(0, 300); delete m.whyAuto; } if (!amount) m.kind = 'note';
    return true;
  });
  G.normalize(r);
  return r;
}

/** her decision on a deduction item: `amount` for every paper in `sids` (default: all of the item's members).
 * Papers she has not approved change now; approved ones get a proposal. Returns { changed, proposals }. */
export async function decide(store, T, ex, q, item, { amount = null, sids, why = null }) {
  q = +q;
  const want = new Set(sids?.length ? sids : item.members.map(m => m.sid));
  let changed = 0; const proposals = [];
  for (const m of item.members) {
    if (!want.has(m.sid)) continue;
    const P = T('exams', ex.id, 'papers', m.sid);
    const s0 = await store.get(P); if (!s0?.results?.[q]) continue;
    const a = amount ?? +m.amount;                 // only the text: each keeps its own amount
    const after = withDeduction(s0.results[q], item.part, item.step, a, why);
    if (!after || JSON.stringify(after) === JSON.stringify(s0.results[q])) continue;
    if (approvedQ(s0, q)) {
      proposals.push(await propose(store, T, ex, s0, q, after, `החלטה לכל הכיתה בשאלה ${q}`, `f${q}-${s0.id}-${hash(item.key).slice(0, 8)}`));
    } else {
      await store.patch(P, x => ({ results: { ...x.results, [q]: withDeduction(x.results[q], item.part, item.step, a, why) || x.results[q] },
        log: [...(x.log || []), { at: Date.now(), src: `החלטה לכל הכיתה בשאלה ${q}`, from: G.grade(x.results, x, ex).round, to: G.grade({ ...x.results, [q]: after }, x, ex).round }].slice(-100) }));
      changed++;
    }
  }
  return { changed, proposals };
}

/** a proposal in "מחכים לך": question q of paper s0 would become `after`. Accepting it is her approval (acceptProposal). */
export async function propose(store, T, ex, s0, q, after, why, id) {
  const results = { ...s0.results, [q]: after };
  await store.put(T('exams', ex.id, 'proposals', id), { sid: s0.id, name: s0.name, version: ex.rubricVersion || 0, fromVersion: ex.rubricVersion || 0,
    cids: [], from: 'tools', changes: [{ q, after, why, cids: [], baseHash: hash(s0.results?.[q]), from: s0.results?.[q] ? G.score(s0.results[q]).pct : null, to: G.score(after).pct }],
    gradeFrom: G.grade(s0.results || {}, s0, ex).round, gradeTo: G.grade(results, s0, ex).round, approvedGrade: s0.approvedGrade ?? null, status: 'open', at: Date.now() });
  return id;
}
