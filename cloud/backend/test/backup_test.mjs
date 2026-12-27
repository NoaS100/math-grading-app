// Backups (D2): a backup of a store with an exam and a page; verify opens every file with the key, a wrong key fails;
// restore goes into an empty folder only, and the restored store reads the same; the server makes its daily one.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';
import { FileStore } from '../src/store.js';
import { backup, verify, restore } from '../src/backup.js';
import { png } from './fixtures.mjs';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-bk-')), data = path.join(root, 'data'), bk = path.join(root, 'backups');
const KEY = crypto.randomBytes(32).toString('hex');
after(async () => { await fs.rm(root, { recursive: true, force: true, maxRetries: 5 }); });

test('backup, verify, restore, and the daily one', async () => {
  const app = createApp({ env: { BODEKET_DATA_DIR: data, BODEKET_DATA_KEY: KEY, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher', BODEKET_BACKUP_DIR: bk }, claude: new FakeClaude(), log: () => {} });
  const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
  const H = { Authorization: 'Bearer tok-a', 'Content-Type': 'application/json' };
  const eid = (await (await fetch(base + '/api/v1/exams', { method: 'POST', headers: H, body: JSON.stringify({ title: 'גיבוי' }) })).json()).id;
  const sid = (await (await fetch(base + `/api/v1/exams/${eid}/papers`, { method: 'POST', headers: H, body: JSON.stringify({ name: 'נועה ברק' }) })).json()).id;
  await fetch(base + `/api/v1/exams/${eid}/papers/${sid}/pages`, { method: 'POST', headers: { ...H, 'Content-Type': 'image/png' }, body: png(40, 56) });
  await app.close();
  assert.equal((await fs.readdir(bk)).filter(n => n.endsWith('.bkp')).length, 1, 'the server made its daily backup');

  const file = path.join(root, 'one.bkp'), r = await backup(data, file);
  assert.ok(r.files >= 3);
  const raw = await fs.readFile(file);
  assert.ok(!raw.includes(Buffer.from('נועה ברק')) && !raw.includes(Buffer.from('גיבוי')), 'still sealed: no name in the backup');
  const v = await verify(file, Buffer.from(KEY, 'hex')); assert.equal(v.files, r.files); assert.ok(v.docs >= 2);
  await assert.rejects(verify(file, crypto.randomBytes(32)), 'a wrong key cannot read it');
  await assert.rejects(restore(file, data), /not empty/, 'never over live data');
  const to = path.join(root, 'restored'); assert.equal((await restore(file, to)).files, r.files);
  const s = new FileStore({ dir: to, key: Buffer.from(KEY, 'hex') });
  assert.equal((await s.get(['t', 'ta', 'exams', eid])).title, 'גיבוי');
  assert.equal((await s.get(['t', 'ta', 'exams', eid, 'papers', sid])).pages.length, 1);
  const bad = Buffer.from(raw); bad[bad.length - 5] ^= 0xff; await fs.writeFile(path.join(root, 'bad.bkp'), bad);
  await assert.rejects(restore(path.join(root, 'bad.bkp'), path.join(root, 'r2')), /damaged/);
});
