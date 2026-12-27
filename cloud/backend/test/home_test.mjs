// "המבחנים שלי" (cloud/backend/src/home.js) through the API, with the fake Claude: one summary of all her exams, the one
// that comes next and the question to start with, and every state an exam can be in.
//   node --test cloud/backend/test/home_test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC, NAMES } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';

let dir, app, base, eid, fake; const sids = [];
async function call(method, p, body, headers = {}) {
  const r = await fetch(base + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body == null ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
}
const until = async (fn, ms = 10000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };
const job = async id => until(async () => { const j = (await call('GET', '/api/v1/jobs/' + id)).body; return ['done', 'failed', 'cancelled'].includes(j.status) && j; });
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-home-'));
  fake = new FakeClaude({ delayMs: 2 });
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: fake, log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

test('the first time: nothing comes next, no exams', async () => {
  const h = (await call('GET', '/api/v1/home')).body;
  assert.deepEqual([h.next, h.exams.length, h.deleted], [null, 0, 0]);
});

test('every exam where it is, the one that waits first, and the question to start with', async () => {
  const setup = (await call('POST', '/api/v1/exams', { title: 'מתכונת אביב', cls: 'יב 1' })).body.id;
  const empty = (await call('POST', '/api/v1/exams', { title: 'בוחן ריק', cls: 'י 2' })).body.id;
  await call('PUT', `/api/v1/exams/${empty}/rubric`, { text: RUBRIC });
  await job((await call('POST', `/api/v1/exams/${empty}/understanding`)).body.id);
  await call('POST', `/api/v1/exams/${empty}/confirm`, {});
  eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).body.id;
  await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
  await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).body.id);
  await call('POST', `/api/v1/exams/${eid}/confirm`, {});
  for (const name of NAMES.slice(0, 3)) {
    const s = (await call('POST', `/api/v1/exams/${eid}/papers`, { name })).body; sids.push(s.id);
    for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' });
  }
  await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).body.id);
  let h = (await call('GET', '/api/v1/home')).body;
  assert.equal(h.next, eid);
  assert.deepEqual(h.exams.map(e => [e.title, e.state]), [['מבחן לדוגמה', 'waits'], ['מתכונת אביב', 'setup'], ['בוחן ריק', 'empty']]);
  const e = h.exams[0];
  assert.deepEqual([e.papers, e.waiting, e.approved, e.notGraded], [3, 3, 0, 0]);
  assert.ok(e.next && e.next.students >= 2, 'start where a mistake repeats: ' + JSON.stringify(e.qs));
  assert.equal(e.next.q, [...e.qs].sort((a, b) => b.most - a.most || a.q - b.q)[0].q);
  assert.equal(h.exams[1].understood, 'none');
  // her decision for the class makes it a suggestion beside the work, and the question has one thing less
  const it = (await call('GET', `/api/v1/exams/${eid}/questions/${e.next.q}/flow`)).body.items.find(i => i.tier === 'shared' && !i.done);
  await call('POST', `/api/v1/exams/${eid}/questions/${e.next.q}/flow/${it.id}/decide`, { amount: it.amount === 2 ? 1 : 2 });
  h = (await call('GET', '/api/v1/home')).body;
  assert.equal(h.suggestions, 1);
  assert.equal(h.exams[0].qs.find(x => x.q === e.next.q).open, e.qs.find(x => x.q === e.next.q).open - 1);
  // all approved: closed, with the class average, and it is the one ready to give back
  for (const sid of sids) assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${sid}/approve`, {})).status, 200);
  h = (await call('GET', '/api/v1/home')).body;
  const c = h.exams.find(x => x.eid === eid);
  assert.deepEqual([c.state, h.next, h.ready, Number.isFinite(c.avg)], ['closed', null, eid, true]);
  await call('DELETE', `/api/v1/exams/${empty}`);
  assert.equal((await call('GET', '/api/v1/home')).body.deleted, 1);
});
