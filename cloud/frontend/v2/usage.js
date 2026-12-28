// "כמה עבד Claude" (cloud/design/concepts/usage.html, approved 27.12), at #/usage and #/usage/{eid}. In the cloud the work
// is paid by use, so the one thing is what it cost, in her words: this month, per exam, per student, what half price
// saved; by day (half price striped) and by kind of work beside it. The counts are folded under "הפרטים". The decision:
// the default of the upload's choice (settings/grading). The data: GET /usage/summary (backend/src/usage.js).
import { api } from './api.js';
import { logo } from './chrome.js';
import { h, toast, errText, count } from './dom.js';
import { topNav } from './policy.js';

const enc = encodeURIComponent;
const sh = n => `${n >= 10 ? Math.round(n) : (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, '')} ₪`;
const num = n => new Intl.NumberFormat('he-IL').format(n);
const dm = d => { const [, m, dd] = d.split('-'); return `${+dd}.${+m}`; };

function shell(root, crumb, main, side) {
  root.replaceChildren(h('div', { class: 'app us' }, h('header', { class: 'bar' }, logo(),
    h('span', { class: 'crumb' }, h('a', { href: '#/exams' }, 'המבחנים שלי'), ' › ', crumb), topNav('exams')), main, side));
}
const tile = (big, what, small, cls) => h('div', { class: 'tile' + (cls ? ' ' + cls : '') }, h('b', {}, big), h('span', {}, what), small ? h('small', {}, small) : null);
const details = d => h('details', { class: 'more' }, h('summary', {}, 'הפרטים: בקשות, תמונות, טוקנים'),
  h('p', {}, `${num(d.requests)} בקשות, ${num(d.images)} תמונות של דפים, ${num(d.inTok)} טוקנים שנשלחו ו־${num(d.outTok)} שחזרו.`),
  h('p', {}, d.cacheRead || d.cacheWrite ? `עוד ${num(d.cacheRead || 0)} טוקנים נקראו מהזיכרון הזמני (עשירית מהמחיר), ו־${num(d.cacheWrite || 0)} נשמרו בו לפעם הבאה.` : 'עוד לא נקרא כלום מהזיכרון הזמני.'));
const kindsCard = (kinds, title = 'על מה הלך') => { const top = Math.max(0.01, ...kinds.map(k => k.ils));
  return h('div', { class: 'card' }, h('b', {}, title), h('div', { class: 'kinds' }, kinds.map(k => h('div', { class: 'wk' }, h('span', {}, k.kind), h('b', {}, sh(k.ils)),
    h('span', { class: 'bar2' }, h('i', { style: `width:${Math.max(2, Math.round(k.ils / top * 100))}%` })))))); };

