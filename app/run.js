/* בודקת: the grading run and the second look at the whole class (they live across screens). */
'use strict';
/* ------------------------------------------------------------ the grading run (lives across screens) */
const R = { eid: null, running: false, ctl: null, now: '', paused: '', onChange: null, left: 0, resumeAt: 0, timer: null, tries: 0 };
/* the usage limit: wait, then go on by itself (every 20 minutes, for up to 8 hours), while this window stays open */
const RETRY_MIN = 20, RETRY_MAX = 24;
function waitAndResume() {
  clearTimeout(R.timer);
  if (R.tries >= RETRY_MAX) { R.resumeAt = 0; R.paused = 'ניסיתי להמשיך לבד כל 20 דקות במשך 8 שעות, והמגבלה עוד לא נגמרה. אפשר ללחוץ על „המשך בדיקה” מאוחר יותר.'; keepAwake(false); tick(); return; }
  R.tries++; R.resumeAt = Date.now() + RETRY_MIN * 60e3;
  R.timer = setTimeout(() => { R.resumeAt = 0; if (!R.running && R.eid) (R.again || (() => run(R.eid, R.left, true)))(); }, RETRY_MIN * 60e3);
  keepAwake(true);
}
/* the call to Claude was cut off (the computer slept, the connection dropped; three reports at once): not a failure.
 * What was done is kept; try again once by itself after half a minute. */
const CUT = 'החיבור ל־Claude נקטע באמצע (למשל כשהמחשב נכנס לשינה). מה שנעשה עד עכשיו נשמר.';
function retryCut() {
  if (R.cutTries >= 1 || !R.again) return false;
  R.cutTries = (R.cutTries || 0) + 1; R.resumeAt = 0;
  clearTimeout(R.timer); R.timer = setTimeout(() => { R.timer = null; R.again?.(); }, 30e3);
  R.paused = CUT + ' ממשיך לבד בעוד חצי דקה…'; return true;
}
function cancelResume() { clearTimeout(R.timer); R.timer = null; R.resumeAt = 0; R.tries = 0; keepAwake(R.running); tick(); }
/* ask the computer not to dim or sleep while grading or waiting; works while the window is in front */
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock && document.visibilityState === 'visible') { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') { if (R.running) R.wasHidden = true; return; }
  if (R.running || R.resumeAt) keepAwake(true);
  if (R.onShow && !R.running && R.again) { R.onShow = false; R.paused = ''; R.again(); }
});
const tick = () => R.onChange?.();
async function activeRules() { return (await list(path('rules')).catch(soft([]))).filter(r => r.on !== false).sort((a, b) => (a.created || 0) - (b.created || 0)).map(r => r.text); }

