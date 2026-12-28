// By student (cloud/design/concepts/bystudent.html): after the questions, one pass over each paper before she approves it.
// Four moments, in one reading order: who waits → what waits for this student (most often a proposal on a paper she
// approved) → a look over the pages, with the ink → the grade, how each question was decided, and approval.
// Approving never changes a grade. The data: GET …/students, the paper, its proposals.
import { api } from './api.js';
import { logo, menuButton, reportButton } from './chrome.js';
import { h, toast, errText, pageBitmap, count, dialog } from './dom.js';
import { toolsMenu } from './tools.js';
import { cheer } from './cheer.js';
import { moveEditor } from './editor.js';
import { richText } from './mathtext.js';
const mt = text => { const v = h('span', { class: 'mtx' }, text || ''); if (text) engineOnly().then(G => v.replaceChildren(...richText(G, text))).catch(() => {}); return v; };
import { downloadPaper, engineOnly } from './download.js';
import { modeOf, switcher, readingFor, pairs, drawClear, lineAt, wordChoice, wrongReading } from './reading.js';

const TIER = { shared: 'טעות שחוזרת, החלטה לכל הכיתה', her: 'החלטה שלך', rubric: 'לפי המחוון, ברשימה' };
const enc = encodeURIComponent;
const pc = n => h('bdi', { dir: 'ltr' }, n == null ? '—' : `${Math.round(n * 10) / 10}%`);
const go = (eid, ...rest) => { const t = `#/e/${enc(eid)}/s${rest.length ? '/' + rest.map(enc).join('/') : ''}`;
  if (location.hash === t) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = t; };

function bar(ex, eid, root, phase) {
  return h('header', { class: 'bar' }, logo(),
    h('span', { class: 'crumb' }, h('a', { href: `#/e/${enc(eid)}` }, `${ex.title} · ${ex.cls || ''}`), ' › ', h('b', {}, 'לפי תלמיד')),
    h('nav', { class: 'qs mode', 'aria-label': 'איך עוברים' }, h('a', { href: `#/e/${enc(eid)}` }, 'לפי שאלה'), h('a', { class: 'on', href: `#/e/${enc(eid)}/s` }, 'לפי תלמיד')), menuButton('exams'), reportButton());
}
/** what approving still waits for, in words (open.js kinds) */
const mustSay = ms => { const n = k => ms.filter(x => x.kind === k).length;
  return [n('decide') ? count(n('decide'), 'החלטה צהובה אחת', 'החלטות צהובות') : '', n('unclear') ? count(n('unclear'), 'כתב לא ברור אחד', 'מקומות עם כתב לא ברור') : '',
    n('reason') ? count(n('reason'), 'הורדה אחת בלי נימוק', 'הורדות בלי נימוק') : '', n('count') ? 'איך לחשב את הציון' : ''].filter(Boolean).join(' · ') || 'מחכה לך'; };
const examColumn = (st, now) => h('aside', { class: 'side' }, h('h2', {}, `המבחן של ${st.name}`),
  h('ol', { class: 'exam' }, st.questions.map(x => h('li', { class: [x.counted ? '' : 'out', now === x.q ? 'now' : '', st.open.some(o => o.q === x.q) || st.proposals.some(p => p.qs.includes(x.q)) ? 'wait' : ''].join(' ').trim() || null },
    h('b', {}, `שאלה ${x.q}`), h('small', {}, x.dropped ? `לא נבדקת: ${x.why || ''}` : x.counted ? 'נספרת' : 'לא נספרת'), h('span', { class: 'pts' }, x.pct == null ? '—' : String(Math.round(x.pct)))))),
  h('div', { class: 'total' }, h('span', {}, 'הציון'), h('b', {}, st.grade == null ? '—' : String(st.grade))));

export async function byStudent(root, eid, sid, step, n) {
  const [ex, list] = await Promise.all([api.exam(eid), api.students(eid)]);
  if (!sid) return queue(root, ex, eid, list);
  const st = list.find(x => x.sid === sid); if (!st) return go(eid);
  const pos = list.indexOf(st), nextSt = list.slice(pos + 1).concat(list.slice(0, pos)).find(x => x.group === 'waits' || x.group === 'ready');
  // the steps: each one she is not on is a link, so she can go back to the pages to fix something
  const stepAt = (to, cls, text) => to === null ? h('span', { class: cls }, text) : h('a', { class: cls, href: `#/e/${enc(eid)}/s/${enc(sid)}/${to}` }, text);
  const where = cur => h('div', { class: 'where' }, h('span', { class: 'phase' },
    stepAt(cur === 'wait' || !(st.waits || st.pending) ? null : 'wait', cur === 'wait' ? 'on' : 'dn', cur === 'wait' ? `מחכה לך · ${st.waits + st.pending}` : '✓ מחכה לך'),
    stepAt(cur === 'pages' ? null : 'pages', cur === 'pages' ? 'on' : cur === 'grade' ? 'dn' : null, cur === 'grade' ? '✓ הדפים' : 'הדפים'),
    stepAt(cur === 'grade' ? null : 'grade', cur === 'grade' ? 'on' : null, 'הציון והאישור')), h('span', {}, `${st.name} · ${pos + 1} מתוך ${list.length}`));
  if (!step) step = st.waits || st.pending ? 'wait' : 'pages';
  if (step === 'wait' && !(st.waits || st.pending)) step = 'pages';
  const s = await api.paper(eid, sid);
  const main = h('main', {}, where(step));
  let sel = null;
  if (step === 'wait') main.append(...await waitView(eid, st, s));
  else if (step === 'pages') { const v = pagesView(eid, st, s, +n || 1, () => byStudent(root, eid, sid, step, n)); sel = v.sel; main.append(...v.nodes); }
  else main.append(...gradeView(eid, st, s, nextSt, await reasonsCard(eid, s, () => byStudent(root, eid, sid, step, n)), () => byStudent(root, eid, sid, step, n)).filter(Boolean));
  const ctx = () => ({ eid, q: sel?.q ?? st.questions[0]?.q, item: null, sel, refresh: () => byStudent(root, eid, sid, step, n), rerender: () => { const t = toolsMenu(ctx()); tools.replaceWith(t); tools = t; } });
  let tools = toolsMenu(ctx());
  root.replaceChildren(h('div', { class: 'app' }, bar(ex, eid, root), tools, main, examColumn(st, sel?.q)));
}