export async function usagePage(root, eid) {
  const [s, pref] = await Promise.all([api.usageSummary(30), api.setting('grading').catch(() => ({}))]);
  const what = h('div', { class: 'card' }, h('b', {}, 'מה זה אומר'), h('p', {}, `הסכומים הם הערכה, לפי המחיר של הבדיקה ושער של ${s.rate} ₪ לדולר. מה שנבדק „עד מחר” עולה חצי.`));
  if (eid) return oneExam(root, s, eid, what);
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' }, h('span', { class: 'on' }, 'החודש'), h('span', {}, `${s.span} הימים האחרונים`))));
  if (!s.ils) {
    main.append(h('div', { class: 'what' }, h('h1', {}, 'החודש עוד לא נבדק כלום'), h('p', {}, 'כשמבחנים ייבדקו, יופיע כאן כמה זה עלה.')));
    return shell(root, h('b', {}, 'כמה עלתה הבדיקה'), main, h('aside', { class: 'side' }, what));
  }
  const batchPapers = s.exams.reduce((a, e) => a + e.batchPapers, 0);
  if (s.cap) main.append(h('div', { class: 'capline' + (s.cap.reached ? ' over' : s.cap.spentIls >= s.cap.ils * 0.8 ? ' near' : '') },
    h('b', {}, s.cap.reached ? 'הגעת לתקרה של החודש' : `התקרה של החודש: ${s.cap.ils} ₪`),
    h('span', {}, s.cap.reached ? 'עד החודש הבא שום דבר חדש לא נשלח לבדיקה. את התקרה קובעים בהגדרות השרת.' : `עד עכשיו בערך ${sh(s.cap.spentIls)}. כשמגיעים אליה, שום דבר חדש לא נשלח לבדיקה עד החודש הבא.`),
    h('span', { class: 'capbar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.min(100, Math.round(s.cap.spentIls / Math.max(1, s.cap.ils) * 100))}%` }))));
  main.append(h('div', { class: 'what' }, h('h1', {}, `החודש: בערך ${sh(s.ils)}`),
      h('p', {}, `נבדקו בשבילך ${count(s.exams.filter(e => e.papers).length, 'מבחן אחד', 'מבחנים')}, ${count(s.papers, 'תלמיד/ה אחד/ת', 'תלמידים')}.`, s.perPaper != null ? ` בממוצע בערך ${sh(s.perPaper)} למבחן של תלמיד/ה.` : '')),
    h('div', { class: 'hero' }, tile(sh(s.ils), 'החודש', `בערך $${s.usd.toFixed(2)}`), s.perPaper != null ? tile(sh(s.perPaper), 'למבחן של תלמיד/ה', 'בממוצע, כל השאלות') : null,
      tile(sh(s.saved), 'חסכת ב„עד מחר, בחצי מחיר”', batchPapers ? `${count(batchPapers, 'מבחן אחד נבדק', 'מבחנים נבדקו')} בלילה` : 'עוד לא בדקת כך', 'save')));
  // by day: one series, the half-price part striped; the axis runs left to right in time, as dates do
  const top = Math.max(0.01, ...s.days.map(d => d.ils)), peak = s.days.reduce((a, d) => d.ils > a.ils ? d : a, s.days[0]);
  main.append(h('div', { class: 'panel' }, h('h2', {}, 'לפי יום'),
    h('div', { class: 'days', role: 'img', 'aria-label': `עלות לפי יום ב־${s.span} הימים האחרונים. הכי הרבה: ${dm(peak.day)}, ${sh(peak.ils)}` },
      s.days.map(d => h('i', { class: d.batch > d.ils / 2 ? 'b' : null, style: `height:${d.ils ? Math.max(2, Math.round(d.ils / top * 100)) : 0}%`, title: `${dm(d.day)}: ${sh(d.ils)}${d.batch ? `, מתוכם ${sh(d.batch)} בחצי מחיר` : ''}` }))),
    h('div', { class: 'days-x', 'aria-hidden': 'true' }, [0, 10, 20].map(i => h('span', {}, dm(s.days[i].day))), h('span', {}, 'היום')),
    h('div', { class: 'key' }, h('span', {}, h('i'), 'בדיקה עכשיו'), h('span', {}, h('i', { class: 'b' }), 'עד מחר, בחצי מחיר'))),
    h('div', { class: 'panel' }, h('h2', {}, 'לפי מבחן'), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'מבחן'), h('th', { class: 'n h' }, 'תלמידים'), h('th', { class: 'n' }, 'בערך'), h('th', { class: 'n h' }, 'לתלמיד/ה'), h('th', {}))),
      h('tbody', {}, s.exams.map(e => h('tr', {}, h('td', {}, e.gone ? e.title : h('a', { href: `#/usage/${enc(e.eid)}` }, e.title, e.cls ? ` · ${e.cls}` : '')),
        h('td', { class: 'n h' }, e.papers || '—'), h('td', { class: 'n c' }, sh(e.ils)), h('td', { class: 'n h' }, e.perPaper != null ? sh(e.perPaper) : '—'), h('td', {})))))),
    details(s.details));
  // the decision: what the upload's choice starts on
  let def = ['now', 'tomorrow', 'night'].includes(pref.default) ? pref.default : 'night';
  const opts = [['now', 'עכשיו', 'מוכן תוך כמה דקות לכל מבחן, המחיר הרגיל'], ['tomorrow', '3 עכשיו, השאר עד מחר', 'חצי מחיר לרוב הכיתה'], ['night', 'הכול עד מחר', 'חצי מחיר על הכול']].map(([k, t, d]) =>
    h('div', { class: 'opt' + (k === def ? ' on' : ''), role: 'radio', tabindex: 0, 'aria-checked': String(k === def), 'data-k': k }, h('b', {}, t), h('span', {}, d)));
  opts.forEach(o => { const pick = async () => { if (o.dataset.k === def) return; def = o.dataset.k;
    opts.forEach(x => { x.classList.toggle('on', x === o); x.setAttribute('aria-checked', String(x === o)); });
    try { await api.putSetting('grading', { ...(await api.setting('grading').catch(() => ({}))), default: def }); toast('נשמר. במבחן הבא זה יהיה מסומן מראש.'); } catch (e) { toast(errText(e)); } };
    o.addEventListener('click', pick); o.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); pick(); } }); });
  main.append(h('div', { class: 'decide' }, h('span', { class: 'q' }, 'במבחן הבא, כשהמבחנים עולים, לבחור מראש:'), h('div', { class: 'choice', role: 'radiogroup', 'aria-label': 'ברירת המחדל' }, opts),
    h('div', { class: 'go' }, h('span', { class: 'note' }, 'זו רק ברירת המחדל. בכל מבחן אפשר לבחור אחרת.'))));
  shell(root, h('b', {}, 'כמה עלתה הבדיקה'), main, h('aside', { class: 'side' }, h('h2', {}, 'החודש, לפי סוג העבודה'), kindsCard(s.kinds), what));
}

