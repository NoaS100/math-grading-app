// The grading jobs, on the server: what app/run.js and the screens do in the browser today, built on the shared
// grading logic (cloud/shared/grader.cjs, copied from app/engine.js). Each step is saved as soon as it is done.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ClaudeError, PRICES } from './claude.js';
import { bands, wholePage } from './images.js';

const require = createRequire(import.meta.url);
const G = require('../../shared/grader.cjs');
export { G };
const BUILT_IN_RULES = fs.readFileSync(fileURLToPath(new URL('../../shared/rules.md', import.meta.url)), 'utf8');
const MAX_IMAGES = 20;                                           // images per call (the artifact's default)

export const topicOf = (ex, q) => (ex.understanding?.questions || []).find(x => String(x.q) === String(q))?.topic || '';
export const statementOf = (ex, q) => (ex.understanding?.questions || []).find(x => x.q === q)?.statement;
export const examNotes = ex => [...(ex.setupNotes || []), ...(ex.notes || [])];

/** everything a job needs, for one teacher: her data, Claude, images, and usage counting */
export function teacherSpace({ store, claude, images }, tid) {
  const T = (...s) => ['t', tid, ...s];
  return {
    T, store, images,
    async rules() {                                              // her skill text if she loaded one, else the built-in rules
      const skill = await store.get(T('settings', 'skill'));
      return skill?.text || BUILT_IN_RULES;
    },
    async sessionRules() {                                       // the rules she added in the app, oldest first
      return (await store.list(T('rules'))).filter(r => r.on !== false).sort((a, b) => (a.created || 0) - (b.created || 0)).map(r => r.text);
    },
    async ask(job, prompt, imgs, signal, eid) {
      const t0 = Date.now();
      let out, err = null;
      try { out = await claude.json({ job, prompt, images: imgs, signal }); return out.value; }
      catch (e) { err = e; throw e; }
      finally { await countUse(store, T, { job, eid, usage: out?.usage, images: imgs.length, ms: Date.now() - t0, err }).catch(() => {}); }
    },
    async page(stu, n) {                                         // page n (1-based) of a paper: { buf, width, height, type }
      const p = stu.pages?.[n - 1]; if (!p) return null;
      const buf = await store.getBlob(T('pages', p.blob));
      return buf && { ...p, buf };
    },
  };
}

/* ------------------------------------------------------------ usage: what Claude did, per day, per job and per exam.
 * Real token counts from the API (the artifact could only estimate them), and the cost by PRICES. */
async function countUse(store, T, { job, eid, usage, images, ms, err }) {
  const day = new Date().toISOString().slice(0, 10);
  const u = usage || { model: 'unknown', tier: '', inTok: 0, outTok: 0, cacheRead: 0, cacheWrite: 0, measured: false };
  const price = PRICES[u.priceKey] || { in: 0, out: 0, cacheRead: 0 };
  const usd = (u.inTok * price.in + u.outTok * price.out + u.cacheRead * price.cacheRead + u.cacheWrite * price.in * 1.25) / 1e6;
  const add = (o, k) => { const x = o[k] = o[k] || { n: 0, fail: 0, inTok: 0, outTok: 0, cacheRead: 0, images: 0, ms: 0, usd: 0 };
    x.n++; if (err) x.fail++; x.inTok += u.inTok; x.outTok += u.outTok; x.cacheRead += u.cacheRead; x.images += images; x.ms += ms; x.usd += usd; };
  const now = (await store.get(T('usage', day))) || { day, jobs: {}, exams: {}, models: {}, measured: true };
  const d = { day, jobs: now.jobs, exams: now.exams, models: now.models, measured: now.measured && !!u.measured };
  add(d.jobs, job); add(d.models, u.model); if (eid) add(d.exams, eid);
  await store.put(T('usage', day), d);
}

/* ------------------------------------------------------------ 1. read the rubric */
export async function understand(sp, job, ctx) {
  const ex = await sp.store.get(sp.T('exams', job.eid));
  const rubric = (await sp.store.get(sp.T('exams', job.eid, 'files', 'rubric')))?.text || '';
  if (!rubric) throw new ClaudeError('no_rubric', 'the exam has no rubric yet');
  await ctx.progress({ now: 'קורא את המחוון' });
  const u = await sp.ask('understand', G.understandPrompt({ rubricText: rubric, rules: await sp.rules(), examText: ex.examText || '' }), [], ctx.signal, ex.id);
  if (!Array.isArray(u.questions)) throw new ClaudeError('invalid_json', 'no questions in the answer');
  await sp.store.patch(sp.T('exams', ex.id), { understanding: u, status: 'setup' });
  return { questions: u.questions.length };
}

