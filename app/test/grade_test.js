// Grade by the exam's own weighting (her rule A1): tracks, points per question, accommodations, extra questions.
// node app/test/grade_test.js
const fs = require('fs'), path = require('path'); global.window = {};
eval(fs.readFileSync(path.join(__dirname, '../engine.js'), 'utf8'));
const G = window.Grader;
let bad = 0;
const is = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)); };
// a question result that scored pct of 100
const Q = (q, pct) => ({ q, parts: [{ part: 'א', steps: [{ name: 's', weight: 100, score: pct }] }] });
const R = (...a) => Object.fromEntries(a.map(([q, p]) => [q, Q(q, p)]));

// exams from before: no scheme, ex.track
is('old exam, 3 answered → ⅓ each', G.grade(R([1, 90], [2, 60], [3, 30]), null, 'exam').round, 60);
is('old exam, 5 answered → 20 each', G.grade(R([1, 100], [2, 100], [3, 50], [4, 50], [5, 0]), null, 'exam').round, 60);
is('old exam, old call with strings still works', G.grade(R([1, 100], [2, 100], [3, 100], [4, 100]), 'full', 'exam').round, 80);
is('old exam, 4 answered → ask', G.grade(R([1, 100], [2, 100], [3, 100], [4, 100]), {}, { track: 'exam' }).ask, true);

// a scheme with one track of 4 questions × 25
const four = { scheme: { tracks: [{ id: 't1', name: 'מבחן', n: 4, pts: null }], def: 't1' } };
is('4 questions × 25', G.grade(R([1, 100], [2, 80], [3, 40], [4, 0]), {}, four).round, 55);
is('one track never asks', G.grade(R([1, 100]), {}, four).ask, false);
is('fewer than counted: missing is 0, and "off"', [G.grade(R([1, 100], [2, 100]), {}, four).round, G.grade(R([1, 100], [2, 100]), {}, four).off], [50, true]);
is('one too many: as in the בגרות the first 4 count, and she is asked', (g => [g.round, g.extra, g.ask, g.byHow])(G.grade(R([1, 100], [2, 100], [3, 100], [4, 20], [5, 60]), {}, four)), [80, [5], true, { first: 80, best: 90 }]);
is('one too many, she chose the best ones', (g => [g.round, g.extra, g.ask])(G.grade(R([1, 100], [2, 100], [3, 100], [4, 20], [5, 60]), { extra: 'best' }, four)), [90, [4], false]);
is('one too many, she chose the first ones', (g => [g.round, g.ask])(G.grade(R([1, 100], [2, 100], [3, 100], [4, 20], [5, 60]), { extra: 'first' }, four)), [80, false]);
{ const r = R([1, 100], [2, 100], [3, 100], [4, 20], [5, 60]); r[5].firstPage = 1; r[1].firstPage = 2; r[2].firstPage = 3; r[3].firstPage = 4; r[4].firstPage = 5;
  is('writing order follows the pages, not the question numbers', G.grade(r, { extra: 'first' }, four).extra, [4]); }

// unequal points: Q1 is 40, the rest 20 each (answer Q1 + 3 others)
const mixed = { scheme: { tracks: [{ id: 'm', name: 'מבחן', n: 4, pts: { 1: 40, 2: 20, 3: 20, 4: 20, 5: 20 } }], def: 'm' } };
is('unequal points', G.grade(R([1, 50], [2, 100], [3, 100], [4, 0]), {}, mixed).round, 60);
is('points per question for the prompt', [G.grade(R([1, 50]), {}, mixed).points(1), G.grade(R([1, 50]), {}, mixed).points(3)], [40, 20]);

// two tracks: מתכונת 5 × 20, exam-only 3 × ⅓
const two = { scheme: { tracks: [{ id: 'f', name: 'מתכונת', n: 5, pts: null }, { id: 'e', name: 'מבחן בלבד', n: 3, pts: null }], def: 'f' } };
is('3 answered picks the 3-question track', G.grade(R([1, 90], [2, 60], [3, 30]), {}, two).track, 'e');
is('4 answered: default track and ask', (g => [g.track, g.ask])(G.grade(R([1, 100], [2, 100], [3, 100], [4, 100]), {}, two)), ['f', true]);
is('her track wins; one question too many still asks which count', (g => [g.track, g.ask, g.round])(G.grade(R([1, 100], [2, 100], [3, 100], [4, 40]), { track: 'e' }, two)), ['e', true, 100]);
is('her track and her choice: no more asking', (g => [g.track, g.ask, g.round])(G.grade(R([1, 40], [2, 100], [3, 100], [4, 100]), { track: 'e', extra: 'best' }, two)), ['e', false, 100]);
is('options show the grade under each track', G.grade(R([1, 100], [2, 100], [3, 100], [4, 40]), {}, two).options.map(o => o.round), [68, 100]);

// accommodation: this student answers 2 questions, 50 each
is('accommodation of 2 questions', (g => [g.track, g.round, g.acc])(G.grade(R([1, 100], [2, 60]), { track: 'acc', acc: { n: 2 } }, two)), ['acc', 80, 2]);
is('accommodation is listed with the options', G.grade(R([1, 100], [2, 60]), { track: 'acc', acc: { n: 2 } }, two).options.map(o => o.id), ['f', 'e', 'acc']);

// never above 100, and text for the screen
is('capped at 100', G.grade(R([1, 100], [2, 100]), {}, { scheme: { tracks: [{ id: 'x', n: 2, pts: { 1: 60, 2: 60 } }] } }).round, 100);
is('track text, equal', G.trackText({ name: 'מתכונת', n: 5, pts: null }), 'מתכונת: 5 שאלות, 20 נקודות לכל שאלה');
is('track text, thirds', G.trackText({ name: 'מבחן', n: 3, pts: null }), 'מבחן: 3 שאלות, כל שאלה ⅓');
is('track text, unequal', G.trackText({ name: '', n: 2, pts: { 1: 60, 2: 40 } }), '2 שאלות, ניקוד שונה לכל שאלה: שאלה 1: 60, שאלה 2: 40');
is('scheme falls back for an empty one', G.scheme({ scheme: { tracks: [] }, track: 'full' }).def, 'full');

console.log(bad ? `${bad} problem(s)` : 'no problems found');
process.exit(bad ? 1 : 0);
