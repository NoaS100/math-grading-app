/* בודקת: the app. Screens, saved data, and the grading run.
 * Data lives in this teacher's private space (db: data/users/<her id>/app/...), page images in assets.
 * Claude calls go through `sample`, on her own Claude plan.
 * The app is split into files that share one scope (plain scripts, loaded in order by index.html): core, run,
 * the screens, and start last. */
'use strict';
const G = window.Grader;
if (window.pdfjsLib && globalThis.pdfjsWorker) pdfjsLib.GlobalWorkerOptions.workerSrc = '';

/* ------------------------------------------------------------ small helpers */
const $ = id => document.getElementById(id);
const outlet = $('main');
let VIEW = outlet;     // the box of the screen being shown: each screen draws only into its own (see route)
function h(tag, attrs, ...kids) {             // build DOM; text always goes in as text, never as markup
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'value' || (k in e && typeof v !== 'string')) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const set = (el, ...kids) => { el.replaceChildren(...kids.flat(9).filter(k => k != null && k !== false)); return el; };
let tt, lastY = null; addEventListener('pointerdown', e => { lastY = e.pageY; }, true);
const toast = m => { const t = $('toast'); t.textContent = m;
  // near the last click when it is on screen of a tall page; else the usual place at the bottom of the window
  // a window that scrolls: the bottom of the window is always in sight. A frame as tall as the page (Claude can
  // show it so): the bottom of the frame may be far below, so the message goes near the last click
  if (lastY != null && innerHeight >= document.documentElement.scrollHeight - 4 && innerHeight > (screen.availHeight || 900) * 1.2) { t.style.position = 'absolute'; t.style.bottom = 'auto'; t.style.top = Math.max(10, Math.min(lastY + 28, document.documentElement.scrollHeight - 80)) + 'px'; }
  else { t.style.position = ''; t.style.bottom = ''; t.style.top = ''; }
  t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 4500); };
const fmt = n => G.fmt(n);
const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent), KEY = MAC ? '⌘' : 'Ctrl+';
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => new Date().toISOString().slice(0, 10);
const heDate = d => d ? d.split('-').reverse().join('.') : '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const go = hash => { if (location.hash === '#' + hash) route(); else location.hash = hash; };
/* a button that asks once more before doing something that cannot be undone */
function sure(label, fn, cls = 'danger') {
  let armed = false, t;
  const b = h('button', { class: cls, onclick: async () => {
    if (!armed) { armed = true; b.textContent = 'בטוח? לחצי שוב'; t = setTimeout(() => { armed = false; b.textContent = label; }, 4000); return; }
    clearTimeout(t); b.disabled = true; b.textContent = 'רגע, עובד על זה…'; b.classList.add('busy'); await fn();
  } }, label);
  return b;
}

/* ------------------------------------------------------------ the last errors, attached to a problem report */
const ERRS = [];
/* The rules Claude grades by: the newest of the skill she uploaded and the rules that came with בודקת
 * (before, an upload once meant every later update of the built-in rules never reached her). */
function pickRules() {
  const useSkill = A.skill?.text && (!A.bundled || (+A.skill.at || 0) >= (A.bundledAt || 0));
  A.rulesFrom = useSkill ? 'skill' : 'bundled';
  A.rules = useSkill ? A.skill.text : (A.bundled || A.rules || '').replace(/^<!--.*?-->\n?/, '');
}
/* a failure the screen can go on without still goes into the next problem report (it was lost before) */
const soft = v => e => { noteErr('(שקט) ' + (e?.code || e?.message || e) + ' · ' + (new Error().stack || '').split('\n')[2]?.trim().slice(0, 120)); return v; };
function noteErr(m) { const t = String(m || '').slice(0, 300); if (!t) return; ERRS.push(new Date().toTimeString().slice(0, 8) + ' ' + t); if (ERRS.length > 15) ERRS.shift(); }
window.addEventListener('error', e => noteErr(e.message || e.error));
window.addEventListener('unhandledrejection', e => noteErr(e.reason?.message || e.reason?.code || e.reason));
{ const ce = console.error.bind(console); console.error = (...a) => { noteErr(a.map(x => x?.message || x?.code || (typeof x === 'object' ? JSON.stringify(x) : x)).join(' ')); ce(...a); }; }

