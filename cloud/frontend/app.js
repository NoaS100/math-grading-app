// בודקת in the cloud: the skeleton of the frontend. Plain modules, no build step, same habits as app/:
// text always goes in as text (never as markup), every screen draws into its own box, button names as she knows them.
// The full screens of app/ (the review screen with its marks, rules, people) move here one by one: see cloud/PLAN.md.
import { api, auth, ApiError } from './api.js';

const $ = id => document.getElementById(id);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
let view = null, tt;
const set = (el, ...kids) => { el.replaceChildren(...kids.flat(9).filter(k => k != null && k !== false)); return el; };
const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 4000); };
const errText = e => e instanceof ApiError
  ? ({ 401: 'צריך להתחבר שוב.', 409: e.code === 'missing_reason' ? 'לכל הורדה צריך נימוק לפני האישור.' : e.code === 'conflict' ? 'המבחן השתנה בחלון אחר. כדאי לרענן.' : 'אי אפשר עדיין.' }[e.status] || 'משהו השתבש. אפשר לנסות שוב.')
  : 'אין חיבור לשרת. כדאי לבדוק את האינטרנט.';
const pct = n => `${Math.round(n * 10) / 10}%`;
const STATUS = { new: 'עוד לא נבדק', running: 'בבדיקה', review: 'מחכה לך', approved: 'אושר', error: 'לא הצליח' };
const JOB = { queued: 'בתור', running: 'עובד', waiting: 'מחכה למגבלת השימוש של Claude, וימשיך לבד', done: 'הסתיים', failed: 'נכשל', cancelled: 'נעצר' };

/* ------------------------------------------------------------ routing */
const views = { exams: vExams, exam: vExam, paper: vPaper, table: vTable, usage: vUsage, question: vQuestion };
async function route() {
  clearInterval(route.poll);
  const [name, ...args] = (location.hash.slice(1) || 'exams').split('/');
  const box = view = h('div', { class: 'view' });
  $('main').replaceChildren(box);
  if (!auth.get()) return vSignIn(box);
  try { await (views[name] || vExams)(box, ...args.map(decodeURIComponent)); }
  catch (e) { if (e instanceof ApiError && e.status === 401) { auth.clear(); return vSignIn(box); } set(box, h('p', { class: 'err' }, errText(e))); }
}
addEventListener('hashchange', route);

/* ------------------------------------------------------------ sign-in (skeleton: a development token; the real sign-in is an open decision) */
function vSignIn(box) {
  const t = h('input', { id: 'token', autocomplete: 'off', placeholder: 'dev-teacher' });
  set(box, h('h1', {}, 'כניסה'), h('div', { class: 'card' },
    h('p', { class: 'small' }, 'בגרסה המקומית נכנסים עם קוד פיתוח. בענן תהיה כאן כניסה אמיתית.'),
    h('label', {}, 'קוד כניסה ', t),
    h('button', { id: 'signin', onclick: () => { auth.set(t.value.trim() || 'dev-teacher'); route(); } }, 'כניסה')));
}

/* ------------------------------------------------------------ my exams */
async function vExams(box) {
  const exams = await api.exams();
  const title = h('input', { id: 'title', placeholder: 'למשל: מתכונת חורף' }), cls = h('input', { id: 'cls', placeholder: 'יא 3' });
  set(box, h('h1', {}, 'המבחנים שלי'),
    exams.length ? h('div', { class: 'card' }, h('table', {}, h('tbody', {}, exams.sort((a, b) => b.created - a.created).map(e =>
      h('tr', {}, h('td', {}, h('a', { href: `#exam/${e.id}` }, e.title)), h('td', {}, e.cls), h('td', { class: 'small' }, e.date)))))) : h('p', { class: 'empty' }, 'עוד אין מבחנים.'),
    h('h2', {}, '+ מבחן חדש'),
    h('div', { class: 'card' }, h('label', {}, 'שם המבחן ', title), h('label', {}, 'כיתה ', cls),
      h('button', { id: 'create', onclick: async () => {
        if (!title.value.trim()) return toast('צריך שם למבחן.');
        try { const e = await api.newExam({ title: title.value, cls: cls.value }); location.hash = `exam/${e.id}`; } catch (e) { toast(errText(e)); }
      } }, 'יצירת המבחן')));
}

