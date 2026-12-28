// Setting up an exam (cloud/design/concepts/setup2.html, approved 27.12): a path of small steps, one thing per screen,
// the decision last. #/new: the rubric (the questionnaire and the details smaller; Claude names the exam from the rubric).
// #/e/{eid}/setup: Claude reads (a job on the server: she can close the window), then what Claude understood, one thing
// at a time: Claude's questions, each question of the rubric beside the printed question, and how the grade is computed.
// What she answers is kept with the exam as she goes (setupDraft), and goes to the server's confirm at the end, as the app
// sends it (setupNotes, scheme). The rubric: Word becomes text here (G.docxText, the app's own); a PDF goes as page images
// and Claude copies it into text on the server; the PDF and the Word file never leave her computer.
import { api } from './api.js';
import { logo } from './chrome.js';
import { h, toast, errText, count, dialog } from './dom.js';
import { topNav } from './policy.js';
import { eachPage } from './pdf.js';
import { working } from './working.js';
import { partCards, statementLines } from './rubricview.js';
import { richText } from './mathtext.js';
import { engineOnly as engine, lib } from './download.js';

const enc = encodeURIComponent;
const isPdf = f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name), isDocx = f => /\.docx$/i.test(f.name), isImg = f => /^image\//.test(f.type);
const pct = n => h('bdi', { dir: 'ltr' }, `${Math.round(n * 10) / 10}%`);
const today = () => new Date().toISOString().slice(0, 10);
const SVG = 'http://www.w3.org/2000/svg';
const icon = id => { const s = document.createElementNS(SVG, 'svg'), u = document.createElementNS(SVG, 'use'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#' + id); s.append(u); return s; };
async function docxText(f) { await lib('jszip/3.10.1/jszip.min.js'); const G = await engine(); return G.docxText(f); }

function shell(root, main, side, crumb = 'מבחן חדש') {
  root.replaceChildren(h('div', { class: 'app setup' }, h('header', { class: 'bar' }, logo(),
    h('span', { class: 'crumb' }, h('a', { href: '#/exams' }, 'המבחנים שלי'), ' › ', h('b', {}, crumb)), topNav('exams')), main, side));
}
const phase = (on, ...names) => h('div', { class: 'where' }, h('span', { class: 'phase' }, names.map((n, i) => h('span', { class: i < on ? 'dn' : i === on ? 'on' : null }, i < on ? '✓ ' : '', n))));
const howSide = on => h('aside', { class: 'side' }, h('h2', {}, 'איך זה הולך'),
  h('ol', { class: 'smap' }, [['העלאת המחוון', 'Word או PDF'], ['קריאת המחוון', 'דקה או שתיים'], ['אישור מה שהובן', 'שאלה אחרי שאלה'], ['העלאת המבחנים', 'ואז הבדיקה']].map(([t, s], i) =>
    h('li', { class: i < on ? 'dn' : i === on ? 'now' : null }, h('i', {}, i < on ? '✓' : i + 1), t, h('small', {}, i < on ? 'נעשה' : i === on ? 'עכשיו' : s)))),   // done, now, or what it takes
  h('p', { class: 'hint' }, 'כל מה שתאשרי נשמר עם המבחן. אפשר לעצור באמצע ולחזור.'));

/* ------------------------------------------------------------ 1 · the rubric */
export function newExam(root, same = null) {   // same: an exam already started with no rubric yet ("להמשיך להכין"): the same exam, not a new one
  let rubric = null, qn = [];
  const rIn = h('input', { type: 'file', accept: '.docx,.pdf,.txt,application/pdf', hidden: true, onchange: e => { rubric = e.target.files[0] || null; draw(); } });
  const qIn = h('input', { type: 'file', accept: '.pdf,.docx,image/jpeg,image/png', multiple: true, hidden: true, onchange: e => { qn = [...e.target.files]; draw(); } });
  const title = h('input', { id: 'exName', placeholder: 'יתמלא מהמחוון' }), cls = h('input', { id: 'exClass', placeholder: 'למשל: יא 5' });
  const units = h('select', { id: 'exUnits' }, h('option', { value: '' }, 'לבחור…'), ['5', '4', '3'].map(u => h('option', { value: u }, `${u} יח״ל`)));
  const date = h('input', { id: 'exDate', type: 'date', value: today() });
  const grp = h('select', { id: 'exGroup' }, h('option', { value: '' }, 'בלי קבוצה'));   // her study groups (groups.js): picking one fills the class and level
  api.groups().then(d => { for (const g of d.groups) grp.append(h('option', { value: g.id, 'data-units': g.units || '', 'data-name': g.name }, g.name)); if (!d.groups.length) grpL.hidden = true; }).catch(() => { grpL.hidden = true; });
  grp.addEventListener('change', () => { const o = grp.selectedOptions[0]; if (!grp.value) return; if (o.dataset.units) units.value = o.dataset.units; if (!cls.value.trim()) cls.value = o.dataset.name.split(' · ')[0]; });
  const grpL = h('label', {}, 'הקבוצה', grp);
  // what she typed stays while she has not started the exam yet (the Chrome pass: a name typed, a step away, gone)
  const KEEP = 'bodeket.newExam', fields = { title, cls, units, date };
  if (same) { title.value = same.title && same.title !== 'מבחן חדש' ? same.title : ''; cls.value = same.cls || ''; units.value = same.units || ''; if (same.date) date.value = same.date; }
  let kept = !!same; if (!same) try { const was = JSON.parse(localStorage.getItem(KEEP) || '{}'); for (const [k, el] of Object.entries(fields)) if (was[k] && k !== 'date') { el.value = was[k]; kept = true; } } catch {}
  for (const el of Object.values(fields)) for (const ev of ['input', 'change']) el.addEventListener(ev, () => localStorage.setItem(KEEP, JSON.stringify(Object.fromEntries(Object.entries(fields).map(([k, x]) => [k, x.value])))));
  units.addEventListener('change', () => title.dispatchEvent(new Event('input')));
  const drop = h('label', { class: 'drop', ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); rubric = e.dataTransfer.files[0] || rubric; draw(); } });
  const small = h('label', { class: 'drop qn', ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); if (e.dataTransfer.files.length) qn = [...e.dataTransfer.files]; draw(); } });   // like the rubric's, a little smaller: a click anywhere
  const go = h('button', { class: 'ink', id: 'read', onclick: () => start() }, 'לקרוא את המחוון ←');
  const note = h('span', { class: 'note' }, 'אין מחוון? בשיחה עם Claude מצרפים את השאלון וכותבים „תבנה מחוון לשאלון הזה”.');
  function draw() {
    drop.classList.toggle('has', !!rubric);
    drop.replaceChildren(icon('i-addpage'), rubric ? h('b', {}, '✓ ', h('bdi', {}, rubric.name)) : h('b', {}, 'המחוון'),
      h('span', {}, rubric ? 'אפשר להחליף: לגרור לכאן קובץ אחר, או ללחוץ.' : 'קובץ Word או PDF, עם הפתרון, החלוקה לסעיפים וההורדות. לגרור לכאן או ללחוץ.'), rIn);
    small.classList.toggle('has', !!qn.length);
    small.replaceChildren(icon('i-addpage'), qn.length ? h('b', {}, '✓ ', h('bdi', {}, qn.length === 1 ? qn[0].name : count(qn.length, 'קובץ אחד', 'קבצים'))) : h('b', {}, 'השאלון'),
      h('span', {}, qn.length ? 'אפשר להחליף: לגרור לכאן קובץ אחר, או ללחוץ.' : 'לא חובה. כמו שהתלמידים קיבלו: PDF, Word או תמונות. ככה תראי גם את השאלה המקורית. לגרור לכאן או ללחוץ.'), qIn);
    go.disabled = !rubric;
  }
  draw();
  async function start() {
    if (!rubric) return;
    go.disabled = true; const say = t => { note.textContent = t; };
    const lock = on => { for (const x of [drop, small]) { x.classList.toggle('busy', on); x.querySelector('input').disabled = on; } note.classList.toggle('busy-note', on); };
    lock(true);
    try {
      say('מכין את הקבצים…');
      const info = { title: title.value.trim(), cls: cls.value.trim(), units: units.value, date: date.value || today() };
      const ex = same ? await api.patchExam(same.id, info) : await api.newExam(info); localStorage.removeItem('bodeket.newExam');
      if (grp.value) await api.groupExam(grp.value, ex.id).catch(() => {});
      if (isPdf(rubric)) await eachPage([rubric], (b, i) => api.rubricPage(ex.id, b, i === 1, rubric.name), (i, n) => say(`מכין את המחוון: עמוד ${i} מתוך ${n}`));
      else { const text = isDocx(rubric) ? await docxText(rubric) : await rubric.text();
        if (text.trim().length < 50) throw { mine: 'לא מצאתי טקסט בקובץ. האם זה המחוון?' };
        await api.putRubric(ex.id, text, rubric.name); }
      const docs = qn.filter(isDocx), imgs = qn.filter(f => isPdf(f) || isImg(f));
      if (docs.length) await api.patchExam(ex.id, { examText: (await Promise.all(docs.map(docxText))).join('\n\n') });
      if (imgs.length) await eachPage(imgs, b => api.qnAdd(ex.id, b), (i, n) => say(`מכין את השאלון: עמוד ${i} מתוך ${n}`));
      await api.understand(ex.id);
      location.hash = `#/e/${enc(ex.id)}/setup`;
    } catch (e) { go.disabled = false; lock(false); say(e?.mine || (e?.status ? errText(e) : 'הקובץ לא נפתח. אולי הוא פגום, או שזה לא PDF או Word.')); }
  }
  const main = h('main', {}, phase(0, 'המחוון', 'קריאת המחוון', 'לאשר', 'המבחנים'),
    h('div', { class: 'what' }, h('h1', {}, same ? `להמשיך להכין: ${same.title || 'מבחן חדש'}` : 'מבחן חדש'), h('p', {}, same ? 'המבחן הזה עוד בלי מחוון. מעלים אותו כאן, והוא נקרא.' : 'מתחילים במחוון. הוא נקרא, ואת רואה מה הובן לפני שמשהו נבדק.')),
    drop, small,
    h('details', { class: 'details', open: kept ? '' : null }, h('summary', {}, 'פרטי המבחן ', h('small', {}, 'השם יתמלא מהמחוון. אפשר לשנות.')),
      h('div', { class: 'fields' }, h('label', {}, 'שם המבחן', title), h('label', {}, 'כיתה', cls), h('label', {}, 'יח״ל', units), h('label', {}, 'תאריך', date), grpL)),
    h('div', { class: 'decide' }, h('div', { class: 'go' }, go, note)));
  shell(root, main, howSide(0));
}

