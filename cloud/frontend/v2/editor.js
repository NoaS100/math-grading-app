// The page editor of the tools menu: the student's page, large, and what she draws on it.
//   skip   — an area Claude should not grade (gray, hatched), or the whole page
//   only   — the only part of the page Claude should grade
//   deduct — a deduction where she drew it: how much, and the words the student reads
//   note   — a note in the margin, with no points
// Areas are saved together (PUT …/skip) and wait for "לבדוק מחדש"; a deduction or a note is saved at once.
// Page units everywhere: the page's width is 1000.
import { api } from './api.js';
import { h, toast, dialog, pageBitmap, forget } from './dom.js';

const TITLE = { skip: 'להוריד מקום מהבדיקה', only: 'להוסיף מקום לבדיקה', deduct: '+ הוספת הורדה', note: 'הערה בשוליים' };
const HOW = {
  skip: 'גוררים מלבן על מה ש־Claude לא צריך לבדוק: טיוטה, עבודה מחוקה. אפשר כמה.',
  only: 'גוררים מלבן על מה ש־Claude צריך לבדוק בדף הזה. כל השאר בדף לא ייבדק.',
  deduct: 'גוררים מלבן (או לוחצים) על המקום של הטעות.',
  note: 'לוחצים בגובה שבו ההערה צריכה להופיע.',
};

export async function pageEditor({ eid, q, sel, refresh }, mode) {
  const s = await api.paper(eid, sel.sid), n = sel.page, pg = s.pages[n - 1];
  let skip = (s.skip || []).map(a => ({ ...a })), drawn = null;
  const cv = h('canvas', { class: 'ed-page', role: 'img', 'aria-label': `${s.name}, דף ${n}` });
  const side = h('div', { class: 'ed-side' });
  const bm = await pageBitmap(eid, s.id, n, pg?.rotate || 0);
  const W = 1000, H = 1000 * bm.height / bm.width;
  cv.width = bm.width; cv.height = bm.height;
  const k = bm.width / W;
  const paint = () => {
    const g = cv.getContext('2d'); g.drawImage(bm, 0, 0);
    const box = (b, stroke, fill, dash) => { g.save(); g.lineWidth = 4; g.strokeStyle = stroke; if (dash) g.setLineDash(dash); if (fill) { g.fillStyle = fill; g.fillRect(b[0] * k, b[1] * k, (b[2] - b[0]) * k, (b[3] - b[1]) * k); } g.strokeRect(b[0] * k, b[1] * k, (b[2] - b[0]) * k, (b[3] - b[1]) * k); g.restore(); };
    const mine = skip.filter(a => a.page === n);
    if (mine.some(a => a.kind === 'only')) { g.save(); g.fillStyle = '#8a8a8655'; g.fillRect(0, 0, cv.width, cv.height); g.restore(); for (const a of mine.filter(a => a.kind === 'only')) { g.drawImage(bm, a.box[0] * k, a.box[1] * k, (a.box[2] - a.box[0]) * k, (a.box[3] - a.box[1]) * k, a.box[0] * k, a.box[1] * k, (a.box[2] - a.box[0]) * k, (a.box[3] - a.box[1]) * k); box(a.box, '#1f5fbf'); } }
    for (const a of mine.filter(a => a.kind !== 'only')) box(a.box || [0, 0, W, H], '#55554f', '#8a8a8640', [12, 8]);
    for (const m of (s.results?.[q]?.marks || []).filter(m => m.page === n && m.box && m.kind === 'deduct')) box(m.box, '#cf2328');
    if (drawn) box(drawn, mode === 'deduct' ? '#cf2328' : mode === 'only' ? '#1f5fbf' : '#55554f', null, [10, 6]);
  };
  // drawing: pointer down → drag → up; a click (no drag) makes a box of a line around the point
  let start = null;
  const at = ev => { const r = cv.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * W, (ev.clientY - r.top) / r.height * H]; };
  cv.addEventListener('pointerdown', ev => { start = at(ev); cv.setPointerCapture(ev.pointerId); });
  cv.addEventListener('pointermove', ev => { if (!start) return; const p = at(ev); drawn = [start[0], start[1], p[0], p[1]].map(Math.round); norm(); paint(); });
  cv.addEventListener('pointerup', ev => {
    if (!start) return; const p = at(ev);
    const small = Math.abs(p[0] - start[0]) < 12 && Math.abs(p[1] - start[1]) < 12;
    drawn = (small ? [p[0] - 90, p[1] - 26, p[0] + 90, p[1] + 26] : [start[0], start[1], p[0], p[1]]).map(Math.round); norm();
    start = null; paint(); placed();
  });
  const norm = () => { const [a, b, c, d] = drawn; drawn = [Math.max(0, Math.min(a, c)), Math.max(0, Math.min(b, d)), Math.min(W, Math.max(a, c)), Math.min(H, Math.max(b, d))].map(Math.round); };

  // the side: what this mode asks, after she drew
  const amount = { v: 5 };
  const why = h('textarea', { rows: 3, maxlength: 300, 'aria-label': mode === 'note' ? 'ההערה' : 'מה התלמיד/ה יקרא' });
  const list = () => h('ul', { class: 'ed-list' }, skip.filter(a => a.page === n).map(a => h('li', {}, a.kind === 'only' ? 'לבדוק רק כאן' : a.box ? (a.why && a.why !== 'סימנת' ? `לא לבדוק: ${a.why}` : 'לא לבדוק כאן') : 'כל הדף לא לבדיקה',
    h('button', { class: 'linkish', onclick: () => { skip = skip.filter(x => x !== a); paint(); placed(); } }, 'להסיר'))));
  const placed = () => {
    const kids = [h('p', {}, HOW[mode])];
    if (mode === 'skip' || mode === 'only') {
      if (drawn) kids.push(h('button', { class: 'ghost', onclick: () => {
        const a = { page: n, box: drawn, why: mode === 'only' ? 'לבדוק רק כאן' : 'סימנת', by: 'her', ...(mode === 'only' ? { kind: 'only' } : {}) };
        if (mode === 'only') skip = skip.filter(x => !(x.page === n && x.kind !== 'only'));    // grading only an area replaces "not to grade" on this page
        else skip = skip.filter(x => !(x.page === n && x.kind === 'only'));
        skip.push(a); drawn = null; paint(); placed();
      } }, mode === 'only' ? '+ לסמן את המלבן לבדיקה' : '+ לסמן את המלבן כלא לבדיקה'));
      kids.push(list());
    } else if (mode === 'deduct') {
      const row = h('div', { class: 'amount', role: 'group', 'aria-label': 'כמה להוריד' });
      const draw = () => row.replaceChildren(...[2, 5, 10, 15, 20].map(a => h('button', { class: a === amount.v ? 'on' : null, 'aria-pressed': String(a === amount.v), onclick: () => { amount.v = a; draw(); } }, h('bdi', { dir: 'ltr' }, `${a}%`))));
      draw(); kids.push(h('b', {}, 'כמה להוריד?'), row, h('b', {}, 'מה התלמיד/ה יקרא'), why);
    } else kids.push(h('b', {}, 'ההערה'), why);
    side.replaceChildren(...kids);
  };
  paint(); placed();

  const save = async () => {
    if (mode === 'skip' || mode === 'only') {
      if (drawn) { toast('יש מלבן שעוד לא סומן: „+ לסמן את המלבן”, או לגרור מחדש.'); return false; }
      await api.putSkip(eid, s.id, skip, s.version);
      forget(s.id); toast('נשמר. כדי ש־Claude יבדוק לפי זה: „לבדוק מחדש”.'); refresh(); return;
    }
    if (!drawn) { toast(mode === 'note' ? 'צריך ללחוץ על הדף בגובה של ההערה.' : 'צריך לסמן על הדף את המקום של הטעות.'); return false; }
    if (!why.value.trim()) { toast(mode === 'note' ? 'צריך לכתוב את ההערה.' : 'כדאי לכתוב לתלמיד/ה מה הטעות: לכל הורדה צריך הסבר.'); return false; }
    if (mode === 'note') await api.addMark(eid, s.id, q, { page: n, y: drawn[1], text: why.value }, s.version);
    else await api.addMark(eid, s.id, q, { page: n, box: drawn, amount: amount.v, why: why.value }, s.version);
    toast(mode === 'note' ? 'ההערה נוספה.' : `נוספה הורדה של ${amount.v}%.`); refresh();
  };
  dialog(`${TITLE[mode]} · ${s.name}, דף ${n}`, h('div', { class: 'ed' }, h('div', { class: 'ed-wrap' }, cv), side), [{ label: 'לשמור', primary: true, run: save }, { label: 'ביטול' }]);
}

