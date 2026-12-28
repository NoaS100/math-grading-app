// Grading costs money, so a paper is graded only when she chose to (the Chrome pass, 28.12: right after "הכול עד מחר, בחצי
// מחיר" a full-price job started, and page sorting cost more). Rolling grading (two papers ready ahead of her) goes on only
// with papers she sent for grading now: never one in the half-price batch, never one uploaded and not sent. And work in the
// background (bringing papers up to date, the next ones ready) runs only when she turned it on.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC, NAMES } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';

let dir, app, base, fake, eid;
const sids = [];
async function call(method, p, body) {
  const r = await fetch(base + '/api/v1' + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return (r.headers.get('content-type') || '').includes('json') ? r.json() : null;
}
async function until(fn, ms = 15000) { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 30)); } }
const idle = () => until(async () => { await new Promise(r => setTimeout(r, 80)); return (await call('GET', '/jobs')).every(j => !['queued', 'running'].includes(j.status)); });

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-money-'));
  fake = new FakeClaude({ delayMs: 2 });
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: fake, log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
  eid = (await call('POST', '/exams', { title: 'מבחן' })).id;
  await call('PUT', `/exams/${eid}/rubric`, { text: RUBRIC });
  await call('POST', `/exams/${eid}/understanding`); await idle();
  await call('POST', `/exams/${eid}/confirm`, {});
  for (const name of NAMES) {
    const s = await call('POST', `/exams/${eid}/papers`, { name }); sids.push(s.id);
    await fetch(`${base}/api/v1/exams/${eid}/papers/${s.id}/pages`, { method: 'POST', headers: { Authorization: 'Bearer tok-a', 'Content-Type': 'image/png' }, body: png(850, 1100) });
  }
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

test('one paper sent now, one in the batch, two not sent: approving the first grades nothing else at full price', async () => {
  await call('POST', `/exams/${eid}/runs`, { papers: [sids[0]] }); await idle();
  assert.equal((await call('GET', `/exams/${eid}/papers/${sids[0]}`)).status, 'review');
  await app.store.patch(['t', 'ta', 'exams', eid, 'papers', sids[1]], { batch: 'job-x', status: 'running' });   // taken by a batch
  const n = fake.calls.length;
  await call('POST', `/exams/${eid}/papers/${sids[0]}/open`);
  await call('POST', `/exams/${eid}/papers/${sids[0]}/approve`); await idle();
  const after = fake.calls.slice(n).filter(c => ['map', 'grade', 'cross'].includes(c.job));
  assert.equal(after.length, 0, `nothing graded or sorted without her: ${after.map(c => c.job).join(', ')}`);
  const ps = await call('GET', `/exams/${eid}/papers`);
  assert.deepEqual(ps.filter(s => s.id !== sids[0]).map(s => s.status), ['running', 'new', 'new']);
});

test('a correction: nothing re-checked by itself; the exam says how many papers wait, and her button checks them', async () => {
  const n = fake.calls.length;
  await call('POST', `/exams/${eid}/corrections`, { kind: 'text', text: 'בשאלה 2 לא מורידים על יחידות', q: 2 }); await idle();
  const by = fake.calls.slice(n).map(c => c.job);
  assert.ok(!by.includes('grade') && !by.includes('reread') && !by.includes('map'), `no grading by itself: ${by.join(', ')}`);
  const st = await call('GET', `/exams/${eid}/stale`);
  assert.ok(st.papers >= 1, JSON.stringify(st));
  await call('POST', `/exams/${eid}/corrections/refresh-all`); await idle();
  assert.equal((await call('GET', `/exams/${eid}/stale`)).papers, 0, 'her button: all up to date');
});

test('with background work on (her setting): rolling grading goes on with the papers she sent, as before', async () => {
  await call('PUT', '/settings/grading', { background: 'auto' });
  await call('POST', `/exams/${eid}/runs`, { papers: [sids[2], sids[3]], limit: 1 }); await idle();
  const first = (await call('GET', `/exams/${eid}/papers`)).find(s => [sids[2], sids[3]].includes(s.id) && s.status === 'review');
  assert.ok(first, 'the first one now');
  await call('POST', `/exams/${eid}/papers/${first.id}/open`); await idle();      // she opens it: the next of hers is made ready
  const ps = await call('GET', `/exams/${eid}/papers`);
  assert.ok(ps.filter(s => [sids[2], sids[3]].includes(s.id)).every(s => s.status === 'review'), 'the ones she sent are graded');
});
