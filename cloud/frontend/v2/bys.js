// By student (cloud/design/concepts/bystudent.html): after the questions, one pass over each paper before she approves it.
// Four moments, in one reading order: who waits → what waits for this student (most often a proposal on a paper she
// approved) → a look over the pages, with the ink → the grade, how each question was decided, and approval.
// Approving never changes a grade. The data: GET …/students, the paper, its proposals.
import { api } from './api.js';
import { h, toast, errText, pageBitmap, count, dialog } from './dom.js';
import { toolsMenu } from './tools.js';
import { cheer } from './cheer.js';
import { downloadPaper } from './download.js';
import { modeOf, switcher, readingFor, pairs, drawClear, lineAt, wordChoice, wrongReading } from './reading.js';

const TIER = { shared: 'טעות שחוזרת, החלטה לכל הכיתה', her: 'החלטה שלך', rubric: 'לפי המחוון, ברשימה' };
const enc = encodeURIComponent;
const pc = n => h('bdi', { dir: 'ltr' }, n == null ? '—' : `${Math.round(n * 10) / 10}%`);
const go = (eid, ...rest) => { const t = `#/e/${enc(eid)}/s${rest.length ? '/' + rest.map(enc).join('/') : ''}`;
  if (location.hash === t) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = t; };

function bar(ex, eid, root, phase) {
  return h('header', { class: 'bar' }, h('span', { class: 'logo' }, 'בודקת ', h('i', {}, '✓')),
    h('span', { class: 'crumb' }, h('a', { href: `#/e/${enc(eid)}` }, `${ex.title} · ${ex.cls || ''}`), ' › ', h('b', {}, 'לפי תלמיד')),
    h('nav', { class: 'qs mode', 'aria-label': 'איך עוברים' }, h('a', { href: `#/e/${enc(eid)}` }, 'לפי שאלה'), h('a', { class: 'on', href: `#/e/${enc(eid)}/s` }, 'לפי תלמיד')));
}
const examColumn = (st, now) => h('aside', { class: 'side' }, h('h2', {}, `המבחן של ${st.name}`),
  h('ol', { class: 'exam' }, st.questions.map(x => h('li', { class: [x.counted ? '' : 'out', now === x.q ? 'now' : '', st.open.some(o => o.q === x.q) || st.proposals.some(p => p.qs.includes(x.q)) ? 'wait' : ''].join(' ').trim() || null },
    h('b', {}, `שאלה ${x.q}`), h('small', {}, x.dropped ? `לא נבדקת: ${x.why || ''}` : x.counted ? 'נספרת' : 'לא נספרת'), h('span', { class: 'pts' }, x.pct == null ? '—' : String(Math.round(x.pct)))))),
  h('div', { class: 'total' }, h('span', {}, 'הציון'), h('b', {}, st.grade == null ? '—' : String(st.grade))));

export async function byStudent(root, eid, sid, step, n) {
  const [ex, list] = await Promise.all([api.exam(eid), api.students(eid)]);
  if (!sid) return queue(root, ex, eid, list);
  const st = list.find(x => x.sid === sid); if (!st) return go(eid);
  const pos = list.indexOf(st), nextSt = list.slice(pos + 1).concat(list.slice(0, pos)).find(x => x.group === 'waits' || x.group === 'ready');
  const where = cur => h('div', { class: 'where' }, h('span', { class: 'phase' },
    h('span', { class: cur === 'wait' ? 'on' : 'dn' }, cur === 'wait' ? `מחכה לך · ${st.waits + st.pending}` : '✓ מחכה לך'),
    h('span', { class: cur === 'pages' ? 'on' : cur === 'grade' ? 'dn' : null }, cur === 'grade' ? '✓ הדפים' : 'הדפים'),
    h('span', { class: cur === 'grade' ? 'on' : null }, 'הציון והאישור')), h('span', {}, `${st.name} · ${pos + 1} מתוך ${list.length}`));
  if (!step) step = st.waits || st.pending ? 'wait' : 'pages';
  if (step === 'wait' && !(st.waits || st.pending)) step = 'pages';
  const s = await api.paper(eid, sid);
  const main = h('main', {}, where(step));
  let sel = null;
  if (step === 'wait') main.append(...await waitView(eid, st, s));
  else if (step === 'pages') { const v = pagesView(eid, st, s, +n || 1, () => byStudent(root, eid, sid, step, n)); sel = v.sel; main.append(...v.nodes); }
  else main.append(...gradeView(eid, st, s, nextSt));
  const ctx = () => ({ eid, q: sel?.q ?? st.questions[0]?.q, item: null, sel, refresh: () => byStudent(root, eid, sid, step, n), rerender: () => { const t = toolsMenu(ctx()); tools.replaceWith(t); tools = t; } });
  let tools = toolsMenu(ctx());
  root.replaceChildren(h('div', { class: 'app' }, bar(ex, eid, root), tools, main, examColumn(st, sel?.q)));
}

