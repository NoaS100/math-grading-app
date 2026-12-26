/* בודקת: screen: one paper (review and fix). */
'use strict';
/* ------------------------------------------------------------ screen: one paper (review and fix) */
async function vPaper(eid, sid, mode) {
  const main = VIEW;
  const ex = await getDoc(path('exams', eid));
  const sp = path('exams', eid, 'students', sid);
  const stu = await getDoc(sp);
  if (!ex || !stu) return go('exam-' + eid);
  const all = (await list(path('exams', eid, 'students'))).sort((a, b) => (a.order || 0) - (b.order || 0));
  const idx = all.findIndex(s => s.id === sid), many = all.length > 1;   // around in a circle: after the last comes the first (her report)
  /* by question (her wish): one question across the class. The line is the papers where that question was graded,
   * in her order; previous and next walk that line and open each paper at the question. The paper itself is as always. */
  const byQ = /^q\d+$/.test(mode || '') ? +mode.slice(1) : null;
  const qLine = byQ ? qLineOf(all, byQ) : null, qAt = byQ ? qLine.findIndex(s => s.id === sid) : -1;
  const inQ = byQ != null && qAt >= 0;
  const ring = inQ ? qLine : all, at = inQ ? qAt : idx, many2 = ring.length > 1;
  const prev = many2 ? ring[(at - 1 + ring.length) % ring.length] : null, next = many2 ? ring[(at + 1) % ring.length] : null;
  const hrefOf = s => `#paper-${eid}-${s.id}${inQ ? '-q' + byQ : ''}`;
  const crumbs = h('div', { class: 'crumbs' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' ‹ ', h('a', { href: '#exam-' + eid }, ex.title), ' ‹ ', stu.name,
    stu.pid ? h('a', { class: 'toprof', href: '#student-' + stu.pid }, 'כל המבחנים של התלמיד ←') : null);
  const nav = h('div', { class: 'row' },
    prev ? h('a', { class: 'btn sec', href: hrefOf(prev), title: at === 0 ? 'מעבר לאחרון ברשימה' : '' }, '→ הקודם') : null,
    next ? h('a', { class: 'btn sec', href: hrefOf(next), title: at === ring.length - 1 ? 'חזרה לראשון ברשימה' : '' }, 'הבא ←') : null);
  const nameIn = h('input', { value: stu.name, class: 'namein', 'aria-label': 'שם התלמיד', onchange: e => renamePaper(e.target) });
  // a corrected name: the paper goes to the student with that name, or to a new student (her report)
  async function renamePaper(inp) {
    let n = inp.value.trim(); if (!n || n === stu.name) { inp.value = stu.name; return; }
    const people = await list(path('people')).catch(soft([]));
    const same = people.find(p => norm(p.name) === norm(n) && p.id !== stu.pid);
    const mine = stu.pid ? (await papersOf(stu.pid).catch(soft([]))).filter(x => !(x.ex.id === eid && x.s.id === sid)) : [];
    let pid = stu.pid, msg;
    if (same) { pid = same.id; msg = `✓ המבחן עבר לפרופיל של ${same.name}`; inp.value = n = same.name; }
    else if (stu.pid && !mine.length && people.some(p => p.id === stu.pid)) { await patch(path('people', stu.pid), { name: n }); msg = '✓ השם עודכן, גם בפרופיל'; }
    else { pid = await newPerson({ name: n, units: ex.units || '' }); msg = `✓ נפתח פרופיל חדש: ${n}`; }
    const twice = same && all.some(s => s.id !== sid && s.pid === same.id);
    Object.assign(stu, { name: n, pid }); await patch(sp, { name: n, pid });
    const a = crumbs.querySelector('.toprof'); if (a) a.href = '#student-' + pid;
    crumbs.childNodes[4].textContent = n;
    toast(twice ? '⚠ לתלמיד הזה כבר יש מבחן אחר כאן. אם זה אותו מבחן, אפשר למחוק אחד מהם.' : msg);
  }
  function rescan() {
    const msg = h('div', { class: 'small' });
    const inp = h('input', { type: 'file', accept: '.pdf,image/*', hidden: true, onchange: async e => {
      const f = e.target.files[0]; if (!f) return;
      try { await replaceScan(sp, stu, f, (i, n) => set(msg, h('span', { class: 'spin' }), ` מעלה דף ${i}${n ? ' מתוך ' + n : ''}`)); go('exam-' + eid); }
      catch (err) { console.error(err); msg.className = 'msg err'; set(msg, `לא הצלחתי להעלות את ${f.name}. ${err?.code === 'quota_exceeded' ? 'נגמר המקום לשמירת תמונות.' : 'אולי הקובץ פגום?'}`); }
    } });
    return h('span', {}, sure('החלפת הסריקה בקובץ אחר', async () => { inp.click(); const b = inp.previousSibling; setTimeout(() => { b.disabled = false; b.classList.remove('busy'); b.textContent = 'החלפת הסריקה בקובץ אחר'; }, 300); }, 'btn sec mini'), inp, msg);
  }
  function dangerZone() {
    return h('details', { class: 'more' }, h('summary', { class: 'small' }, 'עוד אפשרויות לתלמיד הזה'),
      h('div', { class: 'row', style: 'margin-top:10px' },
        sure('בדיקה מחדש מההתחלה', async () => { const { id, name, pid, order, created, pages } = stu; await put(sp, { id, name, pid: pid || '', order, created, pages: pages.map(p => ({ ...p, rotate: 0 })), status: 'new', results: {} }); go('exam-' + eid); }, 'btn sec mini'),
        A.assets ? rescan() : null, A.assets ? addPages() : null, moveBox(),
        sure('מחיקת המבחן הזה', async () => { if (R.eid === eid) stopRun(); await trashPaper(eid, stu); toast('המבחן נמחק. אפשר להחזיר אותו מדף המבחן עד 30 יום.'); go('exam-' + eid); }, 'btn sec mini redt')));
  }
  // a page was left out of the scan: add it at the end, and Claude checks the whole paper again
  function addPages() {
    const msg = h('div', { class: 'small' });
    const inp = h('input', { type: 'file', accept: '.pdf,image/*', multiple: true, hidden: true, onchange: async e => {
      const fs = [...e.target.files]; if (!fs.length) return;
      try {
        if (R.eid === eid) stopRun();
        const more = [];
        for (const f of fs) more.push(...await scanPages(f, (i, n) => set(msg, h('span', { class: 'spin' }), ` מעלה דף ${i}${n ? ' מתוך ' + n : ''}`)));
        const { id, name, pid, order, created, pages } = stu;
        await put(sp, { id, name, pid: pid || '', order, created, pages: [...pages, ...more], status: 'new', results: {} });
        toast(`✓ נוספו ${more.length === 1 ? 'דף אחד' : more.length + ' דפים'}. Claude יבדוק את כל המבחן מחדש.`); go('exam-' + eid);
      } catch (err) { console.error(err); msg.className = 'msg err'; set(msg, `לא הצלחתי להעלות. ${err?.code === 'quota_exceeded' ? 'נגמר המקום לשמירת תמונות.' : 'אולי הקובץ פגום?'}`); }
    } });
    return h('span', {}, h('button', { class: 'btn sec mini', onclick: () => inp.click() }, 'הוספת דפים שחסרו'), inp, msg);
  }
  // uploaded to the wrong exam: it moves, with its pages and student, and is checked there from the start
  function moveBox() {
    const box = h('span');
    const open = async () => {
      const others = (await examList().catch(soft([]))).filter(x => x.id !== eid && x.status === 'ready').sort((a, b) => (b.created || 0) - (a.created || 0));
      if (!others.length) return set(box, h('span', { class: 'small' }, 'אין מבחן אחר להעביר אליו.'));
      const sel = h('select', {}, h('option', { value: '' }, 'לאיזה מבחן?'), others.map(x => h('option', { value: x.id }, [x.title, heDate(x.date)].filter(Boolean).join(' · '))));
      set(box, sel, h('button', { class: 'btn mini', onclick: async e => {
        const to = sel.value; if (!to) return sel.focus();
        e.target.disabled = true; if (R.eid === eid) stopRun();
        const there = await list(path('exams', to, 'students')).catch(soft([]));
        const { id, name, pid, created, pages } = stu;
        await put(path('exams', to, 'students', id), { id, name, pid: pid || '', order: Math.max(0, ...there.map(s => s.order || 0)) + 1, created, moved: Date.now(), pages, status: 'new', results: {} });
        await del(sp); toast('✓ המבחן הועבר. Claude יבדוק אותו שם לפי המחוון של המבחן ההוא.'); go('exam-' + to);
      } }, 'להעביר'), h('button', { class: 'lnk', onclick: () => set(box, btn()) }, 'ביטול'));
    };
    const btn = () => h('button', { class: 'btn sec mini', onclick: open }, 'זה מבחן אחר? להעביר');
    set(box, btn()); return box;
  }

  if (stu.status !== 'review' && stu.status !== 'approved') {
    const [, t] = ST[stu.status] || ST.new;
    set(main, crumbs, h('div', { class: 'top' }, nameIn, nav),
      h('div', { class: 'box' }, h('h2', {}, t), stu.error ? h('p', {}, stu.error) : null,
        h('p', { class: 'lead' }, stu.status === 'error' ? 'אפשר לנסות שוב: Claude יבדוק את המבחן הזה עכשיו, לפני האחרים.' : 'המבחן יופיע כאן כשהבדיקה שלו תסתיים.'),
        h('div', { class: 'row' }, stu.status === 'error' ? h('button', { class: 'btn', onclick: async () => {
          const all = await list(path('exams', eid, 'students'));
          const first = Math.min(0, ...all.filter(x => x.status === 'new').map(x => x.order || 0));
          await patch(sp, { status: 'new', error: '', order: first - 1 });
          if (!R.running) run(eid, 1); else toast('Claude יבדוק אותו מיד אחרי המבחן שהוא בודק עכשיו');
          go('exam-' + eid);
        } }, 'לנסות שוב') : null,
          h('a', { class: 'btn sec', href: '#exam-' + eid }, 'חזרה למבחן'))),
      pageThumbs(stu), dangerZone());
    return;
  }

  /* ---------------- state ---------------- */
  const results = stu.results || {};                       // a private copy (getDoc clones), safe to edit
  const pages = await Promise.all(stu.pages.map(pageCanvas));
  // papers graded before G.tidy existed (or by an odd answer): put every mark on its real step and on its page
  if (Object.values(results).map(r => G.tidy(r, n => pageH(pages[n - 1]))).some(Boolean)) patch(sp, { results });
  // she has seen this paper: from now on nothing changes it behind her back, and Claude grades the next ones
  if (!stu.seen) { stu.seen = Date.now(); patch(sp, { seen: stu.seen }).catch(soft()); }
  keepAhead(eid).catch(soft());
  /* papers mapped before Claude looked for the "ציון" box: look once, on page 1 only, and write the grade in it */
  if (stu.map && stu.map.scoreBox === undefined && A.sample && pages[0]) (async () => {
    const [w, h] = G.fitClaude(pages[0].width, pages[0].height);
    const o = await ask(G.scoreBoxPrompt(w, h), [await G.claudeJpeg(pages[0])], undefined, undefined, { job: 'scorebox', eid });
    stu.map.scoreBox = G.scoreBoxUnits(o?.scorebox, [w, h], 0) ?? null;
    await patch(sp, { map: { ...stu.map } });
    if (main.isConnected && stu.map.scoreBox) repaint(qList()[0]?.q);
  })().catch(soft());
  const qPages = new Set(inQ ? [...((stu.map?.questions || []).find(x => +x.q === byQ)?.pages || []), ...(results[byQ] ? Array.from({ length: pages.length }, (_, i) => i + 1).filter(n => (results[byQ].marks || []).some(m => m.page === n) || (results[byQ].parts || []).some(p => p.page === n) || results[byQ].firstPage === n) : [])] : []);
  const S = { sel: null, adding: false, undo: [], onUndo: [], saveT: null, lay: {}, draft: {}, reopen: {}, answers: {}, busy: {}, whys: new Set(), findSaved: JSON.stringify(stu.findings || []) };
  const qList = () => Object.values(results).filter(r => r && r.parts).sort((a, b) => a.q - b.q);
  /* areas not graded (her wish, 23.12): a draft page is one area on all of it, a crossed-out part a frame; on her copy only */
  const skipList = () => Array.isArray(stu.skip) ? stu.skip : (stu.map?.pages || []).filter(p => p.draft).map(p => ({ id: 'd' + p.page, page: p.page, box: null, why: 'טיוטה', by: 'claude' }));
  const drafts = { has: n => skipList().some(a => a.page === n && !Array.isArray(a.box) && a.kind !== 'only') };
  const pageMode = n => skipList().some(a => a.page === n && a.kind === 'only') ? 'only' : (S.mode?.[n] || 'skip');
  const skipOn = n => skipList().filter(a => a.page === n).map(a => ({ ...a, sel: S.selSkip === a.id }));
  const onPage = (r, n) => (r.marks || []).some(m => m.page === n) || (r.parts || []).some(p => p.page === n) || r.total?.page === n || (r.pageNotes || []).some(x => x.page === n) || r.firstPage === n;
  const pagesFor = n => qList().filter(r => onPage(r, n));
  const gradeNow = () => G.grade(results, stu, ex);
  /* the grade and the list of questions go on page 1 always, also when page 1 holds no answer (her report: they showed
   * on page 2), and the grade is written in the printed "ציון" box of the form when Claude found it */
  const firstUsed = () => 1;
  const scoreOn = n => n === 1 && Array.isArray(stu.map?.scoreBox) && gradeNow().round != null ? { box: stu.map.scoreBox, text: String(gradeNow().round) } : null;
  const header = () => { const g = gradeNow(); return { title: g.round != null ? `ציון: ${g.round}` : 'ציון: לבחירת המורה', lines: qList().map(r => `שאלה ${r.q}: ${fmt(G.score(r).pct)}%` + (g.extra.includes(r.q) ? ' (לא נספרת)' : '')) }; };
  const markOf = key => { if (!key) return null; const [q, i] = key.split(':'); const r = results[q]; return r?.marks?.[+i] ? { r, m: r.marks[+i], i: +i, key } : null; };
  const stepOf = (r, m) => { const p = r.parts.find(p => p.part === m.part); return p ? p.steps[m.step ?? 0] : null; };
  const partPage = (r, part) => r.parts.find(p => p.part === part)?.page || r.firstPage;
  const kinds = { deduct: 'הורדה', ok: 'סעיף נכון', note: 'הערה בלי הורדה', unclear: 'כתב לא ברור' };

  function snapshot(why) { if (why) S.whys.add(why); S.undo.push(JSON.stringify({ results, track: stu.track || null, acc: stu.acc || null, extra: stu.extra || null, findings: stu.findings || [] })); if (S.undo.length > 50) S.undo.shift(); }
  function save() { clearTimeout(S.saveT); S.saveT = setTimeout(flush, 500); }
  /* every change to the grade is written down: when, why, what moved (her report: 7 points gone and no way to find where) */
  const partGots = () => { const o = {}; for (const r of qList()) for (const p of G.score(r).parts) o[`${r.q}|${p.part}`] = p.got; return o; };
  S.base = { parts: partGots(), grade: gradeNow().round ?? null };
  function logChange() {
    const now = partGots(), g = gradeNow().round ?? null, parts = [];
    for (const k of new Set([...Object.keys(S.base.parts), ...Object.keys(now)])) {
      const a = S.base.parts[k] ?? 0, b = now[k] ?? 0;
      if (Math.abs(a - b) > 0.01) { const [q, part] = k.split('|'); parts.push({ q: +q, part, from: a, to: b }); }
    }
    if (!parts.length && g === S.base.grade) return;
    stu.log = [...(stu.log || []), { at: Date.now(), src: [...S.whys].join(' · ') || 'שינוי ביד', from: S.base.grade, to: g, parts, approved: stu.status === 'approved' }].slice(-100);
    S.base = { parts: now, grade: g }; S.whys.clear();
    drawHist(); drawBar();
  }
  /* findings a second look added while this paper was open stay: the saved list is the base, and what she did here wins */
  async function flush() {
    clearTimeout(S.saveT); S.saveT = null;
    if (qList().map(r => G.normalize(r)).some(Boolean)) setTimeout(() => changed(null));   // every lost point shows on the page
    logChange();
    const doc = { results, track: stu.track || null, acc: stu.acc || null, extra: stu.extra || null, status: stu.status, log: stu.log || [] };
    const now = JSON.stringify(stu.findings || []);
    if (now === S.findSaved) return patch(sp, doc);      // she did not touch a finding: what a second look added meanwhile stays as saved
    const remote = (await getDoc(sp).catch(soft(null)))?.findings;
    if (Array.isArray(remote)) {                         // the saved list is the base, and what she did here wins
      const mine = new Map((stu.findings || []).map(f => [f.id, f]));
      const merged = remote.map(f => mine.get(f.id) || f);
      const fresh = merged.filter(f => !mine.has(f.id)).length;
      stu.findings = merged;
      if (fresh) setTimeout(() => { for (let n = 1; n <= pages.length; n++) drawPanel(n); drawBar(); });
    }
    S.findSaved = JSON.stringify(stu.findings || []);
    return patch(sp, { ...doc, findings: stu.findings || [] });
  }
  /* after a change to question q (or everything): redraw only the pages it touches, the first page (the grade) and the bar */
  function changed(q, alsoPage) {
    const want = new Set([firstUsed()]);
    if (alsoPage) want.add(alsoPage);
    for (let n = 1; n <= pages.length; n++) if (q == null || (results[q] && onPage(results[q], n))) want.add(n);
    want.forEach(n => drawPage(n)); drawBar(); drawTools();
  }

  /* ---------------- the top bar: grade, questions, tools, approve ---------------- */
  const bar = h('div', { class: 'rvbar' });
  const trkHost = h('div', { class: 'trkhost' });     // the track question, below the bar: it scrolls away, the bar stays small
  const toolBox = h('div', { class: 'row tools' });
  /* how this paper is counted: the exam's tracks, an accommodation, and what is off (her rule A1) */
  function trackBox(g) {
    const sc = G.scheme(ex), many = sc.tracks.length > 1;
    const pick = (id, acc) => { snapshot('שינוי אופן החישוב'); stu.track = id; stu.acc = acc || null; save(); changed(null); };
    const label = o => `${o.name || (o.n + ' שאלות')}: ${o.round}`;
    const why = [];
    if (g.extra.length) why.push(`${g.extra.length === 1 ? 'שאלה ' + g.extra[0] + ' לא נספרת' : 'שאלות ' + g.extra.join(', ') + ' לא נספרות'} בציון (נבדקה ללמידה)`);
    else if (g.off) why.push(`ענה על ${g.n} שאלות, ${g.name || 'המבחן'} סופר ${g.want}`);
    const pickExtra = how => { snapshot('בחירה אילו שאלות נספרות'); stu.extra = how; save(); changed(null); };
    const extraBox = g.byHow ? h('span', { class: 'row', style: 'gap:6px' },
      h('span', { class: 'small' }, `ענה על ${g.n} שאלות. לספור:`),
      h('button', { class: 'opt' + (stu.extra && g.how === 'first' ? ' on' : ''), title: 'כמו בבגרות: השאלות הראשונות במחברת, לפי סדר הכתיבה', onclick: () => pickExtra('first') }, `הראשונות לפי סדר הכתיבה: ${g.byHow.first}`),
      h('button', { class: 'opt' + (stu.extra && g.how === 'best' ? ' on' : ''), onclick: () => pickExtra('best') }, `הטובות ביותר: ${g.byHow.best}`)) : null;
    const accIn = h('input', { type: 'number', min: 1, max: 9, step: 1, value: g.acc || '', 'aria-label': 'בהקלה: כמה שאלות נספרות', style: 'width:60px;min-height:36px', onchange: e => { const n = Math.round(+e.target.value); if (n >= 1 && n <= 9) pick('acc', { n }); } });
    return h('div', { class: 'trk' + (g.ask ? ' ask' : '') },
      h('span', { class: 'small' }, g.ask ? `נמצאו ${g.n} שאלות. לחשב לפי:` : many ? `${g.n} שאלות. לחשב לפי:` : G.trackText(sc.tracks[0])),
      many ? g.options.filter(o => o.id !== 'acc').map(o => h('button', { class: 'opt' + (g.track === o.id ? ' on' : ''), onclick: () => pick(o.id) }, label(o))) : null,
      g.acc ? h('span', { class: 'opt on acc' }, 'הקלה של ', accIn, ` שאלות: ${g.round}`, h('button', { class: 'linkbtn', title: 'ביטול ההקלה', 'aria-label': 'ביטול ההקלה', onclick: () => pick(null) }, 'ביטול'))
        : h('button', { class: 'opt', title: 'לתלמיד עם הקלה, שנספרות אצלו פחות שאלות', onclick: () => pick('acc', { n: Math.max(1, (g.want || 3) - 1) }) }, 'הקלה…'),
      extraBox,
      why.length ? h('span', { class: 'small' }, why.join(' · ')) : null);
  }
  /* the by-question part of the bar: where she is in the line, "done with this question here", and the way out */
  function qBar(open, g) {
    const extra = g.extra || [], done = qFin(stu, byQ);
    const left = qList().filter(r => r.q !== byQ && !qFin(stu, r.q) && !extra.includes(r.q));
    const last = !done && !left.length && stu.status !== 'approved';          // the last question of this paper that waits for her
    const r = results[byQ], openQ = (r?.pending || []).filter(d => d.chosen == null).length + (stu.findings || []).filter(f => f.state === 'open' && +f.q === byQ).length
      + unclearMarks().filter(u => +u.key.split(':')[0] === byQ).length + noReasonList().filter(x => x.r.q === byQ).length;
    const canApprove = last && !open && !g.ask && g.round != null;           // nothing open anywhere in the paper: done and approved in one go
    return h('div', { class: 'qmode' },
      h('b', {}, `שאלה ${byQ}`), h('span', { class: 'small' }, `תלמיד ${qAt + 1} מתוך ${qLine.length}`),
      done ? h('span', { class: 'ok small' }, stu.status === 'approved' ? '✓ המבחן אושר' : `✓ סיימת את שאלה ${byQ}`)
        : openQ ? h('button', { class: 'btn', title: 'החלטות, כתב לא ברור והורדות בלי הסבר בשאלה הזו. לחיצה מובילה לבא בתור.', onclick: () => goToOpen(byQ) }, `עוד ${openQ === 1 ? 'דבר אחד' : openQ + ' דברים'} בשאלה ${byQ} לפני שמסיימים ←`)
        : canApprove ? h('button', { class: 'btn', id: 'qDoneBtn', title: 'זו השאלה האחרונה שנשארה במבחן הזה, ואין בו שום דבר פתוח', onclick: e => qDone(e.target, true) }, `✓ סיימתי את שאלה ${byQ} ואישור המבחן`)
        : h('button', { class: 'btn', id: 'qDoneBtn', title: 'נשמר, ועוברים לתלמיד הבא בשאלה הזו', onclick: e => qDone(e.target) }, `✓ סיימתי את שאלה ${byQ}, לבא ←`),
      last && !openQ ? h('span', { class: 'small qlast' }, canApprove ? 'זו השאלה האחרונה במבחן הזה: אפשר לאשר אותו.'
        : g.ask ? 'זו השאלה האחרונה במבחן הזה. לפני האישור: לבחור איך מחושב הציון.' : 'זו השאלה האחרונה במבחן הזה. לפני האישור נשארו דברים פתוחים בשאלות אחרות (הכפתור האדום).') : null,
      h('a', { class: 'lnk small', href: `#paper-${eid}-${sid}`, title: 'המבחן הזה כרגיל, והקודם והבא לפי הרשימה של המבחן' }, 'יציאה מהמעבר לפי שאלה'));
  }
  async function qDone(btn, andApprove) {
    btn.disabled = true;
    await flush();                                                    // her edits first
    stu.qDone = { ...(stu.qDone || {}), [byQ]: Date.now() };
    await patch(sp, { qDone: stu.qDone });
    if (andApprove) return approve();                                 // the usual approval, and on to the next answer
    toast(`✓ שאלה ${byQ} של ${stu.name}`);
    return qMoveOn();
  }
  /* the next answer to this question; when the class is done with it, the first answer of the next question (her wish) */
  async function qMoveOn(said) {
    const fresh = (await list(path('exams', eid, 'students'))).sort((a, b) => (a.order || 0) - (b.order || 0));
    const line = qLineOf(fresh, byQ), at2 = line.findIndex(s => s.id === sid);
    const nx = line.slice(at2 + 1).find(s => !qFin(s, byQ)) || line.find(s => s.id !== sid && !qFin(s, byQ));
    if (nx) { if (said) toast(said + ` עוברים ל${nx.name}, שאלה ${byQ}.`); return go(`paper-${eid}-${nx.id}-q${byQ}`); }
    const qs = qsOfExam(fresh), after = [...qs.filter(q => q > byQ), ...qs.filter(q => q < byQ)];
    for (const q of after) {
      const first = qLineOf(fresh, q).find(s => !qFin(s, q));
      if (first) { const t = `${said ? said + ' ' : ''}✓ סיימת את שאלה ${byQ} אצל כל הכיתה. ממשיכים לשאלה ${q}.`; toast(t); try { sessionStorage.setItem('bodeket-qnote', t); } catch (e) { /* private mode */ } return go(`paper-${eid}-${first.id}-q${q}`); }
    }
    toast(`${said ? said + ' ' : ''}✓ סיימת את כל השאלות אצל כל הכיתה.`); confetti(110); go('exam-' + eid);
  }
  function drawBar() {
    const g = gradeNow(), qs = qList();
    const decide = qs.reduce((a, r) => a + (r.pending || []).filter(d => d.chosen == null).length, 0) + (stu.findings || []).filter(f => f.state === 'open' && results[f.q]).length;
    const unclear = unclearMarks().length, noWhy = noReasonList().length, open = decide + unclear + noWhy;   // she goes over every unclear reading before approving (her report)
    const openText = noWhy && !decide && !unclear ? (noWhy === 1 ? 'הורדה אחת בלי הסבר לפני אישור ←' : `${noWhy} הורדות בלי הסבר לפני אישור ←`) : decide ? (decide === 1 ? 'עוד החלטה אחת' : `עוד ${decide} החלטות`) + (unclear ? ` ו־${unclear === 1 ? 'כתב לא ברור אחד' : unclear + ' כתב לא ברור'}` : '') + ' לפני אישור ←'
      : unclear === 1 ? 'עוד כתב לא ברור אחד לפני אישור ←' : `עוד ${unclear} מקומות עם כתב לא ברור לפני אישור ←`;
    const approved = stu.status === 'approved';
    // a second look can leave findings on a paper she already approved: show them in the same place (her report)
    const found = (stu.findings || []).filter(f => f.state === 'open' && results[f.q]).length;
    drawHist();
    set(bar,
      // who this is, with the way to the previous and the next: they stay in sight while she scrolls (her wish)
      h('div', { class: 'rvwho' },
        prev ? h('a', { class: 'btn sec mini', href: hrefOf(prev), title: 'הקודם: ' + prev.name, 'aria-label': 'המבחן הקודם' }, '→') : null,
        h('b', { class: 'rvname' }, stu.name),
        next ? h('a', { class: 'btn sec mini', href: hrefOf(next), title: 'הבא: ' + next.name, 'aria-label': 'המבחן הבא' }, '←') : null),
      inQ ? qBar(open, g) : null,
      h('div', { class: 'gr' }, h('strong', {}, g.round ?? '?'), h('span', { class: 'small' }, 'מתוך 100')),
      h('div', { class: 'qchips' }, qs.map(r => h('button', { class: 'qchip', title: 'לעמוד של השאלה', onclick: () => pgRows[r.firstPage - 1]?.scrollIntoView({ behavior: 'smooth' }) },
        'שאלה ' + r.q, h('b', { class: 'ltr' }, fmt(G.score(r).pct) + '%')))),
      g.ask || S.trkOpen ? null : h('button', { class: 'lnk small trkmini', title: 'מסלול, הקלה ואילו שאלות נספרות', onclick: () => { S.trkOpen = true; drawBar(); } },
        'איך מחושב הציון: ' + [g.name || (g.want ? g.want + ' שאלות' : ''), g.acc ? 'הקלה' : '', g.extra.length ? (g.extra.length === 1 ? 'שאלה אחת לא נספרת' : g.extra.length + ' שאלות לא נספרות') : ''].filter(Boolean).join(' · ') + ' ▾'),
      toolBox,
      autoList().length ? h('button', { class: 'lnk small autolnk', onclick: goToAuto }, autoList().length === 1 ? '◌ סימון אחד שנוסף לבד: לבדוק ←' : `◌ ${autoList().length} סימונים שנוספו לבד: לבדוק ←`) : null,
      h('div', { class: 'row', style: 'margin-inline-start:auto' },
        approved ? h('span', { class: 'ok' }, '✓ אושר') : null,
        approved && stu.approvedGrade != null && g.round !== stu.approvedGrade ? h('span', { class: 'small warnc', title: 'הציון השתנה אחרי שאישרת. מה השתנה: „מה השתנה בציון”, מתחת לסרגל.' }, `שונה אחרי האישור (היה ${stu.approvedGrade})`) : null,
        approved && found ? h('button', { class: 'btn', title: 'הבדיקה החוזרת מצאה כאן דברים לבדוק. לחיצה מובילה לבא בתור.', onclick: goToOpen },
          found === 1 ? 'הצעה אחת מהבדיקה החוזרת ←' : `${found} הצעות מהבדיקה החוזרת ←`) : null,
        approved && stu.approvedGrade != null && g.round !== stu.approvedGrade ? h('button', { class: 'btn', onclick: async () => { stu.approvedGrade = g.round; await patch(sp, { approvedGrade: g.round, approvedAt: Date.now() }); toast(`✓ אושר שוב, עם הציון ${g.round}`); drawBar(); } }, `לאשר שוב עם ${g.round}`) : null,
        approved ? h('button', { class: 'btn sec', onclick: async () => { stu.status = 'review'; await flush(); drawBar(); } }, 'ביטול האישור')
          : h('button', { class: inQ && !qFin(stu, byQ) ? 'btn sec' : 'btn', disabled: g.round == null, title: open ? 'לפני האישור: כל ההחלטות הצהובות, וכל מקום שבו הכתב לא ברור. לחיצה מובילה לבא בתור.' : '', onclick: open ? goToOpen : approve }, open ? openText : '✓ אישור המבחן'),
        h('details', { class: 'dl' }, h('summary', { class: 'btn sec' }, 'הורדה'),
          h('div', { class: 'menu' },
            h('button', { class: 'opt', onclick: () => download(false) }, 'המבחן המתוקן (לתלמיד)', h('span', { class: 'small', style: 'display:block' }, 'מה שהתלמיד מקבל: הסימונים, ההסברים והציון')),
            h('button', { class: 'opt', onclick: () => download(true) }, 'עותק לעצמי', h('span', { class: 'small', style: 'display:block' }, 'אותו דבר, ובנוסף ההדגשות של הבדיקה: צהוב איפה שעוד צריך להחליט, ומסגרות כתומות'))))));
    set(trkHost, g.ask || S.trkOpen ? trackBox(g) : null);
    document.documentElement.style.setProperty('--barh', bar.offsetHeight + 'px');
  }
  function unclearMarks() { return qList().flatMap(r => (r.marks || []).map((m, i) => ({ m, key: `${r.q}:${i}` }))).filter(x => x.m.kind === 'unclear')
    .sort((a, b) => (a.m.page - b.m.page) || ((a.m.box?.[1] || 0) - (b.m.box?.[1] || 0))); }
  // marks בודקת added by itself where points were lost with no mark: she checks each is in the right place
  function autoList() { return qList().flatMap(r => (r.marks || []).map((m, i) => ({ m, r, key: `${r.q}:${i}` })).filter(x => x.m.auto && x.m.kind === 'deduct')).sort((a, b) => a.m.page - b.m.page || (a.m.box?.[1] || 0) - (b.m.box?.[1] || 0)); }
  function goToAuto() { const x = autoList()[0]; if (!x) return; select(x.key, true); toast(`סימון שנוסף לבד ליד דף ${x.m.page}. אם הוא לא במקום, גררי אותו. אם הוא במקום, לחצי „הוא במקום הנכון”.`); }
  function noReasonList() { return qList().flatMap(r => G.noReason(r).map(x => ({ ...x, r, key: `${r.q}:${x.i}` }))).sort((a, b) => a.m.page - b.m.page || (a.m.box?.[1] || 0) - (b.m.box?.[1] || 0)); }
  /* the history of the grade, newest first */
  const histBox = h('div', { class: 'hist' });
  const when = t => new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  function drawHist() {
    const log = (stu.log || []).slice().reverse();
    if (!log.length && stu.status !== 'approved') { set(histBox); return; }
    set(histBox, h('details', { class: 'more', open: !!S.histOpen, ontoggle: e => { S.histOpen = e.target.open; } },
      h('summary', { class: 'small' }, log.length ? `מה השתנה בציון (${log.length === 1 ? 'שינוי אחד' : log.length + ' שינויים'})` : 'מה השתנה בציון'),
      stu.approvedAt ? h('p', { class: 'small' }, `אושר ב־${when(stu.approvedAt)}${stu.approvedGrade != null ? ` עם ציון ${stu.approvedGrade}` : ''}.`) : null,
      log.length ? h('ul', { class: 'hlist' }, log.map(e => h('li', {},
        h('span', { class: 'small' }, when(e.at) + (e.approved ? ' · אחרי האישור' : '')), ' ',
        e.from !== e.to ? h('b', {}, `ציון ${e.from ?? '?'} ← ${e.to ?? '?'}`) : null, ' ', h('span', {}, G.iso(e.src)),
        e.parts.length ? h('div', { class: 'small' }, e.parts.map(x => `שאלה ${x.q} סעיף ${x.part}: ${fmt(x.from)}% ← ${fmt(x.to)}%`).join(' · ')) : null)))
        : h('p', { class: 'small' }, 'עוד לא נרשמו שינויים. מעכשיו כל שינוי בציון נרשם כאן: מתי, למה, ובאיזה סעיף.')));
  }
  function goToOpen(onlyQ) {      // the next thing that waits for her (in question onlyQ, by question): scroll to it and make it blink
    let p = null; const inq = q => !onlyQ || +q === onlyQ;
    if (onlyQ instanceof Event) onlyQ = null;
    for (const r of qList().filter(r => inq(r.q))) { const d = (r.pending || []).find(x => x.chosen == null); if (d) { p = partPage(r, d.part); break; } }
    if (p == null) { const f = (stu.findings || []).find(x => x.state === 'open' && results[x.q] && inq(x.q)); if (f) p = f.change?.page || partPage(results[f.q], f.part); }
    if (p == null) {            // a deduction with no reason: open its mark, with the reason box ready
      const x = noReasonList().filter(x => inq(x.r.q))[0];
      if (x) { select(x.key, true); setTimeout(() => document.querySelector('.card.on textarea[data-f="why"]')?.focus(), 400); toast(`להורדה ליד דף ${x.m.page} אין הסבר לתלמיד. כתבי בשורה „ההסבר לתלמיד” למה ירדו הנקודות.`); return; }
    }
    if (p == null) {            // then every unclear reading, page by page
      const u = unclearMarks().filter(u => inq(u.key.split(':')[0]))[0]; if (!u) return;
      select(u.key, true); toast(`כתב לא ברור ליד דף ${u.m.page}. Claude קרא נכון? לוחצים „Claude קרא נכון”. כתוב משהו אחר? כותבים לו מה כתוב.`); return;
    }
    if (!pgRows[p - 1]) return;
    pgRows[p - 1].scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => { const el = pnEls[p - 1]?.querySelector('.pend:not(.done)'); if (!el) return; pnEls[p - 1].scrollTop = el.offsetTop - 10; el.classList.remove('blink'); void el.offsetWidth; el.classList.add('blink'); }, 500);
    toast(`ההחלטה הבאה מחכה ליד דף ${p}.`);
  }
  function drawTools() {
    set(toolBox,
      h('button', { class: 'btn sec', disabled: !S.undo.length, title: KEY + 'Z', onclick: undo }, '↶ ביטול'),
      h('button', { class: 'btn ' + (S.adding ? 'blue' : 'sec'), onclick: () => { S.adding = !S.adding; pgEls.forEach(el => el.classList.toggle('adding', S.adding)); drawTools(); if (S.adding) toast('לחצי על הטעות בדף.'); } }, S.adding ? 'ביטול הוספה' : '+ הוספת הורדה'));
  }
  function undo() {
    const j = S.undo.pop(); if (!j) return;
    const o = JSON.parse(j); for (const k of Object.keys(results)) delete results[k]; Object.assign(results, o.results); stu.track = o.track || null; stu.acc = o.acc || null; stu.extra = o.extra || null; stu.findings = o.findings || [];
    S.whys.add('ביטול (↶)'); S.sel = null; save(); changed(null);
    S.onUndo = S.onUndo.filter(f => !f());
  }

  /* ---------------- the pages, each with its own panel beside it ---------------- */
  const pgEls = [], pnEls = [], pgRows = [];
  pages.forEach((_, i) => {
    const n = i + 1;
    const el = h('div', { class: 'pg' });
    // in add mode a click anywhere on the page adds a mark there, even on top of another mark
    el.addEventListener('click', e => { if (S.addingSkip) { e.stopPropagation(); e.preventDefault(); addAreaAt(n, e); } else if (S.adding) { e.stopPropagation(); e.preventDefault(); addAt(n, e); } }, true);
    el.addEventListener('click', e => { if (e.target.tagName === 'CANVAS' && S.sel) select(null); });
    const pn = h('div', { class: 'ppanel' });
    pgEls.push(el); pnEls.push(pn);
    pgRows.push(h('div', { class: 'prow' }, el, pn));
    if (inQ && !qPages.has(n)) {                                      // by question: the rest of the paper is there, dimmed, with where it starts (her report)
      pgRows.at(-1).classList.add('offq');
      const before = n < Math.min(...qPages), edge = before ? !qPages.has(n + 1) || n + 1 > pages.length ? null : n : qPages.has(n - 1) ? n : null;
      if (!before && edge) pgRows.at(-1).before(h('div', { class: 'qedge' }, `כאן נגמרת שאלה ${byQ}. מכאן שאר המבחן`));
    }
  });
  // the page large, to read small handwriting (on the phone): pinch or the buttons, drag to move
  function zoomPage(cv, n) {
    if (!cv) return;
    let z = 2;
    const img = h('img', { src: cv.toDataURL('image/jpeg', 0.92), alt: `דף ${n}, מוגדל` });
    const box = h('div', { class: 'zbox' }, img);
    const size = () => { img.style.width = z * 100 + '%'; };
    const dlg = h('dialog', { class: 'zoomdlg', 'aria-label': `דף ${n}, מוגדל` },
      h('div', { class: 'zbar' }, h('b', {}, `דף ${n}`),
        h('button', { class: 'btn sec mini', 'aria-label': 'להקטין', onclick: () => { z = Math.max(1, z - 0.5); size(); } }, '−'),
        h('button', { class: 'btn sec mini', 'aria-label': 'להגדיל', onclick: () => { z = Math.min(5, z + 0.5); size(); } }, '+'),
        h('button', { class: 'btn mini', onclick: () => dlg.close() }, 'סגירה')),
      box);
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg); size(); dlg.showModal();
  }
  function drawPage(n) {
    const first = n === firstUsed();
    const { canvas, layout, units } = G.render(pages[n - 1], n, pagesFor(n), { review: true, sel: S.sel, draft: drafts.has(n), header: first ? header() : null, score: scoreOn(n), skip: skipOn(n) });
    S.lay[n] = units;
    const el = pgEls[n - 1], W = units.W, H = units.H;
    const pct = (x0, y0, x1, y1) => `left:${(G.MARGIN + x0) / W * 100}%;top:${y0 / H * 100}%;width:${(x1 - x0) / W * 100}%;height:${(y1 - y0) / H * 100}%`;
    const hits = layout.map(L => {
      const o = markOf(L.key), [x0, y0, x1, y1] = L.rect;
      const b = h('button', { class: 'hit' + (S.sel === L.key ? ' on' : ''), 'data-key': L.key, 'aria-label': o ? `${kinds[o.m.kind]}, שאלה ${o.r.q}, סעיף ${o.m.part}` : '', style: pct(x0 - 8, y0 - 8, x1 + 8, y1 + 8) });
      dragMove(b, L.key, n);
      return b;
    });
    const zm = h('button', { class: 'zm', title: 'להגדיל את הדף', 'aria-label': `להגדיל את דף ${n}`, onclick: e => { e.stopPropagation(); zoomPage(el.querySelector('canvas'), n); } }, '🔍 הגדלה');
    const kids = [canvas, h('span', { class: 'no' }, `דף ${n}${drafts.has(n) ? ' · טיוטה' : ''}`), zm, hits];
    const o = markOf(S.sel);
    if (o && o.m.page === n && Array.isArray(o.m.box)) kids.push(boxEditor(o, n, pct));     // handles to move and resize the box
    for (const a of skipOn(n)) {
      const b = Array.isArray(a.box) ? a.box : [6, 6, 994, H - 6];
      if (a.sel && Array.isArray(a.box)) kids.push(areaEditor(a, n, pct));
      else kids.push(h('button', { class: 'hit skiphit', 'aria-label': `אזור שלא נבדק, ${a.box ? 'חלק מהדף' : 'כל הדף'}`, style: pct(b[0], b[1], b[2], Math.min(b[1] + 34, b[3])),
        onclick: e => { if (S.adding || S.addingSkip) return; e.stopPropagation(); S.selSkip = a.id; S.sel = null; drawPage(n); } }));
    }
    set(el, kids);
    el.classList.toggle('adding', S.adding);
    drawPanel(n);
  }
  /* only the pictures of question q's pages, so the editor she is typing in stays as it is */
  function repaint(q) {
    for (let n = 1; n <= pages.length; n++) if (n === firstUsed() || (results[q] && onPage(results[q], n))) {
      const old = pgEls[n - 1]?.querySelector('canvas'); if (!old) continue;
      const { canvas, units } = G.render(pages[n - 1], n, pagesFor(n), { review: true, sel: S.sel, draft: drafts.has(n), header: n === firstUsed() ? header() : null, score: scoreOn(n), skip: skipOn(n) });
      S.lay[n] = units; old.replaceWith(canvas);
    }
  }
  // keep a moved box whole and on its page
  const keepOn = (b, n) => { const w = b[2] - b[0], hh = b[3] - b[1], H = S.lay[n]?.H || 1414;
    const x0 = Math.max(0, Math.min(b[0], 1000 - w)), y0 = Math.max(0, Math.min(b[1], H - hh)); return [x0, y0, x0 + w, y0 + hh].map(Math.round); };
  const toUnits = (n, dxPx) => S.lay[n].W / pgEls[n - 1].getBoundingClientRect().width * dxPx;

  /* drag a mark (its whole label group) to move it; a click selects it */
  function dragMove(b, key, n) {
    let st = null;
    b.addEventListener('pointerdown', e => { if (S.adding || e.button) return; st = { x: e.clientX, y: e.clientY, moved: false }; b.setPointerCapture(e.pointerId); e.preventDefault(); });
    b.addEventListener('pointermove', e => {
      if (!st) return; const dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (!st.moved && Math.hypot(dx, dy) < 5) return;
      st.moved = true; b.style.transform = `translate(${dx}px,${dy}px)`; b.classList.add('dragging');
    });
    b.addEventListener('pointerup', e => {
      if (!st) return; const { moved } = st, dx = e.clientX - st.x, dy = e.clientY - st.y; st = null;
      if (!moved) { select(key); return; }
      const o = markOf(key);
      if (o?.m?.box) { snapshot(); const k = toUnits(n, 1); o.m.box = keepOn(o.m.box.map((v, j) => v + (j % 2 ? dy : dx) * k), n); delete o.m.auto; save(); }
      S.sel = key; drawPage(n); drawBar();
    });
    b.addEventListener('pointercancel', () => { st = null; b.style.transform = ''; });
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(key); } });
  }
  /* the selected mark: its own box, with a handle on each corner */
  function boxEditor(o, n, pct) {
    const [x0, y0, x1, y1] = o.m.box;
    const bx = h('div', { class: 'bx', style: pct(x0 - 7, y0 - 7, x1 + 7, y1 + 7), title: 'גררי להזזה, או את הפינות לשינוי גודל' });
    const corners = ['nw', 'ne', 'sw', 'se'].map(c => h('span', { class: 'hd ' + c, 'data-c': c }));
    bx.append(...corners);
    let st = null;
    bx.addEventListener('pointerdown', e => {
      if (e.button || S.adding) return; e.stopPropagation(); e.preventDefault();
      const r = pgEls[n - 1].getBoundingClientRect();
      st = { c: e.target.dataset.c || 'move', x: e.clientX, y: e.clientY, box: [...o.m.box], k: S.lay[n].W / r.width };
      bx.setPointerCapture(e.pointerId);
    });
    const calc = e => {
      const dx = (e.clientX - st.x) * st.k, dy = (e.clientY - st.y) * st.k, b = [...st.box];
      if (st.c === 'move') { b[0] += dx; b[2] += dx; b[1] += dy; b[3] += dy; return keepOn(b, n); }
      if (st.c.includes('w')) b[0] = Math.min(b[0] + dx, b[2] - 12); if (st.c.includes('e')) b[2] = Math.max(b[2] + dx, b[0] + 12);
      if (st.c.includes('n')) b[1] = Math.min(b[1] + dy, b[3] - 8); if (st.c.includes('s')) b[3] = Math.max(b[3] + dy, b[1] + 8);
      const H = S.lay[n].H;
      return [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(1000, b[2]), Math.min(H, b[3])].map(Math.round);
    };
    bx.addEventListener('pointermove', e => { if (!st) return; const b = calc(e); bx.style.cssText = pct(b[0] - 7, b[1] - 7, b[2] + 7, b[3] + 7); });
    bx.addEventListener('pointerup', e => {
      if (!st) return; const b = calc(e), moved = b.some((v, j) => Math.abs(v - st.box[j]) > 1); st = null;
      if (!moved) return;
      snapshot(); o.m.box = b; save(); drawPage(n);
    });
    bx.addEventListener('pointercancel', () => { st = null; drawPage(n); });
    return bx;
  }
  /* ---------------- areas not graded ---------------- */
  async function saveSkip(n, list, msg) {
    stu.skip = list; stu.skipDirty = [...new Set([...(stu.skipDirty || []), n])];
    await patch(sp, { skip: stu.skip, skipDirty: stu.skipDirty });
    drawPage(n); if (msg) toast(msg);
  }
  function areaEditor(a, n, pct) {
    const bx = h('div', { class: 'bx skipbx', style: pct(a.box[0], a.box[1], a.box[2], a.box[3]), title: 'גררי להזזה, או את הפינות לשינוי גודל' });
    bx.append(...['nw', 'ne', 'sw', 'se'].map(c => h('span', { class: 'hd ' + c, 'data-c': c })));
    let st = null;
    const calc = e => {
      const dx = (e.clientX - st.x) * st.k, dy = (e.clientY - st.y) * st.k, b = [...st.box], H = S.lay[n].H;
      if (st.c === 'move') { b[0] += dx; b[2] += dx; b[1] += dy; b[3] += dy; return keepOn(b, n); }
      if (st.c.includes('w')) b[0] = Math.min(b[0] + dx, b[2] - 40); if (st.c.includes('e')) b[2] = Math.max(b[2] + dx, b[0] + 40);
      if (st.c.includes('n')) b[1] = Math.min(b[1] + dy, b[3] - 30); if (st.c.includes('s')) b[3] = Math.max(b[3] + dy, b[1] + 30);
      return [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(1000, b[2]), Math.min(H, b[3])].map(Math.round);
    };
    bx.addEventListener('pointerdown', e => { if (e.button) return; e.stopPropagation(); e.preventDefault();
      st = { c: e.target.dataset.c || 'move', x: e.clientX, y: e.clientY, box: [...a.box], k: S.lay[n].W / pgEls[n - 1].getBoundingClientRect().width }; bx.setPointerCapture(e.pointerId); });
    bx.addEventListener('pointermove', e => { if (!st) return; const b = calc(e); bx.style.cssText = pct(b[0], b[1], b[2], b[3]); });
    bx.addEventListener('pointerup', e => { if (!st) return; const b = calc(e), moved = b.some((v, j) => Math.abs(v - st.box[j]) > 1); st = null; if (!moved) return;
      saveSkip(n, skipList().map(x => x.id === a.id ? { ...x, box: b, by: 'her' } : x)); });
    bx.addEventListener('pointercancel', () => { st = null; drawPage(n); });
    return bx;
  }
  function addAreaAt(n, e) {
    const r = pgEls[n - 1].getBoundingClientRect(), { W, H } = S.lay[n];
    const ux = (e.clientX - r.left) / r.width * W - G.MARGIN, uy = (e.clientY - r.top) / r.height * H;
    if (ux < 0) { toast('לחצי על הדף עצמו, לא על השוליים.'); return; }
    const only = pageMode(n) === 'only';
    const b = keepOn([ux - 180, uy - 110, ux + 180, uy + 110], n), a = { id: newId(), page: n, box: b, why: only ? '' : 'סימנת', by: 'her', ...(only ? { kind: 'only' } : {}) };
    S.addingSkip = false; S.selSkip = a.id; S.sel = null; pgEls[n - 1].classList.remove('adding');
    // a frame of "grade only here" on a page that was all off: the whole-page area goes
    saveSkip(n, [...skipList().filter(x => !(only && x.page === n && x.kind !== 'only')), a], only ? 'נוסף אזור לבדיקה. גררי את הפינות כדי שיכסה בדיוק את מה שצריך לבדוק. אפשר להוסיף עוד.' : 'נוסף אזור שלא לבדוק. גררי את הפינות כדי שיכסה בדיוק את מה שלא צריך לבדוק. אפשר להוסיף עוד.');
  }
  // the questions a page holds: graded ones, and the ones Claude found there
  const qsOn = n => [...new Set([...qList().filter(r => onPage(r, n)).map(r => r.q), ...(stu.map?.questions || []).filter(q => q.pages?.includes(n)).map(q => +q.q)])].sort((a, b) => a - b);
  async function regradePage(n) {
    const whole = drafts.has(n), qs = qsOn(n);
    const remap = !whole && !qs.length ? [n] : [];          // it was a draft: Claude first reads which questions are on it
    if (!qs.length && !remap.length) { stu.skipDirty = (stu.skipDirty || []).filter(x => x !== n); await patch(sp, { skipDirty: stu.skipDirty }); drawPage(n); return; }
    snapshot(`בדיקה מחדש של דף ${n}`);
    for (const q of qs) delete results[q];
    stu.skipFixed = [...new Set([...(stu.skipFixed || []), n])]; stu.skipDirty = (stu.skipDirty || []).filter(x => x !== n);
    await flush();
    await patch(sp, { skip: skipList(), skipFixed: stu.skipFixed, skipDirty: stu.skipDirty, remap: [...new Set([...(stu.remap || []), ...remap])], status: 'new' });
    toast(qs.length ? `Claude בודק מחדש את ${qs.length > 1 ? 'שאלות' : 'שאלה'} ${qs.join(', ')}, לפי האזורים שסימנת.` : `Claude קורא את דף ${n} ובודק את מה שכתוב בו.`);
    if (!R.running) run(eid, 1); go('exam-' + eid);
  }
  function areasBox(n) {
    const areas = skipList().filter(a => a.page === n), dirty = (stu.skipDirty || []).includes(n), qs = qsOn(n), only = pageMode(n) === 'only';
    const setMode = async m => {
      if (m === pageMode(n)) return;
      S.mode = { ...(S.mode || {}), [n]: m };
      if (areas.length) await saveSkip(n, skipList().filter(a => a.page !== n), m === 'only' ? 'עכשיו מסמנים מה כן לבדוק: לחצי על „+ לסמן אזור לבדיקה” ואז על הדף.' : 'עכשיו מסמנים מה לא לבדוק.');
      else drawPanel(n);
    };
    const row = a => h('div', { class: 'skiprow' + (S.selSkip === a.id ? ' on' : '') },
      h('div', {}, h('b', {}, a.kind === 'only' ? 'נבדק רק מה שבתוך המלבן' : a.box ? 'חלק מהדף לא נבדק' : 'כל הדף לא נבדק'), a.why ? ` · ${a.why}` : '', a.by === 'claude' ? h('span', { class: 'small' }, ' (Claude סימן)') : null),
      h('div', { class: 'row' },
        h('button', { class: 'lnk', onclick: () => { S.selSkip = a.id; S.sel = null;
          if (!a.box) saveSkip(n, skipList().map(x => x.id === a.id ? { ...x, box: [30, 30, 970, Math.round((S.lay[n]?.H || 1414) - 30)], by: 'her' } : x), 'עכשיו גררי את הפינות כדי שהמלבן יכסה רק את מה שלא צריך לבדוק.');
          else drawPage(n); } }, a.box ? 'לשנות את המלבן' : 'רק חלק מהדף'),
        h('button', { class: 'lnk', onclick: () => { if (S.selSkip === a.id) S.selSkip = null; saveSkip(n, skipList().filter(x => x.id !== a.id), 'האזור הוסר. לחצי על „לבדוק מחדש את הדף” כדי ש־Claude יבדוק לפי מה שנשאר.'); } }, a.kind === 'only' ? 'להסיר את המלבן' : 'להסיר: לבדוק גם את זה')));
    return h('details', { class: 'skipbox', open: !!areas.length || dirty },
      h('summary', {}, areas.length ? (only ? `נבדק רק מה שבמלבנים הירוקים (${areas.length})` : `אזורים שלא נבדקים בדף הזה (${areas.length})`) : 'יש בדף הזה משהו שלא צריך לבדוק?'),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'מה מסמנים בדף הזה?' },
        h('button', { class: 'chip' + (!only ? ' on' : ''), onclick: () => setMode('skip') }, 'לסמן מה לא לבדוק'),
        h('button', { class: 'chip' + (only ? ' on' : ''), onclick: () => setMode('only') }, 'לסמן רק מה לבדוק')),
      h('p', { class: 'small' }, only ? 'נבדק רק מה שבתוך המלבנים הירוקים, וכל השאר לא נבדק. אפשר כמה מלבנים בדף. התלמיד לא רואה אותם.' : 'מה שבתוך מלבן אפור לא נבדק ולא נספר. אפשר כמה מלבנים בדף. התלמיד לא רואה אותם.'),
      areas.map(row),
      h('div', { class: 'row', style: 'margin-top:6px' },
        h('button', { class: 'btn sec mini' + (S.addingSkip ? ' on' : ''), onclick: () => { S.addingSkip = !S.addingSkip; S.adding = false; pgEls[n - 1].classList.toggle('adding', S.addingSkip); if (S.addingSkip) toast(only ? 'לחצי על הדף במקום שצריך לבדוק.' : 'לחצי על הדף במקום שלא צריך לבדוק.'); drawPanel(n); } },
          S.addingSkip ? 'ביטול הסימון' : only ? (areas.length ? '+ עוד אזור לבדיקה' : '+ לסמן אזור לבדיקה') : (areas.some(a => a.box) ? '+ עוד אזור שלא לבדוק' : '+ לסמן אזור שלא לבדוק')),
        drafts.has(n) || only ? null : h('button', { class: 'btn sec mini', onclick: () => saveSkip(n, [...skipList().filter(a => a.page !== n || Array.isArray(a.box)), { id: newId(), page: n, box: null, why: 'סימנת', by: 'her' }], 'כל הדף מסומן כלא לבדיקה.') }, 'כל הדף לא לבדיקה')),
      dirty || areas.length ? h('div', { class: dirty ? 'msg' : '', style: 'margin-top:8px' },
        dirty ? h('p', { class: 'small' }, `שינית את האזורים בדף הזה. Claude יבדוק מחדש את ${qs.length ? `${qs.length > 1 ? 'שאלות' : 'שאלה'} ${qs.join(', ')}` : 'מה שכתוב בדף'}: מה שבתוך המלבנים לא נבדק, וכל השאר נבדק. התיקונים שעשית ${qs.length > 1 ? 'בשאלות האלה' : 'בשאלה הזו'} יוחלפו בבדיקה החדשה.`) : null,
        sure('לבדוק מחדש את הדף לפי האזורים', () => regradePage(n), dirty ? 'btn' : 'btn sec mini')) : null);
  }
  function select(key, scroll) {
    const old = markOf(S.sel), o = markOf(key);
    S.sel = o ? key : null;
    const pgs = new Set([old?.m.page, o?.m.page].filter(Boolean));
    pgs.forEach(drawPage);
    if (o && scroll) pgEls[o.m.page - 1].querySelector(`.hit[data-key="${key}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (o) { const pn = pnEls[o.m.page - 1], card = pn.querySelector('.card.on'); if (card) pn.scrollTo({ top: card.offsetTop - 8, behavior: 'smooth' }); }
  }
  function addAt(n, e) {
    const r = pgEls[n - 1].getBoundingClientRect(), { W, H } = S.lay[n];
    const ux = (e.clientX - r.left) / r.width * W - G.MARGIN, uy = (e.clientY - r.top) / r.height * H;
    if (ux < 0) { toast('לחצי על הכתב של התלמיד, לא על השוליים.'); return; }
    let best = null;
    for (const res of qList()) for (const p of res.parts) if (p.page === n && p.y <= uy + 40 && (!best || p.y > best.p.y)) best = { res, p };
    if (!best) { const res = pagesFor(n)[0] || qList()[0]; if (res) best = { res, p: res.parts[0] }; }
    if (!best) return;
    snapshot();
    best.res.marks = best.res.marks || [];
    const stepIx = best.p.steps.reduce((bi, st, j, a) => (+st.score || 0) > (+a[bi].score || 0) ? j : bi, 0);   // the step that still has points
    const st0 = best.p.steps[stepIx]; if (st0 && +st0.score >= +st0.weight) st0.why = '';   // it had full marks: the old praise does not fit a deduction
    best.res.marks.push({ kind: 'deduct', edited: true, page: n, part: best.p.part, step: stepIx, amount: 0, box: [ux - 70, uy - 24, ux + 70, uy + 24].map(Math.round), fix: '', fixDir: 'ltr' });
    S.adding = false; S.sel = `${best.res.q}:${best.res.marks.length - 1}`; save(); drawPage(n); drawTools();
    toast('נוסף סימון. בחרי בצד כמה להוריד, וכתבי הסבר לתלמיד.');
  }

  /* ---------------- editing a mark ---------------- */
  function setAmount(o, v) {
    const s = stepOf(o.r, o.m); snapshot();
    let take = v;
    if (s) {                                   // a step cannot lose more than it has: the mark says what was really taken
      const has = Math.min(+s.weight || 0, (+s.score || 0) + (+o.m.amount || 0));
      take = Math.min(v, has); s.score = has - take;
      if (take < v) toast(take ? `בשלב הזה נשארו רק ${fmt(take)}%, אז הורדו ${fmt(take)}%. אפשר לבחור שלב אחר ב„על איזה שלב?”.` : 'בשלב הזה כבר אין נקודות להוריד. בחרי שלב אחר ב„על איזה שלב?”.');
    }
    const prevAmt = +o.m.amount || 0; o.m.amount = take; o.m.edited = true;
    if (s && prevAmt && take && prevAmt !== take) G.renumber(s, prevAmt, take);
    save(); changed(o.r.q);
    if (s?.why && (!take || /^\s*נכון/.test(s.why))) toast('שינית את ההורדה. כדאי לבדוק שההסבר לתלמיד בשוליים עדיין מתאים.');
  }
  function moveTo(o, part, step) {
    const old = stepOf(o.r, o.m); snapshot();
    if (o.m.kind === 'deduct' && old) old.score = Math.min(+old.weight || 0, (+old.score || 0) + (+o.m.amount || 0));
    o.m.part = part; o.m.step = step;
    const s = stepOf(o.r, o.m);
    if (o.m.kind === 'deduct' && s) { const take = Math.min(+o.m.amount || 0, +s.score || 0); s.score = (+s.score || 0) - take; o.m.amount = take; }
    save(); changed(o.r.q);
  }
  function remove(o) {
    snapshot();
    if (o.m.kind === 'deduct') { const s = stepOf(o.r, o.m); if (s) s.score = Math.min(+s.weight || 0, (+s.score || 0) + (+o.m.amount || 0)); }
    o.r.marks.splice(o.i, 1); S.sel = null; save(); changed(o.r.q, o.m.page);
    toast('הסימון נמחק. אפשר להחזיר עם ↶ ביטול.');
  }
  function editor(o) {
    const { r, m } = o, s = stepOf(r, m), kids = [];
    if (m.kind === 'deduct') {
      const w = +s?.weight || 20, vals = [...new Set([1, 2, 2.5, 3, 4, 5, 6, 8, 10, 15, 20, ...(+m.amount ? [+m.amount] : [])])].sort((a, b) => a - b);
      kids.push(h('label', {}, 'כמה להוריד?'), h('div', { class: 'chips' },
        vals.map(v => h('button', { class: 'chip' + (+m.amount === v ? ' on' : ''), disabled: v > w, title: v > w ? `השלב שווה ${fmt(w)}% בלבד` : '', onclick: () => setAmount(o, v) }, `−${fmt(v)}%`)),
        h('button', { class: 'chip' + (!+m.amount ? ' on' : ''), onclick: () => setAmount(o, 0) }, 'בלי הורדה')));
      const opts = r.parts.flatMap(p => p.steps.map((st, j) => ({ v: `${p.part}|${j}`, t: `סעיף ${p.part}: ${st.name} (${fmt(st.weight)}%)` })));
      kids.push(h('label', {}, 'על איזה שלב?'), h('select', { 'aria-label': 'על איזה שלב?', onchange: e => { const [p, j] = e.target.value.split('|'); moveTo(o, p, +j); } },
        opts.map(x => h('option', { value: x.v, selected: x.v === `${m.part}|${m.step ?? 0}` }, x.t))));
    }
    if (m.kind === 'unclear') {
      const u = (r.unclear || []).find(u => u.page === m.page && Math.abs((u.box?.[1] || 0) - (m.box?.[1] || 0)) < 40);
      if (u) kids.push(h('p', {}, 'Claude קרא כאן: ', h('b', { class: 'ltr' }, u.read || '?'), u.ifOther ? h('div', { class: 'small' }, 'אם כתוב משהו אחר: ' + u.ifOther) : null));
      kids.push(h('div', { class: 'row' },
        h('button', { class: 'btn sec', onclick: () => { snapshot(); r.unclear = (r.unclear || []).filter(x => x !== u); r.marks.splice(o.i, 1); S.sel = null; save(); changed(r.q, m.page); toast('✓ הסימון הוסר. הניקוד לא השתנה.'); } }, u ? 'Claude קרא נכון' : 'הכתב בסדר, להסיר את הסימון')),
        h('p', { class: 'small' }, 'כתוב שם משהו אחר? כתבי למטה, ב„תגובה ל־Claude”, מה כתוב באמת. Claude יבדוק שוב לפי זה.'));
    }
    if (m.kind !== 'ok') {                 // the page follows her typing; a formula is set as in Word
      let typing = false;
      const put = v => { if (!typing) { snapshot(); typing = true; } m.fix = v; m.fixDir = /[\u0590-\u05FF]/.test(v) ? 'rtl' : 'ltr'; m.edited = true; save(); clearTimeout(S.fixT); S.fixT = setTimeout(() => repaint(r.q), 250); };
      const inp = h('input', { 'data-f': 'fix', 'aria-label': 'מה כתוב ליד הסימון', dir: 'auto', value: m.fix || '', placeholder: 'למשל: x = 3   או   1/2,  x^2,  √(x+1)',
        oninput: e => put(e.target.value), onchange: e => { put(e.target.value); typing = false; setTimeout(() => drawPage(m.page)); } });
      const ins = t => { const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a; inp.value = inp.value.slice(0, a) + t + inp.value.slice(b);
        const k = t.indexOf('()'), at = a + (k >= 0 ? k + 1 : t.length); inp.focus(); inp.setSelectionRange(at, at); put(inp.value); };
      const keys = [['√()', 'שורש'], ['∫_()^()', 'אינטגרל עם גבולות'], ['^', 'חזקה, למשל x^2'], ['/', 'שבר, למשל 1/2 או (x+1)/(x−1)'], ['−', 'מינוס'], ['×', 'כפל'], ['·', 'כפל (נקודה)'], ['≈', 'בערך'], ['±', 'פלוס מינוס'], ['≤', 'קטן או שווה'], ['≥', 'גדול או שווה'], ['π', 'פאי']];
      kids.push(h('label', {}, 'מה כתוב ליד הסימון'), inp,
        h('div', { class: 'mathkeys', role: 'group', 'aria-label': 'סימנים מתמטיים' }, keys.map(([t, tip]) => h('button', { type: 'button', class: 'chip', tabindex: -1, title: tip, 'aria-label': tip, onmousedown: e => e.preventDefault(), onclick: () => ins(t === '∫_()^()' ? '∫_()^() ' : t) }, t === '√()' ? '√' : t === '∫_()^()' ? '∫' : t))),
        h('p', { class: 'small' }, 'שבר: 1/2 · חזקה: x^2 · שורש: √(x+1) · אינטגרל: ∫_(0)^(2) f(x)dx. בדף זה מופיע כמו בוורד.'));
    }
    if (m.kind === 'deduct') { let typing = false;   // each deduction has its own reason, beside its number in the margin
      const cur = G.reasonOf(r, m);
      if (!cur && +m.amount > 0) {           // she has to write why, and cannot tell (her report): what the step asks, and Claude's reason on request
        const pt = r.parts.find(p => p.part === m.part), st = pt?.steps?.[m.step ?? 0], wmsg = h('div', { class: 'small' });
        kids.push(h('div', { class: 'msg warn small whyhelp' },
          h('div', {}, `ההורדה הזו על סעיף ${m.part}${st?.name ? `, בשלב „${G.clean(st.name)}” (שווה ${fmt(+st.weight || 0)}%)` : ''}.`),
          st?.read ? h('div', {}, 'מה Claude קרא שם: ', h('span', { class: 'ltr' }, G.uniScripts(st.read))) : null,
          h('button', { class: 'btn sec mini', style: 'margin-top:6px', onclick: async e => {
            e.target.disabled = true; set(wmsg, h('span', { class: 'spin' }), ' Claude בודק…');
            try {
              const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
              const out = await ask(G.whyPrompt({ q: r.q, part: m.part, step: st, amount: +m.amount, res: G.compact(r), rubric: G.rubricSection(rubric, r.q) }), [], undefined, undefined, { job: 'why', eid });
              const w = G.clean(out?.why || '');
              if (!w) throw { code: 'invalid_json' };
              snapshot('הסבר להורדה מ־Claude'); m.why = w; save(); changed(r.q); select(o.key);
            } catch (err) { console.error(err); e.target.disabled = false; wmsg.className = 'msg err small'; set(wmsg, 'לא הצלחתי לקבל הסבר. אפשר לנסות שוב, או לכתוב בעצמך.'); }
          } }, 'Claude, למה ירדו כאן?'), wmsg));
      }
      kids.push(h('label', {}, 'ההסבר לתלמיד (בשוליים, ליד הסעיף)'), h('textarea', { 'data-f': 'why', 'aria-label': 'ההסבר לתלמיד', value: cur, placeholder: 'למה ירדו הנקודות? למשל: חסר נימוק למעבר בין השורות',
        oninput: e => { if (!typing) { snapshot(); typing = true; } m.why = e.target.value; m.edited = true; save(); clearTimeout(S.whyT); S.whyT = setTimeout(() => repaint(r.q), 250); },
        onchange: e => { if (!typing) snapshot(); typing = false; m.why = e.target.value; m.edited = true; save(); clearTimeout(S.whyT); setTimeout(() => changed(r.q)); } }));
      if (m.auto) kids.push(h('div', { class: 'msg warn small', style: 'margin-top:8px' }, 'הסימון הזה נוסף לבד, כי ירדו כאן נקודות בלי סימון על הדף. אפשר לגרור אותו למקום הטעות. ',
        h('button', { class: 'lnk', onclick: () => { snapshot(); delete m.auto; m.edited = true; save(); changed(r.q); } }, 'הוא במקום הנכון')));
    } else if (s) { let typing = false;           // the margin follows her typing; one ↶ undoes the whole edit
      const many = (r.parts.find(p => p.part === m.part)?.steps.length || 0) > 1;
      kids.push(h('label', {}, 'ההסבר לתלמיד בשוליים', many && s.name ? h('span', { class: 'small' }, ` (לשלב: ${s.name})`) : null), h('textarea', { 'data-f': 'why', 'aria-label': 'ההסבר לתלמיד בשוליים', value: s.why || '', placeholder: 'למשל: חסר dx בסוף האינטגרל',
        oninput: e => { if (!typing) { snapshot(); typing = true; } s.why = e.target.value; m.edited = true; save(); clearTimeout(S.whyT); S.whyT = setTimeout(() => repaint(r.q), 250); },
        onchange: e => { if (!typing) snapshot(); typing = false; s.why = e.target.value; m.edited = true; save(); clearTimeout(S.whyT); setTimeout(() => changed(r.q)); } })); }
    kids.push(h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', { class: 'btn sec', onclick: () => remove(o) }, 'מחיקת הסימון'),
      h('button', { class: 'lnk', onclick: () => select(null) }, 'סגירה')));
    kids.push(h('label', { style: 'margin-top:16px' }, 'תגובה ל־Claude על הסימון הזה'),
      askForm('mark:' + o.key, m.kind === 'unclear' ? 'למשל: כתוב שם 2.5 ולא 25' : 'למשל: כאן לא מורידים, הטעות נגררת מסעיף א', (t, say) => sendFeedback(r.q, t, o.i, say)));
    return h('div', { class: 'ed' }, kids);
  }

  /* a decision or finding she has dealt with: one short line, ticked, out of her way */
  const doneRow = (title, what, reopen, linkText = 'לשנות') => h('div', { class: 'donerow' },
    h('span', { class: 'tick', 'aria-hidden': 'true' }, '✓'), h('span', {}, h('b', {}, title + ': '), what),
    reopen && linkText ? h('button', { class: 'lnk', onclick: reopen }, linkText) : null);
  /* ---------------- the panel beside page n ---------------- */
  function drawPanel(n) {
    const pn = pnEls[n - 1], top = pn.scrollTop, kids = [];
    const rs = pagesFor(n);
    kids.push(areasBox(n));
    kids.push(h('div', { class: 'phead' }, h('b', {}, `דף ${n}`), rs.length ? ' · ' + rs.map(r => `שאלה ${r.q}`).join(', ') : drafts.has(n) ? ' · טיוטה, לא נבדק' : ' · אין כאן שאלה שנבדקה'));
    for (const r of rs) if (S.answers[r.q]?.page === n) kids.push(S.answers[r.q].el);   // Claude's answer, beside the page she asked from
    // decisions waiting for her, on the part that starts on this page
    for (const r of rs) (r.pending || []).forEach((d, di) => {
      if (partPage(r, d.part) !== n) return;
      const id = `d:${r.q}:${di}`;
      if (d.chosen != null && !S.reopen[id]) {      // decided: one closed line, like a ticked task
        kids.push(doneRow(`שאלה ${r.q}, סעיף ${d.part}`, 'החלטת: ' + G.clean(d.options?.[d.chosen]?.label || ''), () => { S.reopen[id] = true; drawPanel(n); }));
        return;
      }
      kids.push(h('div', { class: 'pend' + (d.chosen == null ? '' : ' done') }, h('p', {}, h('b', {}, `שאלה ${r.q}, סעיף ${d.part}: `), G.iso(G.clean(d.text))),
        h('div', { class: 'opts' }, (d.options || []).map((op, j) => h('button', { class: 'opt' + (d.chosen === j ? ' on' : ''),
          onclick: () => { snapshot(`החלטה בשאלה ${r.q} סעיף ${d.part}: ${op.label || ''}`); d.chosen = j; d.by = 'her'; G.applyDecision(r, d); G.tidy(r, n => pageH(pages[n - 1])); delete S.reopen[id]; save(); changed(r.q); } }, G.iso(G.clean(op.label)), (() => { const w = G.partWith(r, d, j); return h('small', {}, w ? `הסעיף יקבל ${fmt(w.got)}% מתוך ${fmt(w.max)}%` : `${fmt(op.score)}%`); })()))),
        // none of the options fits: tell Claude in her own words, and it decides this one her way
        h('details', { class: 'other', open: !!S.draft[id] || !!S.busy[id] }, h('summary', {}, 'אחר: לכתוב ל־Claude מה נכון כאן'),
          askForm(id, 'למשל: הנימוק מלא, לא מורידים כאן כלום', (t, say) => sendFeedback(r.q, t, null, say, { index: di, decision: d })))));
    });
    // the second look: things Claude found when it went over the whole class again
    for (const f of stu.findings || []) {
      const r = results[f.q]; if (!r) continue;
      const fp = f.change?.page || (f.change?.fp ? r.marks?.[findMark(r, f.change.fp)]?.page : null) || partPage(r, f.part);
      if (fp !== n && !(n === firstUsed() && !pages[fp - 1])) continue;
      const id = 'f:' + f.id, open = f.state === 'open', proposal = changeText(f);
      if (!open) {
        kids.push(doneRow(`בדיקה חוזרת · שאלה ${f.q}${f.part ? ', סעיף ' + f.part : ''}`, f.state === 'fixed' ? 'תוקן: ' + proposal : f.state === 'other' ? 'נשלח ל־Claude' : 'נשאר כמו שהיה',
          () => { snapshot(); if (f.state === 'fixed') toast('כדי לבטל את התיקון: ↶ ביטול, או לשנות את הסימון ביד.'); f.state = 'open'; save(); changed(f.q); drawBar(); }, f.state === 'fixed' ? null : 'לפתוח שוב'));
        continue;
      }
      const close = (state, ok = true) => { snapshot(); f.state = state; save(); changed(f.q); if (ok) drawBar(); };
      kids.push(h('div', { class: 'pend find' + (open ? '' : ' done') },
        h('p', {}, h('b', {}, `Claude בדק שוב ומצא · שאלה ${f.q}${f.part ? ', סעיף ' + f.part : ''}: `), f.what),
        f.why ? h('p', { class: 'small' }, f.why) : null,
        open ? h('div', { class: 'opts' },
          proposal ? h('button', { class: 'opt', onclick: () => {
            snapshot(`בדיקה חוזרת: ${f.what}`);
            if (!applyFinding(r, f)) { S.undo.pop(); toast('המבחן השתנה מאז שזה נמצא. אפשר לתקן ביד, ואז „להשאיר כמו שהיה”.'); return; }
            f.state = 'fixed'; save(); changed(f.q); drawBar(); toast('תוקן. אפשר לבטל עם ↶');
          } }, 'לתקן: ' + proposal) : null,
          h('button', { class: 'opt', onclick: () => close('kept') }, proposal ? 'להשאיר כמו שהיה' : 'ראיתי, בסדר'))
          : h('p', { class: 'small' }, f.state === 'fixed' ? '✓ תוקן' : f.state === 'other' ? '✓ נשלח ל־Claude' : '✓ נשאר כמו שהיה'),
        open ? h('details', { class: 'other', open: !!S.draft[id] || !!S.busy[id] }, h('summary', {}, 'אחר: לכתוב ל־Claude מה נכון כאן'),
          askForm(id, 'למשל: כאן כן מורידים, אבל רק 3%', async (t, say) => {
            await sendFeedback(f.q, `בבדיקה החוזרת נמצא בסעיף ${f.part}: ${f.what} ${f.why ? '(' + f.why + ')' : ''}${proposal ? ' ההצעה: ' + proposal + '.' : ''}\nהתשובה שלי: ${t}`, null, say);
            f.state = 'other'; save(); changed(f.q); drawBar();
          })) : null));
    }
    // the marks on this page, top to bottom
    const ms = rs.flatMap(r => (r.marks || []).map((m, i) => ({ r, m, i, key: `${r.q}:${i}` }))).filter(x => x.m.page === n)
      .sort((a, b) => (a.m.box?.[1] || 0) - (b.m.box?.[1] || 0));
    const numOf = new Map(rs.map(r => [r, G.deductNums(r)]));
    const label = ({ r, m, i }) => m.kind === 'deduct' ? (+m.amount ? `${G.circled(numOf.get(r)?.get(i) || 0)} −${fmt(m.amount)}%` : 'בחרי סכום') : m.kind === 'ok' ? `✓ ${fmt(G.score(r).parts.find(p => p.part === m.part)?.got ?? m.pct)}%` : m.kind === 'unclear' ? '?' : `${numOf.get(r)?.get(i) ? G.circled(numOf.get(r).get(i)) + ' ' : ''}הערה`;
    for (const x of ms) {
      const on = S.sel === x.key;
      kids.push(h('div', { class: `card k-${x.m.kind}${on ? ' on' : ''}${x.m.auto ? ' auto' : ''}${x.m.kind === 'deduct' && +x.m.amount > 0 && !G.reasonOf(x.r, x.m) ? ' nowhy' : ''}` },
        h('button', { class: 'chead', onclick: () => select(on ? null : x.key, true) },
          h('span', { class: 'amt ltr' }, label(x)), h('span', {}, `שאלה ${x.r.q} · ${x.m.part}${x.m.fix ? ' · ' : ''}`, x.m.fix ? h('span', { class: x.m.fixDir === 'rtl' ? '' : 'ltr' }, G.uniScripts(x.m.fix)) : null)),
        on ? editor(markOf(x.key)) : null));
    }
    // notes in the margin that belong to no step: she can change or delete them (her report: one repeated a part's text)
    for (const r of rs) (r.pageNotes || []).forEach((pnote, i) => {
      if (pnote.page !== n) return;
      const id = `${r.q}:${i}`, on = S.selNote === id;
      let typing = false;
      kids.push(h('div', { class: `card pnote k-note${on ? ' on' : ''}` },
        h('button', { class: 'chead', onclick: () => { S.selNote = on ? null : id; drawPanel(n); } },
          h('span', { class: 'amt' }, 'בשוליים'), h('span', {}, `שאלה ${r.q} · `, (pnote.text || '').slice(0, 60) + ((pnote.text || '').length > 60 ? '…' : ''))),
        on ? h('div', { class: 'ed' },
          h('label', {}, 'הערה בשוליים (לא שייכת לסימון)'),
          h('textarea', { 'data-f': 'pn:' + id, 'aria-label': 'הערה בשוליים', value: pnote.text || '',
            oninput: e => { if (!typing) { snapshot(); typing = true; } pnote.text = e.target.value; save(); clearTimeout(S.whyT); S.whyT = setTimeout(() => repaint(r.q), 250); },
            onchange: () => { typing = false; setTimeout(() => changed(r.q, n)); } }),
          h('div', { class: 'row', style: 'margin-top:12px' },
            h('button', { class: 'btn sec', onclick: () => { snapshot(); r.pageNotes.splice(i, 1); S.selNote = null; save(); changed(r.q, n); toast('ההערה נמחקה מהשוליים. אפשר להחזיר עם ↶ ביטול.'); } }, 'מחיקת ההערה'),
            h('button', { class: 'lnk', onclick: () => { S.selNote = null; drawPanel(n); } }, 'סגירה'))) : null));
    });
    // the student's way through each part, in plain words (her report)
    for (const r of rs) if (r.firstPage === n) {
      const has = r.parts.some(pt => pt.path), msg = h('div', { class: 'small' });
      kids.push(h('details', { class: 'sbox spath', open: !!S.openPath?.[r.q], ontoggle: e => { S.openPath = { ...S.openPath, [r.q]: e.target.open }; } },
        h('summary', {}, `דרך הפתרון של התלמיד בשאלה ${r.q}`),
        has ? r.parts.map(pt => h('div', { class: 'spart' }, h('b', {}, `סעיף ${pt.part}: `), h('span', {}, G.uniScripts(pt.path || '—'))))
          : h('div', {}, h('p', { class: 'small' }, 'המבחן הזה נבדק לפני שהיה תיאור כזה. Claude יכול לקרוא את השאלה שוב ולתאר במילים פשוטות איך התלמיד פתר כל סעיף. הניקוד לא ישתנה.'),
            h('button', { class: 'btn sec', onclick: async e => {
              e.target.disabled = true; set(msg, h('span', { class: 'spin' }), ' Claude קורא את הפתרון…');
              try { await describePaths(r.q); S.openPath = { ...S.openPath, [r.q]: true }; drawPanel(n); }
              catch (err) { console.error(err); e.target.disabled = false; msg.className = 'msg err'; set(msg, 'לא הצלחתי לקבל תיאור. אפשר לנסות שוב.'); }
            } }, 'לתאר את דרך הפתרון'), msg)));
    }
    // the points of every step, to change by hand (with or without a mark on the page)
    for (const r of rs) if (r.firstPage === n) {
      const sc = G.score(r), byDecision = new Set((r.pending || []).map(d => `${d.part}|${d.step}`));
      kids.push(h('details', { class: 'steps', open: !!S.openSteps?.[r.q], ontoggle: e => { S.openSteps = { ...S.openSteps, [r.q]: e.target.open }; } },
        h('summary', {}, `הניקוד בשאלה ${r.q}, שלב אחרי שלב`),
        r.parts.map(pt => h('div', { class: 'spart' }, h('b', {}, `סעיף ${pt.part}`), h('span', { class: 'small ltr' }, ` ${fmt(sc.parts.find(x => x.part === pt.part)?.got ?? 0)}% מתוך ${fmt(pt.steps.reduce((a, x) => a + (+x.weight || 0), 0))}%`),
          pt.steps.map((st, j) => h('label', { class: 'sstep' }, h('span', {}, st.name || `שלב ${j + 1}`),
            byDecision.has(`${pt.part}|${j}`) ? h('span', { class: 'small' }, 'לפי ההחלטה הצהובה')
              : h('span', { class: 'snum' }, h('input', { type: 'number', min: 0, max: +st.weight || 0, step: 0.5, value: +st.score || 0, 'data-f': `s:${r.q}:${pt.part}:${j}`, 'aria-label': `ניקוד: ${st.name || ''}`,
                  onchange: e => { const raw = +e.target.value || 0, v = Math.max(0, Math.min(+st.weight || 0, raw)); e.target.value = v; if (raw !== v) toast(raw > v ? `השלב הזה שווה ${fmt(+st.weight || 0)}% לכל היותר, אז נשמר ${fmt(v)}%.` : 'ניקוד לא יכול להיות שלילי, אז נשמר 0.'); if (v === +st.score) return; snapshot(`ניקוד ביד בשאלה ${r.q} סעיף ${pt.part}`); st.score = v; save(); setTimeout(() => changed(r.q)); if (st.why) toast('הניקוד השתנה. כדאי לבדוק שההסבר לתלמיד בשוליים עדיין מתאים: לוחצים על הסימון של השלב.'); } }),
                h('span', { class: 'small ltr' }, `/ ${fmt(st.weight)}%`)))))),
        h('p', { class: 'small' }, 'הסימון על הדף מתעדכן לבד: נקודות שיורדות כאן מקבלות סימון ליד הסעיף. כדאי להזיז אותו למקום הטעות ולכתוב הסבר.')));
    }
    // a question that is not for grading (all crossed out, a page "לא להגשה"): out of the grade, and off the page (her report)
    for (const r of rs) if (r.firstPage === n) kids.push(h('div', { class: 'row small', style: 'margin:6px 0' },
      sure(`שאלה ${r.q} מחוקה או לא להגשה? לא לבדוק אותה`, () => dropQuestion(r.q, 'המורה הוציאה את השאלה מהבדיקה', 'her'), 'lnk')));
    // a comment on a whole question, beside its first page
    for (const r of rs) if (r.firstPage === n) kids.push(h('details', { class: 'qfb', open: !!S.draft['q:' + r.q] },
      h('summary', {}, `משהו לא נכון בשאלה ${r.q}? לכתוב ל־Claude`, (stu.feedback || []).some(f => f.q === r.q) ? h('span', { class: 'small' }, ` · ${(() => { const k = (stu.feedback || []).filter(f => f.q === r.q).length; return k === 1 ? 'הערה אחת קודמת' : k + ' הערות קודמות'; })()}`) : null),
      h('p', { class: 'small' }, 'כותבים במילים שלך, למשל „כאן לא מורידים על יחידות” או „בסעיף ב גם 81 נכון”. Claude מתקן את השאלה, ואז שואל על מי זה חל: רק על התלמיד הזה, על כל המבחן, או על כל המבחנים.'),
      (stu.feedback || []).some(f => f.q === r.q) ? h('div', { class: 'fbhist' }, h('b', {}, 'מה שכתבת עד עכשיו על השאלה הזו:'),
        (stu.feedback || []).filter(f => f.q === r.q).map(f => h('div', { class: 'fbi' }, h('div', {}, '„' + f.comment + '”'), f.answer ? h('div', { class: 'small' }, 'Claude: ' + f.answer) : null))) : null,
      askForm('q:' + r.q, 'למשל: בסעיף ג על סקיצה בלי חישוב לא נותנים ניקוד חלקי', (t, say) => sendFeedback(r.q, t, null, say))));
    const f = pn.contains(document.activeElement) ? document.activeElement.dataset.f : null;
    set(pn, kids);
    pn.scrollTop = top;
    if (f) pn.querySelector(`[data-f="${f}"]`)?.focus({ preventScroll: true });
  }

  /* ---------------- a question out of the grading, and back ---------------- */
  async function dropQuestion(q, why, by) {
    snapshot(`שאלה ${q} לא נבדקת`);
    const was = results[q] ? JSON.parse(JSON.stringify(results[q])) : null;
    stu.dropped = [...(stu.dropped || []).filter(d => +d.q !== +q), { q: +q, why: G.clean(why || ''), by, at: Date.now(), was }];
    delete results[q];
    await flush(); await patch(sp, { dropped: stu.dropped });
    toast(`✓ שאלה ${q} לא נבדקת ולא נספרת.`); route();
  }
  async function undrop(q) {
    const d = (stu.dropped || []).find(x => +x.q === +q); if (!d) return;
    stu.dropped = stu.dropped.filter(x => x !== d);
    if (d.was) { snapshot(`שאלה ${q} חזרה לבדיקה`); results[q] = d.was; await flush(); await patch(sp, { dropped: stu.dropped }); toast(`✓ שאלה ${q} חזרה, עם הבדיקה שהייתה לה.`); return route(); }
    await patch(sp, { dropped: stu.dropped, status: 'new' });         // Claude did not grade it: it grades it now
    toast(`Claude בודק עכשיו את שאלה ${q}.`); if (!R.running) run(eid, 1); go('exam-' + eid);
  }

  /* ---------------- asking Claude about a question or one mark ---------------- */
  function askForm(id, placeholder, go_) {
    const ta = h('textarea', { placeholder, 'aria-label': 'מה לכתוב ל־Claude', value: S.draft[id] || '', oninput: e => { S.draft[id] = e.target.value; } });
    const out = h('div');
    const btn = h('button', { class: 'btn blue', disabled: !!S.busy[id], onclick: async () => {
      const t = ta.value.trim(); if (!t || S.busy[id]) return;
      S.busy[id] = true; btn.disabled = true;
      const say = k => set(out, h('p', { class: 'small' }, h('span', { class: 'spin' }), ` Claude בודק שוב לפי מה שכתבת… ${k ? secs(k) : ''}`));
      say(0);
      try { await go_(t, say); delete S.draft[id]; }
      catch (e) { console.error(e); set(out, h('div', { class: 'msg err' }, errText(e))); btn.disabled = false; }
      finally { S.busy[id] = false; }
    } }, 'שליחה ל־Claude');
    return [ta, h('div', { class: 'row', style: 'margin-top:8px' }, btn), out];
  }
  async function describePaths(q) {
    const res = results[q], qmap = (stu.map?.questions || []).find(x => x.q === q);
    const pgs = (qmap?.pages || [...new Set(res.parts.map(p => p.page))]).filter(p => pages[p - 1]);
    if (!pgs.length) throw { code: 'no_pages' };
    const pick = G.pickPages(pgs, maxImages(), res), used = [];
    for (const p of pick.pages) for (const v of await G.views(pages[p - 1], pick.bands)) used.push({ ...v, page: p, whole: pick.bands === 1 });
    const statement = (ex.understanding?.questions || []).find(x => x.q === q)?.statement;
    const parts = res.parts.map(p => ({ part: p.part, read: (p.steps || []).map(s => s.read).filter(Boolean) }));
    const out = await ask(G.pathPrompt({ q, statement, parts, views: used }), used.map(v => v.blob), undefined, undefined, { job: 'path', eid });
    const got = new Map((out?.paths || []).map(x => [String(x.part), String(x.path || '')]));
    if (!got.size) throw { code: 'invalid_json' };
    for (const p of res.parts) if (got.has(String(p.part))) p.path = got.get(String(p.part));
    save();
  }
  async function sendFeedback(q, comment, markIndex, onTick, dec) {
    const sentAs = JSON.stringify(results[q]);
    const res = results[q], qmap = (stu.map?.questions || []).find(x => x.q === q);
    const pgs = (qmap?.pages || [...new Set(res.parts.map(p => p.page))]).filter(p => pages[p - 1]);
    if (!pgs.length) throw { code: 'no_pages', message: 'לא נמצאו הדפים של השאלה' };
    // more pages than one call takes: the pages around the mark she means; marks on the other pages stay as they are
    const focus = markIndex != null ? res.marks?.[markIndex]?.page : null;
    const pick = G.pickPages(pgs, maxImages(), res, focus), sent = pick.pages, used = [];
    for (const p of sent) for (const v of await G.views(pages[p - 1], pick.bands)) used.push({ ...v, page: p, whole: pick.bands === 1 });
    const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
    const idx = (res.marks || []).map((m, i) => [m, i]).filter(([m]) => sent.includes(m.page)).map(([, i]) => i);   // previous.marks[j] = res.marks[idx[j]]
    const previous = G.toPixels(G.onlySent(res, sent), used);
    const mi = markIndex != null ? idx.indexOf(markIndex) : -1;
    const statement = (ex.understanding?.questions || []).find(x => x.q === q)?.statement;
    const out = await ask(G.feedbackPrompt({ q, points: gradeNow().points(q), rules: G.rulesFor(A.rules, topicOf(ex, q)), rubric: G.rubricSection(rubric, q), views: used, studentLabel: 'תלמיד/ה',
      sessionRules: await activeRules(), examNotes: [...(ex.setupNotes || []), ...(ex.notes || [])], statement, previous, comment,
      mark: mi >= 0 ? { index: mi, mark: previous.marks?.[mi] } : null, more: pick.hidden.length ? { hidden: pick.hidden } : null,
      decision: dec ? { index: dec.index, decision: { text: dec.decision.text, part: dec.decision.part, options: dec.decision.options } } : null }), used.map(v => v.blob), undefined, onTick, { job: 'feedback', eid });
    if (out?.dropped === true) {        // her comment: not for grading (her report: "delete the grading" left 18 empty marks)
      stu.feedback = [...(stu.feedback || []), { q, comment, mark: markIndex ?? null, answer: out.answer || 'השאלה הוצאה מהבדיקה', rule: '', at: Date.now() }];
      await patch(sp, { feedback: stu.feedback });
      return dropQuestion(q, comment.slice(0, 120), 'her');
    }
    if (!Array.isArray(out.result?.parts)) throw { code: 'invalid_json' };
    snapshot(`תשובה של Claude להערה שלך על שאלה ${q}`);
    const oldPages = [...Array(pages.length)].map((_, i) => i + 1).filter(n => onPage(res, n));   // pages the old result touched
    healPositions(out.result, previous, used, mi >= 0 ? mi : null);
    const before = JSON.stringify(res), pctBefore = G.score(res).pct;
    if (before !== sentAs) toast(`שינויים שעשית בשאלה ${q} בזמן ש־Claude חשב הוחלפו בתשובה שלו. אפשר להחזיר אותם עם ↶ ביטול.`);
    const nr = G.toPage(out.result, used, sent); G.snapAll(nr, n => pages[n - 1]);
    G.keepHidden(nr, res, sent);
    // a decision she answered in her own words is settled by this answer: it must not wait for her again
    G.keepHerDecisions(res, nr, dec ? dec.decision : null);
    if (dec) nr.pending = (nr.pending || []).filter(d => !(d.chosen == null && d.part === dec.decision.part && d.text === dec.decision.text));
    nr.q = q; nr.firstPage = res.firstPage; nr.marks = nr.marks || [];
    const keptHers = G.keepHerMarks(res, nr, markIndex);   // a mark she placed herself stays, unless her comment was about it
    G.tidy(nr, n => pageH(pages[n - 1])); results[q] = nr; S.sel = null; save();
    stu.feedback = [...(stu.feedback || []), { q, comment, mark: markIndex ?? null, decision: dec ? dec.decision.text : null, answer: out.answer || '', rule: out.rule?.general !== false ? out.rule?.text || '' : '', at: Date.now() }];
    patch(sp, { feedback: stu.feedback });
    const rule = out.rule;
    const at = dec ? partPage(res, dec.decision.part) : markIndex != null ? res.marks?.[markIndex]?.page : null;
    const ansPage = pages[at - 1] ? at : res.firstPage;
    const pctAfter = G.score(nr).pct;
    const putBack = h('button', { class: 'btn sec', onclick: () => {
      snapshot(`החזרה כמו שהיה לפני התשובה של Claude`); const depth = S.undo.length; results[q] = JSON.parse(before); S.sel = null; save(); changed(q);
      putBack.closest('.answer')?.querySelector('.msg')?.remove();
      const row = putBack.parentNode, done = h('p', { class: 'small' }, '✓ חזר כמו שהיה לפני התגובה. אפשר לבטל עם ↶.');
      putBack.hidden = true; row.append(done);
      S.onUndo.push(() => { if (S.undo.length < depth) { done.remove(); putBack.hidden = false; return true; } });
    } }, 'לא מתאים לי, להחזיר כמו שהיה');
    S.answers[q] = { page: ansPage, el: h('div', { class: 'answer' }, h('b', {}, `Claude, על שאלה ${q}:`), h('div', { class: 'ans' }, G.iso(out.answer || 'עודכן.')),
      h('p', { class: 'delta' }, pctAfter === pctBefore ? `הציון של שאלה ${q} לא השתנה (${fmt(pctBefore)}%).` : h('span', {}, `שאלה ${q}: `, h('b', {}, `מ־${fmt(pctBefore)}% ל־${fmt(pctAfter)}%`))),
      h('div', { class: 'row' }, putBack),
      rule?.text && rule.general !== false ? h('div', { class: 'msg' }, h('p', {}, h('b', {}, 'על מי זה חל?')), h('p', {}, '„' + rule.text + '”'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: async ev => { await addRule(rule.text, ex.title); set(ev.target.closest('.msg'), '✓ נשמר ב„הכללים שלי”, לכל המבחנים מעכשיו. מבחנים שנבדקו ועוד לא פתחת מתעדכנים לפיו.'); refreshUnseen(eid, rule.text).catch(soft()); } }, 'על כל המבחנים'),
          h('button', { class: 'btn sec', onclick: async ev => { ex.notes = [...(ex.notes || []), rule.text]; await patch(path('exams', eid), { notes: ex.notes }); set(ev.target.closest('.msg'), '✓ נשמר למבחן הזה. מבחנים שנבדקו ועוד לא פתחת מתעדכנים לפיו.'); refreshUnseen(eid, rule.text).catch(soft()); } }, 'רק על המבחן הזה'),
          h('button', { class: 'lnk', onclick: ev => ev.target.closest('.msg').remove() }, 'רק על התלמיד הזה'))) : null,
      h('button', { class: 'lnk', onclick: () => { delete S.answers[q]; drawPanel(ansPage); } }, 'סגירה')) };
    oldPages.forEach(n => drawPage(n)); changed(q);
    drawPanel(ansPage); pnEls[ansPage - 1]?.scrollTo({ top: 0, behavior: 'smooth' });
    toast(`✓ Claude ענה על שאלה ${q}. התשובה מופיעה ליד דף ${ansPage}.` + (keptHers ? ` ${keptHers === 1 ? 'הסימון שהוספת נשאר' : 'הסימונים שהוספת נשארו'} במקום.` : ''));
  }

  async function approve() {
    stu.status = 'approved'; await flush(); stu.approvedGrade = gradeNow().round ?? null; await patch(sp, { approvedAt: Date.now(), approvedGrade: stu.approvedGrade });
    keepAhead(eid).catch(soft());
    if (inQ) {                                                        // by question: on to the next answer to this question
      confetti(40);                                                   // as when approving a whole paper (her wish)
      return qMoveOn('המבחן אושר ✓');
    }
    const fresh = (await list(path('exams', eid, 'students'))).sort((a, b) => (a.order || 0) - (b.order || 0));
    const at = fresh.findIndex(s => s.id === sid), after = fresh.slice(at + 1).find(s => s.status === 'review'), nx = after || fresh.find(s => s.status === 'review' && s.id !== sid);
    toast(nx && !after ? `המבחן אושר ✓ זה היה האחרון ברשימה, אז חוזרים ל${nx.name}, שעוד מחכה לך.` : nx ? `המבחן אושר ✓ עוברים ל${nx.name}.` : 'המבחן אושר ✓ אין עוד מבחנים שמחכים לך.'); confetti(nx ? 40 : 110);
    go(nx ? `paper-${eid}-${nx.id}` : 'exam-' + eid);
  }
  async function download(review) {
    toast('מכין את הקובץ…');
    const canv = pages.map((p, i) => G.render(p, i + 1, pagesFor(i + 1), { review, draft: drafts.has(i + 1), header: i + 1 === firstUsed() ? header() : null, score: scoreOn(i + 1), skip: review ? skipOn(i + 1) : [] }).canvas);
    const g = gradeNow();
    const sum = G.summary(qList(), { student: stu.name, cls: ex.cls, exam: ex.title, finalLine: g.round != null ? [`ציון סופי: ${g.round}`] : [] });
    const bytes = await G.pdf([...canv, ...sum], `${ex.title} ${stu.name}`);
    await saveFile(`${stu.name} - ${ex.title}${review ? ' (עותק שלי)' : ''}.pdf`, new Blob([bytes], { type: 'application/pdf' }));
  }

  /* ---------------- keys ---------------- */
  const onKey = e => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    else if (e.key === 'Escape') { if (S.addingSkip) { S.addingSkip = false; pgEls.forEach(el => el.classList.remove('adding')); route(); } else if (S.adding) { S.adding = false; drawTools(); pgEls.forEach(el => el.classList.remove('adding')); } else select(null); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel) { e.preventDefault(); const o = markOf(S.sel); if (o) remove(o); }
  };
  if (!main.isConnected) return;     // she left while the pages loaded
  document.addEventListener('keydown', onKey);

  outlet.classList.add('wide'); leaveWide = true;
  const notes = [stu.map?.notes, stu.skipped?.length ? `שאלות שלא נמצאו במחוון ולא נבדקו: ${stu.skipped.join(', ')}` : ''].filter(Boolean);
  // a correction of hers reached this paper before she opened it: say so, and let her put it back
  const upd = (stu.updates || []).filter(u => !u.ok);
  const updBox = upd.length ? h('div', { class: 'msg upd' }, upd.map(u => h('p', {}, '✓ המבחן הזה עודכן לפי התיקון שלך: ', h('b', {}, '„' + u.text + '”'),
      u.qs?.length ? ` (${u.qs.length === 1 ? 'שאלה ' + u.qs[0] : 'שאלות ' + u.qs.join(', ')})` : '', ' ',
      h('button', { class: 'lnk', onclick: async () => {
        for (const k of u.keys || []) { const q = +k.split('-').pop(), old = stu.fixUndo?.[k]; if (old) results[q] = old; }
        u.ok = true; S.whys.add('החזרה מהעדכון לפי התיקון'); await flush(); await patch(sp, { updates: stu.updates }); route();
      } }, 'להחזיר כמו שהיה'), ' · ',
      h('button', { class: 'lnk', onclick: async ev => { u.ok = true; await patch(sp, { updates: stu.updates }); ev.target.closest('p').remove(); } }, 'בסדר')))) : null;
  set(main, crumbs, h('div', { class: 'top' }, nameIn, nav),
    notes.length ? h('p', { class: 'small' }, notes.join(' · ')) : null,
    (stu.dropped || []).filter(d => !results[d.q]).map(d => h('p', { class: 'small dropped' }, `שאלה ${d.q} לא נבדקת ולא נספרת בציון${d.why ? `: ${d.why}` : ''}. `,
      h('button', { class: 'lnk', onclick: () => undrop(d.q) }, 'להחזיר אותה לבדיקה'))),
    (() => { let t = null; try { t = sessionStorage.getItem('bodeket-qnote'); sessionStorage.removeItem('bodeket-qnote'); } catch (e) { /* private mode */ }
      return inQ && t ? h('div', { class: 'msg ok qnote' }, t, ' ', h('button', { class: 'lnk', onclick: e => e.target.closest('.qnote').remove() }, 'סגירה')) : null; })(),
    updBox, bar, trkHost, histBox, h('div', { class: 'rows' }, pgRows),
    h('p', { class: 'small', style: 'margin-top:18px' }, `קיצורים: ${MAC ? 'Delete (⌫)' : 'Delete'} מוחק את הסימון שנבחר, ${KEY}Z מבטל, Esc סוגר.`), dangerZone());
  drawTools(); drawBar();
  for (let n = 1; n <= pages.length; n++) drawPage(n);
  drawBar();
  if (inQ && results[byQ]?.firstPage) setTimeout(() => {
    const row = pgRows[results[byQ].firstPage - 1]; if (!row || !main.isConnected) return;
    const top = row.getBoundingClientRect().top + scrollY - (document.querySelector('header')?.offsetHeight || 0) - (bar.offsetHeight || 0) - 12;
    scrollTo({ top: Math.max(0, top) });
  }, 60);
  onLeave(() => { document.removeEventListener('keydown', onKey); document.documentElement.style.removeProperty('--barh'); if (S.saveT) flush(); });
}
function pageThumbs(stu) {
  const box = h('div', { class: 'pgs', style: 'margin-top:22px;grid-template-columns:repeat(auto-fill,minmax(160px,1fr))' });
  (stu.pages || []).forEach(p => { const img = h('img', { src: blobUrl(p.asset), alt: 'דף', style: `width:100%;border-radius:6px;box-shadow:0 2px 8px #0002;transform:rotate(${p.rotate || 0}deg)` }); box.append(img); });
  return box;
}

async function saveFile(filename, blob) {
  if (A.dl) { try { await A.dl.save({ filename, data: blob }); return; } catch (e) { console.error(e); } }
  const a = h('a', { href: URL.createObjectURL(blob), download: filename }); document.body.append(a); a.click(); a.remove();
}

async function paperPdf(ex, s) {      // the corrected paper, as the student gets it
  const pages = await Promise.all(s.pages.map(pageCanvas));
  const rs = Object.values(s.results || {}).filter(r => r?.parts).sort((a, b) => a.q - b.q);
  const drafts = new Set((s.map?.pages || []).filter(p => p.draft).map(p => p.page));
  const on = n => rs.filter(r => (r.marks || []).some(m => m.page === n) || (r.parts || []).some(p => p.page === n) || r.total?.page === n || (r.pageNotes || []).some(x => x.page === n) || r.firstPage === n);
  const first = 1;     // the grade always on page 1
  const gr = G.grade(s.results, s, ex);
  const head = { title: `ציון: ${gr.round}`, lines: rs.map(r => `שאלה ${r.q}: ${fmt(G.score(r).pct)}%` + (gr.extra.includes(r.q) ? ' (לא נספרת)' : '')) };
  const canv = pages.map((p, i) => G.render(p, i + 1, on(i + 1), { draft: drafts.has(i + 1), header: i + 1 === first ? head : null, score: i === 0 && Array.isArray(s.map?.scoreBox) ? { box: s.map.scoreBox, text: String(gr.round) } : null }).canvas);
  const sum = G.summary(rs, { student: s.name, cls: ex.cls, exam: ex.title, finalLine: [`ציון סופי: ${gr.round}`, ...(gr.extra.length ? [`${gr.extra.length === 1 ? 'שאלה ' + gr.extra[0] + ' נבדקה' : 'שאלות ' + gr.extra.join(', ') + ' נבדקו'} ללמידה בלבד ולא ${gr.extra.length === 1 ? 'נכנסה' : 'נכנסו'} לציון.`] : [])] });
  const bytes = await G.pdf([...canv, ...sum], `${ex.title} ${s.name}`);
  canv.forEach(c => c.width = 0);
  return bytes;
}

/* by question: the papers where question q was graded, in her order (status review or approved) */
const qFin = (s, q) => !!s.qDone?.[q] || s.status === 'approved';     // she went over it: by question, or the whole paper approved
const qsOfExam = sts => [...new Set(sts.flatMap(s => Object.values(s.results || {}).filter(r => r?.parts).map(r => +r.q)))].sort((a, b) => a - b).filter(q => qLineOf(sts, q).length);
function qLineOf(sts, q) {
  return sts.filter(s => (s.status === 'review' || s.status === 'approved') && s.results?.[q]?.parts).sort((a, b) => (a.order || 0) - (b.order || 0));
}