async function mapPaper(stu, pages, ex) {
  const n = maxImages(), out = { pages: [], questions: [], notes: '', marking: '' };
  // even batches (no page alone), and each call is told how the pages before it were sorted and how this student marks
  for (const nums of G.mapSplit(pages.length, n)) {
    const imgs = await Promise.all(nums.map(p => G.claudeJpeg(pages[p - 1])));
    const part = pages.length > n ? `\nNOTE: this paper has ${pages.length} pages and you see only pages ${nums[0]} to ${nums.at(-1)} now. In "notes" never say that a question is missing or unanswered: it may be on the other pages.` : '';
    const sizes = nums.map(p => G.fitClaude(pages[p - 1].width, pages[p - 1].height));
    const m = G.mapPages(await ask(G.mapPrompt({ pages: nums, questions: ex.understanding?.questions || [], sizes }) + part + G.mapCarry(out), imgs, R.ctl.signal, undefined, { job: 'map', eid: ex.id }), nums);
    out.pages.push(...(m.pages || []));
    for (const q of m.questions || []) {
      const have = out.questions.find(x => x.q === q.q);
      if (have) have.pages.push(...q.pages.filter(p => !have.pages.includes(p))); else out.questions.push({ q: q.q, pages: [...q.pages] });
    }
    if (m.notes) out.notes += (out.notes ? ' ' : '') + m.notes;
    if (m.marking) out.marking = m.marking;
    if (nums[0] === 1 && 'scorebox' in m) out.scoreBox = G.scoreBoxUnits(m.scorebox, sizes[0], (m.pages || []).find(p => +p.page === 1)?.rotate);
  }
  if (pages.length > n) out.notes = out.notes.split(/(?<=[.!?])\s+/).filter(x => !/לא נמצא|לא נמצאו|אין תשוב|לא ענ|חסר/.test(x)).join(' ');
  return out;
}
async function gradeStudent(ex, rubric, stu, rules, herWayOf) {
  const sp = path('exams', ex.id, 'students', stu.id);
  await patch(sp, { status: 'running', error: '' });
  let pages = await Promise.all(stu.pages.map(pageCanvas));
  let map = stu.map;
  if (!map) {
    R.now = `${stu.name}: מזהה איזו שאלה בכל דף`; tick();
    map = await mapPaper(stu, pages, ex);
    const turned = stu.pages.map((p, i) => { const r = map.pages.find(x => x.page === i + 1)?.rotate || 0; return r ? { ...p, rotate: ((p.rotate || 0) + r) % 360 } : p; });
    if (turned.some((p, i) => p !== stu.pages[i])) { stu.pages = turned; pages = await Promise.all(turned.map(pageCanvas)); }
    await patch(sp, { map, pages: stu.pages });
  }
  /* areas not graded (her wish, 23.12): a draft page is one area on all of it; she can change them on the paper */
  let skip = Array.isArray(stu.skip) ? [...stu.skip] : (map.pages || []).filter(p => p.draft).map(p => ({ id: newId(), page: p.page, box: null, why: 'טיוטה', by: 'claude' }));
  const fixed = [...(stu.skipFixed || [])];
  if (stu.remap?.length) {          // pages she took out of the drafts: which questions are on them
    R.now = `${stu.name}: קורא שוב ${stu.remap.length > 1 ? 'את הדפים' : 'את דף'} ${stu.remap.join(', ')}`; tick();
    const nums = stu.remap.filter(n => pages[n - 1]);
    const sizes = nums.map(n => G.fitClaude(pages[n - 1].width, pages[n - 1].height));
    const m = await ask(G.mapPrompt({ pages: nums, questions: ex.understanding?.questions || [], sizes, notDraft: nums }).replace(/image i = page \S+/, 'image i = the i-th page listed'),
      await Promise.all(nums.map(n => G.claudeJpeg(pages[n - 1]))), R.ctl.signal, undefined, { job: 'map', eid: ex.id });
    map = JSON.parse(JSON.stringify(map));
    for (const [i, n] of nums.entries()) {
      const got = (m.pages || []).find(x => +x.page === n) || (m.pages || [])[i] || {};
      map.pages = [...(map.pages || []).filter(x => x.page !== n), { ...got, page: n, draft: false }].sort((a, b) => a.page - b.page);
      for (const q of (got.questions || []).map(Number)) {
        let have = (map.questions || []).find(x => +x.q === q);
        if (!have) { have = { q, pages: [] }; map.questions = [...(map.questions || []), have]; }
        if (!have.pages.includes(n)) have.pages = [...have.pages, n].sort((a, b) => a - b);
      }
    }
    await patch(sp, { map, remap: [] });
  }
  // what the student crossed out: found before grading, in two separate readings; only what both find is not graded
  // (her wish, 26.12). Pages she set herself keep her areas. Done once a paper ("בדיקה מחדש מההתחלה" does it again).
  if (!Array.isArray(stu.crossed)) {
    const todo = (map.pages || []).filter(p => !p.draft && (p.questions || []).length && pages[p.page - 1] && !fixed.includes(p.page)).map(p => +p.page).sort((a, b) => a - b);
    const found = [];
    for (const ix of todo.length ? G.mapSplit(todo.length, maxImages()) : []) {
      const nums = ix.map(i => todo[i - 1]);
      R.now = `${stu.name}: בודק מה מחוק בדפים ${nums.join(', ')}`; tick();
      const imgs = await Promise.all(nums.map(p => G.claudeJpeg(pages[p - 1])));
      const sizes = nums.map(p => G.fitClaude(pages[p - 1].width, pages[p - 1].height));
      const pr = G.crossPrompt({ pages: nums, sizes }), reads = [];
      for (let r = 0; r < 2; r++) reads.push(G.crossAreas(await ask(pr, imgs, R.ctl.signal, undefined, { job: 'cross', eid: ex.id }), nums, sizes));
      found.push(...G.agreeAreas(reads[0], reads[1]));
    }
    skip = [...skip.filter(a => !a.cross), ...found.map(a => ({ id: newId(), page: a.page, box: a.box, why: G.clean(a.why || 'מחוק'), by: 'claude', cross: true }))];
    stu.crossed = todo;
    await patch(sp, { skip, crossed: todo });
  }
  const decided = (stu.crossed || []).filter(p => !fixed.includes(p));
  const wholeOff = n => skip.some(a => a.page === n && !Array.isArray(a.box) && a.kind !== 'only') && !skip.some(a => a.page === n && a.kind === 'only');
  const results = { ...(stu.results || {}) }, skipped = [], dropped = [...(stu.dropped || [])];
  const gp = G.grade(stu.results || {}, stu, ex);
  const qs = (map.questions || []).filter(q => q.pages?.length);
  for (const [k, q] of qs.entries()) {
    if (results[q.q] || dropped.some(d => +d.q === +q.q)) continue;      // graded, or not for grading (crossed out: her rule)
    const rub = G.rubricSection(rubric, q.q);
    if (!rub.section) { skipped.push(q.q); continue; }
    R.now = `${stu.name}: שאלה ${q.q} (${k + 1} מתוך ${qs.length})`; R.frac = k / qs.length; tick();
    const pgs = q.pages.filter(p => pages[p - 1] && !wholeOff(p));
    if (!pgs.length) continue;
    // every page of the question is graded: more pages than one call takes go in more calls (her report, 26.12)
    const statement = (ex.understanding?.questions || []).find(x => x.q === q.q)?.statement;
    const groups = G.gradeGroups(pgs, maxImages());
    let res = null, done = [], allDropped = true, dropWhy = '';
    for (const [gi, g] of groups.entries()) {
      const used = [];
      for (const p of g.pages) for (const v of await G.views(pages[p - 1], g.bands)) used.push({ ...v, page: p, whole: g.bands === 1 });
      const more = groups.length > 1 ? { all: pgs, seen: g.pages, of: groups.length, done, before: res } : null;
      const gFixed = fixed.filter(p => g.pages.includes(p));
      const gDecided = decided.filter(p => g.pages.includes(p));
      const r = await ask(G.prompt({ q: q.q, points: gp.points(q.q), rules: G.rulesFor(A.rules, topicOf(ex, q.q)), rubric: rub, views: used, studentLabel: 'תלמיד/ה', sessionRules: rules, herWay: herWayOf?.(q.q) || '', areas: G.areasFor(skip, used), fixed: gFixed.length ? gFixed : null, examNotes: [...(ex.setupNotes || []), ...(ex.notes || [])], statement, more, decided: gDecided.length ? gDecided : null }), used.map(v => v.blob), R.ctl.signal,
        n => { R.now = `${stu.name}: שאלה ${q.q} (${k + 1} מתוך ${qs.length})${groups.length > 1 ? ` · דפים ${g.pages.join(', ')}` : ''} · ${secs(n)}`; R.onNow?.(); }, { job: 'grade', eid: ex.id });
      if (r && r.dropped === true) { if (!res) dropWhy = dropWhy || r.why || ''; done = [...done, ...g.pages]; continue; }   // crossed out here; the other pages may hold the work
      if (!Array.isArray(r?.parts)) throw { code: 'invalid_json' };
      allDropped = false;
      G.toPage(r, used, g.pages); G.snapAll(r, n => pages[n - 1]);
      res = G.mergeGrade(res, r);
      done = [...done, ...g.pages];
    }
    if (allDropped) {      // all its work crossed out or not for submission: not graded, not counted (her report)
      dropped.push({ q: q.q, why: G.clean(dropWhy || 'כל העבודה על השאלה מחוקה'), by: 'claude', at: Date.now() });
      await patch(sp, { dropped });
      continue;
    }
    // what Claude did not grade as crossed out: she sees it as an area and can change it (not on pages she set herself)
    // an area with marks in it was graded after all: it is not shown as "not graded" over those marks (her report, 26.12)
    const inside = (a, m) => m.page === a.page && Array.isArray(m.box) && (() => { const cx = (m.box[0] + m.box[2]) / 2, cy = (m.box[1] + m.box[3]) / 2;
      return cx >= Math.min(a.box[0], a.box[2]) && cx <= Math.max(a.box[0], a.box[2]) && cy >= Math.min(a.box[1], a.box[3]) && cy <= Math.max(a.box[1], a.box[3]); })();
    const found = (res.skipped || []).filter(a => Array.isArray(a.box) && a.page && !fixed.includes(a.page) && !decided.includes(a.page) && !(res.marks || []).some(m => inside(a, m)));
    delete res.skipped;
    skip = [...skip.filter(a => !(a.by === 'claude' && +a.q === +q.q && Array.isArray(a.box) && !fixed.includes(a.page))),
      ...found.map(a => ({ id: newId(), page: a.page, box: a.box, why: G.clean(a.why || 'מחוק'), by: 'claude', q: q.q }))];
    await patch(sp, { skip });
    res.q = q.q; res.firstPage = pgs[0];
    res.pending = (res.pending || []).map(d => { const c = { ...d }; delete c.chosen; delete c.by; return c; });   // decisions are hers to make
    G.tidy(res, n => pageH(pages[n - 1]));
    results[q.q] = res;
    await patch(sp, { results });
  }
  await patch(sp, { status: 'review', gradedAt: Date.now(), skipped });
}
/* What she changed by hand on the papers of this exam she already went over, for one question: the next papers are
 * graded the same way (her wish: corrections roll forward, so she does not fix the same thing on every paper). */
