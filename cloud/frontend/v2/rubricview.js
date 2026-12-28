// A question's rubric, part by part (the owner, 28.12): what each part is about at a glance (the final answer, the steps and
// their points), the expected mistakes and deductions folded away, and "לא נכון?" beside each part for a fix in her words.
// The rubric is the teacher's own text (G.rubricSection of it); a Word table arrives as "| a | b |" lines (G.docxText).
// Parsed loosely: what cannot be read as parts is shown as it is, folded, never lost.
import { h } from './dom.js';
import { richText } from './mathtext.js';

const PART = /^\s*סעיף\s+([^\s():]+)\s*(?:\(\s*(\d+(?:\.\d+)?)\s*%\s*\)|[-–:]\s*(\d+(?:\.\d+)?)\s*%)?/;
const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());

/** the section of one question → { intro, parts: [{ part, weight, final, rows: [{ sub, step, pts, errs }], other }] } */
export function parseSection(sec) {
  const out = { intro: [], parts: [] };
  let cur = null, cols = null;
  for (const raw of String(sec || '').split('\n')) {
    const l = raw.trim(); if (!l) continue;
    let m = l.match(PART);
    if (m && !l.startsWith('|')) { cur = { part: m[1], weight: +(m[2] || m[3]) || null, final: '', rows: [], other: [] }; out.parts.push(cur); cols = null; continue; }
    if (/^שאלה\s+\d+/.test(l) && !cur) continue;                      // the question's own title
    if (l.startsWith('|')) {
      const c = cells(l);
      if (c.every(x => /^:?-{2,}:?$/.test(x) || !x)) continue;          // a markdown rule line
      if (c.some(x => /שלב|ניקוד/.test(x)) && c.some(x => /סעיף|שגיא|הורד/.test(x))) {   // the header: which column is which
        cols = { sub: c.findIndex(x => /סעיף/.test(x)), step: c.findIndex(x => /שלב|מה/.test(x)), pts: c.findIndex(x => /ניקוד|נק/.test(x)), errs: c.findIndex(x => /שגיא|הורד/.test(x)) };
        continue;
      }
      const k = cols || { sub: 0, step: 1, pts: 2, errs: 3 }, at = i => (i >= 0 ? c[i] : '') || '';
      const row = { sub: at(k.sub), step: at(k.step), pts: at(k.pts), errs: at(k.errs) };
      if (!cur) { cur = { part: '', weight: null, final: '', rows: [], other: [] }; out.parts.push(cur); }
      cur.rows.push(row); continue;
    }
    m = l.match(/^תשובה סופית\s*:?\s*(.*)$/);
    if (m && cur) { cur.final = m[1]; continue; }
    (cur ? cur.other : out.intro).push(l);
  }
  return out;
}

/** "a: 3%. b: 2%" → the separate cases, each with its deduction when it has one */
const cases = t => String(t || '').split(/(?<=%)\s*[.;]\s+|\s*;\s*/).map(x => x.trim().replace(/\.$/, '')).filter(Boolean);
const pill = t => t ? h('span', { class: 'pts' }, t.replace(/\s+/g, '')) : null;

/**
 * the cards: one per part, from the rubric when it can be read, else from what was understood (q.parts).
 * fixes: { [part]: text }; onFix(part, text|null) saves one.
 */
