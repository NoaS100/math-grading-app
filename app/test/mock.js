// Stand-in for the Claude runtime: in-memory db, assets, downloads, and a canned `sample`.
(() => {
  const store = new Map(), blobs = new Map();
  window.__store = store; window.__calls = []; window.__dl = []; window.__rl = 0;
  const snap = (p) => { const d = store.get(p); return { exists: !!d, id: p.split('/').pop(), data: () => Object.freeze(structuredClone(d)) }; };
  const segs = p => p.split('/').length;
  const deep = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = v; return a; };
  const db = {
    doc: p => { if (segs(p) % 2) throw new Error('odd doc path ' + p); return {
      get: async () => snap(p),
      set: async d => { store.set(p, structuredClone(d)); },
      update: async d => { if (!store.has(p)) throw new Error('no doc ' + p); store.set(p, deep(store.get(p), structuredClone(d))); },
      delete: async () => { store.delete(p); } }; },
    collection: p => { if (!(segs(p) % 2)) throw new Error('even collection path ' + p); return {
      get: async () => ({ docs: [...store.keys()].filter(k => k.startsWith(p + '/') && segs(k) === segs(p) + 1).map(snap) }) }; },
  };
  const assets = {
    upload: async b => { const id = 'a' + blobs.size; blobs.set(id, b); return { id, url: URL.createObjectURL(b), sizeBytes: b.size, contentType: b.type }; },
    list: async () => ({ assets: [...blobs.keys()], usage: { bytes: [...blobs.values()].reduce((a, b) => a + b.size, 0) } }),
    delete: async id => { blobs.delete(id); },
  };
  const q2 = fetch('q2.json').then(r => r.json());
  const UNDERSTAND = { title: 'מתכונת 571', questions: [2, 4, 5, 6].map(q => ({ q, topic: { 2: 'סדרות', 4: 'גאומטריה', 5: 'טריגונומטריה', 6: 'חדו״א' }[q], answers: q === 2 ? 'm = ±√12 ; a₁ = 1/27' : 'x = 3', parts: [{ part: 'א', weight: 40 }, { part: 'ב', weight: 60 }], sum: 100, ok: true, note: '' })),
    checks: ['סכום המשקלות בכל שאלה הוא 100.', 'בדקתי את התשובה הסופית של שאלה 2.'],
    asks: [{ text: 'סקיצה בלי חישוב בסעיף ג: לתת ניקוד חלקי?', options: ['ההצעה שלי: לא', 'כן, חצי מהניקוד'] }],
    tracks: [{ name: 'מבחן', questions: 3 }] };
  const sample = {
    limits: async () => ({ images: { maxCount: 20 } }),
    json: async (prompt, opts = {}) => {
      window.__calls.push({ kind: /Before any paper/.test(prompt) ? 'understand' : /ONE student/.test(prompt) ? 'map' : /ALREADY GRADED/.test(prompt) ? 'feedback' : 'grade', len: prompt.length, images: opts.images?.length || 0, prompt });
      await new Promise(r => setTimeout(r, 150));
      if (opts.signal?.aborted) throw { code: 'cancelled' };
      if (window.__rl && window.__calls.length === window.__rl) throw { code: 'rate_limited', reason: 'usage_limit' };
      if (/Before any paper/.test(prompt)) return structuredClone(UNDERSTAND);
      if (/ONE student/.test(prompt)) {
        const n = [...prompt.matchAll(/image \d+ = page (\d+)/g)].map(m => +m[1]);
        const qs = [2, 2, 4, 6, 6, 5];
        return { pages: n.map(p => ({ page: p, questions: [qs[(p - 1) % 6]], draft: p === 6, rotate: 0, note: '' })),
          questions: [{ q: 2, pages: [1, 2] }, { q: 4, pages: [3] }, { q: 6, pages: [5, 4] }].map(q => ({ ...q, pages: q.pages.filter(p => n.includes(p)) })).filter(q => q.pages.length),
          notes: 'דף 5 בא לפני דף 4. דף 6 מסומן „לא להגשה”.' };
      }
      const base = structuredClone(await q2);
      if (/ALREADY GRADED/.test(prompt)) {
        const prev = JSON.parse(prompt.split('<result>\n')[1].split('\n</result>')[0]);
        prev.parts[0].steps[0].score = 0; prev.parts[0].steps[0].why = 'לפי ההערה: אין ניקוד.';
        return { result: prev, answer: 'הורדתי את הניקוד בסעיף הראשון (לפני: מלא, אחרי: 0).', rule: { text: 'על סקיצה בלי חישוב לא נותנים ניקוד חלקי.', general: true } };
      }
      const q = +prompt.match(/TASK: grade question (\d+)/)[1];
      const pages = [...new Set([...prompt.matchAll(/image \d+: page (\d+)/g)].map(m => +m[1]))];
      const mapP = p => pages[Math.min(p, pages.length) - 1];
      base.q = q;
      for (const x of [...base.parts, ...base.marks, ...(base.pageNotes || []), ...(base.unclear || []), base.total]) if (x?.page) x.page = mapP(x.page);
      return base;
    },
  };
  const downloads = { save: async ({ filename, data }) => { window.__dl.push({ filename, size: data.size, data }); } };
  const user = { id: async () => 'u1', isOwner: async () => true };
  const caps = { db, assets, sample, downloads, user };
  setTimeout(() => { window.claude = { use: async n => caps[n] ?? null }; }, 300);
})();
