// What Claude grades (cloud/backend/src/areas.js) through the API, with the fake Claude: areas reach the grading prompt,
// a question taken out leaves the grade and comes back, and a deduction or a note she adds where she clicked.
//   node --test cloud/backend/test/areas_test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC, NAMES } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';
import { addMark } from '../src/areas.js';

let dir, app, base, eid, fake; const sids = [];
async function call(method, p, body, headers = {}) {
  const r = await fetch(base + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body == null ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
}
const until = async (fn, ms = 10000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };
const job = async id => until(async () => { const j = (await call('GET', '/api/v1/jobs/' + id)).body; return ['done', 'failed', 'cancelled'].includes(j.status) && j; });
const get = sid => call('GET', `/api/v1/exams/${eid}/papers/${sid}`).then(r => r.body);
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-areas-'));
  fake = new FakeClaude({ delayMs: 2 });
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: fake, log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
  eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).body.id;
  await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
  await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).body.id);
  await call('POST', `/api/v1/exams/${eid}/confirm`, {});
  for (const name of NAMES.slice(0, 2)) {
    const s = (await call('POST', `/api/v1/exams/${eid}/papers`, { name })).body; sids.push(s.id);
    for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' });
  }
  await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).body.id);
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

test('her areas are kept, mark the paper, and reach the grading prompt when she checks again', async () => {
  const r = await call('PUT', `/api/v1/exams/${eid}/papers/${sids[0]}/skip`, { skip: [{ page: 3, box: [100, 200, 900, 400], why: 'טיוטה' }, { page: 2, box: null }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.skip.length, 2); assert.deepEqual(r.body.skipFixed, [2, 3]); assert.deepEqual(r.body.pagesChanged.pages.sort(), [2, 3]);
  assert.equal((await call('PUT', `/api/v1/exams/${eid}/papers/${sids[0]}/skip`, { skip: [{ page: 9, box: null }] })).status, 400);
  assert.equal((await call('PUT', `/api/v1/exams/${eid}/papers/${sids[0]}/skip`, { skip: [{ page: 1, box: null, kind: 'only' }] })).status, 400);
  const n0 = fake.calls.length;
  const j = await job((await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/recheck`, {})).body.id);
  assert.equal(j.status, 'done', JSON.stringify(j.error));
  const graded = fake.calls.slice(n0).filter(c => c.job === 'grade').map(c => c.text);
  assert.ok(graded.length >= 1, 'the questions on pages 2 and 3 are graded again');
  assert.ok(graded.every(t => /do not grade the work inside|grade NOTHING/.test(t)), 'her areas are in the grading prompt');
  assert.ok(graded.some(t => /The teacher checked page/.test(t)), 'and that she checked those pages herself');
  const s = await get(sids[0]); assert.equal(s.pagesChanged, null); assert.deepEqual(s.skipDirty, []);
});

test('a question taken out leaves the grade, and comes back as it was', async () => {
  const s0 = await get(sids[1]);
  const d = await call('POST', `/api/v1/exams/${eid}/papers/${sids[1]}/questions/4/drop`, { why: 'כל העבודה מחוקה' });
  assert.equal(d.status, 200); assert.ok(!d.body.results[4], 'no result'); assert.equal(d.body.dropped[0].q, 4);
  assert.notEqual(d.body.grade.exact, s0.grade.exact, 'the grade changed: the question does not count');
  const f = (await call('GET', `/api/v1/exams/${eid}/questions`)).body.find(x => x.q === 4);
  assert.equal(f.answered, 1, 'it is not one of the answers of question 4 any more');
  const u = await call('POST', `/api/v1/exams/${eid}/papers/${sids[1]}/questions/4/undrop`);
  assert.equal(u.status, 200); assert.deepEqual(u.body.results[4], s0.results[4]); assert.equal(u.body.grade.exact, s0.grade.exact);
  assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${sids[1]}/questions/4/undrop`)).status, 404);
});

test('she adds a deduction where she clicked, and a note in the margin', async () => {
  const s0 = await get(sids[1]), part1 = s0.results[2].parts[0];
  const r = await call('POST', `/api/v1/exams/${eid}/papers/${sids[1]}/questions/2/marks`, { page: part1.page, box: [300, part1.y + 10, 500, part1.y + 50], amount: 10, why: 'חסרה יחידה' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const m = r.body.results[2].marks.at(-1);
  assert.equal(m.kind, 'deduct'); assert.equal(m.amount, 10); assert.equal(m.part, part1.part); assert.equal(m.why, 'חסרה יחידה');
  assert.ok(r.body.grade.exact < s0.grade.exact, 'the grade went down');
  const n = await call('POST', `/api/v1/exams/${eid}/papers/${sids[1]}/questions/2/marks`, { page: part1.page, y: 500, text: 'כתב יפה!' });
  assert.equal(n.body.results[2].pageNotes.at(-1).text, 'כתב יפה!'); assert.equal(n.body.grade.exact, r.body.grade.exact, 'a note takes no points');
  assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${sids[1]}/questions/2/marks`, { page: 9, box: [1, 2, 3, 4], amount: 5 })).status, 400);
});

test('a deduction never takes more than the step has', () => {
  const res = { parts: [{ part: 'א', page: 1, y: 100, steps: [{ name: 'x', weight: 10, score: 4 }] }], marks: [] };
  const r = addMark(res, { page: 1, box: [1, 120, 2, 130], amount: 9 });
  assert.equal(r.parts[0].steps[0].score, 0); assert.equal(r.marks.find(m => m.by === 'her').amount, 4, 'her mark takes what was left');
  assert.equal(r.marks.filter(m => m.kind === 'deduct').reduce((a, m) => a + m.amount, 0), 10, 'and the marks show all the part lost');
});
