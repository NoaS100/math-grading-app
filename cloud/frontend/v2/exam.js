// The exam page (cloud/design/concepts/exam2.html, approved 27.12), at #/e/{eid}: the hub between the upload and the
// grades. One central thing: the next step in this exam, and why it comes first. Below it, in the order she works: the
// questions (each says what waits in it, in the three tiers of the by-question flow), then "לפי תלמיד" to approve.
// Beside it: what Claude is doing in this exam, and the exam's own things (more papers, the grades, what it cost, delete).
// The data: GET /home (this exam's summary), …/questions, …/questions/{q}/flow, /usage/summary.
import { api } from './api.js';
import { logo } from './chrome.js';
import { h, toast, errText, count, dialog } from './dom.js';
import { topNav } from './policy.js';

const enc = encodeURIComponent;
const sh = n => `${n >= 10 ? Math.round(n) : (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, '')} ₪`;

export async function examPage(root, eid) {
  const [ex, hm, qs] = await Promise.all([api.exam(eid), api.home(), api.questions(eid)]);
  if (ex.status !== 'ready') { location.hash = `#/e/${enc(eid)}/setup`; return; }
  const e = hm.exams.find(x => x.eid === eid);
  if (!e || !e.papers) { location.hash = `#/e/${enc(eid)}/upload`; return; }
  const [flows, cost, grs, sv] = await Promise.all([Promise.all(qs.map(x => api.flow(eid, x.q).catch(() => ({ items: [] })))), api.usageSummary(30).catch(() => null), api.groups().catch(() => ({ groups: [] })), api.surveyState(eid).catch(() => null)]);
  const st = await api.stale(eid).catch(() => ({ papers: 0 }));
  const at = `#/e/${enc(eid)}`, next = e.next?.q ?? null;
  const tierOf = (f, t) => f.items.filter(i => i.tier === t);

  // where the exam is
  const decided = !e.left, step = !e.waiting && !e.notGraded ? 4 : !decided ? 2 : e.waiting ? 3 : 2;
  const where = h('div', { class: 'where' }, h('span', { class: 'phase' },
    ['המחוון', count(e.papers, 'מבחן אחד', 'מבחנים'), decided ? 'כל השאלות' : 'עוברים לפי שאלה', 'מאשרים', 'ציונים'].map((t, i) =>
      h('span', { class: i < step ? 'dn' : i === step ? 'on' : null }, i < step ? '✓ ' : '', t))));

  // the one thing: the next step, and why
  const prog = h('div', { class: 'prog', role: 'img', 'aria-label': [`${e.approved} אושרו`, `${e.waiting} מחכים לך`, e.notGraded ? `${e.notGraded} ${e.running ? 'עוד בבדיקה' : 'עוד לא נבדקו'}` : ''].filter(Boolean).join(', ') },
    e.approved ? h('i', { class: 'ok', style: `flex:${e.approved}` }) : null, e.waiting ? h('i', { class: 'w', style: `flex:${e.waiting}` }) : null, e.notGraded ? h('i', { class: 'cl', style: `flex:${e.notGraded}` }) : null);
  const legend = h('div', { class: 'legend' }, e.approved ? h('span', { class: 'ok' }, `${e.approved} אושרו`) : null, e.waiting ? h('span', { class: 'w' }, `${e.waiting} מחכים לך`) : null,
    e.notGraded ? h('span', { class: 'cl' }, `${e.notGraded} ${e.running ? 'עוד בבדיקה' : 'עוד לא נבדקו'}`) : null);
  let card;
  const ready = !e.waiting && !e.notGraded;            // all approved: give it back, whatever is left open in the questions
  if (!ready && next != null && e.waiting) {
    const x = e.qs.find(y => y.q === next), topic = qs.find(y => y.q === next)?.topic;
    const why = x.most >= 2 ? `טעות אחת חוזרת אצל ${x.most} תלמידים: החלטה אחת שם בודקת את כולם.${x.open > 1 ? ` אחריה עוד ${x.open - 1 === 1 ? 'דבר אחד' : `${x.open - 1} דברים`} בשאלה הזו.` : ''}`
      : `${x.open === 1 ? 'דבר אחד מחכה' : `${x.open} דברים מחכים`} לך בשאלה הזו.`;
    card = h('section', { class: 'next', 'aria-label': 'הבא' }, h('span', { class: 'kicker' }, 'הבא'), h('h2', {}, `שאלה ${next}${topic ? ' · ' + topic : ''}`), h('p', {}, why), prog, legend,
      h('div', { class: 'go' }, h('a', { class: 'ink', href: `${at}/q/${next}` }, `להמשיך משאלה ${next} ←`), h('a', { class: 'ghost', href: `${at}/s` }, 'לפי תלמיד')));
  } else if (!ready && e.waiting) {
    card = h('section', { class: 'next', 'aria-label': 'הבא' }, h('span', { class: 'kicker calm' }, '✓ כל השאלות הוחלטו'), h('h2', {}, 'לעבור על כל מבחן ולאשר'),
      h('p', {}, `${count(e.waiting, 'מבחן אחד מחכה', 'מבחנים מחכים')} לאישור שלך. בכל מבחן רואים את הדפים עם הסימונים ואת הציון. האישור לא משנה ציון.`), prog, legend,
      h('div', { class: 'go' }, h('a', { class: 'ink', href: `${at}/s` }, 'לפי תלמיד ←'), h('a', { class: 'ghost', href: `${at}/grades` }, 'טבלת ציונים')));
  } else if (!ready) {
    card = h('section', { class: 'next', 'aria-label': 'הבא' }, h('span', { class: 'kicker' }, e.running ? 'בבדיקה' : 'מחכה לבדיקה'),
      h('h2', {}, e.running ? 'המבחנים בבדיקה' : count(e.notGraded, 'מבחן אחד עוד לא נבדק', 'מבחנים עוד לא נבדקו')),
      h('p', {}, e.running ? 'כשהראשונים יהיו מוכנים, הם יופיעו כאן.' : 'הבדיקה מתחילה כשתבחרי איך לבדוק.'), prog, legend,
      h('div', { class: 'go' }, h('a', { class: 'ink', href: `${at}/upload` }, e.running ? 'לראות את הכיתה ←' : 'לבחור איך לבדוק ←')));
  } else {
    card = h('section', { class: 'next', 'aria-label': 'הבא' }, h('span', { class: 'kicker calm' }, '✓ הכל אושר'), h('h2', {}, 'המבחן מוכן להחזרה'),
      h('p', {}, `${e.papers === 1 ? 'המבחן אושר' : `כל ${e.papers} המבחנים אושרו`}${e.avg != null ? `, ממוצע ${e.avg}` : ''}. נשאר להחזיר את הציונים ואת המבחנים המתוקנים.`), prog,
      h('div', { class: 'go' }, h('a', { class: 'ink', href: `${at}/grades` }, 'טבלת ציונים ←')));
  }

  // the questions, in order: what waits in each, in the three tiers
  const cards = qs.map((x, k) => {
    const f = flows[k], s = e.qs.find(y => y.q === x.q) || { open: 0 }, sh_ = tierOf(f, 'shared'), her = tierOf(f, 'her'), rub = tierOf(f, 'rubric');
    const chips = [x.q === next && s.most >= 2 ? h('span', { class: 'on' }, `טעות אצל ${s.most}`) : sh_.length ? h('span', {}, sh_.length === 1 ? 'טעות אחת שחוזרת' : `${sh_.length} טעויות שחוזרות`) : null,
      her.length ? h('span', {}, `${her.length} צריך אותך`) : null, rub.length ? h('span', {}, `${rub.length} לפי המחוון`) : null].filter(Boolean);
    return h('a', { class: 'qc' + (x.q === next ? ' now' : ''), href: `${at}/q/${x.q}` },
      h('div', { class: 'qh' }, h('b', {}, x.q), h('span', {}, x.topic || ''), s.open ? h('span', { class: 'tag' }, s.open === 1 ? 'דבר אחד' : `${s.open} מחכים`)
        : x.graded ? h('span', { class: 'tag dn' }, '✓ הוחלט') : x.answered ? h('span', { class: 'tag cl' }, 'עוד לא נבדקה') : h('span', { class: 'tag cl' }, 'אף אחד לא ענה')),
      chips.length ? h('div', { class: 'tiers' }, chips) : null,
      x.answered ? h('div', { class: 'mini', role: 'img', 'aria-label': `${x.graded} נבדקו מתוך ${x.answered}` }, h('i', { style: `flex:${x.graded}` }), x.answered > x.graded ? h('i', { class: 'cl', style: `flex:${x.answered - x.graded}` }) : null) : null);
  });
  const main = h('main', {}, where, card, h('p', { class: 'sec' }, 'השאלות, לפי הסדר'), h('div', { class: 'qs2' }, cards),
    h('p', { class: 'sec' }, 'אחרי השאלות'),
    h('a', { class: 'row2', href: `${at}/s` }, h('b', {}, 'לפי תלמיד'), h('span', {}, `לעבור על כל מבחן ולאשר · ${e.approved} מתוך ${e.papers} אושרו`), h('span', { class: 'go2' }, 'לפי תלמיד')));

  // beside it: Claude in this exam, and the exam's own things
  const mine = hm.running.filter(r => r.eid === eid), spent = cost?.exams?.find(x => x.eid === eid);
  const del = h('a', { class: 'del', href: '#', onclick: ev => { ev.preventDefault();
    dialog('למחוק את המבחן?', h('p', {}, `„${ex.title}” יעבור למבחנים שנמחקו. אפשר להחזיר אותו עד 30 יום, מ„המבחנים שלי”.`), [
      { label: 'למחוק', primary: true, run: async () => { await api.delExam(eid); toast('המבחן נמחק. אפשר להחזיר אותו עד 30 יום.'); location.hash = '#/exams'; } }, { label: 'ביטול' }]); } },
    'למחוק את המבחן', h('small', {}, 'אפשר להחזיר עד 30 יום'));
  const side = h('aside', { class: 'side' }, h('h2', {}, 'הבדיקה במבחן הזה'),
    h('div', { class: 'card' }, mine.length ? [h('b', {}, 'בבדיקה עכשיו'), mine.map(r => h('div', { class: 'r' }, h('span', {}, r.kind === 'batch' ? 'עד מחר, בחצי מחיר' : 'בדיקה עכשיו'),
      h('span', {}, r.kind === 'batch' ? (r.status === 'waiting' ? 'מחר בבוקר' : 'נשלח') : `${r.done} מתוך ${r.total || '…'}`)))]
      : [h('b', {}, 'שום דבר לא בבדיקה עכשיו'), h('p', {}, e.notGraded ? count(e.notGraded, 'מבחן אחד מחכה לבדיקה.', 'מבחנים מחכים לבדיקה.') : `${e.papers === 1 ? 'המבחן נבדק' : `כל ${e.papers} המבחנים נבדקו`}.`)]),
    staleCard(eid, st, cost, qs.length, () => examPage(root, eid)),
    h('h2', {}, 'המבחן'),
    h('ul', { class: 'links' }, h('li', {}, h('a', { href: `${at}/upload/more` }, 'עוד מבחנים', h('small', {}, 'להעלות'))),
      h('li', {}, h('a', { href: `${at}/grades` }, 'טבלת ציונים', h('small', {}, `${e.approved} אושרו`))),
      groupLink(ex, grs.groups, () => examPage(root, eid)),
      h('li', {}, h('a', { href: `${at}/understood` }, 'כך הובן המחוון', h('small', {}, 'מה שאישרת, ותיקונים'))),
      surveyLink(eid, sv, () => examPage(root, eid)),
      spent?.ils > 0 ? h('li', {}, h('a', { href: `#/usage/${enc(eid)}` }, 'כמה עלה', h('small', {}, `בערך ${sh(spent.ils)}`))) : null,
      h('li', {}, del)));
  root.replaceChildren(h('div', { class: 'app ex2' }, h('header', { class: 'bar' }, logo(),
    h('span', { class: 'crumb' }, h('a', { href: '#/exams' }, 'המבחנים שלי'), ' › ', h('b', {}, ex.title, ex.cls ? ` · ${ex.cls}` : '')), topNav('exams')), main, side));
}