/* 1 · who waits */
function queue(root, ex, eid, list) {
  const groups = [['waits', 'מחכה לך משהו'], ['ready', 'מוכן לאישור: כל ההחלטות התקבלו'], ['approved', 'אושרו'], ['notGraded', 'עוד לא נבדקו']];
  const say = x => x.group === 'notGraded' ? 'עוד לא נבדק' : x.proposals.length ? `כבר אישרת. ${count(x.proposals.length, 'החלטה מחכה', 'החלטות מחכות')} לך כהצעה` :
    x.open.length ? `${x.open.map(o => `שאלה ${o.q}`).filter((v, i, a) => a.indexOf(v) === i).join(', ')}: ${count(x.open.length, 'פריט אחד', 'פריטים')} שעוד לא עברת עליו` :
    x.pending ? mustSay(x.must || []) : x.group === 'approved' ? `אושר עם ${x.approvedGrade}` : 'כל ההחלטות התקבלו';
  const chip = x => x.group === 'waits' ? (x.proposals.length ? h('span', { class: 'chip p' }, count(x.proposals.length, 'הצעה אחת', 'הצעות')) : h('span', { class: 'chip w' }, `מחכה ${x.waits + x.pending}`))
    : x.group === 'ready' ? h('span', { class: 'chip ok' }, 'לאשר') : x.group === 'approved' ? h('span', { class: 'chip r' }, '✓ אושר') : h('span', { class: 'chip r' }, 'עוד לא');
  const first = list.find(x => x.group === 'waits') || list.find(x => x.group === 'ready');
  const rows = h('div', { class: 'queue' }, groups.map(([g, label]) => { const xs = list.filter(x => x.group === g); if (!xs.length) return null;
    return [h('div', { class: 'qgroup' }, label), xs.map(x => h('a', { class: 'qr', href: x.group === 'notGraded' ? null : `#/e/${enc(eid)}/s/${enc(x.sid)}` },
      h('b', {}, x.name), h('span', { class: 'sc' }, x.grade == null ? '—' : String(x.grade), x.proposals[0] ? h('small', {}, `${x.proposals[0].gradeTo} עם ההצעה`) : null), h('span', { class: 'st2' }, say(x)), chip(x)))]; }));
  const done = list.filter(x => x.group === 'approved').length;
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' }, h('a', { class: 'dn', href: `#/e/${enc(eid)}` }, '✓ לפי שאלה'), h('span', { class: 'on' }, `לפי תלמיד · ${done} מתוך ${list.length}`))),
    h('div', { class: 'what' }, h('h1', {}, 'נשאר מעט לכל תלמיד'), h('p', { class: 'sub' }, 'את רוב ההחלטות כבר קיבלת לכל הכיתה, בשאלות. כאן עוברים על כל מבחן פעם אחת: מה שעוד מחכה, מבט על הדפים, ואישור.')),
    rows, h('div', { class: 'decide' }, h('div', { class: 'go' }, first ? h('a', { class: 'ink btnlink', href: `#/e/${enc(eid)}/s/${enc(first.sid)}` }, `להתחיל: ${first.name} ←`)
        : list.some(x => x.group === 'notGraded') ? h('a', { class: 'ink btnlink', href: `#/e/${enc(eid)}/upload` }, `${count(list.filter(x => x.group === 'notGraded').length, 'מבחן אחד עוד לא נבדק', 'מבחנים עוד לא נבדקו')} ←`)
        : h('span', { class: 'q' }, done === list.length ? '✓ כל המבחנים אושרו' : 'אין מבחן שמחכה לך עכשיו'),
      h('span', { class: 'note' }, 'קודם מי שמחכה לו משהו, אחר כך לפי הסדר בכיתה.'))));
  const side = h('aside', { class: 'side' }, h('h2', {}, 'איך עוברים לפי תלמיד'),
    h('p', { class: 'how' }, 'לכל מבחן שלושה שלבים:', h('br'), '1. מה שעוד מחכה לך (לרוב כלום).', h('br'), '2. מבט על הדפים, עם הסימונים.', h('br'), '3. הציון, ו„✓ אישור המבחן”.'),
    h('p', { class: 'how small' }, 'אישור לא משנה ציון. מבחן שכבר אישרת לא משתנה לבד: כל שינוי מחכה לך כהצעה.'));
  root.replaceChildren(h('div', { class: 'app notools' }, bar(ex, eid, root), main, side));
}

