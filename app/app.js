/* בודקת: the app. Screens, saved data, and the grading run.
 * Data lives in this teacher's private space (db: data/users/<her id>/app/...), page images in assets.
 * Claude calls go through `sample`, on her own Claude plan. */
(function () {
'use strict';
const G = window.Grader;
if (window.pdfjsLib && globalThis.pdfjsWorker) pdfjsLib.GlobalWorkerOptions.workerSrc = '';

/* ------------------------------------------------------------ small helpers */
const $ = id => document.getElementById(id);
const main = $('main');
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
const patch = (p, data) => write(p, () => A.db.doc(p).update(data));
const del = p => write(p, () => A.db.doc(p).delete());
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
async function ask(prompt, images, signal, onTick) {
  if (!A.sample) throw { code: 'no_sample' };
  const opts = { modelTier: 'complex', cache: false, signal };
  if (images?.length) opts.images = images;
  const t0 = Date.now(), iv = onTick ? setInterval(() => onTick(Math.round((Date.now() - t0) / 1000)), 1000) : null;
  let v;
  try { v = await A.sample.json(prompt, opts); } finally { clearInterval(iv); }
  if (!v || typeof v !== 'object') throw { code: 'invalid_json' };
  return v;
}
const secs = n => n === 1 ? 'שנייה אחת' : n < 60 ? `${n} שניות` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')} דקות`;
const maxImages = () => Math.max(2, A.lim?.images?.maxCount || 20);

/* ------------------------------------------------------------ routing */
const views = { exams: vExams, new: vNew, setup: vSetup, exam: vExam, paper: vPaper, table: vTable, rules: vRules, students: vStudents, student: vStudent };
// what each screen must undo when she leaves it; kept as a list, so a screen that loaded late cannot drop another's
const leaves = [];
const onLeave = f => leaves.push(f);
const leaveAll = () => { for (const f of leaves.splice(0)) { try { const r = f(); r?.catch?.(soft()); } catch (e) { soft()(e); } } };
let leaveWide = false, routeN = 0, shownN = 0;
async function route() {
  const my = ++routeN;
  leaveAll();
  if (leaveWide) { main.classList.remove('wide'); leaveWide = false; }
  const [name, ...args] = (location.hash.slice(1) || 'exams').split('-');
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.n === (name === 'rules' ? 'rules' : /^students?$/.test(name) ? 'students' : 'exams')));
  set(main, h('p', { class: 'empty' }, h('span', { class: 'spin' }), ' רגע, טוען…'));
  window.scrollTo(0, 0);
  if (!A.db) return;
  try { await (views[name] || vExams)(...args); }
  catch (e) { console.error(e); if (my === routeN) set(main, h('div', { class: 'msg err' }, 'משהו השתבש בטעינת המסך. אפשר לרענן את הדף.')); }
  // a slow screen she already left (the students list) finished after the one she is on, and drew over it (her report)
  if (my === routeN) shownN = my;
  else if (shownN === routeN) { shownN = 0; route(); }
}
window.addEventListener('hashchange', route);

/* ------------------------------------------------------------ screen: my exams */
async function vExams() {
  const exams = (await list(path('exams'))).sort((a, b) => (b.created || 0) - (a.created || 0));
  const counts = await Promise.all(exams.map(e => list(path('exams', e.id, 'students')).catch(soft([]))));
  const cards = exams.map((e, i) => {
    const st = counts[i], wait = st.filter(s => s.status === 'review').length, ok = st.filter(s => s.status === 'approved').length;
    const [cls, text, btn, to] = e.status !== 'ready' ? ['s-draft', 'צריך לאשר איך Claude הבין את המחוון', 'להמשיך', 'setup-' + e.id]
      : !st.length ? ['s-draft', 'עוד לא הועלו מבחנים', 'להעלות מבחנים', 'exam-' + e.id]
      : wait ? ['s-wait', `${wait} מבחנים מחכים לך`, 'לעבור על המבחנים', 'exam-' + e.id]
      : ok === st.length ? ['s-done', 'כל המבחנים אושרו', 'לטבלת הציונים', 'table-' + e.id]
      : ['s-wait', `${ok} מתוך ${st.length} אושרו`, 'להמשיך', 'exam-' + e.id];
    return h('div', { class: 'exam ' + cls },
      h('h3', {}, e.title || 'מבחן'), h('div', { class: 'meta' }, [/\d\s*יח/.test(e.cls || '') ? '' : unitsText(e.units), e.cls, heDate(e.date), st.length ? `${st.length} תלמידים` : ''].filter(Boolean).join(' · ')),
      h('div', { class: 'status' }, h('span', { class: 'dot' }), text),
      h('a', { class: 'btn', href: '#' + to }, btn));
  });
  set(main,
    h('div', { class: 'top' },
      h('div', {}, h('p', { class: 'hello' }, hello()[0] + ' ', h('span', { class: 'wave' }, hello()[1])), h('h1', {}, 'המבחנים שלך'), h('p', { class: 'lead' }, 'כל מבחן אומר לך מה השלב הבא. לחצי על הכפתור בכרטיס.')),
      h('a', { class: 'btn', href: '#new' }, '+ מבחן חדש')),
    cards.length ? h('div', { class: 'cards' }, cards)
      : h('div', { class: 'box', style: 'text-align:center' }, emptyArt(), h('h2', {}, 'עוד אין כאן מבחנים'), h('p', { class: 'lead' }, 'מתחילים ב„מבחן חדש”: מעלים את המחוון, Claude קורא אותו ומסביר איך הבין, ואחר כך מעלים את המבחנים הסרוקים.')),
    h('p', { class: 'small', id: 'usage' }));
  oldMathRules();
  if (A.assets) A.assets.list().then(r => { const mb = (r?.usage?.bytes ?? r?.usage?.usedBytes); if (mb != null && $('usage')) $('usage').textContent = `נפח תמונות שמור: ${Math.round(mb / 1048576)} MB`; }).catch(soft());
}

/* Her saved rules on how to write formulas in the notes (they piled up, one per correction) are replaced by one
 * rule in the skill: math inside the Hebrew sentence, as in Word. Offer once to turn the old ones off. */
const looksLikeMathStyle = t => /נוסח|משווא|וורד|word|אינטגרל|שבר|חזק|אינדקס|שורש|מונה|מכנה|עילי|תחתי|כתיב מתמטי|סימון מתמטי|שורה נפרדת|לרדת שורה|ירידת שורה|שורה חדשה|רווח|latex|\^|_|∫|√/i.test(t)
  && !/%|להוריד|מורידים|יורד|ניקוד|נקודות|ציון/.test(t);
async function oldMathRules() {
  if (localStorage.getItem('bodeket-mathrules2') === 'done') return;
  const rs = (await list(path('rules')).catch(soft([]))).filter(r => r.on !== false && looksLikeMathStyle(r.text || ''));
  if (!rs.length || !$('main') || !main.querySelector('.top')) return;
  const picks = rs.map(r => ({ r, on: true }));
  const box = h('div', { class: 'box', style: 'margin-bottom:18px' },
    h('h3', {}, 'כללים ישנים על כתיבת נוסחאות'),
    h('p', {}, `מצאתי ${rs.length === 1 ? 'כלל אחד' : rs.length + ' כללים'} שלך על איך לכתוב נוסחאות בהערות. מעכשיו יש במקומם כלל אחד: כל נוסחה כתובה כמו בוורד, בתוך המשפט בעברית, ועוברת שורה רק כשאין לה מקום. כדאי לכבות את הישנים, כדי שלא יסתרו אותו.`),
    h('details', {}, h('summary', { class: 'small' }, 'להציג אותם'),
      picks.map(x => h('label', { class: 'small', style: 'display:flex;gap:8px;align-items:flex-start;margin-top:8px' },
        h('input', { type: 'checkbox', checked: true, onchange: e => { x.on = e.target.checked; } }), h('span', {}, x.r.text)))),
    h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', { class: 'btn', onclick: async e => {
        e.target.disabled = true;
        for (const x of picks) if (x.on) await patch(path('rules', x.r.id), { on: false, oldMath: true });
        localStorage.setItem('bodeket-mathrules2', 'done'); box.remove(); toast('✓ הכללים הישנים כובו. אפשר להחזיר כל אחד מהם בעמוד „הכללים שלי”.');
      } }, 'לכבות אותם'),
      h('button', { class: 'lnk', onclick: () => { localStorage.setItem('bodeket-mathrules2', 'done'); box.remove(); } }, 'לא עכשיו')));
  main.querySelector('.top').after(box);
}

/* ------------------------------------------------------------ screen: new exam */
function vNew() {
  let file = null, examFile = null;
  const msg = h('div', { class: 'msg' });
  const fn2 = h('div', { class: 'fn' });
  const drop2 = h('label', { class: 'drop' },
    h('div', { class: 'big' }, 'השאלון'), h('div', {}, 'לא חובה: קובץ PDF או Word של המבחן עצמו, כמו שהתלמידים קיבלו'), fn2,
    h('input', { type: 'file', accept: '.pdf,.docx,image/*', onchange: e => { examFile = e.target.files[0]; fn2.textContent = examFile ? '✓ \u2068' + examFile.name + '\u2069' : ''; drop2.classList.toggle('has', !!examFile); } }));
  const fn = h('div', { class: 'fn' });
  const drop = h('label', { class: 'drop' },
    h('div', { class: 'big' }, 'המחוון'), h('div', {}, 'קובץ Word ‏(docx) עם הפתרון, החלוקה לסעיפים וההורדות'),
    h('div', { class: 'small' }, 'אין מחוון? בצ׳אט עם Claude מצרפים את השאלון וכותבים „תבנה מחוון לשאלון הזה”. Claude מכין קובץ Word, ואותו מעלים כאן.'), fn,
    h('input', { type: 'file', accept: '.docx,.txt,.md', onchange: e => { file = e.target.files[0]; fn.textContent = file ? '✓ \u2068' + file.name + '\u2069' : ''; drop.classList.toggle('has', !!file); go_.disabled = !file; } }));
  const title = h('input', { id: 'exName', placeholder: 'למשל: מתכונת 1' });
  const cls = h('input', { id: 'exClass', placeholder: 'למשל: קבוצת 5 יח׳ יא' });
  const units = unitsSelect('exUnits', A.lastUnits || '');
  const date = h('input', { id: 'exDate', type: 'date', value: today() });
  const go_ = h('button', { class: 'btn', disabled: true, onclick: start }, 'Claude, תקרא את המחוון');
  async function start() {
    if (!A.sample) { set(msg, 'אין חיבור ל־Claude בתצוגה הזו.'); msg.className = 'msg err'; return; }
    go_.disabled = true; msg.className = 'msg';
    const say = t => set(msg, h('span', { class: 'spin' }), ' Claude קורא את ' + (examFile ? 'המחוון והשאלון' : 'המחוון') + ' ובודק אותם. זה לוקח בערך דקה או שתיים. לא לסגור את החלון.', h('div', { class: 'small' }, t || ''));
    say();
    try {
      const text = /\.docx$/i.test(file.name) ? await G.docxText(file) : await file.text();
      if (text.length < 200) throw { mine: 'לא מצאתי טקסט בקובץ. האם זה המחוון?' };
      let examText = '', imgs = [];
      if (examFile) {
        if (/\.docx$/i.test(examFile.name)) examText = await G.docxText(examFile);
        else if (/pdf/i.test(examFile.type) || /\.pdf$/i.test(examFile.name)) await G.pdfEach(examFile, async c => { if (imgs.length < maxImages()) imgs.push(await G.claudeJpeg(c)); });
        else imgs.push(await G.claudeJpeg(await G.imagePage(examFile)));
      }
      const u = await ask(G.understandPrompt({ rubricText: text, rules: A.rules, examText, examImages: imgs.length }), imgs, undefined, n => say(`עברו ${secs(n)}`));
      const id = newId();
      await put(path('exams', id, 'files', 'rubric'), { text: text.slice(0, 240000) });
      A.lastUnits = units.value; put(path('settings', 'units'), { last: units.value }).catch(soft());
      await put(path('exams', id), { id, title: title.value.trim() || u.title || 'מבחן', cls: cls.value.trim(), units: units.value, date: date.value, created: Date.now(), status: 'setup', understanding: u, notes: [] });
      go('setup-' + id);
    } catch (e) {
      console.error(e); msg.className = 'msg err'; set(msg, e.mine || errText(e)); go_.disabled = false;
    }
  }
  set(main,
    h('div', { class: 'crumbs' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' ‹ מבחן חדש'),
    h('h1', {}, 'מבחן חדש'),
    h('p', { class: 'lead' }, 'ממלאים שם, בוחרים לאיזו רמה השאלון, ומעלים את המחוון. אם יש, מעלים גם את השאלון: כך Claude יודע בדיוק מה נשאל. Claude יקרא ויראה לך איך הבין, לפני שהוא בודק מבחן אחד.'),
    h('div', { class: 'row', style: 'margin-top:22px;gap:18px' },
      h('div', { class: 'field' }, h('label', { for: 'exName' }, 'שם המבחן'), title),
      h('div', { class: 'field' }, h('label', { for: 'exUnits' }, 'שאלון של'), units),
      h('div', { class: 'field' }, h('label', { for: 'exClass' }, 'קבוצה (לא חובה)'), cls),
      h('div', { class: 'field' }, h('label', { for: 'exDate' }, 'תאריך'), date)),
    h('div', { class: 'drops' }, drop, drop2),
    h('div', { class: 'row' }, go_), msg);
}

/* ------------------------------------------------------------ screen: what Claude understood */
async function vSetup(eid) {
  const ex = await getDoc(path('exams', eid));
  if (!ex) return go('exams');
  const u = ex.understanding || {};
  const qs = u.questions || [];
  // her earlier answers and corrections come back when she opens this screen again
  const prev = ex.setupNotes || [];
  const asks = (u.asks || []).map(a => {
    const n = prev.find(t => t.startsWith(a.text + ' ← ')), v = n ? n.slice(a.text.length + 3) : null, j = v == null ? 0 : (a.options || []).indexOf(v);
    return { ...a, pick: v == null ? 0 : j, other: v != null && j === -1 ? v : '' };
  });
  // the weighting of this exam: hers if she set it, else what Claude read in the rubric (she confirms it)
  const fromClaude = (u.tracks || []).filter(t => +t.questions > 0).map((t, i) => ({ id: 't' + (i + 1), name: t.name || '', n: +t.questions, pts: t.points && typeof t.points === 'object' ? t.points : null }));
  const sc0 = ex.scheme ? G.scheme(ex) : fromClaude.length ? { tracks: fromClaude, def: fromClaude[0].id } : G.scheme(ex);
  const scheme = { tracks: sc0.tracks.map(t => ({ ...t, pts: t.pts ? { ...t.pts } : null })), def: sc0.def };
  const fix = h('textarea', { placeholder: 'למשל: בשאלה 4 סעיף ב שווה 30% ולא 25%', value: prev.filter(t => t.startsWith('תיקון של המורה להבנת המחוון: ')).map(t => t.slice(29)).join('\n') });
  const opt = (on, label, small, click) => h('button', { class: 'opt' + (on ? ' on' : ''), onclick: click }, label, small ? h('small', {}, small) : null);
  const askBox = h('div');
  const drawAsks = () => set(askBox, asks.map((a, i) => h('div', { class: 'ask' }, h('p', {}, a.text),
    h('div', { class: 'opts' }, (a.options || []).map((o, j) => opt(a.pick === j, o, j === 0 ? 'ההצעה של Claude' : '', () => { a.pick = j; drawAsks(); })),
      opt(a.pick === -1, 'תשובה אחרת', '', () => { a.pick = -1; drawAsks(); })),
    a.pick === -1 ? h('input', { style: 'margin-top:10px;width:100%;min-height:44px', value: a.other, placeholder: 'כתבי כאן', oninput: e => a.other = e.target.value }) : null)));
  drawAsks();
  const trackBox = h('div');
  const qnums = qs.map(q => q.q);
  const drawTrack = () => {
    const many = scheme.tracks.length > 1;
    set(trackBox, scheme.tracks.map((t, i) => h('div', { class: 'tr' + (many && scheme.def === t.id ? ' def' : '') },
      h('div', { class: 'row' },
        h('label', {}, 'שם ', h('input', { value: t.name, placeholder: many ? 'למשל: מבחן בלבד' : 'למשל: מתכונת', style: 'width:150px', oninput: e => { t.name = e.target.value; } })),
        h('label', {}, 'כמה שאלות נספרות ', h('input', { type: 'number', min: 1, max: 12, step: 1, value: t.n, style: 'width:64px', onchange: e => { const n = Math.round(+e.target.value); if (n >= 1 && n <= 12) t.n = n; drawTrack(); } })),
        many ? h('button', { class: 'linkbtn', onclick: () => { scheme.tracks.splice(i, 1); if (!scheme.tracks.some(x => x.id === scheme.def)) scheme.def = scheme.tracks[0].id; drawTrack(); } }, 'הסרה') : null),
      h('div', { class: 'opts' },
        opt(!t.pts, 'ניקוד שווה', t.n === 3 ? 'כל שאלה ⅓ מהציון' : `${fmt(100 / t.n)} נקודות לכל שאלה`, () => { t.pts = null; drawTrack(); }),
        opt(!!t.pts, 'ניקוד לפי שאלה', 'כששאלות שוות ניקוד שונה', () => { t.pts = t.pts || Object.fromEntries(qnums.map(q => [q, +fmt(100 / t.n)])); drawTrack(); })),
      t.pts ? h('div', { class: 'row pts' }, qnums.map(q => h('label', {}, `שאלה ${q} `, h('input', { type: 'number', min: 0, max: 100, step: 0.5, value: t.pts[q] ?? '', style: 'width:64px', oninput: e => { t.pts[q] = +e.target.value || 0; } })))) : null,
      many ? h('label', { class: 'small' }, h('input', { type: 'radio', name: 'deftrack', checked: scheme.def === t.id, onchange: () => { scheme.def = t.id; drawTrack(); } }), ' רוב התלמידים במסלול הזה') : null)),
      h('div', { class: 'row' }, h('button', { class: 'btn sec', onclick: () => { scheme.tracks.push({ id: 't' + Date.now().toString(36), name: '', n: 3, pts: null }); drawTrack(); } }, '+ עוד מסלול (למשל מבחן בלבד)')));
  };
  drawTrack();
  const msg = h('div', { class: 'msg' });
  const repMsg = h('div');
  const repIn = h('input', { type: 'file', accept: '.docx,.txt,.md', style: 'display:none', onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (!A.sample) { set(repMsg, h('div', { class: 'msg err' }, 'אין חיבור ל־Claude בתצוגה הזו.')); return; }
    const say = t => set(repMsg, h('div', { class: 'msg' }, h('span', { class: 'spin' }), ' Claude קורא את המחוון החדש. זה לוקח דקה או שתיים. לא לסגור את החלון.', h('div', { class: 'small' }, t || '')));
    say();
    try {
      const text = /\.docx$/i.test(f.name) ? await G.docxText(f) : await f.text();
      if (text.length < 200) throw { mine: 'לא מצאתי טקסט בקובץ. האם זה המחוון?' };
      const nu = await ask(G.understandPrompt({ rubricText: text, rules: A.rules, examText: '', examImages: 0 }), [], undefined, n => say(`עברו ${secs(n)}`));
      await put(path('exams', eid, 'files', 'rubric'), { text: text.slice(0, 240000) });
      const keep = (ex.setupNotes || []).filter(t => t.startsWith('תיקון של המורה להבנת המחוון: '));   // her corrections stay; she sees them and can delete them
      await patch(path('exams', eid), { understanding: nu, status: 'setup', setupNotes: keep, rubricName: f.name, rubricAt: Date.now() });
      route();
    } catch (err) { console.error(err); set(repMsg, h('div', { class: 'msg err' }, err.mine || errText(err))); }
  } });
  const replaceBox = h('div', { class: 'box', style: 'margin-top:18px' }, h('h3', {}, 'המחוון השתנה?'),
    h('p', { class: 'small' }, 'בוחרים את קובץ המחוון החדש, ו־Claude קורא אותו מחדש. מבחנים שכבר נבדקו לא משתנים. כדי לבדוק אחד מהם לפי המחוון החדש: במסך התלמיד, עוד אפשרויות ← בדיקה מחדש מההתחלה.'),
    h('button', { class: 'btn sec', onclick: () => repIn.click() }, 'החלפת קובץ המחוון'), repIn, repMsg);
  async function done() {
    const notes = asks.map(a => `${a.text} ← ${a.pick === -1 ? a.other : (a.options || [])[a.pick]}`).filter(t => !/← ?$/.test(t));
    if (fix.value.trim()) notes.push('תיקון של המורה להבנת המחוון: ' + fix.value.trim());
    const sc = { tracks: scheme.tracks.map(t => ({ ...t, name: (t.name || '').trim(), pts: t.pts ? Object.fromEntries(Object.entries(t.pts).filter(([, v]) => +v > 0)) : null })), def: scheme.def };
    sc.tracks.forEach(t => { if (t.pts && !Object.keys(t.pts).length) t.pts = null; });
    await patch(path('exams', eid), { status: 'ready', scheme: sc, track: sc.def, setupNotes: notes });
    go('exam-' + eid);
  }
  set(main,
    h('div', { class: 'crumbs' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' ‹ ', ex.title),
    h('h1', {}, 'כך Claude הבין את המחוון'),
    h('p', { class: 'lead' }, 'עברי על זה בקצרה. אם משהו לא נכון, כתבי למטה. Claude יבדוק לפי מה שתאשרי.'),
    h('div', { class: 'grid2', style: 'margin-top:26px' },
      h('div', {},
        h('div', { class: 'box scroll' }, h('table', { class: 'stack' },
          h('thead', {}, h('tr', {}, h('th', {}, 'שאלה'), h('th', {}, 'נושא'), h('th', {}, 'סעיפים ומשקל'), h('th', {}, 'תשובות סופיות'))),
          h('tbody', {}, qs.map(q => h('tr', {},
            h('td', {}, h('b', {}, q.q), ' ', q.ok === false || (q.sum && Math.abs(q.sum - 100) > 0.5) ? h('span', { class: 'warn' }, '⚠') : h('span', { class: 'ok' }, '✓')),
            h('td', {}, q.topic || '', q.statement ? h('details', {}, h('summary', { class: 'small' }, 'השאלה'), h('div', { class: 'small' }, q.statement)) : null, q.note ? h('div', { class: 'small warn' }, q.note) : null),
            h('td', {}, h('div', { class: 'parts' }, (q.parts || []).map(p => h('span', {}, `${p.part}: `, h('b', { class: 'ltr' }, fmt(p.weight) + '%'))))),
            h('td', {}, h('span', { class: 'ltr' }, q.answers || ''))))))),
        (u.checks || []).length ? h('div', { class: 'box' }, h('h3', {}, 'מה Claude בדק'), h('ul', {}, u.checks.map(c => h('li', {}, c)))) : null),
      h('div', {},
        h('div', { class: 'box tracks' }, h('h3', {}, 'איך מחושב הציון במבחן הזה?'),
          h('p', { class: 'small' }, ex.scheme ? 'כך הגדרת. אפשר לשנות.' : 'זה מה ש־Claude הבין מהמחוון. בדקי ותקני: כמה שאלות נספרות והאם כולן שוות.'),
          trackBox,
          h('p', { class: 'small' }, 'אם יש כמה מסלולים, כל תלמיד מחושב לפי המסלול שמתאים למספר השאלות שענה עליהן. כשלא ברור, תתבקשי לבחור. ענה על יותר שאלות מהנדרש: בבגרות נספרות הראשונות לפי סדר הכתיבה, ובמבחן שלך תתבקשי לבחור (הראשונות או הטובות ביותר). תלמיד עם הקלה: במסך הבדיקה שלו לוחצים „הקלה…”.')),
        asks.length ? h('div', { class: 'box' }, h('h3', {}, 'שאלות של Claude אלייך'), askBox) : null,
        h('div', { class: 'box' }, h('h3', {}, 'משהו לא נכון? (לא חובה)'), fix),
        h('div', { class: 'row', style: 'margin-top:18px' }, h('button', { class: 'btn', onclick: done }, 'הכל נכון, אפשר להתחיל')), msg, replaceBox)));
}

/* ------------------------------------------------------------ the grading run (lives across screens) */
const R = { eid: null, running: false, ctl: null, now: '', paused: '', onChange: null, left: 0, resumeAt: 0, timer: null, tries: 0 };
/* the usage limit: wait, then go on by itself (every 20 minutes, for up to 8 hours), while this window stays open */
const RETRY_MIN = 20, RETRY_MAX = 24;
function waitAndResume() {
  clearTimeout(R.timer);
  if (R.tries >= RETRY_MAX) { R.resumeAt = 0; R.paused = 'ניסיתי להמשיך לבד כל 20 דקות במשך 8 שעות, והמגבלה עוד לא נגמרה. אפשר ללחוץ על „המשך בדיקה” מאוחר יותר.'; keepAwake(false); tick(); return; }
  R.tries++; R.resumeAt = Date.now() + RETRY_MIN * 60e3;
  R.timer = setTimeout(() => { R.resumeAt = 0; if (!R.running && R.eid) (R.again || (() => run(R.eid, R.left, true)))(); }, RETRY_MIN * 60e3);
  keepAwake(true);
}
/* the call to Claude was cut off (the computer slept, the connection dropped; three reports at once): not a failure.
 * What was done is kept; try again once by itself after half a minute. */
const CUT = 'החיבור ל־Claude נקטע באמצע (למשל כשהמחשב נכנס לשינה). מה שנעשה עד עכשיו נשמר.';
function retryCut() {
  if (R.cutTries >= 1 || !R.again) return false;
  R.cutTries = (R.cutTries || 0) + 1; R.resumeAt = 0;
  clearTimeout(R.timer); R.timer = setTimeout(() => { R.timer = null; R.again?.(); }, 30e3);
  R.paused = CUT + ' ממשיך לבד בעוד חצי דקה…'; return true;
}
function cancelResume() { clearTimeout(R.timer); R.timer = null; R.resumeAt = 0; R.tries = 0; keepAwake(R.running); tick(); }
/* ask the computer not to dim or sleep while grading or waiting; works while the window is in front */
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock && document.visibilityState === 'visible') { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (R.running || R.resumeAt)) keepAwake(true); });
const tick = () => R.onChange?.();
async function activeRules() { return (await list(path('rules')).catch(soft([]))).filter(r => r.on !== false).sort((a, b) => (a.created || 0) - (b.created || 0)).map(r => r.text); }