function oneExam(root, s, eid, what) {
  const e = s.exams.find(x => x.eid === eid);
  if (!e) { location.hash = '#/usage'; return; }
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' }, h('a', { class: 'dn', href: '#/usage' }, '✓ החודש'), h('span', { class: 'on' }, e.title, e.cls ? ` · ${e.cls}` : ''))),
    h('div', { class: 'what' }, h('h1', {}, `${e.title}: בערך ${sh(e.ils)}`),
      h('p', {}, `${count(e.papers, 'תלמיד/ה אחד/ת', 'תלמידים')}`, e.perPaper != null ? `, בערך ${sh(e.perPaper)} למבחן.` : '.',
        e.batchPapers ? ` ${e.batchPapers} מהם נבדקו בלילה, בחצי מחיר: זה חסך בערך ${sh(e.saved)}.` : '')),
    h('div', { class: 'hero' }, tile(sh(e.ils), 'כל המבחן'), e.perPaper != null ? tile(sh(e.perPaper), 'למבחן של תלמיד/ה', e.maxPages > e.minPages ? `מ־${count(e.minPages, 'דף אחד', 'דפים')} עד ${e.maxPages} דפים` : null) : null,
      tile(sh(e.saved), 'חסכת בחצי מחיר', e.batchPapers ? `${e.batchPapers} מתוך ${e.papers} בלילה` : 'כל המבחן נבדק עכשיו', 'save')),
    h('div', { class: 'panel' }, h('h2', {}, 'מה עלה יותר'), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'מה'), h('th', { class: 'n' }, 'בערך'), h('th', {}))),
      h('tbody', {}, e.kinds.filter(k => k.ils > 0).map(k => h('tr', {}, h('td', {}, k.kind), h('td', { class: 'n c' }, sh(k.ils)), h('td', {})))))),
    h('div', { class: 'decide' }, h('div', { class: 'go' }, h('a', { class: 'ink', href: '#/usage' }, 'חזרה לחודש'), h('span', { class: 'note' }, '„בדיקה חוזרת” עולה רק כשלוחצים עליה.'))));
  shell(root, [h('a', { href: '#/usage' }, 'כמה עלתה הבדיקה'), ' › ', h('b', {}, e.title)], main,
    h('aside', { class: 'side' }, h('h2', {}, 'במבחן הזה'), h('div', { class: 'card' }, h('b', {}, 'מבחן ארוך עולה יותר'), h('p', {}, 'כל דף נשלח לבדיקה כתמונה, ולכן מבחן עם יותר דפים עולה יותר.')), what));
}