/* ------------------------------------------------------------ one exam: rubric → understanding → papers → grading */
async function vExam(box, eid) {
  const [ex, papers, jobs, corrections, proposals, sv, qlist] = await Promise.all([api.exam(eid), api.papers(eid), api.jobs(eid), api.corrections(eid), api.proposals(eid),
    api.surveyState(eid).catch(() => null), api.questions(eid).catch(() => [])]);
  const live = jobs.find(j => ['queued', 'running', 'waiting'].includes(j.status));
  const again = () => { if (view === box) route(); };
  if (live) watch(box, live.id, again);
  const rubric = h('textarea', { id: 'rubric', placeholder: 'המחוון כטקסט. (בגרסה המלאה: קובץ ה־docx, כמו היום.)' });
  const steps = [];
  if (ex.status === 'new' || ex.status === 'setup') steps.push(h('h2', {}, 'המחוון'), h('div', { class: 'card' }, rubric,
    h('div', { class: 'row' }, h('button', { id: 'understand', disabled: !!live, onclick: async () => {
      if (!rubric.value.trim()) return toast('צריך להדביק את המחוון.');
      try { await api.putRubric(eid, rubric.value, 'rubric.txt'); const j = await api.understand(eid); watch(box, j.id, again); } catch (e) { toast(errText(e)); }
    } }, 'Claude, תקרא את המחוון'))));
  if (ex.understanding) steps.push(h('h2', {}, 'כך Claude הבין את המחוון'), h('div', { class: 'card' },
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'שאלה'), h('th', {}, 'נושא'), h('th', {}, 'סעיפים'))),
      h('tbody', {}, ex.understanding.questions.map(q => h('tr', {}, h('td', {}, q.q), h('td', {}, q.topic), h('td', {}, (q.parts || []).map(p => `${p.part} ${p.weight}%`).join(' · ')))))),
    (ex.understanding.asks || []).map(a => h('p', { class: 'small' }, '❓ ' + a.text)),
    ex.status === 'setup' ? h('button', { id: 'confirm', onclick: async () => { try { await api.confirm(eid, {}); again(); } catch (e) { toast(errText(e)); } } }, 'הכל נכון, אפשר להתחיל') : null));
  if (ex.status === 'ready') {
    const name = h('input', { id: 'pname', placeholder: 'שם התלמיד/ה' });
    const files = h('input', { id: 'pfiles', type: 'file', accept: 'image/jpeg,image/png', multiple: true });
    const graded = papers.some(s => s.status !== 'new');
    steps.push(h('h2', {}, 'מבחנים סרוקים'), h('div', { class: 'card' },
      h('div', { class: 'row' }, name, files, h('button', { id: 'upload', class: 'sec', onclick: async e => {
        if (!name.value.trim() || !files.files.length) return toast('צריך שם ותמונות של הדפים.');
        e.target.disabled = true;
        try { const s = await api.newPaper(eid, name.value); for (const f of files.files) await api.addPage(eid, s.id, f); again(); }
        catch (er) { toast(errText(er)); e.target.disabled = false; }
      } }, 'העלאה')),
      h('p', { class: 'small' }, 'בגרסה המלאה: קובץ PDF לכל תלמיד, והדפים נחתכים בדפדפן כמו היום.')),
      h('h2', {}, 'לפני שמתחילים'),
      h('div', { class: 'row' }, h('button', { id: 'survey', class: 'sec', disabled: !!live || !papers.length, onclick: async () => {
        try { const j = await api.survey(eid); watch(box, j.id, again); } catch (e) { toast(errText(e)); } } }, sv?.job ? 'סקר כיתה שוב' : 'סקר כיתה'),
        h('span', { class: 'small' }, 'Claude מסתכל על התשובות של כל הכיתה ושואל אותך מה שצריך להחליט לפני הבדיקה.')),
      sv?.card && (sv.card.main.length || sv.card.minor.length) ? surveyCard(eid, sv.card, again) : null,
      qlist.length ? h('div', { class: 'row', id: 'byq' }, h('span', {}, 'עבודה לפי שאלה:'), qlist.map(x => h('a', { href: `#question/${eid}/${x.q}` }, `שאלה ${x.q}`, x.open ? ` (${x.open} ❓)` : ''))) : null,
      h('div', { class: 'row' },
        h('button', { id: 'pilot', disabled: !!live || !papers.length, onclick: () => start(box, eid, graded ? {} : { limit: 2 }, again) }, graded ? 'בדיקת כל השאר' : 'בדיקת 2 מבחנים ראשונים'),
        h('a', { href: `#table/${eid}` }, 'טבלת ציונים')),
      h('div', { id: 'jobbar' }),
      h('div', { class: 'card' }, h('table', { id: 'papers' }, h('tbody', {}, papers.map(s => h('tr', {},
        h('td', {}, s.status === 'review' || s.status === 'approved' ? h('a', { href: `#paper/${eid}/${s.id}` }, s.name) : s.name),
        h('td', {}, h('span', { class: 'status' }, STATUS[s.status] || s.status)),
        h('td', {}, s.status === 'review' || s.status === 'approved' ? s.grade.round : ''),
        h('td', { class: 'small' }, `${s.pages.length} דפים`)))))),
      fixes(eid, corrections, proposals, again));
  }
  set(box, h('p', { class: 'small' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' › ', ex.title), h('h1', {}, ex.title), h('div', { id: 'jobbar0' }), steps);
}
/* a correction to the rubric, and what it did: the summary card and what waits for her (old grade → new) */
function fixes(eid, corrections, proposals, again) {
  const ta = h('textarea', { id: 'fixText', placeholder: 'למשל: בשאלה 4 סעיף ב גם הוכחה בדרך אחרת מקבלת ניקוד מלא.' });
  const last = corrections.at(-1), sum = last?.summary;
  const act = fn => async () => { try { await fn(); again(); } catch (e) { toast(errText(e)); } };
  return h('div', {},
    h('h2', {}, 'תיקון או הבהרה במחוון'),
    h('div', { class: 'card' }, ta, h('div', { class: 'row' }, h('button', { id: 'saveFix', onclick: act(async () => {
      if (!ta.value.trim()) throw new Error('empty');
      await api.correct(eid, { kind: 'text', text: ta.value.trim() }); toast('✓ נשמר. שני המבחנים הבאים בתור מתעדכנים עכשיו.');
    }) }, 'שמירת התיקון'))),
    sum ? h('div', { class: 'card', id: 'fixCard' }, h('h2', {}, `התיקון „${last.text}”`),
      h('p', {}, `נבדק ב־${sum.checked} מתוך ${sum.graded} מבחנים. השתנו: ${sum.changed}.`,
        sum.notYetChecked.later ? ` ${sum.notYetChecked.later} יתעדכנו כשיגיע תורם.` : '', sum.done ? '' : ' עוד בודק…')) : null,
    proposals.length ? h('div', { class: 'card', id: 'waiting' }, h('h2', {}, 'מחכים לך'),
      h('p', { class: 'small' }, 'מבחנים שכבר פתחת או אישרת: הציון לא משתנה עד שתאשרי.'),
      h('table', {}, h('tbody', {}, proposals.map(p => h('tr', {}, h('td', {}, h('a', { href: `#paper/${eid}/${p.sid}` }, p.name)),
        h('td', { class: 'change' }, `${p.gradeFrom} ← ${p.gradeTo}`),          // right to left: old ← new
        h('td', {}, h('button', { onclick: act(() => api.accept(eid, p.id)) }, 'אישור'), ' ', h('button', { class: 'sec', onclick: act(() => api.reject(eid, p.id)) }, 'להשאיר כמו שהיה')))))),
      h('div', { class: 'row' }, h('button', { id: 'acceptAll', onclick: act(() => api.acceptAll(eid)) }, `לאשר את כל ה־${proposals.length}`))) : null);
}
/* the card "לפני שמתחילים": the main questions with their ready answers (the recommendation first) and examples, the rest folded */
function surveyCard(eid, c, again) {
  const item = i => {
    const ex = h('div', { class: 'examples' });
    (i.examples || []).forEach((_, n) => showExample(eid, i.id, n, ex));
    const act = b => async () => { try { const r = await api.answerItem(eid, i.id, b); toast('✓ נשמר במחוון של המבחן.');
      if (r.rule?.suggested && confirm(`לשמור גם ב„הכללים שלי”?\n${r.rule.text}`)) await api.addRule(r.rule.text); again(); } catch (e) { toast(errText(e)); } };
    return h('div', { class: 'card item', 'data-kind': i.kind }, h('p', {}, h('b', {}, i.question)), h('p', { class: 'small' }, `${i.text} · ${i.count} תלמידים`), ex,
      h('div', { class: 'row' }, i.options.map((o, n) => h('button', { class: n ? 'sec' : '', onclick: act({ option: n }) }, n ? o.label : `${o.label} (מומלץ)`)),
        i.options.length ? h('button', { class: 'sec', onclick: act({ later: true }) }, 'לא יודעת עכשיו') : null));
  };
  return h('div', { id: 'surveyCard' }, c.main.map(item), c.minor.length ? h('details', {}, h('summary', {}, `פחות חשוב (${c.minor.length})`), c.minor.map(item)) : null);
}
/* an example: the page cut close to the answer (in the browser for now; the server will send only the crop) */
async function showExample(eid, iid, n, into) {
  try {
    const x = await api.example(eid, iid, n), blob = await api.page(eid, x.sid, x.page), img = await createImageBitmap(blob);
    const k = img.width / 1000, [x0, y0, x1, y1] = x.crop, c = h('canvas', { class: 'crop', role: 'img', 'aria-label': 'דוגמה מתוך מבחן' });
    c.width = Math.round((x1 - x0) * k); c.height = Math.round((y1 - y0) * k);
    c.getContext('2d').drawImage(img, x0 * k, y0 * k, c.width, c.height, 0, 0, c.width, c.height);
    into.append(c);
  } catch {}
}