async function mapPaper(stu, pages, ex) {
  const n = maxImages(), out = { pages: [], questions: [], notes: '' };
  for (let s = 0; s < pages.length; s += n) {
    const nums = pages.slice(s, s + n).map((_, i) => s + i + 1);
    const imgs = await Promise.all(nums.map(p => G.claudeJpeg(pages[p - 1])));
    const part = pages.length > n ? `\nNOTE: this paper has ${pages.length} pages and you see only pages ${nums[0]} to ${nums.at(-1)} now. In "notes" never say that a question is missing or unanswered: it may be on the other pages.` : '';
    const m = await ask(G.mapPrompt({ pages: nums, questions: ex.understanding?.questions || [] }) + part, imgs, R.ctl.signal);
    out.pages.push(...(m.pages || []));
    for (const q of m.questions || []) {
      const have = out.questions.find(x => x.q === q.q);
      if (have) have.pages.push(...q.pages.filter(p => !have.pages.includes(p))); else out.questions.push({ q: q.q, pages: [...q.pages] });
    }
    if (m.notes) out.notes += (out.notes ? ' ' : '') + m.notes;
  }
  if (pages.length > n) out.notes = out.notes.split(/(?<=[.!?])\s+/).filter(x => !/לא נמצא|לא נמצאו|אין תשוב|לא ענ|חסר/.test(x)).join(' ');
  return out;
}
async function gradeStudent(ex, rubric, stu, rules) {
  const sp = path('exams', ex.id, 'students', stu.id);
  await patch(sp, { status: 'running', error: '' });
  let pages = await Promise.all(stu.pages.map(pageCanvas));
  let map = stu.map;
  if (!map) {
    R.now = `${stu.name}: מזהה איזו שאלה בכל דף`; tick();
    map = await mapPaper(stu, pages, ex);
    const turned = stu.pages.map((p, i) => { const r = map.pages.find(x => x.page === i + 1)?.rotate || 0; return r ? { ...p, rotate: ((p.rotate || 0) + r) % 360 } : p; });
    if (turned.some((p, i) => p !== stu.pages[i])) { stu.pages = turned; pages = await Promise.all(turned.map(pageCanvas)); }
    await patch(sp, { map, pages: stu.pages });
  }
  const results = { ...(stu.results || {}) }, skipped = [];
  const gp = G.grade(stu.results || {}, stu, ex);
  const qs = (map.questions || []).filter(q => q.pages?.length);
  for (const [k, q] of qs.entries()) {
    if (results[q.q]) continue;
    const rub = G.rubricSection(rubric, q.q);
    if (!rub.section) { skipped.push(q.q); continue; }
    R.now = `${stu.name}: שאלה ${q.q} (${k + 1} מתוך ${qs.length})`; R.frac = k / qs.length; tick();
    const pgs = q.pages.filter(p => pages[p - 1]);
    const bands = pgs.length * 2 <= maxImages() ? 2 : 1;
    const vs = [];
    for (const p of pgs) for (const v of await G.views(pages[p - 1], bands)) vs.push({ ...v, page: p });
    const used = vs.slice(0, maxImages());
    const statement = (ex.understanding?.questions || []).find(x => x.q === q.q)?.statement;
    const res = await ask(G.prompt({ q: q.q, points: gp.points(q.q), rules: G.rulesFor(A.rules, topicOf(ex, q.q)), rubric: rub, views: used, studentLabel: 'תלמיד/ה', sessionRules: rules, examNotes: [...(ex.setupNotes || []), ...(ex.notes || [])], statement }), used.map(v => v.blob), R.ctl.signal,
      n => { R.now = `${stu.name}: שאלה ${q.q} (${k + 1} מתוך ${qs.length}) · ${secs(n)}`; R.onNow?.(); });
    if (!Array.isArray(res.parts)) throw { code: 'invalid_json' };
    G.toPage(res, used, pgs); G.snapAll(res, n => pages[n - 1]);
    res.q = q.q; res.firstPage = pgs[0];
    res.pending = (res.pending || []).map(d => { const c = { ...d }; delete c.chosen; delete c.by; return c; });   // decisions are hers to make
    G.tidy(res, n => pageH(pages[n - 1]));
    results[q.q] = res;
    await patch(sp, { results });
  }
  await patch(sp, { status: 'review', gradedAt: Date.now(), skipped });
}
async function run(eid, limit, auto) {
  if (R.running) return;
  clearTimeout(R.timer); R.timer = null; R.resumeAt = 0;
  if (!auto) { R.tries = 0; R.cutTries = 0; }
  Object.assign(R, { eid, running: true, paused: '', now: auto ? 'ממשיך לבד אחרי ההפסקה…' : 'מתחיל…', ctl: new AbortController(), left: limit, job: 'grade' }); tick();
  R.again = () => run(eid, R.left, true);
  keepAwake(true);
  let limited = false;
  try {
    const ex = await getDoc(path('exams', eid));
    const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
    const rules = await activeRules();
    while (R.running && limit-- > 0) {
      const st = (await list(path('exams', eid, 'students'))).sort((a, b) => (a.order || 0) - (b.order || 0));
      const next = st.find(s => s.status === 'running') || st.find(s => s.status === 'new');
      if (!next) break;
      try { await gradeStudent(ex, rubric, next, rules); R.left = limit; R.tries = 0; }
      catch (e) {
        console.error(e);
        const sp = path('exams', eid, 'students', next.id);
        if (e?.code === 'rate_limited' || e?.code === 'cancelled' || e?.name === 'AbortError' || R.ctl.signal.aborted) {
          await patch(sp, { status: 'new' });               // what was graded stays; it continues from here
          R.paused = R.ctl.signal.aborted ? 'הבדיקה נעצרה. אפשר להמשיך מתי שתרצי.' : e?.code === 'cancelled' ? CUT + ' אפשר להמשיך מאותו מקום.' : errText(e);
          if (e?.code === 'cancelled' && !R.ctl.signal.aborted) retryCut();
          if (e?.code === 'rate_limited' && !R.ctl.signal.aborted) { limited = true; R.left = limit + 1; }   // this paper was not finished
          break;
        }
        await patch(sp, { status: 'error', error: errText(e) });
        if (e?.code === 'not_granted' || e?.code === 'no_sample') { R.paused = errText(e); break; }
      }
      tick();
    }
  } finally {
    R.running = false; R.now = '';
    if (limited && R.autoOn !== false) waitAndResume(); else keepAwake(false);
    tick();
  }
}
/* ------------------------------------------------------------ the second look at the whole class
 * Findings live on each student (stu.findings) and show beside the page in the review screen, like the
 * yellow decisions. A paper with an open finding goes back to "מחכה לך". */
const stepOfR = (r, m) => r.parts?.find(p => p.part === m.part)?.steps?.[m.step ?? 0] || null;
const markFp = m => m && { part: m.part, step: m.step ?? 0, kind: m.kind, amount: m.amount ?? null, fix: m.fix || '' };
const findMark = (r, fp) => fp ? (r.marks || []).findIndex(m => m.part === fp.part && (m.step ?? 0) === fp.step && m.kind === fp.kind && (m.amount ?? null) === fp.amount && (m.fix || '') === fp.fix) : -1;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function changeText(f) {
  const c = f.change; if (!c) return '';
  if (c.type === 'amount') return c.from != null ? `להוריד ${fmt(c.amount)}% במקום ${fmt(c.from)}%` : `להוריד ${fmt(c.amount)}%`;
  if (c.type === 'remove') return c.from ? `לבטל את ההורדה של ${fmt(c.from)}%` : 'למחוק את הסימון';
  if (c.type === 'add') return `להוסיף הורדה של ${fmt(c.amount)}%${c.fix ? ` (${c.fix})` : ''}`;
  if (c.type === 'score') return `לתת לשלב ${fmt(c.score)}% במקום ${fmt(c.from ?? 0)}%`;
  return '';
}
/* the change a finding suggests, applied to one result. false = the paper changed since: she decides by hand */
function applyFinding(r, f) {
  const c = f.change; if (!c) return false;
  if (c.type === 'amount' || c.type === 'remove') {
    const i = findMark(r, c.fp); if (i < 0) return false;
    const m = r.marks[i], s = stepOfR(r, m);
    if (c.type === 'amount') {
      if (s) s.score = clamp((+s.score || 0) + (+m.amount || 0) - (+c.amount || 0), 0, +s.weight || 0);
      m.amount = +c.amount || 0;
    } else {
      if (m.kind === 'deduct' && s) s.score = Math.min(+s.weight || 0, (+s.score || 0) + (+m.amount || 0));
      r.marks.splice(i, 1);
    }
    return true;
  }
  const p = r.parts?.find(x => x.part === f.part), s = p?.steps?.[c.step ?? 0]; if (!s) return false;
  const why = f.why || f.what || '';
  if (c.type === 'score') {
    // a score set by the second look shows on the page like any other change: a mark and its reason (her report: 7 points gone, nothing to see)
    const before = +s.score || 0, after = clamp(+c.score || 0, 0, +s.weight || 0); s.score = after;
    if (before > after) G.markFor(r, f.part, c.step ?? 0, before - after, why, { fromCheck: true });
    else if (after > before) {         // points back: the marks that took them shrink, from this step first
      let give = after - before;
      const ms = (r.marks || []).filter(m => m.part === f.part && m.kind === 'deduct').sort((a, b) => ((b.step ?? 0) === (c.step ?? 0)) - ((a.step ?? 0) === (c.step ?? 0)));
      for (const m of ms) { if (give <= 0) break; const t = Math.min(give, +m.amount || 0); m.amount = (+m.amount || 0) - t; give -= t; if (!m.amount) { m.kind = 'note'; delete m.amount; } }
      if (why) s.why = why;
    }
    return true;
  }
  if (c.type === 'add') {
    const take = Math.min(+c.amount || 0, +s.score || 0); s.score = (+s.score || 0) - take;
    const m = G.markFor(r, f.part, c.step ?? 0, take, why, { fromCheck: true, fix: c.fix || '', fixDir: /[\u0590-\u05FF]/.test(c.fix || '') ? 'rtl' : 'ltr' });
    if (m && c.box) { m.box = c.box; if (c.page) m.page = c.page; }
    return true;
  }
  return false;
}
/* Claude sometimes returns a changed mark without its place (an unclear mark that became a note): such a mark
 * would not be drawn at all. Give it the place of the mark it replaces, or of its part. Pixel form, before toPage. */
function healPositions(res, previous, used, markIndex) {
  const prevMarks = previous?.marks || [];
  const partAt = part => (res.parts || []).find(p => p.part === part && p.img != null) || (previous?.parts || []).find(p => p.part === part && p.img != null);
  (res.marks || []).forEach((m, i) => {
    if (!m || m.img != null || (m.page != null && Array.isArray(m.box))) return;
    const twin = (i === markIndex ? prevMarks[markIndex] : null) || prevMarks.find(o => o.part === m.part && o.kind === m.kind && o.img != null && (!m.box || o.box?.[0] === m.box[0])) || prevMarks[i];
    if (twin?.img != null) { m.img = twin.img; if (!Array.isArray(m.box)) m.box = twin.box; delete m.page; return; }
    const p = partAt(m.part), v = p ? used[(+p.img || 1) - 1] : used[0]; if (!v) return;
    m.img = p?.img ?? 1; delete m.page;
    if (!Array.isArray(m.box)) { const y = +p?.y || v.h * 0.2; m.box = [v.w * 0.42, y - 18, v.w * 0.72, y + 18].map(Math.round); }
  });
  for (const n of res.pageNotes || []) if (n && n.img == null && n.page == null) { const p = (res.parts || [])[0]; n.img = p?.img ?? 1; if (n.y == null) n.y = p?.y ?? 100; }
  if (res.total && res.total.img == null && res.total.page == null && previous?.total) Object.assign(res.total, { img: previous.total.img, box: res.total.box || previous.total.box });
  return res;
}
/* her own words while reviewing, for the comparison */
const teacherWords = sts => sts.flatMap(s => (s.feedback || []).map(f => f.comment)).filter(Boolean).slice(-40);
async function viewsFor(stu, pages, q, res) {
  const qmap = (stu.map?.questions || []).find(x => x.q === q);
  const pgs = (qmap?.pages || [...new Set((res?.parts || []).map(p => p.page))]).filter(p => pages[p - 1]);
  const bands = pgs.length * 2 <= maxImages() ? 2 : 1, vs = [];
  for (const p of pgs) for (const v of await G.views(pages[p - 1], bands)) vs.push({ ...v, page: p });
  return { pgs, used: vs.slice(0, maxImages()) };
}
function classNotes(sts, q, except) {
  const lines = [];
  for (const s of sts) if (s.id !== except) for (const m of s.results?.[q]?.marks || []) {
    if (m.kind !== 'deduct' && !m.edited) continue;
    const st = stepOfR(s.results[q], m);
    lines.push(`part ${m.part}${st?.name ? ' (' + st.name + ')' : ''}: ${m.kind === 'deduct' ? '−' + fmt(m.amount) + '%' : m.kind}${m.fix ? ' · ' + m.fix : ''}${st?.read ? ' · student wrote: ' + String(st.read).slice(0, 80) : ''}${m.edited ? ' · SET BY THE TEACHER' : ''}`);
  }
  for (const s of sts) if (s.id !== except) for (const d of s.results?.[q]?.pending || []) if (d.chosen != null && d.by === 'her') lines.push(`part ${d.part}: decision "${d.text}" → the teacher chose "${d.options?.[d.chosen]?.label}"`);
  return [...new Set(lines)].slice(0, 120).join('\n');
}
async function addFindings(eid, sid, list_, source) {
  const sp = path('exams', eid, 'students', sid), stu = await getDoc(sp); if (!stu) return 0;
  const old = (stu.findings || []);
  const fresh = list_.filter(f => !old.some(o => o.state === 'open' && o.q === f.q && o.part === f.part && o.what === f.what))
    .map(f => ({ id: newId(), source, state: 'open', at: Date.now(), ...f }));
  if (!fresh.length) return 0;
  await patch(sp, { findings: [...old, ...fresh] });
  return fresh.length;
}
/* mode: 'compare' (all questions, text only) or 'reread' (each paper again; who = 'flagged' | 'all') */
async function runCheck(eid, mode, who, auto) {
  if (R.running) return;
  clearTimeout(R.timer); R.timer = null; R.resumeAt = 0; if (!auto) { R.tries = 0; R.cutTries = 0; }
  Object.assign(R, { eid, running: true, paused: '', now: auto ? 'ממשיך לבד אחרי ההפסקה…' : 'מתחיל…', ctl: new AbortController(), job: mode });
  R.again = () => runCheck(eid, mode, who, true);
  tick(); keepAwake(true);
  let limited = false;
  const ex = await getDoc(path('exams', eid));
  const runId = auto && ex.check?.mode === mode && ex.check?.running ? ex.check.id : newId();
  const prog = auto && ex.check?.id === runId ? ex.check : { id: runId, mode, who, running: true, done: [], found: 0, started: Date.now() };
  const save_ = () => patch(path('exams', eid), { check: prog });
  try {
    const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
    const rules = await activeRules(), notes = [...(ex.setupNotes || []), ...(ex.notes || [])];
    let sts = (await list(path('exams', eid, 'students'))).filter(s => s.results && (s.status === 'review' || s.status === 'approved')).sort((a, b) => (a.order || 0) - (b.order || 0));
    const qs = [...new Set(sts.flatMap(s => Object.keys(s.results).map(Number)))].sort((a, b) => a - b);
    const statementOf = q => (ex.understanding?.questions || []).find(x => x.q === q)?.statement;
    if (!auto) {   // a new run replaces the open findings of the same kind
      for (const s of sts) if ((s.findings || []).some(f => f.state === 'open' && f.source === mode)) await patch(path('exams', eid, 'students', s.id), { findings: s.findings.filter(f => !(f.state === 'open' && f.source === mode)) });
      sts = (await list(path('exams', eid, 'students'))).filter(s => s.results && (s.status === 'review' || s.status === 'approved')).sort((a, b) => (a.order || 0) - (b.order || 0));
      await save_();
    }
    if (mode === 'compare') {
      for (const [k, q] of qs.entries()) {
        if (!R.running) break;
        if (prog.done.includes(q)) continue;
        const have = sts.filter(s => s.results[q]?.parts);
        if (have.length < 2) { prog.done.push(q); continue; }   // one paper: nothing to compare it with
        const label = new Map(have.map((s, i) => [`S${i + 1}`, s]));
        for (let b = 0; b < have.length; b += 25) {            // a big class goes in parts
          R.now = `משווה את שאלה ${q} בין ${have.length} תלמידים (${k + 1} מתוך ${qs.length})`; tick();
          const batch = [...label.entries()].slice(b, b + 25);
          const out = await ask(G.comparePrompt({ q, rules: G.rulesFor(A.rules, topicOf(ex, q)), rubric: G.rubricSection(rubric, q), sessionRules: rules, examNotes: notes, statement: statementOf(q), teacher: teacherWords(sts),
            students: batch.map(([l, s]) => ({ label: l, approved: s.status === 'approved', result: G.compact(s.results[q]) })) }), [], R.ctl.signal,
            n => { R.now = `משווה את שאלה ${q} בין ${have.length} תלמידים (${k + 1} מתוך ${qs.length}) · ${secs(n)}`; R.onNow?.(); });
          const by = new Map();
          for (const f of out?.findings || []) {
            const s = label.get(String(f.paper || '').trim()); if (!s || !f.what) continue;
            const r = s.results[q], c = f.change && typeof f.change === 'object' ? { ...f.change } : null;
            if (c && (c.type === 'amount' || c.type === 'remove')) { const m = r.marks?.[+c.mark]; if (!m) continue; c.fp = markFp(m); c.from = m.kind === 'deduct' ? m.amount : null; c.page = m.page; }
            if (c && (c.type === 'score' || c.type === 'add')) { const st = r.parts?.find(p => p.part === f.part)?.steps?.[c.step ?? 0]; if (!st) continue; c.from = st.score; }
            const item = { q, part: f.part || '', kind: f.kind || '', what: f.what, why: f.why || '', sure: f.sure || '', change: c };
            by.set(s.id, [...(by.get(s.id) || []), item]);
          }
          for (const [sid, fs] of by) prog.found += await addFindings(eid, sid, fs, 'compare');
        }
        prog.done.push(q); await save_();
      }
    } else {
      const targets = who === 'all' ? sts : sts.filter(s => (s.findings || []).some(f => f.state === 'open'));
      for (const [k, s0] of targets.entries()) {
        if (!R.running) break;
        const s = await getDoc(path('exams', eid, 'students', s0.id)); if (!s?.results) continue;
        let pages = null;
        for (const q of Object.keys(s.results).map(Number).sort((a, b) => a - b)) {
          const key = `${s.id}:${q}`; if (prog.done.includes(key) || !R.running) continue;
          const res = s.results[q]; if (!res?.parts) continue;
          R.now = `קורא שוב: ${s.name}, שאלה ${q} (${k + 1} מתוך ${targets.length})`; tick();
          pages = pages || await Promise.all(s.pages.map(pageCanvas));
          const { pgs, used } = await viewsFor(s, pages, q, res); if (!used.length) { prog.done.push(key); continue; }
          const previous = G.toPixels(res, used);
          const out = await ask(G.rereadPrompt({ q, points: G.grade(s.results, s, ex).points(q), rules: G.rulesFor(A.rules, topicOf(ex, q)), rubric: G.rubricSection(rubric, q), views: used, studentLabel: 'תלמיד/ה',
            sessionRules: rules, examNotes: notes, statement: statementOf(q), previous, classNotes: classNotes(sts, q, s.id) }), used.map(v => v.blob), R.ctl.signal,
            n => { R.now = `קורא שוב: ${s.name}, שאלה ${q} (${k + 1} מתוך ${targets.length}) · ${secs(n)}`; R.onNow?.(); });
          const items = [];
          for (const f of out?.findings || []) {
            if (!f?.what) continue;
            const c = f.change && typeof f.change === 'object' ? { ...f.change } : null;
            if (c && (c.type === 'amount' || c.type === 'remove')) { const m = res.marks?.[+c.mark]; if (!m) continue; c.fp = markFp(m); c.from = m.kind === 'deduct' ? m.amount : null; c.page = m.page; }
            if (c && c.type === 'add') { const fake = { marks: [{ img: c.img, box: c.box }] }; if (c.img != null) { G.toPage(fake, used, pgs); c.page = fake.marks[0].page; c.box = fake.marks[0].box; } delete c.img; }
            if (c && (c.type === 'score' || c.type === 'add')) { const st = res.parts?.find(p => p.part === f.part)?.steps?.[c.step ?? 0]; if (!st) continue; c.from = st.score; }
            items.push({ q, part: f.part || '', kind: f.kind || '', what: f.what, why: f.why || '', sure: f.sure || '', change: c });
          }
          prog.found += await addFindings(eid, s.id, items, 'reread');
          prog.done.push(key); await save_();
        }
      }
    }
    if (R.running) { prog.running = false; prog.finished = Date.now(); await save_(); }
  } catch (e) {
    console.error(e);
    if (e?.code === 'rate_limited' && !R.ctl.signal.aborted) { limited = true; R.paused = errText(e); }
    else if (R.ctl.signal.aborted || e?.name === 'AbortError') R.paused = 'הבדיקה החוזרת נעצרה. אפשר להמשיך מתי שתרצי.';
    else if (e?.code === 'cancelled') { R.paused = CUT + ' אפשר להמשיך מאיפה שנעצרה.'; retryCut(); }
    else R.paused = 'הבדיקה החוזרת לא הצליחה: ' + errText(e);
  } finally {
    R.running = false; R.now = '';
    if (limited && R.autoOn !== false) waitAndResume(); else keepAwake(false);
    tick();
  }
}
function stop() { if (R.running) { R.running = false; R.ctl?.abort(); } cancelResume(); }

