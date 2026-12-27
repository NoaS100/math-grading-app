// Small helpers shared by the new screens. Text always goes in as text (never as markup).
import { api, ApiError } from './api.js';
/* nothing empty is ever written on a screen: a value that is not there (null, undefined, false) is left out wherever
 * elements are put in place, as h() does. Without this, a missing part of a screen showed as the word "null" (her report) */
for (const proto of [Element.prototype, DocumentFragment.prototype]) for (const k of ['append', 'prepend', 'replaceChildren', 'replaceWith', 'before', 'after']) {
  const was = proto[k]; if (!was || was.__keep) continue;
  const f = function (...xs) { return was.apply(this, xs.flat(9).filter(x => x != null && x !== false)); }; f.__keep = true; proto[k] = f;
}
/* ------------------------------------------------------------ small helpers */
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
export const pc = n => h('bdi', { dir: 'ltr' }, `${Math.round(n * 10) / 10}%`);
let tt;
export const toast = m => { const t = document.getElementById('toast'); t.textContent = m;   // text only: a ✓ from cheer.js is added after
  t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 4000); };
export const errText = e => e instanceof ApiError
  ? e.code === 'cost_cap' ? 'הגעת לתקרת העלות של החודש, ולכן שום דבר חדש לא נשלח לבדיקה. את התקרה קובעים בהגדרות השרת.'
  : e.code === 'rate_limited' ? (e.status === 429 && /tries/.test(e.message) ? 'יותר מדי ניסיונות. אפשר לנסות שוב בעוד עשר דקות.' : 'רגע, יותר מדי בקשות בבת אחת. אפשר לנסות שוב בעוד דקה.')
  : ({ 401: 'צריך להתחבר שוב.', 404: 'לא נמצא. אולי זה כבר השתנה: כדאי לרענן.', 409: 'המבחן השתנה בינתיים. כדאי לרענן.' }[e.status] || 'משהו השתבש. אפשר לנסות שוב.')
  : 'אין חיבור לשרת. כדאי לבדוק את האינטרנט.';

/* the page images, each read once */
const bitmaps = new Map();
export async function pageBitmap(eid, sid, n, rotate = 0) {
  const k = `${sid}/${n}/${rotate}`;
  if (!bitmaps.has(k)) bitmaps.set(k, api.page(eid, sid, n).then(b => createImageBitmap(b)).then(bm => turned(bm, rotate)).catch(e => { bitmaps.delete(k); throw e; }));
  return bitmaps.get(k);
}
/** the page as she sees it: turned by its rotate (the boxes are in the turned page's units) */
function turned(bm, r) {
  r = ((r % 360) + 360) % 360; if (!r) return bm;
  const c = document.createElement('canvas'), side = r === 90 || r === 270;
  c.width = side ? bm.height : bm.width; c.height = side ? bm.width : bm.height;
  const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(r * Math.PI / 180); g.drawImage(bm, -bm.width / 2, -bm.height / 2);
  return c;
}
export const forget = sid => { for (const k of [...bitmaps.keys()]) if (k.startsWith(sid + '/')) bitmaps.delete(k); };

/** a modal dialog: title, the body, and buttons [{ label, primary, run }] (run returns false to keep it open) */
export function dialog(title, body, actions = [{ label: 'סגירה' }]) {
  const d = h('dialog', { class: 'dlg', 'aria-label': title });
  const close = () => { d.close(); d.remove(); };
  d.append(h('h2', {}, title), h('div', { class: 'dlg-body' }, body),
    h('div', { class: 'go' }, actions.map(a => h('button', { class: a.primary ? 'ink' : 'ghost', onclick: async ev => {
      const b = ev.currentTarget; b.disabled = true;
      try { if (!a.run || (await a.run()) !== false) close(); } catch (e) { toast(errText(e)); } finally { b.disabled = false; }
    } }, a.label))));
  d.addEventListener('cancel', ev => { ev.preventDefault(); close(); });
  document.body.append(d); d.showModal();
  return d;
}

/** a count in words her way: 1 → the singular form, else the number and the plural */
export const count = (n, one, many) => n === 1 ? one : `${n} ${many}`;
