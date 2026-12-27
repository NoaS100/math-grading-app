// "השאלה המקורית" (cloud/backend/src/questionnaire.js) through the API, with the fake Claude: the questionnaire's pages are
// kept with the exam, one call of the everyday model finds each question, and the screen gets its page and box.
//   node --test cloud/backend/test/questionnaire_test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';

let dir, app, base, eid, fake;
async function call(method, p, body, headers = {}) {
  const r = await fetch(base + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body == null ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  const t = r.headers.get('content-type') || '';
  return { status: r.status, body: t.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const until = async (fn, ms = 10000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };
const job = async id => until(async () => { const j = (await call('GET', '/api/v1/jobs/' + id)).body; return ['done', 'failed', 'cancelled'].includes(j.status) && j; });
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-qn-'));
  fake = new FakeClaude({ delayMs: 2 });
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: fake, log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
  eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).body.id;
  await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
  await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).body.id);
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

test('no questionnaire: the question as Claude read it, and no page', async () => {
  const o = (await call('GET', `/api/v1/exams/${eid}/questions/6/original`)).body;
  assert.equal(o.pages, 0); assert.equal(o.page, null); assert.ok(o.statement, 'the statement from the rubric reading');
  assert.equal((await call('POST', `/api/v1/exams/${eid}/questionnaire/locate`)).status, 409);
});

test('the questionnaire: kept with the exam, each question found once, with its page and box', async () => {
  const page = png(850, 1200);
  assert.equal((await call('POST', `/api/v1/exams/${eid}/questionnaire/pages`, page, { 'Content-Type': 'image/png' })).body.pages, 1);
  assert.equal((await call('POST', `/api/v1/exams/${eid}/questionnaire/pages`, Buffer.from('nope'))).status, 415);
  const img = await call('GET', `/api/v1/exams/${eid}/questionnaire/pages/1`);
  assert.equal(img.status, 200); assert.ok(img.body.equals(page));
  const n0 = fake.calls.length;
  const j = await job((await call('POST', `/api/v1/exams/${eid}/questionnaire/locate`)).body.id);
  assert.equal(j.status, 'done', JSON.stringify(j.error)); assert.equal(j.result.found, 3);
  const c = fake.calls.slice(n0); assert.equal(c.length, 1); assert.equal(c[0].job, 'locate'); assert.equal(c[0].tier, 'default'); assert.equal(c[0].images, 1);
  const o = (await call('GET', `/api/v1/exams/${eid}/questions/6/original`)).body;
  assert.equal(o.page, 1); assert.equal(o.box.length, 4); assert.ok(o.box[1] > 0 && o.box[3] <= 1000 * 1200 / 850 + 1, JSON.stringify(o.box));
  assert.equal((await call('DELETE', `/api/v1/exams/${eid}/questionnaire`)).status, 200);
  assert.equal((await call('GET', `/api/v1/exams/${eid}/questions/6/original`)).body.pages, 0);
});
