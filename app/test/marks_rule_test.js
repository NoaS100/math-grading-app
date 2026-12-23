// The one rule: every point lost shows as a numbered mark with a reason in the margin.
// Run: node app/test/marks_rule_test.js
const fs = require('fs'), path = require('path'); global.window = {};
eval(fs.readFileSync(path.join(__dirname, '../engine.js'), 'utf8'));
const G = window.Grader;
let bad = 0; const ok = (c, msg) => { console.log((c ? '✓ ' : '✗ ') + msg); if (!c) bad++; };
const base = () => ({ q: 2, firstPage: 1, parts: [
  { part: 'א', page: 1, y: 200, steps: [{ weight: 10, score: 7, why: 'חסר נימוק' }, { weight: 10, score: 10, why: 'נכון.' }] },
  { part: 'ב', page: 1, y: 600, steps: [{ weight: 20, score: 20, why: 'נכון.' }] }],
  marks: [{ kind: 'deduct', part: 'א', step: 0, amount: 3, page: 1, box: [100, 180, 200, 220] }] });
let r = base();
ok(!G.normalize(r), 'marks agree with scores: nothing changes');
// a score lowered by hand: a mark appears for it
r.parts[1].steps[0].score = 15;
ok(G.normalize(r), 'a lowered score changes the marks');
const auto = r.marks.find(m => m.part === 'ב');
ok(auto && auto.kind === 'deduct' && auto.amount === 5 && auto.auto && auto.page === 1, 'an auto mark of −5% on part ב');
ok(G.score(r).pct === 32, `the score is untouched: ${G.score(r).pct}%`);
// lowered again: the same auto mark grows, no second one
r.parts[1].steps[0].score = 12; G.normalize(r);
ok(r.marks.filter(m => m.part === 'ב').length === 1 && auto.amount === 8, 'the auto mark grows to −8%');
// points given back: the auto mark shrinks and goes away
r.parts[1].steps[0].score = 20; G.normalize(r);
ok(!r.marks.some(m => m.part === 'ב'), 'points back: the auto mark is gone');
// a mark showing more than lost shrinks; at 0 it becomes a note
r = base(); r.parts[0].steps[0].score = 10; G.normalize(r);
ok(r.marks[0].kind === 'note' && r.marks[0].amount == null, 'a deduction whose points came back becomes a note');
// reasons: own, else the step that lost the points; "נכון." is no reason
r = base();
ok(G.reasonOf(r, r.marks[0]) === 'חסר נימוק', 'reason from the step that lost the points');
r.marks[0].why = 'לא הציב'; ok(G.reasonOf(r, r.marks[0]) === 'לא הציב', 'the mark\'s own reason first');
r = base(); r.parts[0].steps[0].why = 'נכון.';
ok(G.noReason(r).length === 1, '"נכון." on a step that lost points: missing reason');
// a mark on a full step that stands for a loss on another step takes that step's reason
r = base(); r.parts[0].steps[0].score = 10; r.parts[0].steps[1].score = 7; r.parts[0].steps[1].why = 'טעות בחישוב';
ok(G.reasonOf(r, r.marks[0]) === 'טעות בחישוב', 'reason from the part\'s step that lost points');
// numbers in reading order, and the margin says ① −3%: reason
r = base(); r.marks.push({ kind: 'deduct', part: 'א', step: 0, amount: 0, page: 1, box: [1, 1, 2, 2] }, { kind: 'deduct', part: 'א', step: 1, amount: 2, page: 1, box: [100, 100, 200, 140], why: 'סימן' });
r.parts[0].steps[1].score = 8;
const nums = G.deductNums(r);
ok(nums.get(2) === 1 && nums.get(0) === 2 && !nums.has(1), 'numbered top to bottom, a mark at 0 has no number');
const lines = G.marginLines(r, r.parts[0]);
ok(JSON.stringify(lines) === '["① −2%: סימן","② −3%: חסר נימוק"]', 'margin: one line per number on the page (her wish, 23.12): ' + JSON.stringify(lines));
r.parts[0].note = 'הדרך נכונה, חסרים נימוקים.'; ok(G.marginLines(r, r.parts[0])[0] === 'הדרך נכונה, חסרים נימוקים.' && G.marginLines(r, r.parts[0]).length === 3, 'the part\'s note first, then the numbers');
r.marks.push({ kind: 'note', part: 'א', page: 1, box: [100, 400, 200, 440], fix: 'g(x)', fixDir: 'ltr', why: 'כתבת f(x) במקום g(x).' });
ok(G.marginLines(r, r.parts[0]).at(-1) === '③: כתבת f(x) במקום g(x).', 'a note without deduction has its number too: ' + JSON.stringify(G.marginLines(r, r.parts[0])));
// a part not answered: no empty box on the page (her report), one line in the margin
r = { q: 1, firstPage: 1, parts: [{ part: 'א', page: 1, y: 300, steps: [{ weight: 30, score: 0, why: 'הסעיף לא נפתר' }] }], marks: [] };
G.normalize(r);
ok(r.marks.length === 0 && G.isMissing(r, r.parts[0]), 'a part not answered gets no mark ' + JSON.stringify(r.marks));
ok(JSON.stringify(G.marginLines(r, r.parts[0])) === '["הסעיף לא נפתר."]', 'and one line in the margin');
r.parts[0].missing = false; G.normalize(r); ok(r.marks.length === 1, 'a part Claude says was answered still gets its mark');
// rule labels never reach her (her report: "לפי R10d זו נגזרת שגויה")
ok(G.clean('לפי R10d זו נגזרת שגויה') === 'זו נגזרת שגויה', 'rule label gone: ' + G.clean('לפי R10d זו נגזרת שגויה'));
ok(G.clean('נגזרת שגויה (R10d): 0 לשלב') === 'נגזרת שגויה: 0 לשלב', 'in parentheses too: ' + G.clean('נגזרת שגויה (R10d): 0 לשלב'));
ok(G.clean('AC = 3, BC = 4') === 'AC = 3, BC = 4', 'math stays');
console.log(bad ? `${bad} failed` : 'no problems found'); process.exit(bad ? 1 : 0);
