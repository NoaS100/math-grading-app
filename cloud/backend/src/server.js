// The backend of בודקת: the API in cloud/api/openapi.yaml (the part the skeleton implements), the job worker,
// and the frontend's static files. Node 22, no dependencies.
//
//   BODEKET_DEV=1 node cloud/backend/src/server.js       → http://127.0.0.1:8787  (fake Claude, data in cloud/backend/.data)
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { FileStore, Conflict, keyFromEnv } from './store.js';
import { Jobs, newId } from './jobs.js';
import { makeClaude, AnthropicClaude } from './claude.js';
import { PassThroughImages, SharpImages, loadSharp, imageSize } from './images.js';
import { G, teacherSpace, understand, gradeRun, feedback, monthUsd } from './grading.js';
import { batchRun, batchCancel } from './batch.js';
import { addCorrection, aheadJob, aheadQJob, proposeJob, acceptProposal, rejectProposal, revertUpdate, summary, aheadOf, qLine, qReady, qVersion, answered } from './corrections.js';
import { surveyJob, card, answer as answerItem, cropFor } from './survey.js';
import { compatRoutes } from './compat.js';
import { flow, decide as flowDecide, withDeduction } from './flow.js';
import { openOf } from './open.js';
import { rotate as rotatePage, reorder as reorderPages, movePage, recheckJob } from './pages.js';
import { setSkip, drop as dropQ, undrop as undropQ, addMark } from './areas.js';
import { locateJob, original } from './questionnaire.js';
import { students } from './students.js';
import { policy, skillRules, suggestions, impact, topicOf as ruleTopic, cleanText, GENERAL, NOTES } from './policy.js';
import { rulePhrasePrompt } from './prompts.js';
import { examSummary, home, ACTIVE } from './home.js';
import { match as matchFiles, missing as missingOf, roster, person as personOf, norm as normName } from './people.js';
import { summary as usageSummary } from './usage.js';
import { readingOf, readPage, chooseWord } from './reading.js';
import { daily as dailyBackup } from './backup.js';
import { alerter } from './alerts.js';
import { libs as libsFrom } from './libs.js';
import { fields as groupFields, list as groupList, summary as groupSummary, fromExams as groupsFromExams } from './groups.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(here, '../../frontend');
const APP = path.resolve(here, '../../../app');            // the artifact's screens, served as they are (phase 0, compat.js)
const TRASH_DAYS = 30, MAX_PAGE = 8 * 1024 * 1024, MAX_JSON = 2 * 1024 * 1024, MAX_PAGES = 80;

class HttpError extends Error { constructor(status, code, message) { super(message || code); this.status = status; this.code = code; } }
const bad = (m) => new HttpError(400, 'bad_request', m), notFound = (w = 'not found') => new HttpError(404, 'not_found', w);

/* ------------------------------------------------------------ auth
 * Skeleton: fixed tokens from BODEKET_DEV_TOKENS ("token:teacherId:role,..."). The real sign-in is an open decision
 * (cloud/PLAN.md); whatever it is, it ends in the same place: a session that names one teacher. */
function makeAuth(env) {
  const map = new Map();
  for (const t of (env.BODEKET_DEV_TOKENS || (String(env.BODEKET_DEV || '').trim() === '1' ? 'dev-teacher:t1:teacher,dev-owner:owner:admin' : '')).split(',').filter(Boolean)) {
    const [token, tid, role = 'teacher'] = t.split(':'); map.set(token, { tid, role });
  }
  const tokenOf = req => (req.headers.authorization || '').match(/^Bearer (\S+)$/)?.[1]
    || (req.headers.cookie || '').split(/;\s*/).map(c => c.split('=')).find(([k]) => k === 'bdk')?.[1];
  const auth = req => {
    const t = tokenOf(req), who = t && map.get(decodeURIComponent(t));
    if (!who) throw new HttpError(401, 'unauthorized', 'sign in first');
    return who;
  };
  auth.check = token => map.has(token) || codes.has(hashOf(token));
  /* sign-in codes the owner gives (sys/codes, only their hash is kept): loaded when the server starts, kept in step */
  const codes = new Map();
  const _auth = auth;
  const live = w => w && !(w.until && Date.now() > w.until) ? w : null;     // a code never used expires after CODE_DAYS, as a reset link would
  const withCodes = req => { const t = tokenOf(req), raw = t && decodeURIComponent(t); const who = raw && (map.get(raw) || live(codes.get(hashOf(raw)))); if (!who) throw new HttpError(401, 'unauthorized', 'sign in first'); return who; };
  Object.assign(withCodes, { check: token => map.has(token) || !!live(codes.get(hashOf(token))), codes, whoOf: token => map.get(token) || live(codes.get(hashOf(token))) || null });
  return withCodes;
}

const CODE_DAYS = 7;                                          // a code not used by then must be made again
const hashOf = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const CODE_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
const newCode = () => Array.from({ length: 4 }, () => Array.from(crypto.randomBytes(4), b => CODE_ABC[b % CODE_ABC.length]).join('')).join('-');

/* ------------------------------------------------------------ tiny router */
/** a sliding window: at most n hits per key in ms; true when this hit is over the limit */
function limiter(n, ms) {
  const hits = new Map();
  return key => { const now = Date.now(), xs = (hits.get(key) || []).filter(t => now - t < ms); xs.push(now); hits.set(key, xs);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < ms)) hits.delete(k);
    return xs.length > n; };
}