/* 2 · what waits for this student */
async function waitView(eid, st, s) {
  const p0 = st.proposals[0];
  if (p0) {
    const all = await api.proposals(eid), p = all.find(x => x.id === p0.id);
    const ch = p?.changes || [];
    const decide = async ok => { try { if (ok) await api.accept(eid, p0.id); else await api.reject(eid, p0.id); toast(ok ? 'ההצעה התקבלה.' : 'נשאר כמו שאישרת.'); go(eid, st.sid); } catch (e) { toast(errText(e)); } };
    return [h('span', { class: 'kind' }, 'הצעה · על מבחן שכבר אישרת'),
      h('div', { class: 'what' }, h('h1', {}, ch.map(c => `שאלה ${c.q}`).join(', ') + ': ' + (ch[0]?.why || 'שינוי')), h('p', { class: 'sub' }, 'את המבחן אישרת לפני השינוי, ולכן הוא לא נכנס לבד.')),
      h('div', { class: 'ba2' }, h('span', {}, 'הציון'), h('s', {}, String(p0.gradeFrom)), h('span', {}, '←'), h('b', {}, String(p0.gradeTo))),
      h('div', { class: 'prop' }, h('b', {}, 'מה ישתנה במבחן'), ch.map(c => h('span', {}, `שאלה ${c.q}: `, pc(c.from), ' ← ', pc(c.to)))),
      h('div', { class: 'decide' }, h('div', { class: 'go' }, h('button', { class: 'ink', onclick: () => decide(true) }, 'לקבל את ההצעה'), h('button', { class: 'ghost keep', onclick: () => decide(false) }, 'להשאיר כמו שאישרת')),
        h('span', { class: 'note' }, st.proposals.length > 1 ? `ואחריה עוד ${st.proposals.length - 1}.` : 'אחר כך: מבט על הדפים.'))];
  }
  const items = st.open.map(o => h('a', { class: 'lrow', href: `#/e/${enc(eid)}/q/${o.q}/${o.id}` }, h('b', {}, `שאלה ${o.q} · סעיף ${o.part}`), h('span', { class: 'meta' }, o.why || ''), h('span', {}, o.tier === 'shared' ? 'טעות שחוזרת' : 'צריך אותך'), h('span', { class: 'ghost btnlink' }, 'לפתוח')));
  return [h('div', { class: 'what' }, h('h1', {}, `${count(st.open.length + st.pending, 'דבר אחד מחכה', 'דברים מחכים')} לך`), h('p', { class: 'sub' }, 'הם בשאלות: כל אחד נפתח במסך של השאלה, ומשם חוזרים לכאן.')),
    h('div', { class: 'list' }, items, st.pending ? h('p', {}, `${count(st.pending, 'החלטה צהובה אחת', 'החלטות צהובות')} במבחן: הן מופיעות בשאלות שלהן.`) : null),
    h('div', { class: 'decide' }, h('div', { class: 'go' }, h('a', { class: 'ink btnlink', href: `#/e/${enc(eid)}/s/${enc(st.sid)}/pages` }, 'לדפים בינתיים ←')))];
}