/* ------------------------------------------------------------ 2 · Claude reads */
const STEPS = [
  ['transcribe', 'קריאת העמודים של המחוון', ['כל עמוד נקרא ומועתק לטקסט', 'הנוסחאות והטבלאות נשמרות כמו שהן', 'העמודים מחוברים למחוון אחד']],
  ['understand', 'קריאת המחוון: השאלות, הסעיפים והמשקל', ['הפתרון המלא נקרא', 'המחוון מחולק לשאלות ולסעיפים', 'נקבע כמה שווה כל סעיף', 'נבדק שהסעיפים מסתכמים ל־100%', 'נרשמות ההורדות שבמחוון']],
  ['locate', 'מציאת כל שאלה בשאלון', ['כל שאלה נמצאת בדף של השאלון', 'השאלה המקורית נגזרת מהדף, כדי שתראי אותה ליד הפתרון']],
];
let poll = null;
async function reading(root, ex, j) {
  clearTimeout(poll);
  const steps = STEPS.filter(([k]) => k !== 'transcribe' || ex.rubricPages?.length).filter(([k]) => k !== 'locate' || ex.questionnaire?.pages?.length);
  const at = Math.max(0, steps.findIndex(([k]) => k === (j?.progress?.step || steps[0][0])));
  const failed = j && ['failed', 'cancelled'].includes(j.status);
  const main = h('main', {}, phase(1, 'המחוון', 'קריאת המחוון', 'לאשר', 'המבחנים'),
    h('div', { class: 'what' }, h('h1', {}, failed ? 'המחוון לא נקרא' : 'קוראים את המחוון'),
      h('p', {}, failed ? 'זה קורה לפעמים. אפשר לנסות שוב, ואם זה חוזר, להעלות את המחוון כקובץ Word.' : 'זה לוקח דקה או שתיים. אפשר לסגור את החלון: כשתחזרי, זה יחכה לך ב„המבחנים שלי”.')),
    working({ steps, at, since: j?.started || j?.created || null, usual: 'דקה או שתיים', failed }),
    failed ? h('div', { class: 'decide' }, h('div', { class: 'go' }, h('button', { class: 'ink', onclick: async () => { await api.understand(ex.id); setupPage(root, ex.id); } }, 'לנסות שוב'),
      h('a', { class: 'ghost keep', href: '#/new' }, 'להעלות מחוון אחר'))) : null);
  shell(root, main, howSide(1), ex.title);
  if (!failed) poll = setTimeout(() => { if (location.hash.startsWith(`#/e/${enc(ex.id)}/setup`)) setupPage(root, ex.id); }, 1500);
}

