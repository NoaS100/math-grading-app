// The page tools (cloud/backend/src/pages.js) through the API, with the fake Claude: turn, reorder, move a page to another
// student, add a page, and "לבדוק מחדש" (recheck) that grades again only what changed, with a proposal where she approved.
//   node --test cloud/backend/test/pages_test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC, NAMES } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';
import { renumber } from '../src/pages.js';

let dir, app, base, eid; const sids = [];
async function call(method, p, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const r = await fetch(base + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body == null ? undefined : isBuf ? body : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
}
const until = async (fn, ms = 10000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };
const job = async id => until(async () => { const j = (await call('GET', '/api/v1/jobs/' + id)).body; return ['done', 'failed', 'cancelled'].includes(j.status) && j; });
const get = sid => call('GET', `/api/v1/exams/${eid}/papers/${sid}`).then(r => r.body);
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-pages-'));
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
  eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).body.id;
  await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
  await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).body.id);
  await call('POST', `/api/v1/exams/${eid}/confirm`, {});
  for (const name of NAMES.slice(0, 3)) {
    const s = (await call('POST', `/api/v1/exams/${eid}/papers`, { name })).body; sids.push(s.id);
    for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850 + k, 1100), { 'Content-Type': 'image/png' });
  }
  await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).body.id);
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

test('page numbers follow, and what was on a page that left goes with it', () => {
  const r = renumber({ firstPage: 3, parts: [{ part: 'א', page: 3 }], marks: [{ kind: 'deduct', page: 2, box: [1, 2, 3, 4] }, { kind: 'ok', page: 3, box: [1, 2, 3, 4] }], total: { page: 3 } }, k => k === 2 ? null : k === 3 ? 2 : k);
  assert.equal(r.firstPage, 2); assert.equal(r.parts[0].page, 2); assert.equal(r.marks.length, 1); assert.equal(r.marks[0].page, 2);
});

test('turn a page: only the page changes, the paper waits for "check again"', async () => {
  const before = await get(sids[0]);
  const r = await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/pages/3/rotate`, { by: 90 });
  assert.equal(r.status, 200); assert.equal(r.body.pages[2].rotate, 90); assert.deepEqual(r.body.pagesChanged.pages, [3]);
  assert.deepEqual(r.body.results, before.results, 'no grade changes by itself');
  assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/pages/9/rotate`, { by: 90 })).status, 404);
  assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/pages/1/rotate`, { by: 45 })).status, 400);
  const j = await job((await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/recheck`, {})).body.id);
  assert.equal(j.status, 'done', JSON.stringify(j.error));
  assert.ok(j.result.questions >= 1, 'the question on page 3 is graded again'); assert.equal(j.result.proposals, 0);
  const s = await get(sids[0]); assert.equal(s.pagesChanged, null);
  assert.equal(j.result.replaced, 0, 'Claude read the same: nothing changed');
});

test('reorder: the marks and the map move with their pages', async () => {
  const s0 = await get(sids[1]);
  const pageOf6 = s0.map.questions.find(x => x.q === 6).pages[0];
  const order = [3, 1, 2];
  const r = await call('POST', `/api/v1/exams/${eid}/papers/${sids[1]}/pages/order`, { order });
  assert.equal(r.status, 200);
  assert.equal(r.body.pages[0].blob, s0.pages[2].blob);
  const now = order.indexOf(pageOf6) + 1;
  assert.deepEqual(r.body.map.questions.find(x => x.q === 6).pages, [now]);
  assert.ok(r.body.results[6].marks.every(m => m.page === now), 'question 6\'s marks are on its page');
  assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${sids[1]}/pages/order`, { order: [1, 1, 2] })).status, 400);
});

test('a page of another student: it moves, and an approved question there only gets a proposal', async () => {
  // she gave question 2 of this paper her own points, and approved it
  const mine = await get(sids[2]), r6 = structuredClone(mine.results[2]);
  r6.parts.at(-1).steps[0].score -= 5; r6.marks.find(m => m.kind === 'deduct').amount += 5;
  assert.equal((await call('PUT', `/api/v1/exams/${eid}/papers/${sids[2]}/questions/2`, { result: r6 })).status, 200);
  assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${sids[2]}/questions/2/approve`)).status, 200);
  const before = await get(sids[2]);
  const r = await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/pages/2/move`, { to: sids[2] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.from.pages.length, 2); assert.equal(r.body.to.pages.length, 4);
  assert.deepEqual(r.body.to.pagesChanged.pages, [4]);
  assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/pages/1/move`, { to: sids[0] })).status, 400);
  const j = await job((await call('POST', `/api/v1/exams/${eid}/papers/${sids[2]}/recheck`, { all: true })).body.id);
  assert.equal(j.status, 'done', JSON.stringify(j.error));
  const s = await get(sids[2]);
  assert.deepEqual(s.results[2], before.results[2], 'the approved question is as she approved it');
  assert.equal(s.approvedGrade ?? null, before.approvedGrade ?? null);
  const props = (await call('GET', `/api/v1/exams/${eid}/proposals`)).body.filter(p => p.sid === sids[2]);
  assert.ok(props.length >= 1, 'a proposal waits for her');
});

test('a missing page after grading marks the paper', async () => {
  const r = await call('POST', `/api/v1/exams/${eid}/papers/${sids[1]}/pages`, png(850, 1100), { 'Content-Type': 'image/png' });
  assert.equal(r.status, 200); assert.ok(r.body.pagesChanged.pages.includes(4));
});