/* ------------------------------------------------------------ platform */
const A = { db: null, assets: null, sample: null, dl: null, uid: null, root: '', rules: '', lim: null, urls: new Map() };
async function use(name) { try { return await window.claude.use(name); } catch { return null; } }
async function connect() {
  for (let i = 0; i < 100 && !window.claude?.use; i++) await sleep(100);
  if (!window.claude?.use) return false;
  const [db, user, assets, sample, dl] = await Promise.all(['db', 'user', 'assets', 'sample', 'downloads'].map(use));
  Object.assign(A, { db, assets, sample, dl });
  if (!db || !user) return false;
  A.uid = await user.id();
  A.root = `data/users/${A.uid}/app`;
  if (sample) A.lim = await sample.limits().catch(soft(null));
  return true;
}
const path = (...s) => [A.root, ...s].join('/');
/* the platform's snapshots are frozen, nested objects too: always work on a deep copy */
const copy = v => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
async function getDoc(p) { const s = await A.db.doc(p).get(); if (!s.exists) return null; const d = copy(s.data()); return { ...d, id: s.id || d.id || p.split('/').pop() }; }
async function list(p) { const s = await A.db.collection(p).get(); return s.docs.map(x => { const d = copy(x.data()); return { ...d, id: x.id || d.id }; }); }
const wq = {};
function write(p, fn) {                       // one write at a time per document
  const run = (wq[p] || Promise.resolve()).then(fn);
  wq[p] = run.catch(e => { console.error(e); toast('השמירה לא הצליחה. כדאי לבדוק את החיבור לאינטרנט.'); });
  return run;
}
const put = (p, data) => write(p, () => A.db.doc(p).set(data));
/* the store's update merges nested objects key by key, so a key the app removed (a question's grading in results)
 * would stay saved: a field that holds an object is written whole, from the stored document (her report: re-check did nothing) */
const plainObj = v => v && typeof v === 'object' && !Array.isArray(v);
const patch = (p, data) => write(p, async () => {
  const ref = A.db.doc(p);
  if (!Object.values(data).some(plainObj)) return ref.update(data);
  const s = await ref.get();
  if (!s.exists) return ref.update(data);          // rejects, as before: the paper is gone
  return ref.set({ ...copy(s.data()), ...data });
});
const del = p => write(p, () => A.db.doc(p).delete());
/* deleting is never final at once: an exam gets a deleted mark, a paper moves to its exam's trash.
 * Both come back from the exam lists; after 30 days they go for good. */
const TRASH_DAYS = 30, trashOld = at => Date.now() - (at || 0) > TRASH_DAYS * 864e5;
async function examList() { return (await list(path('exams'))).filter(e => !e.deleted); }
async function trashPaper(eid, s) {
  const { id } = s; await put(path('exams', eid, 'trash', id), { ...s, trashedAt: Date.now() });
  await del(path('exams', eid, 'students', id));
}
async function restorePaper(eid, t) {
  const { trashedAt, ...s } = t; await put(path('exams', eid, 'students', t.id), s);
  await del(path('exams', eid, 'trash', t.id));
}
async function dropAssets(s) { if (A.assets) for (const p of s.pages || []) await A.assets.delete(p.asset).catch(soft()); }
async function purgeTrash(eid) {        // papers in the trash for 30 days: gone for good
  const t = await list(path('exams', eid, 'trash')).catch(soft([]));
  for (const s of t.filter(x => trashOld(x.trashedAt))) { await dropAssets(s); await del(path('exams', eid, 'trash', s.id)); }
  return t.filter(x => !trashOld(x.trashedAt));
}
async function purgeExam(eid) {         // an exam deleted 30 days ago, with all its papers
  for (const c of ['students', 'trash']) for (const s of await list(path('exams', eid, c)).catch(soft([]))) { await dropAssets(s); await del(path('exams', eid, c, s.id)); }
  await del(path('exams', eid, 'files', 'rubric')); await del(path('exams', eid));
}
const blobUrl = id => A.urls.get(id) || '/_blob/' + id;

/* page images: load once, keep a few in memory */
const pageH = c => c ? 1000 * c.height / c.width : null;     // a page's height in page units
const pageCache = new Map();
async function pageCanvas(pg) {
  const key = pg.asset + ':' + (pg.rotate || 0);
  if (pageCache.has(key)) { const c = pageCache.get(key); pageCache.delete(key); pageCache.set(key, c); return c; }
  const img = new Image(); img.crossOrigin = 'anonymous'; img.src = blobUrl(pg.asset);
  await img.decode();
  let c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext('2d').drawImage(img, 0, 0);
  if (pg.rotate) c = G.rotate(c, pg.rotate);
  pageCache.set(key, c);
  while (pageCache.size > 12) pageCache.delete(pageCache.keys().next().value);
  return c;
}

/* ------------------------------------------------------------ asking Claude */
const ERR = {
  rate_limited: 'הגעת למגבלת השימוש של Claude לעכשיו. כל מה שנבדק נשמר. אפשר להמשיך מאוחר יותר (בדרך כלל אחרי כמה שעות).',
  not_granted: 'צריך לאשר ל־Claude לעבוד מהדף הזה. לחצי שוב ואשרי בחלון שנפתח.',
  invalid_json: 'Claude ענה, אבל לא בצורה שהדף מבין. אפשר לנסות שוב.',
  cancelled: 'נעצר.',
  image_rejected: 'Claude לא קיבל את התמונות של הדפים.',
  prompt_too_large: 'הבקשה גדולה מדי בשביל Claude. אולי המחוון ארוך מאוד?',
};
const errText = e => ERR[e?.code] || `משהו השתבש בחיבור ל־Claude. אפשר לנסות שוב. (פרטים: ${[e?.code, e?.reason, e?.message].filter(Boolean).join(' · ').slice(0, 160) || 'אין'})`;
/* Which model does which job. Everything that reads the students' work or decides points stays on the strongest
 * model; what writes a summary or suggests rules for her goes on the everyday one, which is faster and uses less
 * of her Claude plan. */
