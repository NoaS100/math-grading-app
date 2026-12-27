// The grades of one exam (#/e/{eid}/grades), until its own design round: one table, by name, and one button that copies it
// for Excel or the school's system (name and grade, a tab between them). The data: GET /exams/{eid}/grades.
import { api } from './api.js';
import { h, toast, count } from './dom.js';
import { topNav } from './policy.js';

const enc = encodeURIComponent;
export async function gradesPage(root, eid) {
  const [ex, rows] = await Promise.all([api.exam(eid), api.grades(eid)]);
  const done = rows.filter(r => r.approved), avg = done.length ? Math.round(done.reduce((a, r) => a + r.grade, 0) / done.length) : null;
  const copy = h('button', { class: 'ink', id: 'copy', onclick: async () => {
    const tsv = rows.map(r => `${r.name}\t${r.grade ?? ''}`).join('\n');
    try { await navigator.clipboard.writeText(tsv); toast(`הועתקו ${count(rows.length, 'שורה אחת', 'שורות')}. אפשר להדביק באקסל.`); }
    catch { toast('לא הצלחתי להעתיק. אפשר לסמן את הטבלה ולהעתיק.'); } } }, 'להעתיק את הציונים');
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' }, h('span', { class: 'on' }, 'טבלת ציונים'),
      h('span', {}, `${done.length} מתוך ${rows.length} אושרו`))),
    h('div', { class: 'what' }, h('h1', {}, 'טבלת ציונים'), avg != null ? h('p', {}, `ממוצע המבחנים שאושרו: ${avg}`) : null),
    h('table', { class: 'grades' }, h('thead', {}, h('tr', {}, h('th', {}, 'תלמיד/ה'), h('th', {}, 'ציון'), h('th', {}, ''))),
      h('tbody', {}, rows.map(r => h('tr', {}, h('td', {}, h('a', { href: `#/e/${enc(eid)}/s/${enc(r.sid)}` }, r.name)), h('td', { class: 'g' }, r.grade ?? '—'),
        h('td', { class: r.approved ? 'st-ok' : 'st-q' }, r.approved ? '✓ אושר' : r.grade != null ? 'עוד לא אושר' : 'עוד לא נבדק'))))),
    h('div', { class: 'decide' }, h('div', { class: 'go' }, copy, h('span', { class: 'note' }, 'שם וציון בכל שורה, מוכן להדבקה באקסל.'))));
  root.replaceChildren(h('div', { class: 'app up' }, h('header', { class: 'bar' }, h('span', { class: 'logo' }, 'בודקת ', h('i', {}, '✓')),
    h('span', { class: 'crumb' }, h('a', { href: '#/' }, 'המבחנים שלי'), ' › ', h('a', { href: `#/e/${enc(eid)}` }, ex.title), ' › ', h('b', {}, 'טבלת ציונים')), topNav('exams')), main,
    h('aside', { class: 'side' })));
}