/* ------------------------------------------------------------ 2. one paper: which question is on which page */
async function mapPaper(sp, ex, stu, signal) {
  const out = { pages: [], questions: [], notes: '' };
  const n = MAX_IMAGES;
  for (let s = 0; s < stu.pages.length; s += n) {
    const nums = stu.pages.slice(s, s + n).map((_, i) => s + i + 1);
    const imgs = [];
    for (const p of nums) imgs.push(await sp.images.render(await sp.page(stu, p), wholePage(await sp.page(stu, p), G.fitClaude)));
    const part = stu.pages.length > n ? `\nNOTE: this paper has ${stu.pages.length} pages and you see only pages ${nums[0]} to ${nums.at(-1)} now. In "notes" never say that a question is missing or unanswered: it may be on the other pages.` : '';
    const m = await sp.ask('map', G.mapPrompt({ pages: nums, questions: ex.understanding?.questions || [] }) + part, imgs, signal, ex.id);
    out.pages.push(...(m.pages || []));
    for (const q of m.questions || []) {
      const have = out.questions.find(x => x.q === q.q);
      if (have) have.pages.push(...q.pages.filter(p => !have.pages.includes(p))); else out.questions.push({ q: q.q, pages: [...q.pages] });
    }
    if (m.notes) out.notes += (out.notes ? ' ' : '') + m.notes;
  }
  return out;
}

/* the images for a question: each page in a top and a bottom band, exactly as Claude will see them */
export async function viewsFor(sp, stu, pgs) {
  const nBands = pgs.length * 2 <= MAX_IMAGES ? 2 : 1, vs = [];
  for (const p of pgs) { const pg = await sp.page(stu, p); for (const v of bands(pg, G.fitClaude, nBands)) vs.push({ ...v, page: p, pg }); }
  const used = vs.slice(0, MAX_IMAGES);
  const imgs = []; for (const v of used) imgs.push(await sp.images.render(v.pg, v));
  return { used: used.map(({ pg, ...v }) => v), imgs };
}
export const pageH = pg => pg ? 1000 * pg.height / pg.width : null;

/* ------------------------------------------------------------ 3. grade one paper, question by question */
export async function gradePaper(sp, ex, stu, ctx) {
  const P = sp.T('exams', ex.id, 'papers', stu.id);
  const rubric = (await sp.store.get(sp.T('exams', ex.id, 'files', 'rubric')))?.text || '';
  const rules = await sp.rules(), sessionRules = await sp.sessionRules();
  await sp.store.patch(P, { status: 'running', error: '', rubricVersion: ex.rubricVersion || 0 });   // graded against this version of the rubric
  let map = stu.map;
  if (!map) {
    await ctx.progress({ now: `${stu.name}: מזהה איזו שאלה בכל דף` });
    map = await mapPaper(sp, ex, stu, ctx.signal);
    const pages = stu.pages.map((p, i) => { const r = map.pages.find(x => x.page === i + 1)?.rotate || 0; return r ? { ...p, rotate: ((p.rotate || 0) + r) % 360 } : p; });
    stu = await sp.store.patch(P, { map, pages });
  }
  const results = { ...(stu.results || {}) }, skipped = [];
  const gp = G.grade(stu.results || {}, stu, ex);
  const qs = (map.questions || []).filter(q => q.pages?.length);
  for (const [k, q] of qs.entries()) {
    if (results[q.q]) continue;                                  // graded before the job stopped: never twice
    if (await ctx.cancelled()) throw new ClaudeError('cancelled');
    const rub = G.rubricSection(rubric, q.q);
    if (!rub.section) { skipped.push(q.q); continue; }
    await ctx.progress({ now: `${stu.name}: שאלה ${q.q} (${k + 1} מתוך ${qs.length})` });
    const pgs = q.pages.filter(p => stu.pages[p - 1]);
    const { used, imgs } = await viewsFor(sp, stu, pgs);
    const res = await sp.ask('grade', G.prompt({ q: q.q, points: gp.points(q.q), rules: G.rulesFor(rules, topicOf(ex, q.q)), rubric: rub, views: used,
      studentLabel: 'תלמיד/ה', sessionRules, herWay: '', examNotes: examNotes(ex), statement: statementOf(ex, q.q) }), imgs, ctx.signal, ex.id);
    if (!Array.isArray(res.parts)) throw new ClaudeError('invalid_json', 'no parts in the answer');
    G.toPage(res, used, pgs);
    // (the artifact also snaps each box to the line of ink here, G.snapAll: on the server that needs the image library)
    res.q = q.q; res.firstPage = pgs[0];
    res.pending = (res.pending || []).map(d => { const c = { ...d }; delete c.chosen; delete c.by; return c; });
    const heights = {}; for (const p of pgs) heights[p] = pageH(stu.pages[p - 1]);
    G.tidy(res, n => heights[n] ?? pageH(stu.pages[n - 1]));
    results[q.q] = res;
    await sp.store.patch(P, { results });                        // saved at once: a stop here loses nothing
  }
  return sp.store.patch(P, { status: 'review', gradedAt: Date.now(), skipped });
}