/* what a paper's grade hides: changed after she approved it, points lost with no mark on the page */
function paperFlags(s, ex) {
  const out = [];
  if (!s?.results || (s.status !== 'review' && s.status !== 'approved')) return out;
  const g = G.grade(s.results, s, ex).round;
  if (s.status === 'approved' && s.approvedGrade != null && g !== s.approvedGrade) out.push(`שונה אחרי האישור (היה ${s.approvedGrade})`);
  const um = Object.values(s.results).reduce((a, r) => a + (r?.parts ? G.unmarked(r).reduce((x, u) => x + u.gap, 0) : 0), 0);
  if (um) out.push(`${fmt(um)}% ירדו בלי סימון על הדף`);
  return out;
}
/* ------------------------------------------------------------ screen: one exam */
const ST = {
  new: ['', 'עוד לא נבדק'], running: ['run', 'נבדק עכשיו…'], review: ['wait', 'מחכה לך'],
  approved: ['done', 'אושר'], error: ['bad', 'לא הצליח'], uploading: ['run', 'עולה…'],
};
async function vExam(eid) {
  const ex = await getDoc(path('exams', eid));
  if (!ex) return go('exams');
  if (ex.status !== 'ready') return go('setup-' + eid);
  let st = [];
  const fixesBox = h('div');
  const missBox = h('div'), listBox = h('div', { class: 'students' }), progBox = h('div', { class: 'prog' }), upMsg = h('div', { class: 'msg' });
  const grade = s => G.grade(s.results, s, ex).round;
  async function refresh() {
    st = (await list(path('exams', eid, 'students'))).sort((a, b) => (a.order || 0) - (b.order || 0));
    Object.assign(ex, await getDoc(path('exams', eid)) || {});
    const y0 = scrollY; draw(); if (Math.abs(scrollY - y0) > 2) scrollTo(0, y0);
    if (!fixesBox.contains(document.activeElement)) set(fixesBox, rubricFixes(ex, eid, st, refresh));
    const people = await list(path('people')).catch(soft([])), has = new Set(st.map(s => s.pid));
    const miss = ex.units ? people.filter(p => p.active !== false && p.units === ex.units && !has.has(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'he')) : [];
    set(missBox, !ex.units ? h('div', { class: 'msg warn', style: 'margin-top:14px' }, 'לאיזו רמה השאלון הזה? כך בודקת יודעת אילו תלמידים צריכים להיות כאן. ',
        ['5', '4', '3'].map(u => h('button', { class: 'btn sec', style: 'margin-inline-start:6px', onclick: async () => { await patch(path('exams', eid), { units: u }); for (const s of st) { const pr = people.find(x => x.id === s.pid); if (pr && !pr.units) await patch(path('people', pr.id), { units: u, unitsLog: [{ units: u, date: today() }] }); } refresh(); } }, unitsText(u))))
      : miss.length && st.length ? h('p', { class: 'small miss' }, `עוד לא הועלו מבחנים של ${miss.length === 1 ? 'תלמיד אחד' : miss.length + ' תלמידים'} מהקבוצה של ${unitsText(ex.units)}: `,
        miss.map((p, i) => [i ? ', ' : '', h('a', { href: '#student-' + p.id }, p.name)]), '. אם מישהו לא נבחן, אפשר להתעלם.') : null);
  }
  function draw() {
    set(listBox, st.map(s => {
      const [c, t] = ST[s.status] || ST.new, g = (s.status === 'review' || s.status === 'approved') ? grade(s) : null;
      const nf = (s.findings || []).filter(f => f.state === 'open').length;
      const fl = paperFlags(s, ex);
      return h('button', { class: 'stu ' + c, onclick: () => go(`paper-${eid}-${s.id}`) }, h('span', {}, s.name), h('span', {}, t + (g != null ? ` · ${g}` : '') + (nf ? ` · ${nf === 1 ? 'דבר אחד' : nf + ' דברים'} לבדיקה חוזרת` : '') + (fl.length ? ' · ⚠ ' + fl.join(' · ') : '')));
    }));
    const done = st.filter(s => s.status === 'review' || s.status === 'approved').length, ok = st.filter(s => s.status === 'approved').length;
    const left = st.filter(s => s.status === 'new' || s.status === 'running').length;
    const mine = R.eid === eid;
    const kids = [h('h2', {}, 'בדיקה'),
      h('div', {}, `${st.length} מבחנים · ${done} נבדקו · ${ok} אישרת`),
      h('div', { class: 'track' }, (() => { const pc = st.length ? Math.min(done + (R.running && mine && st.some(s => s.status === 'running') ? R.frac || 0 : 0), st.length) / st.length * 100 : 0; return h('i', { class: pc <= 0 ? 'zero' : pc >= 100 ? 'full' : '', style: `width:${pc}%` }); })())];
    if (R.running && mine) kids.push(h('p', {}, h('span', { class: 'spin' }), ' ', h('span', { id: 'nowLine' }, R.now)), h('button', { class: 'btn sec', onclick: stop }, 'עצירה'),
      h('p', { class: 'small' }, 'אפשר לעבור על מבחנים שכבר נבדקו בזמן שהבדיקה רצה. אם סוגרים את החלון, הבדיקה נעצרת, ומה שנבדק נשמר.'));
    else if (R.running) kids.push(h('p', {}, 'עכשיו נבדק מבחן אחר. אפשר להתחיל כאן כשהוא יסתיים.'));
    else if (!st.length) kids.push(h('p', { class: 'small' }, 'קודם מעלים את המבחנים הסרוקים, למטה.'));
    else if (left) {
      const pilot = done === 0;
      if (pilot) kids.push(h('p', {}, 'נתחיל בשני מבחנים בלבד. תעברי עליהם ותתקני מה שצריך. ההערות שלך ייכנסו לבדיקה של כל השאר.'));
      else if (ok < Math.min(2, done)) kids.push(h('p', {}, 'כדאי קודם לעבור על המבחנים שנבדקו ולתקן, כדי ש־Claude ילמד מההערות שלך.'));
      if (!(R.resumeAt && mine)) kids.push(h('div', { class: 'row' }, pilot
        ? h('button', { class: 'btn', onclick: () => run(eid, 2) }, 'בדיקת 2 מבחנים ראשונים')
        : h('button', { class: 'btn' + (ok < Math.min(2, done) ? ' sec' : ''), onclick: () => { R.autoOn = true; run(eid, 1e9); } }, R.paused && mine ? `המשך בדיקה (${left})` : `בדיקת כל השאר (${left})`)));
    } else { if (ok === st.length && st.length && !ex.learned) learnFrom(ex); } if (!R.running && !left && st.length) kids.push(ok === st.length
      ? h('div', { class: 'party' }, h('span', { class: 'stamp', 'aria-hidden': 'true' }, 'A+'), h('div', {}, h('b', {}, 'כל המבחנים אושרו. כל הכבוד! 🎉'), h('div', { class: 'small' }, 'אפשר להעתיק את הציונים למשוב ולהוריד את המבחנים המתוקנים.')))
      : h('p', { class: 'ok' }, 'כל המבחנים נבדקו.'), h('div', { class: 'row', style: 'margin-top:12px' }, h('a', { class: 'btn blue', href: '#table-' + eid }, 'לטבלת הציונים')));
    // the second look, once the class is graded
    const gradedN = st.filter(s => s.results && (s.status === 'review' || s.status === 'approved')).length;
    if (!left && gradedN >= 2 && !(R.running && mine)) {
      const flagged = st.filter(s => (s.findings || []).some(f => f.state === 'open'));
      const openN = flagged.reduce((a, s) => a + s.findings.filter(f => f.state === 'open').length, 0);
      const ck = ex.check, names = { compare: 'ההשוואה', reread: 'הקריאה החוזרת' };
      const unfinished = ck?.running && (!R.running);
      kids.push(h('div', { class: 'recheck' },
        h('h3', {}, 'בדיקה חוזרת: לוודא שלא התפספס כלום'),
        h('p', {}, 'אחרי שכל המבחנים נבדקו, אפשר לבקש מ־Claude לעבור עליהם שוב ולחפש טעויות בבדיקה.'),
        h('p', {}, 'Claude ', h('b', {}, 'לא משנה שום ציון לבד'), '. כשהוא מוצא משהו, הוא משאיר לך הודעה כתומה ליד הדף במבחן, ואת מחליטה: לתקן או להשאיר. ברשימת התלמידים כתוב אצל מי יש מה לבדוק. מבחן שכבר אישרת נשאר מאושר.'),
        unfinished ? h('div', { class: 'pause' }, `${names[ck.mode] || 'הבדיקה החוזרת'} נעצרה באמצע. `, h('button', { class: 'lnk', onclick: () => runCheck(eid, ck.mode, ck.who, true) }, 'להמשיך מאיפה שנעצרה')) : null,
        ck?.finished && !ck.running ? h('p', { class: 'ok' }, ck.found ? `✓ ${names[ck.mode]} הסתיימה (${new Date(ck.finished).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}), ונמצאו ${ck.found} דברים לבדוק.` : `✓ ${names[ck.mode]} הסתיימה, ולא נמצא שום דבר חריג.`) : null,
        openN ? h('p', {}, h('b', {}, `${openN === 1 ? 'מחכה לך דבר אחד לבדוק' : `מחכים לך ${openN} דברים לבדוק`}, ${flagged.length === 1 ? 'אצל תלמיד אחד' : `אצל ${flagged.length} תלמידים`}. `), h('a', { href: `#paper-${eid}-${flagged[0].id}` }, flagged.length === 1 ? 'לפתוח את המבחן ←' : 'להתחיל מהתלמיד הראשון ←')) : null,
        h('div', { class: 'step2' },
          h('h4', {}, 'שלב 1: להשוות בין המבחנים'),
          h('p', { class: 'small' }, 'Claude בודק שעל אותה טעות כל התלמידים קיבלו אותה הורדה. למשל: אם תלמיד אחד קיבל ‎−5%‎ ותלמיד אחר ‎−3%‎ על אותה טעות בדיוק. ', h('b', {}, 'זה לוקח כמה דקות, ולא מבזבז הרבה מהמנוי.')),
          h('button', { class: 'btn blue', onclick: () => runCheck(eid, 'compare') }, 'להשוות בין המבחנים')),
        h('div', { class: 'step2' },
          h('h4', {}, 'שלב 2: לקרוא שוב את המבחנים (לא חובה)'),
          h('p', { class: 'small' }, 'Claude קורא שוב את מה שהתלמידים כתבו, ומחפש טעויות שפספס בפעם הראשונה. ', h('b', {}, 'זה לוקח הרבה זמן ומשתמש בהרבה מהמנוי'), ', כמו הבדיקה הראשונה. כדאי להשאיר את זה לערב או ללילה: אם המנוי נגמר באמצע, Claude ממשיך לבד כשהוא מתחדש.'),
          h('div', { class: 'row' },
            flagged.length ? h('button', { class: 'btn sec', onclick: () => runCheck(eid, 'reread', 'flagged') }, flagged.length === 1 ? 'לקרוא שוב רק את המבחן שנמצא בו משהו' : `לקרוא שוב רק את ${flagged.length} המבחנים שנמצא בהם משהו`) : null,
            h('button', { class: 'btn sec', onclick: () => runCheck(eid, 'reread', 'all') }, `לקרוא שוב את כל ${gradedN} המבחנים`)))));
    }
    if (R.paused && mine && !R.running) kids.push(h('div', { class: 'pause' }, R.resumeAt ? 'הגעת למגבלת השימוש של Claude לעכשיו. כל מה שנבדק נשמר.' : R.paused));
    if (R.resumeAt && mine && !R.running) {
      const hm = new Date(R.resumeAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
      kids.push(h('div', { class: 'autowait' },
        h('p', {}, h('b', {}, `אמשיך לבד בשעה ${hm}`), ', ואם המגבלה עוד לא נגמרה, אנסה שוב כל 20 דקות (עד 8 שעות).'),
        h('p', { class: 'small' }, 'כדי שזה יעבוד: להשאיר את החלון הזה פתוח, ושהמחשב לא ייכנס לשינה (מחשב נייד: מחובר לחשמל, בלי לסגור את המכסה).'),
        h('div', { class: 'row' }, h('button', { class: 'btn sec', onclick: () => R.again ? R.again() : run(eid, R.left || 1e9) }, 'לנסות עכשיו'),
          h('button', { class: 'lnk', onclick: () => { R.autoOn = false; cancelResume(); } }, 'לא להמשיך לבד'))));
    }
    set(progBox, kids);
  }
  // which student is each file? exact names go straight in; anything unsure is shown to her first
  async function upload(files) {
    if (!A.assets) { upMsg.className = 'msg err'; set(upMsg, 'אין אפשרות לשמור קבצים בתצוגה הזו.'); return; }
    const fs = [...files].filter(f => /pdf|image/.test(f.type) || /\.(pdf|jpe?g|png)$/i.test(f.name));
    if (!fs.length) return;
    await syncPeople();
    const people = await list(path('people')).catch(soft([]));
    const plan = fs.map(f => { const m = matchPerson(f.name, people); return { f, name: niceName(f.name), m, pid: m?.sure ? m.p.id : m ? m.p.id : 'new' }; });
    const had = new Set(st.map(s => s.pid).filter(Boolean));
    const doubt = x => !x.m?.sure || (x.pid !== 'new' && x.pid !== 'skip' && (had.has(x.pid) || (ex.units && unitsOf(people, x.pid) && unitsOf(people, x.pid) !== ex.units)));
    if (!people.length || !plan.some(doubt)) return send(plan, people);
    upMsg.className = '';
    const rows = plan.map(x => {
      const note = h('div', { class: 'small' });
      const opts = [['new', `תלמיד חדש: ${x.name}`], ['skip', 'לא להעלות את הקובץ הזה'],
        ...rankPeople(x.f.name, people).map(p => [p.id, p.name + (p.units && p.units !== ex.units ? ` (${unitsText(p.units)})` : '') + (p.active === false ? ' · לא בקבוצה' : '')])];
      const sel = h('select', { 'aria-label': 'של מי הקובץ ' + x.f.name, onchange: () => { x.pid = sel.value; say(); } }, opts.map(([v, t]) => h('option', { value: v, selected: v === x.pid }, t)));
      function say() {
        const u = unitsOf(people, x.pid);
        set(note, x.pid === 'new' ? (x.m ? '' : 'לא מצאתי תלמיד בשם הזה. ייפתח פרופיל חדש.')
          : x.pid === 'skip' ? ''
          : had.has(x.pid) ? '⚠ כבר יש לתלמיד הזה מבחן כאן. אם זו סריקה חדשה של אותו מבחן, סמני כאן למטה „להחליף”. אחרת עדיף לא להעלות שוב.'
          : ex.units && u && u !== ex.units ? `⚠ בפרופיל רשום ${unitsText(u)}, והשאלון הזה של ${unitsText(ex.units)}. אם עבר רמה, אפשר לעדכן בפרופיל שלו.`
          : !x.m?.sure && x.pid === x.m?.p.id ? 'השם לא זהה בדיוק. כדאי לוודא שזה התלמיד הנכון.' : '');
        row.classList.toggle('doubt', !!note.textContent);
        rpl.hidden = !had.has(x.pid); if (rpl.hidden) { x.replace = false; rpl.firstChild.checked = false; }
      }
      const rpl = h('label', { class: 'small rpl' }, h('input', { type: 'checkbox', onchange: e => { x.replace = e.target.checked; } }), ' להחליף את הסריקה הקודמת בקובץ הזה (המבחן ייבדק מחדש)');
      const row = h('div', { class: 'mrow' }, h('span', { class: 'fname' }, '📄 \u2068' + x.f.name + '\u2069'), h('span', { 'aria-hidden': 'true' }, '←'), sel, note, rpl);
      say(); return row;
    });
    set(upMsg, h('div', { class: 'match' },
      h('h3', {}, 'של מי כל מבחן?'),
      h('p', { class: 'small' }, 'בדקתי את שמות הקבצים מול רשימת התלמידים. מה שמסומן בכתום כדאי לבדוק. אפשר לשנות בכל שורה.'),
      rows,
      h('div', { class: 'row', style: 'margin-top:14px' },
        h('button', { class: 'btn', onclick: () => send(plan, people) }, 'להעלות'),
        h('button', { class: 'lnk', onclick: () => set(upMsg) }, 'ביטול'))));
  }
  async function send(plan, people) {
    const fs = plan.filter(x => x.pid !== 'skip');
    let order = st.reduce((m, s) => Math.max(m, s.order || 0), 0);
    upMsg.className = 'msg';
    for (const [k, x] of fs.entries()) {
      const f = x.f, id = newId(), sp = path('exams', eid, 'students', id);
      let pid = x.pid, name = x.name;
      if (pid === 'new') pid = await newPerson({ name, units: ex.units || '' });
      else name = people.find(p => p.id === pid)?.name || name;
      try {
        const say = (i, n) => set(upMsg, h('span', { class: 'spin' }), ` מעלה ${k + 1} מתוך ${fs.length}: ${name}, דף ${i}${n ? ' מתוך ' + n : ''}`);
        const old = x.replace && st.find(s => s.pid === pid);
        if (old) await replaceScan(path('exams', eid, 'students', old.id), old, f, say);
        else await put(sp, { id, name, pid, order: ++order, created: Date.now(), status: 'new', pages: await scanPages(f, say), results: {} });
      } catch (e) {
        console.error(e);
        upMsg.className = 'msg err'; set(upMsg, `לא הצלחתי להעלות את ${f.name}. ${e?.code === 'quota_exceeded' ? 'נגמר המקום לשמירת תמונות.' : 'אולי הקובץ פגום?'}`);
        return refresh();
      }
      await refresh();
    }
    set(upMsg, `✓ הועלו ${fs.length} מבחנים.`);
  }
  const drop = h('label', { class: 'drop', ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); upload(e.dataTransfer.files); } },
    h('div', { class: 'big' }, 'מבחנים סרוקים'), h('div', {}, `קובץ PDF אחד לכל תלמיד, בשם התלמיד.${ex.units ? ` רק תלמידים של ${unitsText(ex.units)}.` : ''}`),
    h('div', { class: 'small' }, 'אפשר לבחור כמה קבצים ביחד, או לגרור אותם לכאן.'),
    h('input', { type: 'file', multiple: true, accept: '.pdf,image/*', onchange: e => upload(e.target.files) }));
  set(main,
    h('div', { class: 'crumbs' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' ‹ ', ex.title),
    h('div', { class: 'top' }, h('div', {}, h('h1', {}, ex.title), h('p', { class: 'lead' }, [/\d\s*יח/.test(ex.cls || '') ? '' : unitsText(ex.units), ex.cls, heDate(ex.date), G.scheme(ex).tracks.map(t => t.name || G.trackText(t)).join(' או ')].filter(Boolean).join(' · '))),
      h('div', { class: 'row' }, h('a', { class: 'btn sec', href: '#setup-' + eid }, 'המחוון'), h('a', { class: 'btn sec', href: '#table-' + eid }, 'טבלת ציונים'))),
    progBox, h('div', { class: 'drops' }, drop), upMsg,
    h('h2', { style: 'margin:26px 0 12px' }, 'התלמידים'), listBox, missBox,
    fixesBox,
    h('div', { style: 'margin-top:40px' }, sure('מחיקת המבחן כולו (כולל הדפים הסרוקים)', async () => {
      stop(); const all = await list(path('exams', eid, 'students'));
      for (const s of all) { if (A.assets) for (const p of s.pages || []) await A.assets.delete(p.asset).catch(soft()); await del(path('exams', eid, 'students', s.id)); }
      await del(path('exams', eid, 'files', 'rubric')); await del(path('exams', eid)); go('exams');
    })));
  R.onChange = refresh; R.onNow = () => { const e = $('nowLine'); if (e) e.textContent = R.now; };
  onLeave(() => { R.onChange = null; R.onNow = null; });
  await refresh();
}

/* ------------------------------------------------------------ a correction to this exam's rubric */
// Not a rule for every exam (that goes to "my rules"): a wrong weight, an answer that is also right, a clarification.
// It is kept with the exam, every paper graded from now on follows it, and she can apply it to papers already graded.
const pageHeightOf = s => n => { const pg = s.pages?.[n - 1]; if (!pg?.w) return 1414; const r = (pg.rotate || 0) % 180 ? pg.w / pg.h : pg.h / pg.w; return 1000 * r; };
function rubricFixes(ex, eid, st, refresh) {
  const again = () => { document.activeElement?.blur?.(); refresh(); };
  const qs = (ex.understanding?.questions || []).map(x => x.q);
  const notes = ex.notes || [];
  const graded = q => st.filter(s => (s.status === 'review' || s.status === 'approved') && (q == null ? Object.values(s.results || {}).some(r => r?.parts) : s.results?.[q]?.parts));
  const run = ex.fixRun;
  const out = h('div');
  const qSel = h('select', { id: 'fixQ', 'aria-label': 'על איזו שאלה' }, h('option', { value: '' }, 'כל המבחן'), qs.map(q => h('option', { value: q }, 'שאלה ' + q)));
  const ta = h('textarea', { id: 'fixText', 'aria-label': 'התיקון', placeholder: 'למשל: בשאלה 4 סעיף ב שווה 30% ולא 25%. או: בשאלה 2ג גם התשובה 81 נכונה.' });
  async function save() {
    const text = ta.value.trim(); if (!text) { ta.focus(); return; }
    const q = qSel.value ? +qSel.value : null, line = (q ? `שאלה ${q}: ` : '') + text;
    ex.notes = [...notes, line]; await patch(path('exams', eid), { notes: ex.notes });
    const n = graded(q).length;
    if (!n) { toast('✓ נשמר. כל מבחן שייבדק מעכשיו ייבדק לפי התיקון.'); again(); return; }
    set(out, h('div', { class: 'msg' }, h('p', {}, '✓ נשמר. כל מבחן שייבדק מעכשיו ייבדק לפי התיקון.'),
      h('p', {}, h('b', {}, `${n === 1 ? 'מבחן אחד כבר נבדק' : n + ' מבחנים כבר נבדקו'}. לתקן גם ${n === 1 ? 'אותו' : 'אותם'}?`)),
      h('p', { class: 'small' }, 'Claude עובר על איך שכל מבחן נבדק (בלי לקרוא שוב את הדפים) ומתקן רק את מה שהתיקון משנה. זה מהיר ולוקח מעט מהמנוי. אחר כך תראי מה השתנה אצל כל תלמיד, ואפשר להחזיר.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => apply(line, q) }, 'כן, לתקן גם אותם'),
        h('button', { class: 'btn sec', onclick: again }, 'לא, רק מבחנים שייבדקו מעכשיו'))));
  }
  async function apply(text, q, resume) {
    if (R.running && R.eid === eid) { toast('אפשר לתקן מבחנים שכבר נבדקו אחרי שהבדיקה נעצרת או מסתיימת.'); return; }
    if (!A.sample) { toast('אין חיבור ל־Claude בתצוגה הזו.'); return; }
    const r = resume || { text, q, todo: graded(q).flatMap(s => (q ? [q] : Object.keys(s.results || {}).map(Number).filter(k => s.results[k]?.parts)).map(k => [s.id, k])), log: [], at: Date.now() };
    r.total = r.total || r.todo.length;
    ex.fixRun = r; await patch(path('exams', eid), { fixRun: r });
    const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
    const rules = await activeRules(), examNotes = [...(ex.setupNotes || []), ...(ex.notes || [])];
    while (r.todo.length) {
      const [sid, k] = r.todo[0], sp = path('exams', eid, 'students', sid), s = await getDoc(sp);
      const res = s?.results?.[k];
      set(out, h('p', {}, h('span', { class: 'spin' }), ` מתקן ${r.total - r.todo.length + 1} מתוך ${r.total}: ${s?.name || ''}, שאלה ${k}…`));
      if (res?.parts) {
        let o;
        try {
          o = await ask(G.fixPrompt({ q: k, rules: G.rulesFor(A.rules, topicOf(ex, k)), rubric: G.rubricSection(rubric, k), sessionRules: rules, examNotes,
            statement: (ex.understanding?.questions || []).find(x => x.q === k)?.statement, previous: res, correction: r.text }), []);
        } catch (e) {
          console.error(e); await patch(path('exams', eid), { fixRun: r });
          set(out, h('div', { class: 'msg warn' }, e?.code === 'rate_limited' ? 'הגעת למגבלת השימוש של Claude לעכשיו. מה שתוקן נשמר. אפשר להמשיך מאוחר יותר.' : errText(e),
            h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'btn', onclick: () => apply(null, null, r) }, 'להמשיך לתקן'))));
          return;
        }
        if (o?.changed && Array.isArray(o.result?.parts)) {
          const nr = o.result; nr.q = k; nr.firstPage = res.firstPage; nr.marks = nr.marks || [];
          G.keepHerDecisions(res, nr); G.syncMarks(nr);
          G.tidy(nr, pageHeightOf(s));
          const from = G.score(res).pct, to = G.score(nr).pct, gFrom = G.grade(s.results, s, ex).round;
          s.results[k] = nr; const gTo = G.grade(s.results, s, ex).round;
          await patch(sp, { results: s.results, fixUndo: { ...(s.fixUndo || {}), [r.at + '-' + k]: res } });
          r.log.push({ sid, name: s.name, q: k, from, to, gFrom, gTo, why: String(o.answer || ''), key: r.at + '-' + k });
        } else if (o?.look) r.log.push({ sid, name: s.name, q: k, look: true, why: String(o.answer || '') });
      }
      r.todo.shift(); await patch(path('exams', eid), { fixRun: r });
    }
    ex.fixRun = r; again();
  }
  async function putBack(e) {
    const sp = path('exams', eid, 'students', e.sid), s = await getDoc(sp), old = s?.fixUndo?.[e.key];
    if (!old) return;
    s.results[e.q] = old; const u = { ...s.fixUndo }; delete u[e.key];
    await patch(sp, { results: s.results, fixUndo: u });
    e.back = true; await patch(path('exams', eid), { fixRun: run }); again();
  }
  const changed = run ? run.log.filter(e => !e.look) : [], looks = run ? run.log.filter(e => e.look) : [];
  return h('details', { class: 'box fixes', style: 'margin-top:28px', open: !!run },
    h('summary', {}, h('b', {}, 'תיקון או הבהרה במחוון'), notes.length ? h('span', { class: 'small' }, ` · ${notes.length === 1 ? 'תיקון אחד' : notes.length + ' תיקונים'}`) : null),
    h('p', { class: 'small' }, 'משהו במחוון של המבחן הזה לא נכון או לא ברור? למשל ניקוד של סעיף, עוד תשובה שנכונה, או דרך פתרון שמקבלת ניקוד מלא. זה חל רק על המבחן הזה. כלל לכל המבחנים מוסיפים ב„הכללים שלי”.'),
    notes.length ? h('ul', { class: 'fixlist' }, notes.map((n, i) => h('li', {}, n, ' ', sure('מחיקה', async () => { ex.notes = notes.filter((_, j) => j !== i); await patch(path('exams', eid), { notes: ex.notes }); again(); })))) : null,
    h('div', { class: 'row', style: 'align-items:flex-start;margin-top:10px' }, h('div', { class: 'field' }, h('label', { for: 'fixQ' }, 'על איזו שאלה'), qSel), h('div', { class: 'field', style: 'flex:1' }, h('label', { for: 'fixText' }, 'התיקון'), ta)),
    h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'btn', onclick: save }, 'שמירת התיקון')),
    out,
    run && run.todo?.length && !(R.running && R.eid === eid) ? h('div', { class: 'msg warn' }, `התיקון „${run.text}” הוחל על ${run.total - run.todo.length} מתוך ${run.total}. `,
      h('button', { class: 'btn', onclick: () => apply(null, null, run) }, 'להמשיך לתקן')) : null,
    run && !run.todo?.length ? h('div', { class: 'fixdone' }, h('h3', {}, `התיקון „${run.text}”`),
      changed.length ? h('ul', {}, changed.map(e => h('li', {}, h('a', { href: `#paper-${eid}-${e.sid}` }, e.name), `, שאלה ${e.q}: `, e.from === e.to ? `${fmt(e.to)}%, הציון לא השתנה` : h('b', {}, `מ־${fmt(e.from)}% ל־${fmt(e.to)}%`),
        e.gFrom !== e.gTo ? ` (ציון מ־${e.gFrom} ל־${e.gTo})` : '', e.why ? h('div', { class: 'small' }, e.why) : null,
        e.back ? h('span', { class: 'small' }, ' · הוחזר כמו שהיה') : h('button', { class: 'lnk', onclick: () => putBack(e) }, 'להחזיר כמו שהיה'))))
        : h('p', {}, 'לא היה צריך לשנות אף מבחן.'),
      looks.length ? h('div', { class: 'msg warn' }, h('p', {}, 'כאן Claude צריך לראות את הדף כדי להחליט. פתחי את המבחן וכתבי הערה ל־Claude על השאלה:'),
        h('ul', {}, looks.map(e => h('li', {}, h('a', { href: `#paper-${eid}-${e.sid}` }, e.name), `, שאלה ${e.q}`, e.why ? ': ' + e.why : '')))) : null,
      h('button', { class: 'lnk', onclick: async () => { await patch(path('exams', eid), { fixRun: null }); again(); } }, 'לסגור את הסיכום')) : null);
}

