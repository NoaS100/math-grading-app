// Stand-in for the Claude runtime: in-memory db, assets, downloads, and a canned `sample`.
(() => {
  const store = new Map(), blobs = new Map();
  window.__store = store; window.__blobs = blobs; window.__calls = []; window.__dl = []; window.__rl = 0;
  const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };   // the platform freezes snapshots all the way down
  const snap = (p) => { const d = store.get(p); return { exists: !!d, id: p.split('/').pop(), data: () => freeze(structuredClone(d)) }; };
  const segs = p => p.split('/').length;
  const subs = new Map(); const fire = p => (subs.get(p) || []).forEach(f => f(snap(p)));   // live documents, like onSnapshot
  window.__dbSet = (p, d) => { store.set(p, structuredClone(d)); fire(p); };
  const deep = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? deep(a[k], v) : v; return a; };   // like the store: nested objects merge
  const db = {
    doc: p => { if (segs(p) % 2) throw new Error('odd doc path ' + p); return {
      get: async () => snap(p),
      set: async d => { store.set(p, structuredClone(d)); fire(p); },
      update: async d => { if (!store.has(p)) throw new Error('no doc ' + p); store.set(p, deep(store.get(p), structuredClone(d))); fire(p); },
      delete: async () => { store.delete(p); fire(p); },
      onSnapshot: (f) => { subs.set(p, [...(subs.get(p) || []), f]); setTimeout(() => f(snap(p))); return () => subs.set(p, (subs.get(p) || []).filter(x => x !== f)); } }; },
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
    limits: async () => ({ images: { maxCount: window.__max || 20 } }),      // __max: a plan that takes fewer images a call
    json: async (prompt, opts = {}) => {
      window.__calls.push({ kind: /find only the work the STUDENT CROSSED OUT/.test(prompt) ? 'cross' : /HER CORRECTION TO THE RUBRIC/.test(prompt) ? 'fix' : /final consistency check/.test(prompt) ? 'compare' : /THIS IS A SECOND LOOK/.test(prompt) ? 'reread' : /Before any paper/.test(prompt) ? 'understand' : /ONE student/.test(prompt) ? 'map' : /ALREADY GRADED/.test(prompt) ? 'feedback' : /keeps going wrong/.test(prompt) ? 'summary' : /EXAM SUMMARY DATA/.test(prompt) ? 'exam-summary' : /SUGGEST RULES/.test(prompt) ? 'suggest' : 'grade', len: prompt.length, images: opts.images?.length || 0, tier: opts.modelTier, prompt });
      await new Promise(r => setTimeout(r, 150));
      if (opts.signal?.aborted) throw { code: 'cancelled' };
      if (window.__rl && window.__calls.length === window.__rl) throw { code: 'rate_limited', reason: 'usage_limit' };
      if (window.__cut && window.__calls.length === window.__cut) throw { code: 'cancelled' };   // the call cut off by the host, not by her
      if (window.__quiet && window.__calls.length === window.__quiet) throw { code: 'network', message: 'the connection went quiet' };   // the phone left the app mid-call
      if (/are the pages, in order, of a teacher's rubric/.test(prompt)) return { text: 'שאלה 1. סעיף א: 10%. ' + 'מחוון לבדיקה. '.repeat(40) };
      if (/Find the printed empty frame where the teacher writes/.test(prompt)) return { scorebox: { img: 1, box: [60, 60, 200, 120] } };
      if (/You keep a math teacher's grading skill/.test(prompt)) return { items: [{ n: 1, section: '## A2. Deduction rules (calculus)', md: '### R99. כלל מבודקת\nA rule from the app (test).', brief: '- A rule from the app (R99).' }] };
      if (/EXAM SUMMARY DATA/.test(prompt)) return { common: [{ q: 2, part: 'ג', text: 'סכמו את כל 2n האיברים במקום רק את האי־זוגיים.', count: 3 }, { q: 4, part: 'ד', text: 'שכחו את התנאי |q| < 1.', count: 2 }], lessons: ['לפני שמציבים בנוסחת סכום, לבדוק כמה איברים באמת יש.', 'בסדרה מתכנסת תמיד לכתוב את התנאי |q| < 1.', 'לבדוק את התשובה הסופית: סכום של חיוביים לא יוצא שלילי.'], next: ['לתרגל שוב סכום של איברים במקומות זוגיים ואי־זוגיים.', 'להוסיף תרגיל על תנאי התכנסות.'] };
      if (/HER CORRECTION TO THE RUBRIC/.test(prompt)) {   // question 4: the first step that lost points gets them back; 2: needs the page; others: nothing
        const q = +prompt.match(/Question (\d+) of this student/)[1];
        const r = JSON.parse(prompt.match(/<result>\n([\s\S]*?)\n<\/result>/)[1]);
        if (q === 2) return { result: r, changed: false, look: true, answer: 'צריך לראות מה התלמיד כתב בסעיף ג.' };
        if (q !== 4) return { result: r, changed: false, look: false, answer: 'התיקון לא נוגע לשאלה הזו.' };
        for (const p of r.parts) { const j = p.steps.findIndex(st => +st.score < +st.weight); if (j < 0) continue;
          const was = p.steps[j].score; p.steps[j].score = p.steps[j].weight;
          r.marks = (r.marks || []).filter(m => !(m.kind === 'deduct' && m.part === p.part && (m.step ?? 0) === j));
          return { result: r, changed: true, look: false, answer: `סעיף ${p.part}: ${was}% → ${p.steps[j].weight}% לפי התיקון.` }; }
        return { result: r, changed: false, look: false, answer: 'לא הורד כאן כלום.' };
      }
      if (/SUGGEST RULES FROM HER CORRECTIONS/.test(prompt)) return { rules: [{ text: 'על טעות נגררת מסעיף קודם לא מורידים שוב.', why: 'כתבת את זה בהערה על שאלה 2, ובחרת כך בהחלטה.', count: 2 }, { text: 'על סקיצה בלי חישוב לא נותנים ניקוד חלקי.', why: 'כבר קיים', count: 1 }] };
      if (/keeps going wrong/.test(prompt)) return { lines: ['בטריגונומטריה מתבלבל בין סינוס לקוסינוס.', 'בסדרות שוכח לבדוק את התשובה הסופית.', 'שיפור: הנימוקים בגאומטריה מלאים יותר.'] };
      if (/\{"paths":/.test(prompt)) return { paths: JSON.parse(prompt.match(/<parts>\n([\s\S]*?)\n<\/parts>/)[1]).map(p => ({ part: p.part, path: `בסעיף ${p.part} התלמיד פתר משוואה ובדק את התשובה.` })) };
      if (/Before any paper/.test(prompt)) return structuredClone(UNDERSTAND);
      if (/find only the work the STUDENT CROSSED OUT/.test(prompt)) return window.__cross ? window.__cross(prompt) : { pages: [] };
      if (/ONE student/.test(prompt)) {
        const n = [...prompt.matchAll(/image \d+ = page (\d+)/g)].map(m => +m[1]);
        const qs = window.__longQ ? [2, 2, 2, 2, 2, 5] : [2, 2, 4, 6, 6, 5];     // __longQ: question 2 on five pages
        return { pages: n.map(p => ({ page: p, questions: [qs[(p - 1) % 6]], draft: p === 6, rotate: 0, note: '' })),
          questions: (window.__longQ ? [{ q: 2, pages: [1, 2, 3, 4, 5] }] : [{ q: 2, pages: [1, 2] }, { q: 4, pages: [3] }, { q: 6, pages: [5, 4] }]).map(q => ({ ...q, pages: q.pages.filter(p => n.includes(p)) })).filter(q => q.pages.length),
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
      if (/the teacher does not see why/.test(prompt)) return { why: 'חסר נימוק לשוויון הזוויות.' };
      if (/ALREADY GRADED/.test(prompt) && /<comment>\n[^<]*(למחוק את הבדיקה|לא לבדוק)/.test(prompt)) return { dropped: true, answer: 'השאלה הוצאה מהבדיקה.' };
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
      const imgs = [...prompt.matchAll(/image (\d+): (\d+)×(\d+) px, page (\d+), (top|bottom|the whole page)/g)].map(m => ({ i: +m[1], w: +m[2], h: +m[3], page: +m[4], top: m[5] !== 'bottom', whole: m[5] === 'the whole page' }));
      const pages = [...new Set(imgs.map(v => v.page))];
      const mapP = p => pages[Math.min(p, pages.length) - 1];
      base.q = q;
      // with window.__vary on, papers differ from each other the way real answers do (and some are messy)
      if (window.__vary) {
        const v = (window.__gradeN = (window.__gradeN || 0) + 1) % 6;
        const deducts = base.marks.filter(m => m.kind === 'deduct');
        if (v === 1) {            // a clean answer: every step full, no deductions, no decisions
          base.parts.forEach(p => p.steps.forEach(s => { s.score = s.weight; }));
          base.marks = base.marks.filter(m => m.kind === 'ok'); base.pending = []; base.pageNotes = [];
        } else if (v === 2) {     // unclear handwriting, a mark without a place, a second decision
          base.marks.push({ kind: 'unclear', part: 'ב', page: 1, box: [300, 900, 520, 960], fix: '' });
          base.unclear = [{ page: 1, box: [300, 900, 520, 960], read: '2.5', ifOther: 'אם כתוב 25, הסעיף נכון' }];
          base.marks.push({ kind: 'deduct', part: 'ב', step: 1, amount: 2, fix: 'b₂ = 9' });
          base.parts[2].steps[1].score -= 2;
          base.pending = [...base.pending, { text: 'סעיף ב: חסר נימוק לכך שהסדרה הנדסית. להוריד?', part: 'ב', step: 2, options: [{ label: 'כן, 2%', score: 2 }, { label: 'לא להוריד', score: 4 }] }];
        } else if (v === 3) {     // many marks close together, a long Hebrew correction, one box past the edge of the page
          for (let k = 0; k < 8; k++) base.marks.push({ kind: 'note', part: 'ד', page: 2, box: [200 + k * 20, 400 + k * 30, 380 + k * 20, 440 + k * 30], fix: k === 3 ? 'כאן חסר הסבר מלא למה הסדרה מתכנסת, וצריך לכתוב את התנאי |q| < 1 לפני שמציבים בנוסחה' : 'בדיקה ' + k, fixDir: 'rtl' });
          base.marks.push({ kind: 'deduct', part: 'ג', step: 2, amount: 3, page: 2, box: [900, 1500, 1300, 1580], fix: 'k = 4' });
          base.parts[3].steps[2].score -= 3;
        } else if (v === 4) {     // Claude's answer is a bit off: a mark on a part that does not exist, a step past the end
          base.marks.push({ kind: 'deduct', part: 'ה', step: 0, amount: 5, page: 1, box: [200, 300, 400, 350], fix: '?' });
          if (deducts[0]) deducts[0].step = 7;
        } else if (v === 5) {     // the question was not answered: every step 0, one note
          base.parts.forEach(p => p.steps.forEach(s => { s.score = 0; s.why = 'לא נענה.'; }));
          base.marks = [{ kind: 'note', part: base.parts[0].part, page: 1, box: [200, 200, 600, 260], fix: 'השאלה לא נענתה', fixDir: 'rtl' }]; base.pending = []; base.pageNotes = [];
        }
      }
      // q2.json is in page units; answer in pixels of the images, the way Claude is asked to
      const toPx = (page, y) => { const c = imgs.filter(v => v.page === page); if (c[0].whole) { const k = c[0].w / 1000; return { v: c[0], y: y * k, k }; } const Hu = c[0].h / c[0].w * 1000 / 0.53;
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
