// The owner's security checklist (the 17 points, 28.12; cloud/docs/SECURITY.md): what this round added, each one tested.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';
import { libs, LIBS } from '../src/libs.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dirs = [];
const start = async (env, log = () => {}) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-list-')); dirs.push(dir);
  const app = createApp({ env: { BODEKET_DATA_DIR: dir, ...env }, claude: new FakeClaude({ delayMs: 1 }), log });
  return { app, dir, base: `http://127.0.0.1:${(await app.listen(0)).port}` };
};
const apps = [];
after(async () => { for (const a of apps) await a.close(); for (const d of dirs) await fs.rm(d, { recursive: true, force: true, maxRetries: 5 }); });
const KEY = 'ab'.repeat(32);

test('the libraries come from this site, exactly the files that were tested; nothing else is served there', async () => {
  const { app, base } = await start({ BODEKET_DEV: '1' }); apps.push(app);
  for (const rel of Object.keys(LIBS)) assert.equal((await fetch(`${base}/lib/${rel}`)).status, 200, rel);
  for (const p of ['/lib/../src/server.js', '/lib/pdf.js/3.11.174/LICENSE.txt', '/lib/jszip/3.10.0/jszip.min.js']) assert.equal((await fetch(base + p)).status, 404, p);
  const page = await (await fetch(base + '/app/')).text();          // the app she uses: its libraries and fonts from here too
  assert.ok(!/cdnjs|googleapis/.test(page) && page.includes('/lib/pdf.js/') && page.includes('/v2/ui/fonts/fonts.css'));
  for (const p of ['/app/', '/v2/']) assert.ok(!/cdnjs|google/.test((await fetch(base + p)).headers.get('content-security-policy')), p);
  // a file changed on disk is not served
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-libs-')); dirs.push(dir);
  const rel = 'jszip/3.10.1/jszip.min.js', src = path.resolve(here, '../../frontend/vendor', rel);
  await fs.mkdir(path.dirname(path.join(dir, rel)), { recursive: true }); await fs.writeFile(path.join(dir, rel), Buffer.concat([await fs.readFile(src), Buffer.from('\n//x')]));
  assert.equal(await libs(dir).get(rel), null);
});

test('the test screens (/skeleton/) only in development', async () => {
  const dev = await start({ BODEKET_DEV: '1' }); apps.push(dev.app);
  assert.equal((await fetch(dev.base + '/skeleton/')).status, 200);
  const real = await start({ BODEKET_DATA_KEY: KEY, BODEKET_DEV_TOKENS: 'a-long-enough-code:t1:admin' }); apps.push(real.app);
  assert.equal((await fetch(real.base + '/skeleton/')).status, 404);
  assert.equal((await fetch(real.base + '/skeleton/index.html')).status, 404);
});

test('a question, a mark, a page: numbers only in the path', async () => {
  const { app, base } = await start({ BODEKET_DEV: '1' }); apps.push(app);
  const H = { Authorization: 'Bearer dev-teacher', 'Content-Type': 'application/json' };
  const eid = (await (await fetch(base + '/api/v1/exams', { method: 'POST', headers: H, body: JSON.stringify({ title: 'x' }) })).json()).id;
  for (const q of ['__proto__', 'constructor', '1e3', 'x'])
    assert.equal((await fetch(`${base}/api/v1/exams/${eid}/papers/s/questions/${q}`, { method: 'PUT', headers: H, body: '{}' })).status, 404, q);
});

test('a code never used expires after 7 days; one used goes on working', async () => {
  const { app, base } = await start({ BODEKET_DEV: '1', BODEKET_DEV_TOKENS: 'own-code-long:owner:admin' }); apps.push(app);
  const H = { Authorization: 'Bearer own-code-long', 'Content-Type': 'application/json' };
  const make = async name => (await (await fetch(base + '/api/v1/admin/codes', { method: 'POST', headers: H, body: JSON.stringify({ name }) })).json());
  const a = await make('לא נכנסה'), b = await make('נכנסה');
  const signIn = t => fetch(base + '/api/v1/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: t }) });
  assert.equal((await signIn(b.code)).status, 204);
  assert.ok(a.expires > Date.now() + 6 * 864e5);
  // eight days on
  const real = Date.now; Date.now = () => real() + 8 * 864e5;
  try {
    assert.equal((await signIn(a.code)).status, 401, 'never used: expired');
    assert.equal((await signIn(b.code)).status, 204, 'used: still works');
    const list = await (await fetch(base + '/api/v1/admin/codes', { headers: H })).json();
    assert.ok(list.find(c => c.id === a.id).expires < Date.now() && list.find(c => c.id === b.id).expires === null);
  } finally { Date.now = real; }
});

test('behind https, plain http is sent to https', async () => {
  const { app, base } = await start({ BODEKET_DEV: '1', BODEKET_HTTPS: '1', BODEKET_TRUST_PROXY: '1' }); apps.push(app);
  const r = await fetch(base + '/v2/?a=1', { redirect: 'manual', headers: { 'X-Forwarded-Proto': 'http' } });
  assert.equal(r.status, 308); assert.match(r.headers.get('location'), /^https:\/\/127\.0\.0\.1:\d+\/v2\/\?a=1$/);
  assert.equal((await fetch(base + '/v2/', { redirect: 'manual', headers: { 'X-Forwarded-Proto': 'https' } })).status, 200);
});

test('someone trying code after code: an alert, by kind only', async () => {
  const sent = [];
  const { app, base } = await start({ BODEKET_DEV: '1' }, (...a) => { if (a[0] === 'alert') sent.push(a[1]); }); apps.push(app);
  for (let i = 0; i < 12; i++) await fetch(base + '/api/v1/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'guess-' + i }) });
  assert.equal(sent.length, 1); assert.match(sent[0], /signin_limited/); assert.ok(!/guess/.test(sent[0]));
});

test('a short code of her own is warned about when the server starts with real data', async () => {
  const said = [];
  const { app } = await start({ BODEKET_DATA_KEY: KEY, BODEKET_DEV_TOKENS: 'short:t1:admin' }, (...a) => said.push(a.join(' '))); apps.push(app);
  assert.ok(said.some(s => /fewer than 12 characters/.test(s)));
});

test('a folder sealed with another key: the server says so, and how to go on', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-key-')); dirs.push(dir);
  const a = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir }, claude: new FakeClaude(), log: () => {} });   // the development key
  await a.store.put(['sys', 'codes', 'c1'], { name: 'x', tid: 't', hash: 'h', created: Date.now() });
  const b = createApp({ env: { BODEKET_DATA_DIR: dir, BODEKET_DATA_KEY: KEY, BODEKET_DEV_TOKENS: 'a-long-enough-code:t1:admin' }, claude: new FakeClaude(), log: () => {} });
  await assert.rejects(() => b.listen(0), e => /encrypted with another key/.test(e.message) && /BODEKET_DATA_DIR/.test(e.message));
  await b.close().catch(() => {});
});

test('a library whose line ends git turned into CRLF (Windows) is still served, as it was tested', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-crlf-')); dirs.push(dir);
  const rel = 'jszip/3.10.1/jszip.min.js', src = await fs.readFile(path.resolve(here, '../../frontend/vendor', rel));
  await fs.mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
  await fs.writeFile(path.join(dir, rel), Buffer.from(src.toString('latin1').replace(/\n/g, '\r\n'), 'latin1'));
  const got = await libs(dir).get(rel);
  assert.ok(got && got.equals(src));
});
