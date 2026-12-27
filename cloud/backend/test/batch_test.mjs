// Grading in a batch (batch.js) with the fake Claude: two rounds (map, then grade), the job waits without holding a
// worker, its calls are counted in usage, a failed request sends its paper back to her line, an answer never replaces a grade
// a question already has, and stopping the batch frees its papers.   node --test cloud/backend/test/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC, NAMES } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude, AnthropicClaude } from '../src/claude.js';

const PAGE = png(850, 1100);
let dir, app, base, fake;
const env = () => ({ BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher', BODEKET_BATCH_POLL_S: '1' });
async function call(method, p, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const r = await fetch(base + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body == null ? undefined : isBuf ? body : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
}
async function until(fn, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 50)); }
}
const job = id => call('GET', '/api/v1/jobs/' + id).then(r => r.body);
const waitJob = (id, ok = s => ['done', 'failed', 'cancelled'].includes(s)) => until(async () => { const j = await job(id); return ok(j.status) && j; });
const papers = eid => call('GET', `/api/v1/exams/${eid}/papers`).then(r => r.body);

async function newExam(n) {
  const eid = (await call('POST', '/api/v1/exams', { title: 'מתכונת', cls: 'יא 3', units: '5' })).body.id;
  await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC, name: 'rubric.docx' });
  await waitJob((await call('POST', `/api/v1/exams/${eid}/understanding`)).body.id);
  await call('POST', `/api/v1/exams/${eid}/confirm`, {});
  const sids = [];
  for (const name of NAMES.slice(0, n)) {
    const s = (await call('POST', `/api/v1/exams/${eid}/papers`, { name })).body;
    for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, PAGE, { 'Content-Type': 'image/png' });
    sids.push(s.id);
  }
  return { eid, sids };
}

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-batch-'));
  fake = new FakeClaude({ delayMs: 2 });
  app = createApp({ env: env(), claude: fake, log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

test('a batch grades the class in two rounds and waits without holding a worker', async () => {
  const { eid, sids } = await newExam(3);
  const before = fake.calls.length;
  const j = await call('POST', `/api/v1/exams/${eid}/runs`, { kind: 'batch' });
  assert.equal(j.status, 202); assert.equal(j.body.kind, 'batch');
  assert.equal((await call('POST', `/api/v1/exams/${eid}/runs`, { kind: 'batch' })).body.id, j.body.id, 'one batch per exam: pressing again shows it');
  const waiting = await waitJob(j.body.id, s => s === 'waiting');
  assert.match(waiting.progress.now, /בקבוצה|עד שעה/);       // waiting for the batch, and how long that takes
  assert.ok((await papers(eid)).every(s => s.status === 'running'), 'the papers are in the batch');
  const done = await waitJob(j.body.id);
  assert.equal(done.status, 'done', JSON.stringify(done.error));
  assert.deepEqual(done.result, { papers: 3, graded: 3, failed: 0 });
  const list = await papers(eid);
  assert.deepEqual(list.map(s => s.status), ['review', 'review', 'review']);
  assert.ok(list.every(s => !s.batch && Object.keys(s.results).length === 3));
  assert.equal(list[0].grade.round, 94, 'the same grade as a paper graded one by one (api_test)');
  const sent = fake.calls.slice(before);
  assert.ok(sent.every(c => c.batch), 'every call went in a batch');
  assert.deepEqual([...new Set(sent.map(c => c.batch))].length, 2, 'two batches: the maps, then the questions');
  assert.equal(sent.filter(c => c.job === 'map').length, 3); assert.equal(sent.filter(c => c.job === 'grade').length, 9);
  assert.ok(sids.every(sid => list.find(s => s.id === sid)));
  const use = (await call('GET', '/api/v1/usage')).body;
  assert.ok(JSON.stringify(use).includes('"grade"'), 'the batch calls are counted in usage');
});

test('the batch leaves out the papers she is about to open, and never replaces a grade', async () => {
  const { eid, sids } = await newExam(4);
  const first = await waitJob((await call('POST', `/api/v1/exams/${eid}/runs`, { limit: 1 })).body.id);   // she started: paper 1 graded
  assert.equal(first.status, 'done');
  const j = await call('POST', `/api/v1/exams/${eid}/runs`, { kind: 'batch' });
  await waitJob(j.body.id, s => s === 'waiting');
  const inBatch = (await papers(eid)).filter(s => s.batch).map(s => s.id);
  // her line: papers 1 (graded, not opened yet), 2, 3, 4; the first 2 are kept ready one by one, so 3 and 4 wait for the batch
  assert.deepEqual(inBatch, [sids[2], sids[3]]);
  // meanwhile she has paper 4 graded now ("לבדוק עכשיו"): the batch answer must not replace it
  const now = await waitJob((await call('POST', `/api/v1/exams/${eid}/runs`, { papers: [sids[3]] })).body.id);
  assert.equal(now.status, 'done');
  const mine = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[3]}`)).body.results;
  const done = await waitJob(j.body.id);
  assert.equal(done.status, 'done', JSON.stringify(done.error));
  const after = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[3]}`)).body;
  assert.deepEqual(after.results, mine, 'the grade it had stays');
  assert.equal(after.status, 'review'); assert.ok(!after.batch);
});