/* 3 · a look over the pages, with the ink on them; and, when she asks, the page in clear type (reading.js) */
function pagesView(eid, st, s, n, redraw) {
  n = Math.max(1, Math.min(s.pages.length, n));
  const marks = Object.entries(s.results || {}).flatMap(([q, r]) => (r.marks || []).map((m, k) => ({ ...m, q: +q, k })));
  const onPage = k => marks.filter(m => m.page === k);
  const qOf = k => Object.values(s.results || {}).find(r => (r.parts || []).some(p => p.page === k))?.q ?? null;
  const mode = modeOf(s.id), rot = s.pages[n - 1]?.rotate || 0, here = { eid, sid: s.id, n, q: qOf(n), name: st.name };
  const c = h('canvas', { class: 'sheet', role: 'img', 'aria-label': `${st.name}, דף ${n}${mode === 'clear' ? ', בכתב ברור' : ''}` });
  const left = h('div', { class: mode === 'both' ? 'pairswrap' : 'scanwrap' }, mode === 'both' ? h('p', { class: 'wait' }, 'קורא את הדף…') : c);
  const ded = onPage(n).filter(m => m.kind === 'deduct');
  const strip = h('div', { class: 'thumbs' }, s.pages.map((_, i) => h('a', { href: `#/e/${enc(eid)}/s/${enc(st.sid)}/pages/${i + 1}`, class: [i + 1 === n ? 'on' : '', onPage(i + 1).some(m => m.kind === 'deduct') ? 'mk' : ''].join(' ').trim() || null }, String(i + 1))),
    h('em', {}, 'אדום: דף עם הורדה'));
  const last = n >= s.pages.length;
  const sel = { sid: s.id, name: s.name, page: n, rotate: rot, pagesChanged: !!s.pagesChanged, q: qOf(n) };
  const next = h('div', { class: 'go' },
    last ? h('a', { class: 'ink btnlink', href: `#/e/${enc(eid)}/s/${enc(st.sid)}/grade` }, 'לציון ולאישור ←') : h('a', { class: 'ink btnlink', href: `#/e/${enc(eid)}/s/${enc(st.sid)}/pages/${n + 1}` }, 'הדף הבא ←'),
    mode !== 'scan' ? h('button', { class: 'ghost keep', onclick: () => wrongReading(here) }, 'הקריאה לא נכונה')
      : last ? null : h('a', { class: 'ghost btnlink', href: `#/e/${enc(eid)}/s/${enc(st.sid)}/grade` }, 'לציון ולאישור'));
  const say = mode === 'scan'
    ? [h('div', { class: 'what' }, h('h1', {}, `דף ${n} מתוך ${s.pages.length}`), h('p', { class: 'sub' }, ded.length ? ded.map((m, i) => [i ? h('br') : null, `שאלה ${m.q} · סעיף ${m.part}: −${m.amount}% `, m.why ? ['· ', mt(m.why)] : null]) : 'לא ירד כלום בדף הזה. אם משהו לא נראה לך, הכלים מימין.'),
        h('p', { class: 'sub hint' }, 'הכתב קשה לקריאה? „שניהם” מראה מתחת לכל שורה את אותה שורה בכתב ברור.'))]
    : [h('div', { class: 'what' }, h('h1', {}, mode === 'both' ? `דף ${n} בכתב ברור` : 'הדף בכתב ברור'),
        h('p', { class: 'sub' }, mode === 'both' ? 'כל שורה מהסריקה, ומתחת אותה שורה בכתב ברור. מילה בקו מנוקד: הקריאה שלה לא בטוחה. אפשר ללחוץ עליה.' : 'כל שורה כמו שנקראה, במקום שלה בדף. לחיצה על שורה מראה את השורה מהסריקה.')),
      h('p', { class: 'only' }, mode === 'both' ? 'הרצועה הכחלחלה היא קריאה של הכתב, לא מה שהתלמיד/ה כתב/ה.' : 'רק בשבילך. במבחן המתוקן נשארת הסריקה, והבדיקה היא לפי הסריקה.')];
  const body = h('div', { class: 'cardbody' }, h('span', { class: 'kind' }, ded.length ? `${count(ded.length, 'הורדה אחת', 'הורדות')} בדף` : 'מבט על הדף · אין כאן החלטה'), ...say,
    strip, s.pagesChanged ? h('span', { class: 'was changed' }, 'הדפים של המבחן השתנו: „לבדוק מחדש” בכלים.') : null, h('div', { class: 'decide', style: 'position:static' }, next));
  const card = h('div', { class: 'card' }, switcher(s.id, mode, redraw), body);
  let reading = null, peek = new Set(), bm = null, art = null;
  const paint = () => { const g = c.getContext('2d'); g.direction = 'ltr';
    if (mode === 'clear' && reading) return drawClear(g, bm, reading, onPage(n), peek);
    // the page as the student gets it: drawn by the artifact's own G.render, the same as the PDF (margin, pills, numbers, the score)
    if (art) { c.width = art.canvas.width; c.height = art.canvas.height; c.getContext('2d').drawImage(art.canvas, 0, 0); return; }
    g.drawImage(bm, 0, 0); };
  const rendered = async () => {
    const G = await engineOnly(), src = document.createElement('canvas'); src.width = bm.width; src.height = bm.height; src.getContext('2d').drawImage(bm, 0, 0);
    const rs = Object.entries(s.results || {}).map(([q, r]) => ({ ...r, q: +q })).filter(r => r.parts && ((r.marks || []).some(m => m.page === n) || (r.parts || []).some(p => p.page === n) || r.total?.page === n || (r.pageNotes || []).some(x => x.page === n) || r.firstPage === n));
    const drafts = new Set((s.map?.pages || []).filter(p => p.draft).map(p => p.page));
    const out = G.render(src, n, rs, { review: true, draft: drafts.has(n), skip: (s.skip || []).filter(a => a.page === n) });
    return { ...out, M: G.MARGIN };
  };
  const onWord = (i, j) => body.replaceWith(wordChoice(here, reading, i, j, redraw));
  const failed = e => { const msg = h('div', { class: 'err' }, h('p', {}, 'הדף לא נקרא. ', errText(e)), h('button', { class: 'ghost', onclick: redraw }, 'לנסות שוב'));
    if (mode === 'both') left.replaceChildren(msg); else body.prepend(msg); };
  pageBitmap(eid, s.id, n, rot).then(async b => {
    bm = b; c.width = bm.width; c.height = bm.height;
    if (mode !== 'scan') { if (mode === 'clear') paint();
      try { reading = await readingFor(eid, s.id, n); } catch (e) { return failed(e); } }
    if (mode === 'both') left.replaceChildren(pairs(bm, reading, onPage(n), onWord));
    else { if (mode === 'scan') { try { art = await rendered(); } catch { art = null; } } paint(); if (mode === 'clear') c.onclick = ev => { const i = lineAt(ev, c, reading); if (i < 0) return; peek.has(i) ? peek.delete(i) : peek.add(i); paint(); };
      else { c.onclick = ev => markAt(ev, c, onPage(n), { eid, s, refresh: redraw, art });
        if (mode === 'scan') popOnPage(eid, s, n, onPage(n), redraw); } }
  }).catch(() => left.replaceChildren(h('p', { class: 'err' }, 'הדף לא נטען.')));
  return { sel, nodes: [h('div', { class: 'ind' }, left, card)] };
}

