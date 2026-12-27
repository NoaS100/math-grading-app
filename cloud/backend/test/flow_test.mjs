// The by-question flow (cloud/backend/src/flow.js) through the API, with the fake Claude: a mistake on every paper is one
// shared item; her amount changes the papers she has not approved, and an approved one gets a proposal (no grade changes
// without her). The fake takes 5% off the last part of question 6 on every paper.
//   node --test cloud/backend/test/flow_test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC, NAMES } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';
import { flow, withDeduction } from '../src/flow.js';

let dir, app, base, eid; const sids = [];
async function call(method, p, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const r = await fetch(base + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body == null ? undefined : isBuf ? body : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
}
const until = async (fn, ms = 8000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-flow-'));
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
  eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).body.id;
  await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
  const j = (await call('POST', `/api/v1/exams/${eid}/understanding`)).body;
  await until(async () => (await call('GET', '/api/v1/jobs/' + j.id)).body.status === 'done');
  await call('POST', `/api/v1/exams/${eid}/confirm`, {});
  for (const name of NAMES.slice(0, 3)) {
    const s = (await call('POST', `/api/v1/exams/${eid}/papers`, { name })).body; sids.push(s.id);
    for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' });
  }
  const run = (await call('POST', `/api/v1/exams/${eid}/runs`, {})).body;
  await until(async () => (await call('GET', '/api/v1/jobs/' + run.id)).body.status === 'done', 15000);
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

test('the same step lost on three papers is one shared item, with the crop of each', async () => {
  const f = (await call('GET', `/api/v1/exams/${eid}/questions/6/flow`)).body;
  assert.equal(f.papers, 3);
  assert.deepEqual(f.counts, { shared: 1, her: 0, rubric: 0 });
  const it = f.items[0];
  assert.equal(it.tier, 'shared'); assert.equal(it.part, 'ב'); assert.equal(it.amount, 5); assert.equal(it.why, 'טעות חישוב');
  assert.equal(it.members.length, 3);
  assert.ok(it.members.every(m => m.page >= 1 && m.box?.length === 4), 'each member has its page and box: ' + JSON.stringify(it.members.map(m => [m.page, m.box])));
  assert.ok(/^[0-9a-f]{12}$/.test(it.id), 'an id that fits a path');
  const m = it.members[1];
  const e = await call('PATCH', `/api/v1/exams/${eid}/papers/${m.sid}/questions/6/marks/${m.k}`, { why: 'טעות בחישוב: 2 · 3 = 6' });
  assert.equal(e.status, 200); assert.equal(e.body.results[6].marks[m.k].why, 'טעות בחישוב: 2 · 3 = 6');
  assert.equal((await call('PATCH', `/api/v1/exams/${eid}/papers/${m.sid}/questions/6/marks/99`, { why: 'x' })).status, 404);
});

test('her amount for the class: the papers change, an approved one gets a proposal', async () => {
  // she approved question 6 of the first paper before this decision
  assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/questions/6/approve`)).status, 200);
  const g0 = Object.fromEntries(await Promise.all(sids.map(async s => [s, (await call('GET', `/api/v1/exams/${eid}/papers/${s}`)).body])));
  const it = (await call('GET', `/api/v1/exams/${eid}/questions/6/flow`)).body.items[0];
  const d = await call('POST', `/api/v1/exams/${eid}/questions/6/flow/${it.id}/decide`, { amount: 10 });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.equal(d.body.changed, 2); assert.equal(d.body.proposals.length, 1);
  for (const [k, sid] of sids.entries()) {
    const s = (await call('GET', `/api/v1/exams/${eid}/papers/${sid}`)).body, r = s.results[6];
    const ded = r.marks.filter(m => m.kind === 'deduct' && m.part === 'ב').reduce((a, m) => a + m.amount, 0);
    if (k === 0) { assert.equal(ded, 5, 'the approved paper is as she approved it'); assert.equal(s.grade.round, g0[sid].grade.round); }
    else { assert.equal(ded, 10, 'the step now loses 10'); assert.ok(s.grade.exact < g0[sid].grade.exact, 'the grade went down'); }
  }
  const props = (await call('GET', `/api/v1/exams/${eid}/proposals`)).body;
  assert.equal(props.length, 1); assert.equal(props[0].sid, sids[0]);
  const acc = await call('POST', `/api/v1/exams/${eid}/proposals/${props[0].id}/accept`);
  assert.equal(acc.status, 200);
  assert.equal(acc.body.results[6].marks.filter(m => m.kind === 'deduct' && m.part === 'ב').reduce((a, m) => a + m.amount, 0), 10, 'accepted: 10 here too');
  const f = (await call('GET', `/api/v1/exams/${eid}/questions/6/flow`)).body;
  assert.ok(f.items.find(i => i.id === it.id)?.done?.amount === 10, 'the item is done, with her amount');
  assert.equal((await call('POST', `/api/v1/exams/${eid}/questions/6/flow/${it.id}/undo`)).status, 200);
  assert.equal((await call('GET', `/api/v1/exams/${eid}/questions/6/flow`)).body.items.find(i => i.id === it.id).done, null);
  assert.equal((await call('POST', `/api/v1/exams/${eid}/questions/6/flow/nope/decide`, {})).status, 404);
  assert.equal((await call('POST', `/api/v1/exams/${eid}/questions/6/flow/${it.id}/decide`, { amount: 300 })).status, 400);
});

test('one paper alone: a small deduction is "by the rubric", a big one or an auto one needs her', () => {
  const res = (amount, extra = {}) => ({ parts: [{ part: 'א', steps: [{ name: 'פתרון', weight: 100, score: 100 - amount }] }],
    marks: [{ kind: 'deduct', part: 'א', step: 0, amount, page: 1, box: [1, 2, 3, 4], why: 'x', ...extra }] });
  const P = (id, r) => ({ id, name: id, status: 'review', results: { 1: r } });
  assert.equal(flow([P('a', res(5))], 1).items[0].tier, 'rubric');
  assert.equal(flow([P('a', res(20))], 1).items[0].tier, 'her');
  assert.equal(flow([P('a', res(5, { auto: true }))], 1).items[0].reason, 'auto');
  const two = flow([P('a', res(5)), P('b', res(20))], 1);
  assert.equal(two.items.length, 1); assert.equal(two.items[0].tier, 'shared');
  const w = withDeduction(res(5), 'א', 0, 0);
  assert.equal(w.parts[0].steps[0].score, 100); assert.ok(!w.marks.some(m => m.kind === 'deduct'), 'no points off: no deduction mark');
});

test('by student: what waits for each, and how each question was decided', async () => {
  const list = (await call('GET', `/api/v1/exams/${eid}/students`)).body;
  assert.equal(list.length, 3);
  for (const s of list) { assert.ok(['waits', 'ready', 'approved'].includes(s.group), s.group); assert.ok(s.questions.length >= 3); }
  assert.ok(list.every(s => s.questions.every(q => typeof q.pct === 'number' || q.dropped)), 'every question has its percent');
});