/* ------------------------------------------------------------ 3–5 · what Claude understood, one thing at a time */
/** which question a question about the rubric is about: its "q", else the first number in its text ("ד1(2): …" → 1) */
const askQ = (a, qs) => { const n = Number.isInteger(+a.q) && a.q != null ? +a.q : +(String(a.text).match(/\d+/) || [])[0]; return qs.some(x => x.q === n) ? n : null; };
/** the rubric's own words for question q (G.rubricSection), its part in bold when it can be found */
function rubricOf(eid, q, part) {
  const box = h('div', { class: 'pcs' });
  Promise.all([api.rubric(eid).catch(() => ({})), engine().catch(() => null)]).then(([r, G]) => {
    const sec = (G?.rubricSection ? G.rubricSection(r?.text || '', q.q).section : '').split(/\n(?=שאלה \d+\s*[–-])/)[0];
    box.replaceChildren(h('span', { class: 'src' }, sec ? 'מהמחוון' : 'כך הובן מהמחוון'), ...partCards({ G, q, sec, only: part }));   // without its section: the parts as understood
  }).catch(e => { console.warn(e); });
  return box;
}
const mineOpt = o => /^ההצעה שלי:\s*/.test(o);
const optText = o => String(o).replace(/^ההצעה שלי:\s*/, '');
const sumOf = q => (q.parts || []).reduce((a, p) => a + (+p.weight || 0), 0);
const warnOf = q => q.ok === false ? (q.note || 'לא בטוח שהשאלה הזו הובנה נכון.') : (q.parts?.length && Math.abs((q.sum ?? sumOf(q)) - 100) > 0.5) ? `הסעיפים מסתכמים ל־${Math.round((q.sum ?? sumOf(q)) * 10) / 10}%, לא ל־100%.` : '';

