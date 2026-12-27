// Security (D1): headers on every answer, the cookie Secure behind https, one teacher never reaches another's data, paths
// that try to climb out are refused, and the owner's screens are the owner's.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-sec-'));
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher,tok-b:tb:teacher', BODEKET_HTTPS: '1' }, claude: new FakeClaude(), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
after(async () => { await app.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
const call = async (tok, method, p, body) => { const r = await fetch(base + p, { method, headers: { ...(tok ? { Authorization: 'Bearer ' + tok } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, h: r.headers, body: await r.json().catch(() => null) }; };

test('headers, and the cookie behind https', async () => {
  const r = await fetch(base + '/v2/');
  for (const [k, v] of [['x-frame-options', 'DENY'], ['x-content-type-options', 'nosniff'], ['referrer-policy', 'no-referrer'], ['strict-transport-security', 'max-age=31536000']]) assert.equal(r.headers.get(k), v, k);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  const s = await fetch(base + '/api/v1/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'tok-a' }) });
  assert.match(s.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Path=\/; Secure/);
});

test('one teacher never reaches another teacher\'s exam', async () => {
  const eid = (await call('tok-a', 'POST', '/api/v1/exams', { title: 'של א' })).body.id;
  assert.equal((await call('tok-b', 'GET', `/api/v1/exams/${eid}`)).status, 404);
  assert.equal((await call('tok-b', 'PATCH', `/api/v1/exams/${eid}`, { title: 'x' })).status, 404);
  assert.equal((await call('tok-b', 'GET', '/api/v1/exams')).body.length, 0);
  assert.equal((await call(null, 'GET', '/api/v1/exams')).status, 401);
});

test('paths that climb out are refused', async () => {
  for (const p of ['/v2/../backend/src/server.js', '/v2/%2e%2e/%2e%2e/backend/.data', '/app/../cloud/backend/src/store.js', '/v2/test/v2_test.mjs'])
    assert.notEqual((await fetch(base + p)).status, 200, p);
  assert.ok([400, 404].includes((await call('tok-a', 'GET', '/api/v1/exams/..%2F..%2Fsys')).status));
  assert.ok([400, 404].includes((await call('tok-a', 'GET', '/api/v1/exams/a.b..c')).status));
});

test('the owner\'s screens are the owner\'s', async () => {
  assert.equal((await call('tok-a', 'GET', '/api/v1/admin/codes')).status, 403);
  assert.equal((await call('tok-a', 'POST', '/api/v1/admin/codes', { name: 'x' })).status, 403);
});