/** the whole page, not to grade */
export async function wholePage({ eid, sel, refresh }) {
  const s = await api.paper(eid, sel.sid), n = sel.page;
  dialog(`כל דף ${n} של ${s.name} לא לבדיקה?`, h('p', {}, 'Claude לא יבדוק שום דבר בדף הזה (למשל טיוטה). נכנס לתוקף אחרי „לבדוק מחדש”.'), [
    { label: 'כל הדף לא לבדיקה', primary: true, run: async () => {
      const skip = [...(s.skip || []).filter(a => a.page !== n), { page: n, box: null, why: 'סימנת', by: 'her' }];
      await api.putSkip(eid, s.id, skip, s.version); forget(s.id); toast('נשמר. כדי ש־Claude יבדוק לפי זה: „לבדוק מחדש”.'); refresh();
    } }, { label: 'ביטול' }]);
}

/** "שאלה N מחוקה או לא להגשה? לא לבדוק אותה" */
export function dropDialog({ eid, q, sel, refresh }) {
  const why = h('input', { type: 'text', maxlength: 120, value: 'כל העבודה מחוקה', 'aria-label': 'למה' });
  dialog(`שאלה ${q} של ${sel.name} לא לבדיקה?`, [h('p', {}, 'השאלה יוצאת מהבדיקה ומהציון. אפשר להחזיר אותה, עם הבדיקה שהייתה לה.'), why], [
    { label: 'לא לבדוק אותה', primary: true, run: async () => {
      await api.dropQ(eid, sel.sid, q, why.value);
      dialog(`שאלה ${q} יצאה מהבדיקה`, h('p', {}, `אצל ${sel.name} היא לא נבדקת ולא נספרת.`), [{ label: 'סגירה', primary: true, run: refresh },
        { label: '↶ להחזיר אותה', run: async () => { await api.undropQ(eid, sel.sid, q); toast(`שאלה ${q} חזרה.`); refresh(); } }]);
    } }, { label: 'ביטול' }]);
}