const TIER = { grade: 'complex', map: 'complex', cross: 'complex', fix: 'complex', compare: 'complex', reread: 'complex', feedback: 'complex',
  understand: 'complex', skill: 'complex', scorebox: 'default', transcribe: 'complex', why: 'default', path: 'default', rules: 'default', summary: 'default', student: 'default' };
const JOB_NAME = { grade: 'בדיקת שאלה', map: 'מציאת השאלות בדפים', fix: 'תיקון במחוון', compare: 'השוואה בין מבחנים',
  reread: 'מבט שני', feedback: 'משהו לא נכון', understand: 'קריאת המחוון', path: 'דרך הפתרון', rules: 'הצעת כללים',
  summary: 'סיכום מבחן', student: 'סיכום תלמיד', skill: 'עדכון הסקיל', scorebox: 'מציאת תיבת הציון', transcribe: 'קריאת מחוון PDF', why: 'הסבר להורדה', other: 'אחר' };
async function ask(prompt, images, signal, onTick, use = {}) {
  if (!A.sample) throw { code: 'no_sample' };
  const job = use.job || 'other', tier = TIER[job] || 'complex';
  const opts = { modelTier: tier, cache: false, signal };
  if (images?.length) opts.images = images;
  const t0 = Date.now(), iv = onTick ? setInterval(() => onTick(Math.round((Date.now() - t0) / 1000)), 1000) : null;
  let v, err = null;
  try { v = await A.sample.json(prompt, opts); }
  catch (e) { err = e; throw e; }
  finally { clearInterval(iv); countUse({ job, tier, eid: use.eid, prompt, images: images?.length || 0, out: err ? (err.text || '') : v, ms: Date.now() - t0, err }); }
  if (!v || typeof v !== 'object') throw { code: 'invalid_json' };
  return v;
}
/* ------------------------------------------------------------ how much Claude was used
 * Claude does not tell the page how many tokens a call took, so these are estimates from what the page sent and
 * got back: about 3 characters a token for the request, 2.5 for the answer (much of it Hebrew), and about 1,600
 * tokens an image (the platform sends each at about 1.2 megapixels). Thinking Claude does before it answers is
 * not counted: it uses her plan too, so the real use is higher. Totals per day, per job and per exam, in her
 * private space (usage/<day>). */
const IMG_TOK = 1600;
const estIn = (chars, images) => Math.ceil(chars / 3) + images * IMG_TOK;
const estOut = chars => Math.ceil(chars / 2.5);
let useQ = Promise.resolve();
function countUse({ job, tier, eid, prompt, images, out, ms, err }) {
  if (err?.code === 'no_sample' || !A.db || !A.root) return;
  const outChars = typeof out === 'string' ? out.length : JSON.stringify(out ?? '').length;
  const add = (o, k) => { const x = o[k] = o[k] || { n: 0, fail: 0, inTok: 0, outTok: 0, images: 0, ms: 0 };
    x.n++; if (err) x.fail++; x.inTok += estIn(String(prompt).length, images); x.outTok += estOut(outChars); x.images += images; x.ms += ms; return x; };
  const day = new Date().toLocaleDateString('sv'), p = path('usage', day);
  useQ = useQ.then(async () => {
    const d = (await getDoc(p)) || { day, jobs: {}, exams: {}, tiers: {} };
    delete d.id;
    add(d.jobs, job); add(d.tiers, tier); if (eid) add(d.exams, eid);
    await A.db.doc(p).set(d);
  }).catch(e => console.error('usage', e));
}
async function usageDays(n) {
  const from = new Date(Date.now() - (n - 1) * 864e5).toLocaleDateString('sv');
  return (await list(path('usage')).catch(() => [])).filter(d => d.day >= from).sort((a, b) => a.day < b.day ? -1 : 1);
}
function sumUse(days, key) {
  const t = {};
  for (const d of days) for (const [k, x] of Object.entries(d[key] || {})) {
    const y = t[k] = t[k] || { n: 0, fail: 0, inTok: 0, outTok: 0, images: 0, ms: 0 };
    for (const f in y) y[f] += +x[f] || 0;
  }
  return t;
}
const secs = n => n === 1 ? 'שנייה אחת' : n < 60 ? `${n} שניות` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')} דקות`;
const maxImages = () => Math.max(2, A.lim?.images?.maxCount || 20);
