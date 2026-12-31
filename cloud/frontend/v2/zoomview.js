/* A picture to zoom into and move around, the way a photo viewer does (the owner, 28.12: "zoom in and out, it looks unprofessional").
   The wheel or a pinch zooms where the pointer is, dragging moves, a double click zooms in there, and the keys + − 0 work too.
   It opens on the place to look at (focus, in the picture's pixels), and never lets the picture slide out of view. */
import { h } from './dom.js';

export function zoomView(pic, focus, label, say = {}) {
  const { here = 'למקום הלא ברור', all = 'כל הקטע', extra = [] } = say;
  const vp = h('div', { class: 'zv', tabindex: '0', role: 'img', 'aria-label': label });
  const pct = h('output', { class: 'zv-pct', 'aria-live': 'polite' }, '100%');
  const W = pic.width, H = pic.height;
  let s = 1, tx = 0, ty = 0, fit = 1, max = 4;
  pic.classList.add('zv-pic'); vp.append(pic);

  const size = () => ({ w: vp.clientWidth, h: vp.clientHeight });
  const clamp = () => { const { w, h: hh } = size(), iw = W * s, ih = H * s;
    tx = iw <= w ? (w - iw) / 2 : Math.min(0, Math.max(w - iw, tx));
    ty = ih <= hh ? (hh - ih) / 2 : Math.min(0, Math.max(hh - ih, ty)); };
  const draw = (smooth) => { clamp(); vp.classList.toggle('zv-smooth', !!smooth);
    pic.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`; pct.value = `${Math.round(s / fit * 100)}%`;
    minus.disabled = s <= fit + 1e-6; plus.disabled = s >= max - 1e-6; vp.classList.toggle('zv-can-move', s > fit + 1e-6); };
  /* zoom to v, keeping the picture's point under (px, py) of the view where it is */
  const zoomAt = (v, px, py, smooth) => { const n = Math.max(fit, Math.min(max, v)), k = n / s;
    tx = px - (px - tx) * k; ty = py - (py - ty) * k; s = n; draw(smooth); };
  const mid = () => { const { w, h: hh } = size(); return [w / 2, hh / 2]; };
  const step = (dir) => zoomAt(s * (dir > 0 ? 1.4 : 1 / 1.4), ...mid(), true);
  const toFit = () => { s = fit; draw(true); };
  const toFocus = (smooth) => { const { w, h: hh } = size(); if (!focus) return toFit();
    const [x0, y0, x1, y1] = focus, fw = Math.max(1, x1 - x0), fh = Math.max(1, y1 - y0);
    s = Math.max(fit, Math.min(max, Math.min(w * 0.4 / fw, hh * 0.3 / fh)));
    tx = w / 2 - (x0 + fw / 2) * s; ty = hh / 2 - (y0 + fh / 2) * s; draw(smooth); };
  const layout = () => { const { w, h: hh } = size(); if (!w || !hh) return false;
    fit = Math.min(w / W, hh / H, 1.5); max = Math.max(fit * 8, 3); return true; };

  const minus = h('button', { type: 'button', class: 'zv-b', 'aria-label': 'להקטין', title: 'להקטין (−)', onclick: () => step(-1) }, '−');
  const plus = h('button', { type: 'button', class: 'zv-b', 'aria-label': 'להגדיל', title: 'להגדיל (+)', onclick: () => step(1) }, '+');
  const bar = h('div', { class: 'zv-bar' },
    h('div', { class: 'zv-seg', role: 'group', 'aria-label': 'הגדלה' }, plus, pct, minus),
    h('button', { type: 'button', class: 'zv-t', onclick: () => toFocus(true), hidden: !focus }, here),
    h('button', { type: 'button', class: 'zv-t', title: '0', onclick: toFit }, all),
    ...extra, h('span', { class: 'zv-hint' }, 'גלגלת או צביטה להגדלה · גרירה להזזה'));

  /* the wheel: a trackpad pinch comes as ctrl+wheel; both zoom where the pointer is */
  vp.addEventListener('wheel', e => { e.preventDefault(); const r = vp.getBoundingClientRect();
    zoomAt(s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX - r.left, e.clientY - r.top, false); }, { passive: false });
  vp.addEventListener('dblclick', e => { const r = vp.getBoundingClientRect(); zoomAt(s * 2, e.clientX - r.left, e.clientY - r.top, true); });
  vp.addEventListener('keydown', e => {
    if (e.key === '+' || e.key === '=') { step(1); e.preventDefault(); }
    else if (e.key === '-' || e.key === '_') { step(-1); e.preventDefault(); }
    else if (e.key === '0') { toFit(); e.preventDefault(); }
    else if (/^Arrow/.test(e.key)) { const d = 60; tx += e.key === 'ArrowLeft' ? d : e.key === 'ArrowRight' ? -d : 0; ty += e.key === 'ArrowUp' ? d : e.key === 'ArrowDown' ? -d : 0; draw(true); e.preventDefault(); } });
  /* dragging with one finger or the mouse; two fingers pinch */
  const pts = new Map(); let last = null;
  vp.addEventListener('pointerdown', e => { vp.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = null; vp.classList.add('zv-drag'); });
  vp.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { tx += e.clientX - prev[0]; ty += e.clientY - prev[1]; draw(false); return; }
    const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = vp.getBoundingClientRect();
    if (last) zoomAt(s * d / last, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top, false); last = d; });
  const up = e => { pts.delete(e.pointerId); last = null; if (!pts.size) vp.classList.remove('zv-drag'); };
  vp.addEventListener('pointerup', up); vp.addEventListener('pointercancel', up);

  /* it is measured once it is on screen, and again when the window changes */
  let ready = false;
  new ResizeObserver(() => { if (!layout()) return; if (!ready) { ready = true; toFocus(false); } else { s = Math.max(fit, Math.min(max, s)); draw(false); } }).observe(vp);

  return h('div', { class: 'zv-box' }, bar, vp);
}
