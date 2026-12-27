// Storage: documents (JSON, by path, as in the artifact's db) and blobs (page images).
// Every path is inside one teacher's space: t/<teacherId>/..., so one teacher's request can never name another's data.
//
// This is the local skeleton: files on disk, each one encrypted with AES-256-GCM (encryption at rest, with the key
// outside the data folder). In the cloud the same interface sits on Postgres (documents) and object storage (blobs);
// see cloud/PLAN.md. Nothing outside this file knows how data is kept.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const SAFE = /^[\w.-]{1,120}$/;                 // one path segment: ids, never "..", never a slash
export class Conflict extends Error { constructor(v) { super('version conflict'); this.code = 'conflict'; this.version = v; } }

export class FileStore {
  /** @param {{ dir: string, key: Buffer }} o  key: 32 bytes. Without one the store refuses to start. */
  constructor({ dir, key }) {
    if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('FileStore needs a 32-byte key (BODEKET_DATA_KEY, 64 hex characters)');
    this.dir = path.resolve(dir); this.key = key; this.queues = new Map();
    this.cache = new Map(); this.cacheMax = 20000;              // documents read, decrypted once (one server owns the folder): kept in step by every write
    this.gen = new Map(); this.epoch = 0;                       // epoch: a whole tree deleted                                       // writes per file: a read that a write overtook is not kept (it may be the old text)
  }
  file(kind, segs) {
    for (const s of segs) if (!SAFE.test(String(s)) || /^\.+$/.test(String(s))) throw Object.assign(new Error('bad path segment: ' + s), { code: 'bad_path' });
    return path.join(this.dir, kind, ...segs.map(String));
  }
  seal(buf) {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const body = Buffer.concat([c.update(buf), c.final()]);
    return Buffer.concat([Buffer.from('BDK1'), iv, c.getAuthTag(), body]);
  }
  open(buf) {
    if (buf.subarray(0, 4).toString() !== 'BDK1') throw new Error('not a sealed file');
    const d = crypto.createDecipheriv('aes-256-gcm', this.key, buf.subarray(4, 16));
    d.setAuthTag(buf.subarray(16, 32));
    try { return Buffer.concat([d.update(buf.subarray(32)), d.final()]); }
    catch { throw Object.assign(new Error(`${this.dir} was sealed with another key`), { code: 'wrong_key' }); }   // not this BODEKET_DATA_KEY
  }
  async write(f, buf) {                          // write whole, then rename: a crash never leaves half a file
    await fs.mkdir(path.dirname(f), { recursive: true });
    const tmp = f + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    await fs.writeFile(tmp, this.seal(buf)); await fs.rename(tmp, f);
  }
  async read(f) { try { return this.open(await fs.readFile(f)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
  /* one change at a time per document, so a read-modify-write never loses another */
  serial(key, fn) { const run = (this.queues.get(key) || Promise.resolve()).then(fn, fn); this.queues.set(key, run.catch(() => {})); return run; }

  /* ---------------- documents: { ...data, id, _v } */
  async get(segs) {
    const f = this.file('docs', segs) + '.json';
    if (this.cache.has(f)) { const t = this.cache.get(f); return t == null ? null : JSON.parse(t); }   // a copy: callers may change it
    const g = this.gen.get(f) || 0, e = this.epoch, b = await this.read(f), t = b ? b.toString('utf8') : null;
    if ((this.gen.get(f) || 0) === g && this.epoch === e) this.remember(f, t);
    return t == null ? null : JSON.parse(t);
  }
  wrote(f) { this.gen.set(f, (this.gen.get(f) || 0) + 1); }
  remember(f, t) { if (this.cache.size >= this.cacheMax) this.cache.delete(this.cache.keys().next().value); this.cache.set(f, t); }
  async list(segs) {
    let names; try { names = await fs.readdir(this.file('docs', segs)); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
    const out = [];
    for (const n of names.filter(n => n.endsWith('.json')).sort()) { const d = await this.get([...segs, n.slice(0, -5)]); if (d) out.push(d); }
    return out;
  }
  /** put the whole document. ifVersion: refuse (Conflict) when someone else changed it since that version. */
  put(segs, data, ifVersion) {
    return this.serial(segs.join('/'), async () => {
      const now = await this.get(segs);
      if (ifVersion != null && (now?._v || 0) !== +ifVersion) throw new Conflict(now?._v || 0);
      const doc = { ...data, id: String(segs.at(-1)), _v: (now?._v || 0) + 1 }, t = JSON.stringify(doc), f = this.file('docs', segs) + '.json';
      this.wrote(f); await this.write(f, Buffer.from(t)); this.wrote(f); this.remember(f, t);
      return doc;
    });
  }
  /** change some fields; fn(doc) may return the new fields instead of an object */
  patch(segs, fields, ifVersion) {
    return this.serial(segs.join('/'), async () => {
      const now = await this.get(segs);
      if (!now) return null;
      if (ifVersion != null && (now._v || 0) !== +ifVersion) throw new Conflict(now._v || 0);
      const add = typeof fields === 'function' ? fields(structuredClone(now)) : fields;
      const doc = { ...now, ...add, id: now.id, _v: (now._v || 0) + 1 }, t = JSON.stringify(doc), f = this.file('docs', segs) + '.json';
      this.wrote(f); await this.write(f, Buffer.from(t)); this.wrote(f); this.remember(f, t);
      return doc;
    });
  }
  async del(segs) { const f = this.file('docs', segs) + '.json'; this.wrote(f); await fs.rm(f, { force: true }); this.wrote(f); this.cache.delete(f); }
  /** delete a document and everything under it (an exam with its papers) */
  async delTree(segs) { await this.del(segs); const d = this.file('docs', segs); this.epoch++; await fs.rm(d, { recursive: true, force: true }); this.epoch++; for (const k of [...this.cache.keys()]) if (k.startsWith(d + path.sep)) { this.wrote(k); this.cache.delete(k); } }

  /* ---------------- blobs (page images) */
  async putBlob(segs, buf) { await this.write(this.file('blobs', segs), buf); }
  async getBlob(segs) { return this.read(this.file('blobs', segs)); }
  async delBlob(segs) { await fs.rm(this.file('blobs', segs), { force: true }); }
  async delBlobTree(segs) { await fs.rm(this.file('blobs', segs), { recursive: true, force: true }); }
}

/** a key from BODEKET_DATA_KEY (64 hex characters). In production it comes from the host's secret manager / KMS. */
export function keyFromEnv(env = process.env) {
  const k = env.BODEKET_DATA_KEY || '';
  if (/^[0-9a-f]{64}$/i.test(k)) return Buffer.from(k, 'hex');
  if (String(env.BODEKET_DEV || '').trim() === '1') return crypto.createHash('sha256').update('bodeket-dev-only-key').digest();   // local runs only (trimmed: Windows cmd keeps the space in "set X=1 && …")
  throw new Error('Set BODEKET_DATA_KEY to 64 hex characters (openssl rand -hex 32), or BODEKET_DEV=1 for a local run');
}
