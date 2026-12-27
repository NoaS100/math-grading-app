// "כמה עבד Claude" (cloud/backend/src/usage.js): the money in her words, from the usage docs: the month, per exam and per
// paper, what half price saved, by day and by kind of work.   node --test cloud/backend/test/usage_test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summary, KIND } from '../src/usage.js';

const c = (usd, extra = {}) => ({ n: 1, fail: 0, inTok: 1000, outTok: 100, cacheRead: 0, images: 2, ms: 10, usd, ...extra });
test('the month, per exam and per paper, half price saved, by day and by kind', () => {
  const today = new Date('2026-12-27T12:00:00Z');
  const days = [
    { day: '2026-12-25', jobs: { grade: c(2), map: c(0.5) }, exams: { e1: c(2.5) }, examJobs: { e1: { grade: c(2), map: c(0.5) } } },
    { day: '2026-12-26', jobs: { grade: c(1, { batchUsd: 1, saved: 1 }) }, exams: { e1: c(1, { saved: 1 }) }, examJobs: { e1: { grade: c(1, { saved: 1 }) } } },
    { day: '2026-10-01', jobs: { grade: c(50) }, exams: {} },            // outside the 30 days
  ];
  const papers = [{ status: 'approved', pages: [1, 2] }, { status: 'review', pages: [1, 2, 3, 4], viaBatch: true }, { status: 'new', pages: [] }];
  const s = summary(days, [{ id: 'e1', title: 'מבחן לדוגמה', cls: 'יא 5' }], () => papers, { rate: 4, today });
  assert.equal(s.ils, 14);                       // (2 + 0.5 + 1) × 4
  assert.equal(s.saved, 4);
  assert.equal(s.days.length, 30); assert.equal(s.days.at(-1).day, '2026-12-27');
  assert.deepEqual(s.days.find(d => d.day === '2026-12-26'), { day: '2026-12-26', ils: 4, batch: 4 });
  assert.deepEqual(s.kinds.map(k => [k.kind, k.ils]), [[KIND.grade, 12], [KIND.map, 2]]);
  const e = s.exams[0];
  assert.deepEqual([e.title, e.papers, e.ils, e.perPaper, e.batchPapers, e.maxPages], ['מבחן לדוגמה', 2, 14, 7, 1, 4]);
  assert.equal(s.perPaper, 7);
  assert.deepEqual(s.details, { requests: 3, images: 6, inTok: 3000, outTok: 300, cacheRead: 0, cacheWrite: 0 });
});
