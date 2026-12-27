// The tools menu (DESIGN.md "Tools"; the inventory of app/screen-paper.js in cloud/docs/ux-research.md §4ה): on the right,
// folded to a strip, two levels at most. Every tool of the app is listed. The ones the server does not offer yet say
// "בקרוב" (coming soon) rather than pretend; "חדש" marks the tools the app does not have at all.
import { api } from './api.js';
import { h, pc, toast, dialog, pageBitmap } from './dom.js';

const KEY = 'bodeket.tools';
const isOpen = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } };
const setOpen = v => { try { sessionStorage.setItem(KEY, v ? '1' : '0'); } catch {} };
const icon = id => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.append(u); return s; };

/** ctx: { eid, q, item, sel (the selected student of the item), refresh() } → the <aside> */
export function toolsMenu(ctx) {
  const open = isOpen();
  const box = h('aside', { class: `tools ${open ? 'open' : 'closed'}`, 'aria-label': 'כלים' });
  const app = () => box.closest('.app');
  const toggle = v => { setOpen(v); app()?.classList.toggle('tools-open', v); if (ctx.rerender) ctx.rerender(); else box.replaceWith(toolsMenu(ctx)); };
  queueMicrotask(() => app()?.classList.toggle('tools-open', open));
  if (!open) { box.append(h('button', { 'aria-expanded': 'false', onclick: () => toggle(true) }, 'כלים')); return box; }

  const { eid, q, item, sel } = ctx;
  const it = (ic, label, run, { sub, soon, isNew } = {}) => h('button', { class: 'it', disabled: !!soon, title: soon ? 'בקרוב' : null, onclick: run },
    ic ? icon(ic) : null, label, isNew ? h('span', { class: 'new' }, 'חדש') : null, soon || sub ? h('small', {}, soon ? 'בקרוב' + (typeof soon === 'string' ? ': ' + soon : '') : sub) : null);
  const group = (label, small, kids, opts = {}) => h('details', { open: opts.open ?? true, class: opts.cls || null }, h('summary', {}, label, small ? h('small', {}, small) : null), kids);

  // the selected mark: only when the selected student has a deduction here
  const mark = sel && item?.kind === 'deduct' && sel.k != null;
  const paperOf = async () => api.paper(eid, sel.sid);
  const kids = [h('div', { class: 'th' }, h('b', {}, 'כלים'), h('button', { 'aria-label': 'לסגור את הכלים', 'aria-expanded': 'true', onclick: () => toggle(false) }, '›'))];

  if (mark) kids.push(group('הסימון שבחרת', `${sel.name} · סעיף ${item.part} · −${sel.amount}%`, [
    it(null, 'לשנות את ההורדה', () => amountDialog(ctx), { sub: 'רק אצל ' + sel.name }),
    it(null, 'לשנות את הטקסט בשוליים', () => textDialog(ctx), { sub: 'מה שהתלמיד יקרא' }),
    it(null, 'להזיז או לשנות את המלבן', null, { soon: true }),
    it(null, 'Claude, למה ירדו כאן?', null, { soon: true }),
    it(null, 'מחיקת הסימון', () => dialog('למחוק את הסימון?', h('p', {}, `אצל ${sel.name} בסעיף ${item.part} לא ירדו נקודות כאן.`), [
      { label: 'כן, למחוק', primary: true, run: async () => { await api.flowDecide(eid, q, item.id, { amount: 0, sids: [sel.sid] }); toast('הסימון נמחק.'); ctx.refresh(); } }, { label: 'ביטול' }])),
  ], { cls: 'ctx' }));

  const who = sel ? sel.name : null, need = 'צריך לבחור תלמיד/ה (לחיצה על החיתוך)';
  kids.push(h('span', { class: 'sec' }, 'טופס הבחינה'));
  kids.push(group('עריכת טופס הבחינה', 'הדפים עצמם', [
    it('i-addpage', 'הוספת דפים שחסרו', null, { soon: true }),
    it('i-rotate', 'לסובב את הדף', null, { soon: true, isNew: true }),
    it('i-reorder', 'לשנות את סדר הדפים', null, { soon: true, isNew: true }),
    it('i-move', 'זה מבחן אחר? להעביר', null, { soon: true, sub: 'הדף של תלמיד אחר' }),
    it('i-zoom', 'להגדיל את הדף', sel?.page ? () => zoomDialog(ctx) : null, sel?.page ? { sub: `${who}, דף ${sel.page}` } : { sub: need }),
  ]));
  kids.push(group('עריכת הבדיקה של הטופס', 'מה Claude בודק', [
    it('i-area-add', 'להוסיף מקום לבדיקה', null, { soon: true }),
    it('i-area-remove', 'להוריד מקום מהבדיקה', null, { soon: true }),
    it('i-pageoff', 'כל הדף לא לבדיקה', null, { soon: true }),
    it('i-cross', `שאלה ${q} מחוקה או לא הגיעה?`, null, { soon: true }),
    it('i-recheck', 'לבדוק מחדש את הדף לפי האזורים', null, { soon: true }),
  ]));
  kids.push(h('span', { class: 'sec' }, 'הציון וההערות'));
  kids.push(group('להוסיף על הדף', null, [it('i-pen', '+ הוספת הורדה', null, { soon: true }), it(null, 'הערה בשוליים', null, { soon: 'בלי הורדה' })], { open: false }));
  kids.push(group('הציון', who, [
    it('i-score', 'איך מחושב הציון', sel ? async () => gradeDialog(await paperOf()) : null, sel ? {} : { sub: need }),
    it(null, 'מה השתנה בציון', sel ? async () => logDialog(await paperOf()) : null, sel ? {} : { sub: need }),
    it(null, 'דרך הפתרון של התלמיד', sel ? async () => pathDialog(await paperOf(), q) : null, sel ? {} : { sub: need }),
    it(null, 'כל המבחנים של התלמיד', null, { soon: true }),
  ], { open: false }));
  kids.push(group('Claude והמחוון', null, [
    it('i-chat', `משהו לא נכון בשאלה ${q}? לכתוב ל־Claude`, sel ? () => feedbackDialog(ctx) : null, sel ? { sub: `Claude יבדוק שוב אצל ${who}` } : { sub: need }),
    it(null, 'הערה על הדרך ש־Claude בודק', sel ? () => feedbackDialog(ctx, true) : null, { sub: 'אפשר לשמור ככלל ב„הכללים שלי”' }),
    it(null, 'תיקון או הבהרה במחוון', () => correctionDialog(ctx), { sub: 'לכל הכיתה, מכאן והלאה' }),
  ], { open: false }));
  kids.push(group('להוריד ולדווח', null, [
    it('i-download', 'המבחן המתוקן (לתלמיד)', null, { soon: true }),
    it('i-download', 'עותק לעצמי', null, { soon: 'עם הדגשות הבדיקה' }),
    it('i-flag', 'דיווח על תקלה', () => reportDialog()),
  ], { open: false }));
  box.append(...kids);
  return box;
}

