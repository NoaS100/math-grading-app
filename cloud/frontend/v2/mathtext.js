// Text with math in it, the way a teacher writes it: the Hebrew as it is, and each run of math set as math (the owner, 28.12:
// "the question did not look like math"). The math is parsed by the artifact's own G.mathParse (app/engine.js), the parser
// that draws math on the corrected papers, and set here in HTML: a fraction stacked, a power raised, a root with its sign.
// Text always goes in as text.
import { h } from './dom.js';

const HEB = /[\u0590-\u05FF]/;
const MATHY = /[=+\-−*/^_√∫<>≤≥≠()\d]|[a-zA-Z]/;
const NICE = s => s.replace(/\*/g, '·').replace(/<=/g, '≤').replace(/>=/g, '≥').replace(/!=/g, '≠').replace(/->/g, '→').replace(/-/g, '−');

/** one parsed row (G.mathParse) as HTML */
function row(items) {
  const out = [], xs = items || [];
  for (let i = 0; i < xs.length; i++) {
    const n = xs[i];
    if (n.t === 'tx' && /^[∛∜]$/.test(n.s) && xs[i + 1]) {          // ∛m, ∛(x+1): the root with its small index, not "3√"
      const r = xs[++i];
      out.push(h('span', { class: 'msq' }, h('sup', { class: 'ix' }, n.s === '∛' ? '3' : '4'), h('span', { class: 'sg', 'aria-hidden': 'true' }, '√'), h('span', { class: 'rd' }, ...(r.t === 'par' ? row(r.row) : [node(r)]))));
    } else out.push(node(n));
  }
  return out;
}
function node(n) {
  switch (n.t) {
    case 'tx': return n.it ? h('i', {}, n.s) : NICE(n.s);
    case 'par': return h('span', { class: 'mp' }, '(', ...row(n.row), ')');
    case 'sqrt': return h('span', { class: 'msq' }, h('span', { class: 'sg', 'aria-hidden': 'true' }, '√'), h('span', { class: 'rd' }, ...row(n.row)));
    case 'frac': return h('span', { class: 'mf' }, h('span', { class: 'nu' }, ...row(n.num)), h('span', { class: 'de' }, ...row(n.den)));
    case 'sup': return h('span', {}, node(n.base), h('sup', {}, ...row(n.a)));
    case 'sub': return h('span', {}, node(n.base), h('sub', {}, ...row(n.a)));
    case 'ss': return h('span', {}, node(n.base), h('span', { class: 'mss' }, h('sup', {}, ...row(n.sup)), h('sub', {}, ...row(n.sub))));
    case 'int': return h('span', { class: 'mint' }, '∫', n.hi ? h('sup', {}, ...row(n.hi)) : null, n.lo ? h('sub', {}, ...row(n.lo)) : null);
    default: return n.s || '';
  }
}

/** one run of math: parsed and set when it has fractions, powers or roots; else only its signs made nice */
export function mathRun(G, s) {
  const deep = /[/^_√∛∜∫]/.test(s) && G?.mathParse;
  let kids;
  try { kids = deep ? row(G.mathParse(s)) : [NICE(s)]; } catch { kids = [NICE(s)]; }
  return h('bdi', { class: 'mx', dir: 'ltr' }, ...kids);
}

/** text with math in it → nodes: words without Hebrew that look like math are joined into runs and set as math */
export function richText(G, text) {
  const out = [], words = String(text ?? '').split(/(\s+)/);
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const all = run.join(''), lead = all.match(/^\s*/)[0], trail = all.match(/\s*$/)[0];   // the spaces around the math stay outside it
    let s = all.trim(), tail = '';
    const m = s.match(/[,.;:]+$/); if (m && !/\d[.,]$/.test(s)) { tail = m[0]; s = s.slice(0, -m[0].length); }
    out.push(lead, mathRun(G, s), tail + trail); run = [];
  };
  for (let w of words) {
    if (/^\s+$/.test(w)) { if (run.length) run.push(w); else out.push(w); continue; }
    // math joined to a Hebrew word, "ב־(AB+OC)/2", "ש-x^2": the Hebrew stays text and the rest is math (else it reads backwards)
    const jm = w.match(/^([\u0590-\u05FF]+[־-]?)([^\u0590-\u05FF]+)$/);
    if (jm && MATHY.test(jm[2]) && /[/^_√∛=+()\d]/.test(jm[2])) { flush(); out.push(jm[1]); w = jm[2]; }
    if (w && !HEB.test(w) && (MATHY.test(w) || (run.length && /^[,;:]+$/.test(w)))) run.push(w);   // a comma between two parts of the math stays in it
    else { flush(); out.push(w); }
  }
  flush();
  return out;
}
