/* בודקת: "בדיקת כל השאר עד מחר, בחצי מחיר", inside the app she knows (cloud/docs/MODELS.md). app/ itself is not changed.
 * Loaded after app/start.js, in the same scope as the app's own scripts, and grades exactly as gradeStudent (app/run.js)
 * does, with the app's own functions (G.*, pageCanvas, herWay, ...). Only the order changes: the whole class goes
 * step by step, and each step of every paper goes to Claude together, as one batch (half the price):
 *   1. which question is on which page (mapPaper; a paper longer than maxImages() pages takes one more step a part)
 *   2. what the student crossed out: both readings in the same batch (they never depended on each other)
 *   3. the questions. A question waits for an earlier question of its paper only if they share a page: in the app,
 *      what Claude skips on a page (res.skipped) is an area for the next questions on that page (G.areasFor).
 *      A question on more pages than one call takes goes on in the next step (G.gradeMore), as in the app.
 * The page needs to stay open meanwhile (as for "בדיקת כל השאר עכשיו"); if she closes it, the next time she opens the app
 * the batch that was sent is picked up where it was. While it runs it holds R (the app's run), so the app shows its own
 * progress line and its own "עצירה" button, and the app's own grading waits.
 * The answers never replace a grade a question has. A paper whose request failed goes back to her line (status "new"). */