/* ------------------------------------------------------------ the dialogs */
function amountDialog({ eid, q, item, sel, refresh }) {
  let pick = sel.amount;
  const row = h('div', { class: 'amount', role: 'group', 'aria-label': 'כמה להוריד' });
  const draw = () => row.replaceChildren(...[0, 5, 10, 15, 20].concat(sel.amount).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b)
    .map(a => h('button', { class: a === pick ? 'on' : null, 'aria-pressed': String(a === pick), onclick: () => { pick = a; draw(); } }, h('bdi', { dir: 'ltr' }, `${a}%`))));
  draw();
  dialog(`כמה להוריד אצל ${sel.name}?`, [h('p', {}, `סעיף ${item.part}${item.stepName ? ' · ' + item.stepName : ''}. רק אצל ${sel.name}, לא לכל הכיתה.`), row], [
    { label: 'לשמור', primary: true, run: async () => { const r = await api.flowDecide(eid, q, item.id, { amount: pick, sids: [sel.sid] });
      toast(r.proposals.length ? 'המבחן כבר אושר: השינוי מחכה לך כהצעה.' : 'נשמר.'); refresh(); } }, { label: 'ביטול' }]);
}
async function textDialog({ eid, q, sel, refresh }) {
  const s = await api.paper(eid, sel.sid), m = s.results?.[q]?.marks?.[sel.k];
  const ta = h('textarea', { rows: 3, maxlength: 300, 'aria-label': 'הטקסט בשוליים' }); ta.value = m?.why || '';
  dialog('הטקסט בשוליים', [h('p', {}, `מה ש${sel.name} יקרא ליד הסימון.`), ta], [
    { label: 'לשמור', primary: true, run: async () => { if (!ta.value.trim()) { toast('צריך לכתוב משהו.'); return false; }
      await api.patchMark(eid, sel.sid, q, sel.k, { why: ta.value }, s.version); toast('נשמר.'); refresh(); } }, { label: 'ביטול' }]);
}
function zoomDialog({ eid, sel }) {
  const c = h('canvas', { class: 'zoomed', role: 'img', 'aria-label': `${sel.name}, דף ${sel.page}` });
  pageBitmap(eid, sel.sid, sel.page).then(bm => {
    c.width = bm.width; c.height = bm.height; const g = c.getContext('2d'); g.drawImage(bm, 0, 0);
    if (sel.box) { const k = bm.width / 1000, [x0, y0, x1, y1] = sel.box; g.lineWidth = 4; g.strokeStyle = '#cf2328'; g.strokeRect(x0 * k - 6, y0 * k - 6, (x1 - x0) * k + 12, (y1 - y0) * k + 12); }
  }).catch(() => toast('הדף לא נטען.'));
  dialog(`${sel.name} · דף ${sel.page}`, h('div', { class: 'zoombox' }, c));
}
function gradeDialog(s) {
  const g = s.grade || {};
  const rows = Object.entries(s.results || {}).map(([q, r]) => {
    const pct = (r.parts || []).reduce((a, p) => a + (p.steps || []).reduce((b, st) => b + (+st.score || 0), 0), 0);
    return h('tr', {}, h('td', {}, `שאלה ${q}`), h('td', { class: 'n' }, pc(pct)), h('td', {}, (g.extra || []).includes(+q) ? 'לא נספרת' : 'נספרת'));
  });
  dialog(`איך מחושב הציון של ${s.name}`, [h('p', { class: 'big' }, 'הציון: ', h('b', {}, String(g.round ?? '—'))),
    h('table', { class: 'tbl' }, rows), g.ask ? h('p', { class: 'warn' }, 'עוד לא ברור אילו שאלות נספרות: זה מחכה להחלטה שלך במבחן.') : null]);
}
function logDialog(s) {
  const log = (s.log || []).slice(-12).reverse();
  dialog(`מה השתנה בציון של ${s.name}`, log.length ? h('table', { class: 'tbl' }, log.map(l => h('tr', {},
    h('td', {}, new Date(l.at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })), h('td', {}, l.src || ''),
    h('td', { class: 'n' }, h('bdi', { dir: 'ltr' }, `${l.from ?? '—'} → ${l.to ?? '—'}`))))) : h('p', {}, 'הציון לא השתנה מאז הבדיקה של Claude.'));
}
function pathDialog(s, q) {
  const parts = s.results?.[q]?.parts || [];
  dialog(`הדרך של ${s.name} בשאלה ${q}`, parts.length ? parts.map(p => h('section', { class: 'path' }, h('h3', {}, `סעיף ${p.part}`), p.path ? h('p', {}, p.path) : null,
    h('ul', {}, (p.steps || []).map(st => h('li', {}, h('b', {}, st.name || 'שלב'), ' · ', h('bdi', { dir: 'ltr' }, `${st.score ?? 0}/${st.weight ?? 0}`), st.read ? [' · Claude קרא: ', h('span', { class: 'math' }, st.read)] : null, st.why ? h('div', { class: 'why' }, st.why) : null)))))
    : h('p', {}, 'אין עדיין דרך פתרון לשאלה הזו.'));
}
function feedbackDialog({ eid, q, sel, refresh }, general = false) {
  const ta = h('textarea', { rows: 4, maxlength: 4000, 'aria-label': 'מה לא נכון' });
  dialog(general ? 'הערה על הדרך ש־Claude בודק' : `משהו לא נכון בשאלה ${q}?`, [h('p', {}, general ? 'במילים שלך. אם זה כלל כללי, אפשר יהיה לשמור אותו ב„הכללים שלי”.' : `במילים שלך. Claude יבדוק שוב את שאלה ${q} אצל ${sel.name}.`), ta], [
    { label: 'לשלוח ל־Claude', primary: true, run: async () => {
      if (!ta.value.trim()) { toast('צריך לכתוב מה לא נכון.'); return false; }
      const job = await api.feedback(eid, sel.sid, q, { comment: (general ? 'הערה על הדרך שבה את/ה בודק/ת: ' : '') + ta.value, mark: sel.k ?? undefined });
      toast('נשלח. Claude בודק שוב, ואפשר להמשיך בינתיים.');
      waitJob(job.id).then(j => { toast(j.status === 'done' ? 'Claude סיים לבדוק שוב.' : 'הבדיקה החוזרת לא הצליחה. אפשר לנסות שוב.'); refresh(); });
    } }, { label: 'ביטול' }]);
}
function correctionDialog({ eid, q, refresh }) {
  const ta = h('textarea', { rows: 4, maxlength: 2000, 'aria-label': 'התיקון במחוון' });
  dialog('תיקון או הבהרה במחוון', [h('p', {}, `לשאלה ${q}, לכל הכיתה. מבחנים שעוד לא פתחת יתעדכנו, ומה שכבר אישרת יחכה לך כהצעה.`), ta], [
    { label: 'לשמור במחוון', primary: true, run: async () => {
      if (!ta.value.trim()) { toast('צריך לכתוב את התיקון.'); return false; }
      await api.correct(eid, { kind: 'text', text: ta.value, q }); toast('נשמר במחוון. Claude מעדכן את המבחנים ברקע.'); refresh();
    } }, { label: 'ביטול' }]);
}
function reportDialog() {
  const ta = h('textarea', { rows: 4, maxlength: 5000, 'aria-label': 'מה קרה' });
  dialog('דיווח על תקלה', [h('p', {}, 'מה קרה? הדיווח מגיע רק לבעלת האתר.'), ta], [
    { label: 'לשלוח', primary: true, run: async () => { if (!ta.value.trim()) { toast('צריך לכתוב מה קרה.'); return false; }
      await api.report({ text: ta.value, where: location.hash.slice(0, 200) }); toast('הדיווח נשלח. תודה!'); } }, { label: 'ביטול' }]);
}
async function waitJob(id) {
  for (let i = 0; i < 600; i++) { const j = await api.job(id).catch(() => null); if (j && ['done', 'failed', 'cancelled'].includes(j.status)) return j; await new Promise(r => setTimeout(r, 1000)); }
  return { status: 'failed' };
}
