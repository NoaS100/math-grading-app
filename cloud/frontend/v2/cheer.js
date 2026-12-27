// A small moment at the end (the owner, 28.12): a ✓ that draws itself beside the message when a paper is approved or the
// class is graded, and gentle confetti when the whole class is approved. Petrol and warm sand, never red (red is for
// deductions). With "less motion" asked on her computer, only the message. Nothing here is announced to a screen reader twice:
// the message is the toast (role=status); the drawing is aria-hidden.
import { toast } from './dom.js';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

/** the ✓ that draws itself, in the toast (paper, graded); dots: a few petrol dots around it (graded) */
function tick(dots = false) {
  const t = document.getElementById('toast'); if (!t) return;
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'cheer-tick' + (dots ? ' dots' : '')); svg.setAttribute('aria-hidden', 'true');
  const c = document.createElementNS(ns, 'circle'); Object.entries({ cx: 12, cy: 12, r: 10.5, class: 'ring' }).forEach(([k, v]) => c.setAttribute(k, v));
  const p = document.createElementNS(ns, 'path'); p.setAttribute('d', 'M7 12.5l3.2 3.2L17 8.8'); p.setAttribute('class', 'mark');
  svg.append(c, p);
  if (dots) for (const [x, y, k] of [[-3, 3, 'a'], [27, 5, 'b'], [25, 23, 'c'], [-2, 21, 'b']]) {
    const d = document.createElementNS(ns, 'circle'); Object.entries({ cx: x, cy: y, r: 1.8, class: 'dot ' + k }).forEach(([n, v]) => d.setAttribute(n, v)); svg.append(d);
  }
  t.prepend(svg);
}

/** gentle confetti from the top, for about two seconds, on a canvas that takes no clicks */
function confetti() {
  const cv = document.createElement('canvas'); cv.className = 'cheer-sky'; cv.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr; document.body.append(cv);
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const colors = [css('--acc') || '#0e5c63', css('--tools-bg') || '#17656c', '#5fb8bf', '#d9b77a', '#efe3c8'];
  const n = W < 600 ? 46 : 90;
  const bits = Array.from({ length: n }, () => ({
    x: Math.random() * W, y: -20 - Math.random() * H * 0.4, w: 5 + Math.random() * 6, h: 8 + Math.random() * 8,
    vx: (Math.random() - 0.5) * 1.2, vy: 2 + Math.random() * 2.5, a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.2,
    c: colors[Math.floor(Math.random() * colors.length)], round: Math.random() < 0.3,
  }));
  const t0 = performance.now(), LIFE = 2600;
  const frame = now => {
    const k = (now - t0) / LIFE; g.clearRect(0, 0, W, H);
    if (k >= 1) { cv.remove(); return; }
    g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;                    // fades at the end, it does not fall off the page
    for (const b of bits) {
      b.x += b.vx + Math.sin((now - t0) / 400 + b.a) * 0.5; b.y += b.vy; b.a += b.va;
      g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.c;
      if (b.round) { g.beginPath(); g.arc(0, 0, b.w / 2, 0, 7); g.fill(); } else g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.a)) + 2);
      g.restore();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** kind: 'paper' (one approved), 'graded' (the class is graded), 'class' (the whole class approved) */
export function cheer(kind, message) {
  toast(message);
  if (still()) return;
  if (kind === 'class') { tick(); confetti(); } else tick(kind === 'graded');
}