function herWay(sts, q, except) {
  const lines = [];
  for (const s of sts) {
    if (s.id === except || !(s.status === 'approved' || s.seen)) continue;
    const r = s.results?.[q]; if (!r?.parts) continue;
    const stepName = m => r.parts.find(p => p.part === m.part)?.steps?.[m.step ?? 0]?.name || '';
    for (const m of r.marks || []) if (m.edited && m.kind !== 'ok') {
      const st = r.parts.find(p => p.part === m.part)?.steps?.[m.step ?? 0];
      lines.push(`part ${m.part}${stepName(m) ? ' (' + stepName(m) + ')' : ''}: she set ${m.kind === 'deduct' ? (+m.amount ? '−' + fmt(m.amount) + '%' : 'no deduction') : 'a note'}`
        + (m.fix ? ` · beside it: ${m.fix}` : '') + (G.reasonOf(r, m) ? ` · reason: ${G.reasonOf(r, m)}` : '') + (st?.read ? ` · the student wrote: ${String(st.read).slice(0, 80)}` : ''));
    }
    for (const d of r.pending || []) if (d.chosen != null && d.by === 'her') lines.push(`part ${d.part}: on "${d.text}" she chose "${d.options?.[d.chosen]?.label}"`);
    for (const e of s.log || []) if (/ביד/.test(e.src || '')) for (const x of e.parts || []) if (+x.q === +q) lines.push(`part ${x.part}: she changed the score by hand from ${fmt(x.from)}% to ${fmt(x.to)}%`);
    for (const f of s.feedback || []) if (+f.q === +q && f.comment) lines.push(`her comment: "${String(f.comment).slice(0, 200)}"${f.answer ? ` → done: ${String(f.answer).slice(0, 160)}` : ''}`);
    for (const f of s.findings || []) if (+f.q === +q && f.state === 'fixed') lines.push(`after the class check she accepted: ${f.what}${f.why ? ' (' + f.why + ')' : ''}`);
  }
  return [...new Set(lines)].slice(-60).join('\n');
}
/* Rolling grading: Claude stays 2 papers ahead of her. When she opens or approves a paper, the next one starts, graded
 * with everything she corrected so far. "בדיקת כל השאר" still grades everything at once (for the evening). */