/** the printed question: its crop from the questionnaire, else the question as Claude read it */
function printed(eid, q, statement) {
  const box = h('div', { class: 'printed' }, h('span', { class: 'src' }, 'השאלה'), statement || '');
  const lines = (G, s) => G ? statementLines(G, s) : [s];          // the math set as math, never backwards in the Hebrew
  engine().then(G => { if (statement && box.querySelector('.src')?.textContent === 'השאלה') box.replaceChildren(h('span', { class: 'src' }, 'השאלה'), ...lines(G, statement)); }).catch(() => {});
  api.original(eid, q).then(async o => {
    if (!o.page) { if (o.statement) { const G = await engine().catch(() => null); box.replaceChildren(h('span', { class: 'src' }, 'השאלה, כמו שנקראה מהמחוון'), ...lines(G, o.statement)); } return; }
    const bm = await createImageBitmap(await api.qnPage(eid, o.page)), k = bm.width / 1000, [x0, y0, x1, y1] = o.box, pad = 14;
    const sx = Math.max(0, (x0 - pad) * k), sy = Math.max(0, (y0 - pad) * k), sw = Math.min(bm.width - sx, (x1 - x0 + 2 * pad) * k), sh = Math.min(bm.height - sy, (y1 - y0 + 2 * pad) * k);
    const c = h('canvas', { class: 'orig-img', role: 'img', 'aria-label': `שאלה ${q} מתוך השאלון, עמוד ${o.page}` }); c.width = Math.round(sw); c.height = Math.round(sh);
    c.getContext('2d').drawImage(bm, sx, sy, sw, sh, 0, 0, c.width, c.height);
    box.replaceChildren(h('span', { class: 'src' }, `מהשאלון · עמוד ${o.page}`), c);
  }).catch(() => {});
  return box;
}

