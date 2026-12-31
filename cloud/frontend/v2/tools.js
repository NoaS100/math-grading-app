// The tools menu (DESIGN.md "Tools"; the inventory of app/screen-paper.js in cloud/docs/ux-research.md §4ה): on the right,
// folded to a strip, two levels at most. Every tool of the app is listed. The ones the server does not offer yet say
// "בקרוב" (coming soon) rather than pretend; "חדש" marks the tools the app does not have at all.
import { api } from './api.js';
import { pageEditor, wholePage, dropDialog, moveEditor } from './editor.js';
import { eachPage, ACCEPT } from './pdf.js';
import { downloadPaper } from './download.js';
import { h, pc, toast, dialog, pageBitmap, forget, count } from './dom.js';
import { zoomView } from './zoomview.js';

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
  const phone = () => matchMedia('(max-width: 700px)').matches;           // on the phone the sheet folds away before the tool opens
  const it = (ic, label, run, { sub, soon, isNew } = {}) => h('button', { class: 'it', disabled: !!soon, title: soon ? 'בקרוב' : null,
    onclick: run ? ev => { if (phone()) { setOpen(false); app()?.classList.remove('tools-open'); if (ctx.rerender) ctx.rerender(); } return run(ev); } : null },
    ic ? icon(ic) : null, label, isNew ? h('span', { class: 'new' }, 'חדש') : null, soon || sub ? h('small', {}, soon ? 'בקרוב' + (typeof soon === 'string' ? ': ' + soon : '') : sub) : null);
  const group = (label, small, kids, opts = {}) => h('details', { open: opts.open ?? true, class: opts.cls || null }, h('summary', {}, label, small ? h('small', {}, small) : null), kids);

  // the selected mark: only when the selected student has a deduction here
  const mark = sel && item?.kind === 'deduct' && sel.k != null;
  const paperOf = async () => api.paper(eid, sel.sid);
  const kids = [h('div', { class: 'th' }, h('b', {}, 'כלים'), h('button', { 'aria-label': 'לסגור את הכלים', 'aria-expanded': 'true', onclick: () => toggle(false) }, '›'))];

  if (mark) kids.push(group('הסימון שבחרת', `${sel.name} · סעיף ${item.part} · −${sel.amount}%`, [
    it(null, 'לשנות את ההורדה', () => amountDialog(ctx), { sub: 'רק אצל ' + sel.name }),
    it(null, 'לשנות את הטקסט בשוליים', () => textDialog(ctx), { sub: 'מה שהתלמיד יקרא' }),
    it(null, 'להזיז או לשנות את המלבן', () => moveEditor(ctx), { sub: 'רק המקום, לא ההורדה' }),
    it(null, 'למה ירדו כאן?', async () => whyDialog(await paperOf(), q, sel), { sub: 'הנימוק שנשמר בבדיקה' }),
    it(null, 'מחיקת הסימון', () => dialog('למחוק את הסימון?', h('p', {}, `אצל ${sel.name} בסעיף ${item.part} לא ירדו נקודות כאן.`), [
      { label: 'כן, למחוק', primary: true, run: async () => { await api.flowDecide(eid, q, item.id, { amount: 0, sids: [sel.sid] }); toast('הסימון נמחק.'); ctx.refresh(); } }, { label: 'ביטול' }])),
  ], { cls: 'ctx' }));

  const who = sel ? sel.name : null, need = 'צריך לבחור תלמיד/ה (לחיצה על החיתוך)';
  kids.push(h('span', { class: 'sec' }, 'טופס הבחינה'));
  kids.push(group('עריכת טופס הבחינה', 'הדפים עצמם', [
    it('i-addpage', 'הוספת דפים שחסרו', sel ? () => addDialog(ctx) : null, sel ? { sub: `למבחן של ${who}` } : { sub: need }),
    it('i-rotate', 'לסובב את הדף', sel?.page ? () => rotateDialog(ctx) : null, { isNew: true, sub: sel?.page ? `${who}, דף ${sel.page}` : need }),
    it('i-reorder', 'לשנות את סדר הדפים', sel ? () => orderDialog(ctx) : null, { isNew: true, sub: sel ? `במבחן של ${who}` : need }),
    it('i-move', 'זה מבחן אחר? להעביר', sel?.page ? () => moveDialog(ctx) : null, { sub: sel?.page ? `דף ${sel.page} שייך לתלמיד/ה אחר/ת` : need }),
    it('i-zoom', 'להגדיל את הדף', sel?.page ? () => zoomDialog(ctx) : null, sel?.page ? { sub: `${who}, דף ${sel.page}` } : { sub: need }),
  ]));
  kids.push(group('עריכת הבדיקה של הטופס', 'מה נבדק', [
    it('i-area-add', 'להוסיף מקום לבדיקה', sel?.page ? () => pageEditor(ctx, 'only') : null, { sub: sel?.page ? '„לסמן רק מה לבדוק”' : need }),
    it('i-area-remove', 'להוריד מקום מהבדיקה', sel?.page ? () => pageEditor(ctx, 'skip') : null, { sub: sel?.page ? '„לסמן מה לא לבדוק”: טיוטה, עבודה מחוקה' : need }),
    it('i-pageoff', 'כל הדף לא לבדיקה', sel?.page ? () => wholePage(ctx) : null, sel?.page ? { sub: `${who}, דף ${sel.page}` } : { sub: need }),
    it('i-cross', `שאלה ${q} מחוקה או לא להגשה?`, sel ? () => dropDialog(ctx) : null, { sub: sel ? `לא לבדוק אותה אצל ${who}` : need }),
    it('i-recheck', 'לבדוק מחדש', sel ? () => recheck(eid, sel, ctx.refresh, true) : null, { sub: sel ? (sel.pagesChanged ? `הדפים של ${who} השתנו` : `את כל המבחן של ${who}`) : need }),
  ]));
  kids.push(h('span', { class: 'sec' }, 'הציון וההערות'));
  kids.push(group('להוסיף על הדף', who, [it('i-pen', '+ הוספת הורדה', sel?.page ? () => pageEditor(ctx, 'deduct') : null, { sub: sel?.page ? 'במקום שמסמנים על הדף' : need }),
    it(null, 'הערה בשוליים', sel?.page ? () => pageEditor(ctx, 'note') : null, { sub: sel?.page ? 'בלי הורדה' : need })], { open: false }));
  kids.push(group('הציון', who, [
    it('i-score', 'איך מחושב הציון', sel ? async () => gradeDialog(await paperOf()) : null, sel ? {} : { sub: need }),
    it(null, 'מה השתנה בציון', sel ? async () => logDialog(await paperOf()) : null, sel ? {} : { sub: need }),
    it(null, 'דרך הפתרון של התלמיד', sel ? async () => pathDialog(await paperOf(), q) : null, sel ? {} : { sub: need }),
    it(null, 'כל המבחנים של התלמיד/ה', sel ? async () => { const p = await paperOf(); if (p.pid) location.hash = `#/students/${encodeURIComponent(p.pid)}`; else toast('המבחן הזה עוד לא משויך לתלמיד/ה ברשימה.'); } : null, sel ? { sub: `${who}, כל השנה` } : { sub: need }),
  ], { open: false }));
  kids.push(group('הבדיקה והמחוון', null, [
    it('i-chat', `משהו לא נכון בשאלה ${q}? לכתוב הערה`, sel ? () => feedbackDialog(ctx) : null, sel ? { sub: `תיבדק שוב אצל ${who}` } : { sub: need }),
    it(null, 'הערה על דרך הבדיקה', sel ? () => feedbackDialog(ctx, true) : null, { sub: 'אפשר לשמור ככלל ב„הכללים שלי”' }),
    it(null, 'תיקון או הבהרה במחוון', () => correctionDialog(ctx), { sub: 'לכל הכיתה, מכאן והלאה' }),
  ], { open: false }));
  kids.push(group('להוריד ולדווח', null, [
    it('i-download', 'המבחן המתוקן (לתלמיד)', sel ? () => dl(ctx) : null, { sub: sel ? `של ${who}, PDF` : need }),
    it('i-download', 'עותק לעצמי', sel ? () => dl(ctx, true) : null, { sub: 'עם האזורים שלא נבדקו' }),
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
  pageBitmap(eid, sel.sid, sel.page, sel.rotate).then(bm => {
    const c = h('canvas'); c.width = bm.width; c.height = bm.height; const g = c.getContext('2d'); g.drawImage(bm, 0, 0);
    const k = bm.width / 1000, f = sel.box ? sel.box.map(v => v * k) : null;
    if (f) { g.lineWidth = 4; g.strokeStyle = '#cf2328'; g.strokeRect(f[0] - 6, f[1] - 6, f[2] - f[0] + 12, f[3] - f[1] + 12); }
    dialog(`${sel.name} · דף ${sel.page}`, zoomView(c, f, `${sel.name}, דף ${sel.page}, אפשר להגדיל ולהזיז`, { here: 'לסימון', all: 'כל הדף' }));
  }).catch(() => toast('הדף לא נטען.'));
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
    h('td', { class: 'n' }, h('bdi', { dir: 'ltr' }, `${l.from ?? '—'} → ${l.to ?? '—'}`))))) : h('p', {}, 'הציון לא השתנה מאז הבדיקה.'));
}
function pathDialog(s, q) {
  const parts = s.results?.[q]?.parts || [];
  dialog(`הדרך של ${s.name} בשאלה ${q}`, parts.length ? parts.map(p => h('section', { class: 'path' }, h('h3', {}, `סעיף ${p.part}`), p.path ? h('p', {}, p.path) : null,
    h('ul', {}, (p.steps || []).map(st => h('li', {}, h('b', {}, st.name || 'שלב'), ' · ', h('bdi', { dir: 'ltr' }, `${st.score ?? 0}/${st.weight ?? 0}`), st.read ? [' · נקרא: ', h('span', { class: 'math' }, st.read)] : null, st.why ? h('div', { class: 'why' }, st.why) : null)))))
    : h('p', {}, 'אין עדיין דרך פתרון לשאלה הזו.'));
}
function feedbackDialog({ eid, q, sel, refresh }, general = false) {
  const ta = h('textarea', { rows: 4, maxlength: 4000, 'aria-label': 'מה לא נכון' });
  dialog(general ? 'הערה על דרך הבדיקה' : `משהו לא נכון בשאלה ${q}?`, [h('p', {}, general ? 'במילים שלך. אם זה כלל כללי, אפשר יהיה לשמור אותו ב„הכללים שלי”.' : `במילים שלך. שאלה ${q} תיבדק שוב אצל ${sel.name}.`), ta], [
    { label: 'לשלוח', primary: true, run: async () => {
      if (!ta.value.trim()) { toast('צריך לכתוב מה לא נכון.'); return false; }
      const job = await api.feedback(eid, sel.sid, q, { comment: (general ? 'הערה על הדרך שבה את/ה בודק/ת: ' : '') + ta.value, mark: sel.k ?? undefined });
      toast('נשלח. השאלה נבדקת שוב, ואפשר להמשיך בינתיים.');
      waitJob(job.id).then(j => { toast(j.status === 'done' ? 'הבדיקה החוזרת הסתיימה.' : 'הבדיקה החוזרת לא הצליחה. אפשר לנסות שוב.'); refresh(); });
    } }, { label: 'ביטול' }]);
}
function correctionDialog({ eid, q, refresh }) {
  const ta = h('textarea', { rows: 4, maxlength: 2000, 'aria-label': 'התיקון במחוון' });
  dialog('תיקון או הבהרה במחוון', [h('p', {}, `לשאלה ${q}, לכל הכיתה. מבחנים שעוד לא פתחת יתעדכנו, ומה שכבר אישרת יחכה לך כהצעה.`), ta], [
    { label: 'לשמור במחוון', primary: true, run: async () => {
      if (!ta.value.trim()) { toast('צריך לכתוב את התיקון.'); return false; }
      await api.correct(eid, { kind: 'text', text: ta.value, q }); toast('נשמר במחוון. מבחנים שכבר נבדקו לא נבדקים מחדש לבד: בדף המבחן, „לבדוק לפי התיקון”.'); refresh();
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

/* ------------------------------------------------------------ the pages */
const changedNote = 'כדי שהשינוי ייבדק: „לבדוק מחדש”.';
async function thumbs(eid, s, { onPick, picked } = {}) {
  return h('div', { class: 'thumbs-row' }, s.pages.map((pg, i) => {
    const c = h('canvas', { width: 120, height: 160 });
    pageBitmap(eid, s.id, i + 1, pg.rotate || 0).then(bm => { const k = Math.min(120 / bm.width, 160 / bm.height); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k); c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); }).catch(() => {});
    return h('figure', { class: picked === i + 1 ? 'on' : null, onclick: onPick ? () => onPick(i + 1) : null }, c, h('figcaption', {}, `דף ${i + 1}`));
  }));
}
function addDialog({ eid, sel, refresh }) {
  const f = h('input', { type: 'file', accept: ACCEPT, multiple: true, 'aria-label': 'הדפים' });
  const say = h('p', { class: 'prog', role: 'status' });
  dialog(`דפים שחסרו במבחן של ${sel.name}`, [h('p', {}, 'קובץ PDF של הסריקה, או תמונות של הדפים. הם נוספים בסוף המבחן. ה־PDF עצמו לא יוצא מהמחשב: רק הדפים.'), f, say], [
    { label: 'להוסיף', primary: true, run: async () => {
      if (!f.files.length) { toast('צריך לבחור קובץ.'); return false; }
      const n = await eachPage(f.files, async (b, i, all) => { say.textContent = `שולח דף ${i} מתוך ${all}…`; await api.addPage(eid, sel.sid, b); }, (i, all) => { say.textContent = `מכין דף ${i} מתוך ${all}…`; });
      forget(sel.sid); toast(`${n === 1 ? 'נוסף דף אחד' : `נוספו ${n} דפים`}. ${changedNote}`); refresh();
    } }, { label: 'ביטול' }]);
}
function rotateDialog({ eid, sel, refresh }) {
  const turn = by => async () => { await api.rotatePage(eid, sel.sid, sel.page, by); forget(sel.sid); toast(`הדף סובב. ${changedNote}`); refresh(); };
  dialog(`לסובב את דף ${sel.page} של ${sel.name}`, h('p', {}, 'לאיזה כיוון?'), [
    { label: 'רבע סיבוב ימינה', primary: true, run: turn(90) }, { label: 'רבע סיבוב שמאלה', run: turn(270) }, { label: 'חצי סיבוב', run: turn(180) }, { label: 'ביטול' }]);
}
async function orderDialog({ eid, sel, refresh }) {
  const s = await api.paper(eid, sel.sid);
  let order = s.pages.map((_, i) => i + 1), at = sel.page || 1;
  const list = h('div', { class: 'order' });
  const draw = async () => {
    const t = await thumbs(eid, { id: s.id, pages: order.map(k => s.pages[k - 1]) }, { picked: order.indexOf(at) + 1, onPick: k => { at = order[k - 1]; draw(); } });
    t.querySelectorAll('figcaption').forEach((c, i) => { c.textContent = `דף ${i + 1}${order[i] !== i + 1 ? ` (היה ${order[i]})` : ''}`; });
    list.replaceChildren(t, h('div', { class: 'go' },
      h('button', { class: 'ghost', onclick: () => { const i = order.indexOf(at); if (i > 0) { [order[i - 1], order[i]] = [order[i], order[i - 1]]; draw(); } } }, '→ מוקדם יותר'),
      h('button', { class: 'ghost', onclick: () => { const i = order.indexOf(at); if (i < order.length - 1) { [order[i + 1], order[i]] = [order[i], order[i + 1]]; draw(); } } }, 'מאוחר יותר ←')));
  };
  await draw();
  dialog(`סדר הדפים של ${s.name}`, [h('p', {}, 'בוחרים דף, ומזיזים אותו.'), list], [
    { label: 'לשמור את הסדר', primary: true, run: async () => { if (order.every((k, i) => k === i + 1)) return; await api.orderPages(eid, s.id, order); forget(s.id); toast(`הסדר נשמר. ${changedNote}`); refresh(); } }, { label: 'ביטול' }]);
}
async function moveDialog({ eid, sel, refresh }) {
  const papers = (await api.papers(eid)).filter(p => p.id !== sel.sid);
  const pick = h('select', { 'aria-label': 'של מי הדף' }, h('option', { value: '' }, 'לבחור תלמיד/ה'), papers.map(p => h('option', { value: p.id }, p.name)));
  dialog(`דף ${sel.page} של ${sel.name} שייך למבחן אחר?`, [h('p', {}, 'הדף יעבור לסוף המבחן שבוחרים. מה שסומן עליו יימחק מהמבחן הזה.'), pick], [
    { label: 'להעביר', primary: true, run: async () => { if (!pick.value) { toast('צריך לבחור של מי הדף.'); return false; }
      await api.movePage(eid, sel.sid, sel.page, pick.value); forget(sel.sid); forget(pick.value);
      toast(`הדף הועבר. ${changedNote}`); refresh(); } }, { label: 'ביטול' }]);
}
/** "לבדוק מחדש": Claude checks the paper again (her press: it costs Claude calls) */
export function recheck(eid, sel, refresh, ask = false) {
  const go = async () => {
    const j = await api.recheck(eid, sel.sid, !sel.pagesChanged);
    toast('נבדק שוב, ואפשר להמשיך בינתיים.');
    waitJob(j.id).then(r => { const x = r.result || {};
      toast(r.status !== 'done' ? 'הבדיקה החוזרת לא הצליחה. אפשר לנסות שוב.' : x.proposals ? `הבדיקה הסתיימה. ${count(x.proposals, 'שינוי אחד מחכה', 'שינויים מחכים')} לך כהצעה.` : x.replaced ? `הבדיקה הסתיימה. ${count(x.replaced, 'שאלה אחת עודכנה', 'שאלות עודכנו')}.` : 'הבדיקה הסתיימה: לא השתנה כלום.');
      refresh(); });
  };
  if (!ask) return go().catch(e => toast(String(e.message || e)));
  dialog(`לבדוק מחדש את המבחן של ${sel.name}?`, h('p', {}, sel.pagesChanged ? 'השאלות שהדפים שלהן השתנו ייבדקו שוב. מה שכבר פתחת או אישרת יחכה לך כהצעה.' : 'כל המבחן ייבדק שוב. מה שכבר פתחת או אישרת יחכה לך כהצעה.'),
    [{ label: 'לבדוק מחדש', primary: true, run: go }, { label: 'ביטול' }]);
}

async function dl({ eid, sel }, mine = false) {
  toast('מכין את ה־PDF…');
  try { const name = await downloadPaper(eid, sel.sid, { mine }); toast(`הורד: ${name}`); }
  catch { toast('לא הצלחתי להכין את ה־PDF. אפשר לנסות שוב.'); }
}

/** "למה ירדו כאן?": what was decided for this mark, as it was kept when the paper was graded (no new request) */
function whyDialog(s, q, sel) {
  const r = s.results?.[q], m = r?.marks?.[sel.k];
  const part = (r?.parts || []).find(p => p.part === m?.part) || null;
  const lost = (part?.steps || []).filter(st => (st.score ?? 0) < (st.weight ?? 0));
  dialog(`למה ירדו כאן? ${s.name}, שאלה ${q}`, [
    m ? h('p', {}, h('b', {}, `סעיף ${m.part || ''}: −${m.amount ?? sel.amount}%`), m.text ? [' · ', m.text] : null) : null,
    m?.why ? h('p', {}, 'הנימוק: ', m.why) : null,
    lost.length ? h('ul', {}, lost.map(st => h('li', {}, h('b', {}, st.name || 'שלב'), ' · ', h('bdi', { dir: 'ltr' }, `${st.score ?? 0}/${st.weight ?? 0}`), st.why ? h('div', { class: 'why' }, st.why) : null))) : null,
    !m?.why && !lost.length ? h('p', {}, 'לא נשמר נימוק לסימון הזה.') : null,
    h('p', { class: 'note' }, 'זה מה שנשמר כשהמבחן נבדק. אם משהו לא נכון: „משהו לא נכון בשאלה”, והשאלה תיבדק שוב.')]);
}

/* "⋯" on each page in by question (the owner, 31.12: no tools column there): only what belongs to this page and this student.
   ctx as for toolsMenu, with sel the student of the card. */
export function cardMenu(ctx) {
  const { eid, q, item, sel } = ctx;
  const pop = h('div', { class: 'cmenu', role: 'menu', hidden: true });
  const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', out, true); };
  const out = ev => { if (!wrap.contains(ev.target)) close(); };
  const it = (label, run, on = true) => on ? h('button', { type: 'button', role: 'menuitem', onclick: ev => { ev.stopPropagation(); close(); run(); } }, label) : null;
  const sec = label => h('span', { class: 'cm-sec' }, label);
  const btn = h('button', { type: 'button', class: 'linkish cm-b', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': `עוד פעולות על הדף של ${sel.name}`,
    onclick: ev => { ev.stopPropagation(); if (!pop.hidden) return close(); pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); addEventListener('pointerdown', out, true);
      // over everything, beside the button: a card never clips it; down if there is room, else up
      const r = btn.getBoundingClientRect(), hgt = Math.min(pop.scrollHeight, innerHeight * 0.7), down = innerHeight - r.bottom > hgt + 12;
      Object.assign(pop.style, { position: 'fixed', top: `${down ? r.bottom + 6 : Math.max(8, r.top - hgt - 6)}px`, left: `${Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left))}px`, bottom: 'auto', right: 'auto' });
      pop.querySelector('button')?.focus(); } }, '⋯');
  pop.addEventListener('keydown', ev => { if (ev.key === 'Escape') { close(); btn.focus(); } });
  const mark = item?.kind === 'deduct' && sel.k != null, pg = !!sel.page;
  pop.append(...[
    mark ? sec('הסימון הזה') : null,
    it('לשנות את הטקסט בשוליים', () => textDialog(ctx), mark),
    it('להזיז או לשנות את המלבן', () => moveEditor(ctx), mark),
    it('למה ירדו כאן?', async () => whyDialog(await api.paper(eid, sel.sid), q, sel), mark),
    sec('על הדף'),
    it('+ הוספת הורדה', () => pageEditor(ctx, 'deduct'), pg),
    it('הערה בשוליים, בלי הורדה', () => pageEditor(ctx, 'note'), pg),
    it('להוריד מקום מהבדיקה', () => pageEditor(ctx, 'skip'), pg),
    it('להוסיף מקום לבדיקה', () => pageEditor(ctx, 'only'), pg),
    sec('הדפים'),
    it('לסובב את הדף', () => rotateDialog(ctx), pg),
    it('לשנות את סדר הדפים', () => orderDialog(ctx)),
    it(`הדף הזה לא של ${sel.name}? להעביר`, () => moveDialog(ctx), pg),
    it('הוספת דפים שחסרו', () => addDialog(ctx)),
    sec(sel.name),
    it(`שאלה ${q} מחוקה או לא להגשה? לא לבדוק אצל ${sel.name}`, () => dropDialog(ctx), q != null),
    it(`לפתוח את כל המבחן של ${sel.name}`, () => { location.hash = `#/e/${encodeURIComponent(eid)}/s/${encodeURIComponent(sel.sid)}`; }),
  ].filter(Boolean));
  const wrap = h('span', { class: 'cm' }, btn, pop);
  return wrap;
}
