// Rolling her rubric corrections forward (cloud/PLAN.md §9).
//
// 1. No grade changes without her.
//    - a paper she has not opened yet: the correction is applied and marked on it ("עודכן לפי התיקון במחוון"), with
//      "put back"; its grade is fixed only when she approves the paper.
//    - a paper she opened or approved: only a proposal in "waiting for you". Its results, and approvedGrade, stay as they are
//      until she accepts the proposal.
//    - one summary card per correction: checked, changed, waiting for her (old grade → new), accept all or one by one.
// 2. Always two papers ready ahead of her. Every exam has a rubric version that goes up with each correction; every paper
//    keeps the version it was checked against. Ready = graded and checked against the latest version.
// 3. The simplest tool that is enough: structured corrections are applied by code (no Claude); a text correction goes
//    first to a text-only filter on the everyday model ("no" / "yes" / "maybe", and "maybe" when in doubt), and only "yes"
//    and "maybe" go to the strong model with the pages.
import crypto from 'node:crypto';
import { ClaudeError } from './claude.js';
import { G, gradePaper, viewsFor, pageH, topicOf, statementOf, examNotes } from './grading.js';
import { filterPrompt, refixPrompt } from './prompts.js';

export const AHEAD = 2;
const r2 = x => Math.round(x * 100) / 100;
const hash = v => crypto.createHash('sha256').update(JSON.stringify(v ?? null)).digest('hex').slice(0, 20);
const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
const graded = s => s.status === 'review' || s.status === 'approved';
/** ready = graded and checked against the latest version of the rubric */
export const ready = (s, ex) => s.status === 'review' && (s.rubricVersion || 0) >= (ex.rubricVersion || 0);
/** her line: the papers she has not opened yet, in her order; the first AHEAD of them must be ready */
export const line = papers => papers.filter(s => !s.seen && s.status !== 'approved' && s.status !== 'error').sort(byOrder);

/* ------------------------------------------------------------ making a correction */
/** body: { kind: 'text', text, q? } | { kind: 'weights', changes: [{ q, part, weight }] } | { kind: 'answer', q, part, step?, answer, replaces? } */
export function checkCorrection(ex, b) {
  const bad = m => Object.assign(new Error(m), { code: 'bad_request' });
  const qs = ex.understanding?.questions || [];
  const qOf = q => { const x = qs.find(y => y.q === +q); if (!x) throw bad(`no question ${q} in this exam`); return x; };
  if (b.kind === 'text') {
    const text = String(b.text || '').trim(); if (!text) throw bad('text is required');
    if (b.q != null) qOf(b.q);
    return { kind: 'text', q: b.q != null ? +b.q : null, text: (b.q != null ? `שאלה ${+b.q}: ` : '') + text.slice(0, 2000) };
  }
  if (b.kind === 'weights') {
    const changes = (b.changes || []).map(c => ({ q: +c.q, part: String(c.part), weight: +c.weight }));
    if (!changes.length || changes.some(c => !(c.weight >= 0 && c.weight <= 100))) throw bad('changes: [{ q, part, weight 0..100 }]');
    const lines = [];
    for (const q of new Set(changes.map(c => c.q))) {     // the weights of a question still add up to 100
      const parts = qOf(q).parts || [];
      const now = parts.map(p => ({ ...p, weight: changes.find(c => c.q === q && c.part === p.part)?.weight ?? p.weight }));
      for (const c of changes.filter(c => c.q === q)) if (!parts.some(p => p.part === c.part)) throw bad(`question ${q} has no part ${c.part}`);
      const sum = now.reduce((a, p) => a + (+p.weight || 0), 0);
      if (Math.abs(sum - 100) > 0.01) throw Object.assign(bad(`the weights of question ${q} add up to ${sum}, not 100`), { code: 'weights_sum' });
      lines.push(`שאלה ${q}: ` + changes.filter(c => c.q === q).map(c => `סעיף ${c.part} שווה ${c.weight}% (במקום ${parts.find(p => p.part === c.part).weight}%)`).join(', '));
    }
    return { kind: 'weights', q: null, changes, text: lines.join('; ') };
  }
  if (b.kind === 'answer') {
    const x = qOf(b.q), answer = String(b.answer || '').trim();
    if (!answer || !(x.parts || []).some(p => p.part === String(b.part))) throw bad('answer: { q, part, answer }');
    return { kind: 'answer', q: +b.q, part: String(b.part), step: b.step != null ? +b.step : null, answer, replaces: !!b.replaces,
      text: `שאלה ${+b.q} סעיף ${b.part}: ${b.replaces ? 'התשובה הסופית הנכונה היא' : 'גם התשובה הזו נכונה:'} ${answer}` };
  }
  throw bad('kind is text, weights or answer');
}