/* ------------------------------------------------------------ screen: one paper (review and fix) */
async function vPaper(eid, sid) {
  const ex = await getDoc(path('exams', eid));
  const sp = path('exams', eid, 'students', sid);
  const stu = await getDoc(sp);
  if (!ex || !stu) return go('exam-' + eid);
  const all = (await list(path('exams', eid, 'students'))).sort((a, b) => (a.order || 0) - (b.order || 0));
  const idx = all.findIndex(s => s.id === sid), many = all.length > 1;   // around in a circle: after the last comes the first (her report)
  const prev = many ? all[(idx - 1 + all.length) % all.length] : null, next = many ? all[(idx + 1) % all.length] : null;
  const crumbs = h('div', { class: 'crumbs' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' ‹ ', h('a', { href: '#exam-' + eid }, ex.title), ' ‹ ', stu.name,
    stu.pid ? h('a', { class: 'toprof', href: '#student-' + stu.pid }, 'כל המבחנים של התלמיד ←') : null);
  const nav = h('div', { class: 'row' },
    prev ? h('a', { class: 'btn sec', href: `#paper-${eid}-${prev.id}`, title: idx === 0 ? 'מעבר לאחרון ברשימה' : '' }, '→ הקודם') : null,
    next ? h('a', { class: 'btn sec', href: `#paper-${eid}-${next.id}`, title: idx === all.length - 1 ? 'חזרה לראשון ברשימה' : '' }, 'הבא ←') : null);
  const nameIn = h('input', { value: stu.name, class: 'namein', 'aria-label': 'שם התלמיד', onchange: e => renamePaper(e.target) });
  // a corrected name: the paper goes to the student with that name, or to a new student (her report)
  async function renamePaper(inp) {
    let n = inp.value.trim(); if (!n || n === stu.name) { inp.value = stu.name; return; }
    const people = await list(path('people')).catch(soft([]));
    const same = people.find(p => norm(p.name) === norm(n) && p.id !== stu.pid);
    const mine = stu.pid ? (await papersOf(stu.pid).catch(soft([]))).filter(x => !(x.ex.id === eid && x.s.id === sid)) : [];
    let pid = stu.pid, msg;
    if (same) { pid = same.id; msg = `✓ המבחן עבר לפרופיל של ${same.name}`; inp.value = n = same.name; }
    else if (stu.pid && !mine.length && people.some(p => p.id === stu.pid)) { await patch(path('people', stu.pid), { name: n }); msg = '✓ השם עודכן, גם בפרופיל'; }
    else { pid = await newPerson({ name: n, units: ex.units || '' }); msg = `✓ נפתח פרופיל חדש: ${n}`; }
    const twice = same && all.some(s => s.id !== sid && s.pid === same.id);
    Object.assign(stu, { name: n, pid }); await patch(sp, { name: n, pid });
    const a = crumbs.querySelector('.toprof'); if (a) a.href = '#student-' + pid;
    crumbs.childNodes[4].textContent = n;
    toast(twice ? '⚠ לתלמיד הזה כבר יש מבחן אחר כאן. אם זה אותו מבחן, אפשר למחוק אחד מהם.' : msg);
  }
  function rescan() {
    const msg = h('div', { class: 'small' });
    const inp = h('input', { type: 'file', accept: '.pdf,image/*', hidden: true, onchange: async e => {
      const f = e.target.files[0]; if (!f) return;
      try { await replaceScan(sp, stu, f, (i, n) => set(msg, h('span', { class: 'spin' }), ` מעלה דף ${i}${n ? ' מתוך ' + n : ''}`)); go('exam-' + eid); }
      catch (err) { console.error(err); msg.className = 'msg err'; set(msg, `לא הצלחתי להעלות את ${f.name}. ${err?.code === 'quota_exceeded' ? 'נגמר המקום לשמירת תמונות.' : 'אולי הקובץ פגום?'}`); }
    } });
    return h('span', {}, sure('החלפת הסריקה בקובץ אחר', async () => { inp.click(); const b = inp.previousSibling; setTimeout(() => { b.disabled = false; b.classList.remove('busy'); b.textContent = 'החלפת הסריקה בקובץ אחר'; }, 300); }, 'sec'), inp, msg);
  }
  function dangerZone() {
    return h('details', { class: 'more' }, h('summary', { class: 'small' }, 'עוד אפשרויות לתלמיד הזה'),
      h('div', { class: 'row', style: 'margin-top:10px' },
        sure('בדיקה מחדש מההתחלה', async () => { const { id, name, pid, order, created, pages } = stu; await put(sp, { id, name, pid: pid || '', order, created, pages: pages.map(p => ({ ...p, rotate: 0 })), status: 'new', results: {} }); go('exam-' + eid); }),
        A.assets ? rescan() : null,
        sure('מחיקת המבחן הזה', async () => { if (A.assets) for (const p of stu.pages || []) await A.assets.delete(p.asset).catch(soft()); await del(sp); go('exam-' + eid); })));
  }

  if (stu.status !== 'review' && stu.status !== 'approved') {
    const [, t] = ST[stu.status] || ST.new;
    set(main, crumbs, h('div', { class: 'top' }, nameIn, nav),
      h('div', { class: 'box' }, h('h2', {}, t), stu.error ? h('p', {}, stu.error) : null,
        h('p', { class: 'lead' }, stu.status === 'error' ? 'אפשר לנסות שוב: המבחן יחזור לתור הבדיקה.' : 'המבחן יופיע כאן כשהבדיקה שלו תסתיים.'),
        h('div', { class: 'row' }, stu.status === 'error' ? h('button', { class: 'btn', onclick: async () => { await patch(sp, { status: 'new', error: '' }); go('exam-' + eid); } }, 'לנסות שוב') : null,
          h('a', { class: 'btn sec', href: '#exam-' + eid }, 'חזרה למבחן'))),
      pageThumbs(stu), dangerZone());
    return;
  }

  /* ---------------- state ---------------- */
  const results = stu.results || {};                       // a private copy (getDoc clones), safe to edit
  const pages = await Promise.all(stu.pages.map(pageCanvas));
  // papers graded before G.tidy existed (or by an odd answer): put every mark on its real step and on its page
  if (Object.values(results).map(r => G.tidy(r, n => pageH(pages[n - 1]))).some(Boolean)) patch(sp, { results });
  const S = { sel: null, adding: false, undo: [], onUndo: [], saveT: null, lay: {}, draft: {}, reopen: {}, answers: {}, busy: {}, whys: new Set(), findSaved: JSON.stringify(stu.findings || []) };
  const qList = () => Object.values(results).filter(r => r && r.parts).sort((a, b) => a.q - b.q);
  const drafts = new Set((stu.map?.pages || []).filter(p => p.draft).map(p => p.page));
  const onPage = (r, n) => (r.marks || []).some(m => m.page === n) || (r.parts || []).some(p => p.page === n) || r.total?.page === n || (r.pageNotes || []).some(x => x.page === n) || r.firstPage === n;
  const pagesFor = n => qList().filter(r => onPage(r, n));
  const gradeNow = () => G.grade(results, stu, ex);
  const firstUsed = () => { for (let i = 1; i <= pages.length; i++) if (pagesFor(i).length) return i; return 1; };
  const header = () => { const g = gradeNow(); return { title: g.round != null ? `ציון: ${g.round}` : 'ציון: לבחירת המורה', lines: qList().map(r => `שאלה ${r.q}: ${fmt(G.score(r).pct)}%` + (g.extra.includes(r.q) ? ' (לא נספרת)' : '')) }; };
  const markOf = key => { if (!key) return null; const [q, i] = key.split(':'); const r = results[q]; return r?.marks?.[+i] ? { r, m: r.marks[+i], i: +i, key } : null; };
  const stepOf = (r, m) => { const p = r.parts.find(p => p.part === m.part); return p ? p.steps[m.step ?? 0] : null; };
  const partPage = (r, part) => r.parts.find(p => p.part === part)?.page || r.firstPage;
  const kinds = { deduct: 'הורדה', ok: 'סעיף נכון', note: 'הערה בלי הורדה', unclear: 'כתב לא ברור' };

  function snapshot(why) { if (why) S.whys.add(why); S.undo.push(JSON.stringify({ results, track: stu.track || null, acc: stu.acc || null, extra: stu.extra || null, findings: stu.findings || [] })); if (S.undo.length > 50) S.undo.shift(); }
  function save() { clearTimeout(S.saveT); S.saveT = setTimeout(flush, 500); }
  /* every change to the grade is written down: when, why, what moved (her report: 7 points gone and no way to find where) */
  const partGots = () => { const o = {}; for (const r of qList()) for (const p of G.score(r).parts) o[`${r.q}|${p.part}`] = p.got; return o; };
  S.base = { parts: partGots(), grade: gradeNow().round ?? null };
  function logChange() {
    const now = partGots(), g = gradeNow().round ?? null, parts = [];
    for (const k of new Set([...Object.keys(S.base.parts), ...Object.keys(now)])) {
      const a = S.base.parts[k] ?? 0, b = now[k] ?? 0;
      if (Math.abs(a - b) > 0.01) { const [q, part] = k.split('|'); parts.push({ q: +q, part, from: a, to: b }); }
    }
    if (!parts.length && g === S.base.grade) return;
    stu.log = [...(stu.log || []), { at: Date.now(), src: [...S.whys].join(' · ') || 'שינוי ביד', from: S.base.grade, to: g, parts, approved: stu.status === 'approved' }].slice(-100);
    S.base = { parts: now, grade: g }; S.whys.clear();
  }
  /* findings a second look added while this paper was open stay: the saved list is the base, and what she did here wins */
  async function flush() {
    clearTimeout(S.saveT); S.saveT = null; logChange();
    const doc = { results, track: stu.track || null, acc: stu.acc || null, extra: stu.extra || null, status: stu.status, log: stu.log || [] };
    const now = JSON.stringify(stu.findings || []);
    if (now === S.findSaved) return patch(sp, doc);      // she did not touch a finding: what a second look added meanwhile stays as saved
    const remote = (await getDoc(sp).catch(soft(null)))?.findings;
    if (Array.isArray(remote)) {                         // the saved list is the base, and what she did here wins
      const mine = new Map((stu.findings || []).map(f => [f.id, f]));
      const merged = remote.map(f => mine.get(f.id) || f);
      const fresh = merged.filter(f => !mine.has(f.id)).length;
      stu.findings = merged;
      if (fresh) setTimeout(() => { for (let n = 1; n <= pages.length; n++) drawPanel(n); drawBar(); });
    }
    S.findSaved = JSON.stringify(stu.findings || []);
    return patch(sp, { ...doc, findings: stu.findings || [] });
  }
  /* after a change to question q (or everything): redraw only the pages it touches, the first page (the grade) and the bar */
  function changed(q, alsoPage) {
    const want = new Set([firstUsed()]);
    if (alsoPage) want.add(alsoPage);
    for (let n = 1; n <= pages.length; n++) if (q == null || (results[q] && onPage(results[q], n))) want.add(n);
    want.forEach(n => drawPage(n)); drawBar(); drawTools();
  }

  /* ---------------- the top bar: grade, questions, tools, approve ---------------- */
  const bar = h('div', { class: 'rvbar' });
  const toolBox = h('div', { class: 'row tools' });
  /* how this paper is counted: the exam's tracks, an accommodation, and what is off (her rule A1) */
  function trackBox(g) {
    const sc = G.scheme(ex), many = sc.tracks.length > 1;
    const pick = (id, acc) => { snapshot('שינוי אופן החישוב'); stu.track = id; stu.acc = acc || null; save(); changed(null); };
    const label = o => `${o.name || (o.n + ' שאלות')}: ${o.round}`;
    const why = [];
    if (g.extra.length) why.push(`${g.extra.length === 1 ? 'שאלה ' + g.extra[0] + ' לא נספרת' : 'שאלות ' + g.extra.join(', ') + ' לא נספרות'} בציון (נבדקה ללמידה)`);
    else if (g.off) why.push(`ענה על ${g.n} שאלות, ${g.name || 'המבחן'} סופר ${g.want}`);
    const pickExtra = how => { snapshot('בחירה אילו שאלות נספרות'); stu.extra = how; save(); changed(null); };
    const extraBox = g.byHow ? h('span', { class: 'row', style: 'gap:6px' },
      h('span', { class: 'small' }, `ענה על ${g.n} שאלות. לספור:`),
      h('button', { class: 'opt' + (stu.extra && g.how === 'first' ? ' on' : ''), title: 'כמו בבגרות: השאלות הראשונות במחברת, לפי סדר הכתיבה', onclick: () => pickExtra('first') }, `הראשונות לפי סדר הכתיבה: ${g.byHow.first}`),
      h('button', { class: 'opt' + (stu.extra && g.how === 'best' ? ' on' : ''), onclick: () => pickExtra('best') }, `הטובות ביותר: ${g.byHow.best}`)) : null;
    const accIn = h('input', { type: 'number', min: 1, max: 9, step: 1, value: g.acc || '', 'aria-label': 'בהקלה: כמה שאלות נספרות', style: 'width:60px;min-height:36px', onchange: e => { const n = Math.round(+e.target.value); if (n >= 1 && n <= 9) pick('acc', { n }); } });
    return h('div', { class: 'trk' + (g.ask ? ' ask' : '') },
      h('span', { class: 'small' }, g.ask ? `נמצאו ${g.n} שאלות. לחשב לפי:` : many ? `${g.n} שאלות. לחשב לפי:` : G.trackText(sc.tracks[0])),
      many ? g.options.filter(o => o.id !== 'acc').map(o => h('button', { class: 'opt' + (g.track === o.id ? ' on' : ''), onclick: () => pick(o.id) }, label(o))) : null,
      g.acc ? h('span', { class: 'opt on acc' }, 'הקלה של ', accIn, ` שאלות: ${g.round}`, h('button', { class: 'linkbtn', title: 'ביטול ההקלה', 'aria-label': 'ביטול ההקלה', onclick: () => pick(null) }, 'ביטול'))
        : h('button', { class: 'opt', title: 'לתלמיד עם הקלה, שנספרות אצלו פחות שאלות', onclick: () => pick('acc', { n: Math.max(1, (g.want || 3) - 1) }) }, 'הקלה…'),
      extraBox,
      why.length ? h('span', { class: 'small' }, why.join(' · ')) : null);
  }
  function drawBar() {
    const g = gradeNow(), qs = qList();
    const decide = qs.reduce((a, r) => a + (r.pending || []).filter(d => d.chosen == null).length, 0) + (stu.findings || []).filter(f => f.state === 'open' && results[f.q]).length;
    const unclear = unclearMarks().length, open = decide + unclear;   // she goes over every unclear reading before approving (her report)
    const openText = decide ? (decide === 1 ? 'עוד החלטה אחת' : `עוד ${decide} החלטות`) + (unclear ? ` ו־${unclear === 1 ? 'כתב לא ברור אחד' : unclear + ' כתב לא ברור'}` : '') + ' לפני אישור ←'
      : unclear === 1 ? 'עוד כתב לא ברור אחד לפני אישור ←' : `עוד ${unclear} מקומות עם כתב לא ברור לפני אישור ←`;
    const approved = stu.status === 'approved';
    // a second look can leave findings on a paper she already approved: show them in the same place (her report)
    const found = (stu.findings || []).filter(f => f.state === 'open' && results[f.q]).length;
    const lost = lostList(), lostN = lost.reduce((a, u) => a + u.gap, 0);
    drawHist();
    set(bar,
      h('div', { class: 'gr' }, h('strong', {}, g.round ?? '?'), h('span', { class: 'small' }, 'מתוך 100')),
      h('div', { class: 'qchips' }, qs.map(r => h('button', { class: 'qchip', title: 'לעמוד של השאלה', onclick: () => pgRows[r.firstPage - 1]?.scrollIntoView({ behavior: 'smooth' }) },
        'שאלה ' + r.q, h('b', { class: 'ltr' }, fmt(G.score(r).pct) + '%')))),
      trackBox(g),
      toolBox,
      h('div', { class: 'row', style: 'margin-inline-start:auto' },
        approved ? h('span', { class: 'ok' }, '✓ אושר') : null,
        approved && stu.approvedGrade != null && g.round !== stu.approvedGrade ? h('span', { class: 'small warnc', title: 'הציון השתנה אחרי שאישרת. מה השתנה: „מה השתנה בציון”, מתחת לסרגל.' }, `שונה אחרי האישור (היה ${stu.approvedGrade})`) : null,
        lostN ? h('button', { class: 'btn sec', title: 'בסעיף יש פחות נקודות ממה שהסימונים על הדף מראים. לחיצה מובילה לשם.', onclick: goToLost }, `${fmt(lostN)}% ירדו בלי סימון ←`) : null,
        approved && found ? h('button', { class: 'btn', title: 'הבדיקה החוזרת מצאה כאן דברים לבדוק. לחיצה מובילה לבא בתור.', onclick: goToOpen },
          found === 1 ? 'Claude מצא דבר אחד לבדוק ←' : `Claude מצא ${found} דברים לבדוק ←`) : null,
        approved ? h('button', { class: 'btn sec', onclick: async () => { stu.status = 'review'; await flush(); drawBar(); } }, 'ביטול האישור')
          : h('button', { class: 'btn', disabled: g.round == null, title: open ? 'לפני האישור: כל ההחלטות הצהובות, וכל מקום שבו הכתב לא ברור. לחיצה מובילה לבא בתור.' : '', onclick: open ? goToOpen : approve }, open ? openText : '✓ אישור המבחן'),
        h('details', { class: 'dl' }, h('summary', { class: 'btn sec' }, 'הורדה'),
          h('div', { class: 'menu' },
            h('button', { class: 'opt', onclick: () => download(false) }, 'המבחן המתוקן (לתלמיד)'),
            h('button', { class: 'opt', onclick: () => download(true) }, 'עותק עם ההדגשות שלי')))));
    document.documentElement.style.setProperty('--barh', bar.offsetHeight + 'px');
  }
  function unclearMarks() { return qList().flatMap(r => (r.marks || []).map((m, i) => ({ m, key: `${r.q}:${i}` }))).filter(x => x.m.kind === 'unclear')
    .sort((a, b) => (a.m.page - b.m.page) || ((a.m.box?.[1] || 0) - (b.m.box?.[1] || 0))); }
  function lostList() { return qList().flatMap(r => G.unmarked(r).map(u => ({ ...u, q: r.q }))).sort((a, b) => a.page - b.page || a.y - b.y); }
  function goToLost() {
    const u = lostList()[0]; if (!u || !pgRows[u.page - 1]) return;
    pgRows[u.page - 1].scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => { const el = pnEls[u.page - 1]?.querySelector('.pend.lost'); if (!el) return; pnEls[u.page - 1].scrollTop = el.offsetTop - 10; el.classList.remove('blink'); void el.offsetWidth; el.classList.add('blink'); }, 500);
  }
  /* the history of the grade, newest first */
  const histBox = h('div', { class: 'hist' });
  const when = t => new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  function drawHist() {
    const log = (stu.log || []).slice().reverse();
    if (!log.length && stu.status !== 'approved') { set(histBox); return; }
    set(histBox, h('details', { class: 'more', open: !!S.histOpen, ontoggle: e => { S.histOpen = e.target.open; } },
      h('summary', { class: 'small' }, log.length ? `מה השתנה בציון (${log.length === 1 ? 'שינוי אחד' : log.length + ' שינויים'})` : 'מה השתנה בציון'),
      stu.approvedAt ? h('p', { class: 'small' }, `אושר ב־${when(stu.approvedAt)}${stu.approvedGrade != null ? ` עם ציון ${stu.approvedGrade}` : ''}.`) : null,
      log.length ? h('ul', { class: 'hlist' }, log.map(e => h('li', {},
        h('span', { class: 'small' }, when(e.at) + (e.approved ? ' · אחרי האישור' : '')), ' ',
        e.from !== e.to ? h('b', {}, `ציון ${e.from ?? '?'} ← ${e.to ?? '?'}`) : null, ' ', h('span', {}, G.iso(e.src)),
        e.parts.length ? h('div', { class: 'small' }, e.parts.map(x => `שאלה ${x.q} סעיף ${x.part}: ${fmt(x.from)}% ← ${fmt(x.to)}%`).join(' · ')) : null)))
        : h('p', { class: 'small' }, 'עוד לא נרשמו שינויים. מעכשיו כל שינוי בציון נרשם כאן: מתי, למה, ובאיזה סעיף.')));
  }
  function goToOpen() {      // the next thing that waits for her: scroll to it and make it blink
    let p = null;
    for (const r of qList()) { const d = (r.pending || []).find(x => x.chosen == null); if (d) { p = partPage(r, d.part); break; } }
    if (p == null) { const f = (stu.findings || []).find(x => x.state === 'open' && results[x.q]); if (f) p = f.change?.page || partPage(results[f.q], f.part); }
    if (p == null) {            // then every unclear reading, page by page
      const u = unclearMarks()[0]; if (!u) return;
      select(u.key, true); toast(`כתב לא ברור ליד דף ${u.m.page}. Claude קרא נכון? לוחצים „Claude קרא נכון”. כתוב משהו אחר? כותבים לו מה כתוב.`); return;
    }
    if (!pgRows[p - 1]) return;
    pgRows[p - 1].scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => { const el = pnEls[p - 1]?.querySelector('.pend:not(.done)'); if (!el) return; pnEls[p - 1].scrollTop = el.offsetTop - 10; el.classList.remove('blink'); void el.offsetWidth; el.classList.add('blink'); }, 500);
    toast(`ההחלטה הבאה מחכה ליד דף ${p}.`);
  }
  function drawTools() {
    set(toolBox,
      h('button', { class: 'btn sec', disabled: !S.undo.length, title: KEY + 'Z', onclick: undo }, '↶ ביטול'),
      h('button', { class: 'btn ' + (S.adding ? 'blue' : 'sec'), onclick: () => { S.adding = !S.adding; pgEls.forEach(el => el.classList.toggle('adding', S.adding)); drawTools(); if (S.adding) toast('לחצי על הטעות בדף.'); } }, S.adding ? 'ביטול הוספה' : '+ הוספת הורדה'));
  }
  function undo() {
    const j = S.undo.pop(); if (!j) return;
    const o = JSON.parse(j); for (const k of Object.keys(results)) delete results[k]; Object.assign(results, o.results); stu.track = o.track || null; stu.acc = o.acc || null; stu.extra = o.extra || null; stu.findings = o.findings || [];
    S.whys.add('ביטול (↶)'); S.sel = null; save(); changed(null);
    S.onUndo = S.onUndo.filter(f => !f());
  }

  /* ---------------- the pages, each with its own panel beside it ---------------- */
  const pgEls = [], pnEls = [], pgRows = [];
  pages.forEach((_, i) => {
    const n = i + 1;
    const el = h('div', { class: 'pg' });
    // in add mode a click anywhere on the page adds a mark there, even on top of another mark
    el.addEventListener('click', e => { if (S.adding) { e.stopPropagation(); e.preventDefault(); addAt(n, e); } }, true);
    el.addEventListener('click', e => { if (e.target.tagName === 'CANVAS' && S.sel) select(null); });
    const pn = h('div', { class: 'ppanel' });
    pgEls.push(el); pnEls.push(pn);
    pgRows.push(h('div', { class: 'prow' }, el, pn));
  });
  function drawPage(n) {
    const first = n === firstUsed();
    const { canvas, layout, units } = G.render(pages[n - 1], n, pagesFor(n), { review: true, sel: S.sel, draft: drafts.has(n), header: first ? header() : null });
    S.lay[n] = units;
    const el = pgEls[n - 1], W = units.W, H = units.H;
    const pct = (x0, y0, x1, y1) => `left:${(G.MARGIN + x0) / W * 100}%;top:${y0 / H * 100}%;width:${(x1 - x0) / W * 100}%;height:${(y1 - y0) / H * 100}%`;
    const hits = layout.map(L => {
      const o = markOf(L.key), [x0, y0, x1, y1] = L.rect;
      const b = h('button', { class: 'hit' + (S.sel === L.key ? ' on' : ''), 'data-key': L.key, 'aria-label': o ? `${kinds[o.m.kind]}, שאלה ${o.r.q}, סעיף ${o.m.part}` : '', style: pct(x0 - 8, y0 - 8, x1 + 8, y1 + 8) });
      dragMove(b, L.key, n);
      return b;
    });
    const kids = [canvas, h('span', { class: 'no' }, `דף ${n}${drafts.has(n) ? ' · טיוטה' : ''}`), hits];
    const o = markOf(S.sel);
    if (o && o.m.page === n && Array.isArray(o.m.box)) kids.push(boxEditor(o, n, pct));     // handles to move and resize the box
    set(el, kids);
    el.classList.toggle('adding', S.adding);
    drawPanel(n);
  }
  /* only the pictures of question q's pages, so the editor she is typing in stays as it is */
  function repaint(q) {
    for (let n = 1; n <= pages.length; n++) if (n === firstUsed() || (results[q] && onPage(results[q], n))) {
      const old = pgEls[n - 1]?.querySelector('canvas'); if (!old) continue;
      const { canvas, units } = G.render(pages[n - 1], n, pagesFor(n), { review: true, sel: S.sel, draft: drafts.has(n), header: n === firstUsed() ? header() : null });
      S.lay[n] = units; old.replaceWith(canvas);
    }
  }
  // keep a moved box whole and on its page
  const keepOn = (b, n) => { const w = b[2] - b[0], hh = b[3] - b[1], H = S.lay[n]?.H || 1414;
    const x0 = Math.max(0, Math.min(b[0], 1000 - w)), y0 = Math.max(0, Math.min(b[1], H - hh)); return [x0, y0, x0 + w, y0 + hh].map(Math.round); };
  const toUnits = (n, dxPx) => S.lay[n].W / pgEls[n - 1].getBoundingClientRect().width * dxPx;

  /* drag a mark (its whole label group) to move it; a click selects it */
  function dragMove(b, key, n) {
    let st = null;
    b.addEventListener('pointerdown', e => { if (S.adding || e.button) return; st = { x: e.clientX, y: e.clientY, moved: false }; b.setPointerCapture(e.pointerId); e.preventDefault(); });
    b.addEventListener('pointermove', e => {
      if (!st) return; const dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (!st.moved && Math.hypot(dx, dy) < 5) return;
      st.moved = true; b.style.transform = `translate(${dx}px,${dy}px)`; b.classList.add('dragging');
    });
    b.addEventListener('pointerup', e => {
      if (!st) return; const { moved } = st, dx = e.clientX - st.x, dy = e.clientY - st.y; st = null;
      if (!moved) { select(key); return; }
      const o = markOf(key);
      if (o?.m?.box) { snapshot(); const k = toUnits(n, 1); o.m.box = keepOn(o.m.box.map((v, j) => v + (j % 2 ? dy : dx) * k), n); save(); }
      S.sel = key; drawPage(n); drawBar();
    });
    b.addEventListener('pointercancel', () => { st = null; b.style.transform = ''; });
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(key); } });
  }
  /* the selected mark: its own box, with a handle on each corner */
  function boxEditor(o, n, pct) {
    const [x0, y0, x1, y1] = o.m.box;
    const bx = h('div', { class: 'bx', style: pct(x0 - 7, y0 - 7, x1 + 7, y1 + 7), title: 'גררי להזזה, או את הפינות לשינוי גודל' });
    const corners = ['nw', 'ne', 'sw', 'se'].map(c => h('span', { class: 'hd ' + c, 'data-c': c }));
    bx.append(...corners);
    let st = null;
    bx.addEventListener('pointerdown', e => {
      if (e.button || S.adding) return; e.stopPropagation(); e.preventDefault();
      const r = pgEls[n - 1].getBoundingClientRect();
      st = { c: e.target.dataset.c || 'move', x: e.clientX, y: e.clientY, box: [...o.m.box], k: S.lay[n].W / r.width };
      bx.setPointerCapture(e.pointerId);
    });
    const calc = e => {
      const dx = (e.clientX - st.x) * st.k, dy = (e.clientY - st.y) * st.k, b = [...st.box];
      if (st.c === 'move') { b[0] += dx; b[2] += dx; b[1] += dy; b[3] += dy; return keepOn(b, n); }
      if (st.c.includes('w')) b[0] = Math.min(b[0] + dx, b[2] - 12); if (st.c.includes('e')) b[2] = Math.max(b[2] + dx, b[0] + 12);
      if (st.c.includes('n')) b[1] = Math.min(b[1] + dy, b[3] - 8); if (st.c.includes('s')) b[3] = Math.max(b[3] + dy, b[1] + 8);
      const H = S.lay[n].H;
      return [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(1000, b[2]), Math.min(H, b[3])].map(Math.round);
    };
    bx.addEventListener('pointermove', e => { if (!st) return; const b = calc(e); bx.style.cssText = pct(b[0] - 7, b[1] - 7, b[2] + 7, b[3] + 7); });
    bx.addEventListener('pointerup', e => {
      if (!st) return; const b = calc(e), moved = b.some((v, j) => Math.abs(v - st.box[j]) > 1); st = null;
      if (!moved) return;
      snapshot(); o.m.box = b; save(); drawPage(n);
    });
    bx.addEventListener('pointercancel', () => { st = null; drawPage(n); });
    return bx;
  }
  function select(key, scroll) {
    const old = markOf(S.sel), o = markOf(key);
    S.sel = o ? key : null;
    const pgs = new Set([old?.m.page, o?.m.page].filter(Boolean));
    pgs.forEach(drawPage);
    if (o && scroll) pgEls[o.m.page - 1].querySelector(`.hit[data-key="${key}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (o) { const pn = pnEls[o.m.page - 1], card = pn.querySelector('.card.on'); if (card) pn.scrollTo({ top: card.offsetTop - 8, behavior: 'smooth' }); }
  }
  function addAt(n, e) {
    const r = pgEls[n - 1].getBoundingClientRect(), { W, H } = S.lay[n];
    const ux = (e.clientX - r.left) / r.width * W - G.MARGIN, uy = (e.clientY - r.top) / r.height * H;
    if (ux < 0) { toast('לחצי על הכתב של התלמיד, לא על השוליים.'); return; }
    let best = null;
    for (const res of qList()) for (const p of res.parts) if (p.page === n && p.y <= uy + 40 && (!best || p.y > best.p.y)) best = { res, p };
    if (!best) { const res = pagesFor(n)[0] || qList()[0]; if (res) best = { res, p: res.parts[0] }; }
    if (!best) return;
    snapshot();
    best.res.marks = best.res.marks || [];
    const stepIx = best.p.steps.reduce((bi, st, j, a) => (+st.score || 0) > (+a[bi].score || 0) ? j : bi, 0);   // the step that still has points
    const st0 = best.p.steps[stepIx]; if (st0 && +st0.score >= +st0.weight) st0.why = '';   // it had full marks: the old praise does not fit a deduction
    best.res.marks.push({ kind: 'deduct', edited: true, page: n, part: best.p.part, step: stepIx, amount: 0, box: [ux - 70, uy - 24, ux + 70, uy + 24].map(Math.round), fix: '', fixDir: 'ltr' });
    S.adding = false; S.sel = `${best.res.q}:${best.res.marks.length - 1}`; save(); drawPage(n); drawTools();
    toast('נוסף סימון. בחרי בצד כמה להוריד, וכתבי הסבר לתלמיד.');
  }

  /* ---------------- editing a mark ---------------- */
  function setAmount(o, v) {
    const s = stepOf(o.r, o.m); snapshot();
    let take = v;
    if (s) {                                   // a step cannot lose more than it has: the mark says what was really taken
      const has = Math.min(+s.weight || 0, (+s.score || 0) + (+o.m.amount || 0));
      take = Math.min(v, has); s.score = has - take;
      if (take < v) toast(take ? `בשלב הזה נשארו רק ${fmt(take)}%, אז הורדו ${fmt(take)}%. אפשר לבחור שלב אחר ב„על איזה שלב?”.` : 'בשלב הזה כבר אין נקודות להוריד. בחרי שלב אחר ב„על איזה שלב?”.');
    }
    const prevAmt = +o.m.amount || 0; o.m.amount = take; o.m.edited = true;
    if (s && prevAmt && take && prevAmt !== take) G.renumber(s, prevAmt, take);
    save(); changed(o.r.q);
    if (s?.why && (!take || /^\s*נכון/.test(s.why))) toast('שינית את ההורדה. כדאי לבדוק שההסבר לתלמיד בשוליים עדיין מתאים.');
  }
  function moveTo(o, part, step) {
    const old = stepOf(o.r, o.m); snapshot();
    if (o.m.kind === 'deduct' && old) old.score = Math.min(+old.weight || 0, (+old.score || 0) + (+o.m.amount || 0));
    o.m.part = part; o.m.step = step;
    const s = stepOf(o.r, o.m);
    if (o.m.kind === 'deduct' && s) { const take = Math.min(+o.m.amount || 0, +s.score || 0); s.score = (+s.score || 0) - take; o.m.amount = take; }
    save(); changed(o.r.q);
  }
  function remove(o) {
    snapshot();
    if (o.m.kind === 'deduct') { const s = stepOf(o.r, o.m); if (s) s.score = Math.min(+s.weight || 0, (+s.score || 0) + (+o.m.amount || 0)); }
    o.r.marks.splice(o.i, 1); S.sel = null; save(); changed(o.r.q, o.m.page);
    toast('הסימון נמחק. אפשר להחזיר עם ↶ ביטול.');
  }
  function editor(o) {
    const { r, m } = o, s = stepOf(r, m), kids = [];
    if (m.kind === 'deduct') {
      const w = +s?.weight || 20, vals = [...new Set([1, 2, 2.5, 3, 4, 5, 6, 8, 10, 15, 20, ...(+m.amount ? [+m.amount] : [])])].sort((a, b) => a - b);
      kids.push(h('label', {}, 'כמה להוריד?'), h('div', { class: 'chips' },
        vals.map(v => h('button', { class: 'chip' + (+m.amount === v ? ' on' : ''), disabled: v > w, title: v > w ? `השלב שווה ${fmt(w)}% בלבד` : '', onclick: () => setAmount(o, v) }, `−${fmt(v)}%`)),
        h('button', { class: 'chip' + (!+m.amount ? ' on' : ''), onclick: () => setAmount(o, 0) }, 'בלי הורדה')));
      const opts = r.parts.flatMap(p => p.steps.map((st, j) => ({ v: `${p.part}|${j}`, t: `סעיף ${p.part}: ${st.name} (${fmt(st.weight)}%)` })));
      kids.push(h('label', {}, 'על איזה שלב?'), h('select', { 'aria-label': 'על איזה שלב?', onchange: e => { const [p, j] = e.target.value.split('|'); moveTo(o, p, +j); } },
        opts.map(x => h('option', { value: x.v, selected: x.v === `${m.part}|${m.step ?? 0}` }, x.t))));
    }
    if (m.kind === 'unclear') {
      const u = (r.unclear || []).find(u => u.page === m.page && Math.abs((u.box?.[1] || 0) - (m.box?.[1] || 0)) < 40);
      if (u) kids.push(h('p', {}, 'Claude קרא כאן: ', h('b', { class: 'ltr' }, u.read || '?'), u.ifOther ? h('div', { class: 'small' }, 'אם כתוב משהו אחר: ' + u.ifOther) : null));
      kids.push(h('div', { class: 'row' },
        h('button', { class: 'btn sec', onclick: () => { snapshot(); r.unclear = (r.unclear || []).filter(x => x !== u); r.marks.splice(o.i, 1); S.sel = null; save(); changed(r.q, m.page); toast('✓ הסימון הוסר. הניקוד לא השתנה.'); } }, u ? 'Claude קרא נכון' : 'הכתב בסדר, להסיר את הסימון')),
        h('p', { class: 'small' }, 'כתוב שם משהו אחר? כתבי למטה, ב„תגובה ל־Claude”, מה כתוב באמת. Claude יבדוק שוב לפי זה.'));
    }
    if (m.kind !== 'ok') {                 // the page follows her typing; a formula is set as in Word
      let typing = false;
      const put = v => { if (!typing) { snapshot(); typing = true; } m.fix = v; m.fixDir = /[\u0590-\u05FF]/.test(v) ? 'rtl' : 'ltr'; m.edited = true; save(); clearTimeout(S.fixT); S.fixT = setTimeout(() => repaint(r.q), 250); };
      const inp = h('input', { 'data-f': 'fix', 'aria-label': 'מה כתוב ליד הסימון', dir: 'auto', value: m.fix || '', placeholder: 'למשל: x = 3   או   1/2,  x^2,  √(x+1)',
        oninput: e => put(e.target.value), onchange: e => { put(e.target.value); typing = false; setTimeout(() => drawPage(m.page)); } });
      const ins = t => { const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a; inp.value = inp.value.slice(0, a) + t + inp.value.slice(b);
        const k = t.indexOf('()'), at = a + (k >= 0 ? k + 1 : t.length); inp.focus(); inp.setSelectionRange(at, at); put(inp.value); };
      const keys = [['√()', 'שורש'], ['∫_()^()', 'אינטגרל עם גבולות'], ['^', 'חזקה, למשל x^2'], ['/', 'שבר, למשל 1/2 או (x+1)/(x−1)'], ['−', 'מינוס'], ['×', 'כפל'], ['·', 'כפל (נקודה)'], ['≈', 'בערך'], ['±', 'פלוס מינוס'], ['≤', 'קטן או שווה'], ['≥', 'גדול או שווה'], ['π', 'פאי']];
      kids.push(h('label', {}, 'מה כתוב ליד הסימון'), inp,
        h('div', { class: 'mathkeys', role: 'group', 'aria-label': 'סימנים מתמטיים' }, keys.map(([t, tip]) => h('button', { type: 'button', class: 'chip', tabindex: -1, title: tip, 'aria-label': tip, onmousedown: e => e.preventDefault(), onclick: () => ins(t === '∫_()^()' ? '∫_()^() ' : t) }, t === '√()' ? '√' : t === '∫_()^()' ? '∫' : t))),
        h('p', { class: 'small' }, 'שבר: 1/2 · חזקה: x^2 · שורש: √(x+1) · אינטגרל: ∫_(0)^(2) f(x)dx. בדף זה מופיע כמו בוורד.'));
    }
    if (s) { let typing = false;           // the margin follows her typing; one ↶ undoes the whole edit
      const many = (r.parts.find(p => p.part === m.part)?.steps.length || 0) > 1;
      kids.push(h('label', {}, 'ההסבר לתלמיד בשוליים', many && s.name ? h('span', { class: 'small' }, ` (לשלב: ${s.name})`) : null), h('textarea', { 'data-f': 'why', 'aria-label': 'ההסבר לתלמיד בשוליים', value: s.why || '', placeholder: 'למשל: חסר dx בסוף האינטגרל',
        oninput: e => { if (!typing) { snapshot(); typing = true; } s.why = e.target.value; m.edited = true; save(); clearTimeout(S.whyT); S.whyT = setTimeout(() => repaint(r.q), 250); },
        onchange: e => { if (!typing) snapshot(); typing = false; s.why = e.target.value; m.edited = true; save(); clearTimeout(S.whyT); setTimeout(() => changed(r.q)); } })); }
    kids.push(h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', { class: 'btn sec', onclick: () => remove(o) }, 'מחיקת הסימון'),
      h('button', { class: 'lnk', onclick: () => select(null) }, 'סגירה')));
    kids.push(h('label', { style: 'margin-top:16px' }, 'תגובה ל־Claude על הסימון הזה'),
      askForm('mark:' + o.key, m.kind === 'unclear' ? 'למשל: כתוב שם 2.5 ולא 25' : 'למשל: כאן לא מורידים, הטעות נגררת מסעיף א', (t, say) => sendFeedback(r.q, t, o.i, say)));
    return h('div', { class: 'ed' }, kids);
  }

  /* a decision or finding she has dealt with: one short line, ticked, out of her way */
  const doneRow = (title, what, reopen, linkText = 'לשנות') => h('div', { class: 'donerow' },
    h('span', { class: 'tick', 'aria-hidden': 'true' }, '✓'), h('span', {}, h('b', {}, title + ': '), what),
    reopen && linkText ? h('button', { class: 'lnk', onclick: reopen }, linkText) : null);
  /* ---------------- the panel beside page n ---------------- */
  function drawPanel(n) {
    const pn = pnEls[n - 1], top = pn.scrollTop, kids = [];
    const rs = pagesFor(n);
    kids.push(h('div', { class: 'phead' }, h('b', {}, `דף ${n}`), rs.length ? ' · ' + rs.map(r => `שאלה ${r.q}`).join(', ') : drafts.has(n) ? ' · טיוטה, לא נבדק' : ' · אין כאן שאלה שנבדקה'));
    for (const r of rs) if (S.answers[r.q]?.page === n) kids.push(S.answers[r.q].el);   // Claude's answer, beside the page she asked from
    // decisions waiting for her, on the part that starts on this page
    for (const r of rs) (r.pending || []).forEach((d, di) => {
      if (partPage(r, d.part) !== n) return;
      const id = `d:${r.q}:${di}`;
      if (d.chosen != null && !S.reopen[id]) {      // decided: one closed line, like a ticked task
        kids.push(doneRow(`שאלה ${r.q}, סעיף ${d.part}`, 'החלטת: ' + (d.options?.[d.chosen]?.label || ''), () => { S.reopen[id] = true; drawPanel(n); }));
        return;
      }
      kids.push(h('div', { class: 'pend' + (d.chosen == null ? '' : ' done') }, h('p', {}, h('b', {}, `שאלה ${r.q}, סעיף ${d.part}: `), G.iso(d.text)),
        h('div', { class: 'opts' }, (d.options || []).map((op, j) => h('button', { class: 'opt' + (d.chosen === j ? ' on' : ''),
          onclick: () => { snapshot(`החלטה בשאלה ${r.q} סעיף ${d.part}: ${op.label || ''}`); d.chosen = j; d.by = 'her'; G.applyDecision(r, d); G.tidy(r, n => pageH(pages[n - 1])); delete S.reopen[id]; save(); changed(r.q); } }, G.iso(op.label), (() => { const w = G.partWith(r, d, j); return h('small', {}, w ? `הסעיף יקבל ${fmt(w.got)}% מתוך ${fmt(w.max)}%` : `${fmt(op.score)}%`); })()))),
        // none of the options fits: tell Claude in her own words, and it decides this one her way
        h('details', { class: 'other', open: !!S.draft[id] || !!S.busy[id] }, h('summary', {}, 'אחר: לכתוב ל־Claude מה נכון כאן'),
          askForm(id, 'למשל: הנימוק מלא, לא מורידים כאן כלום', (t, say) => sendFeedback(r.q, t, null, say, { index: di, decision: d })))));
    });
    // points that left a part with nothing on the page to show where (her report: 7 points, nowhere to be seen)
    for (const r of rs) for (const u of G.unmarked(r)) {
      if (u.page !== n) continue;
      const cause = (stu.log || []).slice().reverse().find(e => e.parts.some(x => x.q === r.q && x.part === u.part && x.to < x.from));
      const st = r.parts.find(p => p.part === u.part)?.steps?.[u.step];
      kids.push(h('div', { class: 'pend find lost' },
        h('p', {}, h('b', {}, `שאלה ${r.q}, סעיף ${u.part}: `), `ירדו ${fmt(u.gap)}% שאין להם סימון על הדף.`),
        h('p', { class: 'small' }, cause ? `זה ירד ב־${when(cause.at)}: ${cause.src}.` : 'הניקוד של הסעיף נמוך ממה שההורדות על הדף מראות (שינוי ניקוד ביד, או בדיקה חוזרת מלפני שזה נרשם).',
          st?.why ? ' ההסבר בשוליים: ' + st.why : ''),
        h('div', { class: 'opts' },
          h('button', { class: 'opt', onclick: () => { snapshot('סימון להורדה שלא הייתה מסומנת'); G.markFor(r, u.part, u.step, u.gap, null, { edited: true }); save(); changed(r.q); toast(`נוסף סימון של −${fmt(u.gap)}%. אפשר להזיז אותו למקום הטעות ולכתוב תיקון.`); } }, `להוסיף סימון של −${fmt(u.gap)}% כאן`),
          h('button', { class: 'opt', onclick: () => { snapshot('ההורדה בלי סימון נשארת'); r.unmarkedOk = { ...(r.unmarkedOk || {}), [u.part]: u.gap }; save(); changed(r.q); } }, 'זה בסדר כך'),
          h('button', { class: 'opt', onclick: () => { const s0 = r.parts.find(p => p.part === u.part); snapshot(`החזרת ${fmt(u.gap)}% שירדו בלי סימון`); let give = u.gap; for (const x of s0.steps) { const t = Math.min(give, (+x.weight || 0) - (+x.score || 0)); x.score = (+x.score || 0) + t; give -= t; } save(); changed(r.q); } }, `להחזיר את ה־${fmt(u.gap)}%`))));
    }
    // the second look: things Claude found when it went over the whole class again
    for (const f of stu.findings || []) {
      const r = results[f.q]; if (!r) continue;
      const fp = f.change?.page || (f.change?.fp ? r.marks?.[findMark(r, f.change.fp)]?.page : null) || partPage(r, f.part);
      if (fp !== n && !(n === firstUsed() && !pages[fp - 1])) continue;
      const id = 'f:' + f.id, open = f.state === 'open', proposal = changeText(f);
      if (!open) {
        kids.push(doneRow(`בדיקה חוזרת · שאלה ${f.q}${f.part ? ', סעיף ' + f.part : ''}`, f.state === 'fixed' ? 'תוקן: ' + proposal : f.state === 'other' ? 'נשלח ל־Claude' : 'נשאר כמו שהיה',
          () => { snapshot(); if (f.state === 'fixed') toast('כדי לבטל את התיקון: ↶ ביטול, או לשנות את הסימון ביד.'); f.state = 'open'; save(); changed(f.q); drawBar(); }, f.state === 'fixed' ? null : 'לפתוח שוב'));
        continue;
      }
      const close = (state, ok = true) => { snapshot(); f.state = state; save(); changed(f.q); if (ok) drawBar(); };
      kids.push(h('div', { class: 'pend find' + (open ? '' : ' done') },
        h('p', {}, h('b', {}, `Claude בדק שוב ומצא · שאלה ${f.q}${f.part ? ', סעיף ' + f.part : ''}: `), f.what),
        f.why ? h('p', { class: 'small' }, f.why) : null,
        open ? h('div', { class: 'opts' },
          proposal ? h('button', { class: 'opt', onclick: () => {
            snapshot(`בדיקה חוזרת: ${f.what}`);
            if (!applyFinding(r, f)) { S.undo.pop(); toast('המבחן השתנה מאז שזה נמצא. אפשר לתקן ביד, ואז „להשאיר כמו שהיה”.'); return; }
            f.state = 'fixed'; save(); changed(f.q); drawBar(); toast('תוקן. אפשר לבטל עם ↶');
          } }, 'לתקן: ' + proposal) : null,
          h('button', { class: 'opt', onclick: () => close('kept') }, proposal ? 'להשאיר כמו שהיה' : 'ראיתי, בסדר'))
          : h('p', { class: 'small' }, f.state === 'fixed' ? '✓ תוקן' : f.state === 'other' ? '✓ נשלח ל־Claude' : '✓ נשאר כמו שהיה'),
        open ? h('details', { class: 'other', open: !!S.draft[id] || !!S.busy[id] }, h('summary', {}, 'אחר: לכתוב ל־Claude מה נכון כאן'),
          askForm(id, 'למשל: כאן כן מורידים, אבל רק 3%', async (t, say) => {
            await sendFeedback(f.q, `בבדיקה החוזרת נמצא בסעיף ${f.part}: ${f.what} ${f.why ? '(' + f.why + ')' : ''}${proposal ? ' ההצעה: ' + proposal + '.' : ''}\nהתשובה שלי: ${t}`, null, say);
            f.state = 'other'; save(); changed(f.q); drawBar();
          })) : null));
    }
    // the marks on this page, top to bottom
    const ms = rs.flatMap(r => (r.marks || []).map((m, i) => ({ r, m, i, key: `${r.q}:${i}` }))).filter(x => x.m.page === n)
      .sort((a, b) => (a.m.box?.[1] || 0) - (b.m.box?.[1] || 0));
    const label = ({ r, m }) => m.kind === 'deduct' ? (+m.amount ? `−${fmt(m.amount)}%` : 'בחרי סכום') : m.kind === 'ok' ? `✓ ${fmt(G.score(r).parts.find(p => p.part === m.part)?.got ?? m.pct)}%` : m.kind === 'unclear' ? '?' : 'הערה';
    for (const x of ms) {
      const on = S.sel === x.key;
      kids.push(h('div', { class: `card k-${x.m.kind}${on ? ' on' : ''}` },
        h('button', { class: 'chead', onclick: () => select(on ? null : x.key, true) },
          h('span', { class: 'amt ltr' }, label(x)), h('span', {}, `שאלה ${x.r.q} · ${x.m.part}${x.m.fix ? ' · ' : ''}`, x.m.fix ? h('span', { class: x.m.fixDir === 'rtl' ? '' : 'ltr' }, G.uniScripts(x.m.fix)) : null)),
        on ? editor(markOf(x.key)) : null));
    }
    // notes in the margin that belong to no step: she can change or delete them (her report: one repeated a part's text)
    for (const r of rs) (r.pageNotes || []).forEach((pnote, i) => {
      if (pnote.page !== n) return;
      const id = `${r.q}:${i}`, on = S.selNote === id;
      let typing = false;
      kids.push(h('div', { class: `card pnote k-note${on ? ' on' : ''}` },
        h('button', { class: 'chead', onclick: () => { S.selNote = on ? null : id; drawPanel(n); } },
          h('span', { class: 'amt' }, 'בשוליים'), h('span', {}, `שאלה ${r.q} · `, (pnote.text || '').slice(0, 60) + ((pnote.text || '').length > 60 ? '…' : ''))),
        on ? h('div', { class: 'ed' },
          h('label', {}, 'הערה בשוליים (לא שייכת לסימון)'),
          h('textarea', { 'data-f': 'pn:' + id, 'aria-label': 'הערה בשוליים', value: pnote.text || '',
            oninput: e => { if (!typing) { snapshot(); typing = true; } pnote.text = e.target.value; save(); clearTimeout(S.whyT); S.whyT = setTimeout(() => repaint(r.q), 250); },
            onchange: () => { typing = false; setTimeout(() => changed(r.q, n)); } }),
          h('div', { class: 'row', style: 'margin-top:12px' },
            h('button', { class: 'btn sec', onclick: () => { snapshot(); r.pageNotes.splice(i, 1); S.selNote = null; save(); changed(r.q, n); toast('ההערה נמחקה מהשוליים. אפשר להחזיר עם ↶ ביטול.'); } }, 'מחיקת ההערה'),
            h('button', { class: 'lnk', onclick: () => { S.selNote = null; drawPanel(n); } }, 'סגירה'))) : null));
    });
    // the student's way through each part, in plain words (her report)
    for (const r of rs) if (r.firstPage === n) {
      const has = r.parts.some(pt => pt.path), msg = h('div', { class: 'small' });
      kids.push(h('details', { class: 'sbox spath', open: !!S.openPath?.[r.q], ontoggle: e => { S.openPath = { ...S.openPath, [r.q]: e.target.open }; } },
        h('summary', {}, `דרך הפתרון של התלמיד בשאלה ${r.q}`),
        has ? r.parts.map(pt => h('div', { class: 'spart' }, h('b', {}, `סעיף ${pt.part}: `), h('span', {}, G.uniScripts(pt.path || '—'))))
          : h('div', {}, h('p', { class: 'small' }, 'המבחן הזה נבדק לפני שהיה תיאור כזה. Claude יכול לקרוא את השאלה שוב ולתאר במילים פשוטות איך התלמיד פתר כל סעיף. הניקוד לא ישתנה.'),
            h('button', { class: 'btn sec', onclick: async e => {
              e.target.disabled = true; set(msg, h('span', { class: 'spin' }), ' Claude קורא את הפתרון…');
              try { await describePaths(r.q); S.openPath = { ...S.openPath, [r.q]: true }; drawPanel(n); }
              catch (err) { console.error(err); e.target.disabled = false; msg.className = 'msg err'; set(msg, 'לא הצלחתי לקבל תיאור. אפשר לנסות שוב.'); }
            } }, 'לתאר את דרך הפתרון'), msg)));
    }
    // the points of every step, to change by hand (with or without a mark on the page)
    for (const r of rs) if (r.firstPage === n) {
      const sc = G.score(r), byDecision = new Set((r.pending || []).map(d => `${d.part}|${d.step}`));
      kids.push(h('details', { class: 'steps', open: !!S.openSteps?.[r.q], ontoggle: e => { S.openSteps = { ...S.openSteps, [r.q]: e.target.open }; } },
        h('summary', {}, `הניקוד בשאלה ${r.q}, שלב אחרי שלב`),
        r.parts.map(pt => h('div', { class: 'spart' }, h('b', {}, `סעיף ${pt.part}`), h('span', { class: 'small ltr' }, ` ${fmt(sc.parts.find(x => x.part === pt.part)?.got ?? 0)}% מתוך ${fmt(pt.steps.reduce((a, x) => a + (+x.weight || 0), 0))}%`),
          pt.steps.map((st, j) => h('label', { class: 'sstep' }, h('span', {}, st.name || `שלב ${j + 1}`),
            byDecision.has(`${pt.part}|${j}`) ? h('span', { class: 'small' }, 'לפי ההחלטה הצהובה')
              : h('span', { class: 'snum' }, h('input', { type: 'number', min: 0, max: +st.weight || 0, step: 0.5, value: +st.score || 0, 'data-f': `s:${r.q}:${pt.part}:${j}`, 'aria-label': `ניקוד: ${st.name || ''}`,
                  onchange: e => { const raw = +e.target.value || 0, v = Math.max(0, Math.min(+st.weight || 0, raw)); e.target.value = v; if (raw !== v) toast(raw > v ? `השלב הזה שווה ${fmt(+st.weight || 0)}% לכל היותר, אז נשמר ${fmt(v)}%.` : 'ניקוד לא יכול להיות שלילי, אז נשמר 0.'); if (v === +st.score) return; snapshot(`ניקוד ביד בשאלה ${r.q} סעיף ${pt.part}`); st.score = v; save(); setTimeout(() => changed(r.q)); if (st.why) toast('הניקוד השתנה. כדאי לבדוק שההסבר לתלמיד בשוליים עדיין מתאים: לוחצים על הסימון של השלב.'); } }),
                h('span', { class: 'small ltr' }, `/ ${fmt(st.weight)}%`)))))),
        h('p', { class: 'small' }, 'שינוי כאן משנה רק את הניקוד. הסימונים על הדף נשארים כמו שהם.')));
    }
    // a comment on a whole question, beside its first page
    for (const r of rs) if (r.firstPage === n) kids.push(h('details', { class: 'qfb', open: !!S.draft['q:' + r.q] },
      h('summary', {}, `הערה ל־Claude על שאלה ${r.q} כולה`, (stu.feedback || []).some(f => f.q === r.q) ? h('span', { class: 'small' }, ` · ${(() => { const k = (stu.feedback || []).filter(f => f.q === r.q).length; return k === 1 ? 'הערה אחת קודמת' : k + ' הערות קודמות'; })()}`) : null),
      h('p', { class: 'small' }, 'Claude יבדוק את השאלה שוב לפי מה שכתבת, ויציע לשמור את זה ככלל.'),
      (stu.feedback || []).some(f => f.q === r.q) ? h('div', { class: 'fbhist' }, h('b', {}, 'מה שכתבת עד עכשיו על השאלה הזו:'),
        (stu.feedback || []).filter(f => f.q === r.q).map(f => h('div', { class: 'fbi' }, h('div', {}, '„' + f.comment + '”'), f.answer ? h('div', { class: 'small' }, 'Claude: ' + f.answer) : null))) : null,
      askForm('q:' + r.q, 'למשל: בסעיף ג על סקיצה בלי חישוב לא נותנים ניקוד חלקי', (t, say) => sendFeedback(r.q, t, null, say))));
    const f = pn.contains(document.activeElement) ? document.activeElement.dataset.f : null;
    set(pn, kids);
    pn.scrollTop = top;
    if (f) pn.querySelector(`[data-f="${f}"]`)?.focus({ preventScroll: true });
  }

  /* ---------------- asking Claude about a question or one mark ---------------- */
  function askForm(id, placeholder, go_) {
    const ta = h('textarea', { placeholder, 'aria-label': 'מה לכתוב ל־Claude', value: S.draft[id] || '', oninput: e => { S.draft[id] = e.target.value; } });
    const out = h('div');
    const btn = h('button', { class: 'btn blue', disabled: !!S.busy[id], onclick: async () => {
      const t = ta.value.trim(); if (!t || S.busy[id]) return;
      S.busy[id] = true; btn.disabled = true;
      const say = k => set(out, h('p', { class: 'small' }, h('span', { class: 'spin' }), ` Claude בודק שוב לפי מה שכתבת… ${k ? secs(k) : ''}`));
      say(0);
      try { await go_(t, say); delete S.draft[id]; }
      catch (e) { console.error(e); set(out, h('div', { class: 'msg err' }, errText(e))); btn.disabled = false; }
      finally { S.busy[id] = false; }
    } }, 'שליחה ל־Claude');
    return [ta, h('div', { class: 'row', style: 'margin-top:8px' }, btn), out];
  }
  async function describePaths(q) {
    const res = results[q], qmap = (stu.map?.questions || []).find(x => x.q === q);
    const pgs = (qmap?.pages || [...new Set(res.parts.map(p => p.page))]).filter(p => pages[p - 1]);
    if (!pgs.length) throw { code: 'no_pages' };
    const bands = pgs.length * 2 <= maxImages() ? 2 : 1, vs = [];
    for (const p of pgs) for (const v of await G.views(pages[p - 1], bands)) vs.push({ ...v, page: p });
    const used = vs.slice(0, maxImages());
    const statement = (ex.understanding?.questions || []).find(x => x.q === q)?.statement;
    const parts = res.parts.map(p => ({ part: p.part, read: (p.steps || []).map(s => s.read).filter(Boolean) }));
    const out = await ask(G.pathPrompt({ q, statement, parts, views: used }), used.map(v => v.blob));
    const got = new Map((out?.paths || []).map(x => [String(x.part), String(x.path || '')]));
    if (!got.size) throw { code: 'invalid_json' };
    for (const p of res.parts) if (got.has(String(p.part))) p.path = got.get(String(p.part));
    save();
  }
  async function sendFeedback(q, comment, markIndex, onTick, dec) {
    const sentAs = JSON.stringify(results[q]);
    const res = results[q], qmap = (stu.map?.questions || []).find(x => x.q === q);
    const pgs = (qmap?.pages || [...new Set(res.parts.map(p => p.page))]).filter(p => pages[p - 1]);
    if (!pgs.length) throw { code: 'no_pages', message: 'לא נמצאו הדפים של השאלה' };
    const bands = pgs.length * 2 <= maxImages() ? 2 : 1, vs = [];
    for (const p of pgs) for (const v of await G.views(pages[p - 1], bands)) vs.push({ ...v, page: p });
    const used = vs.slice(0, maxImages());
    const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
    const previous = G.toPixels(res, used);
    const statement = (ex.understanding?.questions || []).find(x => x.q === q)?.statement;
    const out = await ask(G.feedbackPrompt({ q, points: gradeNow().points(q), rules: G.rulesFor(A.rules, topicOf(ex, q)), rubric: G.rubricSection(rubric, q), views: used, studentLabel: 'תלמיד/ה',
      sessionRules: await activeRules(), examNotes: [...(ex.setupNotes || []), ...(ex.notes || [])], statement, previous, comment,
      mark: markIndex != null ? { index: markIndex, mark: previous.marks?.[markIndex] } : null,
      decision: dec ? { index: dec.index, decision: { text: dec.decision.text, part: dec.decision.part, options: dec.decision.options } } : null }), used.map(v => v.blob), undefined, onTick);
    if (!Array.isArray(out.result?.parts)) throw { code: 'invalid_json' };
    snapshot(`תשובה של Claude להערה שלך על שאלה ${q}`);
    const oldPages = [...Array(pages.length)].map((_, i) => i + 1).filter(n => onPage(res, n));   // pages the old result touched
    healPositions(out.result, previous, used, markIndex);
    const before = JSON.stringify(res), pctBefore = G.score(res).pct;
    if (before !== sentAs) toast(`שינויים שעשית בשאלה ${q} בזמן ש־Claude חשב הוחלפו בתשובה שלו. אפשר להחזיר אותם עם ↶ ביטול.`);
    const nr = G.toPage(out.result, used, pgs); G.snapAll(nr, n => pages[n - 1]);
    // a decision she answered in her own words is settled by this answer: it must not wait for her again
    G.keepHerDecisions(res, nr, dec ? dec.decision : null);
    if (dec) nr.pending = (nr.pending || []).filter(d => !(d.chosen == null && d.part === dec.decision.part && d.text === dec.decision.text));
    nr.q = q; nr.firstPage = res.firstPage; nr.marks = nr.marks || [];
    const keptHers = G.keepHerMarks(res, nr, markIndex);   // a mark she placed herself stays, unless her comment was about it
    G.tidy(nr, n => pageH(pages[n - 1])); results[q] = nr; S.sel = null; save();
    stu.feedback = [...(stu.feedback || []), { q, comment, mark: markIndex ?? null, decision: dec ? dec.decision.text : null, answer: out.answer || '', rule: out.rule?.general !== false ? out.rule?.text || '' : '', at: Date.now() }];
    patch(sp, { feedback: stu.feedback });
    const rule = out.rule;
    const at = dec ? partPage(res, dec.decision.part) : markIndex != null ? res.marks?.[markIndex]?.page : null;
    const ansPage = pages[at - 1] ? at : res.firstPage;
    const pctAfter = G.score(nr).pct;
    const putBack = h('button', { class: 'btn sec', onclick: () => {
      snapshot(`החזרה כמו שהיה לפני התשובה של Claude`); const depth = S.undo.length; results[q] = JSON.parse(before); S.sel = null; save(); changed(q);
      putBack.closest('.answer')?.querySelector('.msg')?.remove();
      const row = putBack.parentNode, done = h('p', { class: 'small' }, '✓ חזר כמו שהיה לפני התגובה. אפשר לבטל עם ↶.');
      putBack.hidden = true; row.append(done);
      S.onUndo.push(() => { if (S.undo.length < depth) { done.remove(); putBack.hidden = false; return true; } });
    } }, 'לא מתאים לי, להחזיר כמו שהיה');
    S.answers[q] = { page: ansPage, el: h('div', { class: 'answer' }, h('b', {}, `Claude, על שאלה ${q}:`), h('div', { class: 'ans' }, G.iso(out.answer || 'עודכן.')),
      h('p', { class: 'delta' }, pctAfter === pctBefore ? `הציון של שאלה ${q} לא השתנה (${fmt(pctBefore)}%).` : h('span', {}, `שאלה ${q}: `, h('b', {}, `מ־${fmt(pctBefore)}% ל־${fmt(pctAfter)}%`))),
      h('div', { class: 'row' }, putBack),
      rule?.text && rule.general !== false ? h('div', { class: 'msg' }, h('p', {}, 'לשמור את זה ככלל?'), h('p', {}, h('b', {}, rule.text)),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: async ev => { await addRule(rule.text, ex.title); set(ev.target.closest('.msg'), '✓ נשמר ב„הכללים שלי”, לכל המבחנים מעכשיו.'); } }, 'כן, לכל המבחנים'),
          h('button', { class: 'btn sec', onclick: async ev => { ex.notes = [...(ex.notes || []), rule.text]; await patch(path('exams', eid), { notes: ex.notes }); set(ev.target.closest('.msg'), '✓ נשמר למבחן הזה בלבד.'); } }, 'רק למבחן הזה'),
          h('button', { class: 'lnk', onclick: ev => ev.target.closest('.msg').remove() }, 'רק לתלמיד הזה'))) : null,
      h('button', { class: 'lnk', onclick: () => { delete S.answers[q]; drawPanel(ansPage); } }, 'סגירה')) };
    oldPages.forEach(n => drawPage(n)); changed(q);
    drawPanel(ansPage); pnEls[ansPage - 1]?.scrollTo({ top: 0, behavior: 'smooth' });
    toast(`✓ Claude ענה על שאלה ${q}. התשובה מופיעה ליד דף ${ansPage}.` + (keptHers ? ` ${keptHers === 1 ? 'הסימון שהוספת נשאר' : 'הסימונים שהוספת נשארו'} במקום.` : ''));
  }

  async function approve() {
    stu.status = 'approved'; await flush(); stu.approvedGrade = gradeNow().round ?? null; await patch(sp, { approvedAt: Date.now(), approvedGrade: stu.approvedGrade });
    const fresh = (await list(path('exams', eid, 'students'))).sort((a, b) => (a.order || 0) - (b.order || 0));
    const at = fresh.findIndex(s => s.id === sid), after = fresh.slice(at + 1).find(s => s.status === 'review'), nx = after || fresh.find(s => s.status === 'review' && s.id !== sid);
    toast(nx && !after ? `המבחן אושר ✓ זה היה האחרון ברשימה, אז חוזרים ל${nx.name}, שעוד מחכה לך.` : nx ? `המבחן אושר ✓ עוברים ל${nx.name}.` : 'המבחן אושר ✓ אין עוד מבחנים שמחכים לך.'); confetti(nx ? 40 : 110);
    go(nx ? `paper-${eid}-${nx.id}` : 'exam-' + eid);
  }
  async function download(review) {
    toast('מכין את הקובץ…');
    const canv = pages.map((p, i) => G.render(p, i + 1, pagesFor(i + 1), { review, draft: drafts.has(i + 1), header: i + 1 === firstUsed() ? header() : null }).canvas);
    const g = gradeNow();
    const sum = G.summary(qList(), { student: stu.name, cls: ex.cls, exam: ex.title, finalLine: g.round != null ? [`ציון סופי: ${g.round}`] : [] });
    const bytes = await G.pdf([...canv, ...sum], `${ex.title} ${stu.name}`);
    await saveFile(`${stu.name} - ${ex.title}${review ? ' (עותק שלי)' : ''}.pdf`, new Blob([bytes], { type: 'application/pdf' }));
  }

  /* ---------------- keys ---------------- */
  const onKey = e => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    else if (e.key === 'Escape') { if (S.adding) { S.adding = false; drawTools(); pgEls.forEach(el => el.classList.remove('adding')); } else select(null); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel) { e.preventDefault(); const o = markOf(S.sel); if (o) remove(o); }
  };
  document.addEventListener('keydown', onKey);

  main.classList.add('wide'); leaveWide = true;
  const notes = [stu.map?.notes, stu.skipped?.length ? `שאלות שלא נמצאו במחוון ולא נבדקו: ${stu.skipped.join(', ')}` : ''].filter(Boolean);
  set(main, crumbs, h('div', { class: 'top' }, nameIn, nav),
    notes.length ? h('p', { class: 'small' }, notes.join(' · ')) : null,
    bar, histBox, h('div', { class: 'rows' }, pgRows),
    h('p', { class: 'small', style: 'margin-top:18px' }, `קיצורים: ${MAC ? 'Delete (⌫)' : 'Delete'} מוחק את הסימון שנבחר, ${KEY}Z מבטל, Esc סוגר.`), dangerZone());
  drawTools(); drawBar();
  for (let n = 1; n <= pages.length; n++) drawPage(n);
  drawBar();
  onLeave(() => { document.removeEventListener('keydown', onKey); document.documentElement.style.removeProperty('--barh'); if (S.saveT) flush(); });
}
function pageThumbs(stu) {
  const box = h('div', { class: 'pgs', style: 'margin-top:22px;grid-template-columns:repeat(auto-fill,minmax(160px,1fr))' });
  (stu.pages || []).forEach(p => { const img = h('img', { src: blobUrl(p.asset), alt: 'דף', style: `width:100%;border-radius:6px;box-shadow:0 2px 8px #0002;transform:rotate(${p.rotate || 0}deg)` }); box.append(img); });
  return box;
}

async function saveFile(filename, blob) {
  if (A.dl) { try { await A.dl.save({ filename, data: blob }); return; } catch (e) { console.error(e); } }
  const a = h('a', { href: URL.createObjectURL(blob), download: filename }); document.body.append(a); a.click(); a.remove();
}

async function paperPdf(ex, s) {      // the corrected paper, as the student gets it
  const pages = await Promise.all(s.pages.map(pageCanvas));
  const rs = Object.values(s.results || {}).filter(r => r?.parts).sort((a, b) => a.q - b.q);
  const drafts = new Set((s.map?.pages || []).filter(p => p.draft).map(p => p.page));
  const on = n => rs.filter(r => (r.marks || []).some(m => m.page === n) || (r.parts || []).some(p => p.page === n) || r.total?.page === n || (r.pageNotes || []).some(x => x.page === n) || r.firstPage === n);
  let first = 1; for (let i = 1; i <= pages.length; i++) if (on(i).length) { first = i; break; }
  const gr = G.grade(s.results, s, ex);
  const head = { title: `ציון: ${gr.round}`, lines: rs.map(r => `שאלה ${r.q}: ${fmt(G.score(r).pct)}%` + (gr.extra.includes(r.q) ? ' (לא נספרת)' : '')) };
  const canv = pages.map((p, i) => G.render(p, i + 1, on(i + 1), { draft: drafts.has(i + 1), header: i + 1 === first ? head : null }).canvas);
  const sum = G.summary(rs, { student: s.name, cls: ex.cls, exam: ex.title, finalLine: [`ציון סופי: ${gr.round}`, ...(gr.extra.length ? [`${gr.extra.length === 1 ? 'שאלה ' + gr.extra[0] + ' נבדקה' : 'שאלות ' + gr.extra.join(', ') + ' נבדקו'} ללמידה בלבד ולא ${gr.extra.length === 1 ? 'נכנסה' : 'נכנסו'} לציון.`] : [])] });
  const bytes = await G.pdf([...canv, ...sum], `${ex.title} ${s.name}`);
  canv.forEach(c => c.width = 0);
  return bytes;
}

/* ------------------------------------------------------------ screen: grades table */
const topicOf = (ex, q) => (ex.understanding?.questions || []).find(x => String(x.q) === String(q))?.topic || '';
async function vTable(eid) {
  const ex = await getDoc(path('exams', eid));
  if (!ex) return go('exams');
  await syncPeople();
  const people = new Map((await list(path('people')).catch(soft([]))).map(p => [p.id, p]));
  const home = s => people.get(s.pid)?.homeroom || '';
  const ui = await getDoc(path('settings', 'table')).catch(soft(null));
  const byHome = ui?.order === 'home';
  const abc = (a, b) => a.name.localeCompare(b.name, 'he');
  const st = (await list(path('exams', eid, 'students'))).sort(byHome ? (a, b) => (home(a) || 'תתת').localeCompare(home(b) || 'תתת', 'he') || abc(a, b) : abc);
  const setOrder = async o => { await put(path('settings', 'table'), { order: o }); route(); };
  const qn = [...new Set(st.flatMap(s => Object.keys(s.results || {}).map(Number)))].sort((a, b) => a - b);
  const g = s => (s.status === 'review' || s.status === 'approved') ? G.grade(s.results, s, ex).round : null;
  const out = h('div');
  function copy(text, what) {
    const ta = h('textarea', { class: 'copy', readonly: true }, text);
    navigator.clipboard?.writeText(text).then(() => toast(`✓ ${what} הועתקו. עכשיו מדביקים במשוב.`), () => {
      set(out, h('p', {}, `סמני את הטקסט והעתיקי (${KEY}C):`), ta); ta.focus({ preventScroll: true }); ta.select();
    });
    if (!navigator.clipboard) { set(out, h('p', {}, `סמני את הטקסט והעתיקי (${KEY}C):`), ta); ta.focus({ preventScroll: true }); ta.select(); }
  }
  const zipBtn = h('button', { class: 'btn sec', onclick: async () => {
    const ok = st.filter(s => s.status === 'approved'); if (!ok.length) { toast('עוד אין מבחנים מאושרים. ה־ZIP כולל רק מבחנים שאישרת.'); set(out, h('div', { class: 'msg warn' }, 'עוד אין מבחנים מאושרים. ה־ZIP כולל רק מבחנים שאישרת: פותחים כל מבחן ולוחצים „אישור המבחן”.')); return; }
    zipBtn.disabled = true; const zip = new JSZip();
    for (const [k, s] of ok.entries()) {
      zipBtn.textContent = `מכין ${k + 1} מתוך ${ok.length}…`;
      zip.file(`${s.name}.pdf`, await paperPdf(ex, s));
    }
    zipBtn.textContent = 'מכין קובץ…';
    await saveFile(`${ex.title} - מבחנים מתוקנים.zip`, await zip.generateAsync({ type: 'blob' }));
    zipBtn.disabled = false; zipBtn.textContent = 'הורדת כל המבחנים המאושרים (ZIP)';
  } }, 'הורדת כל המבחנים המאושרים (ZIP)');
  const notAll = st.some(s => s.status !== 'approved');
  const graded = st.filter(s => g(s) != null);
  const avg = xs => xs.length ? fmt(Math.round(xs.reduce((a, b) => a + b, 0) / xs.length * 10) / 10) : '';
  const avgRow = () => h('tfoot', {}, h('tr', { class: 'avg' }, h('td', { 'data-l': '' }, h('b', {}, 'ממוצע')), byHome ? h('td', {}, '') : null,
    qn.map(q => { const xs = graded.filter(s => s.results?.[q]?.parts).map(s => G.score(s.results[q]).pct); return h('td', { class: 'ltr', 'data-l': 'שאלה ' + q }, xs.length ? avg(xs) + '%' : ''); }),
    h('td', { 'data-l': 'ציון' }, h('b', {}, avg(graded.map(g)))), h('td', {}, '')));
  /* ---------------- what the class did: question choice, weak parts, mistakes many made, lessons ---------------- */
  const insightsBox = h('div', { class: 'insights' });
  {
    const und = ex.understanding?.questions || [];
    const topic = q => und.find(x => String(x.q) === String(q))?.topic || '';
    const allQ = [...new Set([...und.map(x => +x.q), ...qn])].filter(q => !isNaN(q)).sort((a, b) => a - b);
    const N = graded.length;
    const answered = q => graded.filter(s => s.results?.[q]?.parts);
    const pctOf = (s, q) => G.score(s.results[q]).pct;
    const bar = (v, max, low) => h('div', { class: 'tbar' }, v > 0 ? h('i', { style: `width:${max ? Math.max(2, v / max * 100) : 0}%`, class: low ? 'low' : '' }) : null);
    // 1. which questions they chose
    const choice = allQ.map(q => { const a = answered(q); return { q, n: a.length, avg: a.length ? Math.round(a.reduce((x, s) => x + pctOf(s, q), 0) / a.length) : null }; });
    // 2. parts: was there a choice inside a question, and which parts were weak
    const partRows = [], choiceParts = [];
    for (const q of allQ) {
      const a = answered(q); if (!a.length) continue;
      const names = [...new Set(a.flatMap(s => s.results[q].parts.map(p => p.part)))];
      const per = names.map(part => {
        const did = a.filter(s => { const r = s.results[q], p = r.parts.find(x => x.part === part); if (!p) return false;
          const got = G.score(r).parts.find(x => x.part === part)?.got || 0; return got > 0 || (r.marks || []).some(m => m.part === part && m.kind !== 'ok'); });
        const sc = a.filter(s => s.results[q].parts.some(x => x.part === part)).map(s => { const pp = G.score(s.results[q]).parts.find(x => x.part === part); return pp && pp.max ? pp.got / pp.max * 100 : 0; });
        return { q, part, did: did.length, of: a.length, avg: sc.length ? Math.round(sc.reduce((x, y) => x + y, 0) / sc.length) : 0, n: sc.length };
      });
      // a choice between parts looks like two parts that each only some answered, adding up to about everyone
      const part_ = per.filter(x => x.did < x.of * 0.85);
      if (part_.some((x, i) => part_.slice(i + 1).some(y => x.did + y.did >= x.of * 0.8 && x.did + y.did <= x.of * 1.2))) choiceParts.push({ q, per });
      partRows.push(...per.filter(x => x.n >= Math.min(3, N)));
    }
    const weak = partRows.sort((a, b) => a.avg - b.avg).slice(0, 6);
    // 3. the same step lost by many students
    const lostMap = new Map();
    for (const s of graded) for (const q of qn) { const r = s.results?.[q]; if (!r?.parts) continue;
      for (const p of r.parts) p.steps.forEach((stp, j) => { if (!(+stp.score < +stp.weight)) return;
        const k = `${q}|${p.part}|${j}`, o = lostMap.get(k) || { q, part: p.part, step: stp.name || `שלב ${j + 1}`, n: 0, lost: 0, why: [] };
        o.n++; o.lost += (+stp.weight - +stp.score); if (stp.why && o.why.length < 6 && !o.why.includes(stp.why)) o.why.push(stp.why); lostMap.set(k, o); }); }
    const common = [...lostMap.values()].filter(o => o.n >= 2 && o.n >= N * 0.25).sort((a, b) => b.n - a.n || b.lost - a.lost).slice(0, 8);
    const sumOut = h('div');
    const drawSum = () => {
      const I = ex.insights;
      if (!I) { set(sumOut, h('p', { class: 'small' }, 'Claude יכול לקרוא את כל ההורדות במבחן (בלי השמות ובלי הדפים עצמם) ולכתוב: אילו טעויות חזרו, מה כדאי להגיד לתלמידים, ומה אפשר לשפר להבא. זה מהיר ולוקח מעט מהמנוי.'),
        h('button', { class: 'btn blue', disabled: N < 2, onclick: summarize }, N < 2 ? 'אחרי שיהיו לפחות 2 מבחנים בדוקים' : 'לסכם את המבחן עם Claude')); return; }
      const lessons = (I.lessons || []).join('\n');
      set(sumOut,
        I.common?.length ? h('div', {}, h('h4', {}, 'טעויות שחזרו אצל הרבה תלמידים'), h('ul', {}, I.common.map(c => h('li', {}, c.q ? h('b', {}, `שאלה ${c.q}${c.part ? ', סעיף ' + c.part : ''}: `) : null, c.text, c.count ? h('span', { class: 'small' }, ` (${c.count === 1 ? 'תלמיד אחד' : c.count + ' תלמידים'})`) : null)))) : null,
        I.lessons?.length ? h('div', {}, h('h4', {}, 'מה להגיד לתלמידים על המבחן'), h('ul', {}, I.lessons.map(l => h('li', {}, l))),
          h('button', { class: 'btn sec mini', onclick: () => copyText(`מה כדאי לקחת מהמבחן ${ex.title}:\n` + (I.lessons || []).map(l => '• ' + l).join('\n'), '✓ הועתק. אפשר להדביק בהודעה לתלמידים.', sumOut) }, 'העתקה, לשלוח לתלמידים')) : null,
        I.next?.length ? h('div', {}, h('h4', {}, 'מה אפשר לשפר להבא'), h('ul', {}, I.next.map(l => h('li', {}, l)))) : null,
        h('p', { class: 'small' }, `נכתב ב־${new Date(I.at).toLocaleDateString('he-IL')}, מתוך ${I.n === 1 ? 'מבחן אחד' : I.n + ' מבחנים'}. `, h('button', { class: 'lnk', onclick: summarize }, 'לכתוב שוב'), lessons ? '' : ''));
    };
    async function summarize() {
      if (!A.sample) { toast('אין חיבור ל־Claude בתצוגה הזו.'); return; }
      set(sumOut, h('p', {}, h('span', { class: 'spin' }), ' Claude קורא את ההורדות של כל הכיתה…'));
      const data = {
        exam: ex.title, papers: N,
        questions: choice.map(c => ({ q: c.q, topic: topic(c.q), answeredBy: c.n, average: c.avg })),
        lostPoints: [...lostMap.values()].sort((a, b) => b.n - a.n).slice(0, 40).map(o => ({ q: o.q, part: o.part, step: o.step, students: o.n, avgLost: Math.round(o.lost / o.n * 10) / 10, why: o.why })),
        fixes: graded.flatMap(s => qn.flatMap(q => (s.results?.[q]?.marks || []).filter(m => m.kind === 'deduct' && m.fix).map(m => `${q}${m.part}: ${m.fix}`))).slice(0, 150),
      };
      try {
        const out = await ask(`You help a high-school math teacher in Israel look back at one exam her class took.
Below is what the grading found, for the whole class, with no student names: which questions were chosen, where points were lost, why, and the corrections written on the papers.
Write in Hebrew, short and concrete (topic, kind of mistake), and only from the data:
- "common": up to 6 mistakes that many students made: {"q": question number, "part": part or "", "text": the mistake, "count": how many students};
- "lessons": 3 to 6 short lines to tell the students about this exam (what to remember, what to check next time), addressed to the students, warm and clear;
- "next": 2 to 5 short lines for the teacher: what to practise again in class, or what to change next time.
Answer only JSON: {"common": [...], "lessons": [...], "next": [...]}

EXAM SUMMARY DATA:
${JSON.stringify(data)}`);
        const clean = a => (Array.isArray(a) ? a : []).slice(0, 8);
        ex.insights = { common: clean(out.common).map(c => ({ q: c.q ?? '', part: c.part || '', text: String(c.text || ''), count: +c.count || 0 })).filter(c => c.text),
          lessons: clean(out.lessons).map(String).filter(Boolean), next: clean(out.next).map(String).filter(Boolean), at: Date.now(), n: N };
        await patch(path('exams', eid), { insights: ex.insights });
      } catch (e) { console.error(e); set(sumOut, h('div', { class: 'msg err' }, errText(e)), h('button', { class: 'btn sec', onclick: summarize }, 'לנסות שוב')); return; }
      drawSum();
    }
    drawSum();
    set(insightsBox, N ? [
      h('h2', {}, 'סיכום המבחן'),
      h('div', { class: 'cols2' },
        h('div', { class: 'box' }, h('h3', {}, 'אילו שאלות בחרו'),
          h('div', { class: 'topics' }, choice.map(c => h('div', { class: 'topic' }, h('span', {}, `שאלה ${c.q}`, topic(c.q) ? h('span', { class: 'small' }, ' · ' + topic(c.q)) : null),
            bar(c.n, N), h('b', {}, `${c.n}`), h('span', { class: 'small' }, c.avg != null ? `ממוצע ${c.avg}%` : 'אף אחד')))),
          h('p', { class: 'small' }, `מתוך ${N} מבחנים שנבדקו. הפס = כמה תלמידים ענו על השאלה.`),
          choiceParts.length ? [h('h4', {}, 'בחירה בין סעיפים'), choiceParts.map(cp => h('p', {}, h('b', {}, `שאלה ${cp.q}: `), cp.per.map(x => `סעיף ${x.part}: ${x.did}`).join(' · ')))] : null),
        h('div', { class: 'box' }, h('h3', {}, 'הסעיפים החלשים'),
          weak.length ? h('div', { class: 'topics' }, weak.map(w => h('div', { class: 'topic' }, h('span', {}, `שאלה ${w.q}, סעיף ${w.part}`), bar(w.avg, 100, w.avg < 60), h('b', {}, w.avg + '%'), h('span', { class: 'small' }, w.n === 1 ? 'תלמיד אחד' : `${w.n} תלמידים`))))
            : h('p', { class: 'small' }, 'עוד אין מספיק מבחנים.'),
          h('p', { class: 'small' }, 'הממוצע בכל סעיף, מכל מי שענה עליו. החלשים למעלה. פס אדום = ממוצע מתחת ל־60%.'))),
      common.length ? h('div', { class: 'box', style: 'margin-top:16px' }, h('h3', {}, 'איפה הרבה תלמידים איבדו נקודות'),
        h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, h('th', {}, 'שאלה'), h('th', {}, 'שלב'), h('th', {}, 'תלמידים'), h('th', {}, 'הורדה ממוצעת'))),
          h('tbody', {}, common.map(o => h('tr', {}, h('td', {}, `${o.q}${o.part ? ' · ' + o.part : ''}`), h('td', { 'data-l': 'שלב' }, o.step, o.why[0] ? h('div', { class: 'small' }, o.why[0].length > 120 ? o.why[0].slice(0, 117) + '…' : o.why[0]) : null),
            h('td', { 'data-l': 'תלמידים' }, `${o.n} מתוך ${N}`), h('td', { 'data-l': 'הורדה ממוצעת', class: 'ltr' }, `−${fmt(Math.round(o.lost / o.n * 10) / 10)}%`)))))) : null,
      h('div', { class: 'box', style: 'margin-top:16px' }, h('h3', {}, 'טעויות נפוצות, לקחים לתלמידים ומה לשפר'), sumOut),
    ] : null);
  }
  set(main,
    h('div', { class: 'crumbs' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' ‹ ', h('a', { href: '#exam-' + eid }, ex.title), ' ‹ טבלת ציונים'),
    h('h1', {}, 'טבלת ציונים וסיכום'),
    h('p', { class: 'lead' }, 'הציון מעוגל כלפי מעלה. בחרי את הסדר שבו התלמידים מופיעים במשוב, כדי שההדבקה תתאים.'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'סדר התלמידים' }, h('span', {}, 'סדר: '),
      h('button', { class: byHome ? '' : 'on', 'aria-pressed': String(!byHome), onclick: () => setOrder('abc') }, 'כל הקבוצה לפי א״ב'),
      h('button', { class: byHome ? 'on' : '', 'aria-pressed': String(byHome), onclick: () => setOrder('home') }, 'לפי כיתת אם, ובתוכה א״ב')),
    byHome && st.some(s => !home(s)) ? h('p', { class: 'small' }, 'לחלק מהתלמידים לא רשומה כיתת אם, והם בסוף. אפשר להוסיף אותה ב„התלמידים שלי”.') : null,
    notAll ? h('div', { class: 'msg warn' }, 'יש מבחנים שעוד לא אישרת. הציון שלהם עלול להשתנות.') : null,
    h('div', { class: 'box scroll gtab', style: 'margin-top:20px' }, h('table', { class: 'stack' },
      h('thead', {}, h('tr', {}, h('th', {}, 'שם'), byHome ? h('th', {}, 'כיתת אם') : null, qn.map(q => h('th', {}, 'שאלה ' + q)), h('th', {}, 'ציון'), h('th', {}, 'מצב'))),
      h('tbody', {}, st.map(s => h('tr', {},
        h('td', {}, h('a', { href: `#paper-${eid}-${s.id}` }, s.name)), byHome ? h('td', { 'data-l': 'כיתת אם' }, home(s)) : null,
        qn.map(q => h('td', { class: 'ltr' }, s.results?.[q]?.parts ? fmt(G.score(s.results[q]).pct) + '%' : '')),
        h('td', {}, h('b', {}, g(s) ?? '')), h('td', {}, (ST[s.status] || ST.new)[1], paperFlags(s, ex).map(t => h('div', { class: 'small warnc' }, '⚠ ' + t)))))),
      avgRow())),
    h('p', { class: 'small' }, `הממוצע מחושב מ־${graded.length} מבחנים שנבדקו${graded.length < st.length ? ` (מתוך ${st.length})` : ''}, לפי הציונים המעוגלים.`),
    h('div', { class: 'row', style: 'margin-top:20px' },
      h('button', { class: 'btn', onclick: () => copy(st.map(s => g(s) ?? '').join('\n'), 'הציונים') }, 'העתקת עמודת הציונים'),
      h('button', { class: 'btn sec', onclick: () => copy(st.map(s => `${s.name}\t${g(s) ?? ''}`).join('\n'), 'השמות והציונים') }, 'העתקת שמות וציונים'),
      zipBtn),
    h('p', { class: 'small' }, `במשוב: פותחים את הזנת הציונים של המבחן, לוחצים על התא של התלמיד הראשון ומדביקים (${KEY}V). כדאי לוודא שהסדר זהה.`),
    out, insightsBox);
}

