// Sign-in codes (#/admin): the owner makes a code for a teacher; it is shown once and only its hash is kept; it signs in,
// sees only its own data, survives a restart, and stops working when taken back. Only the owner manages codes.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-codes-'));
const env = { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'own:owner:admin,tok-a:ta:teacher' };
let app = createApp({ env, claude: new FakeClaude(), log: () => {} }), base = `http://127.0.0.1:${(await app.listen(0)).port}`;
after(async () => { await app.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
const call = async (tok, method, p, body) => { const r = await fetch(base + p, { method, headers: { ...(tok ? { Authorization: 'Bearer ' + tok } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get('set-cookie') }; };

test('a code for a teacher: once, hashed, its own data, after a restart, and taken back', async () => {
  assert.equal((await call('tok-a', 'GET', '/api/v1/admin/codes')).status, 403, 'a teacher cannot manage codes');
  assert.equal((await call('own', 'POST', '/api/v1/admin/codes', {})).status, 400);
  const c = (await call('own', 'POST', '/api/v1/admin/codes', { name: 'המורה' })).body;
  assert.match(c.code, /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
  const list = (await call('own', 'GET', '/api/v1/admin/codes')).body;
  assert.equal(list.length, 1); assert.equal(list[0].code, undefined, 'never shown again'); assert.equal(list[0].hash, undefined);
  const raw = (await fs.readdir(path.join(dir, 'docs', 'sys', 'codes'))).length; assert.equal(raw, 1);
  assert.equal((await call(null, 'POST', '/api/v1/session', { token: 'nope' })).status, 401);
  const s = await call(null, 'POST', '/api/v1/session', { token: c.code }); assert.equal(s.status, 204); assert.match(s.cookie, /bdk=/);
  assert.ok([200, 201].includes((await call(c.code, 'POST', '/api/v1/exams', { title: 'שלי' })).status));
  assert.equal((await call('tok-a', 'GET', '/api/v1/exams')).body.length, 0, 'another teacher does not see it');
  assert.equal((await call(c.code, 'GET', '/api/v1/exams')).body.length, 1);
  assert.ok((await call('own', 'GET', '/api/v1/admin/codes')).body[0].last, 'when it was last used');
  const more = (await call('own', 'POST', '/api/v1/admin/codes', { name: 'המורה, בטלפון', like: c.id })).body;
  assert.equal((await call(more.code, 'GET', '/api/v1/exams')).body.length, 1, 'a second code for the same teacher sees the same data');
  await app.close(); app = createApp({ env, claude: new FakeClaude(), log: () => {} }); base = `http://127.0.0.1:${(await app.listen(0)).port}`;
  assert.equal((await call(c.code, 'GET', '/api/v1/exams')).status, 200, 'after a restart');
  assert.equal((await call('own', 'DELETE', `/api/v1/admin/codes/${c.id}`)).status, 200);
  assert.equal((await call(c.code, 'GET', '/api/v1/exams')).status, 401, 'taken back');
  assert.equal((await call(more.code, 'GET', '/api/v1/exams')).status, 200, 'the other code still works');
});
