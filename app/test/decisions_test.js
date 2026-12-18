// Her decisions: the marks agree with what she chose, and Claude's next answer cannot undo them.
// Run: node app/test/decisions_test.js
const fs = require('fs'), path = require('path'); global.window = {};
eval(fs.readFileSync(path.join(__dirname, '../engine.js'), 'utf8'));
const G = window.Grader;
let bad = 0; const ok = (c, msg) => { console.log((c ? '✓ ' : '✗ ') + msg); if (!c) bad++; };
const base = () => ({ q: 2, parts: [{ part: 'ג', steps: [{ name: 'a', weight: 10, score: 2 }, { name: 'b', weight: 20, score: 20 }] }],
  marks: [{ kind: 'deduct', part: 'ג', step: 0, amount: 8, page: 1, box: [1, 1, 50, 50], fix: 'x' }],
  pending: [{ text: 'חצי או 8?', part: 'ג', step: 0, options: [{ label: 'להוריד 8%', score: 2 }, { label: 'חצי מהשלב', score: 5 }, { label: 'בלי הורדה', score: 10 }] }] });
// 1. choosing "half" makes the mark say −5%
let r = base(); r.pending[0].chosen = 1; r.pending[0].by = 'her'; G.applyDecision(r, r.pending[0]);
ok(r.marks[0].amount === 5 && r.marks[0].kind === 'deduct', `half of the step: mark says −${r.marks[0].amount}%`);
ok(G.score(r).pct === 25, `question score ${G.score(r).pct}% (5 + 20)`);
r.pending[0].chosen = 2; G.applyDecision(r, r.pending[0]);
ok(r.marks[0].kind === 'note' && !r.marks[0].amount, 'no deduction: the mark becomes a note');
r.pending[0].chosen = 0; G.applyDecision(r, r.pending[0]);
ok(r.marks[0].kind === 'deduct' && r.marks[0].amount === 8, 'back to Claude\'s option: −8% again');
// a decision on a step with no mark adds one, and taking it back removes it
r = base(); r.marks = []; r.pending[0].chosen = 1; G.applyDecision(r, r.pending[0]);
ok(r.marks.length === 1 && r.marks[0].amount === 5, 'no mark on the step: one is added with −5%');
r.pending[0].chosen = 2; G.applyDecision(r, r.pending[0]);
ok(r.marks.length === 0, 'full marks: the added mark goes away');
// 3. Claude answers her comment: her decision stays, Claude's own "chosen" is dropped
r = base(); r.pending[0].chosen = 1; r.pending[0].by = 'her'; G.applyDecision(r, r.pending[0]);
const fromClaude = JSON.parse(JSON.stringify(base())); fromClaude.parts[0].steps[0].score = 0; fromClaude.pending[0].chosen = 2;
fromClaude.pending.push({ text: 'עוד אחת', part: 'ג', step: 1, chosen: 0, options: [{ label: 'x', score: 15 }, { label: 'y', score: 20 }] });
G.keepHerDecisions(r, fromClaude);
ok(fromClaude.pending[0].chosen === 1 && fromClaude.pending[0].by === 'her', 'her "half" is kept after Claude answers');
ok(fromClaude.pending[1].chosen == null, 'a decision Claude tried to make for her is open again');
const p = G.score(fromClaude).parts.find(x => x.part === 'ג');
ok(p.steps[0].score === 5, `the step gets what she chose: ${p.steps[0].score}%`);
// Claude dropped her decision altogether: it comes back
const dropped = base(); dropped.pending = [];
G.keepHerDecisions(r, dropped);
ok(dropped.pending.length === 1 && dropped.pending[0].chosen === 1, 'a decision Claude left out comes back with her choice');
// the decision she answered in her own words is Claude's to settle
const settled = base(); settled.pending = [];
G.keepHerDecisions(r, settled, r.pending[0]);
ok(settled.pending.length === 0, 'the one she answered in words is not put back');
// the option shows what the whole part would get
const b2 = base(); const w2 = G.partWith(b2, b2.pending[0], 1);
ok(w2.got === 25 && w2.max === 30, `option "half": the part gets ${w2.got} of ${w2.max}`);
// the explanation follows the amount
r = base(); r.parts[0].steps[0].why = 'השתמשת בנוסחה הלא נכונה. על כך יורדים 8%.'; r.pending[0].chosen = 1; G.applyDecision(r, r.pending[0]);
ok(/יורדים 5%/.test(r.parts[0].steps[0].why), 'explanation after "half": ' + r.parts[0].steps[0].why);
// a rubric correction: marks agree with the new weight and score
const fx = base(); fx.pending = []; fx.parts[0].steps[0].weight = 20; fx.parts[0].steps[0].score = 4; fx.parts[0].steps[0].why = 'יורדים 8%.';
G.syncMarks(fx);
ok(fx.marks[0].amount === 16 && /16%/.test(fx.parts[0].steps[0].why), `after the weight changed: mark −${fx.marks[0].amount}%, "${fx.parts[0].steps[0].why}"`);
// math inside Hebrew stays in one piece
const iso = G.iso('לכן sin²α = 1 − cos²α ולכן |x| ≤ 2π');
ok(iso.split('\u2066').length === 3, 'two math runs isolated: ' + JSON.stringify(iso.split('\u2066').slice(1).map(x => x.split('\u2069')[0])));
console.log(bad ? `${bad} problems` : 'no problems found'); process.exit(bad ? 1 : 0);