const AHEAD = 2;
async function keepAhead(eid) {
  if (R.running || R.resumeAt || !A.sample || !eid) return;
  const ex = await getDoc(path('exams', eid)).catch(soft(null)); if (!ex || ex.status !== 'ready' || ex.rolling === false) return;
  const st = await list(path('exams', eid, 'students')).catch(soft([]));
  if (!st.some(s => s.status === 'review' || s.status === 'approved')) return;   // the first two start by her button
  const ahead = st.filter(s => s.status === 'review' && !s.seen).length, left = st.filter(s => s.status === 'new').length;
  if (left && ahead < AHEAD) run(eid, AHEAD - ahead);
}
/* After a new correction (a rule, a rubric fix): graded papers she has not opened yet are brought up to it, without
 * reading the pages again. She sees on the paper that it was updated, and can put it back. */
async function refreshUnseen(eid, text, q) {
  if (!A.sample || !text) return 0;
  const ex = await getDoc(path('exams', eid)).catch(soft(null)); if (!ex) return 0;
  const sts = (await list(path('exams', eid, 'students')).catch(soft([]))).filter(s => s.status === 'review' && !s.seen && s.results);
  if (!sts.length) return 0;
  const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
  const rules = await activeRules(), examNotes = [...(ex.setupNotes || []), ...(ex.notes || [])];
  let n = 0;
  for (const s0 of sts) {
    const sp = path('exams', eid, 'students', s0.id), s = await getDoc(sp); if (!s?.results || s.seen || s.status !== 'review') continue;
    let changedAny = false; const log = [], keys = [];
    for (const k of (q ? [q] : Object.keys(s.results).map(Number))) {
      const res = s.results[k]; if (!res?.parts) continue;
      try {
        const o = await ask(G.fixPrompt({ q: k, rules: G.rulesFor(A.rules, topicOf(ex, k)), rubric: G.rubricSection(rubric, k), sessionRules: rules, examNotes,
          statement: (ex.understanding?.questions || []).find(x => x.q === k)?.statement, previous: res, correction: text }), [], undefined, undefined, { job: 'fix', eid });
        if (o?.changed && Array.isArray(o.result?.parts)) {
          const nr = o.result; nr.q = k; nr.firstPage = res.firstPage; nr.marks = nr.marks || [];
          G.keepHerDecisions(res, nr); G.syncMarks(nr); G.tidy(nr, pageHeightOf(s));
          log.push({ q: k, part: '', from: G.score(res).pct, to: G.score(nr).pct });
          const key = 'u' + Date.now() + '-' + k; keys.push(key);
          s.fixUndo = { ...(s.fixUndo || {}), [key]: res };
          s.results[k] = nr; changedAny = true;
        }
      } catch (e) { soft()(e); if (e?.code === 'rate_limited') return n; }
    }
    if (changedAny && !(await getDoc(sp).catch(soft(null)))?.seen) {   // she opened it meanwhile: hers wins
      n++;
      const upd = [...(s.updates || []), { at: Date.now(), text, qs: log.map(x => x.q), keys }].slice(-20);
      await patch(sp, { results: s.results, fixUndo: s.fixUndo, updates: upd, log: [...(s.log || []), { at: Date.now(), src: 'עודכן לפי התיקון: ' + text, from: null, to: null, parts: log.map(x => ({ q: x.q, part: 'כל השאלה', from: x.from, to: x.to })) }].slice(-100) });
    }
  }
  tick();
  return n;
}
async function run(eid, limit, auto) {
  if (R.running) return;
  clearTimeout(R.timer); R.timer = null; R.resumeAt = 0;
  if (!auto) { R.tries = 0; R.cutTries = 0; }
  Object.assign(R, { eid, running: true, paused: '', now: auto ? 'ממשיך לבד אחרי ההפסקה…' : 'מתחיל…', ctl: new AbortController(), left: limit, job: 'grade' }); tick();
  R.again = () => run(eid, R.left, true);
  keepAwake(true);
  let limited = false;
  try {
    const ex = await getDoc(path('exams', eid)); R.title = ex?.title || '';
    const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
    const rules = await activeRules();
    const shaky = new Set();                       // papers whose call broke once: one more try before 'לא הצליחו'
    while (R.running && limit-- > 0) {
      const st = (await list(path('exams', eid, 'students'))).sort((a, b) => (a.order || 0) - (b.order || 0));
      const next = st.find(s => s.status === 'running') || st.find(s => s.status === 'new');
      if (!next) break;
      R.wasHidden = document.hidden;
      try { await gradeStudent(ex, rubric, next, rules, q => herWay(st, q, next.id)); R.left = limit; R.tries = 0; }
      catch (e) {
        if (e?.code !== 'cancelled') console.error(e);
        const sp = path('exams', eid, 'students', next.id);
        if (e?.code === 'rate_limited' || e?.code === 'cancelled' || e?.name === 'AbortError' || R.ctl.signal.aborted) {
          await patch(sp, { status: 'new' });               // what was graded stays; it continues from here
          R.paused = R.ctl.signal.aborted ? 'הבדיקה נעצרה. אפשר להמשיך מתי שתרצי.' : e?.code === 'cancelled' ? CUT + ' אפשר להמשיך מאותו מקום.' : errText(e);
          if (e?.code === 'cancelled' && !R.ctl.signal.aborted) retryCut();
          if (e?.code === 'rate_limited' && !R.ctl.signal.aborted) { limited = true; R.left = limit + 1; }   // this paper was not finished
          break;
        }
        /* the phone left the app, or the line went quiet: not the paper's fault. It stays in line; once more now,
           or when she comes back to the app */
        const hard = ['invalid_json', 'image_rejected', 'prompt_too_large', 'not_granted', 'no_sample', 'no_pages'].includes(e?.code);
        if (!hard && (document.hidden || R.wasHidden)) {
          await patch(sp, { status: 'new' }); R.wasHidden = false;
          limit++; R.left = limit;
          if (document.hidden) { R.onShow = true; R.paused = 'הבדיקה נקטעה כשיצאת מהאפליקציה. היא תמשיך לבד כשתחזרי לכאן.'; break; }
          continue;
        }
        if (!hard && !shaky.has(next.id)) { shaky.add(next.id); limit++; await patch(sp, { status: 'new' }); continue; }
        await patch(sp, { status: 'error', error: errText(e) });
        if (e?.code === 'not_granted' || e?.code === 'no_sample') { R.paused = errText(e); break; }
      }
      tick();
    }
  } finally {
    R.running = false; R.now = '';
    if (limited && R.autoOn !== false) waitAndResume(); else keepAwake(false);
    tick();
  }
}
/* ------------------------------------------------------------ the second look at the whole class
 * Findings live on each student (stu.findings) and show beside the page in the review screen, like the
 * yellow decisions. A paper with an open finding goes back to "מחכה לך". */
