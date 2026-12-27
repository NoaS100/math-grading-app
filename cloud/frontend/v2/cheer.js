// A small moment at the end (the owner, 28.12): a ✓ that draws itself beside the message when a paper is approved or the
// class is graded; confetti for every approved paper, and for the whole class a moment on the whole screen with more confetti. Petrol and warm sand, never red (red is for
// deductions). With "less motion" asked on her computer, no movement: the message, and for the class a still card. Nothing here is announced to a screen reader twice:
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

/** confetti on a canvas that takes no clicks. paper: a short gentle fall from the top. class: the big one, for longer, with
 * two bursts from the bottom corners and a rain after them */
function confetti(big = false) {
  const cv = document.createElement('canvas'); cv.className = 'cheer-sky' + (big ? ' big' : ''); cv.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr; document.body.append(cv);
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const colors = [css('--acc') || '#0e5c63', '#17656c', '#5fb8bf', '#d9b77a', '#efe3c8', ...(big ? ['#f2c94c', '#9ad0d4'] : [])];
  const bit = (x, y, vx, vy, delay = 0) => ({ x, y, vx, vy, delay, w: 5 + Math.random() * 6, h: 8 + Math.random() * 8, a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.25,
    c: colors[Math.floor(Math.random() * colors.length)], round: Math.random() < 0.3 });
  const small = W < 600, bits = [];
  const rain = (n, delay) => { for (let i = 0; i < n; i++) bits.push(bit(Math.random() * W, -20 - Math.random() * H * 0.4, (Math.random() - 0.5) * 1.2, 2 + Math.random() * 2.5, delay)); };
  if (big) {
    for (const [side, delay] of [[0, 0], [1, 0], [0, 900], [1, 900]]) for (let i = 0; i < (small ? 40 : 80); i++) {   // two bursts from each bottom corner
      const ang = (side ? -1 : 1) * (0.35 + Math.random() * 0.55), sp = (small ? 9 : 13) + Math.random() * (small ? 6 : 9);
      bits.push(bit(side ? W + 10 : -10, H + 10, Math.sin(ang) * sp, -Math.cos(ang) * sp * 1.25, delay));
    }
    rain(small ? 60 : 130, 1400);
  } else rain(small ? 46 : 90, 0);
  const t0 = performance.now(), LIFE = big ? 5600 : 2600;
  const frame = now => {
    const el = now - t0, k = el / LIFE; g.clearRect(0, 0, W, H);
    if (k >= 1) { cv.remove(); return; }
    g.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1;                    // fades at the end, it does not fall off the page
    for (const b of bits) {
      if (el < b.delay) continue;
      b.vy += big ? 0.22 : 0; if (big) { b.vx *= 0.985; b.vy = Math.min(b.vy, 3.4); }   // the bursts slow down and drift down like the rain
      b.x += b.vx + Math.sin(el / 400 + b.a) * 0.5; b.y += b.vy; b.a += b.va;
      g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.c;
      if (b.round) { g.beginPath(); g.arc(0, 0, b.w / 2, 0, 7); g.fill(); } else g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.a)) + 2);
      g.restore();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** the whole class approved: a moment on the whole screen, a big ✓ and the words, gone by itself or with a click */
function moment(message, still) {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'cheer-big-tick'); svg.setAttribute('aria-hidden', 'true');
  const c = document.createElementNS(ns, 'circle'); Object.entries({ cx: 12, cy: 12, r: 10.5, class: 'ring' }).forEach(([k, v]) => c.setAttribute(k, v));
  const pth = document.createElementNS(ns, 'path'); pth.setAttribute('d', 'M7 12.5l3.2 3.2L17 8.8'); pth.setAttribute('class', 'mark'); svg.append(c, pth);
  const box = document.createElement('div'); box.className = 'cheer-moment' + (still ? ' still' : ''); box.setAttribute('aria-hidden', 'true');   // the words are the toast
  const card = document.createElement('div'); card.className = 'cm-card';
  const b = document.createElement('b'); b.textContent = 'כל הכיתה אושרה!'; const sm = document.createElement('span'); sm.textContent = message;
  card.append(svg, b, sm); box.append(card); document.body.append(box);
  const go = () => { box.classList.add('out'); setTimeout(() => box.remove(), 400); };
  box.addEventListener('click', go); setTimeout(go, still ? 3500 : 4200);
}

/** kind: 'paper' (one approved), 'graded' (the class is graded), 'class' (the whole class approved) */
export function cheer(kind, message) {
  toast(message);
  if (kind === 'class') moment(message, still());            // a still card when less motion is asked: no movement in it
  if (still()) return;
  if (kind === 'class') { tick(); confetti(true); }
  else if (kind === 'paper') { tick(); confetti(); }          // every paper approved: confetti (her wish, 28.12)
  else tick(true);
}