test('a request that fails sends its paper back to her line', async () => {
  const { eid, sids } = await newExam(2);
  fake.batchFail = r => r.job === 'grade' && r.id.startsWith(sids[1]) && r.id.endsWith('_q4');
  const done = await waitJob((await call('POST', `/api/v1/exams/${eid}/runs`, { kind: 'batch' })).body.id);
  fake.batchFail = null;
  assert.deepEqual(done.result, { papers: 2, graded: 1, failed: 1 });
  const s = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).body;
  assert.equal(s.status, 'new', 'back in her line: the regular run ends it');
  assert.deepEqual(Object.keys(s.results).sort(), ['2', '6'], 'what was graded stays');
  const rest = await waitJob((await call('POST', `/api/v1/exams/${eid}/runs`, {})).body.id);
  assert.equal(rest.status, 'done');
  assert.equal((await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).body.status, 'review');
});

test('stopping the batch stops Claude and frees the papers', async () => {
  const { eid } = await newExam(2);
  fake.batchPolls = 1000;                                      // Claude takes long
  const j = await call('POST', `/api/v1/exams/${eid}/runs`, { kind: 'batch' });
  await waitJob(j.body.id, s => s === 'waiting');
  assert.equal((await call('POST', `/api/v1/jobs/${j.body.id}/cancel`)).status, 200);
  fake.batchPolls = undefined;
  assert.equal((await job(j.body.id)).status, 'cancelled');
  assert.ok([...fake.batches.values()].at(-1).cancelled, 'the batch is cancelled at Claude too');
  assert.ok((await papers(eid)).every(s => s.status === 'new' && !s.batch));
});

test('the real client sends a batch and reads it by custom_id (a stand-in for the SDK, no network)', async () => {
  const c = new AnthropicClaude({ models: { complex: { model: 'model-c', effort: 'high' }, default: { model: 'model-d', effort: 'medium' } } });
  let sent;
  c.client = { messages: { batches: {
    create: async b => { sent = b; return { id: 'b1' }; },
    retrieve: async () => ({ processing_status: 'ended' }),
    results: async () => (async function* () {                 // in any order, and one missing
      yield { custom_id: 'x_q2', result: { type: 'succeeded', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"parts":[]}' }], usage: { input_tokens: 10, output_tokens: 5 } } } };
      yield { custom_id: 'x_m0', result: { type: 'errored', error: { error: { type: 'invalid_request_error' } } } };
    })() } } };
  const reqs = [{ id: 'x_m0', job: 'map', prompt: 'p', images: [{ data: Buffer.from('ab'), type: 'image/png' }] },
    { id: 'x_q2', job: 'grade', prompt: { fixed: 'F', rest: 'R' }, images: [] }, { id: 'x_s', job: 'summary', prompt: 's', images: [] }];
  assert.equal(await c.submitBatch(reqs), 'b1');
  assert.deepEqual(sent.requests.map(r => [r.custom_id, r.params.model, r.params.output_config.effort, r.params.stream]), [['x_m0', 'model-c', 'high', undefined], ['x_q2', 'model-c', 'high', undefined], ['x_s', 'model-d', 'medium', undefined]]);
  assert.ok(sent.requests[1].params.messages[0].content[0].cache_control, 'the fixed part is marked for the cache');
  const got = await c.pollBatch('b1', reqs.map(({ id, job }) => ({ id, job })));
  assert.deepEqual(got.x_q2.value, { parts: [] }); assert.equal(got.x_q2.usage.batch, true);
  assert.equal(got.x_m0.error.code, 'bad_request'); assert.equal(got.x_s.error.code, 'batch_missing');
});