/* ------------------------------------------------------------ by question: every student's answer to one question */
async function vQuestion(box, eid, q) {
  const [ex, st] = await Promise.all([api.exam(eid), api.startQ(eid, q)]);
  const list = h('div', { class: 'card' }), detail = h('div', { id: 'answer' });
  const STATE = { not_mapped: 'עוד לא זוהה', waiting: 'מחכה לתורו', graded: 'מוכן', opened: 'פתחת', approved: 'אושר' };
  async function draw() {
    if (view !== box) return clearInterval(route.poll);
    const rows = await api.answers(eid, q).catch(() => null); if (!rows) return;
    set(list, h('table', { id: 'answers' }, h('tbody', {}, rows.map(a => h('tr', { 'data-state': a.state, 'data-ready': a.ready ? '1' : '0' },
      h('td', {}, a.state === 'waiting' || a.state === 'not_mapped' ? a.name : h('a', { href: '#', onclick: ev => { ev.preventDefault(); openAnswer(a); } }, a.name)),
      h('td', {}, h('span', { class: 'status' }, STATE[a.state] || a.state), a.ready && a.inLine ? ' ✓' : ''),
      h('td', {}, a.pct != null ? pct(a.pct) : ''),
      h('td', { class: 'small' }, [a.flags.rotated && 'דף הפוך', a.flags.continued && 'המשך בדף אחר', a.flags.twoAnswers && 'שתי תשובות'].filter(Boolean).join(' · ')),
      h('td', {}, h('a', { href: a.paper }, 'לכל המבחן')))))));
  }
  async function openAnswer(a) {
    try {
      const s = await api.openQ(eid, a.sid, q), r = s.results?.[q];
      const pages = h('div', { class: 'pages' });
      set(detail, h('div', { class: 'card' }, h('h2', {}, `${s.name} · שאלה ${q}`),
        (r?.parts || []).map(p => h('p', {}, `סעיף ${p.part}: `, (p.steps || []).map(x => `${x.score} מתוך ${x.weight}`).join(', '))),
        (r?.marks || []).filter(m => m.kind === 'deduct').map(m => h('p', { class: 'deduct' }, `−${m.amount}% ${m.why || ''}`)),
        s.qApproved?.[q] ? h('p', { class: 'ok' }, '✓ השאלה אושרה') : h('button', { id: 'approveQ', onclick: async () => {
          try { const x = await api.approveQ(eid, a.sid, q); toast(x.readyToReturn ? '✓ אושר. המבחן כולו מוכן להחזרה.' : `✓ אושר (${x.questionsApproved} מתוך ${x.questionsTotal} שאלות).`); draw(); openAnswer(a); }
          catch (e) { toast(errText(e)); } } }, 'אישור שאלה'), pages));
      for (const n of a.pages) { const b = await api.page(eid, a.sid, n).catch(() => null); if (b) pages.append(h('img', { src: URL.createObjectURL(b), alt: `דף ${n}` })); }
      draw();
    } catch (e) { toast(errText(e)); }
  }
  set(box, h('p', { class: 'small' }, h('a', { href: `#exam/${eid}` }, ex.title)), h('h1', {}, `שאלה ${q}`),
    st.card.main.length || st.card.minor.length ? surveyCard(eid, st.card, () => route()) : null,
    h('p', { class: 'small' }, 'שתי התשובות הבאות תמיד בדוקות ומעודכנות. אפשר לסגור את הדף: הבדיקה ממשיכה בשרת.'), list, detail);
  await draw();
  route.poll = setInterval(draw, 1500);
}

