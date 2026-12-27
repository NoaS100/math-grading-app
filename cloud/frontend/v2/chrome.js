// The top line of every screen (the owner, 28.12): "בודקת" goes to דף הבית, the site's menu is always there, and so is
// "דיווח על תקלה". A screen with its own menu in the line (the questions, by question / by student) gets the site's menu as
// one "תפריט" button, so the line stays one line. Text always goes in as text.
import { api } from './api.js';
import { h, toast, errText, dialog } from './dom.js';

export const SITE = [                                          // the site's menu, in its order
  ['exams', '#/', 'המבחנים שלי'], ['students', '#/students', 'התלמידים'], ['rules', '#/rules', 'איך אני בודקת'], ['settings', '#/settings', 'הגדרות'],
];
export const logo = () => h('a', { class: 'logo', href: '#/map', 'aria-label': 'בודקת: דף הבית' }, 'בודקת ', h('i', { 'aria-hidden': 'true' }, '✓'));

/** the site's menu as pills (the screens without a menu of their own) */
export function mainNav(on) {
  const n = h('nav', { class: 'qs mode', 'aria-label': 'בודקת' }, SITE.map(([k, href, t]) => h('a', { href, class: on === k ? 'on' : null }, t)));
  requestAnimationFrame(() => n.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));   // on the phone the menu scrolls: the page she is on stays in view
  return n;
}

addEventListener('click', ev => { for (const d of document.querySelectorAll('details.menu[open]')) if (!d.contains(ev.target)) d.open = false; });
/** the site's menu folded into one button (the screens with a menu of their own in the line) */
export function menuButton(on) {
  const d = h('details', { class: 'menu' }, h('summary', {}, 'תפריט'),
    h('nav', { 'aria-label': 'בודקת' }, [['map', '#/map', 'דף הבית'], ...SITE].map(([k, href, t]) => h('a', { href, class: on === k ? 'on' : null, 'aria-current': on === k ? 'page' : null }, t))));
  d.addEventListener('click', ev => { if (ev.target.closest('a')) d.open = false; });
  d.addEventListener('keydown', ev => { if (ev.key === 'Escape' && d.open) { d.open = false; d.querySelector('summary').focus(); } });
  return d;
}

/** "דיווח על תקלה": what happened, in her words; the screen it happened on goes with it */
export function reportProblem() {
  const ta = h('textarea', { id: 'issue', rows: 5, maxlength: 2000, 'aria-label': 'מה קרה?', placeholder: 'למשל: לחצתי על „לאשר” ושום דבר לא קרה.' });
  dialog('דיווח על תקלה', [
    h('p', {}, 'מה קרה, ומה ציפית שיקרה? כל דבר קטן עוזר בשלב הזה.'), ta,
    h('p', { class: 'small' }, 'יחד עם הדיווח נשלח באיזה מסך זה קרה ובאיזה דפדפן. עדיף לא לכתוב שמות של תלמידים.'),
  ], [
    { label: 'לשלוח', primary: true, run: async () => {
      const text = ta.value.trim(); if (!text) { ta.focus(); return false; }
      try { await api.report({ text, where: location.hash || '#/', size: `${innerWidth}×${innerHeight}`, ua: navigator.userAgent }); toast('תודה! הדיווח נשלח.'); }
      catch (e) { toast(errText(e)); return false; }
    } },
    { label: 'ביטול' },
  ]);
  setTimeout(() => ta.focus(), 0);
}
export const reportButton = () => h('button', { class: 'report', type: 'button', onclick: reportProblem, title: 'דיווח על תקלה' },
  h('span', { class: 'long' }, 'דיווח על תקלה'), h('span', { class: 'short', 'aria-hidden': 'true' }, 'תקלה?'));

/** the top line: logo, where she is, the screen's own menu (if any), the site's menu, "דיווח על תקלה" */
export function bar(crumb, { on = null, local = null, signedIn = true } = {}) {
  return h('header', { class: 'bar' }, logo(), crumb == null ? null : h('span', { class: 'crumb' }, crumb), local,
    signedIn ? (local ? menuButton(on) : mainNav(on)) : h('nav', { class: 'qs mode', 'aria-label': 'בודקת' }, h('a', { href: '#/' }, 'כניסה')),
    signedIn ? reportButton() : null);
}