function router() {
  const routes = [];
  const NUM = new Set(['q', 'k', 'i', 'n']);                 // a question, a mark, a decision, a page: digits only, or no such route
  const add = (method, pattern, fn) => { const keys = []; const re = new RegExp('^' + pattern.replace(/\{(\w+)\}/g, (_, k) => { keys.push(k); return NUM.has(k) ? '(\\d{1,4})' : '([\\w.-]+)'; }) + '$'); routes.push({ method, pattern, re, keys, fn }); };
  const match = (method, p) => { for (const r of routes) { const m = r.method === method && p.match(r.re); if (m) return { fn: r.fn, pattern: r.pattern, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) }; } return null; };
  return { routes, add, match, get: (p, f) => add('GET', p, f), post: (p, f) => add('POST', p, f), put: (p, f) => add('PUT', p, f), patch: (p, f) => add('PATCH', p, f), del: (p, f) => add('DELETE', p, f) };
}
async function body(req, max = MAX_JSON) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new HttpError(413, 'too_large', 'request too large'); parts.push(c); }
  return Buffer.concat(parts);
}
async function json(req, max) { const b = await body(req, max); if (!b.length) return {}; try { return JSON.parse(b.toString('utf8')); } catch { throw bad('not JSON'); } }
const ifMatch = req => { const v = req.headers['if-match']; return v == null ? null : +String(v).replace(/[W/"]/g, ''); };
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const status = (code, body) => ({ [STATUS]: code, body });     // a reply with a status other than 200
const STATUS = Symbol('status');
const graded = s => s.status === 'review' || s.status === 'approved';
const allGradedS = s => (s.map?.questions || []).filter(x => x.pages?.length && !(s.dropped || []).some(d => +d.q === x.q)).every(x => s.results?.[x.q]);
const clean = d => { if (!d) return d; const { _v, ...rest } = d; return { ...rest, version: _v }; };

/* ------------------------------------------------------------ the app */
export function createApp({ env = process.env, store, claude, images, log = console.error } = {}) {
  const imagesGiven = !!images; images ||= new PassThroughImages();
  // development (fake Claude, a known key) and real data never share a folder: each has its own unless BODEKET_DATA_DIR says
  store ||= new FileStore({ dir: env.BODEKET_DATA_DIR || path.resolve(here, String(env.BODEKET_DEV || '').trim() === '1' ? '../.data' : '../.data-real'), key: keyFromEnv(env) });
  claude ||= makeClaude(env);
  const auth = makeAuth(env);
  const ahead = aheadOf(env);                          // papers (or answers) kept ready ahead of her: the owner's setting
  const batchPoll = Math.max(1, +env.BODEKET_BATCH_POLL_S || 60);     // how often a waiting batch is looked at, in seconds
  // behind https (BODEKET_HTTPS=1, or a proxy that says so and is trusted, BODEKET_TRUST_PROXY=1): Secure cookie, HSTS
  const trustProxy = String(env.BODEKET_TRUST_PROXY || '').trim() === '1', secure = String(env.BODEKET_HTTPS || '').trim() === '1';
  const dev = String(env.BODEKET_DEV || '').trim() === '1';
  if (!dev) for (const t of String(env.BODEKET_DEV_TOKENS || '').split(',').filter(Boolean))        // her own code, chosen by hand: long enough not to be guessed
    if (t.split(':')[0].length < 12) log('warning: a code in BODEKET_DEV_TOKENS has fewer than 12 characters; choose a longer one (cloud/docs/RUN.md)');
  const lib = libsFrom(path.join(FRONTEND, 'vendor'));             // the browser's libraries, from this site (libs.js)
  const ipOf = req => (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
  const signInTooMany = limiter(+env.BODEKET_SIGNIN_PER_10MIN || 10, 10 * 60e3);    // codes cannot be guessed by trying
  const apiTooMany = limiter(+env.BODEKET_API_PER_MIN || 6000, 60e3);                // per teacher: a runaway screen, not her (the app through the bridge passes 1500 a minute)
  const alert = alerter({ url: env.BODEKET_ALERT_URL || '', log });          // errors, by kind only (alerts.js, D3)
  const contact = String(env.BODEKET_CONTACT || '').trim().slice(0, 120) || null;   // who to write to, on פרטיות / נגישות
  const capUsd = Math.max(0, +env.BODEKET_MONTH_CAP_USD || 0);          // the owner's cap per teacher per month; 0: none
  const space = tid => ({ ...teacherSpace({ store, claude, images, capUsd }, tid), ahead, batchPoll });
  const jobs = new Jobs({ store, log: (...a) => { log(...a); if (a[0] === 'job failed' && !['cancelled', 'rate_limited', 'cost_cap'].includes(a[2]?.code)) alert({ where: `job ${a[1]}`, code: a[2]?.code, name: a[2]?.name }).catch(() => {}); }, concurrency: +env.BODEKET_WORKERS || 3, onCancel: j => j.kind === 'batch' ? batchCancel(space(j.tid), j) : null, handlers: {
    batch: (j, c) => batchRun(space(j.tid), j, c),
    understand: (j, c) => understand(space(j.tid), j, c),
    grade: (j, c) => gradeRun(space(j.tid), j, c),
    feedback: (j, c) => feedback(space(j.tid), j, c),
    ahead: (j, c) => aheadJob(space(j.tid), j, c),
    propose: (j, c) => proposeJob(space(j.tid), j, c),
    aheadQ: (j, c) => aheadQJob(space(j.tid), j, c),
    survey: (j, c) => surveyJob(space(j.tid), j, c),
    recheck: (j, c) => recheckJob(space(j.tid), j, c),
    locate: (j, c) => locateJob(space(j.tid), j, c),
  } });
  /* work in the background that costs money (bringing papers up to date after a correction, keeping the next ones ready):
   * only when she asked for it (grading setting background: 'auto', or the host's BODEKET_BACKGROUND=auto). Else nothing
   * runs by itself: the exam says how many papers are not up to date, and her button ("לבדוק לפי התיקון") runs it. */
  const auto = async tid => String(env.BODEKET_BACKGROUND || '').trim() === 'auto' || (await store.get(T(tid, 'settings', 'grading')))?.background === 'auto';
  const keepAheadQ0 = (tid, eid, q) => jobs.ensure(tid, 'aheadQ', { eid, args: { q: +q } });
  const keepAheadQ = async (tid, eid, q) => (await auto(tid)) ? keepAheadQ0(tid, eid, q) : null;
  /* two papers ready ahead of her; papers she opened or approved checked in the background, for proposals */
  const keepAhead = async (tid, eid) => (await auto(tid)) ? jobs.ensure(tid, 'ahead', { eid }) : null;
  const checkOpened0 = (tid, eid, all = false) => jobs.ensure(tid, 'propose', { eid, lane: 'low', args: { all } });
  const checkOpened = async (tid, eid, all = false) => (await auto(tid)) ? checkOpened0(tid, eid, all) : null;
  /* her edits of a paper keep what it was before (the artifact's ↶ ביטול, Ctrl+Z): the last few states, for /undo */
  const HIST = 8;
  const histOf = x => ({ at: Date.now(), results: x.results || {}, track: x.track ?? null, extra: x.extra ?? null, dropped: x.dropped || [], status: x.status, approvedGrade: x.approvedGrade ?? null, reopened: !!x.reopened });
  const paperPatch = (tid, eid, sid, fn, opt) => store.patch(T(tid, 'exams', eid, 'papers', sid), x => {
    const out = typeof fn === 'function' ? fn(x) : fn;
    const changed = out && ['results', 'track', 'extra', 'dropped'].some(k => k in out && JSON.stringify(out[k]) !== JSON.stringify(x[k] ?? (k === 'dropped' ? [] : k === 'results' ? {} : null)));
    return changed ? { ...out, history: [...(x.history || []), histOf(x)].slice(-HIST) } : out;
  }, opt);
  const r = router();
  const T = (tid, ...s) => ['t', tid, ...s];
  const exam = async (tid, eid) => { const e = await store.get(T(tid, 'exams', eid)); if (!e) throw notFound('no such exam'); return e; };
  const paper = async (tid, eid, sid) => { const s = await store.get(T(tid, 'exams', eid, 'papers', sid)); if (!s) throw notFound('no such paper'); return s; };
  /** questions found on the paper, and whether each is approved: the paper is ready to return when all are */
  const mapped = s => (s.map?.questions || []).filter(x => x.pages?.length && !(s.dropped || []).some(d => +d.q === x.q)).map(x => x.q);
  const withGrade = (s, ex) => { const g = G.grade(s.results || {}, s, ex), qs = mapped(s);
    const { history, ...s1 } = clean(s);                                   // the states before her edits stay on the server (↶ ביטול)
    return { ...s1, canUndo: (history || []).length, grade: { round: g.round, exact: g.exact, ask: g.ask, track: g.track, extra: g.extra, name: g.name, want: g.want, n: g.n, options: g.options,
        how: g.how, extraAsk: g.extraAsk, byHow: g.byHow, chosen: s.track || null },
      questionsApproved: qs.filter(q => s.qApproved?.[q]).length, questionsTotal: qs.length,
      // ready to return: every question approved, and nothing about the whole paper waits for her (track, which questions count)
      readyToReturn: s.status === 'approved' || (qs.length > 0 && qs.every(q => s.qApproved?.[q]) && !g.ask), waitsForPaperChoice: !!g.ask,
      open: openOf(s, ex) }; };                                            // what still waits for her (open.js): every screen shows this
  const jobOut = j => j && { id: j.id, kind: j.kind, eid: j.eid, status: j.status, progress: j.progress, error: j.error, resumeAt: j.resumeAt, created: j.created, started: j.started || null, finished: j.finished, result: j.result ?? null };

  /* me, and leaving for good */
  r.get('/api/v1/me', async ({ who }) => ({ id: who.tid, role: who.role }));
  r.del('/api/v1/me', async ({ who }) => { await store.delTree(['t', who.tid]); await store.delBlobTree(['t', who.tid]); return { deleted: true }; });

  /* exams */
  r.get('/api/v1/exams', async ({ who, query }) => (await store.list(T(who.tid, 'exams'))).filter(e => query.get('deleted') === '1' ? e.deleted : !e.deleted).map(clean));
  r.post('/api/v1/exams', async ({ who, req }) => {
    const b = await json(req), auto = !String(b.title || '').trim();    // no title: Claude names it from the rubric (titleAuto)
    const id = newId();
    return clean(await store.put(T(who.tid, 'exams', id), { title: auto ? 'מבחן חדש' : String(b.title).trim().slice(0, 200), ...(auto ? { titleAuto: true } : {}), cls: String(b.cls || '').slice(0, 100), units: String(b.units || ''),
      date: String(b.date || new Date().toISOString().slice(0, 10)), created: Date.now(), status: 'new', understanding: null, notes: [] }));
  });
  r.get('/api/v1/exams/{eid}', async ({ who, p }) => clean(await exam(who.tid, p.eid)));
  r.patch('/api/v1/exams/{eid}', async ({ who, p, req }) => {
    await exam(who.tid, p.eid);
    const b = pick(await json(req), ['title', 'cls', 'units', 'date', 'notes', 'rolling', 'scheme', 'track', 'examText', 'setupDraft']);
    if (b.examText != null) b.examText = String(b.examText).slice(0, 120000);
    if (b.title != null) b.titleAuto = false;                          // she named it: Claude leaves the name alone
    return clean(await store.patch(T(who.tid, 'exams', p.eid), b, ifMatch(req)));
  });
  r.del('/api/v1/exams/{eid}', async ({ who, p }) => { await exam(who.tid, p.eid); return clean(await store.patch(T(who.tid, 'exams', p.eid), { deleted: Date.now() })); });
  r.post('/api/v1/exams/{eid}/restore', async ({ who, p }) => { await exam(who.tid, p.eid); return clean(await store.patch(T(who.tid, 'exams', p.eid), { deleted: null })); });

  /* the rubric, and how Claude understood it */
  r.get('/api/v1/exams/{eid}/rubric', async ({ who, p }) => { await exam(who.tid, p.eid); return { text: (await store.get(T(who.tid, 'exams', p.eid, 'files', 'rubric')))?.text || '' }; });
  r.put('/api/v1/exams/{eid}/rubric', async ({ who, p, req }) => {
    await exam(who.tid, p.eid); const b = await json(req); if (!String(b.text || '').trim()) throw bad('text is required');
    await store.put(T(who.tid, 'exams', p.eid, 'files', 'rubric'), { text: String(b.text).slice(0, 240000) });
    return clean(await store.patch(T(who.tid, 'exams', p.eid), { rubricName: String(b.name || '').slice(0, 200), rubricAt: Date.now(), rubricPages: [] }));
  });
  /* a PDF rubric: its pages as images, one at a time (cut in the browser, as the papers); Claude copies them into text first */
  r.post('/api/v1/exams/{eid}/rubric/pages', async ({ who, p, req, query }) => {
    await exam(who.tid, p.eid);
    const buf = await body(req, MAX_PAGE), size = imageSize(buf);
    if (!size) throw new HttpError(415, 'not_an_image', 'send one page as image/jpeg or image/png');
    const blob = newId(); await store.putBlob(T(who.tid, 'pages', blob), buf);
    if (query.get('first') === '1') await store.del(T(who.tid, 'exams', p.eid, 'files', 'rubric')).catch(() => null);
    const ex = await store.patch(T(who.tid, 'exams', p.eid), x => { if (query.get('first') !== '1' && (x.rubricPages || []).length >= MAX_PAGES) throw new HttpError(413, 'too_many_pages', `at most ${MAX_PAGES} pages`); return { rubricPages: [...(query.get('first') === '1' ? [] : x.rubricPages || []), { blob, ...size }],
      rubricName: String(query.get('name') || x.rubricName || '').slice(0, 200), rubricAt: Date.now() }; });
    return { pages: ex.rubricPages.length };
  });
  r.post('/api/v1/exams/{eid}/understanding', async ({ who, p }) => { await exam(who.tid, p.eid); return status(202, jobOut(await jobs.add(who.tid, 'understand', { eid: p.eid }))); });
  r.post('/api/v1/exams/{eid}/confirm', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid), b = await json(req);
    if (!ex.understanding) throw new HttpError(409, 'not_understood', 'read the rubric first');
    const tracks = (ex.understanding.tracks || []).map((t, i) => ({ id: 't' + (i + 1), name: t.name || '', n: +t.questions || 3, pts: t.points || null }));
    const scheme = b.scheme || (tracks.length ? { tracks, def: tracks[0].id } : null);
    return clean(await store.patch(T(who.tid, 'exams', p.eid), { status: 'ready', scheme, track: scheme?.def || null, setupNotes: Array.isArray(b.setupNotes) ? b.setupNotes.map(String) : [] }));
  });

  /* papers and their pages */
  r.get('/api/v1/exams/{eid}/papers', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid);
    return (await store.list(T(who.tid, 'exams', p.eid, 'papers'))).sort((a, b) => (a.order || 0) - (b.order || 0)).map(s => withGrade(s, ex));
  });
  r.post('/api/v1/exams/{eid}/papers', async ({ who, p, req }) => {
    await exam(who.tid, p.eid); const b = await json(req); if (!String(b.name || '').trim()) throw bad('name is required');
    const there = await store.list(T(who.tid, 'exams', p.eid, 'papers')), id = newId();
    return clean(await store.put(T(who.tid, 'exams', p.eid, 'papers', id), { name: String(b.name).trim().slice(0, 120), pid: String(b.pid || ''),
      order: Math.max(0, ...there.map(s => s.order || 0)) + 1, created: Date.now(), pages: [], status: 'new', results: {} }));
  });
  /* the class list, and "של מי כל מבחן?" (people.js): each file's name against it, with the reason when in doubt */
  r.get('/api/v1/people', async ({ who }) => (await store.list(T(who.tid, 'people'))).map(clean).sort((a, b) => String(a.name).localeCompare(String(b.name), 'he')));
  r.post('/api/v1/people', async ({ who, req }) => {
    const b = await json(req);
    if (Array.isArray(b.names)) {                                   // several at once (pasted from משוב): who is new, who was already there
      const there = await store.list(T(who.tid, 'people')), known = new Set(there.map(p => normName(p.name))), added = [], had = [];
      for (const x of b.names.slice(0, 400)) { const name = String(x?.name ?? x).trim().slice(0, 120); if (!name) continue;
        if (known.has(normName(name))) { had.push(name); continue; } known.add(normName(name));
        const id = newId(); added.push(clean(await store.put(T(who.tid, 'people', id), { name, hr: String(x?.hr || '').slice(0, 40), units: String(b.units || ''), active: true, created: Date.now() }))); }
      return { added, had };
    }
    if (!String(b.name || '').trim()) throw bad('name is required');
    const id = newId(); return clean(await store.put(T(who.tid, 'people', id), { name: String(b.name).trim().slice(0, 120), units: String(b.units || ''), hr: String(b.hr || '').slice(0, 40), active: true, created: Date.now() }));
  });
  const allPapers = async who => { const exs = await store.list(T(who.tid, 'exams'));
    const ps = Object.fromEntries(await Promise.all(exs.filter(e => !e.deleted).map(async e => [e.id, await store.list(T(who.tid, 'exams', e.id, 'papers'))]))); return { exs, papersOf: id => ps[id] || [] }; };
  /* sign-in codes (the owner's screen, #/admin): one per teacher; the code is shown once, only its hash is kept */
  const admin = who => { if (who.role !== 'admin') throw new HttpError(403, 'forbidden', 'only the owner'); };
  const codeOut = c => ({ id: c.id, name: c.name, tid: c.tid, role: c.role || 'teacher', created: c.created, last: c.last || null, expires: c.last ? null : c.created + CODE_DAYS * 864e5 });
  r.get('/api/v1/admin/codes', async ({ who }) => { admin(who); return (await store.list(['sys', 'codes'])).filter(c => !c.revoked).map(codeOut).sort((a, b) => b.created - a.created); });
  r.post('/api/v1/admin/codes', async ({ who, req }) => {
    admin(who); const b = await json(req), name = String(b.name || '').trim().slice(0, 80); if (!name) throw bad('name is required');
    const there = (await store.list(['sys', 'codes'])).filter(c => !c.revoked);
    const tid = b.tid ? String(b.tid) : b.like ? (there.find(c => c.id === String(b.like))?.tid || newId()) : newId();     // a new teacher, or another code for one
    const code = newCode(), id = newId(), c = await store.put(['sys', 'codes', id], { name, tid, role: b.role === 'admin' ? 'admin' : 'teacher', hash: hashOf(code), created: Date.now() });
    auth.codes.set(c.hash, { tid, role: c.role, cid: id, until: c.created + CODE_DAYS * 864e5 });
    return status(201, { ...codeOut({ ...c, id }), code });
  });
  r.del('/api/v1/admin/codes/{id}', async ({ who, p }) => {
    admin(who); const c = await store.get(['sys', 'codes', p.id]); if (!c) throw notFound('no such code');
    auth.codes.delete(c.hash); await store.patch(['sys', 'codes', p.id], { revoked: Date.now() }); return { revoked: true };
  });
  /* "דיווח על תקלה" (every screen, chrome.js): what she wrote, where it happened. Kept encrypted like everything else; the
   * owner reads them in #/admin and gets an alert by kind only (never the text, which may name a student) */
  const issueOut = x => ({ id: x.id, text: x.text, where: x.where, size: x.size || '', ua: x.ua || '', at: x.at, who: x.name || '', done: x.done || null });
  r.post('/api/v1/issues', async ({ who, req }) => {
    const b = await json(req), text = String(b.text || '').trim().slice(0, 2000); if (!text) throw bad('text is required');
    const id = newId(), x = await store.put(['sys', 'issues', id], { tid: who.tid, text, where: String(b.where || '').slice(0, 200), size: String(b.size || '').slice(0, 20), ua: String(b.ua || '').slice(0, 200), at: Date.now() });
    alert({ where: 'issue', code: 'reported' }).catch(() => {});
    return status(201, { id: x.id });
  });
  r.get('/api/v1/admin/issues', async ({ who }) => { admin(who);
    const names = new Map((await store.list(['sys', 'codes'])).map(c => [c.tid, c.name]));
    return (await store.list(['sys', 'issues'])).map(x => issueOut({ ...x, name: names.get(x.tid) || (x.tid === who.tid ? 'את' : '') })).sort((a, b) => b.at - a.at); });
  r.patch('/api/v1/admin/issues/{id}', async ({ who, p, req }) => { admin(who); const b = await json(req);
    const x = await store.patch(['sys', 'issues', p.id], { done: b.done ? Date.now() : null }); if (!x) throw notFound('no such report'); return issueOut(x); });
  /* study groups (groups.js): the students she teaches together, and their exams (exam.gid) */
  const group = async (who, gid) => { const g = await store.get(T(who.tid, 'groups', gid)); if (!g) throw notFound('no such group'); return { ...g, id: gid }; };
  const gErr = e => { if (e?.code === 'bad') throw bad(e.message); throw e; };
  const setExams = async (who, gid, eids, on) => { for (const eid of eids) { const ex = await store.get(T(who.tid, 'exams', String(eid))); if (ex && !ex.deleted) await store.patch(T(who.tid, 'exams', String(eid)), { gid: on ? gid : null }); } };
  r.get('/api/v1/groups', async ({ who }) => {
    const { exs, papersOf } = await allPapers(who), gs = (await store.list(T(who.tid, 'groups'))).map(clean);
    return { groups: groupList(gs, exs, papersOf), suggested: groupsFromExams(exs, papersOf, gs) };
  });
  r.post('/api/v1/groups', async ({ who, req }) => {
    const b = await json(req); let f; try { f = groupFields(b); } catch (e) { gErr(e); }
    const id = newId(), g = await store.put(T(who.tid, 'groups', id), { members: [], ...f, created: Date.now() });
    if (Array.isArray(b.exams)) await setExams(who, id, b.exams.slice(0, 100), true);
    return status(201, clean(g));
  });
  r.get('/api/v1/groups/{gid}', async ({ who, p }) => {
    const g = await group(who, p.gid), { exs, papersOf } = await allPapers(who);
    return groupSummary(g, await store.list(T(who.tid, 'people')), exs, papersOf);
  });
  r.patch('/api/v1/groups/{gid}', async ({ who, p, req }) => {
    const g = await group(who, p.gid), b = await json(req); let f; try { f = groupFields(b, { partial: true }); } catch (e) { gErr(e); }
    let members = f.members || g.members || [];
    if (Array.isArray(b.add)) members = [...new Set([...members, ...b.add.map(String)])].slice(0, 300);
    if (Array.isArray(b.remove)) members = members.filter(x => !b.remove.map(String).includes(x));
    return clean(await store.patch(T(who.tid, 'groups', p.gid), { ...f, members }));
  });
  r.del('/api/v1/groups/{gid}', async ({ who, p }) => {          // the group goes; its exams and students stay
    await group(who, p.gid);
    await setExams(who, p.gid, (await store.list(T(who.tid, 'exams'))).filter(e => e.gid === p.gid).map(e => e.id), false);
    await store.del(T(who.tid, 'groups', p.gid)); return { deleted: true };
  });
  r.post('/api/v1/groups/{gid}/exams', async ({ who, p, req }) => {
    await group(who, p.gid); const b = await json(req); const ex = await store.get(T(who.tid, 'exams', String(b.eid || ''))); if (!ex) throw notFound('no such exam');
    await setExams(who, p.gid, [b.eid], true);
    if (b.members !== false) {                                    // its students join the group
      const pids = (await store.list(T(who.tid, 'exams', String(b.eid), 'papers'))).map(s => s.pid).filter(Boolean);
      await store.patch(T(who.tid, 'groups', p.gid), x => ({ members: [...new Set([...(x.members || []), ...pids])].slice(0, 300) }));
    }
    return { gid: p.gid, eid: String(b.eid) };
  });
  r.del('/api/v1/groups/{gid}/exams/{eid}', async ({ who, p }) => { await group(who, p.gid); await setExams(who, p.gid, [p.eid], false); return { gid: null, eid: p.eid }; });
  r.get('/api/v1/people/summary', async ({ who }) => { const { exs, papersOf } = await allPapers(who); return roster(await store.list(T(who.tid, 'people')), exs, papersOf); });
  r.get('/api/v1/people/{pid}', async ({ who, p }) => {
    const x = await store.get(T(who.tid, 'people', p.pid)); if (!x) throw notFound('no such student');
    const { exs, papersOf } = await allPapers(who); return personOf({ ...x, id: p.pid }, exs, papersOf);
  });
  r.patch('/api/v1/people/{pid}', async ({ who, p, req }) => {
    const x = await store.get(T(who.tid, 'people', p.pid)); if (!x) throw notFound('no such student');
    const b = pick(await json(req), ['name', 'hr', 'units', 'note', 'active', 'distinct']);
    if (b.distinct != null) b.distinct = (Array.isArray(b.distinct) ? b.distinct : []).map(String).slice(0, 50);   // "אלה שני תלמידים שונים"
    if (b.name != null) { b.name = String(b.name).trim().slice(0, 120); if (!b.name) throw bad('name is required'); }
    if (b.note != null) b.note = String(b.note).slice(0, 1000);
    const out = await store.patch(T(who.tid, 'people', p.pid), b);
    if (b.name && b.name !== x.name) for (const e of await store.list(T(who.tid, 'exams')))     // the new name on every paper of theirs too
      for (const s of (await store.list(T(who.tid, 'exams', e.id, 'papers'))).filter(s => s.pid === p.pid)) await store.patch(T(who.tid, 'exams', e.id, 'papers', s.id), { name: b.name });
    return clean(out);
  });
  r.post('/api/v1/people/{pid}/merge', async ({ who, p, req }) => {    // the same student twice: every paper goes to "into", this one goes
    const b = await json(req), into = String(b.into || ''); if (!into || into === p.pid) throw bad('into is another student');
    const [x, y] = await Promise.all([store.get(T(who.tid, 'people', p.pid)), store.get(T(who.tid, 'people', into))]); if (!x || !y) throw notFound('no such student');
    let moved = 0;
    for (const e of await store.list(T(who.tid, 'exams')))
      for (const s of (await store.list(T(who.tid, 'exams', e.id, 'papers'))).filter(s => s.pid === p.pid)) { await store.patch(T(who.tid, 'exams', e.id, 'papers', s.id), { pid: into, name: y.name }); moved++; }
    if (x.note && !y.note) await store.patch(T(who.tid, 'people', into), { note: x.note });
    await store.del(T(who.tid, 'people', p.pid));
    return { into, moved };
  });
  r.post('/api/v1/exams/{eid}/papers/match', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid), b = await json(req);
    const files = (Array.isArray(b.files) ? b.files : []).map(String).slice(0, 400);
    const [people, papers] = await Promise.all([store.list(T(who.tid, 'people')), store.list(T(who.tid, 'exams', p.eid, 'papers'))]);
    const g = ex.gid ? await store.get(T(who.tid, 'groups', ex.gid)) : null;          // the exam's group: who of it has no paper (else: the level)
    const group = g ? people.filter(x => (g.members || []).includes(x.id)) : people;
    return { rows: matchFiles(files, people, papers, ex.units || ''), missing: missingOf(group, papers, g ? '' : ex.units || '') };
  });
  r.get('/api/v1/exams/{eid}/papers/{sid}', async ({ who, p }) => withGrade(await paper(who.tid, p.eid, p.sid), await exam(who.tid, p.eid)));
  r.post('/api/v1/exams/{eid}/papers/{sid}/pages', async ({ who, p, req }) => {
    await paper(who.tid, p.eid, p.sid);
    if ((await paper(who.tid, p.eid, p.sid)).pages.length >= MAX_PAGES) throw new HttpError(413, 'too_many_pages', `a paper has at most ${MAX_PAGES} pages`);
    const buf = await body(req, MAX_PAGE), size = imageSize(buf);
    if (!size) throw new HttpError(415, 'not_an_image', 'send one page as image/jpeg or image/png');
    if (size.width > 12000 || size.height > 12000) throw new HttpError(413, 'too_large', 'a page image is at most 12000 pixels on a side');
    const blob = newId(); await store.putBlob(T(who.tid, 'pages', blob), buf);
    return clean(await store.patch(T(who.tid, 'exams', p.eid, 'papers', p.sid), s => ({ pages: [...s.pages, { blob, ...size, rotate: 0 }],
      ...(s.map ? { pagesChanged: { at: Date.now(), what: { kind: 'add' }, pages: [...new Set([...(s.pagesChanged?.pages || []), s.pages.length + 1])] } } : {}) })));   // a missing page, after grading
  });
  /* the page tools (pages.js): each changes the pages only; "לבדוק מחדש" (recheck) is her press */
  const pageErr = e => { if (e?.code === 'not_found') throw notFound(e.message); if (e?.code === 'bad') throw bad(e.message); throw e; };
  r.post('/api/v1/exams/{eid}/papers/{sid}/pages/{n}/rotate', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); await paper(who.tid, p.eid, p.sid); const b = await json(req);
    const s = await store.patch(T(who.tid, 'exams', p.eid, 'papers', p.sid), x => { try { return rotatePage(x, +p.n, +b.by); } catch (e) { pageErr(e); } });
    return withGrade(s, ex);
  });
  /* "בכתב ברור" (reading.js): the page's lines as typed text, made only when she asks, and kept */
  const readErr = e => { if (e?.code === 'not_found') throw notFound(e.message); if (e?.code === 'bad') throw bad(e.message); throw e; };
  r.get('/api/v1/exams/{eid}/papers/{sid}/pages/{n}/reading', async ({ who, p }) => {
    await exam(who.tid, p.eid); return { reading: readingOf(await paper(who.tid, p.eid, p.sid), +p.n) };
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/pages/{n}/reading', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid); await paper(who.tid, p.eid, p.sid);
    return { reading: await readPage(space(who.tid), ex, p.sid, +p.n).catch(readErr) };
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/pages/{n}/reading/choose', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); await paper(who.tid, p.eid, p.sid);
    return { reading: await chooseWord(space(who.tid), ex, p.sid, +p.n, await json(req)).catch(readErr) };
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/pages/order', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); await paper(who.tid, p.eid, p.sid); const b = await json(req);
    const s = await store.patch(T(who.tid, 'exams', p.eid, 'papers', p.sid), x => { try { return reorderPages(x, (b.order || []).map(Number)); } catch (e) { pageErr(e); } });
    return withGrade(s, ex);
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/pages/{n}/move', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid), b = await json(req);
    if (!b.to || b.to === p.sid) throw bad('to is another paper of this exam');
    const s0 = await paper(who.tid, p.eid, p.sid), t0 = await paper(who.tid, p.eid, String(b.to));
    let m; try { m = movePage(s0, t0, +p.n); } catch (e) { pageErr(e); }
    const page = s0.pages[+p.n - 1];
    const t = await store.patch(T(who.tid, 'exams', p.eid, 'papers', t0.id), x => ({ pages: [...x.pages, page], pagesChanged: { ...m.into.pagesChanged, pages: [...new Set([...(x.pagesChanged?.pages || []), x.pages.length + 1])] } }));
    const s = await store.patch(T(who.tid, 'exams', p.eid, 'papers', s0.id), x => {
      if (x.pages[+p.n - 1]?.blob !== page.blob) throw new HttpError(409, 'conflict', 'the pages changed meanwhile');
      return movePage(x, t, +p.n).from;
    });
    return { from: withGrade(s, ex), to: withGrade(t, ex) };
  });
  /* what Claude grades (areas.js): the areas, a question taken out, a mark she adds on the page */
  const areaErr = e => { if (e?.code === 'bad') throw bad(e.message); if (e?.code === 'not_found') throw notFound(e.message); throw e; };
  r.put('/api/v1/exams/{eid}/papers/{sid}/skip', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); await paper(who.tid, p.eid, p.sid); const b = await json(req);
    const s = await store.patch(T(who.tid, 'exams', p.eid, 'papers', p.sid), x => { try { return setSkip(x, b.skip); } catch (e) { areaErr(e); } }, ifMatch(req));
    return withGrade(s, ex);
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/questions/{q}/drop', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); await paper(who.tid, p.eid, p.sid); const b = await json(req);
    const s = await paperPatch(who.tid, p.eid, p.sid, x => {
      const out = dropQ(x, +p.q, b.why), qApproved = { ...(x.qApproved || {}) }; delete qApproved[p.q];
      return { ...out, qApproved, log: [...(x.log || []), { at: Date.now(), src: `שאלה ${p.q} יצאה מהבדיקה`, from: G.grade(x.results || {}, x, ex).round, to: G.grade(out.results, x, ex).round }].slice(-100) };
    });
    return withGrade(s, ex);
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/questions/{q}/undrop', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid); await paper(who.tid, p.eid, p.sid);
    let graded = true;
    const s = await paperPatch(who.tid, p.eid, p.sid, x => { try { const { wasGraded, ...o } = undropQ(x, +p.q); graded = wasGraded; return o; } catch (e) { areaErr(e); } });
    if (!graded) await keepAheadQ0(who.tid, p.eid, +p.q);     // her button: Claude never graded it, so it is graded now, as one more in her line
    return withGrade(s, ex);
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/questions/{q}/marks', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); const b = await json(req);
    const s = await paperPatch(who.tid, p.eid, p.sid, x => {
      const res = x.results?.[p.q]; if (!res) throw new HttpError(409, 'not_graded', 'this question is not graded yet');
      if (!(Number.isInteger(+b.page) && x.pages[+b.page - 1])) throw bad('page is a page of this paper');
      let r2; try { r2 = addMark(res, b); } catch (e) { areaErr(e); }
      return { results: { ...x.results, [p.q]: r2 }, seen: x.seen || Date.now() };
    }, ifMatch(req));
    return withGrade(s, ex);
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/recheck', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); if (ex.status !== 'ready') throw new HttpError(409, 'not_ready', 'confirm the rubric first');
    await paper(who.tid, p.eid, p.sid); const b = await json(req);
    return status(202, jobOut(await jobs.ensure(who.tid, 'recheck', { eid: p.eid, args: { sid: p.sid, all: !!b.all } })));
  });
  r.get('/api/v1/exams/{eid}/papers/{sid}/pages/{n}', async ({ who, p, req }) => {
    const s = await paper(who.tid, p.eid, p.sid), pg = s.pages[+p.n - 1]; if (!pg) throw notFound('no such page');
    const etag = `"${pg.blob}"`;                                   // a page's image never changes: the browser keeps it, and asks only if it is still the same
    if (req.headers['if-none-match'] === etag) return { notModified: true, etag };
    return { raw: await store.getBlob(T(who.tid, 'pages', pg.blob)), type: pg.type, private: true, etag };
  });
  r.del('/api/v1/exams/{eid}/papers/{sid}', async ({ who, p }) => {       // to the exam's trash; gone for good after 30 days
    const s = await paper(who.tid, p.eid, p.sid);
    await store.put(T(who.tid, 'exams', p.eid, 'trash', p.sid), { ...s, trashedAt: Date.now() });
    await store.del(T(who.tid, 'exams', p.eid, 'papers', p.sid));
    return { trashed: true };
  });
  r.get('/api/v1/exams/{eid}/trash', async ({ who, p }) => (await store.list(T(who.tid, 'exams', p.eid, 'trash'))).map(clean));
  r.post('/api/v1/exams/{eid}/trash/{sid}/restore', async ({ who, p }) => {
    const t = await store.get(T(who.tid, 'exams', p.eid, 'trash', p.sid)); if (!t) throw notFound('not in the trash');
    const { trashedAt, _v, id, ...s } = t; void trashedAt; void _v; void id;
    const back = await store.put(T(who.tid, 'exams', p.eid, 'papers', p.sid), s);
    await store.del(T(who.tid, 'exams', p.eid, 'trash', p.sid));
    return clean(back);
  });

  /* her work on a graded paper: one question's result as she edited it, a decision, approval */
  r.put('/api/v1/exams/{eid}/papers/{sid}/questions/{q}', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); await paper(who.tid, p.eid, p.sid);
    const b = await json(req); if (!Array.isArray(b.result?.parts)) throw bad('result.parts is required');
    const res = { ...b.result, q: +p.q };          // saved as she left it: the screen keeps marks and scores in step (as today)
    const s = await paperPatch(who.tid, p.eid, p.sid, x => ({ results: { ...x.results, [p.q]: res }, seen: x.seen || Date.now() }), ifMatch(req));
    return withGrade(s, ex);
  });
  /* one mark's words, as the student will read them (the margin text and the fix): from the tools menu */
  r.patch('/api/v1/exams/{eid}/papers/{sid}/questions/{q}/marks/{k}', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); const b = await json(req);
    if (b.why == null && b.fix == null && b.box == null && b.amount == null && b.placed == null) throw bad('why, fix, box, amount or placed is required');
    const box = b.box == null ? null : Array.isArray(b.box) && b.box.length === 4 && b.box.every(Number.isFinite) && b.box[2] > b.box[0] && b.box[3] > b.box[1] ? b.box.map(v => Math.round(Math.max(0, Math.min(5000, v)))) : (() => { throw bad('box is [x1, y1, x2, y2]'); })();
    const s = await paperPatch(who.tid, p.eid, p.sid, x => {
      const m = x.results?.[p.q]?.marks?.[+p.k]; if (!m) throw notFound('no such mark');
      let again = null;
      if (b.amount != null) {                                        // her own amount for the step this mark is on (0: no deduction, the mark stays as a note)
        const res = x.results[p.q], step = m.step ?? 0, st = res.parts?.find(y => y.part === m.part)?.steps?.[step], w = +st?.weight || 0, a = Math.round(+b.amount * 2) / 2;
        if (!st) throw bad('this mark is on no step');
        if (!Number.isFinite(a) || a < 0 || a > w) throw bad(`amount is 0 to ${w}`);
        if (b.why != null) m.why = String(b.why).trim().slice(0, 300);
        if (box) { m.box = box; m.moved = true; }
        const r2 = withDeduction(res, m.part, step, a); if (!r2) throw bad('this mark is on no step');
        const st2 = r2.parts.find(y => y.part === m.part).steps[step];
        for (const d of r2.pending || []) if (d.part === m.part && (d.step ?? 0) === step && d.chosen != null) {   // a decision on this step: her amount is her own score for it
          d.options = [...(d.options || []).filter(o => !o.mine), { label: `ניקוד שלך: ${st2.score} מתוך ${w}`, score: st2.score, mine: true }]; d.chosen = d.options.length - 1; d.by = 'her';
        }
        const results = { ...x.results, [p.q]: r2 };
        // the grade she approved changed: she approves it again (back to the same grade, it stays approved)
        // her change undone (the same grade again, right after she reopened it by an edit): approved again, as she had it
        const round = G.grade(results, x, ex).round;
        again = x.status === 'approved' && round !== x.approvedGrade ? { status: 'review', reopened: true }
          : x.status === 'review' && x.reopened && round === x.approvedGrade ? { status: 'approved', reopened: false } : null;
        return { results, seen: x.seen || Date.now(), ...again };
      }
      if (b.placed) m.auto = false;                                  // "הוא במקום הנכון": a mark added by itself, now hers
      if (box) { m.box = box; m.moved = true; }                     // "להזיז או לשנות את המלבן": where the mark sits, not what it takes off
      if (b.why != null) m.why = String(b.why).trim().slice(0, 300);
      if (b.fix != null) m.fix = String(b.fix).trim().slice(0, 200);
      m.edited = true;
      return { results: x.results, seen: x.seen || Date.now() };
    }, ifMatch(req));
    return withGrade(s, ex);
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/questions/{q}/decisions/{i}', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); const b = await json(req);
    const s = await paperPatch(who.tid, p.eid, p.sid, x => {
      const res = x.results?.[p.q], d = res?.pending?.[+p.i];
      if (!d) throw notFound('no such decision');
      if (b.score != null) {                              // her own score for the step, any from 0 to its weight: one more option, hers
        const st = res.parts?.find(x => x.part === d.part)?.steps?.[d.step ?? 0], w = +st?.weight || 0, sc = +b.score;
        if (!Number.isFinite(sc) || sc < 0 || sc > w) throw bad(`score is 0 to ${w}`);
        d.options = [...(d.options || []).filter(o => !o.mine), { label: `ניקוד שלך: ${Math.round(sc * 2) / 2} מתוך ${w}`, score: Math.round(sc * 2) / 2, mine: true }];
        b.chosen = d.options.length - 1;
      }
      if (b.chosen != null && !d.options?.[+b.chosen]) throw bad('no such option');
      d.chosen = b.chosen == null ? null : +b.chosen; d.by = 'her';
      G.applyDecision(res, d);
      return { results: x.results };
    }, ifMatch(req));
    return withGrade(s, ex);
  });
  /* approving waits for everything open (open.js, the artifact's rule): a decision, a hard-to-read place, the counting, a reason */
  const mustBeClosed = (s, ex) => {
    const o = openOf(s, ex);
    if (o.decide || o.unclear) throw new HttpError(409, 'open_items', `before approving: ${o.decide} decisions and ${o.unclear} hard-to-read places`);
    if (o.count) throw new HttpError(409, 'choose_track', 'how the grade is counted waits for her choice');
    if (o.reason) throw new HttpError(409, 'missing_reason', 'every deduction needs a reason first');
  };
  /* how this paper's grade is counted (the artifact's choice, G.grade): the track (how many questions count) and, when she
   * answered more than it counts, the first ones or the best ones. Her choice; an approved paper whose grade changes waits for her again */
  r.patch('/api/v1/exams/{eid}/papers/{sid}/grading', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid), b = await json(req), s0 = await paper(who.tid, p.eid, p.sid);
    const ids = G.scheme(ex).tracks.map(t => t.id).concat(s0.acc?.n ? ['acc'] : []);
    if (b.track !== undefined && b.track !== null && !ids.includes(String(b.track))) throw bad(`track is one of ${ids.join(', ')}`);
    if (b.extra !== undefined && b.extra !== null && !['first', 'best'].includes(b.extra)) throw bad('extra is first or best');
    const s = await paperPatch(who.tid, p.eid, p.sid, x => {
      const next = { ...(b.track !== undefined ? { track: b.track == null ? null : String(b.track) } : {}), ...(b.extra !== undefined ? { extra: b.extra } : {}) };
      const g1 = G.grade(x.results || {}, { ...x, ...next }, ex);
      return { ...next, ...(x.status === 'approved' && g1.round !== x.approvedGrade ? { status: 'review', reopened: true } : x.status === 'review' && x.reopened && g1.round === x.approvedGrade ? { status: 'approved', reopened: false } : {}) };
    }, ifMatch(req));
    return withGrade(s, ex);
  });
  /* ↶ ביטול: back to the paper as it was before her last edit */
  r.post('/api/v1/exams/{eid}/papers/{sid}/undo', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid);
    const s = await store.patch(T(who.tid, 'exams', p.eid, 'papers', p.sid), x => {
      const h0 = (x.history || []).at(-1); if (!h0) throw new HttpError(409, 'nothing_to_undo', 'nothing to undo');
      const { at, ...was } = h0; void at;
      return { ...was, history: x.history.slice(0, -1) };
    }, ifMatch(req));
    return withGrade(s, ex);
  });
  /* the student's name on this paper (the artifact's renamePaper) */
  r.patch('/api/v1/exams/{eid}/papers/{sid}', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid), b = await json(req), name = String(b.name || '').trim().slice(0, 80);
    if (!name) throw bad('name is required');
    return withGrade(await store.patch(T(who.tid, 'exams', p.eid, 'papers', p.sid), { name }, ifMatch(req)), ex);
  });
  /* a hard-to-read place gone over from the paper itself ("כן, נקרא נכון"): its entry (i) or its frame (k) goes, the points stay */
  r.post('/api/v1/exams/{eid}/papers/{sid}/questions/{q}/unclear', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid), b = await json(req);
    const s = await paperPatch(who.tid, p.eid, p.sid, x => {
      const res = x.results?.[+p.q]; if (!res) throw notFound('no such question');
      const near = (a, m) => a.page === m.page && Math.abs((a.box?.[1] || 0) - (m.box?.[1] || 0)) < 40;
      if (b.k != null) { if (res.marks?.[+b.k]?.kind !== 'unclear') throw notFound('no such frame'); res.marks.splice(+b.k, 1); }
      else { const u = res.unclear?.[+b.i]; if (!u) throw notFound('no such place'); res.unclear.splice(+b.i, 1); const mi = (res.marks || []).findIndex(m => m.kind === 'unclear' && near(u, m)); if (mi >= 0) res.marks.splice(mi, 1); }
      return { results: x.results };
    }, ifMatch(req));
    return withGrade(s, ex);
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/approve', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid), s0 = await paper(who.tid, p.eid, p.sid);
    if (s0.status !== 'review' && s0.status !== 'approved') throw new HttpError(409, 'not_graded', 'the paper is not graded yet');
    const g = G.grade(s0.results || {}, s0, ex);
    mustBeClosed(s0, ex);
    const qApproved = { ...(s0.qApproved || {}) }; for (const q of mapped(s0)) if (s0.results?.[q] && !qApproved[q]) qApproved[q] = { at: Date.now(), pct: G.score(s0.results[q]).pct };
    const s = await store.patch(T(who.tid, 'exams', p.eid, 'papers', p.sid), { status: 'approved', reopened: false, approvedGrade: g.round, approvedAt: Date.now(), seen: s0.seen || Date.now(), qApproved }, ifMatch(req));
    await keepAhead(who.tid, p.eid);
    return withGrade(s, ex);
  });
  /* she opens a paper: from now on nothing changes it behind her back, and the next one in her line gets ready */
  r.post('/api/v1/exams/{eid}/papers/{sid}/open', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid); const s0 = await paper(who.tid, p.eid, p.sid);
    const s = s0.seen ? s0 : await store.patch(T(who.tid, 'exams', p.eid, 'papers', p.sid), { seen: Date.now() });
    await keepAhead(who.tid, p.eid);
    if (graded(s) && (s.rubricVersion || 0) < (ex.rubricVersion || 0)) await checkOpened(who.tid, p.eid);   // not up to date: proposals
    return withGrade(s, ex);
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/updates/{key}/revert', async ({ who, p }) => withGrade(await revertUpdate(store, (...s) => T(who.tid, ...s), p.eid, p.sid, p.key), await exam(who.tid, p.eid)));

  /* corrections to the rubric, rolled forward */
  r.get('/api/v1/exams/{eid}/corrections', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid), Tt = (...s) => T(who.tid, ...s);
    const cs = (await store.list(T(who.tid, 'exams', p.eid, 'corrections'))).sort((a, b) => a.version - b.version);
    return Promise.all(cs.map(async c => ({ ...clean(c), summary: await summary(store, Tt, ex, c) })));
  });
  r.post('/api/v1/exams/{eid}/corrections', async ({ who, p, req }) => {
    const ex0 = await exam(who.tid, p.eid); if (ex0.status !== 'ready') throw new HttpError(409, 'not_ready', 'confirm the rubric first');
    let out;
    try { out = await addCorrection(store, (...s) => T(who.tid, ...s), p.eid, await json(req)); }
    catch (e) { if (e.code === 'bad_request' || e.code === 'weights_sum') throw new HttpError(400, e.code, e.message); throw e; }
    await keepAhead(who.tid, p.eid);                   // the next two in her line are brought up to date at once
    if (out.ex.currentQ != null) await keepAheadQ(who.tid, p.eid, out.ex.currentQ);   // and in the question she is working on
    await checkOpened(who.tid, p.eid);                 // the ones she opened or approved: proposals, in the background
    return status(201, { ...clean(out.correction), rubricVersion: out.ex.rubricVersion });
  });
  r.get('/api/v1/exams/{eid}/corrections/{cid}', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid), c = await store.get(T(who.tid, 'exams', p.eid, 'corrections', p.cid)); if (!c) throw notFound('no such correction');
    return { ...clean(c), summary: await summary(store, (...s) => T(who.tid, ...s), ex, c) };
  });
  r.post('/api/v1/exams/{eid}/corrections/refresh-all', async ({ who, p }) => { await exam(who.tid, p.eid); return status(202, jobOut(await checkOpened0(who.tid, p.eid, true))); });   // her button
  /* papers graded before the last correction of the rubric, not brought up to date (nothing runs by itself: her button above) */
  r.get('/api/v1/exams/{eid}/stale', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid), v = ex.rubricVersion || 0;
    const ps = (await store.list(T(who.tid, 'exams', p.eid, 'papers'))).filter(s => Object.keys(s.results || {}).some(k => s.results[k]?.parts && qVersion(s, k) < v));
    return { papers: ps.length, questions: ps.reduce((a, s) => a + Object.keys(s.results || {}).filter(k => s.results[k]?.parts && qVersion(s, k) < v).length, 0), opened: ps.filter(s => s.seen || s.status === 'approved').length };
  });
  r.get('/api/v1/exams/{eid}/proposals', async ({ who, p, query }) => {
    await exam(who.tid, p.eid); const st = query.get('status') || 'open', cid = query.get('cid');
    return (await store.list(T(who.tid, 'exams', p.eid, 'proposals'))).filter(x => (st === 'all' || x.status === st) && (!cid || x.cids.includes(cid))).sort((a, b) => a.at - b.at).map(clean);
  });
  const decide = fn => async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid);
    try { return await fn(store, (...s) => T(who.tid, ...s), ex, p.id); }
    catch (e) { if (e.code === 'stale' || e.code === 'not_open') { if (e.code === 'stale') await checkOpened(who.tid, p.eid); throw new HttpError(409, e.code, e.message); } throw e; }
  };
  r.post('/api/v1/exams/{eid}/proposals/{id}/accept', decide(async (st, Tt, ex, id) => { const s = await acceptProposal(st, Tt, ex, id); return withGrade(s, ex); }));
  r.post('/api/v1/exams/{eid}/proposals/{id}/reject', decide(async (st, Tt, ex, id) => clean(await rejectProposal(st, Tt, ex, id))));
  r.post('/api/v1/exams/{eid}/proposals/accept-all', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid), b = await json(req), Tt = (...s) => T(who.tid, ...s);
    const open = (await store.list(T(who.tid, 'exams', p.eid, 'proposals'))).filter(x => x.status === 'open' && (!b.cid || x.cids.includes(b.cid)));
    const out = { accepted: [], stale: [] };
    for (const x of open) { try { await acceptProposal(store, Tt, ex, x.id); out.accepted.push(x.id); } catch (e) { if (e.code !== 'stale') throw e; out.stale.push(x.id); } }
    if (out.stale.length) await checkOpened(who.tid, p.eid);
    return out;
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/questions/{q}/feedback', async ({ who, p, req }) => {
    await paper(who.tid, p.eid, p.sid); const b = await json(req); if (!String(b.comment || '').trim()) throw bad('comment is required');
    return status(202, jobOut(await jobs.add(who.tid, 'feedback', { eid: p.eid, args: { sid: p.sid, q: +p.q, comment: String(b.comment).slice(0, 4000), mark: b.mark ?? null } })));
  });

  /* the class survey before grading (PLAN.md §10) */
  r.post('/api/v1/exams/{eid}/survey', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); if (ex.status !== 'ready') throw new HttpError(409, 'not_ready', 'confirm the rubric first');
    const b = await json(req), qs = Array.isArray(b.questions) ? b.questions.map(Number) : [];
    return status(202, jobOut(await jobs.ensure(who.tid, 'survey', { eid: p.eid, args: { questions: qs } })));
  });
  r.get('/api/v1/exams/{eid}/survey', async ({ who, p, query }) => {
    await exam(who.tid, p.eid);
    const last = (await jobs.list(j => j.tid === who.tid && j.eid === p.eid && j.kind === 'survey')).sort((a, b) => b.created - a.created)[0];
    return { job: jobOut(last) || null, card: await card(store, (...s) => T(who.tid, ...s), p.eid, query.get('q')) };
  });
  r.post('/api/v1/exams/{eid}/survey/items/{iid}/answer', async ({ who, p, req }) => {
    await exam(who.tid, p.eid);
    try { const out = await answerItem(store, (...s) => T(who.tid, ...s), p.eid, p.iid, await json(req));
      if (out.correction) { await keepAhead(who.tid, p.eid); await checkOpened(who.tid, p.eid); }   // papers graded already: as any correction (§9)
      return { ...out, correction: clean(out.correction) }; }
    catch (e) { if (e.code === 'not_open') throw new HttpError(409, e.code, e.message); if (e.code === 'bad_request' || e.code === 'weights_sum') throw new HttpError(400, e.code, e.message); throw e; }
  });
  r.get('/api/v1/exams/{eid}/survey/items/{iid}/examples/{n}', async ({ who, p }) => {
    const doc = await store.get(T(who.tid, 'exams', p.eid, 'survey', p.iid.split('-')[0]));
    const ex = doc?.items.find(i => i.id === p.iid)?.examples?.[+p.n]; if (!ex) throw notFound('no such example');
    const s = await paper(who.tid, p.eid, ex.sid);
    return { sid: ex.sid, page: ex.page, box: ex.box, crop: cropFor(s, ex), image: `/api/v1/exams/${p.eid}/papers/${ex.sid}/pages/${ex.page}`, width: s.pages[ex.page - 1]?.width, height: s.pages[ex.page - 1]?.height };
  });

  /* by question (PLAN.md §11): another view of the same papers */
  r.get('/api/v1/exams/{eid}/questions', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid), papers = await store.list(T(who.tid, 'exams', p.eid, 'papers'));
    const docs = await store.list(T(who.tid, 'exams', p.eid, 'survey'));
    return (ex.understanding?.questions || []).map(({ q, topic }) => ({ q, topic, answered: papers.filter(s => answered(s, q)).length,
      graded: papers.filter(s => s.results?.[q]).length, approved: papers.filter(s => s.qApproved?.[q]).length,
      surveyed: docs.some(d => d.q === q), open: (docs.find(d => d.q === q)?.items || []).filter(i => i.state === 'open' && i.options.length).length }));
  });
  r.post('/api/v1/exams/{eid}/questions/{q}/start', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid); if (ex.status !== 'ready') throw new HttpError(409, 'not_ready', 'confirm the rubric first');
    const qs = (ex.understanding?.questions || []).map(x => x.q), q = +p.q; if (!qs.includes(q)) throw notFound('no such question');
    await store.patch(T(who.tid, 'exams', p.eid), { currentQ: q });
    for (const s of await store.list(T(who.tid, 'exams', p.eid, 'papers'))) if (s.status === 'new' && !s.batch && !s.sent) await store.patch(T(who.tid, 'exams', p.eid, 'papers', s.id), { sent: true });   // her button: grading by question, the class
    await keepAheadQ0(who.tid, p.eid, q);                                         // her button: grading by question starts
    const next = qs[qs.indexOf(q) + 1], docs = await store.list(T(who.tid, 'exams', p.eid, 'survey'));
    if (next != null && !docs.some(d => d.q === next)) await jobs.ensure(who.tid, 'survey', { eid: p.eid, lane: 'low', args: { questions: [next] } });   // while she works on this one
    return { q, next: next ?? null, card: await card(store, (...s) => T(who.tid, ...s), p.eid, q) };
  });
  r.get('/api/v1/exams/{eid}/questions/{q}/answers', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid), q = +p.q;
    const papers = (await store.list(T(who.tid, 'exams', p.eid, 'papers'))).sort((a, b) => (a.order || 0) - (b.order || 0));
    const inLine = new Set(qLine(papers, q).slice(0, ahead).map(s => s.id));
    return papers.filter(s => !s.map || answered(s, q)).map(s => {
      const m = s.map?.questions?.find(x => x.q === q), pgs = m?.pages || [], prints = (s.map?.prints || []).filter(x => x.q === q);
      const state = !s.map ? 'not_mapped' : s.qApproved?.[q] || s.status === 'approved' ? 'approved' : s.qSeen?.[q] || s.seen ? 'opened' : s.results?.[q] ? 'graded' : 'waiting';
      return { sid: s.id, name: s.name, state, ready: qReady(s, ex, q), inLine: inLine.has(s.id), version: s.results?.[q] ? qVersion(s, q) : null,
        pct: s.results?.[q] ? G.score(s.results[q]).pct : null, pages: pgs,
        flags: { rotated: pgs.some(n => s.pages[n - 1]?.rotate), continued: pgs.length > 1 && pgs.some((n, i) => i && n !== pgs[i - 1] + 1) || pgs.length > 1,
          outOfOrder: pgs.some((n, i) => i && n < pgs[i - 1]), twoAnswers: prints.some(x => x.flags?.includes('two_answers')), crossed: prints.some(x => x.flags?.includes('crossed')) },
        paper: `#paper/${p.eid}/${s.id}` };
    });
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/questions/{q}/open', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid), s0 = await paper(who.tid, p.eid, p.sid), q = +p.q;
    const s = s0.qSeen?.[q] ? s0 : await store.patch(T(who.tid, 'exams', p.eid, 'papers', p.sid), x => ({ qSeen: { ...(x.qSeen || {}), [q]: Date.now() } }));
    await keepAheadQ(who.tid, p.eid, q);
    if (s.results?.[q] && qVersion(s, q) < (ex.rubricVersion || 0)) await checkOpened(who.tid, p.eid);
    return withGrade(s, ex);
  });
  r.post('/api/v1/exams/{eid}/papers/{sid}/questions/{q}/approve', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid), q = +p.q, s0 = await paper(who.tid, p.eid, p.sid), res = s0.results?.[q];
    if (!res) throw new HttpError(409, 'not_graded', 'this question is not graded yet');
    { const o = openOf({ ...s0, results: { [q]: res } }, ex); if (o.decide || o.unclear) throw new HttpError(409, 'open_items', 'before approving: decisions or hard-to-read places'); if (o.reason) throw new HttpError(409, 'missing_reason', 'every deduction needs a reason first'); }
    const s = await store.patch(T(who.tid, 'exams', p.eid, 'papers', p.sid), x => {
      const qApproved = { ...(x.qApproved || {}), [q]: { at: Date.now(), pct: G.score(x.results[q]).pct } }, qSeen = { ...(x.qSeen || {}), [q]: x.qSeen?.[q] || Date.now() };
      const all = mapped(x).length > 0 && mapped(x).every(k => qApproved[k]);
      // the last question approved: the paper is approved with the grade it has now (approving changes no grade)
      return { qApproved, qSeen, ...(all && x.status !== 'approved' && allGradedS(x) && !G.grade(x.results, x, ex).ask ? { status: 'approved', approvedGrade: G.grade(x.results, x, ex).round, approvedAt: Date.now() } : {}) };
    });
    await keepAheadQ(who.tid, p.eid, q);
    return withGrade(s, ex);
  });

  /* the questionnaire, and each question where it is printed (questionnaire.js): "השאלה המקורית" */
  r.post('/api/v1/exams/{eid}/questionnaire/pages', async ({ who, p, req }) => {
    await exam(who.tid, p.eid);
    const buf = await body(req, MAX_PAGE), size = imageSize(buf);
    if (!size) throw new HttpError(415, 'not_an_image', 'send one page as image/jpeg or image/png');
    const blob = newId(); await store.putBlob(T(who.tid, 'pages', blob), buf);
    const ex = await store.patch(T(who.tid, 'exams', p.eid), x => ({ questionnaire: { pages: [...(x.questionnaire?.pages || []), { blob, ...size }], where: {}, located: null } }));
    return { pages: ex.questionnaire.pages.length };
  });
  r.get('/api/v1/exams/{eid}/questionnaire/pages/{n}', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid), pg = ex.questionnaire?.pages?.[+p.n - 1]; if (!pg) throw notFound('no such page');
    return { raw: await store.getBlob(T(who.tid, 'pages', pg.blob)), type: pg.type, private: true };
  });
  r.del('/api/v1/exams/{eid}/questionnaire', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid);
    for (const pg of ex.questionnaire?.pages || []) await store.delBlob?.(T(who.tid, 'pages', pg.blob));
    await store.patch(T(who.tid, 'exams', p.eid), { questionnaire: null });
    return { pages: 0 };
  });
  r.post('/api/v1/exams/{eid}/questionnaire/locate', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid); if (!ex.questionnaire?.pages?.length) throw new HttpError(409, 'no_questionnaire', 'upload the questionnaire first');
    if (!ex.understanding?.questions?.length) throw new HttpError(409, 'not_ready', 'Claude reads the rubric first');
    return status(202, jobOut(await jobs.ensure(who.tid, 'locate', { eid: p.eid })));
  });
  r.get('/api/v1/exams/{eid}/students', async ({ who, p }) => { const ex = await exam(who.tid, p.eid);
    return students(store, (...s) => T(who.tid, ...s), ex, await store.list(T(who.tid, 'exams', p.eid, 'papers'))); });
  r.get('/api/v1/exams/{eid}/questions/{q}/original', async ({ who, p }) => original(await exam(who.tid, p.eid), +p.q));

  /* the by-question flow (cloud/design/concepts/byq2.html): what waits for her in question q, in the order of the solution */
  const flowOf = async (who, eid, q) => {
    const papers = (await store.list(T(who.tid, 'exams', eid, 'papers'))).sort((a, b) => (a.order || 0) - (b.order || 0));
    const d = await store.get(T(who.tid, 'exams', eid, 'flow', String(+q)));
    return flow(papers, q, d?.done || {});
  };
  r.get('/api/v1/exams/{eid}/questions/{q}/flow', async ({ who, p }) => { await exam(who.tid, p.eid); return flowOf(who, p.eid, p.q); });
  r.post('/api/v1/exams/{eid}/questions/{q}/flow/{id}/decide', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid), b = await json(req), f = await flowOf(who, p.eid, p.q);
    const item = f.items.find(i => i.id === p.id); if (!item) throw notFound('no such item');
    let out = { changed: 0, proposals: [] };
    const sids = Array.isArray(b.sids) ? b.sids.map(String).filter(s => item.members.some(m => m.sid === s)) : null;
    const why = typeof b.why === 'string' && b.why.trim() ? b.why.trim().slice(0, 300) : null;
    if (b.amount != null || why) {
      if (item.kind !== 'deduct') throw bad('only a deduction takes an amount or a reason');
      const a = b.amount == null ? null : +b.amount, top = +item.weight || 100;
      if (a != null && (!Number.isFinite(a) || a < 0 || a > top)) throw bad(`amount is a percent of the question, 0 to ${top} (what the step is worth)`);
      if (a > 0 && !why && item.members.some(m => (!sids || sids.includes(m.sid)) && !String(m.why || item.why || '').trim())) throw bad('a deduction needs a reason');
      out = await flowDecide(store, (...s) => T(who.tid, ...s), ex, p.q, item, { amount: a, sids, why });
    }
    // the students she took out of a shared decision: theirs waits for her alone (flow.js)
    const outOf = sids && item.tier === 'shared' ? item.members.map(m => m.sid).filter(s => !sids.includes(s)) : [];
    if (item.kind === 'unclear') for (const m of item.members) {   // "כן, נקרא נכון" (or her reading sent to a re-check): the place is gone over, as in the artifact: its entry and its mark go, the points stay
      await store.patch(T(who.tid, 'exams', p.eid, 'papers', m.sid), x => {
        const res = x.results?.[+p.q];
        if (m.mk != null) { if (res?.marks?.[m.mk]?.kind === 'unclear') res.marks.splice(m.mk, 1); return { results: x.results }; }   // a frame with no entry
        const u = res?.unclear?.[m.i]; if (!u) return { results: x.results };
        res.unclear.splice(m.i, 1);
        const mi = (res.marks || []).findIndex(k => k.kind === 'unclear' && k.page === u.page && Math.abs((k.box?.[1] || 0) - (u.box?.[1] || 0)) < 40);
        if (mi >= 0) res.marks.splice(mi, 1);
        return { results: x.results };
      });
    }
    const rec = { at: Date.now(), amount: b.amount ?? null, ...out, ...(outOf.length ? { out: outOf } : {}), ...(why ? { text: why } : {}),      // what Claude had, for "איך אני בודקת" (policy.js suggestions)
      from: item.amount ?? null, why: item.why || '', part: item.part, n: (sids && sids.length) || item.members.length,
      members: item.members.slice(0, 3).map(m => ({ sid: m.sid, name: m.name, page: m.page, box: m.box, rotate: m.rotate || 0 })) };
    const FP = T(who.tid, 'exams', p.eid, 'flow', String(+p.q));
    if (!await store.patch(FP, x => ({ done: { ...(x.done || {}), [item.id]: rec } }))) await store.put(FP, { done: { [item.id]: rec } });
    return { item: item.id, ...rec };
  });
  // "מה יקרה" (BYQ3.md §5): before she saves, each student's grade in the question and in the exam, now and after. Changes nothing.
  r.post('/api/v1/exams/{eid}/questions/{q}/flow/{id}/preview', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid), b = await json(req), f = await flowOf(who, p.eid, p.q);
    const item = f.items.find(i => i.id === p.id); if (!item) throw notFound('no such item');
    if (item.kind !== 'deduct') return { members: [] };
    const q = +p.q, top = +item.weight || 100, a = b.amount == null ? null : Math.max(0, Math.min(top, +b.amount));
    const members = [];
    for (const m of item.members) {
      const s0 = await store.get(T(who.tid, 'exams', p.eid, 'papers', m.sid)); if (!s0?.results?.[q]) continue;
      const after = withDeduction(s0.results[q], item.part, item.step, a ?? +m.amount) || s0.results[q];
      members.push({ sid: m.sid, name: m.name, approved: m.state === 'approved',
        q: { from: G.score(s0.results[q]).pct, to: G.score(after).pct }, exam: { from: G.grade(s0.results, s0, ex).round, to: G.grade({ ...s0.results, [q]: after }, s0, ex).round } });
    }
    return { members };
  });
  r.post('/api/v1/exams/{eid}/questions/{q}/flow/{id}/undo', async ({ who, p }) => {
    await exam(who.tid, p.eid);
    await store.patch(T(who.tid, 'exams', p.eid, 'flow', String(+p.q)), x => { const done = { ...(x.done || {}) }; delete done[p.id]; return { done }; });
    return { item: p.id, done: null };
  });

  /* grading runs (jobs) */
  r.post('/api/v1/exams/{eid}/runs', async ({ who, p, req }) => {
    const ex = await exam(who.tid, p.eid); if (ex.status !== 'ready') throw new HttpError(409, 'not_ready', 'confirm the rubric first');
    const b = await json(req);
    const kind = b.kind === 'batch' ? 'batch' : 'grade';     // batch: the papers she is not about to open, at half the price, within a day
    const open = await jobs.list(j => j.tid === who.tid && j.eid === p.eid && j.kind === kind && ['queued', 'running', 'waiting'].includes(j.status));
    if (open.length) return jobOut(open[0]);                 // one run of each kind per exam: pressing again shows the same run
    const papers = Array.isArray(b.papers) ? b.papers.map(String) : null;
    // she sent these for grading now: rolling grading may go on with them (corrections.js "mine"); a batch is the batch's
    if (kind === 'grade') for (const s of await store.list(T(who.tid, 'exams', p.eid, 'papers'))) if (s.status === 'new' && !s.batch && (!papers || papers.includes(s.id)))
      await store.patch(T(who.tid, 'exams', p.eid, 'papers', s.id), { sent: true });
    if (kind === 'batch') return status(202, jobOut(await jobs.add(who.tid, 'batch', { eid: p.eid, lane: 'batch', args: { papers } })));
    return status(202, jobOut(await jobs.add(who.tid, 'grade', { eid: p.eid, args: { limit: +b.limit || 0, papers } })));
  });
  r.get('/api/v1/jobs', async ({ who, query }) => (await jobs.list(j => j.tid === who.tid && (!query.get('eid') || j.eid === query.get('eid'))))
    .sort((a, b) => b.created - a.created).slice(0, 50).map(jobOut));
  r.get('/api/v1/jobs/{id}', async ({ who, p }) => { const j = await jobs.get(p.id); if (!j || j.tid !== who.tid) throw notFound('no such job'); return jobOut(j); });
  r.post('/api/v1/jobs/{id}/cancel', async ({ who, p }) => { const j = await jobs.get(p.id); if (!j || j.tid !== who.tid) throw notFound('no such job'); return jobOut(await jobs.cancel(p.id)); });

  /* the grades table */
  r.get('/api/v1/exams/{eid}/grades', async ({ who, p }) => {
    const ex = await exam(who.tid, p.eid);
    const rows = (await store.list(T(who.tid, 'exams', p.eid, 'papers'))).map(s => {
      const done = s.status === 'review' || s.status === 'approved', g = done ? G.grade(s.results || {}, s, ex) : null;
      // per question: the percent, its points in the grade, and whether it counts (the grades table shows each)
      const qs = done ? Object.fromEntries(Object.values(s.results || {}).filter(r => r?.parts).map(r => [r.q, { pct: Math.round(G.score(r).pct * 10) / 10, pts: g.pts?.[r.q] ?? null, counted: !(g.extra || []).includes(r.q) }])) : {};
      return { sid: s.id, name: s.name, pid: s.pid, status: s.status, grade: g?.round ?? null, approved: s.status === 'approved', qs, acc: s.track === 'acc' };
    });
    return rows.sort((a, b) => a.name.localeCompare(b.name, 'he'));
  });

  /* her rules */
  r.get('/api/v1/rules', async ({ who }) => (await store.list(T(who.tid, 'rules'))).map(clean));
  r.post('/api/v1/rules', async ({ who, req }) => { const b = await json(req); if (!String(b.text || '').trim()) throw bad('text is required');
    const id = newId(), rule = await store.put(T(who.tid, 'rules', id), { text: cleanText(b.text), from: String(b.from || '').slice(0, 120), on: true, created: Date.now(),
      ...(b.topic ? { topic: String(b.topic).slice(0, 60) } : {}), ...(b.scope && b.scope !== 'all' ? { scope: String(b.scope) } : {}) });
    const applied = b.apply ? await applyRule(who, rule) : null;       // "איך אני בודקת": the graded papers follow (unopened: updated; opened: a proposal)
    return { ...clean(rule), ...(applied ? { applied } : {}) }; });
  r.patch('/api/v1/rules/{id}', async ({ who, p, req }) => { const x = await store.patch(T(who.tid, 'rules', p.id), pick(await json(req), ['text', 'on', 'topic', 'scope']), ifMatch(req)); if (!x) throw notFound(); return clean(x); });
  /* "איך אני בודקת" (policy.js): the page, the suggestions, a rule phrased by Claude, what a rule would change */
  const myExams = async who => (await store.list(T(who.tid, 'exams'))).filter(e => !e.deleted && e.understanding);
  const papersOf = async (who, exs) => Object.fromEntries(await Promise.all(exs.map(async e => [e.id, await store.list(T(who.tid, 'exams', e.id, 'papers'))])));
  const flowsOf = async (who, exs) => Object.fromEntries(await Promise.all(exs.map(async e => [e.id, Object.fromEntries(await Promise.all((e.understanding?.questions || []).map(async q => [q.q, await store.get(T(who.tid, 'exams', e.id, 'flow', String(q.q)))])))])));
  const dismissedOf = async who => (await store.get(T(who.tid, 'settings', 'suggest')))?.dismissed || [];
  async function applyRule(who, rule) {
    const exs = (await myExams(who)).filter(e => e.status === 'ready' && (!rule.scope || rule.scope === 'all' || rule.scope === e.id)), ps = await papersOf(who, exs);
    const topics = [...new Set(exs.flatMap(e => (e.understanding?.questions || []).map(q => q.topic).filter(Boolean)))];
    const im = impact(exs, id => ps[id] || [], ruleTopic(rule, topics));
    for (const x of im.exams) {
      await addCorrection(store, (...s2) => T(who.tid, ...s2), x.eid, { kind: 'text', text: rule.text, ...(x.qs.length === 1 ? { q: x.qs[0] } : {}) });
      await keepAhead(who.tid, x.eid); await checkOpened(who.tid, x.eid);
    }
    return im;
  }
  r.get('/api/v1/policy', async ({ who }) => {
    const exs = await myExams(who), [ps, fl, rules, skill, dismissed] = await Promise.all([papersOf(who, exs), flowsOf(who, exs), store.list(T(who.tid, 'rules')),
      store.get(T(who.tid, 'settings', 'skill')), dismissedOf(who)]);
    const gradedAfter = (ts, scope) => exs.filter(e => !scope || scope === 'all' || scope === e.id).reduce((a, e) => a + (ps[e.id] || []).filter(s => (s.gradedAt || 0) > ts).length, 0);
    const names = Object.fromEntries((await store.list(T(who.tid, 'exams'))).map(e => [e.id, e.title]));
    return policy({ rules, skill: skillRules(skill?.text || await space(who.tid).rules()), exams: exs, suggested: suggestions(exs, fl, dismissed), gradedAfter, names });
  });
  /* "המבחנים שלי" (cloud/design/concepts/home.html): all her exams at once, what comes next, and what is beside the work */
  r.get('/api/v1/home', async ({ who }) => {
    const ui = (await store.get(T(who.tid, 'settings', 'ui'))) || {}, all = await store.list(T(who.tid, 'exams')), live = all.filter(e => !e.deleted);
    const yearOf = e => { const d = new Date(e.date || e.created || Date.now()); return d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1; };   // 1 Sept – 31 Aug
    const exs = ui.year == null ? live : live.filter(e => yearOf(e) === ui.year), ps = await papersOf(who, exs), fl = await flowsOf(who, exs);
    const active = await jobs.list(j => j.tid === who.tid && ['grade', 'batch'].includes(j.kind) && ACTIVE.includes(j.status));
    const sums = await Promise.all(exs.map(async e => examSummary(e, ps[e.id] || [], Object.fromEntries(Object.entries(fl[e.id] || {}).map(([q, d]) => [q, d?.done || {}])),
      active.filter(j => j.eid === e.id), (await store.list(T(who.tid, 'exams', e.id, 'proposals'))).filter(p => p.status === 'open'))));
    const withU = exs.filter(e => e.understanding);
    return { ...home(sums, { suggestions: suggestions(withU, await flowsOf(who, withU), await dismissedOf(who)).length, deleted: all.filter(e => e.deleted).length }),
      year: ui.year ?? null, years: [...new Set(live.map(yearOf))].sort((a, b) => b - a), otherYears: live.length - exs.length };
  });
  r.post('/api/v1/policy/suggestions/{id}/accept', async ({ who, p, req }) => {
    const b = await json(req), exs = await myExams(who), s0 = suggestions(exs, await flowsOf(who, exs), await dismissedOf(who)).find(x => x.id === p.id);
    if (!s0) throw notFound('no such suggestion');
    const id = newId(), rule = await store.put(T(who.tid, 'rules', id), { text: cleanText(b.text || s0.text), from: 'הצעה מההחלטות שלך: ' + s0.where.join('; ').slice(0, 100), on: true, created: Date.now(),
      topic: s0.topic, ...(b.scope && b.scope !== 'all' ? { scope: String(b.scope) } : {}) });
    const applied = await applyRule(who, rule);
    await store.put(T(who.tid, 'settings', 'suggest'), { ...((await store.get(T(who.tid, 'settings', 'suggest'))) || {}), dismissed: [...await dismissedOf(who), p.id].slice(-200) });
    return { ...clean(rule), applied };
  });
  r.post('/api/v1/policy/suggestions/{id}/dismiss', async ({ who, p }) => {
    await store.put(T(who.tid, 'settings', 'suggest'), { ...((await store.get(T(who.tid, 'settings', 'suggest'))) || {}), dismissed: [...await dismissedOf(who), p.id].slice(-200) });
    return { dismissed: p.id };
  });
  r.post('/api/v1/policy/draft', async ({ who, req }) => {
    const b = await json(req); if (!String(b.text || '').trim()) throw bad('text is required');
    const exs = await myExams(who), topics = [...new Set(exs.flatMap(e => (e.understanding?.questions || []).map(q => q.topic).filter(Boolean)))];
    const out = await space(who.tid).ask('rulephrase', rulePhrasePrompt({ text: String(b.text).slice(0, 2000), topics }), [], undefined, null);
    const topic = [...topics, GENERAL, NOTES].includes(out?.topic) ? out.topic : GENERAL;
    const ps = await papersOf(who, exs.filter(e => e.status === 'ready'));
    return { words: String(b.text), text: cleanText(out?.text || b.text), topic, question: String(out?.question || ''), options: Array.isArray(out?.options) ? out.options.slice(0, 3).map(String) : [],
      impact: impact(exs.filter(e => e.status === 'ready'), id => ps[id] || [], topic) };
  });
  r.del('/api/v1/rules/{id}', async ({ who, p }) => { await store.del(T(who.tid, 'rules', p.id)); return { deleted: true }; });
  const SETTINGS = ['ui', 'units', 'table', 'suggest', 'skill', 'grading'];
  const setting = k => { if (!SETTINGS.includes(k)) throw notFound('no such setting'); return k; };
  r.get('/api/v1/settings/{key}', async ({ who, p }) => clean(await store.get(T(who.tid, 'settings', setting(p.key)))) || {});
  r.put('/api/v1/settings/{key}', async ({ who, p, req }) => {         // skill = her SKILL.md text (עדכון מקובץ הסקיל)
    const b = await json(req), k = setting(p.key);
    const doc = k === 'skill' ? { text: String(b.text || '').slice(0, 400000), at: Date.now(), name: String(b.name || '') } : b;
    return clean(await store.put(T(who.tid, 'settings', k), doc));
  });

  /* usage */
  r.get('/api/v1/usage/summary', async ({ who, query }) => {       // "כמה עבד Claude": the money, in her words (usage.js)
    const span = Math.min(366, +query.get('days') || 30), from = new Date(Date.now() - (span - 1) * 864e5).toISOString().slice(0, 10);
    const days = (await store.list(T(who.tid, 'usage'))).filter(d => d.day >= from), exs = await store.list(T(who.tid, 'exams'));
    const ids = [...new Set(days.flatMap(d => Object.keys(d.exams || {})))].filter(id => exs.some(e => e.id === id));
    const ps = Object.fromEntries(await Promise.all(ids.map(async id => [id, await store.list(T(who.tid, 'exams', id, 'papers'))])));
    const rate = +env.BODEKET_ILS_PER_USD || 3.7, spent = await monthUsd(store, (...x) => T(who.tid, ...x));
    return { ...usageSummary(days, exs, id => ps[id] || [], { rate, span }),
      cap: capUsd ? { ils: Math.round(capUsd * rate), spentIls: Math.round(spent * rate * 100) / 100, reached: spent >= capUsd } : null };   // the month's cap (BODEKET_MONTH_CAP_USD)
  });
  r.get('/api/v1/usage', async ({ who, query }) => {
    const days = Math.min(366, +query.get('days') || 30), from = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
    return (await store.list(T(who.tid, 'usage'))).filter(d => d.day >= from).map(clean);
  });

  /* update notices (written by the owner), and problem reports (read by the owner) */
  r.get('/api/v1/notices', async () => clean(await store.get(['sys', 'notices', 'update'])) || null);
  r.put('/api/v1/notices', async ({ who, req }) => {
    if (who.role !== 'admin') throw new HttpError(403, 'forbidden', 'only the owner writes notices');
    const b = await json(req); if (!['soon', 'done'].includes(b.state)) throw bad('state is soon or done');
    return clean(await store.put(['sys', 'notices', 'update'], { state: b.state, at: Date.now(), text: String(b.text || '').slice(0, 500) }));
  });
  r.post('/api/v1/reports', async ({ who, req }) => {
    const b = await json(req); const id = newId();
    await store.put(['sys', 'reports', id], { by: who.tid, at: Date.now(), text: String(b.text || '').slice(0, 5000), where: String(b.where || '').slice(0, 200), errors: (b.errors || []).slice(0, 15).map(String) });
    return status(201, { id });
  });

  /* phase 0: the artifact's own screens on this backend (compat.js) */
  const blobOf = compatRoutes({ r, store, space, json, body, status, HttpError });

  /* moving in from the artifact, and taking everything out */
  r.get('/api/v1/export', async ({ who }) => exportAll(store, who.tid));
  r.post('/api/v1/import', async ({ who, req }) => importAll(store, who.tid, JSON.parse((await body(req, 200 * 1024 * 1024)).toString('utf8'))));

  /* ------------------------------------------------------------ serving */
  async function handle(req, res) {
    let matchedPattern = null;
    const url = new URL(req.url, 'http://x');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');                        // never inside another site's frame
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    if (secure && trustProxy && req.headers['x-forwarded-proto'] === 'http') {   // never plain http: the same address, with https
      res.writeHead(308, { Location: `https://${String(req.headers.host || '').replace(/[^\w.:-]/g, '')}${url.pathname}${url.search}` }); return res.end();
    }
    try {
      if (url.pathname === '/api/v1/session' && req.method === 'GET') {          // who is signed in, or null: no 401 before sign-in
        let me = null; try { const w = auth(req); me = { id: w.tid, role: w.role }; } catch {}
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify({ me, contact }));
      }
      if (url.pathname === '/api/v1/session' && req.method === 'POST') {        // dev sign-in: a cookie, so <img src> works too
        if (signInTooMany(ipOf(req))) { alert({ where: 'POST /session', code: 'signin_limited' }).catch(() => {}); throw new HttpError(429, 'rate_limited', 'too many tries: wait ten minutes'); }   // someone tries code after code
        const b = await json(req), t = String(b.token || '').trim();
        if (!auth.check(t)) throw new HttpError(401, 'unauthorized', 'unknown code');
        const w = auth.whoOf(t); if (w?.cid) w.until = null; if (w?.cid) await store.patch(['sys', 'codes', w.cid], { last: Date.now() }).catch(() => {});
        res.writeHead(204, { 'Set-Cookie': `bdk=${encodeURIComponent(t)}; HttpOnly; SameSite=Strict; Path=/${secure ? '; Secure' : ''}${b.remember ? '; Max-Age=2592000' : ''}` }); return res.end();   // remember: 30 days on this computer
      }
      if (url.pathname === '/api/v1/session' && req.method === 'DELETE') {      // sign out: the cookie goes
        res.writeHead(204, { 'Set-Cookie': `bdk=; HttpOnly; SameSite=Strict; Path=/${secure ? '; Secure' : ''}; Max-Age=0` }); return res.end();
      }
      if (url.pathname.startsWith('/_blob/')) {
        const out = await blobOf(auth(req), decodeURIComponent(url.pathname.slice(7))); if (!out) throw notFound();
        res.writeHead(200, { 'Content-Type': out.type, 'Cache-Control': 'private, max-age=3600' }); return res.end(out.raw);
      }
      if (!url.pathname.startsWith('/api/')) return await serveStatic(url.pathname, res);
      const m = r.match(req.method, url.pathname); matchedPattern = m?.pattern || null;
      if (!m) throw notFound('no such endpoint');
      const who = auth(req);
      if (apiTooMany(who.tid)) { alert({ where: 'api', code: 'api_limited' }).catch(() => {}); throw new HttpError(429, 'rate_limited', 'too many requests: wait a minute'); }
      let out = await m.fn({ who, p: m.params, req, res, query: url.searchParams });
      let code = 200;
      if (out && out[STATUS]) { code = out[STATUS]; out = out.body; }
      res.setHeader('Cache-Control', 'no-store');
      if (out?.notModified) { res.writeHead(304, { ETag: out.etag, 'Cache-Control': 'private, no-cache' }); return res.end(); }
      if (out?.raw) { res.writeHead(200, { 'Content-Type': out.type, 'Cache-Control': out.etag ? 'private, no-cache' : 'private, no-store', ...(out.etag ? { ETag: out.etag } : {}) }); return res.end(out.raw); }
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...(out?.version ? { ETag: `"${out.version}"` } : {}) });
      res.end(JSON.stringify(out ?? null));
    } catch (e) {
      const status = e instanceof HttpError ? e.status : e instanceof Conflict ? 409 : e?.code === 'bad_path' ? 400 : e?.code === 'not_found' ? 404 : e?.code === 'cost_cap' ? 429 : e?.code === 'rate_limited' ? 429 : 500;
      if (status === 500) { log('request failed', req.method, url.pathname, e); alert({ where: `${req.method} ${matchedPattern || 'static'}`, code: e?.code, name: e?.name }).catch(() => {}); }
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: { code: e?.code || 'error', message: status === 500 ? 'something went wrong' : e.message, ...(e instanceof Conflict ? { version: e.version } : {}) } }));
    }
  }
  const TYPES = { '.md': 'text/markdown; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
  /* /            → the app she knows (app/, unchanged, with the bridge: /app/)
   * /skeleton/   → the small screens of the new API (cloud/frontend)
   * /legacy/     → the bridge's own files (cloud/frontend/legacy)
   * /v2/         → the new screens on the API (cloud/frontend/v2, with ui/ and api.js) */
  const byq = String(env.BODEKET_CLOUD_BYQ || '').trim() === '1';
  const APP_CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +   // its libraries and fonts from here too
    "font-src 'self' data:; img-src 'self' blob: data:; worker-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'";
  const SKEL_CSP = "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'";
  const V2_CSP = "default-src 'self'; script-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; " +   // pdf.js and the rest from /lib/ (libs.js)
    "font-src 'self'; worker-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'";   // the fonts are ours (ui/fonts): no page asks Google
  async function serveStatic(p, res) {
    if (p === '/' || p === '/app') { res.writeHead(302, { Location: '/app/' }); return res.end(); }
    if (p === '/skeleton' && dev) { res.writeHead(302, { Location: '/skeleton/' }); return res.end(); }
    if (p.startsWith('/lib/')) {                                  // pdf.js, pdf-lib, JSZip, KaTeX from this site (libs.js)
      const buf = await lib.get(p.slice(5)); if (!buf) throw notFound();
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || TYPES['.js'], 'Cache-Control': 'public, max-age=31536000, immutable' }); return res.end(buf);
    }
    if (p === '/v2') { res.writeHead(302, { Location: '/v2/' }); return res.end(); }
    let root, rel, csp;
    if (p.startsWith('/app/')) [root, rel, csp] = [APP, p.slice(4), APP_CSP];
    else if (p.startsWith('/legacy/')) [root, rel, csp] = [path.join(FRONTEND, 'legacy'), p.slice(7), APP_CSP];
    else if (p.startsWith('/skeleton/')) { if (!dev) throw notFound(); [root, rel, csp] = [FRONTEND, p.slice(9), SKEL_CSP]; }   // test screens: not with real data
    else if (p.startsWith('/v2/')) {             // the new screens (B7); they share the design system (ui/) and the API client
      const r2 = p.slice(3); [root, rel, csp] = [FRONTEND, r2.startsWith('/ui/') || r2 === '/api.js' ? r2 : '/v2' + (r2 === '/' ? '/index.html' : r2), V2_CSP];
      if (r2 === '/engine.js') [root, rel] = [APP, '/engine.js'];       // the artifact's drawing of the corrected paper (G.render, G.summary, G.pdf), unchanged
    }
    else throw notFound();
    const f = path.resolve(root, '.' + (rel === '/' ? '/index.html' : rel));
    if (!f.startsWith(root + path.sep) || f.includes(`${path.sep}test${path.sep}`) || (root === FRONTEND && f.includes(`${path.sep}legacy${path.sep}`))) throw notFound();
    if (!TYPES[path.extname(f)] || (root === APP && !['.html', '.js', '.css', '.md'].includes(path.extname(f)))) throw notFound();
    let buf; try { buf = await fs.readFile(f); } catch { throw notFound(); }
    if (root === APP && path.basename(f) === 'index.html') {      // the bridge goes in before the app's own scripts
      buf = Buffer.from(buf.toString('utf8').replace(/<script src="https:\/\/cdnjs/, '<script src="/legacy/platform.js"></script>\n$&')
        .replace('<script src="start.js"></script>', '$&' + (byq ? '\n<script src="/legacy/byquestion.js"></script>' : '') + '\n<script src="/legacy/batch.js"></script>'));
        // the cloud's own by-question screens (§11) only when asked: the app now has its own by-question mode (TASKS.md, B2);
        // the batch button ("בדיקת כל השאר עד מחר, בחצי מחיר", legacy/batch.js) always
      buf = Buffer.from(buf.toString('utf8').replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/[^"]*">/, '<link rel="stylesheet" href="/v2/ui/fonts/fonts.css">'));   // its fonts (Rubik, Assistant, Caveat) from here
      if (await lib.all()) buf = Buffer.from(buf.toString('utf8').replaceAll('https://cdnjs.cloudflare.com/ajax/libs/', '/lib/'));   // and its libraries
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)], 'Content-Security-Policy': csp, 'Cache-Control': 'no-cache' });
    res.end(buf);
  }
  /* papers and exams in the trash for 30 days: gone for good, with their page images */
  async function purge() {
    const old = at => Date.now() - (at || 0) > TRASH_DAYS * 864e5;
    for (const tid of await fs.readdir(path.join(store.dir, 'docs', 't')).catch(() => [])) {
      for (const ex of await store.list(T(tid, 'exams'))) {
        const drop = async s => { for (const pg of s.pages || []) await store.delBlob(T(tid, 'pages', pg.blob)); };
        if (ex.deleted && old(ex.deleted)) {
          for (const c of ['papers', 'trash']) for (const s of await store.list(T(tid, 'exams', ex.id, c))) await drop(s);
          await store.delTree(T(tid, 'exams', ex.id)); continue;
        }
        for (const s of await store.list(T(tid, 'exams', ex.id, 'trash'))) if (old(s.trashedAt)) { await drop(s); await store.del(T(tid, 'exams', ex.id, 'trash', s.id)); }
      }
    }
  }
  const server = http.createServer((req, res) => { handle(req, res).catch(e => { log(e); res.destroy(); }); });
  let purgeTimer = null, backupTimer = null;
  return {
    server, store, jobs, claude, purge,
    routes: r.routes.map(x => [x.method, x.pattern]),
    async listen(port = +env.PORT || 8787, host = env.HOST || '127.0.0.1') {
      if (claude instanceof AnthropicClaude && String(env.BODEKET_DEV || '').trim() === '1' && !env.BODEKET_ALLOW_DEV_REAL)
        throw new Error('The real Claude means real student data, and BODEKET_DEV=1 is set (it uses a public key and public codes). In PowerShell: Remove-Item Env:BODEKET_DEV (or open a new window), set BODEKET_DATA_KEY and BODEKET_DEV_TOKENS, and run node src/server.js again. See cloud/docs/RUN.md.');
      if (!imagesGiven) { const sh = await loadSharp(env); if (sh) images = new SharpImages(sh); }   // the pages cut and turned as Claude must see them
      if (claude instanceof AnthropicClaude && images instanceof PassThroughImages)
        throw new Error('The real Claude needs the page images cut to size: run "npm install" in cloud/backend (it installs sharp), then start again.');
      try { await store.list(['sys', 'codes']); } catch (e) {          // the folder and the key must belong together
        if (e.code === 'wrong_key') throw new Error(`The data in ${store.dir} was encrypted with another key, not this BODEKET_DATA_KEY. Use the key it was made with, or another folder: $env:BODEKET_DATA_DIR = "<an empty folder>". See cloud/docs/RUN.md.`);
        throw e;
      }
      for (const c of await store.list(['sys', 'codes'])) if (c.hash && !c.revoked) auth.codes.set(c.hash, { tid: c.tid, role: c.role || 'teacher', cid: c.id, until: c.last ? null : c.created + CODE_DAYS * 864e5 });
      await jobs.recover(); jobs.start(); await purge().catch(log);
      purgeTimer = setInterval(() => purge().catch(log), 6 * 3600e3);
      if (env.BODEKET_BACKUP_DIR) {                                    // one backup a day (backup.js), still sealed
        const keep = Math.max(1, +env.BODEKET_BACKUP_KEEP || 14), go = () => dailyBackup(store.dir, path.resolve(env.BODEKET_BACKUP_DIR), keep).catch(log);
        await go(); backupTimer = setInterval(go, 24 * 3600e3);
      }
      await new Promise(ok => server.listen(port, host, ok));
      return server.address();
    },
    async close() { clearInterval(purgeTimer); clearInterval(backupTimer); await jobs.stop(); await new Promise(ok => server.close(ok)); },
  };
}