/** the exam's study group (groups.js): a link to it, or a way to put the exam in one (a new one from its students too) */
function groupLink(ex, groups, again) {
  const g = groups.find(x => x.id === ex.gid);
  if (g) return h('li', {}, h('a', { href: `#/groups/${enc(g.id)}` }, 'הקבוצה', h('small', {}, g.name)));
  const pick = () => {
    const sel = h('select', { 'aria-label': 'הקבוצה' }, groups.map(x => h('option', { value: x.id }, x.name)), h('option', { value: '' }, '+ קבוצה חדשה, מהתלמידים של המבחן'));
    dialog('לשייך לקבוצה', [h('p', {}, 'התלמידים של המבחן ייכנסו לקבוצה. בקבוצה רואים את כל המבחנים שלה יחד.'), sel], [
      { label: 'לשייך', primary: true, run: async () => {
        if (sel.value) await api.groupExam(sel.value, ex.id);
        else await api.newGroup({ name: [ex.cls, ex.units ? `${ex.units} יח״ל` : ''].filter(Boolean).join(' · ') || ex.title || 'קבוצה', units: ex.units || '', exams: [ex.id],
          members: (await api.papers(ex.id)).map(s => s.pid).filter(Boolean) });
        toast('המבחן שויך לקבוצה.'); again(); } }, { label: 'ביטול' }]);
  };
  return h('li', {}, h('a', { href: '#', onclick: ev => { ev.preventDefault(); pick(); } }, 'לשייך לקבוצה', h('small', {}, 'לראות את כל המבחנים שלה יחד')));
}