export async function setupPage(root, eid, step) {
  clearTimeout(poll);
  const ex = await api.exam(eid);
  if (ex.status === 'ready') { location.hash = `#/e/${enc(eid)}`; return; }
  if (!ex.understanding) {
    const j = (await api.jobs(eid)).find(x => x.kind === 'understand');
    if (!j) { if (ex.rubricAt) await api.understand(eid); else return newExam(root, ex); }      // no rubric yet: this exam's first step, not a new exam
    return reading(root, ex, j);
  }
  const u = ex.understanding, qs = u.questions || [], asks = u.asks || [];
  const d = { asks: {}, ok: {}, fix: {}, scheme: null, ...(ex.setupDraft || {}) };
  const order = [...asks.map((_, i) => 'a' + i), ...qs.map(q => 'q' + q.q), 'g'];
  const isDone = k => k[0] === 'a' ? d.asks[k.slice(1)] != null : k[0] === 'q' ? !!(d.ok[k.slice(1)] || d.fix[k.slice(1)]) : !!d.scheme;
  const cur = order.includes(step) ? step : order.find(k => !isDone(k)) || 'g';
  const at = order.indexOf(cur);
  const to = k => { location.hash = `#/e/${enc(eid)}/setup/${k}`; };
  const save = async () => { await api.patchExam(eid, { setupDraft: d }); };
  const next = async () => { await save(); const n = order.slice(at + 1).find(k => !isDone(k)) || order[at + 1]; if (n) to(n); };
  const prev = at > 0 ? h('button', { class: 'ghost keep', onclick: () => to(order[at - 1]) }, 'הקודם') : null;

  // the map of the setup, beside the work
  const li = (k, num, text, small, warn) => h('li', { class: [k === cur ? 'now' : isDone(k) ? 'dn' : warn ? 'warn' : null].filter(Boolean).join(' ') || null, onclick: () => to(k), onkeydown: ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); to(k); } }, tabindex: 0, 'aria-current': k === cur ? 'step' : null },
    h('i', {}, isDone(k) && k !== cur ? '✓' : warn ? '!' : num), h('span', { class: 't', title: text }, text), small ? h('small', {}, small) : null);
  const side = h('aside', { class: 'side' }, h('h2', {}, 'מה צריך לאשר'), h('ol', { class: 'smap' },
    asks.length ? [h('li', { class: 'pt' }, 'שאלות על המחוון'), asks.map((a, i) => li('a' + i, i + 1, a.text, ''))] : null,
    h('li', { class: 'pt' }, 'המחוון, שאלה אחרי שאלה'),
    qs.map(q => li('q' + q.q, q.q, `שאלה ${q.q}${q.topic ? ' · ' + q.topic : ''}`, d.fix[q.q] ? 'תיקנת' : warnOf(q) ? 'לבדוק' : count((q.parts || []).length, 'סעיף אחד', 'סעיפים'), !!warnOf(q))),
    h('li', { class: 'pt' }, 'בסוף'), li('g', '%', 'איך מחושב הציון', '')));
  const aPh = asks.length ? [`שאלות${cur[0] === 'a' ? ` · ${+cur.slice(1) + 1} מתוך ${asks.length}` : ''}`] : [];
  const where = phase(cur[0] === 'a' ? 0 : cur[0] === 'q' ? aPh.length : aPh.length + 1, ...aPh, `המחוון${cur[0] === 'q' ? ` · ${qs.findIndex(q => 'q' + q.q === cur) + 1} מתוך ${qs.length}` : ` · ${count(qs.length, 'שאלה אחת', 'שאלות')}`}`, 'הציון');
  const main = h('main', {}, where);

  if (cur[0] === 'a') {                                   // one of Claude's questions, the answer last
    const i = +cur.slice(1), a = asks[i], opts = a.options || [];
    let pick = d.asks[i]?.pick ?? null; const other = h('input', { class: 'other', placeholder: 'במילים שלך', value: d.asks[i]?.other || '', hidden: pick !== -1 });
    const btns = [...opts.map((o, k) => h('button', { 'data-k': k, class: pick === k ? 'on' : null }, optText(o), mineOpt(o) ? h('small', {}, 'ההצעה') : null)),
      h('button', { 'data-k': -1, class: pick === -1 ? 'on' : null }, 'תשובה אחרת')];
    btns.forEach(b => b.addEventListener('click', () => { pick = +b.dataset.k; btns.forEach(x => x.classList.toggle('on', x === b)); other.hidden = pick !== -1; if (pick === -1) other.focus(); }));
    const qn = askQ(a, qs), q = qs.find(x => x.q === qn);
    main.append(...[h('div', { class: 'ask' }, h('h1', {}, a.text), h('p', {}, 'שאלות רק על מה שלא ברור במחוון. התשובה שלך נשמרת עם המבחן, והבדיקה תהיה לפיה.')),
      a.why || a.example ? h('div', { class: 'askwhy' }, a.why ? h('div', {}, h('b', {}, 'מה לא ברור'), h('p', {}, a.why)) : null,
        a.example ? h('div', { class: 'ex' }, h('b', {}, 'למשל'), h('p', {}, a.example)) : null) : null,
      q ? h('div', { class: 'two askref' }, h('div', { class: 'col' }, h('div', { class: 'qhead small' }, h('h2', {}, `שאלה ${q.q}${q.topic ? ' · ' + q.topic : ''}`, a.part ? h('span', { class: 'chip' }, `סעיף ${a.part}`) : null)),
        rubricOf(eid, q, a.part)), printed(eid, q.q, q.statement)) : null,
      h('div', { class: 'decide' }, h('span', { class: 'q' }, 'מה התשובה?'), h('div', { class: 'amount opts', role: 'group', 'aria-label': 'התשובה' }, btns), other,
        h('div', { class: 'go' }, h('button', { class: 'ink', onclick: async () => {
          if (pick == null) return toast('צריך לבחור תשובה.'); if (pick === -1 && !other.value.trim()) { other.focus(); return; }
          d.asks[i] = { pick, other: other.value.trim() }; try { await next(); } catch (e) { toast(errText(e)); } } }, 'להמשיך ←'), prev))].filter(Boolean));
  } else if (cur[0] === 'q') {                            // one question of the rubric: the question as given, the rubric part by part
    const q = qs.find(x => 'q' + x.q === cur), w = warnOf(q);
    d.fixParts ||= {};
    const fixesOf = () => d.fixParts[q.q] || (d.fix[q.q] ? { '': d.fix[q.q] } : {});
    const joinFix = fx => Object.entries(fx).filter(([, t]) => t).map(([p, t]) => p ? `סעיף ${p}: ${t}` : t).join(' · ');
    const setFix = async (part, text) => {                  // one part's fix, in her words; the question's fix is all of them
      const fx = { ...fixesOf() }; if (text) fx[part] = text; else delete fx[part];
      d.fixParts[q.q] = fx; const all = joinFix(fx); if (all) { d.fix[q.q] = all; delete d.ok[q.q]; } else delete d.fix[q.q];
      try { await save(); toast(text ? 'התיקון נשמר.' : 'התיקון בוטל.'); setupPage(root, eid, cur); } catch (e) { toast(errText(e)); }
    };
    const cardsBox = h('div', { class: 'pcs' }, h('p', { class: 'wait' }, 'המחוון נטען…'));
    const qBox = h('section', { class: 'qcard' }, h('span', { class: 'src' }, 'השאלה'), h('div', { class: 'qtext' }, q.statement || ''));
    Promise.all([api.rubric(eid).catch(() => ({})), engine().catch(() => null), api.original(eid, q.q).catch(() => ({}))]).then(async ([r, G, o]) => {
      const sec = (G?.rubricSection ? G.rubricSection(r.text || '', q.q).section : '').split(/\n(?=שאלה \d+\s*[–-])/)[0];
      cardsBox.replaceChildren(...partCards({ G, q, sec, fixes: fixesOf(), onFix: setFix }),
        h('button', { class: 'linkish other-fix', type: 'button', onclick: () => {
          const ta = h('textarea', { id: 'qfix', rows: 3, 'aria-label': 'מה לא נכון בשאלה הזו' }); ta.value = fixesOf()[''] || '';
          dialog('משהו אחר בשאלה הזו', [h('p', {}, 'מה לא נכון, מעבר לסעיפים? למשל: עונים רק על שניים מהסעיפים.'), ta],
            [{ label: 'לשמור', primary: true, run: () => setFix('', ta.value.trim() || null) }, { label: 'ביטול' }]); setTimeout(() => ta.focus(), 0); } }, 'משהו אחר בשאלה הזו לא נכון?'));
      if (o?.page) {                                      // the question cut from the questionnaire she uploaded: as the students saw it
        const bm = await createImageBitmap(await api.qnPage(eid, o.page)), k = bm.width / 1000, [x0, y0, x1, y1] = o.box, pad = 14;
        const sx = Math.max(0, (x0 - pad) * k), sy = Math.max(0, (y0 - pad) * k), sw = Math.min(bm.width - sx, (x1 - x0 + 2 * pad) * k), sh = Math.min(bm.height - sy, (y1 - y0 + 2 * pad) * k);
        const c = h('canvas', { class: 'orig-img', role: 'img', 'aria-label': `שאלה ${q.q} מתוך השאלון, עמוד ${o.page}` }); c.width = Math.round(sw); c.height = Math.round(sh);
        c.getContext('2d').drawImage(bm, sx, sy, sw, sh, 0, 0, c.width, c.height);
        qBox.replaceChildren(h('span', { class: 'src' }, `מהשאלון · עמוד ${o.page}`), c,
          q.statement ? h('details', { class: 'astext' }, h('summary', {}, 'כמו שנקראה'), h('div', { class: 'qtext' }, ...statementLines(G, q.statement))) : null);
      } else qBox.replaceChildren(h('span', { class: 'src' }, o?.statement || q.statement ? 'השאלה, כמו שנקראה' : 'השאלה'), h('div', { class: 'qtext' }, ...statementLines(G, o?.statement || q.statement || '')));
      if (q.answers) qBox.append(h('p', { class: 'answers' }, h('span', { class: 'k' }, 'תשובות סופיות'), h('span', {}, ...richText(G, q.answers))));
    }).catch(() => { cardsBox.replaceChildren(h('p', { class: 'wait' }, 'המחוון לא נטען. אפשר לרענן.')); });
    const fixed = Object.keys(fixesOf()).length;
    main.append(h('div', { class: 'qhead' }, h('h1', {}, `שאלה ${q.q}${q.topic ? ' · ' + q.topic : ''}`), h('span', {}, count((q.parts || []).length, 'סעיף אחד', 'סעיפים'))),
      ...[w ? h('p', { class: 'warnline' }, '⚠ ', w) : null].filter(Boolean),
      h('div', { class: 'qrev' }, qBox, cardsBox),
      h('div', { class: 'decide' }, h('span', { class: 'q' }, fixed ? count(fixed, 'תיקון אחד בשאלה הזו', 'תיקונים בשאלה הזו') : 'כך במחוון?'), h('div', { class: 'go' },
        h('button', { class: 'ink', onclick: async () => { if (!fixed) d.ok[q.q] = true; try { await next(); } catch (e) { toast(errText(e)); } } }, fixed ? 'להמשיך עם התיקונים ←' : 'נכון, להמשיך ←'), prev)));
  } else {                                                // how the grade is computed, then "הכל נכון, אפשר להתחיל"
    const tr = (u.tracks || []).map((t, i) => ({ id: 't' + (i + 1), name: t.name || '', n: +t.questions || qs.length, pts: t.points || null }));
    const all = qs.length, choices = [];
    tr.forEach((t, i) => choices.push({ key: t.id, title: t.n < all ? `${t.n} מתוך ${all}, כל שאלה ${Math.round(100 / t.n * 10) / 10} נקודות` : `כל ${all} השאלות נספרות`, sub: [i === 0 ? 'ההצעה, מהמחוון' : '', t.name].filter(Boolean).join(' · '), scheme: { tracks: tr, def: t.id } }));
    if (!tr.some(t => t.n === all)) choices.push({ key: 'all', title: `כל ${all} השאלות נספרות`, sub: `כל שאלה ${Math.round(100 / all * 10) / 10} נקודות`, scheme: { tracks: [{ id: 't1', name: '', n: all, pts: null }], def: 't1' } });
    const nIn = h('input', { type: 'number', min: 1, max: all, value: d.scheme?.custom || Math.max(1, all - 1), class: 'nin', 'aria-label': 'כמה שאלות נספרות' });
    choices.push({ key: 'other', title: 'אחרת', sub: 'כמה שאלות נספרות', custom: true });
    let sel = d.scheme?.key || choices[0].key;
    const ex2 = h('div', { class: 'example' });
    const nOf = () => sel === 'other' ? Math.max(1, Math.min(all, +nIn.value || all)) : (choices.find(c => c.key === sel).scheme.tracks.find(t => t.id === choices.find(c => c.key === sel).scheme.def)?.n || all);
    const example = () => { const n = nOf(); ex2.replaceChildren(h('b', {}, 'לדוגמה: '), n < all ? `תלמיד/ה שענו על יותר מ־${n} שאלות: תתבקשי לבחור אילו נספרות, והשאר נבדקות ללמידה בלבד. כך כתוב גם בדף הסיכום.`
      : `כל השאלות נספרות, וכל אחת שווה ${Math.round(100 / n * 10) / 10} נקודות.`); };
    const rows = choices.map(c => h('div', { class: 'track' + (c.key === sel ? ' on' : ''), role: 'radio', tabindex: 0, 'aria-checked': String(c.key === sel), 'data-key': c.key },
      h('span', { class: 'r' }), h('b', {}, c.title), h('span', {}, c.custom ? [c.sub, ': ', nIn] : c.sub)));
    rows.forEach(r => { const pickIt = () => { sel = r.dataset.key; rows.forEach(x => { x.classList.toggle('on', x === r); x.setAttribute('aria-checked', String(x === r)); }); example(); };
      r.addEventListener('click', pickIt); r.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); pickIt(); } }); });
    nIn.addEventListener('input', example); example();
    const left = order.filter(k => k !== 'g' && !isDone(k));
    const goB = h('button', { class: 'ink', onclick: async () => {
      const c = choices.find(x => x.key === sel), scheme = c.custom ? { tracks: [{ id: 't1', name: '', n: nOf(), pts: null }], def: 't1' } : c.scheme;
      d.scheme = { key: sel, custom: sel === 'other' ? nOf() : null };
      const notes = asks.map((a, i) => { const x = d.asks[i]; if (!x) return null; const t = x.pick === -1 ? x.other : optText((a.options || [])[x.pick] || ''); return t ? `${a.text} ← ${t}` : null; }).filter(Boolean)
        .concat(Object.entries(d.fix).map(([q, t]) => `תיקון של המורה להבנת המחוון, שאלה ${q}: ${t}`));
      goB.disabled = true;
      try { await save(); await api.confirm(eid, { scheme, setupNotes: notes }); location.hash = `#/e/${enc(eid)}/upload`; }
      catch (e) { goB.disabled = false; toast(errText(e)); } } }, 'הכל נכון, אפשר להתחיל ←');
    main.append(h('div', { class: 'what' }, h('h1', {}, 'איך מחושב הציון במבחן הזה?'),
      h('p', {}, tr.length ? `מהמחוון הובן: ${tr[0].n < all ? `עונים על ${tr[0].n} שאלות מתוך ${all}` : `כל ${all} השאלות נספרות`}.` : 'במחוון לא נמצא כמה שאלות נספרות.')),
      h('div', { class: 'tracks', role: 'radiogroup', 'aria-label': 'איך מחושב הציון' }, rows), ex2,
      h('div', { class: 'decide' }, h('span', { class: 'q' }, left.length ? `${left.length === 1 ? 'נשאר דבר אחד' : `נשארו ${left.length} דברים`} לאשר. אפשר לחזור אליהם, או להתחיל כך.` : 'הכל נכון?'),
        h('div', { class: 'go' }, goB, prev, h('span', { class: 'note' }, 'אחרי זה: מעלים את הסריקות של הכיתה, והבדיקה מתחילה.'))));
  }
  shell(root, main, side, ex.title);
}
