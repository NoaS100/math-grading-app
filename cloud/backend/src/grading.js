// The grading jobs, on the server: what app/run.js and the screens do in the browser today, built on the shared
// grading logic (cloud/shared/grader.cjs, copied from app/engine.js). Each step is saved as soon as it is done.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ClaudeError, PRICES } from './claude.js';
import { bands, wholePage } from './images.js';
import { surveyMapPrompt, transcribePrompt, withAskDetail } from './prompts.js';
import { locateJob } from './questionnaire.js';
import { snapMarks } from './snap.js';

const require = createRequire(import.meta.url);
const G = require('../../shared/grader.cjs');
export { G };
const BUILT_IN_RULES = fs.readFileSync(fileURLToPath(new URL('../../shared/rules.md', import.meta.url)), 'utf8');
const MAX_IMAGES = 20;                                           // images per call (the artifact's default)

export const topicOf = (ex, q) => (ex.understanding?.questions || []).find(x => String(x.q) === String(q))?.topic || '';
export const statementOf = (ex, q) => (ex.understanding?.questions || []).find(x => x.q === q)?.statement;
export const examNotes = ex => [...(ex.setupNotes || []), ...(ex.notes || [])];

/** everything a job needs, for one teacher: her data, Claude, images, and usage counting */
export function teacherSpace({ store, claude, images, capUsd = 0 }, tid) {
  const T = (...s) => ['t', tid, ...s];
  return {
    T, store, images, claude, capUsd,
    count: u => countUse(store, T, u),                           // what a batch answer used (batch.js)
    async rules() {                                              // her skill text if she loaded one, else the built-in rules
      const skill = await store.get(T('settings', 'skill'));
      return skill?.text || BUILT_IN_RULES;
    },
    async sessionRules(ex) {                                     // the rules she added, oldest first; one kept for one exam only there
      return (await store.list(T('rules'))).filter(r => r.on !== false && (!r.scope || r.scope === 'all' || r.scope === ex?.id)).sort((a, b) => (a.created || 0) - (b.created || 0)).map(r => r.text);
    },
    async ask(job, prompt, imgs, signal, eid, tier) {          // tier: only when the screens choose it (compat.js)
      await checkCap(this);
      const t0 = Date.now();
      let out, err = null;
      try { out = await claude.json({ job, prompt, images: imgs, signal, tier }); return out.value; }
      catch (e) { err = e; throw e; }
      finally { await countUse(store, T, { job, eid, usage: out?.usage, images: imgs.length, ms: Date.now() - t0, err }).catch(() => {}); }
    },
    async page(stu, n) {                                         // page n (1-based) of a paper: { buf, width, height, type }
      const p = stu.pages?.[n - 1]; if (!p) return null;
      const buf = await store.getBlob(T('pages', p.blob)), side = [90, 270].includes(((p.rotate || 0) % 360 + 360) % 360);
      return buf && { ...p, buf, ...(side ? { width: p.height, height: p.width } : {}) };   // the page as she turned it: the bands are cut from that
    },
  };
}

/* ------------------------------------------------------------ usage: what Claude did, per day, per job and per exam.
 * Real token counts from the API (the artifact could only estimate them), and the cost by PRICES. */
