#!/usr/bin/env node
/* The sorting check: must pass before any change to how בודקת sorts pages goes in (see CLAUDE.md).
 *
 * It sends the pages of messy test papers through the app's own sorting code (G.mapPrompt, G.mapSplit,
 * G.mapCarry from app/engine.js, the same batches as app/run.js), one call at a time, and scores the answers
 * against labels. The sorter is a Claude that does not know the labels: a fresh one for every call, because a
 * call of the app sees only its own pages and what the earlier calls said.
 *
 *   node eval/messy_check.js next   <version> <case>          the next call: its prompt file and its images (or "done")
 *   node eval/messy_check.js answer <version> <case> <json>   store the sorter's answer to that call
 *   node eval/messy_check.js report                           score everything; writes eval/messy/last_check.json
 *   node eval/messy_check.js gate                             for the pre-commit hook: the check is fresh and passed
 *   node eval/messy_check.js reset  <version> [case]          forget the answers, to run again
 *
 * <version>: "app" = the sorting in the working tree now; "337500a" = the sorting live until this check (old prompt,
 * batches of n, no carry). <case>: "messy" (eval/messy, invented, in git) or a folder in private/eval/real with
 * p-01.jpg ... and labels.json (real papers: never in git). */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..'), MS = require('./score.js');
const PER_CALL = 4;    // the image limit of the plan בודקת runs on (limits().images.maxCount), as measured on her runs
const PASS = { messy: 1, real: 0.9 };   // share of pages sorted right that each case must reach
const WORK = path.join(ROOT, 'private/eval/check');