/* 1 · who waits */
function queue(root, ex, eid, list) {
  const groups = [['waits', 'מחכה לך משהו'], ['ready', 'מוכן לאישור: כל ההחלטות התקבלו'], ['approved', 'אושרו'], ['notGraded', 'עוד לא נבדקו']];
  const say = x => x.group === 'notGraded' ? 'עוד לא נבדק' : x.proposals.length ? `כבר אישרת. ${count(x.proposals.length, 'החלטה מחכה', 'החלטות מחכות')} לך כהצעה` :
    x.open.length ? `${x.open.map(o => `שאלה ${o.q}`).filter((v, i, a) => a.indexOf(v) === i).join(', ')}: ${count(x.open.length, 'פריט אחד', 'פריטים')} שעוד לא עברת עליו` :
    x.pending ? `${count(x.pending, 'החלטה צהובה אחת', 'החלטות צהובות')}` : x.group === 'approved' ? `אושר עם ${x.approvedGrade}` : 'כל ההחלטות התקבלו';
  const chip = x => x.group === 'waits' ? (x.proposals.length ? h('span', { class: 'chip p' }, count(x.proposals.length, 'הצעה אחת', 'הצעות')) : h('span', { class: 'chip w' }, `מחכה ${x.waits + x.pending}`))
    : x.group === 'ready' ? h('span', { class: 'chip ok' }, 'לאשר') : x.group === 'approved' ? h('span', { class: 'chip r' }, '✓ אושר') : h('span', { class: 'chip r' }, 'עוד לא');
  const first = list.find(x => x.group === 'waits') || list.find(x => x.group === 'ready');
  const rows = h('div', { class: 'queue' }, groups.map(([g, label]) => { const xs = list.filter(x => x.group === g); if (!xs.length) return null;
    return [h('div', { class: 'qgroup' }, label), xs.map(x => h('a', { class: 'qr', href: x.group === 'notGraded' ? null : `#/e/${enc(eid)}/s/${enc(x.sid)}` },
      h('b', {}, x.name), h('span', { class: 'sc' }, x.grade == null ? '—' : String(x.grade), x.proposals[0] ? h('small', {}, `${x.proposals[0].gradeTo} עם ההצעה`) : null), h('span', { class: 'st2' }, say(x)), chip(x)))]; }));
  const done = list.filter(x => x.group === 'approved').length;
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' }, h('a', { class: 'dn', href: `#/e/${enc(eid)}` }, '✓ לפי שאלה'), h('span', { class: 'on' }, `לפי תלמיד · ${done} מתוך ${list.length}`))),
    h('div', { class: 'what' }, h('h1', {}, 'נשאר מעט לכל תלמיד'), h('p', { class: 'sub' }, 'את רוב ההחלטות כבר קיבלת לכל הכיתה, בשאלות. כאן עוברים על כל מבחן פעם אחת: מה שעוד מחכה, מבט על הדפים, ואישור.')),
    rows, h('div', { class: 'decide' }, h('div', { class: 'go' }, first ? h('a', { class: 'ink btnlink', href: `#/e/${enc(eid)}/s/${enc(first.sid)}` }, `להתחיל: ${first.name} ←`) : h('span', { class: 'q' }, '✓ כל המבחנים אושרו'),
      h('span', { class: 'note' }, 'קודם מי שמחכה לו משהו, אחר כך לפי הסדר בכיתה.'))));
  const side = h('aside', { class: 'side' }, h('h2', {}, 'איך עוברים לפי תלמיד'),
    h('p', { class: 'how' }, 'לכל מבחן שלושה שלבים:', h('br'), '1. מה שעוד מחכה לך (לרוב כלום).', h('br'), '2. מבט על הדפים, עם הסימונים.', h('br'), '3. הציון, ו„✓ אישור המבחן”.'),
    h('p', { class: 'how small' }, 'אישור לא משנה ציון. מבחן שכבר אישרת לא משתנה לבד: כל שינוי מחכה לך כהצעה.'));
  root.replaceChildren(h('div', { class: 'app' }, bar(ex, eid, root), h('aside', { class: 'tools closed', 'aria-label': 'כלים' }, h('button', { disabled: true, title: 'הכלים פועלים על מבחן אחד: לבחור תלמיד/ה' }, 'כלים')), main, side));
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
  const marks = Object.values(s.results || {}).flatMap(r => (r.marks || []).map(m => ({ ...m, q: r.q })));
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
    ? [h('div', { class: 'what' }, h('h1', {}, `דף ${n} מתוך ${s.pages.length}`), h('p', { class: 'sub' }, ded.length ? ded.map(m => `שאלה ${m.q} · סעיף ${m.part}: −${m.amount}% ${m.why ? '· ' + m.why : ''}`).join('\n') : 'לא ירד כלום בדף הזה. אם משהו לא נראה לך, הכלים מימין.'),
        h('p', { class: 'sub hint' }, 'הכתב קשה לקריאה? „שניהם” מראה מתחת לכל שורה את אותה שורה בכתב ברור.'))]
    : [h('div', { class: 'what' }, h('h1', {}, mode === 'both' ? `דף ${n} בכתב ברור` : 'הדף בכתב ברור'),
        h('p', { class: 'sub' }, mode === 'both' ? 'כל שורה מהסריקה, ומתחת אותה שורה בכתב ברור. מילה בקו מנוקד: הקריאה שלה לא בטוחה. אפשר ללחוץ עליה.' : 'כל שורה כמו שנקראה, במקום שלה בדף. לחיצה על שורה מראה את השורה מהסריקה.')),
      h('p', { class: 'only' }, mode === 'both' ? 'הרצועה הכחלחלה היא קריאה של הכתב, לא מה שהתלמיד/ה כתב/ה.' : 'רק בשבילך. במבחן המתוקן נשארת הסריקה, והבדיקה היא לפי הסריקה.')];
  const body = h('div', { class: 'cardbody' }, h('span', { class: 'kind' }, ded.length ? `${count(ded.length, 'הורדה אחת', 'הורדות')} בדף` : 'מבט על הדף · אין כאן החלטה'), ...say,
    strip, s.pagesChanged ? h('span', { class: 'was changed' }, 'הדפים של המבחן השתנו: „לבדוק מחדש” בכלים.') : null, h('div', { class: 'decide', style: 'position:static' }, next));
  const card = h('div', { class: 'card' }, switcher(s.id, mode, redraw), body);
  let reading = null, peek = new Set(), bm = null;
  const paint = () => { const g = c.getContext('2d'); g.direction = 'ltr';
    if (mode === 'clear' && reading) return drawClear(g, bm, reading, onPage(n), peek);
    g.drawImage(bm, 0, 0); const k = bm.width / 1000;
    for (const m of onPage(n)) { if (!m.box) continue; const [x0, y0, x1, y1] = m.box;
      g.lineWidth = 4; g.strokeStyle = m.kind === 'deduct' ? '#cf2328' : m.kind === 'ok' ? '#11703d' : '#55554f'; g.strokeRect(x0 * k - 6, y0 * k - 6, (x1 - x0) * k + 12, (y1 - y0) * k + 12);
      const t = m.kind === 'deduct' ? `−${m.amount}%` : m.kind === 'ok' ? `✓ ${m.pct ?? ''}%` : ''; if (t) { g.font = `800 ${Math.round(26 * k * 1.4)}px sans-serif`; g.fillStyle = g.strokeStyle; g.fillText(t, x0 * k, Math.max(28 * k, y0 * k - 14)); } } };
  const onWord = (i, j) => body.replaceWith(wordChoice(here, reading, i, j, redraw));
  const failed = e => { const msg = h('div', { class: 'err' }, h('p', {}, 'הדף לא נקרא. ', errText(e)), h('button', { class: 'ghost', onclick: redraw }, 'לנסות שוב'));
    if (mode === 'both') left.replaceChildren(msg); else body.prepend(msg); };
  pageBitmap(eid, s.id, n, rot).then(async b => {
    bm = b; c.width = bm.width; c.height = bm.height;
    if (mode !== 'scan') { if (mode === 'clear') paint();
      try { reading = await readingFor(eid, s.id, n); } catch (e) { return failed(e); } }
    if (mode === 'both') left.replaceChildren(pairs(bm, reading, onPage(n), onWord));
    else { paint(); if (mode === 'clear') c.onclick = ev => { const i = lineAt(ev, c, reading); if (i < 0) return; peek.has(i) ? peek.delete(i) : peek.add(i); paint(); };
      else c.onclick = ev => markAt(ev, c, onPage(n)); }
  }).catch(() => left.replaceChildren(h('p', { class: 'err' }, 'הדף לא נטען.')));
  return { sel, nodes: [h('div', { class: 'ind' }, left, card)] };
}