async function start(box, eid, b, again) { try { const j = await api.run(eid, b); watch(box, j.id, again); } catch (e) { toast(errText(e)); } }
/* a job's progress, read every second; she may close the page: the job goes on on the server */
function watch(box, jid, done) {
  clearInterval(route.poll);
  const tick = async () => {
    if (view !== box) return clearInterval(route.poll);
    let j; try { j = await api.job(jid); } catch { return; }
    const bar = box.querySelector('#jobbar') || box.querySelector('#jobbar0');
    if (bar) set(bar, h('div', { class: 'bar', id: 'jobstate', 'data-status': j.status }, `${JOB[j.status] || j.status}${j.progress?.now ? ' · ' + j.progress.now : ''}`,
      j.progress?.total ? ` (${j.progress.done} מתוך ${j.progress.total})` : '',
      ['queued', 'running', 'waiting'].includes(j.status) ? h('span', {}, ' ', h('button', { class: 'sec', onclick: () => api.cancel(jid) }, 'עצירה')) : null,
      h('div', { class: 'small' }, 'אפשר לסגור את הדף: הבדיקה ממשיכה בשרת.')));
    if (['done', 'failed', 'cancelled'].includes(j.status)) { clearInterval(route.poll); if (j.status === 'failed') toast('הבדיקה לא הצליחה.'); done(); }
  };
  route.poll = setInterval(tick, 1000); tick();
}