/* ------------------------------------------------------------ students (people) across exams */
// A person is one student of hers. An exam paper points to its person by pid.
// The level (units) belongs to the person and can change during the year; each exam keeps its own level.
const unitsText = u => u ? `${u} יח׳` : '';
function unitsSelect(id, value) {
  return h('select', { id }, h('option', { value: '' }, 'לבחור…'), ['5', '4', '3'].map(u => h('option', { value: u, selected: u === String(value) }, unitsText(u))));
}
const norm = t => (t || '').replace(/\.(pdf|jpe?g|png)$/i, '').replace(/[_\-.,()]+/g, ' ').replace(/["'״׳`]/g, '').replace(/\s+/g, ' ').trim();
const niceName = file => norm(file) || 'תלמיד';
const toks = t => norm(t).split(' ').filter(w => w && !/\d/.test(w));
const unitsOf = (people, pid) => people.find(p => p.id === pid)?.units || '';
function nameScore(file, p) {
  if (norm(file) === norm(p.name)) return 1;
  const f = toks(file), n = toks(p.name);
  if (!n.length || !f.length) return 0;
  const hit = n.filter(w => f.includes(w)).length, extra = f.filter(w => !n.includes(w)).length;
  if (hit === n.length) return extra ? 0.85 : 0.9 + n.length / 100;   // more words in the file than in the name: ask her first
  if (extra) return hit ? 0.3 : 0;      // the same first name with another last name is another student (her report)
  return hit / Math.max(n.length, f.length);
}
const rankPeople = (file, people) => [...people].sort((a, b) => nameScore(file, b) - nameScore(file, a) || (a.active === false) - (b.active === false) || a.name.localeCompare(b.name, 'he'));
function matchPerson(file, people) {
  const sc = people.map(p => [p, nameScore(file, p)]).filter(x => x[1] >= 0.5).sort((a, b) => b[1] - a[1]);
  if (!sc.length) return null;
  const tie = sc[1] && sc[1][1] === sc[0][1];
  return { p: sc[0][0], sure: sc[0][1] >= 0.9 && !tie };
}
// a file's pages as stored images; say(i, n) reports progress
async function scanPages(f, say) {
  const pages = [];
  const keep = async c => {
    const blob = await G.jpeg(c, 4.2e6, 0.72);
    const a = await A.assets.upload(blob);
    A.urls.set(a.id, URL.createObjectURL(blob));
    pages.push({ asset: a.id, w: c.width, h: c.height, rotate: 0 });
  };
  if (/pdf/i.test(f.type) || /\.pdf$/i.test(f.name)) await G.pdfEach(f, async (c, i, n) => { say?.(i, n); await keep(c); });
  else { say?.(1); await keep(await G.imagePage(f)); }
  return pages;
}
// a new scan for a paper that is already here: same student and place in the list, graded again from the start
async function replaceScan(sp, old, f, say) {
  const pages = await scanPages(f, say);
  const { id, name, pid, order, created } = old;
  await put(sp, { id, name, pid: pid || '', order, created, replaced: Date.now(), status: 'new', pages, results: {} });
  if (A.assets) for (const p of old.pages || []) await A.assets.delete(p.asset).catch(soft());
}
async function newPerson(d) {
  const id = newId();
  await put(path('people', id), { id, name: d.name, units: d.units || '', homeroom: d.homeroom || '', notes: '', active: true, created: Date.now(), unitsLog: d.units ? [{ units: d.units, date: today() }] : [] });
  return id;
}
// papers from before profiles existed: give each one its person, by exact name, or a new person
let synced = 0;
/* One name for a student: the person's. A paper whose name says otherwise was renamed before renaming moved it
 * (the old way kept it in the old profile). Clear cases are fixed here, by the same rule as a rename now:
 * another person has that name → the paper goes there; the paper is the person's only one → the person is renamed.
 * Anything else is hers to decide: A.nameCheck lists it on the students screen. */
async function syncPeople(force) {
  if (!force && Date.now() - synced < 15000) return;
  synced = Date.now();
  const people = await list(path('people')).catch(soft([]));
  const byName = new Map(people.map(p => [norm(p.name), p])), byId = new Map(people.map(p => [p.id, p]));
  const papers = [];
  for (const ex of await list(path('exams')).catch(soft([])))
    for (const s of await list(path('exams', ex.id, 'students')).catch(soft([]))) papers.push({ ex, s, sp: path('exams', ex.id, 'students', s.id) });
  for (const x of papers) {
    if (x.s.pid && byId.has(x.s.pid)) continue;
    let p = byName.get(norm(x.s.name));
    if (!p) { const id = await newPerson({ name: x.s.name, units: x.ex.units || '' }); p = { id, name: x.s.name }; byName.set(norm(x.s.name), p); byId.set(id, p); }
    x.s.pid = p.id; await patch(x.sp, { pid: p.id });
  }
  const check = [];
  for (const x of papers) {
    const p = byId.get(x.s.pid); if (!p || norm(p.name) === norm(x.s.name)) continue;
    const other = byName.get(norm(x.s.name));
    const rest = papers.filter(y => y !== x && y.s.pid === p.id);
    if (other && other.id !== p.id) { x.s.pid = other.id; await patch(x.sp, { pid: other.id }); }
    else if (!rest.length) { byName.delete(norm(p.name)); p.name = x.s.name; byName.set(norm(p.name), p); await patch(path('people', p.id), { name: p.name }); }
    else if (rest.every(y => norm(y.s.name) === norm(x.s.name))) { p.name = x.s.name; await patch(path('people', p.id), { name: p.name }); }   // all its papers agree on the new name
    else check.push({ eid: x.ex.id, exam: x.ex.title, sid: x.s.id, name: x.s.name, pid: p.id, pname: p.name });
  }
  A.nameCheck = check;
}
// every paper of one person, newest first, with what is needed to show it
async function papersOf(pid) {
  const out = [];
  for (const ex of await list(path('exams')).catch(soft([]))) {
    for (const s of await list(path('exams', ex.id, 'students')).catch(soft([]))) {
      if (s.pid !== pid) continue;
      const done = s.status === 'review' || s.status === 'approved';
      const gr = done ? G.grade(s.results, s, ex) : null;
      const qs = Object.values(s.results || {}).filter(r => r?.parts).sort((a, b) => a.q - b.q)
        .map(r => ({ q: r.q, pct: G.score(r).pct, topic: (ex.understanding?.questions || []).find(x => String(x.q) === String(r.q))?.topic || '', r }));
      out.push({ ex, s, done, grade: gr?.round ?? null, qs });
    }
  }
  return out.sort((a, b) => (b.ex.date || '').localeCompare(a.ex.date || '') || (b.ex.created || 0) - (a.ex.created || 0));
}

/* a paper whose name is not its profile's, and it is not clear which is right */
function nameChecks() {
  const xs = A.nameCheck || []; if (!xs.length) return null;
  return h('div', { class: 'msg warn', style: 'margin:14px 0' }, h('p', {}, h('b', {}, xs.length === 1 ? 'מבחן אחד רשום בשם אחר מהפרופיל שלו:' : `${xs.length} מבחנים רשומים בשם אחר מהפרופיל שלהם:`)),
    xs.map(x => h('div', { class: 'row', style: 'margin:6px 0;gap:8px' },
      h('span', {}, `במבחן „${x.exam}” כתוב `, h('b', {}, x.name), ', והוא בפרופיל של ', h('a', { href: '#student-' + x.pid }, x.pname), '.'),
      h('button', { class: 'opt', onclick: async () => { const id = await newPerson({ name: x.name }); await patch(path('exams', x.eid, 'students', x.sid), { pid: id }); toast(`✓ נפתח פרופיל חדש: ${x.name}`); synced = 0; route(); } }, `אלה שני תלמידים: פרופיל חדש ל${x.name}`),
      h('button', { class: 'opt', onclick: async () => { await patch(path('exams', x.eid, 'students', x.sid), { name: x.pname }); toast(`✓ המבחן נקרא עכשיו ${x.pname}`); synced = 0; route(); } }, `זה אותו תלמיד: לקרוא למבחן ${x.pname}`))));
}
/* ------------------------------------------------------------ screen: my students */
async function vStudents(tab) {
  await syncPeople(true);
  const people = (await list(path('people'))).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const counts = new Map();
  for (const ex of await list(path('exams')).catch(soft([])))
    for (const s of await list(path('exams', ex.id, 'students')).catch(soft([]))) if (s.pid) counts.set(s.pid, (counts.get(s.pid) || 0) + 1);
  const away = tab === 'away';
  const shown = people.filter(p => (p.active === false) === away);
  const levels = [...new Set(people.filter(p => p.active !== false).map(p => p.units).filter(Boolean))].sort().reverse();
  const msg = h('div', { class: 'msg' });
  const name = h('input', { id: 'pName', placeholder: 'שם פרטי ושם משפחה' });
  const units = unitsSelect('pUnits', A.lastUnits || levels[0] || '');
  const home = h('input', { id: 'pHome', placeholder: 'למשל: יא3' });
  const add = async () => {
    const n = name.value.trim(); if (!n) { name.focus(); return; }
    if (people.some(p => norm(p.name) === norm(n))) { msg.className = 'msg warn'; set(msg, 'יש כבר תלמיד בשם הזה ברשימה.'); return; }
    await newPerson({ name: n, units: units.value, homeroom: home.value.trim() }); toast('✓ נוסף לרשימה'); route();
  };
  const many = h('textarea', { rows: 5, placeholder: 'שם בכל שורה. אפשר להדביק עמודת שמות ממשוב.' });
  const addMany = async () => {
    const names = many.value.split('\n').map(l => l.split('\t')[0].trim()).filter(Boolean);
    let n = 0; const have = new Set(people.map(p => norm(p.name)));
    for (const x of names) if (!have.has(norm(x))) { await newPerson({ name: x, units: units.value }); have.add(norm(x)); n++; }
    const dup = names.length - n;
    toast(`✓ ${n === 1 ? 'נוסף תלמיד אחד' : `נוספו ${n} תלמידים`}${dup ? ` (${dup === 1 ? 'אחד כבר היה' : dup + ' כבר היו'} ברשימה)` : ''}`); route();
  };
  const row = p => h('tr', {},
    h('td', {}, h('a', { href: '#student-' + p.id }, p.name)),
    h('td', { 'data-l': 'רמה' }, unitsText(p.units) || h('span', { class: 'muted' }, 'לא נבחר')),
    h('td', { 'data-l': 'כיתת אם' }, p.homeroom || ''),
    h('td', { 'data-l': 'מבחנים' }, String(counts.get(p.id) || 0)));
  const groups = away ? [['', shown]] : [...levels.map(u => [u, shown.filter(p => p.units === u)]), ['', shown.filter(p => !p.units)]].filter(g => g[1].length);
  set(main,
    h('div', { class: 'top' }, h('div', {}, h('h1', {}, 'התלמידים שלי'),
      h('p', { class: 'lead' }, 'כל תלמיד מופיע כאן פעם אחת, עם כל המבחנים שלו. תלמיד חדש נוסף לבד כשמעלים מבחן שלו, ואפשר גם להוסיף ידנית.'))),
    nameChecks(),
    h('div', { class: 'seg', role: 'tablist' },
      h('a', { class: away ? '' : 'on', href: '#students' }, `בקבוצה שלי (${people.filter(p => p.active !== false).length})`),
      h('a', { class: away ? 'on' : '', href: '#students-away' }, `יצאו מהקבוצה (${people.filter(p => p.active === false).length})`)),
    shown.length ? groups.map(([u, ps]) => h('div', { class: 'box scroll', style: 'margin-top:16px' },
      groups.length > 1 || u ? h('h3', {}, u ? `${unitsText(u)} · ${ps.length}` : `בלי רמה · ${ps.length}`) : null,
      h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, h('th', {}, 'שם'), h('th', {}, 'רמה'), h('th', {}, 'כיתת אם'), h('th', {}, 'מבחנים'))), h('tbody', {}, ps.map(row)))))
      : h('div', { class: 'box', style: 'text-align:center;margin-top:16px' }, emptyArt(), h('p', { class: 'lead' }, away ? 'אין כאן אף אחד. תלמיד שעבר לקבוצה אחרת יופיע כאן, עם המבחנים שכבר בדקת.' : 'עוד אין תלמידים. הם נוספים לבד כשמעלים מבחנים, או כאן למטה.')),
    away ? null : h('details', { class: 'box addp', style: 'margin-top:20px' }, h('summary', {}, '+ הוספת תלמידים'),
      h('div', { class: 'row', style: 'margin-top:14px;gap:14px' },
        h('div', { class: 'field' }, h('label', { for: 'pName' }, 'שם'), name),
        h('div', { class: 'field' }, h('label', { for: 'pUnits' }, 'רמה'), units),
        h('div', { class: 'field' }, h('label', { for: 'pHome' }, 'כיתת אם (לא חובה)'), home),
        h('button', { class: 'btn', onclick: add }, 'הוספה')),
      h('p', { class: 'small', style: 'margin-top:16px' }, 'או כמה ביחד, כולם באותה רמה:'), many,
      h('div', { class: 'row' }, h('button', { class: 'btn sec', onclick: addMany }, 'להוסיף את כל השמות'))),
    msg);
}

