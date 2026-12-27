// Backups (D2): the store's files exactly as they are on disk, sealed (AES-256-GCM, BODEKET_DATA_KEY), in one file. A
// backup is as safe as the store: without the key it cannot be read. Restoring writes into an empty folder only, checks
// every file's hash, and `verify` opens every file with the key, so a backup is known to be good before it is needed.
//   node src/backup.js backup  [dataDir] [outFile]
//   node src/backup.js verify  <file>               (needs BODEKET_DATA_KEY, or BODEKET_DEV=1)
//   node src/backup.js restore <file> <emptyDir>
// The server makes one a day by itself when BODEKET_BACKUP_DIR is set, and keeps the last BODEKET_BACKUP_KEEP (14).
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { FileStore, keyFromEnv } from './store.js';

const MAGIC = 'BODEKET-BACKUP-1\n';

async function walk(root, rel = '') {
  const out = [];
  let names; try { names = await fs.readdir(path.join(root, rel), { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return out; throw e; }
  for (const d of names.sort((a, b) => a.name.localeCompare(b.name))) {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...await walk(root, r));
    else if (d.isFile() && !d.name.endsWith('.tmp')) out.push(r);   // a write in progress is not part of the store yet
  }
  return out;
}
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

/** one file: MAGIC, a line of JSON (the list: path, size, sha256), then the files' bytes in that order */
export async function backup(dataDir, outFile) {
  const files = [], bufs = [];
  for (const rel of await walk(dataDir)) { const b = await fs.readFile(path.join(dataDir, rel)); files.push({ path: rel, size: b.length, sha256: sha(b) }); bufs.push(b); }
  const head = Buffer.from(MAGIC + JSON.stringify({ created: new Date().toISOString(), files }) + '\n');
  await fs.mkdir(path.dirname(outFile), { recursive: true });
  const tmp = outFile + '.tmp'; await fs.writeFile(tmp, Buffer.concat([head, ...bufs])); await fs.rename(tmp, outFile);
  return { files: files.length, bytes: bufs.reduce((a, b) => a + b.length, 0), file: outFile };
}

/** read a backup: its list and each file's bytes, every hash checked */
export async function read(file) {
  const all = await fs.readFile(file);
  if (all.subarray(0, MAGIC.length).toString() !== MAGIC) throw new Error('not a בודקת backup');
  const nl = all.indexOf(10, MAGIC.length), head = JSON.parse(all.subarray(MAGIC.length, nl).toString('utf8'));
  let at = nl + 1; const out = [];
  for (const f of head.files) {
    if (/(^|\/)\.\.(\/|$)/.test(f.path) || path.isAbsolute(f.path)) throw new Error(`a path that climbs out: ${f.path}`);
    const b = all.subarray(at, at + f.size); at += f.size;
    if (b.length !== f.size || sha(b) !== f.sha256) throw new Error(`damaged: ${f.path}`);
    out.push({ ...f, buf: b });
  }
  return { created: head.created, files: out };
}

/** open every file with the key: the backup can be read, not only copied */
export async function verify(file, key) {
  const { created, files } = await read(file), s = new FileStore({ dir: '.', key });
  let docs = 0;
  for (const f of files) { const plain = s.open(f.buf); if (f.path.startsWith('docs/')) { JSON.parse(plain.toString('utf8')); docs++; } }
  return { created, files: files.length, docs };
}

/** into an empty folder only: a restore never mixes with live data */
export async function restore(file, dir) {
  const { files } = await read(file);
  let there = []; try { there = await fs.readdir(dir); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (there.length) throw new Error(`${dir} is not empty: restore into an empty folder, then point BODEKET_DATA_DIR at it`);
  for (const f of files) { const to = path.join(dir, f.path); await fs.mkdir(path.dirname(to), { recursive: true }); await fs.writeFile(to, f.buf); }
  return { files: files.length };
}

/** the server's own: one backup a day into BODEKET_BACKUP_DIR, the last `keep` kept */
export async function daily(dataDir, outDir, keep = 14) {
  const name = `bodeket-${new Date().toISOString().slice(0, 10)}.bkp`, out = path.join(outDir, name);
  const r = await backup(dataDir, out);
  const old = (await fs.readdir(outDir)).filter(n => /^bodeket-\d{4}-\d{2}-\d{2}\.bkp$/.test(n)).sort().slice(0, -keep);
  for (const n of old) await fs.rm(path.join(outDir, n), { force: true });
  return r;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [cmd, a, b] = process.argv.slice(2), here = path.dirname(fileURLToPath(import.meta.url));
  const run = { backup: () => backup(a || path.resolve(here, '../.data'), b || `bodeket-${new Date().toISOString().slice(0, 10)}.bkp`),
    verify: () => verify(a, keyFromEnv()), restore: () => restore(a, b) }[cmd];
  if (!run || (cmd !== 'backup' && !a) || (cmd === 'restore' && !b)) { console.error('node src/backup.js backup [dataDir] [outFile] | verify <file> | restore <file> <emptyDir>'); process.exit(2); }
  run().then(r => console.log(JSON.stringify(r)), e => { console.error(String(e.message || e)); process.exit(1); });
}
