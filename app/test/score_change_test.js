// Every score change shows on the page: points lost with no mark are found, and a mark can be added for them.
// Run: node app/test/score_change_test.js
const fs = require('fs'), path = require('path'); global.window = {};
eval(fs.readFileSync(path.join(__dirname, '../engine.js'), 'utf8'));
const G = window.Grader;
let bad = 0; const ok = (c, msg) => { console.log((c ? '✓ ' : '✗ ') + msg); if (!c) bad++; };
const base = () => ({ q: 3, firstPage: 1, parts: [
  { part: 'א', page: 1, y: 200, steps: [{ weight: 10, score: 4 }, { weight: 10, score: 2 }] },
  { part: 'ב', page: 2, y: 500, steps: [{ weight: 20, score: 20 }] }],
  marks: [{ kind: 'deduct', part: 'א', step: 0, amount: 14, page: 1, box: [100, 180, 200, 220] }] });
// marks on the first step cover losses on the part's other steps
ok(G.unmarked(base()).length === 0, 'losses on a part, marks on its first step: nothing unmarked');
// a second look that set a step's score and left no mark: the −7 she could not find
let r = base(); r.parts[1].steps[0].score = 13;
let u = G.unmarked(r);
ok(u.length === 1 && u[0].part === 'ב' && u[0].gap === 7 && u[0].page === 2, `found: part ${u[0]?.part}, ${u[0]?.gap}% on page ${u[0]?.page}`);
// a mark for it makes it visible, and the reason goes to the margin
const m = G.markFor(r, 'ב', 0, 7, 'חסר נימוק');
ok(m && m.kind === 'deduct' && m.amount === 7 && m.page === 2 && Array.isArray(m.box), 'a mark of −7% on page 2');
ok(r.parts[1].steps[0].why === 'חסר נימוק', 'the reason is in the margin');
ok(G.unmarked(r).length === 0, 'nothing unmarked after the mark');
ok(G.score(r).pct === 19, `the score did not change: ${G.score(r).pct}%`);
// she says it is fine: it stops asking, until the gap changes
r = base(); r.parts[1].steps[0].score = 13; r.unmarkedOk = { 'ב': 7 };
ok(G.unmarked(r).length === 0, 'she said it is fine: not shown');
r.parts[1].steps[0].score = 10;
ok(G.unmarked(r).length === 1, 'the gap grew: shown again');
// a mark put near the part's other marks when there are some
r = base(); r.parts[0].steps[1].score = 0;
const m2 = G.markFor(r, 'א', 1, 2, '');
ok(m2.page === 1 && m2.box[1] > 220, 'placed under the part\'s mark');
// a decision on a part with no marks at all gets a mark that can be drawn
r = { q: 1, firstPage: 1, parts: [{ part: 'א', page: 1, y: 300, steps: [{ weight: 10, score: 10 }] }], marks: [],
  pending: [{ part: 'א', step: 0, text: '?', options: [{ label: 'חצי', score: 5 }], chosen: 0 }] };
G.applyDecision(r, r.pending[0]);
ok(r.marks.length === 1 && r.marks[0].page === 1 && Array.isArray(r.marks[0].box), 'decision mark has a page and a place');
console.log(bad ? `${bad} failed` : 'no problems found'); process.exit(bad ? 1 : 0);