/** save it: the exam's rubric version goes up, the line goes into the exam's decisions (so every paper graded from now on
 * is graded with it), and structured weights go into how Claude understood the rubric */
export async function addCorrection(store, T, eid, body) {
  let made;
  const ex = await store.patch(T('exams', eid), x => {
    const c = checkCorrection(x, body), version = (x.rubricVersion || 0) + 1;
    made = { ...c, version, at: Date.now() };
    const u = x.understanding && structuredClone(x.understanding);
    if (c.kind === 'weights' && u) for (const ch of c.changes) { const p = u.questions.find(q => q.q === ch.q)?.parts?.find(p => p.part === ch.part); if (p) p.weight = ch.weight; }
    return { rubricVersion: version, notes: [...(x.notes || []), c.text], understanding: u };
  });
  const id = 'c' + String(made.version).padStart(4, '0');
  return { ex, correction: await store.put(T('exams', eid, 'corrections', id), made) };
}

/* ------------------------------------------------------------ stage 1: by code, no Claude */
/** a part's weight changes: its steps, scores, deductions and decision options change in the same proportion */
function applyWeights(res, changes) {
  let changed = false;
  for (const c of changes) {
    const p = (res.parts || []).find(x => x.part === c.part); if (!p) continue;
    const was = (p.steps || []).reduce((a, s) => a + (+s.weight || 0), 0);
    if (!was || Math.abs(was - c.weight) < 0.001) continue;
    const k = c.weight / was; changed = true;
    p.steps.forEach(s => { s.weight = r2((+s.weight || 0) * k); s.score = r2((+s.score || 0) * k); });
    for (const m of res.marks || []) if (m.part === c.part) { if (m.amount != null) m.amount = r2(+m.amount * k); if (m.amount0 != null) m.amount0 = r2(+m.amount0 * k); if (m.pct != null) m.pct = r2(+m.pct * k); }
    for (const d of res.pending || []) if (d.part === c.part) for (const o of d.options || []) o.score = r2((+o.score || 0) * k);
  }
  if (changed) G.syncMarks(res);
  return changed;
}
const norm = s => String(s || '').replace(/[\s\u2066-\u2069\u200e\u200f]/g, '').replace(/[−–]/g, '-').toLowerCase();
/** another (or the right) final answer: decided by what the student wrote, as read. 'unsure' when that is not enough. */
function applyAnswer(res, c) {
  const p = (res.parts || []).find(x => x.part === c.part); if (!p?.steps?.length) return 'no';
  const j = c.step != null ? c.step : p.steps.length - 1, st = p.steps[j]; if (!st) return 'unsure';
  const has = norm(st.read).includes(norm(c.answer));
  if (!st.read) return 'unsure';
  if (+st.score < +st.weight && has) {                          // she wrote it and lost points: they come back
    st.score = st.weight; res.marks = (res.marks || []).filter(m => !(m.kind === 'deduct' && m.part === c.part && (m.step ?? 0) === j));
    return 'changed';
  }
  if (c.replaces && +st.score >= +st.weight && !has) return 'unsure';   // full points for an answer that is now wrong: Claude decides how much
  return 'no';
}

