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
  skip: 'גוררים מלבן על מה שלא צריך לבדוק: טיוטה, עבודה מחוקה. אפשר כמה.',
  only: 'גוררים מלבן על מה שצריך לבדוק בדף הזה. כל השאר בדף לא ייבדק.',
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
      forget(s.id); toast('נשמר. כדי שייבדק לפי זה: „לבדוק מחדש”.'); refresh(); return;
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
  dialog(`כל דף ${n} של ${s.name} לא לבדיקה?`, h('p', {}, 'שום דבר בדף הזה לא ייבדק (למשל טיוטה). נכנס לתוקף אחרי „לבדוק מחדש”.'), [
    { label: 'כל הדף לא לבדיקה', primary: true, run: async () => {
      const skip = [...(s.skip || []).filter(a => a.page !== n), { page: n, box: null, why: 'סימנת', by: 'her' }];
      await api.putSkip(eid, s.id, skip, s.version); forget(s.id); toast('נשמר. כדי שייבדק לפי זה: „לבדוק מחדש”.'); refresh();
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

/** "להזיז או לשנות את המלבן": the selected mark's box on its page; drag inside it to move it, a corner to resize it.
 * Only where it sits changes: the deduction and the text stay. Saved at once (PATCH …/marks/{k} with box). */
export async function moveEditor({ eid, q, sel, refresh }) {
  const s = await api.paper(eid, sel.sid), m = s.results?.[q]?.marks?.[sel.k];
  if (!m?.box) { toast('לסימון הזה אין מלבן להזיז.'); return; }
  const n = m.page, pg = s.pages[n - 1], bm = await pageBitmap(eid, s.id, n, pg?.rotate || 0);
  const W = 1000, H = 1000 * bm.height / bm.width, k = bm.width / W, R = 26;   // R: how near a corner counts as the corner
  let box = [...m.box], drag = null;
  const cv = h('canvas', { class: 'ed-page', role: 'img', 'aria-label': `${s.name}, דף ${n}: המלבן של הסימון` });
  cv.width = bm.width; cv.height = bm.height;
  const paint = () => {
    const g = cv.getContext('2d'); g.drawImage(bm, 0, 0);
    g.save(); g.setLineDash([10, 6]); g.lineWidth = 3; g.strokeStyle = '#cf232877'; g.strokeRect(m.box[0] * k, m.box[1] * k, (m.box[2] - m.box[0]) * k, (m.box[3] - m.box[1]) * k); g.restore();
    g.lineWidth = 4; g.strokeStyle = '#cf2328'; g.strokeRect(box[0] * k, box[1] * k, (box[2] - box[0]) * k, (box[3] - box[1]) * k);
    g.fillStyle = '#cf2328'; for (const [x, y] of [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]]) { g.beginPath(); g.arc(x * k, y * k, 9 * k, 0, 7); g.fill(); }
  };
  const at = ev => { const r = cv.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * W, (ev.clientY - r.top) / r.height * H]; };
  cv.addEventListener('pointerdown', ev => {
    const [x, y] = at(ev), near = (a, b) => Math.abs(x - a) < R && Math.abs(y - b) < R;
    const corner = near(box[0], box[1]) ? [0, 1] : near(box[2], box[1]) ? [2, 1] : near(box[0], box[3]) ? [0, 3] : near(box[2], box[3]) ? [2, 3] : null;
    const inside = x > box[0] && x < box[2] && y > box[1] && y < box[3];
    if (!corner && !inside) return;
    drag = { corner, x, y, from: [...box] }; cv.setPointerCapture(ev.pointerId); ev.preventDefault();
  });
  cv.addEventListener('pointermove', ev => {
    if (!drag) return; const [x, y] = at(ev), dx = x - drag.x, dy = y - drag.y, f = drag.from;
    if (drag.corner) { const [cx, cy] = drag.corner; box = [...f]; box[cx] = f[cx] + dx; box[cy] = f[cy] + dy;
      box = [Math.min(box[0], box[2]), Math.min(box[1], box[3]), Math.max(box[0], box[2]), Math.max(box[1], box[3])]; }
    else { const w = f[2] - f[0], hh = f[3] - f[1], x0 = Math.max(0, Math.min(W - w, f[0] + dx)), y0 = Math.max(0, Math.min(H - hh, f[1] + dy)); box = [x0, y0, x0 + w, y0 + hh]; }
    box = box.map(Math.round); paint();
  });
  cv.addEventListener('pointerup', () => { drag = null; });
  const nudge = (dx, dy) => { box = [box[0] + dx, box[1] + dy, box[2] + dx, box[3] + dy]; paint(); };   // the keyboard: arrows move it
  cv.tabIndex = 0; cv.addEventListener('keydown', ev => { const d = ev.shiftKey ? 20 : 5, map = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }; if (map[ev.key]) { ev.preventDefault(); nudge(...map[ev.key]); } });
  paint();
  const side = h('div', { class: 'ed-side' }, h('p', {}, 'גוררים את המלבן למקום הנכון, או פינה כדי לשנות את הגודל. אפשר גם עם החצים במקלדת.'),
    h('p', { class: 'note' }, `ההורדה (−${m.amount ?? sel.amount}%) והטקסט לא משתנים. המקווקו: איפה הוא היה.`),
    h('button', { class: 'linkish', onclick: () => { box = [...m.box]; paint(); } }, 'להחזיר למקום הקודם'));
  dialog(`להזיז או לשנות את המלבן · ${s.name}, דף ${n}`, h('div', { class: 'ed' }, h('div', { class: 'ed-wrap' }, cv), side), [{ label: 'לשמור', primary: true, run: async () => {
    if (box.join() === m.box.join()) { toast('המלבן לא זז.'); return; }
    await api.patchMark(eid, s.id, q, sel.k, { box }, s.version); toast('המלבן הוזז.'); refresh();
  } }, { label: 'ביטול' }]);
}