const stepOfR = (r, m) => r.parts?.find(p => p.part === m.part)?.steps?.[m.step ?? 0] || null;
const markFp = m => m && { part: m.part, step: m.step ?? 0, kind: m.kind, amount: m.amount ?? null, fix: m.fix || '' };
const findMark = (r, fp) => fp ? (r.marks || []).findIndex(m => m.part === fp.part && (m.step ?? 0) === fp.step && m.kind === fp.kind && (m.amount ?? null) === fp.amount && (m.fix || '') === fp.fix) : -1;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function changeText(f) {
  const c = f.change; if (!c) return '';
  if (c.type === 'amount') return c.from != null ? `להוריד ${fmt(c.amount)}% במקום ${fmt(c.from)}%` : `להוריד ${fmt(c.amount)}%`;
  if (c.type === 'remove') return c.from ? `לבטל את ההורדה של ${fmt(c.from)}%` : 'למחוק את הסימון';
  if (c.type === 'add') return `להוסיף הורדה של ${fmt(c.amount)}%${c.fix ? ` (${c.fix})` : ''}`;
  if (c.type === 'score') return `לתת לשלב ${fmt(c.score)}% במקום ${fmt(c.from ?? 0)}%`;
  return '';
}
/* Her papers from before the one rule (her report: a −7 she could not find): once, every paper's marks are made
 * to show every lost point. Only marks change, never a score, so no grade moves. Marks added here are "auto". */
async function fixOldPapers() {
  const flag = await getDoc(path('settings', 'migr')).catch(soft(null));
  if (flag?.marks >= 1) return 0;
  let n = 0;
  for (const ex of await examList().catch(soft([])))
    for (const s of await list(path('exams', ex.id, 'students')).catch(soft([]))) {
      if (!s.results) continue;
      const changed = Object.values(s.results).filter(r => r?.parts).map(r => G.normalize(r)).some(Boolean);
      const seen = !s.seen && (s.status === 'review' || s.status === 'approved') ? { seen: Date.now() } : {};
      if (changed) { await patch(path('exams', ex.id, 'students', s.id), { results: s.results, fixedOld: Date.now(), ...seen }); n++; }
      else if (seen.seen) await patch(path('exams', ex.id, 'students', s.id), seen);
    }
  await put(path('settings', 'migr'), { ...(flag || {}), marks: 1, marksAt: Date.now(), marksPapers: n });
  return n;
}
/* the change a finding suggests, applied to one result. false = the paper changed since: she decides by hand */
function applyFinding(r, f) {
  const c = f.change; if (!c) return false;
  if (c.type === 'amount' || c.type === 'remove') {
    const i = findMark(r, c.fp); if (i < 0) return false;
    const m = r.marks[i], s = stepOfR(r, m);
    if (c.type === 'amount') {
      if (s) s.score = clamp((+s.score || 0) + (+m.amount || 0) - (+c.amount || 0), 0, +s.weight || 0);
      m.amount = +c.amount || 0;
    } else {
      if (m.kind === 'deduct' && s) s.score = Math.min(+s.weight || 0, (+s.score || 0) + (+m.amount || 0));
      r.marks.splice(i, 1);
    }
    return true;
  }
  const p = r.parts?.find(x => x.part === f.part), s = p?.steps?.[c.step ?? 0]; if (!s) return false;
  const why = f.why || f.what || '';
  if (c.type === 'score') {
    // a score set by the second look shows on the page like any other change: a mark and its reason (her report: 7 points gone, nothing to see)
    const before = +s.score || 0, after = clamp(+c.score || 0, 0, +s.weight || 0); s.score = after;
    if (before > after) G.markFor(r, f.part, c.step ?? 0, before - after, why, { fromCheck: true });
    else if (after > before) {         // points back: the marks that took them shrink, from this step first
      let give = after - before;
      const ms = (r.marks || []).filter(m => m.part === f.part && m.kind === 'deduct').sort((a, b) => ((b.step ?? 0) === (c.step ?? 0)) - ((a.step ?? 0) === (c.step ?? 0)));
      for (const m of ms) { if (give <= 0) break; const t = Math.min(give, +m.amount || 0); m.amount = (+m.amount || 0) - t; give -= t; if (!m.amount) { m.kind = 'note'; delete m.amount; } }
      if (why) s.why = why;
    }
    return true;
  }
  if (c.type === 'add') {
    const take = Math.min(+c.amount || 0, +s.score || 0); s.score = (+s.score || 0) - take;
    const m = G.markFor(r, f.part, c.step ?? 0, take, why, { fromCheck: true, fix: c.fix || '', fixDir: /[\u0590-\u05FF]/.test(c.fix || '') ? 'rtl' : 'ltr' });
    if (m && c.box) { m.box = c.box; if (c.page) m.page = c.page; }
    return true;
  }
  return false;
}
/* Claude sometimes returns a changed mark without its place (an unclear mark that became a note): such a mark
 * would not be drawn at all. Give it the place of the mark it replaces, or of its part. Pixel form, before toPage. */
