// "המבחנים שלי" (cloud/design/concepts/home.html, approved 27.12). One central thing: what comes next for her, the exam
// that waits and the shortest way into it. Below it the other exams by what they need from her, one next step and one
// button each; closed exams folded. Beside the work: what Claude is grading now, the suggestions of "איך אני בודקת",
// what changed, usage and deleted exams. The data: GET /home (cloud/backend/src/home.js).
import { api } from './api.js';
import { logo } from './chrome.js';
import { h, toast, errText, count, dialog } from './dom.js';
import { topNav } from './policy.js';
import { downloadClass } from './download.js';

const enc = encodeURIComponent;
const UNITS = u => (u ? `${u} יח״ל` : '');
const day = t => { if (!t) return ''; const d = new Date(t); return Number.isNaN(+d) ? String(t) : `${d.getDate()}.${d.getMonth() + 1}`; };
export const meta = e => [e.cls, /\d\s*יח/.test(e.cls || '') ? '' : UNITS(e.units), day(e.date || e.created), e.papers ? count(e.papers, 'תלמיד/ה אחד/ת', 'תלמידים') : (e.state === 'setup' ? 'עוד לא הועלו מבחנים' : '')].filter(Boolean).join(' · ');

/** the class at a glance, right to left: approved, waiting for her, not graded yet (Claude still grading: striped) */
export function prog(e, label = true) {
  const A = n => n === 1 ? 'אחד אושר' : `${n} אושרו`, W = n => n === 1 ? 'אחד מחכה לך' : `${n} מחכים לך`, N = (n, run) => n === 1 ? (run ? 'אחד עוד בבדיקה' : 'אחד עוד לא נבדק') : `${n} ${run ? 'עוד בבדיקה' : 'עוד לא נבדקו'}`;
  const p = h('div', { class: 'prog', role: 'img', 'aria-label': [A(e.approved), W(e.waiting), e.notGraded ? N(e.notGraded, e.running) : ''].filter(Boolean).join(', ') },
    e.approved ? h('i', { class: 'ok', style: `flex:${e.approved}` }) : null, e.waiting ? h('i', { class: 'w', style: `flex:${e.waiting}` }) : null,
    e.notGraded ? h('i', { class: 'cl', style: `flex:${e.notGraded}` }) : null);
  if (!label) return p;
  return [p, h('div', { class: 'legend' }, e.approved ? h('span', { class: 'ok' }, A(e.approved)) : null, e.waiting ? h('span', { class: 'w' }, W(e.waiting)) : null,
    e.notGraded ? h('span', { class: 'cl' }, N(e.notGraded, e.running)) : null)];
}
export const running = r => !r ? '' : r.kind === 'batch' ? (r.status === 'waiting' ? 'נבדק עד מחר, בחצי מחיר' : 'נשלח לבדיקה בחצי מחיר')
  : `בבדיקה: ${r.done} מתוך ${r.total || '…'}`;

/** one row: what it is, where it is, one button */
function row(e) {
  const at = `#/e/${enc(e.eid)}`;
  const [text, btn, href, cls] = {
    waits: [count(e.waiting, 'מבחן אחד מחכה לך', 'מבחנים מחכים לך'), 'לעבור על המבחנים', at],
    grading: [running(e.running) + (e.waiting ? '. אפשר כבר להתחיל' : ''), e.waiting ? 'להתחיל במה שמוכן' : 'לפתוח', at],
    batch: [running(e.running), 'לפתוח', at],
    notGraded: [count(e.notGraded, 'מבחן אחד עוד לא נבדק', 'מבחנים עוד לא נבדקו'), 'לפתוח', at],
    setup: [e.understood === 'read' ? 'לאשר מה הובן מהמחוון' : 'המחוון עוד לא נקרא', e.understood === 'read' ? 'לאשר את המחוון' : 'להעלות מחוון', `#/e/${enc(e.eid)}/setup`, 'need'],
    empty: ['עוד לא הועלו מבחנים', 'להעלות מבחנים', `#/e/${enc(e.eid)}/upload`, 'need'],
    closed: [`✓ כולם אושרו${e.avg != null ? ` · ממוצע ${e.avg}` : ''}`, 'טבלת ציונים', `#/e/${enc(e.eid)}/grades`, 'done'],
  }[e.state];
  return h('div', { class: 'ex', 'data-eid': e.eid }, h('div', { class: 't' }, h('b', {}, e.title), h('span', {}, meta(e))),
    h('div', { class: 's' + (cls ? ' ' + cls : '') }, h('span', {}, text), e.papers ? prog(e, false) : null),
    h('div', { class: 'b' }, h('a', { href, class: cls === 'need' ? 'yel' : null }, btn)));
}