/* ------------------------------------------------------------ one paper, checked against every correction it has not seen */
async function refreshPaper(sp, ex, s0, ctx) {
  const P = sp.T('exams', ex.id, 'papers', s0.id), target = ex.rubricVersion || 0, from = s0.rubricVersion || 0;
  if (from >= target || !graded(s0)) return { changed: 0 };
  const cs = (await sp.store.list(sp.T('exams', ex.id, 'corrections'))).filter(c => c.version > from && c.version <= target).sort((a, b) => a.version - b.version);
  const openProps = (await sp.store.list(sp.T('exams', ex.id, 'proposals'))).filter(p => p.sid === s0.id && p.status === 'open');
  const base = structuredClone(s0.results || {});
  for (const p of openProps) for (const ch of p.changes) base[ch.q] = structuredClone(ch.after);   // proposals build on each other
  const rubric = (await sp.store.get(sp.T('exams', ex.id, 'files', 'rubric')))?.text || '';
  const changes = [], checks = [];
  for (const k of Object.keys(base).map(Number).sort((a, b) => a - b)) {
    if (!base[k]?.parts) continue;
    const rel = cs.filter(c => c.q == null ? c.kind !== 'weights' || c.changes.some(x => x.q === k) : c.q === k);
    if (!rel.length) continue;
    if (await ctx.cancelled()) throw new ClaudeError('cancelled');
    let cur = structuredClone(base[k]), why = '';
    const texts = [];
    let direct = false;                                           // a structured correction code could not settle: no filter
    for (const c of rel) {
      if (c.kind === 'weights') applyWeights(cur, c.changes.filter(x => x.q === k));
      else if (c.kind === 'answer') { if (applyAnswer(cur, c) === 'unsure') { texts.push(c.text); direct = true; } }
      else texts.push(c.text);
    }
    let verdict = texts.length ? null : 'code';
    if (texts.length && !direct) {                                // stage 2: the everyday model, text only
      await ctx.progress({ now: `${s0.name}: האם התיקון נוגע לשאלה ${k}` });
      let f = null;
      try { f = await sp.ask('filter', filterPrompt({ q: k, rubric: G.rubricSection(rubric, k), statement: statementOf(ex, k), corrections: texts, previous: G.compact(cur) }), [], ctx.signal, ex.id); }
      catch (e) { if (e?.code === 'rate_limited' || e?.code === 'cancelled') throw e; }
      verdict = f?.touches === 'no' || f?.touches === 'yes' ? f.touches : 'maybe';    // anything else counts as "maybe"
    }
    if (texts.length && verdict !== 'no') {                       // stage 3: the strong model, with the pages
      if (direct) verdict = 'maybe';
      await ctx.progress({ now: `${s0.name}: מתקן את שאלה ${k} לפי התיקון` });
      const pgs = (s0.map?.questions?.find(x => x.q === k)?.pages || [...new Set(cur.parts.map(p => p.page).filter(Boolean))]).filter(p => s0.pages[p - 1]);
      const { used, imgs } = await viewsFor(sp, s0, pgs);
      const o = await sp.ask('refix', refixPrompt({ q: k, rules: G.rulesFor(await sp.rules(), topicOf(ex, k)), sessionRules: await sp.sessionRules(), examNotes: examNotes(ex),
        rubric: G.rubricSection(rubric, k), statement: statementOf(ex, k), corrections: texts, views: used, previous: G.toPixels(cur, used),
        points: G.grade(s0.results, s0, ex).points(k) }), imgs, ctx.signal, ex.id);
      if (o?.changed && Array.isArray(o.result?.parts)) {
        const nr = G.toPage(o.result, used, pgs); nr.q = k; nr.firstPage = cur.firstPage; nr.marks = nr.marks || [];
        G.keepHerDecisions(cur, nr); G.syncMarks(nr); G.tidy(nr, n => pageH(s0.pages[n - 1]));
        cur = nr; why = String(o.answer || '');
      }
    }
    checks.push({ q: k, verdict });
    if (JSON.stringify(cur) !== JSON.stringify(base[k])) changes.push({ q: k, after: cur, why, cids: rel.map(c => c.id) });
  }

  /* commit: on a paper she has not opened, the change is applied and marked; otherwise it becomes a proposal */
  let proposal = null, applied = 0;
  await sp.store.patch(P, x => {
    const mine = changes.every(c => hash(x.results?.[c.q]) === hash(s0.results?.[c.q]));   // she did not touch it meanwhile
    if (!x.seen && x.status === 'review' && !openProps.length && mine) {
      const results = { ...x.results }, fixUndo = { ...(x.fixUndo || {}) }, updates = [...(x.updates || [])];
      for (const c of changes) {
        const key = `v${target}-q${c.q}`;
        fixUndo[key] = x.results[c.q];
        updates.push({ key, at: Date.now(), q: c.q, version: target, cids: c.cids, text: 'עודכן לפי התיקון במחוון: ' + cs.filter(k => c.cids.includes(k.id)).map(k => k.text).join('; '),
          from: G.score(x.results[c.q]).pct, to: G.score(c.after).pct, why: c.why });
        results[c.q] = c.after; applied++;
      }
      return { results, fixUndo, updates: updates.slice(-50), rubricVersion: target };
    }
    if (changes.length) proposal = { x };
    return { rubricVersion: target };
  });
  if (proposal) {
    const x = proposal.x, merged = new Map();
    for (const p of openProps) for (const ch of p.changes) merged.set(ch.q, ch);           // a new proposal replaces the open ones
    for (const c of changes) merged.set(c.q, { q: c.q, after: c.after, why: c.why, cids: [...new Set([...(merged.get(c.q)?.cids || []), ...c.cids])] });
    const list = [...merged.values()].map(c => ({ ...c, baseHash: hash(x.results[c.q]), from: G.score(x.results[c.q]).pct, to: G.score(c.after).pct }));
    const after = { ...x.results }; for (const c of list) after[c.q] = c.after;
    const id = `p${target}-${s0.id}`;
    proposal = await sp.store.put(sp.T('exams', ex.id, 'proposals', id), { sid: s0.id, name: x.name, version: target, fromVersion: Math.min(from, ...openProps.map(p => p.fromVersion ?? from)),
      cids: [...new Set(list.flatMap(c => c.cids))], changes: list, gradeFrom: G.grade(x.results, x, ex).round, gradeTo: G.grade(after, x, ex).round,
      approvedGrade: x.approvedGrade ?? null, status: 'open', at: Date.now() });
    for (const p of openProps) if (p.id !== id) await sp.store.patch(sp.T('exams', ex.id, 'proposals', p.id), { status: 'superseded', by: id });
  }
  return { changed: applied, proposal: proposal?.id || null, checks };
}