/* 4 · the grade, how each question was decided, approval */
/* a mark to open when its page shows: from the grade step ("לתקן בדף"), and back there after saving */
const OPEN = 'bodeket.openMark';
const openLater = (sid, q, k, back) => sessionStorage.setItem(OPEN, JSON.stringify({ sid, q, k, back }));
const popped = new Set();   // deductions with no reason already shown on their page, this visit
/** a deduction with no reason cannot be approved (the student must read why): each one, with a line to write it */
async function reasonsCard(eid, s, refresh) {
  const need = (s.open?.items || []).filter(x => x.kind === 'reason').map(x => ({ q: x.q, k: x.k, m: { part: x.part, amount: x.amount, page: x.page } }));   // from the server (open.js)
  if (!need.length) return null;
  return h('section', { class: 'needwhy' }, h('h2', {}, need.length === 1 ? 'לפני האישור: להורדה אחת חסר נימוק' : `לפני האישור: ל־${need.length} הורדות חסר נימוק`),
    h('p', { class: 'how' }, 'התלמיד/ה יקרא/תקרא את הנימוק בשוליים. משפט קצר מספיק.'),
    need.map(x => { const inp = h('input', { type: 'text', maxlength: '300', 'aria-label': `נימוק לשאלה ${x.q}, סעיף ${x.m.part}`, placeholder: 'מה היה חסר, ואיך עושים נכון' });
      const save = async () => { if (!inp.value.trim()) return inp.focus();
        try { await api.patchMark(eid, s.id, x.q, x.k, { why: inp.value }, s.version); toast('הנימוק נשמר.'); refresh(); } catch (e) { toast(errText(e)); } };
      inp.onkeydown = ev => { if (ev.key === 'Enter') save(); };
      const onPage = x.m.page ? h('a', { class: 'nwpage', href: `#/e/${enc(eid)}/s/${enc(s.id)}/pages/${x.m.page}`, onclick: () => openLater(s.id, x.q, x.k, 'grade') }, `לתקן בדף ${x.m.page}`) : null;
      return h('div', { class: 'nwrow' }, h('b', {}, `שאלה ${x.q}, סעיף ${x.m.part}: −${x.m.amount}%`), inp, h('button', { class: 'ghost keep', onclick: save }, 'שמירה'), onPage); }));
}
/** what still waits in the paper before approving (the artifact's rule): a yellow decision not taken, a hard-to-read place
 * not gone over. Each question with something open is a link to it, by question. */
function openCard(eid, s) {
  const by = new Map();                                       // from the server (open.js): the same list approving checks
  for (const x of (s.open?.items || []).filter(x => x.kind === 'decide' || x.kind === 'unclear')) { const o = by.get(x.q) || { q: x.q, decide: 0, unclear: 0 }; o[x.kind]++; by.set(x.q, o); }
  const qs = [...by.values()].sort((a, b) => a.q - b.q);
  if (!qs.length) return null;
  const all = qs.reduce((a, x) => a + x.decide + x.unclear, 0);
  const say = x => [x.decide ? count(x.decide, 'החלטה צהובה אחת', 'החלטות צהובות') : '', x.unclear ? count(x.unclear, 'מקום אחד שהכתב בו לא ברור', 'מקומות שהכתב בהם לא ברור') : ''].filter(Boolean).join(' ו');
  return h('section', { class: 'needwhy open' }, h('h2', {}, all === 1 ? 'לפני האישור: עוד דבר אחד פתוח' : `לפני האישור: עוד ${all} דברים פתוחים`),
    h('p', { class: 'how' }, 'מבחן מאשרים רק כשאין בו החלטה צהובה שלא הוחלטה ואין מקום עם כתב לא ברור שלא עברת עליו.'),
    qs.map(x => h('div', { class: 'nwrow' }, h('b', {}, `שאלה ${x.q}: ${say(x)}`), h('a', { class: 'ghost keep btnlink', href: `#/e/${enc(eid)}/q/${x.q}` }, 'לעבור על זה ←'))));
}
/** how the grade is counted (G.grade, the artifact's rule): which way of counting (how many questions), and with more answers
 * than it counts, the first ones or the best. Always shown when there is a choice, so a paper counted by 3 is never a surprise.
 * While it waits for her ("ask"), approving waits. */