/* ------------------------------------------------------------ screen: one student */
async function vStudent(pid) {
  const pp = path('people', pid);
  const p = await getDoc(pp);
  if (!p) return go('students');
  const papers = await papersOf(pid);
  const done = papers.filter(x => x.done);
  const save = d => { Object.assign(p, d); return patch(pp, d); };

  const nameIn = h('input', { value: p.name, class: 'namein', 'aria-label': 'שם התלמיד', onchange: async e => {
    const n = e.target.value.trim(); if (!n || n === p.name) return;
    const other = (await list(path('people')).catch(soft([]))).find(o => o.id !== pid && norm(o.name) === norm(n));
    if (other) {   // the same student twice: offer to join them (her report)
      e.target.closest('.top').after(h('div', { class: 'msg ask' },
        `כבר יש ברשימה תלמיד בשם ${other.name}. אם זה אותו תלמיד, אפשר לאחד: כל המבחנים יעברו לפרופיל שלו, והפרופיל הזה יימחק.`,
        h('div', { class: 'row', style: 'margin-top:10px' },
          h('button', { class: 'btn', onclick: async ev => {
            ev.target.disabled = true;
            for (const x of papers) await patch(path('exams', x.ex.id, 'students', x.s.id), { name: other.name, pid: other.id });
            if (p.notes && !(other.notes || '').includes(p.notes)) await patch(path('people', other.id), { notes: [other.notes, p.notes].filter(Boolean).join('\n') });
            await del(pp); toast('✓ הפרופילים אוחדו'); go('student-' + other.id);
          } }, 'לאחד לתלמיד אחד'),
          h('button', { class: 'lnk', onclick: ev => { e.target.value = p.name; ev.target.closest('.ask').remove(); } }, 'לא, אלה שני תלמידים שונים'))));
      return;
    }
    await save({ name: n });
    for (const x of papers) await patch(path('exams', x.ex.id, 'students', x.s.id), { name: n });
    toast('✓ השם עודכן, גם בכל המבחנים שלו');
  } });
  const units = unitsSelect('sUnits', p.units);
  units.onchange = async () => {
    if (units.value === (p.units || '')) return;
    const log = [...(p.unitsLog || []), { units: units.value, date: today() }];
    await save({ units: units.value, unitsLog: log }); toast(`✓ מעכשיו ${unitsText(units.value)}. המבחנים הקודמים לא משתנים.`); route();
  };
  const home = h('input', { id: 'sHome', value: p.homeroom || '', placeholder: 'למשל: יא3', onchange: e => save({ homeroom: e.target.value.trim() }).then(() => toast('✓ נשמר')) });
  let nt; const notes = h('textarea', { id: 'sNotes', rows: 4, placeholder: 'למשל: הארכת זמן, הקראה, מה לשים לב אליו', oninput: e => { clearTimeout(nt); nt = setTimeout(() => save({ notes: e.target.value }), 600); } }, p.notes || '');

  // per topic, over all checked exams
  const topics = new Map();
  for (const x of done) for (const q of x.qs) { const k = q.topic || `שאלה ${q.q}`; const t = topics.get(k) || []; t.push(q.pct); topics.set(k, t); }
  const avg = xs => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
  const tlist = [...topics].map(([k, xs]) => [k, avg(xs), xs.length]).sort((a, b) => a[1] - b[1]);
  const grades = done.filter(x => x.grade != null).map(x => x.grade);
  const trend = grades.length >= 2 ? grades[0] - grades[1] : null;

  const dl = async (x, btn) => {
    btn.disabled = true; btn.textContent = 'מכין…';
    try { await saveFile(`${p.name} - ${x.ex.title}.pdf`, new Blob([await paperPdf(x.ex, x.s)], { type: 'application/pdf' })); }
    catch (e) { console.error(e); toast('לא הצלחתי להכין את הקובץ.'); }
    btn.disabled = false; btn.textContent = 'הורדה';
  };
  const examRows = papers.map(x => h('tr', {},
    h('td', {}, h('a', { href: `#paper-${x.ex.id}-${x.s.id}` }, x.ex.title), h('div', { class: 'small' }, [heDate(x.ex.date), unitsText(x.ex.units)].filter(Boolean).join(' · '))),
    h('td', { 'data-l': 'שאלות' }, h('div', { class: 'qs' }, x.qs.map(q => h('span', { class: 'qchip' + (q.pct < 60 ? ' low' : ''), title: q.topic }, `ש׳${q.q}: ${fmt(q.pct)}%`)))),
    h('td', { 'data-l': 'ציון' }, h('b', {}, x.grade ?? '')),
    h('td', { 'data-l': 'מצב' }, (ST[x.s.status] || ST.new)[1]),
    h('td', {}, x.s.status === 'approved' ? h('button', { class: 'btn sec mini', onclick: e => dl(x, e.currentTarget) }, 'הורדה') : '', paperFix(x))));
  // a paper that is not his (her report): move it to the right student, or delete it
  function paperFix(x) {
    const sp2 = path('exams', x.ex.id, 'students', x.s.id), box = h('div', { class: 'pfix' });
    const pick = async () => {
      const people = (await list(path('people')).catch(soft([]))).filter(o => o.id !== pid).sort((a, b) => a.name.localeCompare(b.name, 'he'));
      const sel = h('select', { 'aria-label': 'לאיזה תלמיד להעביר' }, h('option', { value: '' }, 'לבחור תלמיד…'), h('option', { value: 'new' }, 'תלמיד חדש…'), people.map(o => h('option', { value: o.id }, o.name)));
      const nm = h('input', { placeholder: 'שם התלמיד', 'aria-label': 'שם התלמיד החדש', hidden: true });
      sel.onchange = () => { nm.hidden = sel.value !== 'new'; if (!nm.hidden) nm.focus(); };
      set(box, sel, nm, h('div', { class: 'row' },
        h('button', { class: 'btn mini', onclick: async e => {
          let to = sel.value, name = people.find(o => o.id === to)?.name;
          if (to === 'new') { name = nm.value.trim(); if (!name) return nm.focus(); to = await newPerson({ name, units: x.ex.units || '' }); }
          if (!to) return sel.focus();
          e.target.disabled = true; await patch(sp2, { pid: to, name }); toast(`✓ המבחן הועבר ל־${name}`); route();
        } }, 'להעביר'),
        h('button', { class: 'lnk', onclick: () => set(box, open()) }, 'ביטול')));
    };
    const open = () => h('details', { class: 'more' }, h('summary', { class: 'small' }, 'זה לא המבחן שלו?'),
      h('div', { class: 'row', style: 'margin-top:6px' },
        h('button', { class: 'btn sec mini', onclick: pick }, 'להעביר לתלמיד אחר'),
        sure('מחיקת המבחן', async () => { if (A.assets) for (const pg of x.s.pages || []) await A.assets.delete(pg.asset).catch(soft()); await del(sp2); toast('✓ המבחן נמחק'); route(); }, 'btn sec mini')));
    set(box, open()); return box;
  }

  // what keeps going wrong: Claude sums up the deductions (text only, no pages)
  const sumBox = h('div');
  const drawSum = () => set(sumBox, p.summary?.lines?.length
    ? [h('ul', {}, p.summary.lines.map(l => h('li', {}, l))), h('p', { class: 'small' }, `נכתב ב־${new Date(p.summary.at).toLocaleDateString('he-IL')}, מתוך ${p.summary.n === 1 ? 'מבחן אחד' : p.summary.n + ' מבחנים'}. `, h('button', { class: 'lnk', onclick: summarize }, 'לכתוב שוב'))]
    : done.length ? [h('p', { class: 'small' }, 'Claude יכול לעבור על כל ההורדות של התלמיד ולכתוב מה חוזר אצלו. זה מהיר ולא שולח את הדפים עצמם.'), h('button', { class: 'btn sec', onclick: summarize }, 'מה חוזר אצלו?')]
    : h('p', { class: 'small' }, 'אחרי שיהיה לו מבחן בדוק, אפשר יהיה לבקש כאן סיכום של הטעויות שחוזרות.'));
  async function summarize(e) {
    if (!A.sample) { toast('אין חיבור ל־Claude בתצוגה הזו.'); return; }
    const b = e?.currentTarget; if (b) b.disabled = true;
    set(sumBox, h('p', {}, h('span', { class: 'spin' }), ' Claude קורא את ההורדות…'));
    const items = done.slice(0, 12).map(x => ({ exam: x.ex.title, date: x.ex.date, grade: x.grade,
      questions: x.qs.map(q => ({ q: q.q, topic: q.topic, pct: q.pct,
        lost: (q.r.parts || []).flatMap(pt => (pt.steps || []).filter(st => st.score < st.weight).map(st => `${pt.part}: ${st.why || st.name || ''}`)).slice(0, 8) })) }));
    try {
      const out = await ask(`You help a high-school math teacher in Israel. Below are the graded exams of a single student (newest first), with where points were lost.
Write 3 to 6 short lines in Hebrew, for the teacher, about what keeps going wrong for this student: recurring mistake types and weak topics, and one line on what improved if anything did.
Be concrete (topic and kind of mistake). No names. Do not invent anything not in the data.
Answer only JSON: {"lines": ["..."]}

DATA:
${JSON.stringify(items)}`);
      const lines = (out?.lines || []).map(String).filter(Boolean).slice(0, 8);
      await save({ summary: { lines, at: Date.now(), n: items.length } });
    } catch (err) { console.error(err); set(sumBox, h('div', { class: 'msg err' }, errText(err))); return; }
    drawSum();
  }
  drawSum();

  const log = (p.unitsLog || []).filter(x => x.units);
  set(main,
    h('div', { class: 'crumbs' }, h('a', { href: '#students' }, 'התלמידים שלי'), ' ‹ ', p.name),
    h('div', { class: 'top' }, nameIn, p.active === false ? h('span', { class: 'tag' }, 'לא בקבוצה') : null),
    h('div', { class: 'stats' },
      h('div', {}, h('b', {}, grades.length ? avg(grades) : '–'), h('span', {}, 'ממוצע')),
      h('div', {}, h('b', {}, grades[0] ?? '–'), h('span', {}, 'במבחן האחרון')),
      h('div', {}, h('b', { class: trend == null ? '' : trend >= 0 ? 'up' : 'down' }, trend == null ? '–' : (trend > 0 ? '▲ ' : trend < 0 ? '▼ ' : '') + Math.abs(trend)), h('span', {}, 'לעומת המבחן הקודם')),
      h('div', {}, h('b', {}, String(papers.length)), h('span', {}, 'מבחנים'))),
    h('div', { class: 'cols2' },
      h('div', {},
        h('div', { class: 'box scroll' }, h('h3', {}, 'המבחנים שלו'),
          papers.length ? h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, h('th', {}, 'מבחן'), h('th', {}, 'שאלות'), h('th', {}, 'ציון'), h('th', {}, 'מצב'), h('th', {}, ''))), h('tbody', {}, examRows))
            : h('p', { class: 'small' }, 'עוד אין מבחנים. כשמעלים מבחן בשם שלו, הוא מופיע כאן.')),
        h('div', { class: 'box', style: 'margin-top:16px' }, h('h3', {}, 'מה חוזר אצלו'), sumBox),
        tlist.length ? h('div', { class: 'box', style: 'margin-top:16px' }, h('h3', {}, 'לפי נושא'),
          h('div', { class: 'topics' }, tlist.map(([k, v, n]) => h('div', { class: 'topic' },
            h('span', {}, k), h('div', { class: 'tbar' }, h('i', { style: `width:${Math.max(3, v)}%`, class: v < 60 ? 'low' : '' })), h('b', {}, v + '%'), h('span', { class: 'small' }, n === 1 ? 'פעם אחת' : `${n} פעמים`)))),
          h('p', { class: 'small' }, 'הממוצע בכל נושא, מכל המבחנים הבדוקים. החלשים למעלה.')) : null),
      h('div', {},
        h('div', { class: 'box' }, h('h3', {}, 'פרטים'),
          h('div', { class: 'field' }, h('label', { for: 'sUnits' }, 'רמה עכשיו'), units),
          log.length > 1 ? h('p', { class: 'small' }, 'היסטוריה: ' + log.map(x => `${unitsText(x.units)} מ־${heDate(x.date)}`).join(' ← ')) : null,
          h('div', { class: 'field' }, h('label', { for: 'sHome' }, 'כיתת אם'), home),
          h('div', { class: 'field' }, h('label', { for: 'sNotes' }, 'הערות שלי'), notes),
          h('p', { class: 'small' }, 'ההערות נשמרות לבד, ולא מגיעות לתלמיד או ל־Claude.')),
        h('div', { class: 'box', style: 'margin-top:16px' },
          p.active === false
            ? [h('p', { class: 'small' }, 'התלמיד לא מופיע ברשימת הקבוצה. המבחנים שלו נשמרו.'), h('button', { class: 'btn sec', onclick: async () => { await save({ active: true }); route(); } }, 'החזרה לקבוצה')]
            : [h('p', { class: 'small' }, 'עבר לקבוצה אחרת, או עזב? המבחנים שכבר בדקת נשמרים.'), h('button', { class: 'btn sec', onclick: async () => { await save({ active: false }); toast('✓ הועבר ל„יצאו מהקבוצה”'); route(); } }, 'יצא מהקבוצה')],
          papers.length ? null : h('div', { style: 'margin-top:14px' }, sure('מחיקה מהרשימה', async () => { await del(pp); go('students'); }))))));
}

