// By student (cloud/design/concepts/bystudent.html): after the questions, one pass over each paper before she approves it.
// For each student: what still waits for her (a proposal on a paper she approved, a yellow decision, an item of the
// by-question flow she has not decided), the grade, and per question how it was decided.
import { G } from './grading.js';
import { openOf } from './open.js';
import { flow } from './flow.js';

export async function students(store, T, ex, papers) {
  papers = [...papers].sort((a, b) => (a.order || 0) - (b.order || 0));
  const props = (await store.list(T('exams', ex.id, 'proposals'))).filter(p => p.status === 'open');
  const qs = (ex.understanding?.questions || []).map(x => x.q);
  const flows = {};
  for (const q of qs) flows[q] = flow(papers, q, (await store.get(T('exams', ex.id, 'flow', String(q))))?.done || {});
  return papers.map(s => {
    const graded = s.status === 'review' || s.status === 'approved';
    const g = graded ? G.grade(s.results || {}, s, ex) : null;
    const mine = it => it.members.some(m => m.sid === s.id);
    const open = [], how = {};
    for (const q of qs) {
      for (const it of flows[q].items.filter(mine)) {
        if (!it.done && it.tier !== 'rubric') open.push({ q, id: it.id, tier: it.tier, kind: it.kind, part: it.part, why: it.why });
        if (it.done) (how[q] = how[q] || []).push({ tier: it.tier, amount: it.done.amount, part: it.part, why: it.why });
      }
    }
    // what approving waits for (open.js): the same as the paper and the approval say; an approved paper waits only for a proposal
    const must = graded && s.status !== 'approved' ? openOf(s, ex) : { total: 0, items: [] };
    const pending = must.total;
    const proposals = props.filter(p => p.sid === s.id).map(p => ({ id: p.id, gradeFrom: p.gradeFrom, gradeTo: p.gradeTo, qs: p.changes.map(c => c.q), why: p.changes.map(c => c.why).filter(Boolean) }));
    const waits = proposals.length + open.length;
    const questions = Object.values(s.results || {}).filter(r => r?.parts).map(r => ({ q: r.q, pct: G.score(r).pct, counted: !(g?.extra || []).includes(r.q), approved: !!s.qApproved?.[r.q], how: how[r.q] || [] }))
      .concat((s.dropped || []).map(d => ({ q: +d.q, pct: null, counted: false, dropped: true, why: d.why, how: [] }))).sort((a, b) => a.q - b.q);
    return { sid: s.id, name: s.name, status: s.status, grade: g?.round ?? null, exact: g?.exact ?? null, ask: !!g?.ask, approvedGrade: s.approvedGrade ?? null,
      group: !graded ? 'notGraded' : s.status === 'approved' ? (proposals.length ? 'waits' : 'approved') : waits || pending ? 'waits' : 'ready',
      waits, pending, must: must.items, proposals, open, questions, pagesChanged: !!s.pagesChanged, pages: s.pages?.length || 0 };
  });
}
