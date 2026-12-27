// "דף הבית" (the owner, 28.12), at #/map: the whole site on one page, with what waits for her now at the top. "בודקת" in the
// top line of every screen comes here. Each place in a word or two, and what it is for.
import { api } from './api.js';
import { h, count } from './dom.js';
import { bar, reportProblem } from './chrome.js';
import { LEGAL } from './legal.js';

const enc = encodeURIComponent;
const place = (href, title, sub) => h('a', { class: 'place', href }, h('b', {}, title), h('span', {}, sub));
const group = (title, ...items) => h('section', { class: 'mapgrp' }, h('h2', {}, title), h('div', { class: 'places' }, items.filter(Boolean)));

export async function mapPage(root) {
  const [hm, me] = await Promise.all([api.home().catch(() => ({ exams: [] })), api.session()]);
  const exams = (hm.exams || []).filter(e => !e.deleted);
  const next = exams.find(e => e.eid === hm.next), running = hm.running || [];
  const now = next
    ? h('section', { class: 'now-card' }, h('span', { class: 'kicker' }, 'מחכה לך'), h('h2', {}, next.title, next.cls ? ` · ${next.cls}` : ''),
      h('p', {}, count(next.waiting, 'מבחן אחד מחכה לך', 'מבחנים מחכים לך'), '.'), h('a', { class: 'ink btnlink', href: `#/e/${enc(next.eid)}` }, 'להמשיך ←'))
    : running.length
      ? h('section', { class: 'now-card' }, h('span', { class: 'kicker' }, 'בבדיקה עכשיו'), h('h2', {}, running[0].title), h('p', {}, 'אפשר לסגור את החלון: הבדיקה ממשיכה.'),
        h('a', { class: 'ghost btnlink', href: `#/e/${enc(running[0].eid)}/upload` }, 'לראות איפה זה עומד'))
      : h('section', { class: 'now-card calm' }, h('span', { class: 'kicker' }, '✓ אין משהו שמחכה לך'), h('h2', {}, 'הכול מסודר'),
        h('a', { class: 'ink btnlink', href: '#/new' }, 'מבחן חדש'));
  const recent = exams.slice().sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, 4);
  const main = h('main', {},
    h('div', { class: 'what' }, h('h1', {}, 'דף הבית'), h('p', { class: 'sub' }, 'כל מה שיש בבודקת, במקום אחד.')),
    now,
    h('div', { class: 'mapgrid' },
      group('הבדיקה',
        place('#/', 'המבחנים שלי', 'כל המבחנים, ומה מחכה בכל אחד'),
        place('#/new', 'מבחן חדש', 'מחוון, שאלון והמבחנים של הכיתה'),
        place('#/rules', 'איך אני בודקת', 'הכללים שלך, לפי נושא')),
      recent.length ? group('המבחנים האחרונים', ...recent.map(e => h('div', { class: 'place exam' },
        h('a', { href: `#/e/${enc(e.eid)}` }, h('b', {}, e.title), h('span', {}, [e.cls, e.papers ? count(e.papers, 'תלמיד/ה אחד/ת', 'תלמידים') : 'עוד לא הועלו מבחנים'].filter(Boolean).join(' · '))),
        e.papers ? h('div', { class: 'chips' }, h('a', { href: `#/e/${enc(e.eid)}/s` }, 'לפי תלמיד'), h('a', { href: `#/e/${enc(e.eid)}/grades` }, 'טבלת ציונים')) : null))) : null,
      group('הכיתות',
        place('#/students', 'התלמידים', 'כל תלמיד/ה, עם כל המבחנים'),
        place('#/groups', 'הקבוצות', 'כיתות וקבוצות לימוד, לאורך השנה'),
        place('#/students/add', 'להוסיף תלמידים', 'להדביק רשימה, למשל ממשוב')),
      group('החשבון',
        place('#/settings', 'הגדרות', 'מראה, שנת הלימודים, ברירת המחדל'),
        place('#/usage', 'כמה עלתה הבדיקה', 'החודש, ולכל מבחן'),
        me?.role === 'admin' ? place('#/admin', 'קודי כניסה ודיווחים', 'קוד לכל מורה, והתקלות שדווחו') : null),
      group('עזרה ומידע',
        h('button', { class: 'place', type: 'button', onclick: reportProblem }, h('b', {}, 'דיווח על תקלה'), h('span', {}, 'משהו לא עבד? כל דבר קטן עוזר')),
        ...Object.entries(LEGAL).map(([k, t]) => place(`#/${k}`, t, { privacy: 'מה נשמר ומה נשלח לבדיקה', terms: 'הכללים לשימוש', access: 'מה נגיש, ואיך לפנות' }[k])))));
  root.replaceChildren(h('div', { class: 'app map' }, bar(h('b', {}, 'דף הבית')), main));
  document.title = 'דף הבית · בודקת';
}