async function countUse(store, T, { job, eid, usage, images, ms, err }) {
  const day = new Date().toISOString().slice(0, 10);
  const u = usage || { model: 'unknown', tier: '', inTok: 0, outTok: 0, cacheRead: 0, cacheWrite: 0, measured: false };
  const price = PRICES[u.priceKey] || { in: 0, out: 0, cacheRead: 0 };
  const w1h = Math.min(u.cacheWrite1h || 0, u.cacheWrite || 0);    // writing to the cache: 1.25 × the price for 5 minutes, 2 × for an hour
  const usd = (u.inTok * price.in + u.outTok * price.out + u.cacheRead * price.cacheRead + ((u.cacheWrite || 0) - w1h) * price.in * 1.25 + w1h * price.in * 2) / 1e6 * (u.batch ? 0.5 : 1);   // a batch: half
  // saved: what half price saved on a batch call (the full price was twice what it cost)
  const add = (o, k) => { const x = o[k] = o[k] || { n: 0, fail: 0, inTok: 0, outTok: 0, cacheRead: 0, cacheWrite: 0, images: 0, ms: 0, usd: 0 };
    x.n++; if (err) x.fail++; x.inTok += u.inTok; x.outTok += u.outTok; x.cacheRead += u.cacheRead || 0; x.cacheWrite = (x.cacheWrite || 0) + (u.cacheWrite || 0); x.images += images; x.ms += ms; x.usd += usd;
    if (u.batch) { x.saved = (x.saved || 0) + usd; x.batchUsd = (x.batchUsd || 0) + usd; } };
  const now = (await store.get(T('usage', day))) || { day, jobs: {}, exams: {}, models: {}, measured: true };
  const d = { day, jobs: now.jobs, exams: now.exams, models: now.models, examJobs: now.examJobs || {}, measured: now.measured && !!u.measured };
  add(d.jobs, job); add(d.models, u.model); if (eid) { add(d.exams, eid); add(d.examJobs[eid] = d.examJobs[eid] || {}, job); }
  await store.put(T('usage', day), d);
}

/** what this month cost so far, in dollars (the usage records of the days of this month) */
export async function monthUsd(store, T, now = new Date()) {
  const m = now.toISOString().slice(0, 7);
  return (await store.list(T('usage'))).filter(d => String(d.day).startsWith(m)).reduce((a, d) => a + Object.values(d.jobs || {}).reduce((b, x) => b + (x.usd || 0), 0), 0);
}
/** the month's cap (BODEKET_MONTH_CAP_USD, the owner's host setting): no new request to Claude once it is reached */
export async function checkCap(sp) {
  if (!(sp.capUsd > 0)) return;
  const spent = await monthUsd(sp.store, sp.T);
  if (spent >= sp.capUsd) throw new ClaudeError('cost_cap', 'this month cap is reached', { spent, cap: sp.capUsd });
}

/* ------------------------------------------------------------ 1. read the rubric */
export async function understand(sp, job, ctx) {
  const ex = await sp.store.get(sp.T('exams', job.eid));
  let rubric = (await sp.store.get(sp.T('exams', job.eid, 'files', 'rubric')))?.text || '';
  const pageImgs = async pages => { const out = []; for (const p of pages.slice(0, MAX_IMAGES)) { const pg = { ...p, buf: await sp.store.getBlob(sp.T('pages', p.blob)) }; out.push(await sp.images.render(pg, { ...wholePage(pg, G.fitClaude), page: out.length + 1 })); } return out; };
  if (!rubric && ex.rubricPages?.length) {          // a PDF rubric, sent as page images: Claude copies it into text first (as the app does)
    await ctx.progress({ now: `נקראים ${ex.rubricPages.length} העמודים של המחוון`, step: 'transcribe' });
    const out = await sp.ask('transcribe', transcribePrompt(Math.min(ex.rubricPages.length, MAX_IMAGES)), await pageImgs(ex.rubricPages), ctx.signal, ex.id);
    rubric = String(out?.text || '').slice(0, 240000);
    if (rubric) await sp.store.put(sp.T('exams', job.eid, 'files', 'rubric'), { text: rubric });
  }
  if (!rubric) throw new ClaudeError('no_rubric', 'the exam has no rubric yet');
  await ctx.progress({ now: 'המחוון נקרא', step: 'understand' });
  const qn = ex.questionnaire?.pages || [], qImgs = qn.length ? await pageImgs(qn) : [];
  const u = await sp.ask('understand', withAskDetail(G.understandPrompt({ rubricText: rubric, rules: await sp.rules(), examText: ex.examText || '', examImages: qImgs.length })), qImgs, ctx.signal, ex.id);
  if (!Array.isArray(u.questions)) throw new ClaudeError('invalid_json', 'no questions in the answer');
  await sp.store.patch(sp.T('exams', ex.id), x => ({ understanding: u, status: 'setup', ...(x.titleAuto && u.title ? { title: String(u.title).slice(0, 200) } : {}) }));
  if (qn.length) {                                  // where each question is in the questionnaire, so setup can show it beside the rubric
    await ctx.progress({ now: 'כל שאלה נמצאת בשאלון', step: 'locate' });
    await locateJob(sp, job, ctx).catch(() => null);
  }
  return { questions: u.questions.length };
}

