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

/* KaTeX (vendor/katex, served from /lib/): the math set the way TeX sets it (the owner, 31.12: "the spacing and the slant look
   odd"): letters in math italic, digits and signs upright, the right space around = and +, a power raised by its own metrics.
   The run is still parsed by G.mathParse, so the math reads exactly as on the corrected paper; only the setting is TeX's. */
const SUPS = { '²': '2', '³': '3', '⁰': '0', '¹': '1', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', 'ⁿ': 'n', '⁺': '+', '⁻': '-' };
const SUBS = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', 'ₙ': 'n', 'ₘ': 'm', '₊': '+', '₋': '-' };
const SIGN = { '·': '\\cdot ', '*': '\\cdot ', '×': '\\times ', '÷': '\\div ', '−': '-', '–': '-', '≤': '\\le ', '≥': '\\ge ', '≠': '\\ne ', '≈': '\\approx ',
  '→': '\\to ', '⇒': '\\Rightarrow ', '⇔': '\\Leftrightarrow ', '±': '\\pm ', '∓': '\\mp ', '∞': '\\infty ', 'π': '\\pi ', 'α': '\\alpha ', 'β': '\\beta ',
  'γ': '\\gamma ', 'δ': '\\delta ', 'θ': '\\theta ', 'λ': '\\lambda ', 'μ': '\\mu ', 'σ': '\\sigma ', 'φ': '\\varphi ', 'ω': '\\omega ', 'Δ': '\\Delta ',
  '°': '^\\circ ', '∢': '\\measuredangle ', '∠': '\\angle ', '△': '\\triangle ', '⊥': '\\perp ', '∥': '\\parallel ', '∈': '\\in ', '∉': '\\notin ',
  '∩': '\\cap ', '∪': '\\cup ', '⊂': '\\subset ', '∅': '\\emptyset ', '≡': '\\equiv ', '∼': '\\sim ', '≅': '\\cong ', '′': "'", '″': "''",
  '{': '\\{', '}': '\\}', '\\': '\\backslash ', '#': '\\#', '$': '\\$', '%': '\\%', '&': '\\&', '~': '\\sim ', '<': '<', '>': '>', '|': '|' };
const FN = /^(sin|cos|tan|cot|ln|log|lim|exp|max|min|arcsin|arccos|arctan)$/;
/** plain characters → TeX: signs by name, Unicode powers as powers, the rest as it is */
function texChars(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (SUPS[c]) { let g = ''; while (SUPS[s[i]]) g += SUPS[s[i++]]; i--; out += `^{${g}}`; continue; }
    if (SUBS[c]) { let g = ''; while (SUBS[s[i]]) g += SUBS[s[i++]]; i--; out += `_{${g}}`; continue; }
    if (c === "'" ) { out += "'"; continue; }
    out += SIGN[c] ?? (/[A-Za-z0-9.,;:!?()[\]=+\-/ ]/.test(c) ? c : `\\text{${c}}`);
  }
  return out;
}
const g = x => `{${x}}`;
function texRow(items) {
  const out = [], xs = items || [];
  for (let i = 0; i < xs.length; i++) {
    const n = xs[i];
    if (n.t === 'tx' && /^[∛∜]$/.test(n.s) && xs[i + 1]) { const r = xs[++i]; out.push(`\\sqrt[${n.s === '∛' ? 3 : 4}]${g(r.t === 'par' ? texRow(r.row) : texNode(r))}`); }
    else out.push(texNode(n));
  }
  return out.join('');
}
function texNode(n) {
  switch (n.t) {
    case 'tx': return FN.test(n.s) ? `\\${n.s} ` : texChars(n.s);
    case 'par': { const tall = JSON.stringify(n.row).match(/"t":"(frac|sqrt|int)"/);    // tall parentheses only around something tall: f′(x), not f′ (x)
      return tall ? `\\left(${texRow(n.row)}\\right)` : `(${texRow(n.row)})`; }
    case 'sqrt': return `\\sqrt${g(texRow(n.row))}`;
    case 'frac': return `\\frac${g(texRow(n.num))}${g(texRow(n.den))}`;
    // "A/(B)^4": the power belongs to the denominator, as a teacher means it (G.mathParse hangs it on the whole fraction)
    case 'sup': if (n.base.t === 'frac') return `\\frac${g(texRow(n.base.num))}${g(`${g(texNode({ t: 'par', row: n.base.den }))}^${g(texRow(n.a))}`)}`;
      return `${g(texNode(n.base))}^${g(texRow(n.a))}`;
    case 'sub': return `${g(texNode(n.base))}_${g(texRow(n.a))}`;
    case 'ss': return `${g(texNode(n.base))}_${g(texRow(n.sub))}^${g(texRow(n.sup))}`;
    case 'int': return `\\int${n.lo ? `_${g(texRow(n.lo))}` : ''}${n.hi ? `^${g(texRow(n.hi))}` : ''}`;
    default: return texChars(n.s || '');
  }
}
/** a run of math as TeX (exported for the tests) */
export function toTex(G, s) {
  const src = String(s).replace(/<=/g, '≤').replace(/>=/g, '≥').replace(/!=/g, '≠').replace(/->/g, '→');
  if (G?.mathParse && /[/^_√∛∜∫(]/.test(src)) { try { return texRow(G.mathParse(src)); } catch { /* as plain signs */ } }
  return src.split(/(\b(?:sin|cos|tan|cot|ln|log|lim|exp|max|min)\b)/).map(p => FN.test(p) ? `\\${p} ` : texChars(p)).join('');
}

/** one run of math: set by KaTeX when it is here; else the older HTML setting */
export function mathRun(G, s) {
  const kx = globalThis.katex;
  if (kx) {
    const el = h('bdi', { class: 'mx kx', dir: 'ltr' });
    try { el.innerHTML = kx.renderToString(toTex(G, s), { throwOnError: false, output: 'htmlAndMathml', strict: 'ignore' }); return el; } catch { /* the older setting */ }
  }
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
    // (letters only before the joiner: the maqaf ־ is in the Hebrew block too, and "מ־-m/2" keeps its minus in the math)
    const jm = w.match(/^([\u05D0-\u05EA\u05F0-\u05F2]+[\u05BE-]?)([^\u0590-\u05FF]+)$/);
    if (jm && MATHY.test(jm[2]) && (/[/^_√∛=+()\d−-]/.test(jm[2]) || /^[A-Za-z]{1,2}['′]?$/.test(jm[2]))) { flush(); out.push(jm[1]); w = jm[2]; }
    if (w && !HEB.test(w) && (MATHY.test(w) || (run.length && /^[,;:]+$/.test(w)))) run.push(w);   // a comma between two parts of the math stays in it
    else { flush(); out.push(w); }
  }
  flush();
  return out;
}