/* ------------------------------------------------------------ jobs */
/** "ahead": keep the first AHEAD papers of her line graded and up to date. Looks again after each paper, so a paper she
 * opens meanwhile leaves the line and the next one comes in. */
export async function aheadJob(sp, job, ctx) {
  let done = 0;
  for (let i = 0; i < 200; i++) {
    const ex = await sp.store.get(sp.T('exams', job.eid));
    if (!ex || ex.status !== 'ready' || ex.rolling === false) return { done };
    const papers = await sp.store.list(sp.T('exams', ex.id, 'papers'));
    if (!papers.some(s => graded(s) || s.seen)) return { done };   // the first ones start by her button (as today)
    const next = line(papers).slice(0, AHEAD).find(s => !ready(s, ex));
    if (!next) return { done };
    if (await ctx.cancelled()) throw new ClaudeError('cancelled');
    try {
      if (next.status === 'new' || next.status === 'running') await gradePaper(sp, ex, next, ctx);
      else await refreshPaper(sp, ex, next, ctx);
    } catch (e) {
      if (e?.code === 'rate_limited' || e?.code === 'cancelled') throw e;
      await sp.store.patch(sp.T('exams', ex.id, 'papers', next.id), { status: 'error', error: String(e?.message || e?.code).slice(0, 200) });
    }
    done++;
  }
  return { done };
}
/** low priority: papers she opened or approved are checked, to build the proposals. all = also the unopened ones
 * beyond the line (the night run: one check then covers every correction so far). */
export async function proposeJob(sp, job, ctx) {
  let done = 0;
  for (let i = 0; i < 1000; i++) {
    const ex = await sp.store.get(sp.T('exams', job.eid)); if (!ex) return { done };
    const papers = (await sp.store.list(sp.T('exams', ex.id, 'papers'))).sort(byOrder);
    const next = papers.find(s => graded(s) && (s.rubricVersion || 0) < (ex.rubricVersion || 0) && (s.seen || s.status === 'approved' || job.args.all));
    if (!next) return { done };
    await refreshPaper(sp, ex, next, ctx); done++;
  }
  return { done };
}