function countCard(eid, s, refresh) {
  const g = s.grade || {}, opts = g.options || [];
  if (opts.length < 2 && !g.extraAsk && !g.byHow) return null;
  const set = async b => { try { const was = s.status === 'approved', r = await api.grading(eid, s.id, b, s.version);
    toast(was && r.status !== 'approved' ? 'נשמר. הציון השתנה, אז המבחן מחכה לאישור שלך שוב.' : `נשמר. הציון: ${r.grade?.round ?? '—'}.`); refresh(); } catch (e) { toast(errText(e)); } };
  const label = o => `${o.name ? o.name + ': ' : ''}${o.n === 1 ? 'שאלה אחת נספרת' : `${o.n} שאלות נספרות`}`;
  const ask = !!g.ask;
  return h('section', { class: 'needwhy count' + (ask ? ' open' : '') }, h('h2', {}, ask ? 'לפני האישור: איך לחשב את הציון?' : 'איך מחושב הציון'),
    h('p', { class: 'how' }, `נענו ${g.n === 1 ? 'שאלה אחת' : `${g.n} שאלות`}. ${ask ? 'בחרי איך לחשב:' : `עכשיו: ${label(opts.find(o => o.id === g.track) || { n: g.want, name: g.name })}${g.chosen ? ' (בחרת)' : ' (נבחר לפי מספר השאלות שנענו)'}. אפשר לשנות:`}`),
    opts.length > 1 ? h('div', { class: 'cnt', role: 'radiogroup', 'aria-label': 'כמה שאלות נספרות' }, opts.map(o => h('button', { class: 'ghost keep' + (o.id === g.track && !ask ? ' on' : ''), role: 'radio', 'aria-checked': String(o.id === g.track && !ask),
      onclick: () => set({ track: o.id }) }, label(o), h('b', {}, ` · ציון ${o.round}`)))) : null,
    g.byHow ? h('div', { class: 'cnt', role: 'radiogroup', 'aria-label': 'אילו שאלות נספרות' }, h('span', {}, 'נענו יותר שאלות ממה שנספר:'),
      [['first', 'הראשונות שנכתבו', g.byHow.first], ['best', 'הטובות ביותר', g.byHow.best]].map(([k, tx, r]) => h('button', { class: 'ghost keep' + (g.how === k && !g.extraAsk ? ' on' : ''), role: 'radio', 'aria-checked': String(g.how === k && !g.extraAsk), onclick: () => set({ extra: k }) }, tx, h('b', {}, ` · ציון ${r}`)))) : null);
}
function gradeView(eid, st, s, nextSt, reasons, refresh) {
  const counting = countCard(eid, s, refresh), open = openCard(eid, s), stop = !!(s.open?.total || open || reasons || s.grade?.ask);
  const counted = st.questions.filter(x => x.counted && x.pct != null);
  const waitsIn = q => st.open.filter(o => o.q === q).length;
  const how = x => waitsIn(x.q) ? (waitsIn(x.q) === 1 ? 'פריט אחד עוד מחכה לך בשאלה' : `${waitsIn(x.q)} פריטים עוד מחכים לך בשאלה`) : x.dropped ? `לא נבדקת: ${x.why || ''}` : !x.how.length ? (x.pct >= 100 ? 'בלי הורדות' : 'כמו שנבדק') : x.how.map(d => `${TIER[d.tier]}${d.amount != null ? ` (−${d.amount}%)` : ''}`).join(' · ');
  const approve = async () => {
    try {
      await api.approve(eid, st.sid);
      const e = (await api.home().catch(() => null))?.exams?.find(x => x.eid === eid);
      if (e && e.papers && e.approved >= e.papers) {               // the whole class: to the exam page, where "✓ הכל אושר" waits
        cheer('class', e.papers === 1 ? 'המבחן אושר. עבודה יפה!' : `כל ${e.papers} המבחנים של הכיתה אושרו. עבודה יפה!`); location.hash = `#/e/${enc(eid)}`; return;
      }
      cheer('paper', `${st.name} אושר/ה עם ${st.grade}.`);
      if (nextSt && nextSt.sid !== st.sid) go(eid, nextSt.sid); else go(eid); }
    catch (e) { toast(e?.code === 'missing_reason' ? 'לכל הורדה צריך נימוק לפני האישור: אפשר לכתוב אותו כאן למעלה.' : e?.code === 'open_items' ? 'לפני האישור: עוד החלטות צהובות או כתב לא ברור. הן מופיעות כאן למעלה.' : e?.code === 'choose_track' ? 'לפני האישור: לבחור איך לחשב את הציון, כאן למעלה.' : errText(e)); }
  };
  return [h('div', { class: 'what' }, h('h1', {}, `${st.name}: ${st.grade ?? '—'}`),
      h('p', { class: 'calc' }, s.grade?.want ? `נספרות ${s.grade.want === 1 ? 'שאלה אחת' : `${s.grade.want} שאלות`}, ונענו ${s.grade.n === 1 ? 'שאלה אחת' : `${s.grade.n}`}.${s.grade.n < s.grade.want ? ' שאלה שלא נענתה: 0.' : ''}`
        : `${counted.length} מתוך ${st.questions.filter(x => !x.dropped).length} שאלות נספרות.`, s.grade?.ask ? ' איך לחשב את הציון מחכה להחלטה שלך, כאן למטה.' : '')),
    h('div', { class: 'sumt' }, h('table', {}, h('tr', {}, h('th', {}, 'שאלה'), h('th', { style: 'text-align:end' }, 'ציון'), h('th', {}, 'איך הוחלט')),
      st.questions.map(x => h('tr', { class: x.counted ? null : 'out' }, h('td', {}, `שאלה ${x.q}`), h('td', { class: 'n' }, x.pct == null ? '—' : String(Math.round(x.pct))), h('td', {}, how(x) + (x.counted ? '' : ' · לא נספרת')))))),
    counting, open, reasons,
    h('div', { class: 'decide' }, h('div', { class: 'go' },
      st.status === 'approved' ? h('span', { class: 'q' }, `✓ אושר עם ${st.approvedGrade}`) : h('button', { class: 'ink', onclick: approve, disabled: stop ? '' : null, title: s.grade?.ask ? 'קודם לבחור איך לחשב את הציון' : open ? 'קודם מה שעוד פתוח' : reasons ? 'קודם נימוק לכל הורדה' : null }, `✓ אישור המבחן${nextSt && nextSt.sid !== st.sid ? ', ולתלמיד הבא' : ''}`),
      h('button', { class: 'ghost keep', onclick: async ev => { const b = ev.currentTarget; b.disabled = true; toast('מכין את ה־PDF…');
        try { toast(`הורד: ${await downloadPaper(eid, st.sid)}`); } catch { toast('לא הצלחתי להכין את ה־PDF. אפשר לנסות שוב.'); } finally { b.disabled = false; } } }, '⬇ המבחן המתוקן'),
      h('span', { class: 'note' }, stop ? 'אפשר לאשר אחרי מה שלמעלה.' : `האישור לא משנה את הציון.${st.open.length ? ' מה שעוד מחכה בשאלות יגיע אחר כך כהצעה.' : ''}${nextSt && nextSt.sid !== st.sid ? ` הבא: ${nextSt.name}.` : ''}`)))];
}

