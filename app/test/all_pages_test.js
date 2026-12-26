// Every page of a question reaches Claude (her report, 26.12: pages 5, 6, 11 and 16 were never sent to grading).
// node app/test/all_pages_test.js
const fs = require('fs'), path = require('path'); global.window = {};
eval(fs.readFileSync(path.join(__dirname, '../engine.js'), 'utf8'));
const G = window.Grader;
let bad = 0;
const is = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)); };
const ok = (cond, what) => is(what, !!cond, true);

// the grading calls of a question: all its pages, none twice, and no call over the image limit
for (const n of [2, 4, 5, 8, 20]) for (let len = 1; len <= 12; len++) {
  const pgs = Array.from({ length: len }, (_, i) => 3 + i * 2);       // pages that are not 1..len
  const gs = G.gradeGroups(pgs, n), sent = gs.flatMap(g => g.pages);
  const fits = gs.every(g => g.pages.length * g.bands <= Math.max(n, 1) || (n < 2 && g.pages.length === 1));
  if (JSON.stringify(sent) !== JSON.stringify(pgs) || !fits) is(`${len} pages, ${n} images a call: every page once, in fitting calls`, { sent, gs }, { sent: pgs });
}
is('6 pages, 4 images: two calls of 3 whole pages', G.gradeGroups([1, 2, 3, 4, 5, 6], 4), [{ pages: [1, 2, 3], bands: 1 }, { pages: [4, 5, 6], bands: 1 }]);
is('2 pages, 4 images: one call, top and bottom', G.gradeGroups([5, 6], 4), [{ pages: [5, 6], bands: 2 }]);
is('a later call is told the result so far', /so_far/.test(G.gradeMore({ all: [1, 2, 3, 4, 5, 6], seen: [4, 5, 6], of: 2, done: [1, 2, 3], before: { parts: [], marks: [] } })), true);
is('the first of two calls is told the rest comes next', /next call/.test(G.gradeMore({ all: [1, 2, 3, 4, 5, 6], seen: [1, 2, 3], of: 2, done: [], before: null })), true);
is('one call: nothing added', G.gradeMore(null), '');

// merging: the later call's parts, earlier marks it keeps, its own marks
const before = { parts: [{ part: 'ג', steps: [{ weight: 30, score: 0, why: 'בהמשך' }] }], marks: [{ page: 3, kind: 'deduct', why: 'k לא נמצא' }, { page: 2, kind: 'ok' }], pending: [{ text: 'a' }], tips: ['t'] };
const later = { parts: [{ part: 'ג', steps: [{ weight: 30, score: 26 }] }], marks: [{ page: 5, kind: 'ok' }], keep: [1], pending: [{ text: 'a' }, { text: 'b' }], tips: ['t', 'u'] };
const m = G.mergeGrade(before, later);
is('merge: steps from the call that saw all the work', m.parts[0].steps[0].score, 26);
is('merge: an earlier mark the later pages show wrong is gone, the rest stay', m.marks.map(x => x.page), [2, 5]);
is('merge: decisions not doubled', m.pending.map(x => x.text), ['a', 'b']);
is('merge: no "keep" left in the result', 'keep' in m, false);

// a call on a graded question with more pages than fit: the pages she means, and nothing lost on the others
const res = { parts: [{ part: 'א', page: 1, y: 100 }, { part: 'ה', page: 6, y: 50 }], marks: [{ page: 1 }, { page: 5 }, { page: 6 }, { page: 6 }], total: { page: 6, box: [1, 2, 3, 4] } };
is('pick: fits → all pages', G.pickPages([1, 2], 4, res).pages, [1, 2]);
is('pick: the window holds the page of her mark', G.pickPages([1, 2, 3, 4, 5, 6], 4, res, 1).pages, [1, 2, 3, 4]);
is('pick: no mark → the pages with the most marks', G.pickPages([1, 2, 3, 4, 5, 6], 4, res).pages, [3, 4, 5, 6]);
const sent = [1, 2, 3, 4], only = G.onlySent(res, sent);
is('sent: no mark from a page not sent', only.marks.map(x => x.page), [1]);
is('sent: a part on a page not sent has no place', [only.parts[1].page, 'total' in only], [undefined, false]);
const back = G.keepHidden({ parts: [{ part: 'א', page: 1, y: 90 }, { part: 'ה', page: 2, y: 10 }], marks: [{ page: 2 }] }, res, sent);
is('back: marks of the pages not sent are back, on their own pages', back.marks.map(x => x.page), [2, 5, 6, 6]);
is('back: a part on a page not sent keeps its place', [back.parts[1].page, back.parts[1].y, back.total.page], [6, 50, 6]);