/** the one thing: the exam that waits, and where to start */
function nextCard(e) {
  const at = `#/e/${enc(e.eid)}`, q = e.next?.q;
  const p = q && e.next.students >= 2 ? `הכי מהר להתחיל בשאלה ${q}: טעות אחת חוזרת אצל ${e.next.students} תלמידים, והחלטה אחת בודקת את כולם.`
    : q ? `נשאר${e.left === 1 ? ' דבר אחד' : `ו ${e.left} דברים`} להחליט, ואז לעבור על כל מבחן ולאשר.` : 'הכל הוחלט. נשאר לעבור על כל מבחן ולאשר.';
  return h('section', { class: 'next', 'aria-label': 'הבא בתור' }, h('span', { class: 'kicker' }, 'הבא בתור'),
    h('h2', {}, e.title, e.cls ? ` · ${e.cls}` : ''),
    h('p', {}, `${count(e.waiting, 'מבחן אחד מחכה לך', 'מבחנים מחכים לך')}. ${p}`),
    prog(e),
    e.qs.length ? h('div', { class: 'qmap', 'aria-label': 'השאלות' }, e.qs.map(x => h('a', { href: `${at}/q/${x.q}`, class: x.q === q ? 'now' : x.open ? 'w' : 'd',
      'aria-label': `שאלה ${x.q}: ${x.open ? count(x.open, 'דבר אחד מחכה', 'דברים מחכים') : 'הכל הוחלט'}` },
      h('b', {}, x.q), h('small', {}, x.q === q && x.most >= 2 ? `${x.most} תלמידים` : x.open ? count(x.open, 'פריט אחד', 'פריטים') : '✓')))) : null,
    h('div', { class: 'go' }, q ? h('a', { class: 'ink', href: `${at}/q/${q}` }, `להמשיך משאלה ${q} ←`) : h('a', { class: 'ink', href: `${at}/s` }, 'לעבור על המבחנים ולאשר ←'),
      q ? h('a', { class: 'ghost', href: `${at}/s` }, 'לפי תלמיד') : null));
}
/** nothing waits: the newest closed exam, ready to give back */
function readyCard(e) {
  const btn = h('button', { class: 'ink', onclick: async () => {
    btn.disabled = true; const was = btn.textContent;
    try { const r = await downloadClass(e.eid, (d, t) => { btn.textContent = `מכין ${d} מתוך ${t}…`; }); toast(`ירד קובץ אחד עם ${count(r.papers, 'מבחן אחד', 'מבחנים')}.`); }
    catch (err) { toast(err?.status ? errText(err) : 'ההורדה לא הצליחה. כדאי לנסות שוב.'); }
    finally { btn.disabled = false; btn.textContent = was; }
  } }, 'להוריד את כל המבחנים המתוקנים');
  return h('section', { class: 'next', 'aria-label': 'מוכן להחזרה' }, h('span', { class: 'kicker calm' }, '✓ הכל אושר'),
    h('h2', {}, e.title, e.cls ? ` · ${e.cls}` : '', ' מוכן להחזרה'),
    h('p', {}, `${e.papers === 1 ? 'המבחן אושר' : `כל ${e.papers} המבחנים אושרו`}. נשאר להוריד את המבחנים המתוקנים ולהעתיק את הציונים.`), prog(e, false),
    h('div', { class: 'go' }, btn, h('a', { class: 'ghost', href: `#/e/${enc(e.eid)}/grades` }, 'טבלת ציונים'), h('span', { class: 'note' }, 'קובץ ZIP אחד, ובו PDF לכל תלמיד/ה.')));
}
function firstCard() {
  return h('section', { class: 'next', 'aria-label': 'מתחילים' }, h('span', { class: 'kicker' }, 'מתחילים'), h('h2', {}, 'מבחן ראשון בבודקת'),
    h('p', {}, 'שלושה צעדים. אחרי השני הבדיקה רצה לבד, ואת מחליטה רק במה שלא בטוח.'),
    h('div', { class: 'steps3' }, h('div', {}, h('b', {}, 'המחוון'), h('span', {}, 'מעלים את המחוון ואת השאלון, PDF או תמונות.')),
      h('div', {}, h('b', {}, 'כך הובן המחוון'), h('span', {}, 'רואים מה הובן, דבר אחד בכל פעם, ואת מאשרת.')),
      h('div', {}, h('b', {}, 'המבחנים'), h('span', {}, 'מעלים את הסריקות של הכיתה. הן מתחלקות לתלמידים ונבדקות.'))),
    h('div', { class: 'go' }, h('a', { class: 'ink', href: '#/new' }, '+ מבחן חדש'), h('span', { class: 'note' }, 'אפשר לעצור בכל שלב ולחזור.')));
}

async function restoreDialog(again) {
  const gone = await api.deletedExams();
  const list = h('div', { class: 'gone' }, gone.map(x => h('div', { class: 'ex' }, h('div', { class: 't' }, h('b', {}, x.title || 'מבחן'), h('span', {}, 'נמחק ב־' + new Date(x.deleted).toLocaleDateString('he-IL'))),
    h('div', { class: 'b' }, h('button', { class: 'ghost keep', onclick: async ev => { ev.currentTarget.disabled = true;
      try { await api.restoreExam(x.id); toast('המבחן חזר.'); ev.target.closest('dialog')?.close(); ev.target.closest('dialog')?.remove(); again(); } catch (e) { toast(errText(e)); } } }, 'להחזיר')))));
  dialog('מבחנים שנמחקו', [h('p', {}, 'אפשר להחזיר מבחן עד 30 יום אחרי שנמחק.'), list]);
}

