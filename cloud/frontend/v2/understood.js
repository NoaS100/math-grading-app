// "כך הובן המחוון" (#/e/{eid}/understood), after the exam was approved: what grading goes by, read only. Each question as
// it was understood (topic, the question, the parts and their weights, the answer in the rubric), how the grade is
// computed, what she decided while setting up the exam, and every correction to the rubric since. Changing anything
// goes through "תיקון או הבהרה במחוון" in the tools, so that what she approved changes only as a proposal.
// The data: the exam (understanding, scheme, setupNotes), …/corrections, …/rubric.
import { api } from './api.js';
import { h, toast, errText, count, dialog } from './dom.js';
import { topNav } from './policy.js';

const enc = encodeURIComponent;
const when = t => t ? new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }) : '';
const r1 = n => Math.round(n * 10) / 10;

function scheme(ex, qs) {
  const t = ex.scheme?.tracks?.find(x => x.id === (ex.track || ex.scheme.def)) || ex.scheme?.tracks?.[0];
  const all = qs.length, n = Math.min(all, +t?.n || all);
  return n < all ? `${n} מתוך ${all} השאלות נספרות: אלה שהציון בהן הכי גבוה. כל שאלה ${r1(100 / n)} נקודות.`
    : `כל ${count(all, 'השאלה נספרת', 'השאלות נספרות')}${all > 1 ? `, כל שאלה ${r1(100 / all)} נקודות` : ''}.`;
}

export async function understoodPage(root, eid) {
  const [ex, cs] = await Promise.all([api.exam(eid), api.corrections(eid).catch(() => [])]);
  const qs = ex.understanding?.questions || [], at = `#/e/${enc(eid)}`;
  const qcard = q => h('section', { class: 'uq' },
    h('div', { class: 'uqh' }, h('b', {}, `שאלה ${q.q}`), q.topic ? h('span', { class: 'tp' }, q.topic) : null,
      h('a', { class: 'linkish', href: `${at}/q/${q.q}` }, 'לשאלה במבחנים')),
    q.statement ? h('p', { class: 'st' }, q.statement) : null,
    (q.parts || []).length ? [h('div', { class: 'weights', 'aria-hidden': 'true' }, q.parts.map(p => h('i', { style: `flex:${Math.max(1, +p.weight || 0)}` }))),
      h('p', { class: 'pw' }, q.parts.map(p => `סעיף ${p.part}: ${p.weight}%`).join(' · '))] : null,
    q.answers ? h('p', { class: 'ans' }, 'התשובה במחוון: ', h('span', { class: 'math' }, q.answers)) : null,
    q.note ? h('p', { class: 'nt' }, q.note) : null);
  const notes = ex.setupNotes || [];
  const fixes = cs.filter(c => c.kind !== 'weights' || c.changes?.length);
  const main = h('main', {},
    h('div', { class: 'where' }, h('span', { class: 'phase' }, h('a', { class: 'dn', href: at }, '✓ המבחן'), h('span', { class: 'on' }, 'כך הובן המחוון'))),
    h('div', { class: 'what' }, h('h1', {}, 'כך הובן המחוון'), h('p', { class: 'sub' }, `מה שאישרת לפני הבדיקה${fixes.length ? ', ומה שתיקנת מאז' : ''}. כל המבחנים נבדקים לפי זה.`)),
    h('div', { class: 'panel uscheme' }, h('h2', {}, 'איך מחושב הציון'), h('p', {}, scheme(ex, qs))),
    ...qs.map(qcard),
    notes.length ? h('div', { class: 'panel' }, h('h2', {}, 'מה החלטת בבניית המבחן'), h('ul', { class: 'unotes' }, notes.map(n => h('li', {}, n)))) : null,
    h('div', { class: 'panel' }, h('h2', {}, fixes.length ? `תיקונים במחוון מאז · ${fixes.length}` : 'תיקונים במחוון מאז'),
      fixes.length ? h('ul', { class: 'unotes' }, fixes.map(c => h('li', {}, c.q ? h('b', {}, `שאלה ${c.q}: `) : null, c.summary || c.text || 'שינוי במשקלות', h('small', {}, ` · ${when(c.at)}`))))
        : h('p', { class: 'sub0' }, 'עוד לא תיקנת כלום. תיקון: בכלים של שאלה, „תיקון או הבהרה במחוון”.')));
  const side = h('aside', { class: 'side' }, h('h2', {}, 'לשנות משהו?'),
    h('p', { class: 'how' }, 'בכלים של כל שאלה: „תיקון או הבהרה במחוון”. מבחנים שעוד לא פתחת מתעדכנים, ומה שכבר אישרת מקבל הצעה.'),
    h('p', { class: 'quiet' }, h('a', { href: '#', onclick: async ev => { ev.preventDefault();
      try { const r = await api.rubric(eid); dialog('המחוון, כמו שהועלה', h('pre', { class: 'rubtext' }, r.text || 'המחוון לא נשמר כטקסט.')); } catch (e) { toast(errText(e)); } } }, 'לקרוא את המחוון המקורי')));
  root.replaceChildren(h('div', { class: 'app und' }, h('header', { class: 'bar' }, h('span', { class: 'logo' }, 'בודקת ', h('i', {}, '✓')),
    h('span', { class: 'crumb' }, h('a', { href: '#/' }, 'המבחנים שלי'), ' › ', h('a', { href: at }, ex.title, ex.cls ? ` · ${ex.cls}` : ''), ' › ', h('b', {}, 'כך הובן המחוון')), topNav('exams')),
    h('aside', { class: 'tools closed', 'aria-label': 'כלים' }, h('button', { disabled: true, title: 'הכלים נמצאים בשאלות' }, 'כלים')), main, side));
}