/** B8: a tap (or click) on a mark on the page says what it is: the question, the part, how much, and the words */
/** on arriving at a page: the mark she asked to fix opens by itself; else a deduction here with no reason pops up once */
async function popOnPage(eid, s, n, marks, refresh) {
  let want = null; try { want = JSON.parse(sessionStorage.getItem(OPEN) || 'null'); } catch {}
  if (want && want.sid === s.id) { const m = marks.find(x => x.q === +want.q && x.k === +want.k);
    if (m) { sessionStorage.removeItem(OPEN); return editMark(eid, s, m, want.back === 'grade' ? () => { location.hash = `#/e/${enc(eid)}/s/${enc(s.id)}/grade`; } : refresh, { need: true }); } }
  const G = await engineOnly().catch(() => null); if (!G || document.querySelector('dialog.dlg')) return;
  for (const [q, r] of Object.entries(s.results || {})) for (const x of G.noReason(r)) {
    const m = marks.find(y => y.q === +q && y.k === x.i), key = `${s.id}:${q}:${x.i}`;
    if (m && !popped.has(key)) { popped.add(key); return editMark(eid, s, m, refresh, { need: true }); }
  }
}
function markAt(ev, c, marks, { eid, s, refresh, art }) {
  const r = c.getBoundingClientRect(), sc = Math.min(r.width / c.width, r.height / c.height), k = art ? c.width / art.units.W : c.width / 1000;
  const x = (ev.clientX - r.left - (r.width - c.width * sc) / 2) / sc / k - (art ? art.M : 0), y = (ev.clientY - r.top - (r.height - c.height * sc) / 2) / sc / k;
  const inside = (b, p = 14) => x >= b[0] - p && x <= b[2] + p && y >= b[1] - p && y <= b[3] + p;
  const hit = new Set((art?.layout || []).filter(L => inside(L.rect, 8)).map(L => L.key));   // a pill or a number in the margin counts as its mark
  const near = marks.filter(m => hit.has(`${m.q}:${m.k}`) || (m.box && inside(m.box) ));
  const m = near.find(m => m.kind === 'deduct') || near[0];   // two marks at one spot: the deduction first
  if (!m) return;
  editMark(eid, s, m, refresh);
}
/** a mark on the page, as she edits it: how much the step loses, the reason the student reads, where it sits.
 * Her own change, so it applies at once (an approved paper goes back to her for approval). */
