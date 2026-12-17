// Stand-in for the Claude runtime: in-memory db, assets, downloads, and a canned `sample`.
(() => {
  const store = new Map(), blobs = new Map();
  window.__store = store; window.__calls = []; window.__dl = []; window.__rl = 0;
  const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };   // the platform freezes snapshots all the way down
  const snap = (p) => { const d = store.get(p); return { exists: !!d, id: p.split('/').pop(), data: () => freeze(structuredClone(d)) }; };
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
      window.__calls.push({ kind: /final consistency check/.test(prompt) ? 'compare' : /THIS IS A SECOND LOOK/.test(prompt) ? 'reread' : /Before any paper/.test(prompt) ? 'understand' : /ONE student/.test(prompt) ? 'map' : /ALREADY GRADED/.test(prompt) ? 'feedback' : /keeps going wrong/.test(prompt) ? 'summary' : 'grade', len: prompt.length, images: opts.images?.length || 0, prompt });
      await new Promise(r => setTimeout(r, 150));
      if (opts.signal?.aborted) throw { code: 'cancelled' };
      if (window.__rl && window.__calls.length === window.__rl) throw { code: 'rate_limited', reason: 'usage_limit' };
      if (/keeps going wrong/.test(prompt)) return { lines: ['בטריגונומטריה מתבלבל בין סינוס לקוסינוס.', 'בסדרות שוכח לבדוק את התשובה הסופית.', 'שיפור: הנימוקים בגאומטריה מלאים יותר.'] };
      if (/Before any paper/.test(prompt)) return structuredClone(UNDERSTAND);
      if (/ONE student/.test(prompt)) {
        const n = [...prompt.matchAll(/image \d+ = page (\d+)/g)].map(m => +m[1]);
        const qs = [2, 2, 4, 6, 6, 5];
        return { pages: n.map(p => ({ page: p, questions: [qs[(p - 1) % 6]], draft: p === 6, rotate: 0, note: '' })),
          questions: [{ q: 2, pages: [1, 2] }, { q: 4, pages: [3] }, { q: 6, pages: [5, 4] }].map(q => ({ ...q, pages: q.pages.filter(p => n.includes(p)) })).filter(q => q.pages.length),
          notes: 'דף 5 בא לפני דף 4. דף 6 מסומן „לא להגשה”.' };
      }
      if (/final consistency check/.test(prompt)) {     // the comparison: one inconsistent deduction on the second paper, one note on the first
        const q = +prompt.match(/HOW QUESTION (\d+) WAS GRADED/)[1];
        const papers = [...prompt.matchAll(/^(S\d+)(?: \(approved by the teacher\))?: (\{.*\})$/gm)].map(m => ({ label: m[1], r: JSON.parse(m[2]) }));
        const out = [];
        const p2 = papers[1], di = p2?.r.marks.find(m => m.kind === 'deduct');
        if (di) out.push({ paper: p2.label, q, part: di.part, kind: 'inconsistent', what: `על אותה טעות הורדו כאן ${di.amount}%, ובשאר המבחנים 2%.`, why: 'בשני מבחנים אחרים אותה טעות קיבלה 2%.', change: { type: 'amount', mark: di.i, amount: 2 }, sure: 'high' });
        if (papers[0]) out.push({ paper: papers[0].label, q, part: papers[0].r.parts[0].part, kind: 'rule', what: 'כדאי להסתכל: הנימוק קצר מהרגיל.', why: 'לא בטוח שזה מלא.', change: null, sure: 'medium' });
        return { findings: out };
      }
      if (/THIS IS A SECOND LOOK/.test(prompt)) {       // the second read: one missed error, placed in the first image
        const q = +prompt.match(/TASK: grade question (\d+)/)[1];
        const prev = JSON.parse(prompt.split('<result>\n')[1].split('\n</result>')[0]);
        const part = prev.parts.at(-1).part;
        return { findings: [{ q, part, kind: 'missed', what: 'שגיאת סימן בשורה השנייה שלא סומנה.', why: 'לפי הכלל, טעות חישוב: מורידים 3%.', change: { type: 'add', step: 0, amount: 3, fix: 'x = −2', img: 1, box: [120, 140, 330, 190] }, sure: 'high' }] };
      }
      const base = structuredClone(await q2);
      if (/ALREADY GRADED/.test(prompt)) {
        const prev = JSON.parse(prompt.split('<result>\n')[1].split('\n</result>')[0]);
        prev.parts[0].steps[0].score = 0; prev.parts[0].steps[0].why = 'לפי ההערה: אין ניקוד.';
        const mi = prompt.match(/HER COMMENT IS ABOUT THIS MARK of the earlier result \(marks\[(\d+)\]\)/);
        if (mi) {   // like the real Claude once did: the mark becomes a note, and its place is left out
          const m = prev.marks[+mi[1]]; prev.marks[+mi[1]] = { kind: 'note', part: m.part, fix: 'יש לציין את שם המשולש ABM', fixDir: 'rtl' };
          return { result: prev, answer: 'הסימון הוחלף בהערה בלי הורדה: יש לציין את שם המשולש ABM.', rule: { text: '', general: false } };
        }
        return { result: prev, answer: 'הורדתי את הניקוד בסעיף הראשון (לפני: מלא, אחרי: 0).', rule: { text: 'על סקיצה בלי חישוב לא נותנים ניקוד חלקי.', general: true } };
      }
      const q = +prompt.match(/TASK: grade question (\d+)/)[1];
      // the images as the prompt lists them: size and page; each page = a top and a bottom part (53% of the page each)
      const imgs = [...prompt.matchAll(/image (\d+): (\d+)×(\d+) px, page (\d+), (top|bottom)/g)].map(m => ({ i: +m[1], w: +m[2], h: +m[3], page: +m[4], top: m[5] === 'top' }));
      const pages = [...new Set(imgs.map(v => v.page))];
      const mapP = p => pages[Math.min(p, pages.length) - 1];
      base.q = q;
      // q2.json is in page units; answer in pixels of the images, the way Claude is asked to
      const toPx = (page, y) => { const c = imgs.filter(v => v.page === page); const Hu = c[0].h / c[0].w * 1000 / 0.53;
        const v = c.length > 1 && y > Hu * 0.5 ? c[1] : c[0], y0 = v.top ? 0 : Hu * 0.47, k = v.w / 1000;
        return { v, y: (y - y0) * k, k }; };
      for (const x of [...base.parts, ...base.marks, ...(base.pageNotes || []), ...(base.unclear || []), base.total]) {
        if (!x?.page) continue;
        const page = mapP(x.page), cy = x.box ? (x.box[1] + x.box[3]) / 2 : x.y, t = toPx(page, cy), y0 = cy - t.y / t.k;
        if (x.box) x.box = [x.box[0] * t.k, (x.box[1] - y0) * t.k, x.box[2] * t.k, (x.box[3] - y0) * t.k].map(Math.round);
        if (x.y != null) x.y = Math.round(t.y);
        x.img = t.v.i; delete x.page;
      }
      window.__lastGrade = base;
      return base;
    },
  };
  const downloads = { save: async ({ filename, data }) => { window.__dl.push({ filename, size: data.size, data }); } };
  const user = { id: async () => 'u1', isOwner: async () => true };
  const caps = { db, assets, sample, downloads, user };
  setTimeout(() => { window.claude = { use: async n => caps[n] ?? null }; }, 300);
})();