/* 4 · the grade, how each question was decided, approval */
function gradeView(eid, st, s, nextSt) {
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
    catch (e) { toast(e?.code === 'missing_reason' ? 'לכל הורדה צריך נימוק לפני האישור.' : errText(e)); }
  };
  return [h('div', { class: 'what' }, h('h1', {}, `${st.name}: ${st.grade ?? '—'}`),
      h('p', { class: 'calc' }, `${counted.length} מתוך ${st.questions.filter(x => !x.dropped).length} שאלות נספרות.`, st.ask ? ' עוד לא ברור אילו שאלות נספרות: זה מחכה להחלטה שלך.' : '')),
    h('div', { class: 'sumt' }, h('table', {}, h('tr', {}, h('th', {}, 'שאלה'), h('th', { style: 'text-align:end' }, 'ציון'), h('th', {}, 'איך הוחלט')),
      st.questions.map(x => h('tr', { class: x.counted ? null : 'out' }, h('td', {}, `שאלה ${x.q}`), h('td', { class: 'n' }, x.pct == null ? '—' : String(Math.round(x.pct))), h('td', {}, how(x) + (x.counted ? '' : ' · לא נספרת')))))),
    h('div', { class: 'decide' }, h('div', { class: 'go' },
      st.status === 'approved' ? h('span', { class: 'q' }, `✓ אושר עם ${st.approvedGrade}`) : h('button', { class: 'ink', onclick: approve }, `✓ אישור המבחן${nextSt && nextSt.sid !== st.sid ? ', ולתלמיד הבא' : ''}`),
      h('button', { class: 'ghost keep', onclick: async ev => { const b = ev.currentTarget; b.disabled = true; toast('מכין את ה־PDF…');
        try { toast(`הורד: ${await downloadPaper(eid, st.sid)}`); } catch { toast('לא הצלחתי להכין את ה־PDF. אפשר לנסות שוב.'); } finally { b.disabled = false; } } }, '⬇ המבחן המתוקן'),
      h('span', { class: 'note' }, `האישור לא משנה את הציון.${st.open.length ? ' מה שעוד מחכה בשאלות יגיע אחר כך כהצעה.' : ''}${nextSt && nextSt.sid !== st.sid ? ` הבא: ${nextSt.name}.` : ''}`)))];
}

/** B8: a tap (or click) on a mark on the page says what it is: the question, the part, how much, and the words */
function markAt(ev, c, marks) {
  const r = c.getBoundingClientRect(), sc = Math.min(r.width / c.width, r.height / c.height), k = c.width / 1000;
  const x = (ev.clientX - r.left - (r.width - c.width * sc) / 2) / sc / k, y = (ev.clientY - r.top - (r.height - c.height * sc) / 2) / sc / k;
  const m = marks.filter(m => m.box).find(m => x >= m.box[0] - 14 && x <= m.box[2] + 14 && y >= m.box[1] - 30 && y <= m.box[3] + 14);
  if (!m) return;
  dialog(m.kind === 'deduct' ? `−${m.amount}% · שאלה ${m.q}${m.part ? `, סעיף ${m.part}` : ''}` : `שאלה ${m.q}${m.part ? `, סעיף ${m.part}` : ''}`,
    [m.why ? h('p', {}, m.why) : h('p', {}, m.kind === 'ok' ? 'כאן לא ירד כלום.' : 'אין טקסט לסימון הזה.'), h('p', { class: 'note' }, 'לשנות: בכלים, „הסימון שבחרת”, מהמסך של השאלה.')]);
}