function editMark(eid, s, m, refresh, { need = false } = {}) {
  const res = s.results?.[m.q], st = res?.parts?.find(p => p.part === m.part)?.steps?.[m.step ?? 0];
  const where = `שאלה ${m.q}${m.part ? `, סעיף ${m.part}` : ''}`;
  if (!st || (m.kind !== 'deduct' && m.kind !== 'note')) {
    return dialog(m.kind === 'ok' ? `✓ ${where}` : where, [h('p', {}, m.why || (m.kind === 'ok' ? 'כאן לא ירד כלום.' : 'אין טקסט לסימון הזה.'))]);
  }
  const w = +st.weight || 0, onStep = (res.marks || []).filter(y => y.kind === 'deduct' && y.part === m.part && (y.step ?? 0) === (m.step ?? 0)).reduce((a, y) => a + (+y.amount || 0), 0);
  const amt = h('input', { type: 'number', class: 'em-amt', min: '0', max: String(w), step: '0.5', inputmode: 'decimal', 'aria-label': 'כמה להוריד, באחוזים' }); amt.value = String(onStep);
  const why = h('textarea', { rows: 3, maxlength: '300', class: 'em-why', 'aria-label': 'הנימוק בשוליים', autofocus: need ? '' : null }); why.value = m.why || '';
  const sid = s.id, sel = { sid, name: s.name, k: m.k, page: m.page };
  const save = async amount => {
    const a = amount ?? +amt.value;
    if (!Number.isFinite(a) || a < 0 || a > w) { toast(`אפשר להוריד מ־0 עד ${w}%.`); return false; }
    if (a > 0 && !why.value.trim() && !m.why) { toast('לכל הורדה צריך נימוק: מה היה חסר, ואיך עושים נכון.'); why.focus(); return false; }
    const was = s.status === 'approved';
    const body = { ...(a !== onStep ? { amount: a } : {}), ...(why.value.trim() && why.value.trim() !== (m.why || '') ? { why: why.value } : {}) };
    if (!Object.keys(body).length) return;                                  // nothing changed
    const r = await api.patchMark(eid, sid, m.q, m.k, body, s.version);
    toast(was && r.status !== 'approved' ? `נשמר. הציון השתנה (${s.approvedGrade} ← ${r.grade?.round}), אז המבחן מחכה לאישור שלך שוב.` : was && a !== onStep ? 'נשמר. הציון חזר למה שאישרת, והמבחן נשאר מאושר.' : 'נשמר.'); refresh();
  };
  if (need) setTimeout(() => why.focus(), 50);
  dialog(`${need ? 'חסר נימוק · ' : ''}${where}${st.name ? ` · ${st.name}` : ''}`, [
    need ? h('p', { class: 'em-need' }, 'להורדה הזו אין נימוק, ובלי נימוק אי אפשר לאשר את המבחן. משפט קצר: מה היה חסר, ואיך עושים נכון.') : null,
    s.status === 'approved' ? h('p', { class: 'em-need' }, `המבחן הזה כבר אושר, עם ${s.approvedGrade}. אם הציון ישתנה, המבחן יחזור לאישור שלך. הנימוק לבד לא משנה את האישור.`) : null,
    h('label', { class: 'em-row' }, h('span', {}, 'כמה להוריד'), h('span', { class: 'em-num' }, h('bdi', { dir: 'ltr' }, '−'), amt, h('bdi', { dir: 'ltr' }, `% מתוך ${w}%`))),
    h('label', { class: 'em-row col' }, h('span', {}, 'הנימוק שהתלמיד/ה יקרא/תקרא בשוליים'), why),
    h('p', { class: 'note' }, 'השינוי שלך נשמר מיד. אפשר לחזור ולשנות שוב.')], [
    { label: 'שמירה', primary: true, run: () => save() },
    { label: 'להזיז את המלבן', run: () => { moveEditor({ eid, q: m.q, sel, refresh }); } },
    ...(onStep > 0 ? [{ label: 'בלי הורדה כאן', run: () => save(0) }] : []),
    { label: 'ביטול' }]);
}

/** after her decision by question: a deduction it left with no reason is asked for at once, so approving does not stop later */
export async function askReasons(eid, s, q) {
  const G = await engineOnly().catch(() => null), res = s?.results?.[q]; if (!G || !res) return;
  const need = G.noReason(res); if (!need.length) return;
  const st = x => res.parts?.find(p => p.part === x.m.part)?.steps?.[x.m.step ?? 0];
  const boxes = need.map(x => { const ta = h('textarea', { rows: 2, maxlength: '300', class: 'em-why', 'aria-label': `נימוק לסעיף ${x.m.part}` });
    return { x, ta, row: h('label', { class: 'em-row col' }, h('span', {}, `${s.name}, סעיף ${x.m.part}${st(x)?.name ? ` · ${st(x).name}` : ''}: −${x.m.amount}%`), ta) }; });
  await new Promise(done => {
    const d = dialog('נימוק להורדה', [h('p', {}, 'מה שבחרת מוריד נקודות, ולתלמיד/ה צריך לכתוב למה. משפט קצר: מה היה חסר, ואיך עושים נכון.'), ...boxes.map(b => b.row)], [
      { label: 'שמירה', primary: true, run: async () => {
        if (boxes.some(b => !b.ta.value.trim())) { toast('צריך לכתוב נימוק לכל הורדה.'); return false; }
        let ver = s.version; for (const b of boxes) ver = (await api.patchMark(eid, s.id, q, b.x.i, { why: b.ta.value }, ver)).version;
        toast('הנימוק נשמר.'); } },
      { label: 'אחר כך' }]);
    d.addEventListener('close', () => done());
    setTimeout(() => boxes[0]?.ta.focus(), 50);
  });
}
