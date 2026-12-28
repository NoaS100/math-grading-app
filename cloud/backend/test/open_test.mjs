// What waits for her in a paper, in one place (open.js): the list every screen shows and approving checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openOf, orphanUnclear } from '../src/open.js';
import { flow } from '../src/flow.js';

const res = (extra = {}) => ({ q: 2, parts: [{ part: 'א', page: 1, y: 100, steps: [{ name: 'שלב', weight: 50, score: 40, why: 'חסר שלב.' }, { name: 'ב', weight: 50, score: 50, why: 'נכון.' }] }],
  marks: [{ kind: 'deduct', page: 1, part: 'א', step: 0, amount: 10, box: [100, 100, 300, 140], why: 'חסר שלב.' }], pending: [], unclear: [], ...extra });
const ex = { scheme: { tracks: [{ id: 'a', name: 'מבחן', n: 1 }], def: 'a' } };

test('nothing open: a paper with every reason, nothing to decide, one way to count', () => {
  assert.equal(openOf({ results: { 2: res() } }, ex).total, 0);
});

test('each kind: a decision, a hard-to-read entry and a frame without one, a deduction with no reason, the counting', () => {
  const r = res({ pending: [{ part: 'א', step: 0, text: 'להוריד?', options: [{ label: 'כן', score: 40 }], chosen: null }],
    unclear: [{ page: 1, box: [100, 400, 300, 440], read: 'x = 2' }] });
  r.marks.push({ kind: 'unclear', page: 1, part: 'א', box: [100, 402, 300, 442] }, { kind: 'unclear', page: 1, part: 'א', box: [100, 700, 300, 740], fix: '? פוענח כ: y' });
  r.marks.push({ kind: 'deduct', page: 1, part: 'א', step: 1, amount: 5, box: [100, 800, 300, 840] });
  r.parts[0].steps[1].score = 45;
  const two = { scheme: { tracks: [{ id: 'a', n: 2 }, { id: 'b', n: 3 }], def: 'a' } };   // one answer: no way fits, she chooses
  const o = openOf({ results: { 2: r } }, two);
  assert.deepEqual([o.decide, o.unclear, o.count], [1, 2, 1], JSON.stringify(o));
  assert.equal(orphanUnclear(r).length, 1, 'the frame next to the entry is the entry; the other has none');
  assert.ok(o.unclear >= 2 && o.items.find(x => x.kind === 'unclear' && x.k != null).part === 'א');
});

test('a frame with no entry is an item by question too, so it can be gone over', () => {
  const r = res(); r.marks.push({ kind: 'unclear', page: 1, part: 'א', box: [100, 700, 300, 740], fix: '? פוענח כ: y = 3' });
  const s = { id: 's1', name: 'תלמיד/ה', status: 'review', pages: [{}], results: { 2: r }, map: { questions: [{ q: 2, pages: [1] }] } };
  const it = flow([s], 2, {}).items.find(i => i.kind === 'unclear');
  assert.ok(it, 'listed'); assert.equal(it.members[0].mk, 1); assert.equal(it.read, 'y = 3');
});
