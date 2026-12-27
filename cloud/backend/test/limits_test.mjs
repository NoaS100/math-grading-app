// Limits (D5): the month's cost cap stops new requests to Claude (and says so, in usage); sign-in tries are limited per
// address; a paper has at most 80 pages.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-lim-'));
const fake = new FakeClaude();
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher', BODEKET_MONTH_CAP_USD: '10', BODEKET_SIGNIN_PER_10MIN: '5' }, claude: fake, log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
after(async () => { await app.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
const call = async (method, p, body, headers = {}) => { const r = await fetch(base + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body == null ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) }; };

test('the month cap: under it Claude is asked; at it nothing new is sent, and usage says so', async () => {
  assert.equal((await call('POST', '/api/v1/policy/draft', { text: 'לא להוריד על יחידות' })).status, 200, 'under the cap');
  assert.equal((await call('GET', '/api/v1/usage/summary')).body.cap.reached, false);
  const day = new Date().toISOString().slice(0, 10);
  await app.store.put(['t', 'ta', 'usage', day], { day, jobs: { grade: { n: 1, usd: 12 } }, exams: {}, models: {}, measured: true });
  const before = fake.calls.length;
  const r = await call('POST', '/api/v1/policy/draft', { text: 'לא להוריד על יחידות' });
  assert.equal(r.status, 429); assert.equal(r.body.error.code, 'cost_cap');
  assert.equal(fake.calls.length, before, 'nothing was sent');
  const u = (await call('GET', '/api/v1/usage/summary')).body.cap;
  assert.equal(u.reached, true); assert.ok(u.ils > 0 && u.spentIls > u.ils);
});

test('sign-in tries are limited', async () => {
  const tries = [];
  for (let i = 0; i < 7; i++) tries.push((await fetch(base + '/api/v1/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'guess' + i }) })).status);
  assert.deepEqual(tries.slice(0, 5), [401, 401, 401, 401, 401]); assert.equal(tries[6], 429);
});

test('a paper has at most 80 pages', async () => {
  const eid = (await call('POST', '/api/v1/exams', { title: 'דפים' })).body.id, sid = (await call('POST', `/api/v1/exams/${eid}/papers`, { name: 'נועה ברק' })).body.id;
  const page = png(20, 28);
  for (let i = 0; i < 80; i++) assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${sid}/pages`, page, { 'Content-Type': 'image/png' })).status, 200);
  const r = await call('POST', `/api/v1/exams/${eid}/papers/${sid}/pages`, page, { 'Content-Type': 'image/png' });
  assert.equal(r.status, 413); assert.equal(r.body.error.code, 'too_many_pages');
});