/* ------------------------------------------------------------ export / import
 * One JSON bundle with everything of one teacher: the documents as they are, and page images as base64.
 * The artifact gets an "export everything" button that writes this same shape (cloud/PLAN.md, Migration). */
export const BUNDLE = 'bodeket-export/1';
async function exportAll(store, tid) {
  const docs = [], blobs = {};
  const walk = async (segs) => {
    const dir = store.file('docs', segs);
    for (const n of await fs.readdir(dir).catch(() => [])) {
      if (n.endsWith('.json')) { const d = await store.get([...segs, n.slice(0, -5)]); const { _v, ...data } = d; void _v; docs.push({ path: [...segs.slice(2), n.slice(0, -5)].join('/'), data }); }
      else await walk([...segs, n]);
    }
  };
  await walk(['t', tid]);
  for (const d of docs) for (const pg of d.data.pages || []) { const b = await store.getBlob(['t', tid, 'pages', pg.blob]); if (b) blobs[pg.blob] = b.toString('base64'); }
  return { format: BUNDLE, at: Date.now(), docs, blobs };
}
async function importAll(store, tid, bundle) {
  if (bundle?.format !== BUNDLE || !Array.isArray(bundle.docs)) throw bad(`not a ${BUNDLE} bundle`);
  let n = 0, pages = 0;
  const blobs = new Map();                                       // id → bytes, read once
  const bytes = id => { if (!blobs.has(id)) { const b64 = bundle.blobs?.[id]; blobs.set(id, b64 ? Buffer.from(b64, 'base64') : null); } return blobs.get(id); };
  const todo = [];                                               // check everything first: nothing is written from a broken bundle
  for (const d of bundle.docs) {
    // the artifact's own shape: data/users/<uid>/app/exams/<eid>/students/<sid>, pages [{ asset, w, h }]
    let segs = String(d.path || '').replace(/^data\/users\/[^/]+\/app\//, '').split('/').filter(Boolean);
    if (segs[0] === 'exams' && segs[2] === 'students') segs = [...segs.slice(0, 2), 'papers', ...segs.slice(3)];
    if (!segs.length || !['exams', 'people', 'rules', 'settings', 'usage'].includes(segs[0])) continue;   // only her own kinds of data
    store.file('docs', segs);                                    // a bad path segment stops it here
    const data = { ...(d.data || {}) };
    delete data._v; delete data.version;
    if (Array.isArray(data.pages)) data.pages = data.pages.map(pg => {
      const id = pg.blob || pg.asset, buf = id && bytes(id);
      if (!buf) throw bad(`page image ${id} is missing from the bundle (${segs.join('/')})`);
      const size = imageSize(buf); if (!size) throw bad(`page image ${id} is not a JPEG or PNG`);
      return { blob: id, ...size, rotate: pg.rotate || 0 };
    });
    todo.push({ segs, data });
  }
  const written = new Set();
  for (const { segs, data } of todo) {
    for (const pg of data.pages || []) if (!written.has(pg.blob)) { await store.putBlob(['t', tid, 'pages', pg.blob], bytes(pg.blob)); written.add(pg.blob); pages++; }   // images first
    await store.put(['t', tid, ...segs], data); n++;
  }
  return { docs: n, pages, check: crypto.createHash('sha256').update(JSON.stringify(bundle.docs.map(d => d.path).sort())).digest('hex').slice(0, 16) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.argv.includes('--dev')) process.env.BODEKET_DEV = '1';        // the same on Windows, macOS and Linux: npm start
  const app = createApp();
  app.listen().then(a => console.log(`בודקת backend on http://${a.address}:${a.port}/v2/ (Claude: ${app.claude.constructor.name === 'FakeClaude' ? 'fake, nothing is sent' : 'real'})`))
    .catch(e => { console.error(String(e.message || e)); process.exit(1); });
}
