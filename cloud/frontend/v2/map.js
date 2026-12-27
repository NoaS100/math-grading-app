// "דף הבית" (the owner, 28.12), at #/: where she lands after signing in, and where "בודקת" in every top line goes. Only her
// work: what waits for her now, what is left to grade in each exam, a new exam, the exams that are done. The rest of the site
// is in the menu. "המבחנים שלי" (every exam, home.js) is at #/exams.
import { api } from './api.js';
import { h, count, dialog, toast, errText } from './dom.js';
import { bar } from './chrome.js';
import { prog, meta, running } from './home.js';

const enc = encodeURIComponent;
const OPEN = new Set(['waits', 'grading', 'batch', 'notGraded', 'setup', 'empty']);

/** where an exam that is not done goes on, and what to say on its button */
function onward(e) {
  const at = `#/e/${enc(e.eid)}`;
  if (e.state === 'setup') return [`${at}/setup`, 'להמשיך להכין'];
  if (e.state === 'empty') return [`${at}/upload`, 'להעלות מבחנים'];
  if (e.state === 'notGraded') return [`${at}/upload`, 'לבדוק'];
  if (e.state === 'waits' || e.waiting) return [at, 'להמשיך'];
  return [`${at}/upload`, 'לראות איפה זה עומד'];
}
const what = e => e.state === 'setup' ? 'עוד לא מוכן: המחוון והשאלון' : e.state === 'empty' ? 'מוכן, עוד לא הועלו מבחנים'
  : [e.waiting ? count(e.waiting, 'מבחן אחד מחכה לך', 'מבחנים מחכים לך') : '', running(e.running), !e.running && e.notGraded ? count(e.notGraded, 'מבחן אחד עוד לא נבדק', 'מבחנים עוד לא נבדקו') : ''].filter(Boolean).join(' · ');

