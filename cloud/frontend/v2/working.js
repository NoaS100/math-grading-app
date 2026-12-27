// "What is happening now" while the server works (the owner, 28.12): not too much, but enough to see what is being done and
// that it moves. The steps with the one now in bold, a bar whose sheen runs on through the redraws (its place in the loop
// comes from the clock, so a redraw every 1.5 s does not restart it), one short line on the step that changes every few
// seconds, and how long it has been. The words are impersonal, as everywhere ("נקרא", "נבדק"). With less motion: no sheen.
import { h } from './dom.js';

const EVERY = 6000, LOOP = 1800;                 // a new line every 6 s; the sheen crosses the bar in 1.8 s
export const clock = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/**
 * steps: [[key, title, [lines…]]], at: the step now (its index), since: when the work began (ms), usual: "דקה או שתיים".
 * failed: the work stopped; nothing moves.
 */
export function working({ steps, at, since, usual, failed = false, slowAfter = 3 * 60e3 }) {
  const now = Date.now(), took = since ? now - since : 0;
  const lines = steps[at]?.[2] || [];
  const line = lines.length ? lines[Math.floor(took / EVERY) % lines.length] : '';
  const done = Math.round(at / steps.length * 100), part = Math.round(100 / steps.length);
  const bar = h('div', { class: 'wbar' + (failed ? ' stopped' : ''), role: 'progressbar', 'aria-label': `שלב ${at + 1} מתוך ${steps.length}`, 'aria-valuemin': 0, 'aria-valuemax': steps.length, 'aria-valuenow': at },
    h('i', { class: 'done', style: `width:${done}%` }),
    failed ? null : h('i', { class: 'now', style: `inset-inline-start:${done}%;width:${part}%` }, h('b', { style: `animation-delay:-${now % LOOP}ms` })));
  return h('div', { class: 'reading working' }, bar,
    h('ol', {}, steps.map(([, t], i) => h('li', { class: i < at ? 'dn' : i === at && !failed ? 'on' : null }, h('i', {}, i < at ? '✓' : i + 1), t))),
    failed ? null : h('p', { class: 'wnow' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('b', {}, 'עכשיו: '), line || steps[at]?.[1] || ''),
    failed || !since ? null : h('p', { class: 'wtime' }, `עבר ${clock(took)}`, usual ? ` · בדרך כלל ${usual}` : '',
      took > slowAfter ? h('span', { class: 'slow' }, '. לוקח קצת יותר מהרגיל, וזה עדיין עובד.') : ''));
}