/* ------------------------------------------------------------ one paper (skeleton: the scores, marks and decisions as text, the pages as images) */
async function vPaper(box, eid, sid) {
  const s = await api.open(eid, sid);                 // she opened it: from now on nothing changes it behind her back
  const pages = h('div', { class: 'pages' });
  const ups = (s.updates || []).filter(u => !u.back);
  const qs = Object.values(s.results || {}).sort((a, b) => a.q - b.q);
  set(box, h('p', { class: 'small' }, h('a', { href: `#exam/${eid}` }, 'חזרה למבחן')), h('h1', {}, s.name, ' · ', h('span', { id: 'grade' }, s.grade.round)),
    ups.map(u => h('div', { class: 'bar update' }, `${u.text} (שאלה ${u.q}: ${pct(u.from)} ← ${pct(u.to)})`, ' ',
      h('button', { class: 'sec', onclick: async () => { try { await api.revert(eid, sid, u.key); route(); } catch (e) { toast(errText(e)); } } }, 'להחזיר כמו שהיה'))),
    qs.map(r => h('div', { class: 'card' }, h('h2', {}, `שאלה ${r.q}`),
      (r.parts || []).map(p => h('p', {}, `סעיף ${p.part}: `, (p.steps || []).map(st => `${st.score} מתוך ${st.weight}`).join(', '), h('br'), h('span', { class: 'small' }, (p.steps || []).map(st => st.why).join(' ')))),
      (r.marks || []).filter(m => m.kind === 'deduct').map(m => h('p', { class: 'deduct' }, `−${m.amount}% ${m.why || ''} (דף ${m.page})`)),
      (r.pending || []).map((d, i) => h('div', { class: 'bar' }, d.text, ' ', (d.options || []).map((o, j) =>
        h('button', { class: d.chosen === j ? '' : 'sec', onclick: async () => { try { await api.decide(eid, sid, r.q, i, j, s.version); route(); } catch (e) { toast(errText(e)); } } }, o.label)))))),
    h('div', { class: 'row' }, s.status === 'approved' ? h('span', { class: 'ok' }, `✓ אושר עם ציון ${s.approvedGrade}`)
      : h('button', { id: 'approve', onclick: async () => { try { await api.approve(eid, sid); toast('✓ אושר'); route(); } catch (e) { toast(errText(e)); } } }, 'אישור')),
    h('h2', {}, 'הדפים'), pages);
  for (let n = 1; n <= s.pages.length; n++) {
    const b = await api.page(eid, sid, n).catch(() => null);
    if (b && view === box) pages.append(h('img', { src: URL.createObjectURL(b), alt: `דף ${n}` }));
  }
}