function engine(src) { const w = {}; new Function('window', 'document', src)(w, undefined); return w.Grader; }
const appSrc = () => fs.readFileSync(path.join(ROOT, 'app/engine.js'), 'utf8');
function version(v) {
  if (v === 'app') { const G = engine(appSrc()); return { prompt: G.mapPrompt, split: G.mapSplit, carry: G.mapCarry, pages: G.mapPages }; }
  const s = execFileSync('git', ['-C', ROOT, 'show', `${v}:app/engine.js`], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const G = engine(s), old = (t, n) => { const o = []; for (let i = 0; i < t; i += n) o.push(Array.from({ length: Math.min(n, t - i) }, (_, j) => i + j + 1)); return o; };
  return { prompt: G.mapPrompt, split: G.mapSplit || old, carry: G.mapCarry || (() => ''), pages: G.mapPages || (m => m) };
}
/* what the sorting code is: the check is fresh only for this exact code */
function sortingHash() {
  const e = appSrc(), r = fs.readFileSync(path.join(ROOT, 'app/run.js'), 'utf8');
  const cut = (s, a, b) => { const i = s.indexOf(a); return i < 0 ? '' : s.slice(i, s.indexOf(b, i + a.length)); };
  const parts = [cut(e, 'G.mapPrompt = function', '\n};'), cut(e, 'G.mapSplit = function', '\n};'), cut(e, 'G.mapCarry = function', '\n};'), cut(e, 'G.mapPages = function', '\n};'), cut(r, 'async function mapPaper', '\n}\n')];
  return crypto.createHash('sha256').update(parts.join('\n--\n')).digest('hex').slice(0, 16);
}
function cases() {
  const out = [{ id: 'messy', dir: path.join(__dirname, 'messy/pages'), labels: path.join(__dirname, 'messy/labels.json'), real: false }];
  const R = path.join(ROOT, 'private/eval/real');
  if (fs.existsSync(R)) for (const d of fs.readdirSync(R).sort()) if (fs.existsSync(path.join(R, d, 'labels.json'))) out.push({ id: d, dir: path.join(R, d), labels: path.join(R, d, 'labels.json'), real: true });
  return out;
}
const caseOf = id => cases().find(c => c.id === id) || (() => { throw new Error('no case ' + id + ' (have: ' + cases().map(c => c.id).join(', ') + ')'); })();
const pagesOf = c => fs.readdirSync(c.dir).filter(f => /^p-\d+\.jpg$/.test(f)).sort().map(f => path.join(c.dir, f));
const sizeOf = f => { const b = fs.readFileSync(f); for (let i = 2; i < b.length - 8;) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1], L = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + L; } return null; };
const dirOf = (v, c) => path.join(WORK, v, c);
const answers = (v, c) => { const d = dirOf(v, c); return fs.existsSync(d) ? fs.readdirSync(d).filter(f => /^answer-\d+\.json$/.test(f)).sort().map(f => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'))) : []; };
function merged(v, c) {   // as app/run.js merges the calls
  const out = { pages: [], questions: [], notes: '', marking: '' };
  for (const m of answers(v, c)) {
    out.pages.push(...(m.pages || []));
    for (const q of m.questions || []) { const h = out.questions.find(x => x.q === q.q); if (h) h.pages.push(...(q.pages || []).filter(p => !h.pages.includes(p))); else out.questions.push({ q: q.q, pages: [...(q.pages || [])] }); }
    if (m.notes) out.notes += (out.notes ? ' ' : '') + m.notes;
    if (m.marking) out.marking = m.marking;
  }
  return out;
}
function next(v, id) {
  const c = caseOf(id), V = version(v), files = pagesOf(c), L = JSON.parse(fs.readFileSync(c.labels, 'utf8'));
  const batches = V.split(files.length, PER_CALL), k = answers(v, id).length;
  if (k >= batches.length) return { done: true };
  const nums = batches[k], sizes = nums.map(p => sizeOf(files[p - 1]));
  const qs = L.questions || Array.from({ length: 8 }, (_, i) => ({ q: i + 1, topic: '' }));
  const part = files.length > PER_CALL ? `\nNOTE: this paper has ${files.length} pages and you see only pages ${nums[0]} to ${nums.at(-1)} now. In "notes" never say that a question is missing or unanswered: it may be on the other pages.` : '';
  const prompt = V.prompt({ pages: nums, questions: qs, sizes }) + part + V.carry(merged(v, id));
  fs.mkdirSync(dirOf(v, id), { recursive: true });
  const pf = path.join(dirOf(v, id), `prompt-${String(k + 1).padStart(2, '0')}.txt`); fs.writeFileSync(pf, prompt);
  return { done: false, call: k + 1, of: batches.length, prompt_file: pf, images: nums.map(p => files[p - 1]) };
}
function report() {
  const rows = [];
  for (const v of fs.existsSync(WORK) ? fs.readdirSync(WORK).sort() : []) for (const c of cases()) {
    const L = JSON.parse(fs.readFileSync(c.labels, 'utf8')), n = pagesOf(c).length, V = (() => { try { return version(v); } catch { return null; } })();
    if (!V || !answers(v, c.id).length || answers(v, c.id).length < V.split(n, PER_CALL).length) continue;
    const s = MS.score(L, merged(v, c.id));
    rows.push({ version: v, case: c.id, real: c.real, pages: n, right: s.pages.filter(p => p.ok).length, acc: s.pageAcc, wrongSkip: s.wrongSkip, missedDraft: s.missedDraft,
      orderRight: s.questions.filter(q => q.ok).length, questions: s.questions.length, wrong: s.pages.filter(p => !p.ok).map(p => ({ page: p.page, want: p.wantD ? 'draft' : p.wantQ, got: p.gotD ? 'draft' : p.gotQ, note: c.real ? '' : p.note })) });
  }
  return rows;
}
const [cmd, a, b, f] = process.argv.slice(2);
if (cmd === 'next') console.log(JSON.stringify(next(a, b), null, 1));
else if (cmd === 'answer') {
  const t = fs.readFileSync(f, 'utf8'); let m = MS.parse(t); if (!m?.pages) throw new Error('not a sorting answer: ' + f);
  const c = caseOf(b), nums = version(a).split(pagesOf(c).length, PER_CALL)[answers(a, b).length]; m = version(a).pages(m, nums);
  const k = answers(a, b).length + 1; fs.writeFileSync(path.join(dirOf(a, b), `answer-${String(k).padStart(2, '0')}.json`), JSON.stringify(m)); console.log('stored answer', k);
}
else if (cmd === 'reset') { fs.rmSync(b ? dirOf(a, b) : path.join(WORK, a), { recursive: true, force: true }); console.log('reset', a, b || ''); }
else if (cmd === 'report') {
  const rows = report(), app = rows.filter(r => r.version === 'app');
  for (const r of rows) console.log(`${r.version.padEnd(8)} ${r.case.padEnd(6)} ${r.right}/${r.pages} pages right (${Math.round(100 * r.acc)}%), order right in ${r.orderRight}/${r.questions} questions${r.wrong.length ? '\n   wrong: ' + r.wrong.map(w => `p${w.page} want ${w.want} got ${w.got}`).join('; ') : ''}`);
  const pass = app.length > 0 && app.some(r => r.case === 'messy') && app.every(r => r.acc >= (r.real ? PASS.real : PASS.messy));
  const out = { hash: sortingHash(), at: new Date().toISOString(), pass, perCall: PER_CALL, results: rows.map(({ wrong, ...r }) => ({ ...r, wrong: r.real ? wrong.map(w => w.page) : wrong })) };
  fs.writeFileSync(path.join(__dirname, 'messy/last_check.json'), JSON.stringify(out, null, 1) + '\n');
  console.log(pass ? 'PASS' : 'FAIL', '(needs: invented paper 100%, each real paper ' + Math.round(PASS.real * 100) + '%)');
  process.exitCode = pass ? 0 : 1;
}
else if (cmd === 'gate') {
  const f2 = path.join(__dirname, 'messy/last_check.json'), last = fs.existsSync(f2) ? JSON.parse(fs.readFileSync(f2, 'utf8')) : null, h = sortingHash();
  if (!last || last.hash !== h) { console.error(`SORTING CHECK: the sorting code changed (${h}) and was not checked. Run the sorting check (CLAUDE.md) before committing.`); process.exit(1); }
  if (!last.pass) { console.error('SORTING CHECK: the last check of this code failed. Fix the sorting before committing.'); process.exit(1); }
  console.log('sorting check: passed for this code (' + last.at + ')');
}
else { console.error('usage: next|answer|report|gate|reset (see the top of this file)'); process.exit(2); }
