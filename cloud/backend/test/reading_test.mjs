// "בכתב ברור" (C10): a page read into typed lines only when she asks, kept, read again when the page turns; her choice
// for an unsure word is kept and changes no grade.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.js';
import { png } from './fixtures.mjs';
import { FakeClaude } from '../src/claude.js';
import { toLines } from '../src/reading.js';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-read-'));
const fake = new FakeClaude();
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-r:tr:teacher' }, claude: fake, log: () => {} });
const { port } = await app.listen(0);
after(async () => { await app.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
const call = async (method, p, body, raw) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { authorization: 'Bearer tok-r', ...(raw ? { 'content-type': 'image/png' } : body ? { 'content-type': 'application/json' } : {}) }, body: raw || (body ? JSON.stringify(body) : undefined) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const PNG = png(1000, 1400);

test('the page is read when she asks, once, and again after it is turned; a chosen word is kept and no grade changes', async () => {
  const ex = (await call('POST', '/api/v1/exams', { title: 'קריאה', cls: 'יא 1' })).body;
  const s = (await call('POST', `/api/v1/exams/${ex.id}/papers`, { name: 'נועה כהן' })).body;
  assert.equal((await call('POST', `/api/v1/exams/${ex.id}/papers/${s.id}/pages`, null, PNG)).status, 200);
  const R = `/api/v1/exams/${ex.id}/papers/${s.id}/pages/1/reading`;
  assert.deepEqual((await call('GET', R)).body, { reading: null }, 'not read until she asks');
  const before = fake.calls.length;
  const r = (await call('POST', R)).body.reading;
  assert.equal(fake.calls.length, before + 1); assert.equal(fake.calls.at(-1).job, 'read'); assert.equal(fake.calls.at(-1).tier, 'default');
  assert.ok(!fake.calls.at(-1).text.includes('נועה'), 'the student\'s name is never in the prompt');
  assert.equal(r.lines.length, 3); assert.ok(r.lines.every(l => l.box.length === 4));
  const u = r.lines.findIndex(l => l.unsure.length); assert.deepEqual(r.lines[u].unsure[0], { text: '5/4', alt: ['5/9'] });
  assert.equal((await call('POST', R)).body.reading.at, r.at, 'kept: no second call'); assert.equal(fake.calls.length, before + 1);
  const c = (await call('POST', R + '/choose', { line: u, word: 0, text: '5/9' })).body.reading;
  assert.equal(c.lines[u].text, 'S = 5/9'); assert.equal(c.lines[u].unsure[0].chosen, '5/9'); assert.deepEqual(c.lines[u].unsure[0].alt, ['5/4']);
  assert.equal((await call('GET', R)).body.reading.lines[u].text, 'S = 5/9', 'her choice is kept');
  const paper = (await call('GET', `/api/v1/exams/${ex.id}/papers/${s.id}`)).body;
  assert.deepEqual(paper.results || {}, {}, 'no grade changes');
  assert.equal((await call('POST', R + '/choose', { line: 9, word: 0, text: 'x' })).status, 404);
  await call('POST', `/api/v1/exams/${ex.id}/papers/${s.id}/pages/1/rotate`, { by: 90 });
  assert.deepEqual((await call('GET', R)).body, { reading: null }, 'a turned page is read again');
});

test('positions: pixels of each band → page units, in order, the name line and a doubled line dropped', () => {
  const used = [{ w: 1000, h: 700, y0: 0, y1: 700 }, { w: 1000, h: 700, y0: 660, y1: 1360 }];
  const lines = toLines({ lines: [
    { img: 2, box: [100, 100, 500, 150], text: 'x = 2', dir: 'ltr' },
    { img: 1, box: [100, 50, 500, 90], text: '', dir: 'rtl' },
    { img: 1, box: [100, 680, 500, 700], text: 'y = 1', unsure: [{ text: 'q', alt: ['p'] }] },
    { img: 2, box: [100, 15, 500, 40], text: 'y = 1' }] }, used, 1);
  assert.deepEqual(lines.map(l => [l.text, l.box[1]]), [['y = 1', 675], ['x = 2', 760]]);
  assert.deepEqual(lines[0].unsure, [], 'an unsure word that is not in the line is dropped');
});