function healPositions(res, previous, used, markIndex) {
  const prevMarks = previous?.marks || [];
  const partAt = part => (res.parts || []).find(p => p.part === part && p.img != null) || (previous?.parts || []).find(p => p.part === part && p.img != null);
  (res.marks || []).forEach((m, i) => {
    if (!m || m.img != null || (m.page != null && Array.isArray(m.box))) return;
    const twin = (i === markIndex ? prevMarks[markIndex] : null) || prevMarks.find(o => o.part === m.part && o.kind === m.kind && o.img != null && (!m.box || o.box?.[0] === m.box[0])) || prevMarks[i];
    if (twin?.img != null) { m.img = twin.img; if (!Array.isArray(m.box)) m.box = twin.box; delete m.page; return; }
    const p = partAt(m.part), v = p ? used[(+p.img || 1) - 1] : used[0]; if (!v) return;
    m.img = p?.img ?? 1; delete m.page;
    if (!Array.isArray(m.box)) { const y = +p?.y || v.h * 0.2; m.box = [v.w * 0.42, y - 18, v.w * 0.72, y + 18].map(Math.round); }
  });
  for (const n of res.pageNotes || []) if (n && n.img == null && n.page == null) { const p = (res.parts || [])[0]; n.img = p?.img ?? 1; if (n.y == null) n.y = p?.y ?? 100; }
  if (res.total && res.total.img == null && res.total.page == null && previous?.total) Object.assign(res.total, { img: previous.total.img, box: res.total.box || previous.total.box });
  return res;
}
/* her own words while reviewing, for the comparison */
const teacherWords = sts => sts.flatMap(s => (s.feedback || []).map(f => f.comment)).filter(Boolean).slice(-40);
async function viewsFor(stu, pages, q, res) {
  const qmap = (stu.map?.questions || []).find(x => x.q === q);
  const pgs = (qmap?.pages || [...new Set((res?.parts || []).map(p => p.page))]).filter(p => pages[p - 1]);
  const pick = G.pickPages(pgs, maxImages(), res), vs = [];
  for (const p of pick.pages) for (const v of await G.views(pages[p - 1], pick.bands)) vs.push({ ...v, page: p, whole: pick.bands === 1 });
  return { pgs, used: vs, sent: pick.pages, hidden: pick.hidden };
}
function classNotes(sts, q, except) {
  const lines = [];
  for (const s of sts) if (s.id !== except) for (const m of s.results?.[q]?.marks || []) {
    if (m.kind !== 'deduct' && !m.edited) continue;
    const st = stepOfR(s.results[q], m);
    lines.push(`part ${m.part}${st?.name ? ' (' + st.name + ')' : ''}: ${m.kind === 'deduct' ? '−' + fmt(m.amount) + '%' : m.kind}${m.fix ? ' · ' + m.fix : ''}${st?.read ? ' · student wrote: ' + String(st.read).slice(0, 80) : ''}${m.edited ? ' · SET BY THE TEACHER' : ''}`);
  }
  for (const s of sts) if (s.id !== except) for (const d of s.results?.[q]?.pending || []) if (d.chosen != null && d.by === 'her') lines.push(`part ${d.part}: decision "${d.text}" → the teacher chose "${d.options?.[d.chosen]?.label}"`);
  return [...new Set(lines)].slice(0, 120).join('\n');
}
async function addFindings(eid, sid, list_, source) {
  const sp = path('exams', eid, 'students', sid), stu = await getDoc(sp); if (!stu) return 0;
  const old = (stu.findings || []);
  const fresh = list_.filter(f => !old.some(o => o.state === 'open' && o.q === f.q && o.part === f.part && o.what === f.what))
    .map(f => ({ id: newId(), source, state: 'open', at: Date.now(), ...f }));
  if (!fresh.length) return 0;
  await patch(sp, { findings: [...old, ...fresh] });
  return fresh.length;
}
/* mode: 'compare' (all questions, text only) or 'reread' (each paper again; who = 'flagged' | 'all') */
async function runCheck(eid, mode, who, auto) {
  if (R.running) return;
  clearTimeout(R.timer); R.timer = null; R.resumeAt = 0; if (!auto) { R.tries = 0; R.cutTries = 0; }
  Object.assign(R, { eid, running: true, paused: '', now: auto ? 'ממשיך לבד אחרי ההפסקה…' : 'מתחיל…', ctl: new AbortController(), job: mode }); R.title = ''; getDoc(path('exams', eid)).then(e => { R.title = e?.title || ''; }).catch(soft());
  R.again = () => runCheck(eid, mode, who, true);
  tick(); keepAwake(true);
  let limited = false;
  const ex = await getDoc(path('exams', eid));
  const runId = auto && ex.check?.mode === mode && ex.check?.running ? ex.check.id : newId();
  const prog = auto && ex.check?.id === runId ? ex.check : { id: runId, mode, who, running: true, done: [], found: 0, started: Date.now() };
  const save_ = () => patch(path('exams', eid), { check: prog });
  try {
    const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
    const rules = await activeRules(), notes = [...(ex.setupNotes || []), ...(ex.notes || [])];
    let sts = (await list(path('exams', eid, 'students'))).filter(s => s.results && (s.status === 'review' || s.status === 'approved')).sort((a, b) => (a.order || 0) - (b.order || 0));
    const qs = [...new Set(sts.flatMap(s => Object.keys(s.results).map(Number)))].sort((a, b) => a - b);
    const statementOf = q => (ex.understanding?.questions || []).find(x => x.q === q)?.statement;
    if (!auto) {   // a new run replaces the open findings of the same kind
      for (const s of sts) if ((s.findings || []).some(f => f.state === 'open' && f.source === mode)) await patch(path('exams', eid, 'students', s.id), { findings: s.findings.filter(f => !(f.state === 'open' && f.source === mode)) });
      sts = (await list(path('exams', eid, 'students'))).filter(s => s.results && (s.status === 'review' || s.status === 'approved')).sort((a, b) => (a.order || 0) - (b.order || 0));
      await save_();
    }
    if (mode === 'compare') {
      for (const [k, q] of qs.entries()) {
        if (!R.running) break;
        if (prog.done.includes(q)) continue;
        const have = sts.filter(s => s.results[q]?.parts);
        if (have.length < 2) { prog.done.push(q); continue; }   // one paper: nothing to compare it with
        const label = new Map(have.map((s, i) => [`S${i + 1}`, s]));
        for (let b = 0; b < have.length; b += 25) {            // a big class goes in parts
          R.now = `משווה את שאלה ${q} בין ${have.length} תלמידים (${k + 1} מתוך ${qs.length})`; tick();
          const batch = [...label.entries()].slice(b, b + 25);
          const out = await ask(G.comparePrompt({ q, rules: G.rulesFor(A.rules, topicOf(ex, q)), rubric: G.rubricSection(rubric, q), sessionRules: rules, examNotes: notes, statement: statementOf(q), teacher: teacherWords(sts),
            students: batch.map(([l, s]) => ({ label: l, approved: s.status === 'approved', result: G.compact(s.results[q]) })) }), [], R.ctl.signal,
            n => { R.now = `משווה את שאלה ${q} בין ${have.length} תלמידים (${k + 1} מתוך ${qs.length}) · ${secs(n)}`; R.onNow?.(); }, { job: 'compare', eid });
          const by = new Map();
          for (const f of out?.findings || []) {
            const s = label.get(String(f.paper || '').trim()); if (!s || !f.what) continue;
            const r = s.results[q], c = f.change && typeof f.change === 'object' ? { ...f.change } : null;
            if (c && (c.type === 'amount' || c.type === 'remove')) { const m = r.marks?.[+c.mark]; if (!m) continue; c.fp = markFp(m); c.from = m.kind === 'deduct' ? m.amount : null; c.page = m.page; }
            if (c && (c.type === 'score' || c.type === 'add')) { const st = r.parts?.find(p => p.part === f.part)?.steps?.[c.step ?? 0]; if (!st) continue; c.from = st.score; }
            const item = { q, part: f.part || '', kind: f.kind || '', what: f.what, why: f.why || '', sure: f.sure || '', change: c };
            by.set(s.id, [...(by.get(s.id) || []), item]);
          }
          for (const [sid, fs] of by) prog.found += await addFindings(eid, sid, fs, 'compare');
        }
        prog.done.push(q); await save_();
      }
    } else {
      const targets = who === 'all' ? sts : sts.filter(s => (s.findings || []).some(f => f.state === 'open'));
      for (const [k, s0] of targets.entries()) {
        if (!R.running) break;
        const s = await getDoc(path('exams', eid, 'students', s0.id)); if (!s?.results) continue;
        let pages = null;
        for (const q of Object.keys(s.results).map(Number).sort((a, b) => a - b)) {
          const key = `${s.id}:${q}`; if (prog.done.includes(key) || !R.running) continue;
          const res = s.results[q]; if (!res?.parts) continue;
          R.now = `קורא שוב: ${s.name}, שאלה ${q} (${k + 1} מתוך ${targets.length})`; tick();
          pages = pages || await Promise.all(s.pages.map(pageCanvas));
          const { pgs, used, sent, hidden } = await viewsFor(s, pages, q, res); if (!used.length) { prog.done.push(key); continue; }
          const previous = G.toPixels(G.onlySent(res, sent), used);
          const idx = (res.marks || []).map((m, i) => [m, i]).filter(([m]) => sent.includes(m.page)).map(([, i]) => i);   // previous.marks[j] = res.marks[idx[j]]
          const out = await ask(G.rereadPrompt({ q, points: G.grade(s.results, s, ex).points(q), rules: G.rulesFor(A.rules, topicOf(ex, q)), rubric: G.rubricSection(rubric, q), views: used, studentLabel: 'תלמיד/ה',
            sessionRules: rules, examNotes: notes, statement: statementOf(q), previous, classNotes: classNotes(sts, q, s.id), more: hidden.length ? { hidden } : null }), used.map(v => v.blob), R.ctl.signal,
            n => { R.now = `קורא שוב: ${s.name}, שאלה ${q} (${k + 1} מתוך ${targets.length}) · ${secs(n)}`; R.onNow?.(); }, { job: 'reread', eid });
          const items = [];
          for (const f of out?.findings || []) {
            if (!f?.what) continue;
            const c = f.change && typeof f.change === 'object' ? { ...f.change } : null;
            if (c && (c.type === 'amount' || c.type === 'remove')) { const m = res.marks?.[idx[+c.mark]]; if (!m) continue; c.mark = idx[+c.mark]; c.fp = markFp(m); c.from = m.kind === 'deduct' ? m.amount : null; c.page = m.page; }
            if (c && c.type === 'add') { const fake = { marks: [{ img: c.img, box: c.box }] }; if (c.img != null) { G.toPage(fake, used, sent); c.page = fake.marks[0].page; c.box = fake.marks[0].box; } delete c.img; }
            if (c && (c.type === 'score' || c.type === 'add')) { const st = res.parts?.find(p => p.part === f.part)?.steps?.[c.step ?? 0]; if (!st) continue; c.from = st.score; }
            items.push({ q, part: f.part || '', kind: f.kind || '', what: f.what, why: f.why || '', sure: f.sure || '', change: c });
          }
          prog.found += await addFindings(eid, s.id, items, 'reread');
          prog.done.push(key); await save_();
        }
      }
    }
    if (R.running) { prog.running = false; prog.finished = Date.now(); await save_(); }
  } catch (e) {
    if (e?.code !== 'cancelled') console.error(e);
    if (e?.code === 'rate_limited' && !R.ctl.signal.aborted) { limited = true; R.paused = errText(e); }
    else if (R.ctl.signal.aborted || e?.name === 'AbortError') R.paused = 'הבדיקה החוזרת נעצרה. אפשר להמשיך מתי שתרצי.';
    else if (e?.code === 'cancelled') { R.paused = CUT + ' אפשר להמשיך מאיפה שנעצרה.'; retryCut(); }
    else R.paused = 'הבדיקה החוזרת לא הצליחה: ' + errText(e);
  } finally {
    R.running = false; R.now = '';
    if (limited && R.autoOn !== false) waitAndResume(); else keepAwake(false);
    tick();
  }
}
function stopRun() { if (R.running) { R.running = false; R.ctl?.abort(); } cancelResume(); }