/* ------------------------------------------------------------ 2. one paper: which question is on which page
 * The same call returns the class-survey fingerprints of every part (PLAN.md §10): no second call with images. */
export async function mapPaper(sp, ex, stu, signal) {
  const asks = await mapAsks(sp, ex, stu), answers = [];
  for (const a of asks) answers.push(await sp.ask('map', a.prompt, a.imgs, signal, ex.id));
  return mergeMap(asks, answers);
}
/** the calls that map one paper: its pages, MAX_IMAGES at a time (the views are kept to place the fingerprints) */
export async function mapAsks(sp, ex, stu) {
  const n = MAX_IMAGES, questions = ex.understanding?.questions || [], asks = [];
  for (let s = 0; s < stu.pages.length; s += n) {
    const nums = stu.pages.slice(s, s + n).map((_, i) => s + i + 1);
    const imgs = [], views = [];
    for (const p of nums) { const pg = await sp.page(stu, p), v = { ...wholePage(pg, G.fitClaude), page: p }; views.push(v); imgs.push(await sp.images.render(pg, v)); }
    const part = stu.pages.length > n ? `\nNOTE: this paper has ${stu.pages.length} pages and you see only pages ${nums[0]} to ${nums.at(-1)} now. In "notes" never say that a question is missing or unanswered: it may be on the other pages.` : '';
    asks.push({ prompt: surveyMapPrompt(G.mapPrompt({ pages: nums, questions }) + part, { questions }), imgs, views });
  }
  return asks;
}
/** the answers of those calls, in order → one map of the paper */
export function mergeMap(asks, answers) {
  const out = { pages: [], questions: [], notes: '', prints: [] };
  answers.forEach((m, k) => {
    const { views } = asks[k];
    out.pages.push(...(m.pages || []));
    for (const q of m.questions || []) {
      const have = out.questions.find(x => x.q === q.q);
      if (have) have.pages.push(...q.pages.filter(p => !have.pages.includes(p))); else out.questions.push({ q: q.q, pages: [...q.pages] });
    }
    if (m.notes) out.notes += (out.notes ? ' ' : '') + m.notes;
    for (const pr of Array.isArray(m.prints) ? m.prints : []) {         // positions: pixels of the whole-page image → page units
      const v = views[Math.max(0, Math.min(views.length - 1, (+pr.img || 1) - 1))];
      const box = Array.isArray(pr.box) && pr.box.length === 4 ? [pr.box[0] / v.w * 1000, v.y0 + pr.box[1] / v.h * (v.y1 - v.y0), pr.box[2] / v.w * 1000, v.y0 + pr.box[3] / v.h * (v.y1 - v.y0)].map(Math.round) : null;
      out.prints.push({ q: +pr.q, part: String(pr.part || ''), answer: String(pr.answer || '').slice(0, 120), sure: ['high', 'medium', 'low'].includes(pr.sure) ? pr.sure : 'low',
        method: String(pr.method || '').slice(0, 60), flags: (Array.isArray(pr.flags) ? pr.flags : []).map(String).slice(0, 5), page: v.page, box });
    }
  });
  return out;
}
/** save a paper's map, and turn the pages Claude found sideways */
export const saveMap = (sp, ex, stu, map) => {
  const pages = stu.pages.map((p, i) => { const r = map.pages.find(x => x.page === i + 1)?.rotate || 0; return r ? { ...p, rotate: ((p.rotate || 0) + r) % 360 } : p; });
  return sp.store.patch(sp.T('exams', ex.id, 'papers', stu.id), { map, pages });
};
/** the map (and fingerprints) of a paper, made once */
export async function ensureMap(sp, ex, stu, ctx) {
  if (stu.map) return stu;
  await ctx.progress({ now: `${stu.name}: הדפים ממוינים לשאלות` });
  return saveMap(sp, ex, stu, await mapPaper(sp, ex, stu, ctx.signal));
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

/* ------------------------------------------------------------ 3. grade one question of one paper */
export async function gradeQuestion(sp, ex, stu, q, ctx, ctxData) {
  const a = await gradeAsk(sp, ex, stu, q, ctxData || await gradingData(sp, ex));
  if (!a) return { stu, skipped: true };
  const res = await sp.ask('grade', a.prompt, a.imgs, ctx.signal, ex.id);
  return { stu: await saveGrade(sp, ex, stu.id, q.q, res, a) };
}
/** the call that grades question q of a paper (null: the rubric has no section for it) */
export async function gradeAsk(sp, ex, stu, q, { rubric, rules, sessionRules }) {
  const rub = G.rubricSection(rubric, q.q);
  if (!rub.section) return null;
  const pgs = q.pages.filter(p => stu.pages[p - 1]);
  const { used, imgs } = await viewsFor(sp, stu, pgs);
  return { pgs, used, imgs, version: ex.rubricVersion || 0,        // this question is graded against this version
    prompt: G.prompt({ q: q.q, points: G.grade(stu.results || {}, stu, ex).points(q.q), rules: G.rulesFor(rules, topicOf(ex, q.q)), rubric: rub, views: used,
      studentLabel: 'תלמיד/ה', sessionRules, herWay: '', examNotes: examNotes(ex), statement: statementOf(ex, q.q),
      areas: G.areasFor(stu.skip || [], used), fixed: (stu.skipFixed || []).filter(p => pgs.includes(p)) }) };   // her areas (areas.js)
}
/** Claude's answer for question q → the paper, saved at once. { pgs, used, version }: from gradeAsk.
 * never: a question that has a result already keeps it (a batch answer that comes after she graded it some other way) */
export async function saveGrade(sp, ex, sid, q, res, { pgs, used, version }, { keep = false } = {}) {
  if (!Array.isArray(res?.parts)) throw new ClaudeError('invalid_json', 'no parts in the answer');
  const stu = await sp.store.get(sp.T('exams', ex.id, 'papers', sid));
  if (keep && stu.results?.[q]) return stu;
  G.toPage(res, used, pgs);
  await snapMarks(sp, stu, res);                                  // each box onto its line of ink, as the artifact's G.snapAll (snap.js)
  res.q = q; res.firstPage = pgs[0];
  res.pending = (res.pending || []).map(d => { const c = { ...d }; delete c.chosen; delete c.by; return c; });
  G.tidy(res, n => pageH(stu.pages[n - 1]));
  await fillReasons(sp, ex, q, res);
  return sp.store.patch(sp.T('exams', ex.id, 'papers', sid), x => keep && x.results?.[q] ? {} : ({ results: { ...(x.results || {}), [q]: res }, qv: { ...(x.qv || {}), [q]: version } }));
}
/** every deduction gets a reason before she sees it (the owner, 31.12: "a student must know why points came off, and how to do
 * better"): the ones the grading left without one ask the artifact's own G.whyPrompt, text only, the light tier. A failure leaves it
 * open, and it waits for her as "חסר נימוק" (open.js), as before. */
export async function fillReasons(sp, ex, q, res) {
  const miss = G.noReason(res); if (!miss.length) return 0;
  const rubric = G.rubricSection((await sp.store.get(sp.T('exams', ex.id, 'files', 'rubric')))?.text || '', q);
  let n = 0;
  for (const { m } of miss) {
    const st = res.parts?.find(p => p.part === m.part)?.steps?.[m.step ?? 0];
    try { const out = await sp.ask('why', G.whyPrompt({ q, part: m.part, step: st, amount: +m.amount, res: G.compact(res), rubric }), [], undefined, ex.id);
      const w = G.clean(out?.why || ''); if (w) { m.why = w; m.whyAuto = true; n++; } } catch { /* stays open: she writes it */ }
  }
  return n;
}
export const gradingData = async (sp, ex) => ({ rubric: (await sp.store.get(sp.T('exams', ex.id, 'files', 'rubric')))?.text || '', rules: await sp.rules(), sessionRules: await sp.sessionRules(ex) });
/** a paper is graded when every question found on it is */
export const allGraded = s => !!s.map && (s.map.questions || []).filter(q => q.pages?.length).every(q => s.results?.[q.q] || (s.skipped || []).includes(q.q) || (s.dropped || []).some(d => +d.q === q.q));

/* ------------------------------------------------------------ 4. grade one paper, question by question */
export async function gradePaper(sp, ex, stu, ctx) {
  const P = sp.T('exams', ex.id, 'papers', stu.id);
  const data = await gradingData(sp, ex);
  await sp.store.patch(P, { status: 'running', error: '', rubricVersion: ex.rubricVersion || 0 });   // graded against this version of the rubric
  stu = await ensureMap(sp, ex, stu, ctx);
  const skipped = [];
  const qs = (stu.map.questions || []).filter(q => q.pages?.length);
  for (const [k, q] of qs.entries()) {
    if (stu.results?.[q.q]) continue;                            // graded before the job stopped (or by question): never twice
    if ((stu.dropped || []).some(d => +d.q === q.q)) continue;    // she took it out of grading (areas.js)
    if (await ctx.cancelled()) throw new ClaudeError('cancelled');
    await ctx.progress({ now: `${stu.name}: נבדקת שאלה ${q.q} (${k + 1} מתוך ${qs.length})` });
    const r = await gradeQuestion(sp, ex, stu, q, ctx, data);
    stu = r.stu; if (r.skipped) skipped.push(q.q);
  }
  return sp.store.patch(P, { status: 'review', gradedAt: Date.now(), skipped });
}

/** the grading run: papers waiting in her order (or the ones named), at most `limit` */
export async function gradeRun(sp, job, ctx) {
  const ex = await sp.store.get(sp.T('exams', job.eid));
  if (!ex || ex.status !== 'ready') throw new ClaudeError('not_ready', 'the exam is not confirmed yet');
  const all = (await sp.store.list(sp.T('exams', ex.id, 'papers'))).sort((a, b) => (a.order || 0) - (b.order || 0));
  const want = job.args.papers?.length ? all.filter(s => job.args.papers.includes(s.id)) : all.filter(s => (s.status === 'new' || s.status === 'running') && !s.batch);   // a paper in a batch waits for it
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
    rubric: G.rubricSection(rubric, q), views: used, studentLabel: 'תלמיד/ה', sessionRules: await sp.sessionRules(ex), examNotes: examNotes(ex),
    statement: statementOf(ex, q), previous, comment, mark: mark != null ? { index: mark, mark: previous.marks?.[mark] } : null, decision: null }), imgs, ctx.signal, ex.id);
  if (!Array.isArray(out.result?.parts)) throw new ClaudeError('invalid_json', 'no result in the answer');
  const nr = G.toPage(out.result, used, pgs);
  await snapMarks(sp, stu, nr);
  G.keepHerDecisions(res, nr, null);
  nr.q = q; nr.firstPage = res.firstPage; nr.marks = nr.marks || [];
  G.keepHerMarks(res, nr, mark);
  G.tidy(nr, n => pageH(stu.pages[n - 1]));
  await fillReasons(sp, ex, q, nr);
  await sp.store.patch(P, s => ({ results: { ...s.results, [q]: nr },
    feedback: [...(s.feedback || []), { q, comment, mark, answer: out.answer || '', rule: out.rule?.general !== false ? out.rule?.text || '' : '', at: Date.now() }] }));
  return { answer: out.answer || '', rule: out.rule || null };
}