export function partCards({ G, q, sec, fixes = {}, onFix = null, only = null }) {
  const p = parseSection(sec), weights = Object.fromEntries((q.parts || []).map(x => [String(x.part), +x.weight || 0]));
  const norm = s => String(s || '').replace(/[()\s.]/g, '');
  let parts = p.parts.filter(x => x.part || x.rows.length);
  if (!parts.length) parts = (q.parts || []).map(x => ({ part: String(x.part), weight: +x.weight || null, final: '', rows: [], other: [] }));
  const raw = !p.parts.length && sec ? h('details', { class: 'rawrub' }, h('summary', {}, 'המחוון לשאלה הזו, כמו שהוא'), h('div', { class: 'rubtext' }, sec)) : null;
  const card = x => {
    const w = weights[x.part] ?? Object.entries(weights).find(([k]) => norm(k) === norm(x.part))?.[1] ?? x.weight;
    // the same case written twice in the rubric (or by two steps, or once without spaces) shows once: compared without spaces,
    // punctuation or the part it is in (the Chrome pass: question 7, each line three times)
    const seen = new Set(), key = s => String(s || '').replace(/[\s.,:;()\-–־"'״׳]/g, ''), once = k => !!k && !seen.has(k) && !!seen.add(k);
    x.rows = x.rows.filter(r => once('row|' + key(r.step) + '|' + key(r.sub)));   // a step written twice: once
    const errs = x.rows.flatMap(r => cases(r.errs).map(e => [r.sub, e])).filter(([, e]) => once(key(e))),
      other = x.other.filter(o => once(key(o)));
    const fixBox = h('textarea', { rows: 2, 'aria-label': `מה לא נכון בסעיף ${x.part}`, placeholder: `מה צריך להיות בסעיף ${x.part}? למשל: התשובה הסופית היא 12, או: על שרטוט בלי חישוב 5%` });
    const edit = h('div', { class: 'pfix-edit', hidden: true }, fixBox, h('div', { class: 'go' },
      h('button', { class: 'ink small', type: 'button', onclick: () => { const t = fixBox.value.trim(); if (!t) { fixBox.focus(); return; } onFix(x.part, t); } }, 'לשמור'),
      h('button', { class: 'ghost keep small', type: 'button', onclick: () => { edit.hidden = true; btn.hidden = false; } }, 'ביטול')));
    const open = () => { edit.hidden = false; btn.hidden = true; fixBox.value = fixes[x.part] || ''; fixBox.focus(); };
    const btn = onFix ? h('button', { class: 'pfix', type: 'button', onclick: open, 'aria-label': `סעיף ${x.part}: משהו לא נכון` }, '✎ לא נכון?') : null;
    return h('section', { class: 'pc' + (fixes[x.part] ? ' fixed' : '') },
      h('header', {}, h('b', {}, x.part ? `סעיף ${x.part}` : 'הסעיפים'), w ? h('span', { class: 'w' }, `${Math.round(w * 10) / 10}%`) : null, btn),
      fixes[x.part] ? h('p', { class: 'pfixed' }, h('b', {}, 'התיקון שלך: '), fixes[x.part], ' ', h('button', { class: 'linkish', type: 'button', onclick: open }, 'לשנות'), ' · ',
        h('button', { class: 'linkish', type: 'button', onclick: () => onFix(x.part, null) }, 'לבטל')) : null,
      onFix ? edit : null,
      x.final ? h('p', { class: 'final' }, h('span', { class: 'k' }, 'תשובה סופית'), h('span', { class: 'v' }, ...richText(G, x.final))) : null,
      x.rows.length ? h('ol', { class: 'psteps' }, x.rows.map(r => h('li', {}, r.sub ? h('span', { class: 'sub' }, r.sub) : null, h('span', { class: 'rv-step' }, ...richText(G, r.step)), pill(r.pts)))) : null,
      errs.length || other.length ? h('details', { class: 'cases' }, h('summary', {}, `שגיאות צפויות והורדות · ${errs.length + other.length}`),
        h('ul', {}, errs.map(([s, e]) => h('li', {}, s ? h('span', { class: 'sub' }, s) : null, ...richText(G, e))), other.map(o => h('li', {}, ...richText(G, o))))) : null);
  };
  if (only) { const hit = parts.filter(x => norm(x.part) && (norm(x.part) === norm(only) || norm(only).startsWith(norm(x.part)))); if (hit.length) parts = hit; }   // a question about one part: that part
  return [only ? null : p.intro.length ? h('p', { class: 'rubintro' }, ...richText(G, p.intro.join(' '))) : null, ...parts.map(card), only ? null : raw].filter(Boolean);
}

/** the question as the students got it, its parts on lines of their own, the math set as math */
export function statementLines(G, text) {
  return String(text || '').replace(/\s+(?=(?:[א-ת]\s?\(\d\)|[א-ת]\.|\(\d\))\s)/g, '\n').split('\n').filter(Boolean)
    .map(l => h('p', { class: /^\s*(?:[א-ת]\s?\(\d\)|[א-ת]\.|\(\d\))\s/.test(l) ? 'pl' : null }, ...richText(G, l)));
}
