// By question, round 3 (cloud/docs/BYQ3.md): a student taken out of a shared decision waits alone; the margin text goes to everyone
// in the decision; every deduction gets a reason from the light tier when the grading left none (fillReasons).
import test from 'node:test';
import assert from 'node:assert/strict';
import { flow, decide, withDeduction } from '../src/flow.js';
import { fillReasons } from '../src/grading.js';
import { G } from '../src/grading.js';

const res = (why = 'טעות חישוב.') => ({ q: 2, parts: [{ part: 'א', page: 1, y: 100, steps: [{ name: 'שלב', weight: 50, score: 40, why: '' }, { name: 'ב', weight: 50, score: 50, why: 'נכון.' }] }],
  marks: [{ kind: 'deduct', page: 1, part: 'א', step: 0, amount: 10, box: [100, 100, 300, 140], why }], pending: [], unclear: [] });
const paper = (id, name, r = res()) => ({ id, name, status: 'review', pages: [{}], results: { 2: r }, map: { questions: [{ q: 2, pages: [1] }] } });

test('taken out of a shared decision: that student is an item of her own, the rest stay one decision', () => {
  const ps = [paper('a', 'נועה ברק'), paper('b', 'איתי לוי'), paper('c', 'מאיה כהן-שלום')];
  const shared = flow(ps, 2, {}).items.find(i => i.tier === 'shared');
  assert.equal(shared.members.length, 3);
  const after = flow(ps, 2, { [shared.id]: { at: 1, out: ['c'] } }).items;
  const s2 = after.find(i => i.tier === 'shared'), alone = after.find(i => i.reason === 'out');
  assert.deepEqual(s2.members.map(m => m.sid), ['a', 'b']);
  assert.ok(s2.done, 'the shared one is done');
  assert.ok(alone && !alone.done && alone.members[0].sid === 'c', 'hers waits, not done');
});

test('the margin text goes to every paper in the decision, and only to them', async () => {
  const db = new Map([['a', paper('a', 'נועה ברק')], ['b', paper('b', 'איתי לוי')], ['c', paper('c', 'מאיה כהן-שלום')]]);
  const store = { get: async k => structuredClone(db.get(k.at(-1)) || null), patch: async (k, fn) => { const s = db.get(k.at(-1)); const ch = fn(structuredClone(s)); db.set(k.at(-1), { ...s, ...ch }); return true; }, put: async () => {} };
  const T = (...s) => s, ex = { id: 'e', scheme: { tracks: [{ id: 'a', n: 1 }], def: 'a' } };
  const item = flow([...db.values()], 2, {}).items.find(i => i.tier === 'shared');
  const out = await decide(store, T, ex, 2, item, { sids: ['a', 'b'], why: 'בהוצאת גורם משותף נשמטה החזקה.' });
  assert.equal(out.changed, 2);
  assert.equal(db.get('a').results[2].marks[0].why, 'בהוצאת גורם משותף נשמטה החזקה.');
  assert.equal(db.get('a').results[2].marks[0].amount, 10, 'only the text: the amount stays');
  assert.equal(db.get('c').results[2].marks[0].why, 'טעות חישוב.', 'the one out of the decision does not change');
  assert.equal(withDeduction(res(), 'א', 0, 5, 'קצר').marks[0].why, 'קצר');
});

test('a deduction with no reason gets one, text only, the light tier; a failure leaves it for her', async () => {
  const asked = [];
  const sp = { store: { get: async () => ({ text: 'שאלה 2 – 100%\nא. שלב 50%' }) }, T: (...s) => s,
    ask: async (job, prompt, imgs) => { asked.push({ job, imgs: imgs.length, marker: /Reply with only JSON: \{"why"/.test(prompt) }); return { why: 'חסרה בדיקה בהצבה.' }; } };
  const r = res(''); assert.equal(G.noReason(r).length, 1);
  assert.equal(await fillReasons(sp, { id: 'e' }, 2, r), 1);
  assert.equal(r.marks[0].why, 'חסרה בדיקה בהצבה.'); assert.ok(r.marks[0].whyAuto);
  assert.deepEqual(asked, [{ job: 'why', imgs: 0, marker: true }]);
  const r2 = res(''); await fillReasons({ ...sp, ask: async () => { throw new Error('down'); } }, { id: 'e' }, 2, r2);
  assert.equal(G.noReason(r2).length, 1, 'still open: she writes it');
});