// the line of a mark stands in the margin of the page the mark is on (her report, 26.12: ⑤ on page 6, its line on page 5)
const two = { parts: [{ part: 'ג', page: 5, y: 100, note: 'סיכום הסעיף.', steps: [{ weight: 30, score: 26, why: 'x' }] }],
  marks: [{ kind: 'deduct', part: 'ג', step: 0, amount: 2, page: 5, box: [100, 400, 200, 450], why: 'חסר פסילה.' }, { kind: 'note', part: 'ג', step: 0, page: 6, box: [100, 900, 200, 950], why: 'כתיבה שגויה.' }] };
is('page of the part: its note and its own mark only', G.marginLines(two, two.parts[0], 5), ['סיכום הסעיף.', '① −2%: חסר פסילה.']);
is('the next page: the mark that is there', G.marginLines(two, two.parts[0], 6), ['②: כתיבה שגויה.']);
is('no page given: all of it, as before', G.marginLines(two, two.parts[0]).length, 3);

// what is crossed out: found before grading, kept only where two readings agree (her wish, 26.12)
{
  const sizes = [[500, 700], [1000, 1400]], nums = [11, 12];
  const A = G.crossAreas({ pages: [{ page: 11, areas: [{ box: [100, 100, 200, 150], how: 'קשקוש' }, { box: [10, 600, 300, 690] }] }] }, nums, sizes);
  is('pixels to page units', A[0].box, [200, 200, 400, 300]);
  const B = G.crossAreas({ pages: [{ page: 1, areas: [{ box: [110, 105, 210, 150] }] }, { page: 2, areas: [{ box: [0, 0, 50, 50] }] }] }, nums, sizes);
  is('a page counted inside the call maps back', B.map(a => a.page), [11, 12]);
  const ag = G.agreeAreas(A, B);
  is('only what both found counts', ag.length, 1);
  is('both boxes together', ag[0].box, [200, 200, 420, 300]);
  is('nothing found twice: nothing skipped', G.agreeAreas(A, []).length, 0);
  ok(/CROSSED OUT/.test(G.crossPrompt({ pages: nums, sizes })) && /redone elsewhere|solved again elsewhere/.test(G.crossPrompt({ pages: nums, sizes })), 'the prompt: solved again is not crossed out');
  ok(/ONLY parts there that are not graded/.test(G.prompt({ q: 8, points: 100, rules: '', rubric: '', views: [{ page: 11, w: 10, h: 10, y0: 0, y1: 1414 }], areas: [{ img: 1, box: [0, 0, 5, 5], kind: 'skip' }], fixed: [], decided: [11] })), 'grading is told what was decided');
}
const runSrc = require('fs').readFileSync(__dirname + '/../run.js', 'utf8');
ok(/decided\.includes\(a\.page\)/.test(runSrc), 'grading cannot skip more on a page already decided');

// the app's grading code sends what gradeGroups gives: no slice to the first images left anywhere
for (const f of ['run.js', 'screen-paper.js']) is(`${f}: no page cut to the image limit`, /vs\.slice\(0, maxImages\(\)\)/.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')), false);

console.log(bad ? `\n${bad} problem(s)` : '\nno problems found');
process.exit(bad ? 1 : 0);