/* everything on one paper that waits for her, counted the same way everywhere */
function waitingOf(s, ex) {
  const rs = Object.values(s?.results || {}).filter(r => r?.parts);
  const w = { decide: 0, found: 0, unclear: 0, nowhy: 0, auto: 0, review: s?.status === 'review' };
  if (s?.status !== 'review' && s?.status !== 'approved') return { ...w, n: 0, parts: [] };
  for (const r of rs) {
    w.decide += (r.pending || []).filter(d => d.chosen == null).length;
    w.unclear += (r.marks || []).filter(m => m.kind === 'unclear').length;
    w.nowhy += G.noReason(r).length;
    w.auto += (r.marks || []).filter(m => m.auto && m.kind === 'deduct').length;   // added by itself: is it in the right place?
  }
  w.found = (s.findings || []).filter(f => f.state === 'open' && s.results?.[f.q]).length;
  w.n = w.decide + w.found + w.unclear + w.nowhy + w.auto;
  const one = (k, a, b) => k ? (k === 1 ? a : `${k} ${b}`) : '';
  w.parts = [one(w.decide, 'החלטה אחת', 'החלטות'), one(w.found, 'הצעה אחת מהבדיקה החוזרת', 'הצעות מהבדיקה החוזרת'), one(w.unclear, 'כתב לא ברור אחד', 'מקומות עם כתב לא ברור'),
    one(w.nowhy, 'הורדה אחת בלי הסבר', 'הורדות בלי הסבר'), one(w.auto, 'סימון אחד שנוסף לבד', 'סימונים שנוספו לבד')].filter(Boolean);
  // the same, short, for one line in the list of students
  w.short = [one(w.decide, 'החלטה', 'החלטות'), one(w.found, 'הצעה מהבדיקה החוזרת', 'הצעות מהבדיקה החוזרת'), one(w.unclear, 'כתב לא ברור', 'כתב לא ברור'),
    one(w.nowhy, 'בלי הסבר', 'בלי הסבר'), one(w.auto, 'סימון חדש לבדוק', 'סימונים חדשים לבדוק')].filter(Boolean);
  return w;
}
/* what a paper's grade hides: changed after she approved it, points lost with no mark on the page */
function paperFlags(s, ex) {
  const out = [];
  if (!s?.results || (s.status !== 'review' && s.status !== 'approved')) return out;
  const g = G.grade(s.results, s, ex).round;
  if (s.status === 'approved' && s.approvedGrade != null && g !== s.approvedGrade) out.push(`שונה אחרי האישור (היה ${s.approvedGrade})`);
  return out;
}