/** "לפני שמתחילים": the class survey (PLAN.md §10), asked for once; its questions then open each question's work */
function surveyLink(eid, sv, again) {
  const running = sv?.job && ['queued', 'running', 'waiting'].includes(sv.job.status), open = (sv?.card?.main?.length || 0) + (sv?.card?.minor?.length || 0);
  if (sv?.card?.questions?.length) return h('li', {}, h('a', { href: `#/e/${enc(eid)}/q/${sv.card.questions[0]}/before` }, 'לפני שמתחילים',
    h('small', {}, open ? count(open, 'שאלה אחת על הכיתה מחכה', 'שאלות על הכיתה מחכות') : '✓ ענית על הכול')));
  if (running) return h('li', {}, h('span', { class: 'lnk' }, 'לפני שמתחילים', h('small', {}, 'קורא את כל הכיתה…')));
  return h('li', {}, h('a', { href: '#', onclick: async ev => { ev.preventDefault();
    try { await api.survey(eid); toast('קורא את כל המבחנים. כשזה מוכן, השאלות על הכיתה יופיעו בתחילת כל שאלה.'); again(); } catch (e) { toast(errText(e)); } } },
    'לפני שמתחילים', h('small', {}, 'מבט על כל הכיתה, לפני השאלות')));
}