/** a small trash button on each exam: "בטוח?" first, then to the deleted exams, back within 30 days from "כל המבחנים" */
function delButton(e, again) {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'ic'); svg.setAttribute('aria-hidden', 'true');
  const pth = document.createElementNS(ns, 'path'); pth.setAttribute('d', 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'); svg.append(pth);
  return h('button', { class: 'ghost keep icon del', title: 'למחוק את המבחן', 'aria-label': `למחוק את המבחן ${e.title}`, onclick: () =>
    dialog('למחוק את המבחן?', h('p', {}, `„${e.title}”${e.papers ? `, עם ${count(e.papers, 'המבחן של תלמיד/ה אחד/ת', 'המבחנים של התלמידים')},` : ''} יעבור למבחנים שנמחקו. אפשר להחזיר אותו עד 30 יום, מ„כל המבחנים”.`), [
      { label: 'כן, למחוק', primary: true, run: async () => { try { await api.delExam(e.eid); toast('המבחן נמחק. אפשר להחזיר אותו עד 30 יום.'); again(); } catch (err) { toast(errText(err)); return false; } } },
      { label: 'ביטול' }]) }, svg);
}
export async function mapPage(root) {
  const again = () => mapPage(root);
  const hm = await api.home();
  const exams = (hm.exams || []).filter(e => !e.deleted);
  const next = exams.find(e => e.eid === hm.next);
  const open = exams.filter(e => OPEN.has(e.state) && e.eid !== next?.eid);
  const done = exams.filter(e => e.state === 'closed').sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, 5);
  const waitingAll = exams.reduce((a, e) => a + (e.waiting || 0), 0), gradingNow = exams.filter(e => e.running).length;

  const sub = !exams.length ? 'כאן יופיעו המבחנים שלך ומה מחכה בכל אחד.'
    : [waitingAll ? count(waitingAll, 'מבחן אחד מחכה לך', 'מבחנים מחכים לך') : 'אין מבחן שמחכה לך', gradingNow ? count(gradingNow, 'כיתה אחת בבדיקה עכשיו', 'כיתות בבדיקה עכשיו') : ''].filter(Boolean).join(', ') + '.';
  const main = h('main', {},
    h('div', { class: 'what hello' }, h('div', {}, h('h1', {}, 'דף הבית'), h('p', { class: 'sub' }, sub)),
      exams.length ? h('div', { class: 'go' }, h('a', { class: 'ink btnlink', href: '#/new' }, '+ מבחן חדש'), h('a', { class: 'ghost keep btnlink', href: '#/exams' }, 'כל המבחנים')) : null));

  if (!exams.length) main.append(h('section', { class: 'now-card' }, h('span', { class: 'kicker' }, 'מתחילים'), h('h2', {}, 'המבחן הראשון שלך'),
    h('p', {}, 'מעלים מחוון ושאלון, ואחר כך את המבחנים של הכיתה. הבדיקה מתחילה רק כשתבחרי.'), h('a', { class: 'ink btnlink', href: '#/new' }, 'מבחן חדש')));

  if (next) {
    const [href, label] = onward(next);
    main.append(h('section', { class: 'now-card' }, h('span', { class: 'kicker' }, 'מחכה לך עכשיו'), h('h2', {}, next.title, next.cls ? ` · ${next.cls}` : ''),
      h('p', {}, what(next), next.next ? ` · שאלה ${next.next.q} ראשונה` : ''), prog(next), h('a', { class: 'ink btnlink', href }, `${label} ←`)));
  } else if (exams.length && !open.length) main.append(h('section', { class: 'now-card calm' }, h('span', { class: 'kicker' }, '✓ הכול בדוק'), h('h2', {}, 'אין מבחן שמחכה לך'),
    h('p', {}, 'כשיהיו מבחנים חדשים לבדוק, הם יופיעו כאן.')));

  if (open.length) main.append(h('section', { class: 'hgrp' }, h('h2', {}, 'נשאר לבדוק'),
    h('div', { class: 'hlist' }, open.map(e => { const [href, label] = onward(e);
      return h('div', { class: 'hrow' }, h('a', { class: 't', href: `#/e/${enc(e.eid)}${e.state === 'setup' ? '/setup' : ''}` }, h('b', {}, e.title), h('span', {}, meta(e))),
        h('div', { class: 'st' }, e.papers ? prog(e, false) : null, h('span', {}, what(e))), h('div', { class: 'acts' }, h('a', { class: 'ghost btnlink', href }, label), delButton(e, again))); }))));

  if (done.length) main.append(h('section', { class: 'hgrp' }, h('h2', {}, 'נבדקו'),
    h('div', { class: 'hlist' }, done.map(e => h('div', { class: 'hrow' }, h('a', { class: 't', href: `#/e/${enc(e.eid)}` }, h('b', {}, e.title), h('span', {}, meta(e))),
      h('div', { class: 'st' }, h('span', { class: 'ok' }, `✓ ${count(e.papers, 'המבחן אושר', 'כל המבחנים אושרו')}`, e.avg != null ? ` · ממוצע ${e.avg}` : '')),
      h('div', { class: 'acts' }, h('a', { class: 'ghost btnlink', href: `#/e/${enc(e.eid)}/grades` }, 'טבלת ציונים'), delButton(e, again))))),
    exams.filter(e => e.state === 'closed').length > done.length ? h('a', { class: 'more', href: '#/exams' }, 'לכל המבחנים ←') : null));

  if (exams.length) main.append(h('nav', { class: 'also', 'aria-label': 'עוד' }, h('span', {}, 'עוד:'),
    h('a', { href: '#/students' }, 'התלמידים'), h('a', { href: '#/groups' }, 'הקבוצות'), h('a', { href: '#/rules' }, 'איך אני בודקת')));

  root.replaceChildren(h('div', { class: 'app map' }, bar(null, { on: 'home' }), main));
  document.title = 'בודקת';
}
