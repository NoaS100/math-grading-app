// Phase 0 bridge: the artifact's own screens (app/, unchanged) on the cloud backend.
//
// The screens reach their platform only through window.claude.use(name): db, user, assets, sample, downloads (app/core.js,
// connect). cloud/frontend/legacy/platform.js implements those names in the browser over the endpoints below, so the teacher
// sees exactly the app she knows, while data, page images and Claude live on the server.
//
// What this bridge is NOT: the API of cloud/api/openapi.yaml. The screens still run the grading loop in the browser (a closed
// page still stops a run, as today) and still write whole documents. The screens move to the real API one by one
// (cloud/PLAN.md §12); then this file goes.
//
// Paths are the artifact's own: data/users/<uid>/app/... is stored under t/<teacher>/app/..., verbatim, so the migration
// import (server.js importAll) and this bridge read the same shapes. Only her own space, plus: notices/update (read; the
// owner writes) and reports/<id> (create only).
import crypto from 'node:crypto';
import { imageSize } from './images.js';
import { ClaudeError } from './claude.js';

/** which job a prompt from the screens is, for the usage records (the same markers as app/test/mock.js) */
export function guessJob(prompt) {
  const p = String(prompt);
  return /HER CORRECTION TO THE RUBRIC/.test(p) ? 'fix' : /final consistency check/.test(p) ? 'compare' : /THIS IS A SECOND LOOK/.test(p) ? 'reread'
    : /Before any paper/.test(p) ? 'understand' : /ONE student/.test(p) ? 'map' : /ALREADY GRADED/.test(p) ? 'feedback'
    : /keeps going wrong|EXAM SUMMARY DATA/.test(p) ? 'summary' : /SUGGEST RULES/.test(p) ? 'rules' : /"paths":/.test(p) ? 'path'
    : /TASK: grade question/.test(p) ? 'grade' : /STUDENT CROSSED OUT/.test(p) ? 'cross' : /labeled "ציון"/.test(p) ? 'scorebox' : /\{"why"/.test(p) ? 'why'
    : /pages, in order, of a teacher's rubric/.test(p) ? 'transcribe' : /grading skill up to date/.test(p) ? 'skill' : 'other';
}

export function compatRoutes({ r, store, space, json, body, status, HttpError }) {
  const forbidden = () => new HttpError(403, 'forbidden', 'not your data');
  /** the artifact's path → where it is stored, or refuse */
  function where(who, p, { write = false } = {}) {
    const segs = String(p || '').split('/').filter(Boolean);
    if (segs[0] === 'data' && segs[1] === 'users' && segs[3] === 'app') {
      if (segs[2] !== who.tid) throw forbidden();
      return ['t', who.tid, 'app', ...segs.slice(4)];
    }
    if (segs.join('/') === 'notices/update') { if (write && who.role !== 'admin') throw forbidden(); return ['sys', 'notices', 'update']; }
    if (segs[0] === 'reports' && segs.length === 2 && write) return ['sys', 'reports', segs[1]];
    throw forbidden();
  }
  const parity = (segs, doc) => { const n = segs.length - (segs[0] === 't' ? 3 : 1); if ((n % 2 === 0) !== doc) throw new HttpError(400, 'bad_path', doc ? 'a document path has an even number of parts' : 'a collection path has an odd number of parts'); };
  const strip = d => { if (!d) return d; const { _v, ...x } = d; return x; };

  r.get('/api/v1/compat/doc', async ({ who, query }) => {
    const segs = where(who, query.get('p')); parity(segs, true);
    const d = await store.get(segs); return { exists: !!d, data: strip(d) ?? null };
  });
  r.put('/api/v1/compat/doc', async ({ who, query, req }) => {
    const segs = where(who, query.get('p'), { write: true }); parity(segs, true);
    if (segs[1] === 'reports' && await store.get(segs)) throw forbidden();          // a report is written once
    await store.put(segs, await json(req, 20 * 1024 * 1024)); return { ok: true };
  });
  r.patch('/api/v1/compat/doc', async ({ who, query, req }) => {                     // update: top-level fields, as the platform does
    const segs = where(who, query.get('p'), { write: true }); parity(segs, true);
    const fields = await json(req, 20 * 1024 * 1024);
    const d = await store.patch(segs, fields); if (!d) throw new HttpError(404, 'not_found', 'no such document');
    return { ok: true };
  });
  r.del('/api/v1/compat/doc', async ({ who, query }) => {
    const segs = where(who, query.get('p'), { write: true }); parity(segs, true);
    await store.del(segs); return { ok: true };
  });
  r.get('/api/v1/compat/collection', async ({ who, query }) => {
    const segs = where(who, query.get('p')); parity(segs, false);
    return (await store.list(segs)).map(d => ({ id: d.id, data: strip(d) }));
  });

  /* assets: the page images (and screenshots for problem reports) */
  r.post('/api/v1/compat/assets', async ({ who, req }) => {
    const buf = await body(req, 12 * 1024 * 1024), size = imageSize(buf);
    if (!size) throw new HttpError(415, 'not_an_image', 'send an image (JPEG or PNG)');
    const id = 'a' + Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
    await store.putBlob(['t', who.tid, 'assets', id], buf);
    await store.patch(['t', who.tid, 'meta', 'assets'], x => ({ bytes: (x.bytes || 0) + buf.length })) || await store.put(['t', who.tid, 'meta', 'assets'], { bytes: buf.length });
    return { id, sizeBytes: buf.length, contentType: size.type };
  });
  r.get('/api/v1/compat/assets', async ({ who }) => ({ assets: [], usage: { bytes: (await store.get(['t', who.tid, 'meta', 'assets']))?.bytes || 0 } }));
  r.del('/api/v1/compat/assets/{id}', async ({ who, p }) => { await store.delBlob(['t', who.tid, 'assets', p.id]); return { ok: true }; });

  /* Claude, called by the server for the screens. The screens choose the tier (complex / default), as with `sample` today. */
  r.post('/api/v1/compat/sample', async ({ who, req, res }) => {
    const b = await json(req, 60 * 1024 * 1024);
    const images = (Array.isArray(b.images) ? b.images : []).slice(0, 20).map(i => ({ type: i.type || 'image/jpeg', data: Buffer.from(String(i.data || ''), 'base64') }));
    const ctl = new AbortController(); res.on('close', () => { if (!res.writableEnded) ctl.abort(); });   // she left or pressed stop
    try {
      const value = await space(who.tid).ask(guessJob(b.prompt), String(b.prompt || ''), images, ctl.signal, null, b.modelTier === 'default' ? 'default' : 'complex');
      return { value };
    } catch (e) {
      const code = e instanceof ClaudeError ? e.code : e?.code || 'error';
      return status(code === 'rate_limited' ? 429 : 502, { error: { code, message: String(e?.message || code).slice(0, 300), retryAfter: e?.retryAfter ?? null } });
    }
  });

  /** GET /_blob/<id>: a page image, for <img src> (signed in by cookie) */
  return async function blob(who, id) {
    if (!/^[\w-]{1,80}$/.test(id)) return null;
    const buf = await store.getBlob(['t', who.tid, 'assets', id]);
    return buf && { raw: buf, type: imageSize(buf)?.type || 'application/octet-stream' };
  };
}
