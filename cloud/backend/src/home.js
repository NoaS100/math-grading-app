// "המבחנים שלי" (cloud/design/concepts/home.html, approved 27.12): one summary of all her exams, for the home screen.
// The one thing on the screen is what comes next: the exam that waits for her, and the shortest way into it (the
// question whose open shared mistake has the most students, because one decision there grades them all).
// For each exam: where it is (setup, no papers, waits, Claude grading, a batch until tomorrow, closed), the class at a
// glance (approved, waiting for her, not graded yet), and per question how many things wait in the by-question flow.
import { G } from './grading.js';
import { flow } from './flow.js';

const ACTIVE = ['queued', 'running', 'waiting'];

/** one exam: papers (its papers), done (flow decisions by q), jobs (its jobs that still run), props (its open proposals) */
export function examSummary(ex, papers, done, jobs, props) {
  const n = papers.length, approved = papers.filter(s => s.status === 'approved').length;
  const waiting = papers.filter(s => s.status === 'review').length, notGraded = n - approved - waiting;
  const grade = jobs.find(j => j.kind === 'grade'), batch = jobs.find(j => j.kind === 'batch');
  const qs = (ex.understanding?.questions || []).map(x => x.q).map(q => {
    const items = flow(papers, q, done[q] || {}).items.filter(i => !i.done);
    const shared = items.filter(i => i.tier === 'shared');
    const most = shared.reduce((a, i) => Math.max(a, i.members.length), 0);
    return { q, open: items.filter(i => i.tier !== 'rubric').length + (items.some(i => i.tier === 'rubric') ? 1 : 0), shared: shared.length, most };
  });
  const best = [...qs].filter(x => x.open).sort((a, b) => b.most - a.most || a.q - b.q)[0] || null;
  const grades = papers.filter(s => s.status === 'approved').map(s => G.grade(s.results || {}, s, ex).round).filter(Number.isFinite);
  const state = ex.status !== 'ready' ? 'setup' : !n ? 'empty' : waiting ? 'waits' : grade ? 'grading' : batch ? 'batch'
    : notGraded ? 'notGraded' : 'closed';
  const prog = j => j && { kind: j.kind, status: j.status, done: j.progress?.done || 0, total: j.progress?.total || 0, resumeAt: j.resumeAt || null };
  return { eid: ex.id, title: ex.title || 'מבחן', cls: ex.cls || '', units: ex.units || null, date: ex.date || null, created: ex.created || 0,
    state, papers: n, approved, waiting, notGraded, proposals: props.length,
    running: prog(grade) || prog(batch), batch: grade && batch ? prog(batch) : null,
    qs, next: best && { q: best.q, students: best.most, open: best.open },
    left: qs.reduce((a, x) => a + x.open, 0), avg: grades.length && approved === n ? Math.round(grades.reduce((a, b) => a + b, 0) / grades.length) : null,
    understood: ex.status === 'ready' ? null : ex.understanding?.questions?.length ? 'read' : 'none' };
}

/** the home: the exams in the order she needs them, the one that comes next, and what is beside the work */
export function home(summaries, { suggestions = 0, deleted = 0 } = {}) {
  const rank = { waits: 0, grading: 1, batch: 2, notGraded: 3, setup: 4, empty: 5, closed: 6 };
  const exams = [...summaries].sort((a, b) => rank[a.state] - rank[b.state] || b.waiting - a.waiting || b.created - a.created);
  const next = exams.find(e => e.state === 'waits')
    || exams.find(e => e.state === 'grading' && e.waiting)
    || null;
  const done = !next && exams.filter(e => e.state === 'closed').sort((a, b) => b.created - a.created)[0] || null;
  return { next: next?.eid || null, ready: done?.eid || null, exams,
    running: exams.filter(e => e.running).map(e => ({ eid: e.eid, title: e.title, ...e.running })).concat(exams.filter(e => e.batch).map(e => ({ eid: e.eid, title: e.title, ...e.batch }))),
    suggestions, proposals: exams.reduce((a, e) => a + e.proposals, 0), deleted };
}
export { ACTIVE };
