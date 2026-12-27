// Builds cloud/shared/grader.cjs: the pure grading logic, copied from app/engine.js.
//
// app/engine.js stays the source of truth while the artifact is live: rule and bug fixes land there on `main`.
// This script copies, it never edits: it splits engine.js into its top-level statements, keeps the `G.*`
// functions listed in KEEP (no canvas, no DOM, no pdf.js / JSZip), adds the helper constants they use, and
// writes them out unchanged. It also copies the unit tests that need no browser, pointed at the copy.
//
//   node cloud/shared/build.mjs          write grader.cjs, rules.md and test/*.js
//   node cloud/shared/build.mjs --check  fail if they differ from what app/ would give (run after merging main)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.join(here, '../../app');
const check = process.argv.includes('--check');

// The pure part of the engine: prompts, positions, marks, decisions, scoring, math text.
const KEEP = ['gradeMore',
  'MP', 'MARGIN', 'fitClaude',
  'topicKinds', 'rulesFor', 'rubricSection', 'iso',
  'understandPrompt', 'mapPrompt', 'scoreBoxPrompt', 'whyPrompt', 'prompt', 'feedbackPrompt', 'pathPrompt', 'compact', 'fixPrompt', 'comparePrompt', 'rereadPrompt',
  'toPage', 'toPixels', 'tidy', 'unmarked', 'markFor', 'normalize', 'reasonOf', 'noReason', 'deductNums', 'circled',
  'applyDecision', 'areasFor', 'marginLines', 'keepHerMarks', 'keepHerDecisions', 'syncMarks', 'renumber', 'partWith',
  'score', 'scheme', 'qPoints', 'trackText', 'grade', 'fmt', 'isMissing', 'heb', 'markLine0', 'markLine', 'short', 'clean',
  'isMath', 'mathParse', 'uniScripts',
];
// Left in the browser (they draw on a canvas or read files there): pdfPages pdfEach jpeg claudeJpeg imagePage
// rotate views docxText snap snapAll mathBox flow drawFlow render summary pdf. The backend gets its own versions
// of the few it needs (views, snap) on an image library; see cloud/PLAN.md.
const BROWSER = /\bdocument\.|getContext\(|pdfjsLib|PDFLib|JSZip|DOMParser|createImageBitmap|toBlob\(/;

const src = fs.readFileSync(path.join(app, 'engine.js'), 'utf8');
const lines = src.split('\n');
const a = lines.findIndex(l => l === 'const G = {};'), b = lines.findIndex(l => l === 'window.Grader = G;');
if (a < 0 || b < 0) throw new Error('engine.js: cannot find "const G = {};" … "window.Grader = G;"');

/* split the body into top-level statements: a statement starts at column 0, and only where the text so far
 * parses (so a line at column 0 inside a prompt's template text never starts one); comments go with what follows */
const parses = t => { try { new Function(t); return true; } catch { return false; } };
const START = /^(G\.[\w$]+\s*=|const |let |var |function |async function )/;
const chunks = [];
let cur = null, comment = [], inComment = false;
for (const line of lines.slice(a + 1, b)) {
  const top = !cur || parses(cur.code.join('\n'));
  if (inComment) { comment.push(line); if (line.includes('*/')) inComment = false; continue; }
  if (top && /^\/\*/.test(line)) { comment.push(line); inComment = !line.includes('*/'); continue; }
  if (top && /^\/\//.test(line)) { comment.push(line); continue; }
  if (top && START.test(line)) { cur = { comment, code: [line] }; comment = []; chunks.push(cur); continue; }
  if (top && comment.length && !line.trim()) { comment.push(line); continue; }
  if (!cur) { comment.push(line); continue; }
  cur.code.push(...comment.splice(0), line);
}
for (const c of chunks) {
  const head = c.code[0];
  let m;
  if ((m = head.match(/^G\.([\w$]+)/))) c.names = ['G.' + m[1]];
  else if ((m = head.match(/^(?:async )?function ([\w$]+)/))) c.names = [m[1]];
  else {   // const a = …, b = …; : the names declared at depth 0 of the first line
    c.names = [...head.replace(/^(const|let|var) /, '').replace(/(\([^()]*\)|\[[^\[\]]*\]|\{[^{}]*\}|'[^']*'|"[^"]*"|`[^`]*`|\/(?:\\.|[^/\n])+\/[a-z]*)/g, '')
      .matchAll(/(?:^|,)\s*([\w$]+)\s*=/g)].map(x => x[1]);
  }
  c.fn = /^(async )?function |^(const|let) [\w$]+ = (async )?(\([^)]*\)|[\w$]+) =>/.test(head);   // a helper function: used only by calling it
  c.text = [...c.comment, ...c.code].join('\n').replace(/\n+$/, '');
  c.body = c.code.join('\n');
}
const byName = new Map(chunks.flatMap(c => c.names.map(n => [n, c])));
const keep = new Set();
const want = name => {
  const c = byName.get(name);
  if (!c) throw new Error(`engine.js has no ${name}`);
  if (keep.has(c)) return;
  keep.add(c);
  for (const [n, d] of byName) {
    if (d === c || keep.has(d)) continue;
    // a word in a prompt's text is not a use: a helper function counts when it is called, a constant when named
    const re = n.startsWith('G.') ? new RegExp(`\\bG\\.${n.slice(2)}\\b`) : new RegExp(`(^|[^\\w$.])${n.replace('$', '\\$')}${d.fn ? '\\s*\\(' : '\\b'}`);
    if (!re.test(c.body)) continue;
    if (n.startsWith('G.') && !KEEP.includes(n.slice(2))) throw new Error(`G.${c.names[0]} uses ${n}, which stays in the browser`);
    want(n);
  }
};
KEEP.forEach(n => want('G.' + n));
const out = chunks.filter(c => keep.has(c));
for (const c of out) if (BROWSER.test(c.body)) throw new Error(`${c.names.join(', ')} touches the browser: ${c.body.match(BROWSER)[0]}`);

const grader = `/* GENERATED by cloud/shared/build.mjs from app/engine.js. Do not edit: change app/engine.js on main, merge,
 * then run \`node cloud/shared/build.mjs\`. ${out.length} statements of ${chunks.length}, unchanged, in their original order.
 * The pure grading logic only: prompts, positions, marks, decisions and scoring. */
'use strict';
const G = {};
${out.map(c => c.text).join('\n')}
module.exports = G;
`;

/* the unit tests that need no browser, pointed at the copy */
const TESTS = ['grade_test.js', 'decisions_test.js', 'marks_rule_test.js', 'reports_test.js', 'rules_for_test.js', 'score_change_test.js'];
const files = { 'grader.cjs': grader, 'rules.md': fs.readFileSync(path.join(app, 'rules.md'), 'utf8') };
for (const t of TESTS) {
  let s = fs.readFileSync(path.join(app, 'test', t), 'utf8');
  s = s.replace(/global\.window = \{\};\s*\neval\(fs\.readFileSync\(path\.join\(__dirname, '\.\.\/engine\.js'\), 'utf8'\)\);/,
    "global.window = { Grader: require('../grader.cjs') };");
  if (!s.includes("require('../grader.cjs')")) throw new Error(`${t}: cannot find the line that loads engine.js`);
  files['test/' + t] = `// GENERATED by cloud/shared/build.mjs from app/test/${t}, loading the shared copy instead of app/engine.js.\n` + s;
}

let stale = [];
for (const [rel, text] of Object.entries(files)) {
  const p = path.join(here, rel);
  const now = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  if (now === text) continue;
  if (check) stale.push(rel); else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); console.log('wrote', rel); }
}
if (check && stale.length) { console.error('out of date with app/: ' + stale.join(', ') + '\nrun: node cloud/shared/build.mjs'); process.exit(1); }
console.log(`${out.length} of ${chunks.length} statements of engine.js: ${out.map(c => c.names.join('/')).join(' ')}`);
