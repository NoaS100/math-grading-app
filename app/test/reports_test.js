// Fixes for the teacher's first problem reports: heading order in Hebrew, her margin text, her marks after a comment.
// node app/test/reports_test.js
const fs = require('fs'), path = require('path'); global.window = {};
eval(fs.readFileSync(path.join(__dirname, '../engine.js'), 'utf8'));
const G = window.Grader;
let bad = 0;
const is = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)); };
const L = '\u2066', P = '\u2069';

// headings: "1: 96%" must not become one left-to-right piece (it showed as "96% 1:")
is('question heading: number and percent are separate pieces', G.iso('שאלה 1: 96%'), `שאלה ${L}1${P}: ${L}96%${P}`);
is('part heading', G.iso('סעיף א(1): 18% מתוך 20%'), `סעיף א${L}(1)${P}: ${L}18%${P} מתוך ${L}20%${P}`);
is('a formula keeps its own piece', G.iso('למשוואה q=2, q=-2 יש שני פתרונות'), `למשוואה ${L}q=2, q=-2${P} יש שני פתרונות`);
is('a ratio with no space stays whole', G.iso('היחס 1:2'), `היחס ${L}1:2${P}`);

// her marks stay after Claude answers a comment
const res = () => ({ q: 3, parts: [{ part: 'ה', steps: [{ name: 'a', weight: 15, score: 15, why: 'נכון.' }, { name: 'b', weight: 10, score: 9, why: 'עיגול.' }] }],
  marks: [{ kind: 'deduct', part: 'ה', step: 1, amount: 1, page: 3, box: [500, 600, 600, 650] },
          { kind: 'note', edited: true, part: 'ה', step: 1, page: 3, box: [300, 300, 420, 340], fix: 'q ≈ 1.0414' },
          { kind: 'deduct', edited: true, part: 'ה', step: 0, amount: 2, page: 3, box: [100, 100, 200, 140] }] });
{ const before = res(), after = res(); after.marks = [after.marks[0]];   // Claude dropped both of hers; step 0 got its points back
  is('her note comes back; her deduction whose points Claude gave back does not', [G.keepHerMarks(before, after, null), after.marks.map(m => m.fix || m.kind)], [1, ['deduct', 'q ≈ 1.0414']]); }
{ const before = res(), after = res(); after.marks = [after.marks[0]];
  is('the mark her comment was about is not put back', [G.keepHerMarks(before, after, 1), after.marks.length], [0, 1]); }
{ const before = res(), after = res(); after.marks = [after.marks[0], { ...after.marks[1], fix: 'q ≈ 1.04138' }];
  is('a mark Claude returned in the same place is not doubled', [G.keepHerMarks(before, after, null), after.marks.length], [0, 2]); }

// the margin shows the text of a step she marked herself, also with no deduction
{ const p = { part: 'א', steps: [{ name: 'a', weight: 10, score: 10, why: 'נכון, הצבה טובה.' }, { name: 'b', weight: 10, score: 10, why: 'ההסבר החדש שלה' }, { name: 'c', weight: 10, score: 8, why: 'חסר dx.' }] };
  const r = m => ({ parts: [p], marks: m });
  is('before: only the step that lost points', G.marginLines(r([]), p), ['חסר dx.']);
  is('her mark with no deduction: her text shows too', G.marginLines(r([{ kind: 'deduct', edited: true, part: 'א', step: 1, amount: 0 }]), p), ['ההסבר החדש שלה', 'חסר dx.']);
  is('a mark Claude placed does not add text', G.marginLines(r([{ kind: 'note', part: 'א', step: 0 }]), p), ['חסר dx.']);
  is('all full and nothing of hers: nothing beside the score (her wish: nothing on what was simply right)', G.marginLines(r([]), { part: 'א', steps: [p.steps[0]] }), []);
}
// formulas beside a mark are set as in Word (her report): the linear form is read into a tree
{ const T = f => JSON.stringify(G.mathParse(f), (k, v) => k === 'it' || k === 'un' ? undefined : v);
  const kinds = f => G.mathParse(f).map(n => n.t).join(' ');
  is('a fraction', kinds('1/27'), 'frac');
  is('a fraction of groups loses the parentheses', T('(x+1)/(x−1)').includes('"t":"par"'), false);
  is('a power and an index', kinds('a_1·q^(n−1)'), 'sub tx sup');
  is('a root of a group', kinds('√(x+1)'), 'sqrt');
  is('an integral with limits, both ways', [G.mathParse('∫_(0)^(2) x dx')[0].lo.length > 0, G.mathParse('∫(√e→e) f(x)dx')[0].hi.length > 0], [true, true]);
  is('a leading minus is a sign', G.mathParse('−b')[0].un, 1);
  is('a minus between terms is not', G.mathParse('a − b').find(n => n.s === '−').un, undefined);
  is('only math goes to the typesetter', [G.isMath('x = 1/2'), G.isMath('x = 3'), G.isMath('חסר 1/2')], [true, false, false]);
}
// her report: powers and indices in the margin, for every paper at once
is('powers and indices in a Hebrew sentence', G.uniScripts('לכן q^4 = 16 ו־a_1 = 2, וגם e^(−2)'), 'לכן q⁴ = 16 ו־a₁ = 2, וגם e⁻²');
is('a long power stays as it is', G.uniScripts('e^(x+1/2)'), 'e^(x+1/2)');
is('a formula line is set as in Word', [G.isMath('q^4 = 16 ⇒ q = ±2'), G.isMath('q⁴ = 16')], [true, false]);
console.log(bad ? `${bad} problem(s)` : 'no problems found');
process.exit(bad ? 1 : 0);
