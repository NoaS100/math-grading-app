// Setting up an exam (cloud/design/concepts/setup2.html) through the API, with the fake Claude: an exam without a name gets
// Claude's, a PDF rubric is copied into text first, and the questionnaire is located in the same job.
//   node --test cloud/backend/test/setup_test.mjs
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
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-setup-'));
  fake = new FakeClaude({ delayMs: 2 });
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: fake, log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

test('a PDF rubric and a questionnaire: copied, read and located in one job; the name comes from Claude', async () => {
  const ex = (await call('POST', '/api/v1/exams', { cls: 'יא 5' })).body;
  assert.equal(ex.title, 'מבחן חדש');
  for (const [k, first] of [[0, '1'], [1, '']]) assert.equal((await call('POST', `/api/v1/exams/${ex.id}/rubric/pages?first=${first}&name=${encodeURIComponent('מחוון.pdf')}`, png(850, 1100), { 'Content-Type': 'image/png' })).body.pages, k + 1);
  await call('POST', `/api/v1/exams/${ex.id}/questionnaire/pages`, png(850, 1100), { 'Content-Type': 'image/png' });
  const j = await job((await call('POST', `/api/v1/exams/${ex.id}/understanding`)).body.id);
  assert.equal(j.status, 'done', JSON.stringify(j.error));
  const jobs = fake.calls.map(c => c.job);
  assert.deepEqual(jobs, ['transcribe', 'understand', 'locate']);
  assert.equal(fake.calls[0].images, 2);
  assert.equal(fake.calls[1].images, 1, 'the questionnaire goes with the rubric, as in the app');
  const e2 = (await call('GET', `/api/v1/exams/${ex.id}`)).body;
  assert.deepEqual([e2.title, e2.status, e2.understanding.questions.map(q => q.q)], ['מבחן לדוגמה', 'setup', [1, 2]]);
  assert.ok(Object.keys(e2.questionnaire.where).length >= 1, 'located');
  assert.match((await call('GET', `/api/v1/exams/${ex.id}/rubric`)).body.text, /שאלה 2 – סדרות/);
});

test('a name she gives stays, and a text rubric replaces the PDF', async () => {
  const ex = (await call('POST', '/api/v1/exams', {})).body;
  await call('PATCH', `/api/v1/exams/${ex.id}`, { title: 'מתכונת חורף' });
  await call('POST', `/api/v1/exams/${ex.id}/rubric/pages?first=1`, png(850, 1100), { 'Content-Type': 'image/png' });
  await call('PUT', `/api/v1/exams/${ex.id}/rubric`, { text: RUBRIC, name: 'מחוון.docx' });
  fake.calls.length = 0;
  await job((await call('POST', `/api/v1/exams/${ex.id}/understanding`)).body.id);
  assert.deepEqual(fake.calls.map(c => c.job), ['understand']);
  const e2 = (await call('GET', `/api/v1/exams/${ex.id}`)).body;
  assert.deepEqual([e2.title, e2.rubricName, e2.rubricPages.length], ['מתכונת חורף', 'מחוון.docx', 0]);
});