/* ------------------------------------------------------------ grades table, usage */
async function vTable(box, eid) {
  const [ex, rows] = await Promise.all([api.exam(eid), api.grades(eid)]);
  set(box, h('p', { class: 'small' }, h('a', { href: `#exam/${eid}` }, 'חזרה למבחן')), h('h1', {}, 'טבלת ציונים: ', ex.title),
    h('div', { class: 'card' }, h('table', { id: 'grades' }, h('tbody', {}, rows.map(r => h('tr', {}, h('td', {}, r.name), h('td', {}, r.grade ?? ''), h('td', { class: 'small' }, r.approved ? 'אושר' : '')))))));
}
async function vUsage(box) {
  const days = await api.usage(30);
  const sum = { n: 0, inTok: 0, outTok: 0, usd: 0 };
  for (const d of days) for (const x of Object.values(d.jobs || {})) for (const k in sum) sum[k] += +x[k] || 0;
  set(box, h('h1', {}, 'כמה עבד Claude'), h('div', { class: 'card' },
    h('p', {}, `ב־30 הימים האחרונים: ${sum.n} פניות, ${Math.round(sum.inTok / 1000)} אלף טוקנים נכנסים, ${Math.round(sum.outTok / 1000)} אלף יוצאים, בערך $${sum.usd.toFixed(2)}.`)));
}

/* ------------------------------------------------------------ the update notice (the owner writes it before and after an update) */
async function notices() {
  try { const n = await api.notices(); const el = $('notice');
    if (n && Date.now() - n.at < 12 * 3600e3) { el.hidden = false; el.textContent = n.state === 'soon' ? 'עדכון בקרוב. מה שעשית נשמר.' + (n.text ? ' ' + n.text : '') : 'עודכן: ' + n.text; }
  } catch {}
}
route(); if (auth.get()) notices();
