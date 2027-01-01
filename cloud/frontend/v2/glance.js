// "השאלה במבט אחד" (BYQ3.md §9, step 0): the question as printed, the solution and the rubric in brief per part, what waits
// in this question and in what order. The first thing she sees when she opens a question; after that, the same card in a
// window from anywhere in the question (the button on the top line, or the Q key).
import { api } from './api.js';
import { h } from './dom.js';
import { partCards, statementLines } from './rubricview.js';
import { richText } from './mathtext.js';
import { engineOnly } from './download.js';
import { questionPic } from './original.js';

const KEY = 'bodeket.glance';
const seenSet = () => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return new Set(); } };
export const glanceSeen = (eid, q) => seenSet().has(`${eid}/${q}`);
export const markGlanced = (eid, q) => { try { const s = seenSet(); s.add(`${eid}/${q}`); localStorage.setItem(KEY, JSON.stringify([...s].slice(-400))); } catch { /* private mode: it shows again */ } };

const count = (n, one, many) => n === 1 ? one : `${n} ${many}`;

/** what waits in this question, in words, and the order she goes through it */
export function glanceWaits(f, before, answered) {
  const open = f.items.filter(i => !i.done), shared = open.filter(i => i.tier === 'shared').length,
    her = new Set(open.filter(i => i.tier === 'her').map(i => i.members[0]?.sid)).size, rub = open.filter(i => i.tier === 'rubric').length;
  const bits = [shared && count(shared, 'טעות אחת שחוזרת', 'טעויות שחוזרות'), her && count(her, 'תלמיד/ה אחד/ת עם החלטה או בדיקה', 'תלמידים עם החלטה או בדיקה'),
    rub && count(rub, 'הורדה קטנה אחת לפי המחוון', 'הורדות קטנות לפי המחוון, ברשימה אחת')].filter(Boolean);
  const waits = before + shared + her + rub;
  const text = `${answered != null ? `${count(answered, 'תלמיד/ה אחד/ת ענה/תה', 'תלמידים ענו')}. ` : ''}${waits ? `מחכים לך: ${before ? `${count(before, 'שאלה אחת', `${before} שאלות`)} על כל הכיתה${bits.length ? ', ' : ''}` : ''}${bits.join(', ')}.` : 'אין כאן שום דבר פתוח.'}`;
  const order = [before && 'לפני שמתחילים: שאלה על כל הכיתה', shared && 'טעויות שחוזרות: החלטה אחת לכמה תלמידים', her && 'צריך את ההחלטה שלך: תלמיד אחרי תלמיד', rub && 'לפי המחוון: ההורדות הקטנות, ברשימה אחת', 'סוף השאלה'].filter(Boolean);
  return { text, order };
}

/** the card. start: what "להתחיל" does (none in the window) */
export function glanceCard(eid, q, { f, before = 0, answered = null, start = null, heading = true } = {}) {
  const qBox = h('section', { class: 'gl-q' }, h('h3', {}, 'השאלה'), h('p', { class: 'wait' }, 'נטען…'));
  const rBox = h('section', { class: 'gl-r' }, h('h3', {}, 'הפתרון והמחוון, בקצרה'), h('p', { class: 'wait' }, 'נטען…'));
  (async () => {
    const [ex, r, G, o] = await Promise.all([api.exam(eid), api.rubric(eid).catch(() => ({})), engineOnly().catch(() => null), api.original(eid, q).catch(() => ({}))]);
    const uq = (ex.understanding?.questions || []).find(x => +x.q === +q) || { q, parts: [] };
    const st = o?.statement || uq.statement || '';
    if (o?.page) { const c = questionPic(eid, q, o); qBox.replaceChildren(qBox.firstChild, c, h('span', { class: 'src' }, `מתוך השאלון שהעלית, עמוד ${o.page}`)); }
    else qBox.replaceChildren(qBox.firstChild, st ? h('div', { class: 'qtext' }, ...statementLines(G, st)) : h('p', {}, 'השאלה לא נמצאה.'),
      st ? h('span', { class: 'src' }, 'כך נקראה השאלה מהמחוון. עם השאלון שהעלית, תופיע כאן השאלה עצמה, עם השרטוט.') : null);
    const sec = (G?.rubricSection ? G.rubricSection(r.text || '', +q).section : '').split(/\n(?=שאלה \d+\s*[–-])/)[0];
    const sum = (uq.parts || []).reduce((a, p) => a + (+p.weight || 0), 0);
    rBox.replaceChildren(h('h3', {}, 'הפתרון והמחוון, בקצרה', sum ? h('small', { class: 'w' }, ` · הסעיפים יחד ${Math.round(sum * 10) / 10}%`) : null),
      uq.answers ? h('p', { class: 'gl-ans' }, h('span', { class: 'k' }, 'התשובות'), h('span', {}, ...richText(G, uq.answers))) : null,
      h('div', { class: 'pcs' }, ...partCards({ G, q: uq, sec })));
  })().catch(() => { qBox.lastChild.textContent = 'לא נטען. אפשר לנסות שוב.'; rBox.lastChild.textContent = ''; });
  const { text, order } = glanceWaits(f, before, answered);
  const what = h('div', { class: 'gl-what' }, h('h3', {}, 'מה יש בשאלה הזו'), h('p', {}, text),
    h('h3', {}, 'הסדר'), h('ol', { class: 'gl-order' }, order.map(o => h('li', {}, o))),
    start ? h('div', { class: 'go' }, h('button', { class: 'ink', onclick: start }, 'להתחיל ←')) : null,
    h('small', { class: 'gl-key' }, 'אפשר לפתוח את זה שוב מכל מקום בשאלה: "השאלה במבט אחד" למעלה, או המקש ', h('kbd', {}, 'Q'), '.'));
  return { card: h('div', { class: 'glance' }, heading ? h('div', { class: 'what' }, h('h1', {}, 'השאלה במבט אחד'), h('p', { class: 'sub' }, 'מה נשאל, איך פותרים, וכמה כל סעיף שווה.')) : null, qBox, rBox), what };
}