/* ------------------------------------------------------------ her answers */
export async function acceptProposal(store, T, ex, id) {
  const PP = T('exams', ex.id, 'proposals', id), p = await store.get(PP);
  if (!p) throw Object.assign(new Error('no such proposal'), { code: 'not_found' });
  if (p.status !== 'open') throw Object.assign(new Error('this proposal is ' + p.status), { code: 'not_open' });
  let stale = false;
  const s = await store.patch(T('exams', ex.id, 'papers', p.sid), x => {
    if (p.changes.some(c => hash(x.results?.[c.q]) !== c.baseHash)) { stale = true; return { rubricVersion: Math.min(x.rubricVersion || 0, p.fromVersion || 0) }; }   // she changed it since: check again
    const results = { ...x.results }; for (const c of p.changes) results[c.q] = c.after;
    const grade = G.grade(results, x, ex).round;
    const log = [...(x.log || []), { at: Date.now(), src: 'אישרה הצעה לפי תיקון במחוון', from: G.grade(x.results, x, ex).round, to: grade, parts: p.changes.map(c => ({ q: c.q, part: 'כל השאלה', from: c.from, to: c.to })) }].slice(-100);
    return { results, log, ...(x.status === 'approved' ? { approvedGrade: grade, approvedAt: Date.now() } : {}) };   // accepting it is her approval of the new grade
  });
  await store.patch(PP, { status: stale ? 'stale' : 'accepted', decidedAt: Date.now() });
  if (stale) throw Object.assign(new Error('the paper changed since this proposal; it will be checked again'), { code: 'stale' });
  return s;
}
export async function rejectProposal(store, T, ex, id) {
  const PP = T('exams', ex.id, 'proposals', id), p = await store.get(PP);
  if (!p) throw Object.assign(new Error('no such proposal'), { code: 'not_found' });
  if (p.status !== 'open') throw Object.assign(new Error('this proposal is ' + p.status), { code: 'not_open' });
  return store.patch(PP, { status: 'rejected', decidedAt: Date.now() });          // the paper stays exactly as it was
}
export async function revertUpdate(store, T, eid, sid, key) {
  let found = false;
  const s = await store.patch(T('exams', eid, 'papers', sid), x => {
    const old = x.fixUndo?.[key], u = (x.updates || []).find(y => y.key === key && !y.back);
    if (!old || !u) return {};
    found = true;
    const fixUndo = { ...x.fixUndo }; delete fixUndo[key];
    return { results: { ...x.results, [u.q]: old }, fixUndo, updates: x.updates.map(y => y.key === key ? { ...y, back: Date.now() } : y) };
  });
  if (!found) throw Object.assign(new Error('nothing to put back'), { code: 'not_found' });
  return s;
}

/** the summary card of one correction */
export async function summary(store, T, ex, c) {
  const papers = (await store.list(T('exams', ex.id, 'papers'))).filter(graded);
  const props = (await store.list(T('exams', ex.id, 'proposals'))).filter(p => p.cids.includes(c.id));
  const checked = papers.filter(s => (s.rubricVersion || 0) >= c.version);
  const updated = checked.filter(s => (s.updates || []).some(u => u.cids.includes(c.id)));
  const open = props.filter(p => p.status === 'open');
  const withProposal = new Set(props.filter(p => p.status !== 'superseded').map(p => p.sid));
  const inLine = new Set(line(papers).slice(0, AHEAD).map(s => s.id));
  const waiting = papers.filter(s => (s.rubricVersion || 0) < c.version);
  return {
    correction: c.id, text: c.text, version: c.version,
    graded: papers.length, checked: checked.length,
    changed: updated.length + withProposal.size,
    unchanged: checked.filter(s => !withProposal.has(s.id) && !updated.some(u => u.id === s.id)).length,
    updatedUnopened: updated.map(s => ({ sid: s.id, name: s.name, reverted: (s.updates || []).filter(u => u.cids.includes(c.id)).every(u => u.back) })),
    waitingForHer: open.map(p => ({ proposal: p.id, sid: p.sid, name: p.name, gradeFrom: p.gradeFrom, gradeTo: p.gradeTo, approved: p.approvedGrade != null })),
    accepted: props.filter(p => p.status === 'accepted').length, rejected: props.filter(p => p.status === 'rejected').length,
    notYetChecked: { inLine: waiting.filter(s => inLine.has(s.id)).length, later: waiting.filter(s => !inLine.has(s.id) && !s.seen && s.status !== 'approved').length,
      opened: waiting.filter(s => s.seen || s.status === 'approved').length },
    done: waiting.length === 0,
  };
}