/** the grading run: papers waiting in her order (or the ones named), at most `limit` */
export async function gradeRun(sp, job, ctx) {
  const ex = await sp.store.get(sp.T('exams', job.eid));
  if (!ex || ex.status !== 'ready') throw new ClaudeError('not_ready', 'the exam is not confirmed yet');
  const all = (await sp.store.list(sp.T('exams', ex.id, 'papers'))).sort((a, b) => (a.order || 0) - (b.order || 0));
  const want = job.args.papers?.length ? all.filter(s => job.args.papers.includes(s.id)) : all.filter(s => s.status === 'new' || s.status === 'running');
  const todo = want.slice(0, job.args.limit || want.length);
  let done = 0, failed = 0;
  await ctx.progress({ total: todo.length, done: 0 });
  for (const s of todo) {
    if (await ctx.cancelled()) throw new ClaudeError('cancelled');
    try { await gradePaper(sp, ex, await sp.store.get(sp.T('exams', ex.id, 'papers', s.id)), ctx); done++; }
    catch (e) {
      if (e?.code === 'rate_limited' || e?.code === 'cancelled') throw e;   // the job waits / stops; the paper stays in line
      failed++;
      await sp.store.patch(sp.T('exams', ex.id, 'papers', s.id), { status: 'error', error: String(e?.message || e?.code).slice(0, 200) });
    }
    await ctx.progress({ done: done + failed });
  }
  return { done, failed };
}

/* ------------------------------------------------------------ her comment on one graded question */
export async function feedback(sp, job, ctx) {
  const { sid, q, comment, mark = null } = job.args;
  const ex = await sp.store.get(sp.T('exams', job.eid));
  const P = sp.T('exams', ex.id, 'papers', sid), stu = await sp.store.get(P), res = stu?.results?.[q];
  if (!res) throw new ClaudeError('not_found', 'no such question on this paper');
  const pgs = (stu.map?.questions?.find(x => x.q === q)?.pages || [...new Set(res.parts.map(p => p.page))]).filter(p => stu.pages[p - 1]);
  const { used, imgs } = await viewsFor(sp, stu, pgs);
  const rubric = (await sp.store.get(sp.T('exams', ex.id, 'files', 'rubric')))?.text || '';
  const previous = G.toPixels(res, used);
  const out = await sp.ask('feedback', G.feedbackPrompt({ q, points: G.grade(stu.results, stu, ex).points(q), rules: G.rulesFor(await sp.rules(), topicOf(ex, q)),
    rubric: G.rubricSection(rubric, q), views: used, studentLabel: 'תלמיד/ה', sessionRules: await sp.sessionRules(), examNotes: examNotes(ex),
    statement: statementOf(ex, q), previous, comment, mark: mark != null ? { index: mark, mark: previous.marks?.[mark] } : null, decision: null }), imgs, ctx.signal, ex.id);
  if (!Array.isArray(out.result?.parts)) throw new ClaudeError('invalid_json', 'no result in the answer');
  const nr = G.toPage(out.result, used, pgs);
  G.keepHerDecisions(res, nr, null);
  nr.q = q; nr.firstPage = res.firstPage; nr.marks = nr.marks || [];
  G.keepHerMarks(res, nr, mark);
  G.tidy(nr, n => pageH(stu.pages[n - 1]));
  await sp.store.patch(P, s => ({ results: { ...s.results, [q]: nr },
    feedback: [...(s.feedback || []), { q, comment, mark, answer: out.answer || '', rule: out.rule?.general !== false ? out.rule?.text || '' : '', at: Date.now() }] }));
  return { answer: out.answer || '', rule: out.rule || null };
}