/* ------------------------------------------------------------ screen: my rules */
async function addRule(text, from) { const id = newId(); await put(path('rules', id), { id, text, from: from || '', on: true, created: Date.now() }); }
/* her skill file → its Part A (the grading rules). Takes SKILL.md, or the skill's .zip / .skill */
async function skillRules(file) {
  let text = '';
  if (/\.(zip|skill)$/i.test(file.name)) {
    const zip = await JSZip.loadAsync(file);
    const md = Object.values(zip.files).find(f => /(^|\/)SKILL\.md$/i.test(f.name));
    const ref = Object.values(zip.files).find(f => /grading-rules\.md$/i.test(f.name));
    text = md ? await md.async('string') : '';
    if (!/^# Part A/m.test(text) && ref) return await ref.async('string');
  } else text = await file.text();
  const m = text.match(/^# Part A[\s\S]*?(?=^# Part [B-Z]\b|(?![\s\S]))/m);
  if (m && m[0].length > 2000) return m[0].trim() + '\n';
  throw { message: 'לא מצאתי בקובץ את הכללים (החלק „Part A”). צריך לבחור את קובץ הסקיל math-exam-grading: SKILL.md, או קובץ ה־zip שלו.' };
}
const ruleTitles = t => (t || '').split('\n').filter(l => /^### /.test(l)).map(l => l.slice(4).trim());
function copyText(text, okMsg, out) {
  const show = () => { const ta = h('textarea', { class: 'copy', readonly: true }, text); set(out, h('p', {}, `סמני את הטקסט והעתיקי (${KEY}C):`), ta); ta.select(); };
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast(okMsg), show); else show();
}

/* ---------------- rules Claude suggests from how she corrected the grading ---------------- */
// What she did by hand (comments to Claude, decisions, marks she changed) often hides a rule she would want
// every time. After an exam is fully approved Claude looks at that, once, and suggests rules; she decides.
async function correctionsOf(eids) {
  const out = [];
  for (const ex of await list(path('exams')).catch(soft([]))) {
    if (eids && !eids.includes(ex.id)) continue;
    for (const s of await list(path('exams', ex.id, 'students')).catch(soft([]))) {
      for (const f of s.feedback || []) out.push({ type: 'comment', q: f.q, her_words: f.comment, about_decision: f.decision || undefined, as_a_rule: f.rule || undefined });
      for (const r of Object.values(s.results || {})) {
        if (!r?.parts) continue;
        for (const d of r.pending || []) if (d.chosen != null && d.by === 'her') out.push({ type: 'decision', q: r.q, part: d.part, question: d.text, options: (d.options || []).map(o => o.label), she_chose: d.options?.[d.chosen]?.label });
        for (const m of r.marks || []) if (m.edited) out.push({ type: 'changed mark', q: r.q, part: m.part, kind: m.kind, amount: m.amount, fix: m.fix || undefined,
          step: r.parts.find(p => p.part === m.part)?.steps?.[m.step ?? 0]?.name });
      }
    }
  }
  return out.slice(-160);
}
async function suggestRules(eids, quiet) {
  if (!A.sample) throw { code: 'no_sample' };
  const data = await correctionsOf(eids);
  if (!data.length) return 0;
  const sg = (await getDoc(path('settings', 'suggest'))) || { items: [], dismissed: [] };
  const mine = (await list(path('rules')).catch(soft([]))).map(r => r.text);
  const out = await ask(`You help a high-school math teacher in Israel keep her grading rules up to date.
Below are the corrections she made by hand while reviewing exams Claude graded: her comments to Claude, the decisions she chose, and marks she changed.
Find GENERAL rules hiding in them: something she would want applied the same way on every paper (how much to deduct for a kind of mistake, when to give partial credit, what not to deduct for).
- Only rules supported by what she did. Each item below is ONE thing she did on ONE paper: never say she did
  something more often than the items show, never describe a decision she did not make, and quote her choice
  exactly as "she_chose" says.
- Her comments to Claude ("her_words") are the strongest source: a comment that states a general way of grading is a
  rule even if she wrote it once ("as_a_rule" is how it reads as a rule).
- Decisions she chose and marks she changed count as rules only when they show a general pattern.
- Not rules already covered by her current rules below, and not ones she already turned down.
- Write each rule as one clear Hebrew sentence she could have written herself, plus a short Hebrew "why" that says which corrections it comes from.
- If nothing general is there, return an empty list. At most 5.
Answer only JSON: {"rules": [{"text": "...", "why": "...", "count": how many corrections support it}]}

HER CURRENT RULES (from the skill, titles only):
${ruleTitles(A.rules).join('\n')}
HER RULES IN THE APP:
${mine.join('\n') || '(none)'}
SHE ALREADY TURNED DOWN:
${(sg.dismissed || []).join('\n') || '(none)'}
ALREADY SUGGESTED AND WAITING FOR HER (do not suggest these again, not even reworded):
${(sg.items || []).map(x => x.text).join('\n') || '(none)'}

SUGGEST RULES FROM HER CORRECTIONS:
${JSON.stringify(data)}`);
  const have = new Set([...(sg.items || []).map(x => x.text), ...mine, ...(sg.dismissed || [])]);
  const add = (out?.rules || []).filter(x => x?.text && !have.has(x.text)).slice(0, 5)
    .map(x => ({ id: newId(), text: String(x.text), why: String(x.why || ''), count: +x.count || 0, from: eids?.length === 1 ? eids[0] : '', at: Date.now() }));
  sg.items = [...(sg.items || []), ...add];
  await put(path('settings', 'suggest'), sg);
  ruleBadge();
  return add.length;
}
async function ruleBadge() {
  const n = ((await getDoc(path('settings', 'suggest')).catch(soft(null)))?.items || []).length;
  const a = document.querySelector('nav a[data-n="rules"]'); if (!a) return;
  a.querySelector('.badge')?.remove();
  if (n) a.append(h('span', { class: 'badge', title: n === 1 ? 'הצעה אחת לכלל חדש' : `${n} הצעות לכללים חדשים` }, String(n)));
}
// once an exam is fully approved, look for rules in it (in the background, once per exam)
async function learnFrom(ex) {
  if (ex.learned || !A.sample || R.running) return;
  ex.learned = true; await patch(path('exams', ex.id), { learned: true });
  try { const n = await suggestRules([ex.id], true); if (n) toast(n === 1 ? 'מהבדיקה הזו Claude הציע כלל חדש. הוא מחכה לך ב„הכללים שלי”.' : `מהבדיקה הזו Claude הציע ${n} כללים חדשים. הם מחכים לך ב„הכללים שלי”.`); }
  catch (e) { console.error(e); await patch(path('exams', ex.id), { learned: false }); }
}

async function vRules() {
  const listBox = h('div', { class: 'rules' }), sugBox = h('div'), msg = h('div');
  const mineAll = async () => (await list(path('rules'))).sort((a, b) => (a.created || 0) - (b.created || 0));
  async function draw() {
    const rs = await mineAll();
    set(listBox, rs.length ? rs.map(r => {
      const off = r.on === false;
      const txt = h('p', {}, r.text);
      const edit = () => {
        const ta = h('textarea', { 'aria-label': 'עריכת הכלל', rows: 3 }, r.text);
        set(card, ta, h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: async () => { const t = ta.value.trim(); if (t) await patch(path('rules', r.id), { text: t }); draw(); } }, 'שמירה'),
          h('button', { class: 'lnk', onclick: draw }, 'ביטול')));
        ta.focus();
      };
      const card = h('div', { class: 'rule' + (off ? ' off' : '') },
        txt,
        h('div', { class: 'why' }, [r.from ? 'מתוך: ' + r.from : '', off ? (r.inSkill ? 'מושבת כאן כי הוא כבר בסקיל' : r.oldMath ? 'מושבת: הוחלף בכלל אחד על כתיבת נוסחאות' : 'מושבת: Claude לא משתמש בו') : ''].filter(Boolean).join(' · ')),
        h('div', { class: 'row racts' },
          h('label', { class: 'switch', title: off ? 'להפעיל' : 'להשבית' }, h('input', { type: 'checkbox', checked: !off, 'aria-label': 'הכלל פעיל', onchange: async e => { await patch(path('rules', r.id), { on: e.target.checked }); draw(); } }), h('span', {}, off ? 'מושבת' : 'פעיל')),
          h('button', { class: 'lnk', onclick: edit }, 'עריכה'),
          sure('מחיקה', async () => { await del(path('rules', r.id)); draw(); })));
      return card;
    }) : h('p', { class: 'empty' }, 'עוד אין כאן כללים משלך. הם נוספים כשאת כותבת כאן כלל, כשאת מאשרת הצעה של Claude, או כשאת עונה „כן, לכל המבחנים” אחרי הערה על מבחן.'));
    await drawSug();
    drawSync(rs);
  }
  async function drawSug() {
    const sg = (await getDoc(path('settings', 'suggest'))) || { items: [], dismissed: [] };
    const items = sg.items || [];
    const decide = async (it, keep, text) => {
      if (keep) await addRule(text || it.text, 'הצעה של Claude מהבדיקות');
      const s2 = (await getDoc(path('settings', 'suggest'))) || { items: [], dismissed: [] };
      s2.items = (s2.items || []).filter(x => x.id !== it.id);
      if (!keep) s2.dismissed = [...(s2.dismissed || []), it.text].slice(-80);
      await put(path('settings', 'suggest'), s2); ruleBadge(); toast(keep ? '✓ נוסף לכללים שלך' : 'ההצעה הוסרה'); draw();
    };
    set(sugBox, h('div', { class: 'box sug' },
      h('h3', {}, 'Claude למד מהתיקונים שלך'),
      h('p', { class: 'small' }, 'כשמסיימים לאשר את כל התלמידים של מבחן (למשל כל הכיתה במתכונת 571), Claude עובר על מה שתיקנת ביד, על ההחלטות ועל ההערות שכתבת לו, ומציע כללים, כדי שבפעם הבאה יבדוק כך מההתחלה. שום כלל לא נוסף בלי שתאשרי.'),
      items.length ? items.map(it => {
        const ta = h('textarea', { rows: 2, 'aria-label': 'נוסח הכלל' }, it.text);
        return h('div', { class: 'sitem' }, ta, it.why ? h('p', { class: 'small' }, 'למה: ' + it.why) : null,
          h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => decide(it, true, ta.value.trim()) }, 'להוסיף לכללים שלי'),
            h('button', { class: 'btn sec', onclick: () => decide(it, false) }, 'לא צריך')));
      }) : h('p', {}, 'אין עכשיו הצעות חדשות.'),
      h('div', { class: 'row' }, h('button', { class: 'btn sec', onclick: async ev => {
        const b = ev.currentTarget; b.disabled = true; set(msg, h('p', {}, h('span', { class: 'spin' }), ' Claude עובר על התיקונים שלך בכל המבחנים…'));
        try { const n = await suggestRules(null); set(msg, h('p', { class: 'ok' }, n ? (n === 1 ? '✓ נמצאה הצעה אחת.' : `✓ נמצאו ${n} הצעות.`) : 'לא נמצאו כללים חדשים. אפשר לנסות שוב אחרי עוד בדיקות.')); }
        catch (e) { console.error(e); set(msg, h('div', { class: 'msg err' }, errText(e))); }
        b.disabled = false; drawSug();
      } }, 'לחפש עכשיו בכל המבחנים')), msg));
  }

  /* the skill ⇄ the app */
  const syncBox = h('div'), skillOut = h('div'), copyOut = h('div');
  const skillIn = h('input', { type: 'file', accept: '.md,.zip,.skill,.txt', style: 'display:none', onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const text = await skillRules(f), before = new Set(ruleTitles(A.rules)), now = ruleTitles(text), added = now.filter(t => !before.has(t));
      const doc = { text, name: f.name, at: Date.now() };
      await put(path('settings', 'skill'), doc); A.skill = doc; pickRules();
      const mine = (await list(path('rules'))).filter(r => r.on !== false);
      set(skillOut, h('div', { class: 'msg' }, h('p', {}, h('b', {}, `✓ הכללים עודכנו מהסקיל: ${now.length} כללים.`), ' מבחנים שייבדקו מעכשיו ייבדקו לפיהם.'),
        added.length ? h('div', {}, h('p', {}, 'כללים חדשים:'), h('ul', {}, added.map(t => h('li', {}, t)))) : h('p', { class: 'small' }, 'אין כותרות כללים חדשות. ייתכן ששונו כללים קיימים.'),
        mine.length ? h('div', { class: 'ask' }, h('p', {}, mine.length === 1 ? 'יש כאן כלל אחד שהוספת בבודקת. הוא כבר נכנס לסקיל הזה?' : `יש כאן ${mine.length} כללים שהוספת בבודקת. הם כבר נכנסו לסקיל הזה?`),
          h('div', { class: 'row' }, h('button', { class: 'btn', onclick: async ev => { for (const r of mine) await patch(path('rules', r.id), { on: false, inSkill: true }); set(ev.target.closest('.ask'), '✓ הושבתו כאן, כי הם כבר בסקיל. אפשר להפעיל אותם שוב מתי שרוצים.'); draw(); } }, 'כן, להשבית כאן'),
            h('button', { class: 'lnk', onclick: ev => ev.target.closest('.ask').remove() }, 'לא, להשאיר'))) : null));
      draw();
    } catch (err) { console.error(err); set(skillOut, h('div', { class: 'msg err' }, err?.message || 'לא הצלחתי לקרוא את הקובץ.')); }
  } });
  const toSkill = async () => {
    const mine = (await list(path('rules'))).filter(r => r.on !== false).sort((a, b) => (a.created || 0) - (b.created || 0));
    if (!mine.length) { toast('אין כללים פעילים להעביר.'); return; }
    copyText(`אלה כללי בדיקה שקבעתי באפליקציה בודקת. תוסיף אותם לחלק A של הסקיל math-exam-grading, כל אחד במקום המתאים עם הסיבה והמקרה, לפי ההוראות בסעיף "Updating this skill". אחר כך תן לי את קובץ הסקיל המעודכן כולו, כדי שאשמור אותו.\n\n`
      + mine.map((r, i) => `${i + 1}. ${r.text}`).join('\n'), '✓ הועתק. עכשיו מדביקים בשיחה חדשה עם Claude.', copyOut);
  };
  function drawSync(rs) {
    const active = rs.filter(r => r.on !== false).length;
    const since = A.rulesFrom === 'skill' ? `עודכנו מהקובץ ${A.skill.name} ב־${new Date(A.skill.at).toLocaleDateString('he-IL')}`
      : A.skill ? `הגרסה של בודקת מ־${new Date(A.bundledAt).toLocaleDateString('he-IL')}, חדשה יותר מהקובץ שהעלית ב־${new Date(A.skill.at).toLocaleDateString('he-IL')}` : 'הגרסה שהגיעה עם בודקת';
    set(syncBox, h('details', { class: 'box sync', open: !!skillOut.childNodes.length || !!copyOut.childNodes.length },
      h('summary', {}, h('b', {}, 'הסקיל ובודקת'), h('span', { class: 'small' }, ` · ${ruleTitles(A.rules).length} כללים מהסקיל · ${since}`)),
      h('p', {}, 'הסקיל הוא הקובץ שבו Claude שומר את כללי הבדיקה שלך, גם כשבודקים בשיחה רגילה. כדי ששני המקומות יהיו זהים:'),
      h('div', { class: 'syncsteps' },
        h('div', {}, h('h4', {}, 'הסקיל השתנה? (למשל אחרי בדיקה בשיחה עם Claude)'), h('p', { class: 'small' }, 'בוחרים את קובץ הסקיל המעודכן, ובודקת לוקחת ממנו את הכללים.'),
          h('button', { class: 'btn', onclick: () => skillIn.click() }, 'לבחור את קובץ הסקיל'), skillIn, skillOut),
        h('div', {}, h('h4', {}, `להעביר את הכללים שכאן אל הסקיל${active ? ` (${active})` : ''}`),
          h('ol', { class: 'small' }, h('li', {}, 'לוחצים על הכפתור. ההוראות והכללים מועתקים.'), h('li', {}, 'פותחים שיחה חדשה עם Claude, מדביקים ושולחים.'), h('li', {}, 'שומרים את קובץ הסקיל ש־Claude מחזיר, ובוחרים אותו כאן משמאל.')),
          h('button', { class: 'btn sec', disabled: !active, onclick: toSkill }, 'העתקת הכללים שלי'), copyOut)),
      h('details', { style: 'margin-top:16px' }, h('summary', {}, 'להציג את כל הכללים מהסקיל'), h('pre', { class: 'rules' }, A.rules))));
  }
  /* every rule in one place: also the ones she kept for one exam only ("רק למבחן הזה") */
  const examBox = h('div');
  async function drawExamRules() {
    const exs = (await list(path('exams')).catch(soft([]))).filter(e => (e.notes || []).length).sort((a, b) => (b.created || 0) - (a.created || 0));
    set(examBox, exs.length ? [h('h2', { style: 'margin:28px 0 6px' }, 'כללים למבחן אחד'),
      h('p', { class: 'small' }, 'כללים ששמרת „רק למבחן הזה”. הם חלים רק על המבחן שלהם.'),
      exs.map(e => h('div', { class: 'box', style: 'margin-top:10px' }, h('h3', {}, h('a', { href: '#exam-' + e.id }, e.title || 'מבחן')),
        h('ul', { class: 'fixlist' }, e.notes.map((n, i) => h('li', {}, n, ' ', sure('מחיקה', async () => { await patch(path('exams', e.id), { notes: e.notes.filter((_, j) => j !== i) }); drawExamRules(); }))))))] : null);
  }
  const ta = h('textarea', { id: 'newRule', rows: 3, placeholder: 'למשל: על חוסר ביחידות מידה לא מורידים נקודות' });
  set(main,
    h('h1', {}, 'הכללים שלי'),
    h('p', { class: 'lead' }, 'Claude בודק לפי הכללים שבסקיל שלך, ועוד לפי הכללים שכאן. כלל חל על מבחנים שייבדקו מעכשיו. מבחנים שכבר נבדקו לא משתנים.'),
    sugBox,
    h('div', { class: 'box', style: 'margin-top:18px' }, h('h3', {}, 'להוסיף כלל במילים שלך'),
      h('p', { class: 'small' }, 'כותבים כמו שהיית מסבירה למורה אחרת. אפשר לכתוב גם מתי זה חל, למשל: „בשאלות חדו״א, על שכחת תחום הגדרה מורידים 2%”.'),
      ta, h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'btn', onclick: async () => { if (!ta.value.trim()) { ta.focus(); return; } await addRule(ta.value.trim(), 'נכתב ידנית'); ta.value = ''; toast('✓ נוסף'); draw(); } }, 'הוספה'))),
    h('h2', { style: 'margin:28px 0 12px' }, 'הכללים שהוספת'), listBox,
    examBox,
    h('div', { style: 'margin-top:28px' }, syncBox));
  await draw(); drawExamRules();
}