/* the rubric was corrected after some papers were graded: nothing is checked again by itself (it costs money), so here,
 * how many, about what it costs (a question checked again is about one question of grading), and her button */
function staleCard(eid, st, cost, nq, again) {
  if (!st?.papers) return null;
  const perQ = cost?.perPaper && nq ? cost.perPaper / Math.max(1, Math.min(nq, 5)) : null, est = perQ ? perQ * (st.questions || st.papers) : null;
  const b = h('button', { class: 'ghost keep', onclick: async () => { b.disabled = true;
    try { await api.refreshAll(eid); toast('נשלח: המבחנים נבדקים לפי התיקון. מה שכבר פתחת או אישרת יחכה לך כהצעה.'); again(); } catch (e) { b.disabled = false; toast(errText(e)); } } },
    `לבדוק לפי התיקון${est ? ` · בערך ${sh(est)}` : ''}`);
  return h('div', { class: 'card stale' }, h('b', {}, st.papers === 1 ? 'מבחן אחד נבדק לפני התיקון במחוון' : `${st.papers} מבחנים נבדקו לפני התיקון במחוון`),
    h('p', {}, 'הם לא נבדקים מחדש לבד, כי זה עולה כסף. ', st.opened ? `${st.opened === 1 ? 'באחד מהם' : `ב־${st.opened} מהם`} כבר עברת: שם השינוי יחכה לך כהצעה.` : ''), b);
}