'use strict';
(() => {
  const API = '/api/v1/compat/batches';
  const call = async (method, p = '', body) => {
    const r = await fetch(API + p, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) { let e = null; try { e = (await r.json()).error; } catch {} throw { code: e?.code || 'http_' + r.status, message: e?.message || '' }; }
    return r.json();
  };
  const b64 = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.onerror = no; f.readAsDataURL(blob); });
  const strip = vs => vs.map(({ blob, ...v }) => v);              // the views without their images: what toPage needs
  const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
  const SP = (eid, sid) => path('exams', eid, 'students', sid);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const BT = { mem: {}, failed: new Set() };                                         // what a step leaves for the next one, in memory (sid → …)

  /* ------------------------------------------------------------ the requests of one step, paper by paper */
  async function paperSteps(ex, rubric, rules, stu, sts) {
    const mem = BT.mem[stu.id] ||= {};
    const out = [];
    let pages = await Promise.all(stu.pages.map(pageCanvas));
    const n = maxImages();
    // 1. the map, a part of the pages at a time (mapPaper), carrying what the earlier parts found
    if (!stu.map) {
      const parts = G.mapSplit(pages.length, n), k = mem.mapK || 0, nums = parts[k];
      const done = mem.mapOut || { pages: [], questions: [], notes: '', marking: '' };
      const part = pages.length > n ? `\nNOTE: this paper has ${pages.length} pages and you see only pages ${nums[0]} to ${nums.at(-1)} now. In "notes" never say that a question is missing or unanswered: it may be on the other pages.` : '';
      const sizes = nums.map(p => G.fitClaude(pages[p - 1].width, pages[p - 1].height));
      const imgs = await Promise.all(nums.map(p => G.claudeJpeg(pages[p - 1])));
      out.push({ prompt: G.mapPrompt({ pages: nums, questions: ex.understanding?.questions || [], sizes }) + part + G.mapCarry(done), images: imgs, tier: 'complex',
        meta: { sid: stu.id, kind: 'map', k, of: parts.length, nums, sizes, n: pages.length } });
      return out;
    }
    if (stu.remap?.length) return out;                            // pages she took out of the drafts: the regular run reads them
    const map = stu.map;
    let skip = Array.isArray(stu.skip) ? [...stu.skip] : (map.pages || []).filter(p => p.draft).map(p => ({ id: newId(), page: p.page, box: null, why: 'טיוטה', by: 'claude' }));
    const fixed = [...(stu.skipFixed || [])];
    // 2. what the student crossed out, in two readings
    if (!Array.isArray(stu.crossed)) {
      const todo = (map.pages || []).filter(p => !p.draft && (p.questions || []).length && pages[p.page - 1] && !fixed.includes(p.page)).map(p => +p.page).sort((a, b) => a - b);
      if (!todo.length) { await patch(SP(ex.id, stu.id), { skip, crossed: todo }); return paperSteps(ex, rubric, rules, await getDoc(SP(ex.id, stu.id)), sts); }
      for (const [g, ix] of G.mapSplit(todo.length, n).entries()) {
        const nums = ix.map(i => todo[i - 1]);
        const imgs = await Promise.all(nums.map(p => G.claudeJpeg(pages[p - 1])));
        const sizes = nums.map(p => G.fitClaude(pages[p - 1].width, pages[p - 1].height));
        const prompt = G.crossPrompt({ pages: nums, sizes });
        for (let r = 0; r < 2; r++) out.push({ prompt, images: imgs, tier: 'complex', meta: { sid: stu.id, kind: 'cross', g, r, nums, sizes, todo } });
      }
      return out;
    }
    // 3. the questions
    const decided = (stu.crossed || []).filter(p => !fixed.includes(p));
    const wholeOff = p => skip.some(a => a.page === p && !Array.isArray(a.box) && a.kind !== 'only') && !skip.some(a => a.page === p && a.kind === 'only');
    const results = stu.results || {}, dropped = stu.dropped || [];
    mem.results0 ||= structuredClone(results);                   // the points of each question: as when the paper started (gradeStudent's gp)
    const gp = G.grade(mem.results0, stu, ex);
    const qs = (map.questions || []).filter(q => q.pages?.length);
    const waiting = new Set();                                    // pages of an earlier question that is not finished yet
    for (const q of qs) {
      if (results[q.q] || dropped.some(d => +d.q === +q.q)) continue;
      const rub = G.rubricSection(rubric, q.q);
      if (!rub.section) continue;
      const pgs = q.pages.filter(p => pages[p - 1] && !wholeOff(p));
      if (!pgs.length) continue;
      const shares = pgs.some(p => waiting.has(p));
      pgs.forEach(p => waiting.add(p));
      if (shares) continue;
      const st = mem['q' + q.q] || { gi: 0, done: [], res: null, allDropped: true, dropWhy: '' };
      const groups = G.gradeGroups(pgs, n), g = groups[st.gi];
      const used = [];
      for (const p of g.pages) for (const v of await G.views(pages[p - 1], g.bands)) used.push({ ...v, page: p, whole: g.bands === 1 });
      const more = groups.length > 1 ? { all: pgs, seen: g.pages, of: groups.length, done: st.done, before: st.res } : null;
      const gFixed = fixed.filter(p => g.pages.includes(p)), gDecided = decided.filter(p => g.pages.includes(p));
      const statement = (ex.understanding?.questions || []).find(x => x.q === q.q)?.statement;
      out.push({ prompt: G.prompt({ q: q.q, points: gp.points(q.q), rules: G.rulesFor(A.rules, topicOf(ex, q.q)), rubric: rub, views: used, studentLabel: 'תלמיד/ה', sessionRules: rules,
        herWay: herWay(sts, q.q, stu.id) || '', areas: G.areasFor(skip, used), fixed: gFixed.length ? gFixed : null, examNotes: [...(ex.setupNotes || []), ...(ex.notes || [])], statement, more,
        decided: gDecided.length ? gDecided : null }), images: used.map(v => v.blob), tier: 'complex',
        meta: { sid: stu.id, kind: 'grade', q: q.q, gi: st.gi, of: groups.length, gPages: g.pages, pgs, used: strip(used) } });
    }
    return out;
  }

  /* ------------------------------------------------------------ the answers of a step → the papers, as gradeStudent saves them */
  async function apply(ex, items, results) {
    const bySid = {};
    items.forEach((it, i) => (bySid[it.meta.sid] ||= []).push({ ...it.meta, res: results[i] }));
    let failed = 0;
    for (const [sid, list_] of Object.entries(bySid)) {
      const sp = SP(ex.id, sid), mem = BT.mem[sid] ||= {};
      let stu = await getDoc(sp);
      if (!stu || stu.status === 'approved') continue;
      const bad = list_.find(x => x.res.error);
      // her usage screen counts these too (the app's own estimate, by the size of what was sent)
      for (const x of list_) countUse({ job: x.kind, tier: 'complex', eid: ex.id, prompt: 'x'.repeat(Math.min(x.chars || 0, 3e5)), images: x.imgs || 0, out: x.res.value || '', ms: 0, err: x.res.error || null });
      if (bad) { failed++; BT.failed.add(sid); delete BT.mem[sid]; await patch(sp, { status: 'new' }); continue; }   // back in her line; what was graded stays
      try {
        const kind = list_[0].kind;
        if (kind === 'map' && !stu.map) {
          const x = list_[0];
          if (x.k !== (mem.mapK || 0)) continue;                     // a later part, but the earlier ones were lost (the page was closed): sorted again
          const m = G.mapPages(x.res.value, x.nums), done = mem.mapOut || { pages: [], questions: [], notes: '', marking: '' };
          done.pages.push(...(m.pages || []));
          for (const q of m.questions || []) {
            const have = done.questions.find(y => y.q === q.q);
            if (have) have.pages.push(...q.pages.filter(p => !have.pages.includes(p))); else done.questions.push({ q: q.q, pages: [...q.pages] });
          }
          if (m.notes) done.notes += (done.notes ? ' ' : '') + m.notes;
          if (m.marking) done.marking = m.marking;
          if (x.nums[0] === 1 && 'scorebox' in m) done.scoreBox = G.scoreBoxUnits(m.scorebox, x.sizes[0], (m.pages || []).find(p => +p.page === 1)?.rotate);
          if (x.k + 1 < x.of) { mem.mapOut = done; mem.mapK = x.k + 1; continue; }
          if (x.n > maxImages()) done.notes = done.notes.split(/(?<=[.!?])\s+/).filter(t => !/לא נמצא|לא נמצאו|אין תשוב|לא ענ|חסר/.test(t)).join(' ');
          delete mem.mapOut; delete mem.mapK;
          const turned = stu.pages.map((p, i) => { const r = done.pages.find(y => y.page === i + 1)?.rotate || 0; return r ? { ...p, rotate: ((p.rotate || 0) + r) % 360 } : p; });
          await patch(sp, { map: done, pages: turned });
        } else if (kind === 'cross' && !Array.isArray(stu.crossed)) {
          let skip = Array.isArray(stu.skip) ? [...stu.skip] : (stu.map.pages || []).filter(p => p.draft).map(p => ({ id: newId(), page: p.page, box: null, why: 'טיוטה', by: 'claude' }));
          const found = [];
          for (const g of [...new Set(list_.map(x => x.g))].sort((a, b) => a - b)) {
            const two = list_.filter(x => x.g === g).sort((a, b) => a.r - b.r);
            const reads = two.map(x => G.crossAreas(x.res.value, x.nums, x.sizes));
            found.push(...G.agreeAreas(reads[0], reads[1]));
          }
          skip = [...skip.filter(a => !a.cross), ...found.map(a => ({ id: newId(), page: a.page, box: a.box, why: G.clean(a.why || 'מחוק'), by: 'claude', cross: true }))];
          await patch(sp, { skip, crossed: list_[0].todo });
        } else if (kind === 'grade') {
          const pages = await Promise.all(stu.pages.map(pageCanvas));
          for (const x of list_.sort((a, b) => a.q - b.q)) {        // in question order: each may add areas for the next
            stu = await getDoc(sp);
            if (stu.results?.[x.q]) continue;                       // graded meanwhile some other way: it stays as it is
            const st = mem['q' + x.q] || { gi: 0, done: [], res: null, allDropped: true, dropWhy: '' };
            if (st.gi !== x.gi) continue;
            const r = x.res.value;
            if (r && r.dropped === true) { if (!st.res) st.dropWhy = st.dropWhy || r.why || ''; st.done = [...st.done, ...x.gPages]; }
            else {
              if (!Array.isArray(r?.parts)) throw { code: 'invalid_json' };
              st.allDropped = false;
              G.toPage(r, x.used, x.gPages); G.snapAll(r, n => pages[n - 1]);
              st.res = G.mergeGrade(st.res, r);
              st.done = [...st.done, ...x.gPages];
            }
            if (x.gi + 1 < x.of) { st.gi = x.gi + 1; mem['q' + x.q] = st; continue; }
            delete mem['q' + x.q];
            const fixed = [...(stu.skipFixed || [])], decided = (stu.crossed || []).filter(p => !fixed.includes(p));
            let skip = Array.isArray(stu.skip) ? [...stu.skip] : (stu.map.pages || []).filter(p => p.draft).map(p => ({ id: newId(), page: p.page, box: null, why: 'טיוטה', by: 'claude' }));
            if (st.allDropped) {
              await patch(sp, { dropped: [...(stu.dropped || []), { q: x.q, why: G.clean(st.dropWhy || 'כל העבודה על השאלה מחוקה'), by: 'claude', at: Date.now() }] });
              continue;
            }
            const res = st.res;
            const inside = (a, m) => m.page === a.page && Array.isArray(m.box) && (() => { const cx = (m.box[0] + m.box[2]) / 2, cy = (m.box[1] + m.box[3]) / 2;
              return cx >= Math.min(a.box[0], a.box[2]) && cx <= Math.max(a.box[0], a.box[2]) && cy >= Math.min(a.box[1], a.box[3]) && cy <= Math.max(a.box[1], a.box[3]); })();
            const found = (res.skipped || []).filter(a => Array.isArray(a.box) && a.page && !fixed.includes(a.page) && !decided.includes(a.page) && !(res.marks || []).some(m => inside(a, m)));
            delete res.skipped;
            skip = [...skip.filter(a => !(a.by === 'claude' && +a.q === +x.q && Array.isArray(a.box) && !fixed.includes(a.page))),
              ...found.map(a => ({ id: newId(), page: a.page, box: a.box, why: G.clean(a.why || 'מחוק'), by: 'claude', q: x.q }))];
            await patch(sp, { skip });
            res.q = x.q; res.firstPage = x.pgs[0];
            res.pending = (res.pending || []).map(d => { const c = { ...d }; delete c.chosen; delete c.by; return c; });
            G.tidy(res, n => pageH(pages[n - 1]));
            await patch(sp, { results: { ...((await getDoc(sp)).results || {}), [x.q]: res } });
          }
        }
      } catch (e) { console.error(e); failed++; BT.failed.add(sid); delete BT.mem[sid]; await patch(sp, { status: 'new' }); }
    }
    return failed;
  }

  /** a paper with nothing left to send is graded: as at the end of gradeStudent */
  async function finish(ex, rubric, stu) {
    const qs = (stu.map?.questions || []).filter(q => q.pages?.length);
    const skipped = qs.filter(q => !G.rubricSection(rubric, q.q).section).map(q => q.q);
    await patch(SP(ex.id, stu.id), { status: 'review', gradedAt: Date.now(), skipped });
    delete BT.mem[stu.id];
  }

  /* ------------------------------------------------------------ the run: step after step until no paper has anything to send */
  const inScope = s => (s.status === 'new' || s.status === 'running') && s.pages?.length && !s.remap?.length && !BT.failed.has(s.id);   // a paper that failed once waits for the regular run
  async function runBatch(eid, resume) {
    if (R.running) { toast('Claude כבר בודק עכשיו. אפשר ללחוץ שוב כשהבדיקה תיגמר.'); return; }
    const ctl = new AbortController();
    Object.assign(R, { eid, running: true, paused: '', now: 'מכין את המבחנים לבדיקה בקבוצה…', ctl, left: 0, job: 'grade', frac: 0 });
    keepAwake(true); tick();
    let failed = 0, current = resume || null;
    BT.failed = new Set();
    try {
      const ex = await getDoc(path('exams', eid)); R.title = ex?.title || '';
      const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
      const rules = await activeRules();
      for (let step = 1; step < 60 && !ctl.signal.aborted; step++) {
        if (!current) {
          const sts = (await list(path('exams', eid, 'students'))).sort(byOrder);
          const todo = sts.filter(inScope);
          if (!todo.length) break;
          const { id } = await call('POST', '', { eid, round: step });
          let n = 0, sentPapers = 0;
          for (const [k, s] of todo.entries()) {
            if (ctl.signal.aborted) break;
            R.now = `מכין את המבחנים לבדיקה בקבוצה (${k + 1} מתוך ${todo.length})`; tick();
            if (s.status !== 'running') await patch(SP(eid, s.id), { status: 'running', error: '' });
            const items = await paperSteps(ex, rubric, rules, await getDoc(SP(eid, s.id)), sts);
            if (!items.length) { await finish(ex, rubric, await getDoc(SP(eid, s.id))); continue; }
            const body = [];
            for (const it of items) body.push({ prompt: it.prompt, modelTier: it.tier, meta: { ...it.meta, chars: it.prompt.length, imgs: it.images.length }, images: await Promise.all(it.images.map(async b => ({ type: b.type || 'image/jpeg', data: await b64(b) }))) });
            await call('POST', `/${id}/items`, { items: body });
            n += items.length; sentPapers++;
          }
          if (ctl.signal.aborted) { await call('DELETE', `/${id}`).catch(() => {}); break; }
          current = await call('POST', `/${id}/send`);
          if (!n) { await call('POST', `/${id}/done`); current = null; continue; }
          current.papers = sentPapers;
        }
        // wait for Claude: the page stays open; the server asks Claude at most once a minute
        const papers = current.papers || new Set(current.items.map(x => x.meta?.sid)).size;
        while (current.status !== 'ended' && !ctl.signal.aborted) {
          R.now = `Claude בודק בקבוצה, בחצי מחיר: ${papers} מבחנים, שלב ${current.round}. זה לוקח בדרך כלל עד שעה. אפשר להשאיר את הדף פתוח וללכת.`; tick();
          await Promise.race([sleep(current.retryMs || 60e3), new Promise(r => ctl.signal.addEventListener('abort', r, { once: true }))]);
          if (ctl.signal.aborted) break;
          current = { ...await call('GET', `/${current.id}`), papers };
        }
        if (ctl.signal.aborted) { await call('DELETE', `/${current.id}`).catch(() => {}); break; }
        R.now = 'שומר את מה ש־Claude בדק…'; tick();
        failed += await apply(ex, current.items, current.results);
        await call('POST', `/${current.id}/done`);
        current = null;
      }
    } catch (e) {
      console.error(e); R.paused = errText(e);
    } finally {
      if (ctl.signal.aborted) {
        for (const s of await list(path('exams', eid, 'students'))) if (s.status === 'running') await patch(SP(eid, s.id), { status: 'new' });
        R.paused = 'הבדיקה נעצרה. מה שנבדק נשמר. אפשר להמשיך מתי שתרצי.';
      } else if (failed) R.paused = `${failed === 1 ? 'מבחן אחד לא נבדק' : `${failed} מבחנים לא נבדקו`} בקבוצה. ${failed === 1 ? 'הוא חזר' : 'הם חזרו'} לתור, ו„בדיקת כל השאר עכשיו” ${failed === 1 ? 'יבדוק אותו' : 'יבדוק אותם'}.`;
      Object.assign(R, { running: false, now: '' }); BT.mem = {};
      keepAwake(false); tick();
    }
  }

  /* ------------------------------------------------------------ the button, beside "בדיקת כל השאר עכשיו" on the exam screen */
  function addButton() {
    const now = [...VIEW.querySelectorAll('button')].find(b => /^(בדיקת כל השאר עכשיו|המשך בדיקה) \(/.test(b.textContent.trim()));
    if (!now || now.parentElement.querySelector('.bt-batch')) return;
    const eid = (location.hash.match(/^#exam-([^-]+)/) || [])[1]; if (!eid) return;
    now.after(h('button', { class: 'btn sec bt-batch', title: 'Claude בודק את כולם יחד, בחצי מחיר. זה לוקח בדרך כלל עד שעה או שעתיים.', onclick: () => runBatch(eid) }, 'בדיקת כל השאר עד מחר, בחצי מחיר'));
    now.parentElement.after(h('p', { class: 'small bt-note' }, 'בחצי מחיר: Claude בודק את כל השאר יחד, בדרך כלל עד שעה או שעתיים. הדף צריך להישאר פתוח. אם סוגרים אותו, הבדיקה ממשיכה כשפותחים שוב.'));
  }
  new MutationObserver(() => { if (VIEW?.isConnected) addButton(); }).observe(document.body, { childList: true, subtree: true });

  /* a batch that was sent before the page closed: picked up when the app opens again */
  (async () => {
    for (let i = 0; i < 100 && !(A.db && A.root); i++) await sleep(200);
    if (!A.db) return;
    const open = await call('GET', '').catch(() => []);
    for (const b of open) {
      if (b.status === 'draft') { await call('DELETE', `/${b.id}`).catch(() => {}); continue; }   // never sent: it is built again
      if (R.running) return;
      await runBatch(b.eid, b);
    }
  })();
})();