/* a paper with a red tick and a pencil, for empty screens */
function emptyArt() {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 160 120'); svg.setAttribute('class', 'emptyart'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<rect x="34" y="10" width="78" height="100" rx="6" fill="#fffefb" stroke="#c9d3e2" stroke-width="2" transform="rotate(-6 73 60)"/>'
    + '<g transform="rotate(-6 73 60)" stroke="#d9e6f5" stroke-width="2"><line x1="44" y1="34" x2="102" y2="34"/><line x1="44" y1="48" x2="102" y2="48"/><line x1="44" y1="62" x2="102" y2="62"/><line x1="44" y1="76" x2="90" y2="76"/></g>'
    + '<path d="M56 60 l10 11 l22 -26" fill="none" stroke="#cf2328" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<g transform="rotate(38 128 70)"><rect x="122" y="34" width="12" height="54" rx="2" fill="#f2c200"/><polygon points="122,88 134,88 128,102" fill="#f3d7a6"/><polygon points="126,97 130,97 128,102" fill="#2a3550"/><rect x="122" y="30" width="12" height="7" rx="2" fill="#e88fa0"/></g>';
  return svg;
}
/* ------------------------------------------------------------ a problem report: what she writes, a picture of the
 * screen and where she was. Saved in "reports/" (outside her private space, so the owner of the app can read it:
 * only the owner and editors can, by the rules declared for the page). */
const H2C = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
function loadScript(src) {
  return new Promise((ok, no) => { if ([...document.scripts].some(x => x.src === src)) return ok(); const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = () => no(new Error('script')); document.head.append(e); });
}
async function snapScreen() {                // the visible part of the page, as a JPEG; null if it cannot be done
  try {
    await Promise.race([loadScript(H2C), sleep(15000).then(() => { throw new Error('timeout'); })]);
    const bg = getComputedStyle(document.body).backgroundColor;
    const c = await Promise.race([window.html2canvas(document.body, { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight, windowWidth: innerWidth, windowHeight: innerHeight, scale: 1, useCORS: true, logging: false, backgroundColor: bg, ignoreElements: el => el.id === 'toast' || (el.parentElement?.tagName === 'DETAILS' && !el.parentElement.open && el.tagName !== 'SUMMARY') }),   // a closed menu is not on the screen
      sleep(20000).then(() => { throw new Error('timeout'); })]);
    return await G.jpeg(c, 1.5e6, 0.8);
  } catch (e) { noteErr('צילום מסך: ' + (e?.message || e)); return null; }
}
let reporting = false;
async function report() {
  if (reporting) return; reporting = true;
  toast('רגע, מצלם את המסך…');
  let shot = await snapScreen();
  const where = location.hash || '#exams', errs = [...ERRS];
  const text = h('textarea', { id: 'repText', rows: 4, placeholder: 'למשל: לחצתי על „בדיקת כל השאר” ושום דבר לא קרה. ציפיתי שהבדיקה תתחיל.' });
  const img = h('img', { alt: 'צילום המסך שיצורף לדיווח' });
  const withShot = h('input', { type: 'checkbox', id: 'repShot', checked: true });
  const pick = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) { shot = f; withShot.checked = true; drawShot(); } } });
  const shotBox = h('div', { class: 'repshot' });
  function drawShot() {
    if (shot) { if (img.src) URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(shot); }
    set(shotBox, shot
      ? [h('label', {}, withShot, h('span', {}, 'לצרף את צילום המסך')), img]
      : h('p', { class: 'small' }, 'לא הצלחתי לצלם את המסך לבד. אפשר לצרף צילום משלך: במק לוחצים יחד Command+Shift+4, גוררים על החלק של המסך, והתמונה נשמרת בשולחן העבודה.'),
      h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn sec', type: 'button', onclick: () => pick.click() }, shot ? 'להחליף בצילום אחר…' : 'לצרף צילום מסך…'), pick),
      h('p', { class: 'small' }, 'בצילום עלולים להופיע שמות ועבודות של תלמידים. הוא נשמר רק כדי לתקן את התקלה, וזה יכולה לראות רק מי שמתחזקת את האפליקציה.'));
  }
  drawShot();
  const msg = h('div', { class: 'msg', role: 'status' });
  const send = h('button', { class: 'btn', type: 'button', onclick: go_ }, 'שליחה');
  const dlg = h('dialog', { class: 'repdlg', 'aria-labelledby': 'repH' },
    h('button', { class: 'repx', type: 'button', title: 'סגירה בלי לשלוח', 'aria-label': 'סגירה בלי לשלוח', onclick: () => dlg.close() }, '✕'),
    h('h2', { id: 'repH' }, 'דיווח על תקלה'),
    h('div', { class: 'repgrid' },
      h('div', {}, h('label', { for: 'repText' }, 'מה קרה? מה ניסית לעשות, ומה ציפית שיקרה?'), text,
        h('p', { class: 'small' }, 'פרטים טכניים מצורפים לבד: באיזה מסך היית והודעות שגיאה אחרונות.')),
      shotBox),
    msg,
    h('div', { class: 'row', style: 'margin-top:14px' }, send, h('button', { class: 'btn sec', type: 'button', onclick: () => dlg.close() }, 'ביטול')));
  dlg.addEventListener('close', () => { if (img.src) URL.revokeObjectURL(img.src); dlg.remove(); reporting = false; });
  document.body.append(dlg); dlg.showModal(); text.focus();
  async function go_() {
    const t = text.value.trim();
    if (!t) { msg.className = 'msg err'; msg.textContent = 'כתבי במשפט אחד מה קרה, ואז „שליחה”.'; text.focus(); return; }
    send.disabled = true; msg.className = 'msg'; set(msg, h('span', { class: 'spin' }), ' שומר את הדיווח…');
    try {
      let asset = null;
      if (shot && withShot.checked && A.assets) asset = (await A.assets.upload(shot)).id;
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      await A.db.doc('reports/' + id).set({ at: Date.now(), text: t.slice(0, 5000), where, shot: asset, errors: errs, by: A.uid || null,
        screen: `${innerWidth}×${innerHeight}`, theme: document.documentElement.dataset.mytheme || '', agent: navigator.userAgent.slice(0, 200), status: 'new' });
      dlg.close(); toast('✓ תודה! הדיווח נשמר.');
    } catch (e) {
      console.error(e); send.disabled = false; msg.className = 'msg err';
      msg.textContent = 'הדיווח לא נשמר. ' + errText(e) + ' אפשר לנסות שוב, או לשלוח את התיאור בהודעה.';
    }
  }
}

/* ------------------------------------------------------------ light / dark */
const THEMES = [['', '◐', 'כמו ב־Claude'], ['light', '☀', 'בהיר'], ['dark', '☾', 'כהה']];
function showTheme() {
  const t = document.documentElement.dataset.mytheme || '', [, icon, label] = THEMES.find(x => x[0] === t) || THEMES[0];
  const b = $('themeBtn'); if (!b) return;
  b.querySelector('.ti').textContent = icon; b.querySelector('.tl').textContent = label; b.setAttribute('aria-label', 'מצב תצוגה: ' + label + '. לחיצה מחליפה');
}
function setTheme(t, keep = true) {
  if (t) document.documentElement.dataset.mytheme = t; else delete document.documentElement.dataset.mytheme;
  try { t ? localStorage.setItem('bodeket-theme', t) : localStorage.removeItem('bodeket-theme'); } catch {}
  if (keep && A.db) put(path('settings', 'ui'), { theme: t }).catch(soft());
  showTheme();
}
/* a little celebration */
function confetti(n = 70) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = h('div', { class: 'confetti', 'aria-hidden': 'true' }), cols = ['#cf2328', '#1f5fbf', '#17844a', '#e07a10', '#f2c200', '#8a5cd6'];
  for (let i = 0; i < n; i++) box.append(h('i', { style: `left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-delay:${Math.random() * .35}s;--dx:${(Math.random() - .5) * 240}px;--r:${(Math.random() - .5) * 900}deg` }));
  document.body.append(box); setTimeout(() => box.remove(), 2600);
}
const hello = () => { const hr = new Date().getHours(); return hr < 5 ? ['לילה טוב', '🌙'] : hr < 12 ? ['בוקר טוב', '☕'] : hr < 17 ? ['צהריים טובים', '🌤'] : hr < 21 ? ['ערב טוב', '🌇'] : ['לילה טוב', '🌙']; };

/* ------------------------------------------------------------ update notices (her request)
 * Before Bodeket is changed, a notice says an update is coming (the page reloads by itself when it is quiet);
 * after, it says what changed. Written by Noa's Claude to notices/update: {state:'soon'|'done', at, text}. */
const SEEN = { v: (() => { try { return localStorage.getItem('bodeket-seen-update') || ''; } catch { return ''; } })() };
function watchUpdates() {
  const hd = document.querySelector('header'); if (!hd || !A.db) return;
  const box = h('div', { class: 'upnote', role: 'status', hidden: true }); hd.append(box);
  const show = d => {
    const age = d ? Date.now() - (+d.at || 0) : Infinity;
    const close = () => { SEEN.v = String(d.at); try { localStorage.setItem('bodeket-seen-update', SEEN.v); } catch {} box.hidden = true; };
    if (d?.state === 'soon' && age < 45 * 60e3) {
      box.className = 'upnote soon'; box.hidden = false;
      set(box, h('span', {}, '⏳ ', h('b', {}, 'עדכון לבודקת בעוד כמה דקות.'), ' ', d.text ? d.text + ' ' : '',
        'העבודה שלך נשמרת לבד. העמוד ייטען מחדש מעצמו, ואם Claude בודק עכשיו מבחנים, אחרי הטעינה לוחצים שוב על „בדיקת כל השאר”.'));
    } else if (d?.state === 'done' && age < 12 * 3600e3 && SEEN.v !== String(d.at)) {
      box.className = 'upnote done'; box.hidden = false;
      set(box, h('span', {}, '✓ ', h('b', {}, 'בודקת עודכנה.'), ' ', d.text || ''), h('button', { class: 'lnk', onclick: close }, 'סגירה'));
    } else box.hidden = true;
  };
  try { A.db.doc('notices/update').onSnapshot(snap => show(snap.exists ? copy(snap.data()) : null), () => {}); } catch {}
}

/* ------------------------------------------------------------ start */
(async () => {
  const bundled = fetch('rules.md').then(r => r.text()).then(t => { A.bundled = t; A.bundledAt = Date.parse((t.match(/^<!-- updated: ([\d-]+T[\d:]+) -->/) || [])[1] || '') || 0; }).catch(soft());
  try { await document.fonts.load('700 20px Assistant'); } catch {}
  const ok = await connect();
  if (!ok) { set(main, h('div', { class: 'msg err' }, 'צריך לפתוח את הדף מתוך Claude, כשאת מחוברת לחשבון שלך.')); return; }
  $('bugBtn')?.addEventListener('click', report);
  /* the top menu stays in place while scrolling (her report): the sticky bars below it need its height */
  { const hd = document.querySelector('header'); if (hd) { const setH = () => document.documentElement.style.setProperty('--hdrh', hd.offsetHeight + 'px'); setH(); if (window.ResizeObserver) new ResizeObserver(setH).observe(hd); } }
  $('themeBtn')?.addEventListener('click', () => { const t = document.documentElement.dataset.mytheme || ''; setTheme(THEMES[(THEMES.findIndex(x => x[0] === t) + 1) % THEMES.length][0]); });
  showTheme();
  try { A.lastUnits = (await getDoc(path('settings', 'units')))?.last || ''; } catch {}
  ruleBadge();
  try { const ui = await getDoc(path('settings', 'ui')); if (ui && ui.theme !== undefined && (ui.theme || '') !== (document.documentElement.dataset.mytheme || '')) setTheme(ui.theme || '', false); } catch {}
  try { const sk = await getDoc(path('settings', 'skill')); if (sk?.text) A.skill = sk; } catch (e) { soft()(e); }
  bundled.then(pickRules);
  if (!A.sample) $('bar').textContent = 'אין חיבור ל־Claude בתצוגה הזו, אז אי אפשר לבדוק מבחנים חדשים. אפשר לראות ולתקן מבחנים שכבר נבדקו.';
  window.addEventListener('beforeunload', e => { if (R.running) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pagehide', () => { for (const f of leaves) { try { f(); } catch {} } });   // an update reloads the page: what she just did is saved first
  watchUpdates();
  route();
})();
window.__A = A; window.__R = R;
})();