export async function homePage(root) {
  const d = await api.home(), again = () => homePage(root);
  const by = id => d.exams.find(e => e.eid === id);
  const lead = d.next ? by(d.next) : d.ready ? by(d.ready) : null;
  const rest = d.exams.filter(e => e !== lead), open = rest.filter(e => e.state !== 'closed'), closed = rest.filter(e => e.state === 'closed');
  const groups = [['מחכים לך', ['waits']], ['עוד בבדיקה', ['grading', 'batch']], ['עוד לא נבדקו', ['notGraded']], ['צריך אותך פעם אחת', ['setup', 'empty']]];
  const waitAll = d.exams.reduce((a, e) => a + e.waiting, 0);
  const main = h('main', {},
    h('div', { class: 'where' }, h('span', { class: 'phase' }, h('span', { class: 'on' }, 'המבחנים שלי'),
      !d.exams.length ? h('span', {}, 'עוד אין מבחנים') : waitAll ? h('span', {}, count(waitAll, 'מבחן אחד מחכה לך', 'מבחנים מחכים לך'))
        : d.exams.some(e => e.state !== 'closed') ? h('span', {}, 'אין מבחן שמחכה לך לאישור')     // something is still on its way: not "nothing waits"
        : h('span', { class: 'dn' }, '✓ הכול בדוק'))),
    !d.exams.length ? firstCard() : d.next ? nextCard(lead) : d.ready ? readyCard(lead) : null);
  if (d.exams.length) {
    main.append(h('div', { class: 'newex' }, h('h1', {}, lead ? 'שאר המבחנים' : 'המבחנים שלך'), h('a', { class: 'ghost', href: '#/new' }, '+ מבחן חדש')));
    if (open.length) main.append(h('div', { class: 'list' }, groups.map(([t, st]) => { const es = open.filter(e => st.includes(e.state)); return es.length ? [h('h2', {}, t), es.map(row)] : null; })));
    if (closed.length) main.append(h('details', { class: 'list closed-list', open: !open.length || null }, h('summary', {}, `מבחנים שסגרת (${closed.length})`), closed.map(row)));
  }
  const side = h('aside', { class: 'side' }, h('h2', {}, d.exams.length ? 'מה קורה' : 'כבר עכשיו'));
  if (d.exams.length) side.append(h('div', { class: 'card' }, h('b', {}, 'בבדיקה עכשיו'),
    d.running.length ? d.running.map(r => h('div', { class: 'row' }, h('span', {}, r.title), h('span', {}, r.kind === 'batch' ? (r.status === 'waiting' ? 'מחר, בחצי מחיר' : 'בחצי מחיר') : `${r.done} מתוך ${r.total || '…'}`)))
      : h('p', {}, 'שום דבר לא בבדיקה עכשיו.')));
  if (d.suggestions || !d.exams.length) side.append(h('div', { class: 'card' + (d.suggestions ? ' pencil' : '') }, h('b', {}, 'איך אני בודקת'),
    h('p', {}, d.suggestions ? `${count(d.suggestions, 'הצעה אחת מחכה', 'הצעות מחכות')}, ממה ששינית אצל כמה תלמידים.` : 'הבדיקה כבר לפי הכללים מהסקיל שלך. כל מה שתתקני יתווסף שם.'),
    h('a', { href: '#/rules' }, d.suggestions ? 'לראות' : 'לקרוא')));
  if (d.proposals) { const e = d.exams.find(x => x.proposals);
    side.append(h('div', { class: 'card' }, h('b', {}, 'מה השתנה'), h('p', {}, `${count(d.proposals, 'מבחן שכבר אישרת קיבל הצעה', 'מבחנים שכבר אישרת קיבלו הצעה')}. הציון לא משתנה בלעדייך.`),
      h('a', { href: `#/e/${enc(e.eid)}/s` }, 'לראות'))); }
  if (d.otherYears) side.append(h('p', { class: 'quiet' }, `${count(d.otherYears, 'מבחן אחד משנה אחרת לא מופיע', 'מבחנים משנים אחרות לא מופיעים')} כאן. `, h('a', { href: '#/settings' }, 'לבחור שנה')));
  if (d.exams.length) side.append(h('p', { class: 'quiet' }, h('a', { href: '#/usage' }, 'כמה עלתה הבדיקה'),
    d.deleted ? [' · ', h('a', { href: '#', onclick: ev => { ev.preventDefault(); restoreDialog(again).catch(e => toast(errText(e))); } }, `מבחנים שנמחקו (${d.deleted})`)] : null));
  root.replaceChildren(h('div', { class: 'app home' }, h('header', { class: 'bar' }, logo(), h('span', { class: 'crumb' }, h('b', {}, 'המבחנים שלי')), topNav('exams')), main, side));
}
