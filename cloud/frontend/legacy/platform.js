/* בודקת, phase 0: the platform the artifact's screens expect (window.claude.use: db, user, assets, sample, downloads),
 * implemented over the cloud backend (cloud/backend/src/compat.js). The screens in app/ are not changed at all.
 * Loaded by /app/index.html before the app's own scripts. */
(() => {
  'use strict';
  const API = '/api/v1';
  const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };   // as the platform
  const fail = async r => { let e = null; try { e = (await r.json()).error; } catch {} throw { code: e?.code || 'http_' + r.status, message: e?.message || '', retryAfter: e?.retryAfter }; };
  const call = async (method, p, body, signal) => {
    const r = await fetch(API + p, { method, signal, credentials: 'same-origin',
      headers: body !== undefined && !(body instanceof Blob) ? { 'Content-Type': 'application/json' } : (body instanceof Blob ? { 'Content-Type': body.type || 'application/octet-stream' } : {}),
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body) });
    if (!r.ok) await fail(r);
    return r.status === 204 ? null : r.json();
  };
  const q = p => '?p=' + encodeURIComponent(p);
  const snap = (p, exists, data) => ({ exists, id: p.split('/').pop(), data: () => freeze(structuredClone(data)) });

  const db = {
    doc: p => ({
      get: async () => { const d = await call('GET', '/compat/doc' + q(p)); return snap(p, d.exists, d.data); },
      set: async data => { await call('PUT', '/compat/doc' + q(p), data); },
      update: async data => { await call('PATCH', '/compat/doc' + q(p), data); },
      delete: async () => { await call('DELETE', '/compat/doc' + q(p)); },
      onSnapshot: (f, onErr) => {                    // the update notice: looked at again every minute
        let stop = false;
        const look = async () => { if (stop) return; try { const d = await call('GET', '/compat/doc' + q(p)); f(snap(p, d.exists, d.data)); } catch (e) { onErr?.(e); } };
        look(); const t = setInterval(look, 60e3);
        return () => { stop = true; clearInterval(t); };
      },
    }),
    collection: p => ({ get: async () => ({ docs: (await call('GET', '/compat/collection' + q(p))).map(d => snap(p + '/' + d.id, true, d.data)) }) }),
  };
  const assets = {
    upload: async blob => { const a = await call('POST', '/compat/assets', blob); return { ...a, url: URL.createObjectURL(blob) }; },
    list: async () => call('GET', '/compat/assets'),
    delete: async id => { await call('DELETE', '/compat/assets/' + encodeURIComponent(id)); },
  };
  const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
  const sample = {
    limits: async () => ({ images: { maxCount: 20 } }),
    json: async (prompt, opts = {}) => {
      const images = await Promise.all((opts.images || []).map(async b => ({ type: b.type || 'image/jpeg', data: await b64(b) })));
      try { return (await call('POST', '/compat/sample', { prompt, modelTier: opts.modelTier, images }, opts.signal)).value; }
      catch (e) { if (e?.name === 'AbortError') throw { code: 'cancelled' }; throw e; }
    },
  };
  const downloads = { save: async ({ filename, data }) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  } };

  /* sign in (local runs: a development code), then hand the platform to the app */
  function signIn() {
    const box = document.createElement('div');
    box.setAttribute('style', 'position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:9999;direction:rtl;font-family:Assistant,Arial,sans-serif');
    box.innerHTML = '<form style="background:#fff;color:#111;padding:24px;border-radius:12px;min-width:280px;max-width:90vw"><h2 style="margin:0 0 12px">כניסה לבודקת</h2>'
      + '<label>קוד כניסה<br><input name="t" autocomplete="off" value="dev-teacher" style="font:inherit;padding:6px;margin:8px 0;width:100%"></label>'
      + '<p class="m" style="color:#b00;min-height:1em"></p><button style="font:inherit;padding:8px 18px">כניסה</button></form>';
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      try { await call('POST', '/session', { token: box.querySelector('input').value.trim() }); location.reload(); }
      catch { box.querySelector('.m').textContent = 'הקוד לא נכון.'; }
    };
    const put = () => document.body.append(box);
    document.body ? put() : addEventListener('DOMContentLoaded', put);
  }
  fetch(API + '/session', { credentials: 'same-origin' }).then(async r => {
    if (!r.ok) return;
    const { me } = await r.json();
    if (!me) return signIn();
    const user = { id: async () => me.id, isOwner: async () => me.role === 'admin' };
    const caps = { db, user, assets, sample, downloads };
    window.claude = { use: async name => caps[name] ?? null };
  }).catch(() => {});
})();
