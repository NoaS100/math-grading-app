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
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (R.running || R.resumeAt)) keepAwake(true); });
const tick = () => R.onChange?.();
async function activeRules() { return (await list(path('rules')).catch(soft([]))).filter(r => r.on !== false).sort((a, b) => (a.created || 0) - (b.created || 0)).map(r => r.text); }

async function mapPaper(stu, pages, ex) {
  const n = maxImages(), out = { pages: [], questions: [], notes: '' };
  for (let s = 0; s < pages.length; s += n) {
    const nums = pages.slice(s, s + n).map((_, i) => s + i + 1);
    const imgs = await Promise.all(nums.map(p => G.claudeJpeg(pages[p - 1])));
    const part = pages.length > n ? `\nNOTE: this paper has ${pages.length} pages and you see only pages ${nums[0]} to ${nums.at(-1)} now. In "notes" never say that a question is missing or unanswered: it may be on the other pages.` : '';
    const m = await ask(G.mapPrompt({ pages: nums, questions: ex.understanding?.questions || [] }) + part, imgs, R.ctl.signal);
    out.pages.push(...(m.pages || []));
    for (const q of m.questions || []) {
      const have = out.questions.find(x => x.q === q.q);
      if (have) have.pages.push(...q.pages.filter(p => !have.pages.includes(p))); else out.questions.push({ q: q.q, pages: [...q.pages] });
    }
    if (m.notes) out.notes += (out.notes ? ' ' : '') + m.notes;
  }
  if (pages.length > n) out.notes = out.notes.split(/(?<=[.!?])\s+/).filter(x => !/לא נמצא|לא נמצאו|אין תשוב|לא ענ|חסר/.test(x)).join(' ');
  return out;
}
async function gradeStudent(ex, rubric, stu, rules) {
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
  const results = { ...(stu.results || {}) }, skipped = [];
  const gp = G.grade(stu.results || {}, stu, ex);
  const qs = (map.questions || []).filter(q => q.pages?.length);
  for (const [k, q] of qs.entries()) {
    if (results[q.q]) continue;
    const rub = G.rubricSection(rubric, q.q);
    if (!rub.section) { skipped.push(q.q); continue; }
    R.now = `${stu.name}: שאלה ${q.q} (${k + 1} מתוך ${qs.length})`; R.frac = k / qs.length; tick();
    const pgs = q.pages.filter(p => pages[p - 1]);
    const bands = pgs.length * 2 <= maxImages() ? 2 : 1;
    const vs = [];
    for (const p of pgs) for (const v of await G.views(pages[p - 1], bands)) vs.push({ ...v, page: p });
    const used = vs.slice(0, maxImages());
    const statement = (ex.understanding?.questions || []).find(x => x.q === q.q)?.statement;
    const res = await ask(G.prompt({ q: q.q, points: gp.points(q.q), rules: G.rulesFor(A.rules, topicOf(ex, q.q)), rubric: rub, views: used, studentLabel: 'תלמיד/ה', sessionRules: rules, examNotes: [...(ex.setupNotes || []), ...(ex.notes || [])], statement }), used.map(v => v.blob), R.ctl.signal,
      n => { R.now = `${stu.name}: שאלה ${q.q} (${k + 1} מתוך ${qs.length}) · ${secs(n)}`; R.onNow?.(); });
    if (!Array.isArray(res.parts)) throw { code: 'invalid_json' };
    G.toPage(res, used, pgs); G.snapAll(res, n => pages[n - 1]);
    res.q = q.q; res.firstPage = pgs[0];
    res.pending = (res.pending || []).map(d => { const c = { ...d }; delete c.chosen; delete c.by; return c; });   // decisions are hers to make
    G.tidy(res, n => pageH(pages[n - 1]));
    results[q.q] = res;
    await patch(sp, { results });
  }
  await patch(sp, { status: 'review', gradedAt: Date.now(), skipped });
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
    const ex = await getDoc(path('exams', eid));
    const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
    const rules = await activeRules();
    while (R.running && limit-- > 0) {
      const st = (await list(path('exams', eid, 'students'))).sort((a, b) => (a.order || 0) - (b.order || 0));
      const next = st.find(s => s.status === 'running') || st.find(s => s.status === 'new');
      if (!next) break;
      try { await gradeStudent(ex, rubric, next, rules); R.left = limit; R.tries = 0; }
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
/* Points a part lost with no mark on the page, only where the score changed after Claude graded it: a second look
 * that set a score (her −7), a score she changed by hand, anything in the paper's history. A part Claude graded 0
 * from the start (a part the student skipped) has its explanation in the margin and is not counted. */
function lostOf(s, r) {
  if (!r?.parts) return [];
  const q = +r.q, touched = new Set();
  for (const f of s?.findings || []) if (f.state === 'fixed' && +f.q === q && f.change?.type === 'score') touched.add(f.part);
  for (const e of s?.log || []) for (const x of e.parts || []) if (+x.q === q && x.to < x.from) touched.add(x.part);
  return G.unmarked(r).filter(u => touched.has(u.part));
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
  const bands = pgs.length * 2 <= maxImages() ? 2 : 1, vs = [];
  for (const p of pgs) for (const v of await G.views(pages[p - 1], bands)) vs.push({ ...v, page: p });
  return { pgs, used: vs.slice(0, maxImages()) };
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
  Object.assign(R, { eid, running: true, paused: '', now: auto ? 'ממשיך לבד אחרי ההפסקה…' : 'מתחיל…', ctl: new AbortController(), job: mode });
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
            n => { R.now = `משווה את שאלה ${q} בין ${have.length} תלמידים (${k + 1} מתוך ${qs.length}) · ${secs(n)}`; R.onNow?.(); });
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
          const { pgs, used } = await viewsFor(s, pages, q, res); if (!used.length) { prog.done.push(key); continue; }
          const previous = G.toPixels(res, used);
          const out = await ask(G.rereadPrompt({ q, points: G.grade(s.results, s, ex).points(q), rules: G.rulesFor(A.rules, topicOf(ex, q)), rubric: G.rubricSection(rubric, q), views: used, studentLabel: 'תלמיד/ה',
            sessionRules: rules, examNotes: notes, statement: statementOf(q), previous, classNotes: classNotes(sts, q, s.id) }), used.map(v => v.blob), R.ctl.signal,
            n => { R.now = `קורא שוב: ${s.name}, שאלה ${q} (${k + 1} מתוך ${targets.length}) · ${secs(n)}`; R.onNow?.(); });
          const items = [];
          for (const f of out?.findings || []) {
            if (!f?.what) continue;
            const c = f.change && typeof f.change === 'object' ? { ...f.change } : null;
            if (c && (c.type === 'amount' || c.type === 'remove')) { const m = res.marks?.[+c.mark]; if (!m) continue; c.fp = markFp(m); c.from = m.kind === 'deduct' ? m.amount : null; c.page = m.page; }
            if (c && c.type === 'add') { const fake = { marks: [{ img: c.img, box: c.box }] }; if (c.img != null) { G.toPage(fake, used, pgs); c.page = fake.marks[0].page; c.box = fake.marks[0].box; } delete c.img; }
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
  const w = { decide: 0, found: 0, unclear: 0, lost: 0, review: s?.status === 'review' };
  if (s?.status !== 'review' && s?.status !== 'approved') return { ...w, n: 0, parts: [] };
  for (const r of rs) {
    w.decide += (r.pending || []).filter(d => d.chosen == null).length;
    w.unclear += (r.marks || []).filter(m => m.kind === 'unclear').length;
    w.lost += lostOf(s, r).length;
  }
  w.found = (s.findings || []).filter(f => f.state === 'open' && s.results?.[f.q]).length;
  w.n = w.decide + w.found + w.unclear + w.lost;
  const one = (k, a, b) => k ? (k === 1 ? a : `${k} ${b}`) : '';
  w.parts = [one(w.decide, 'החלטה אחת', 'החלטות'), one(w.found, 'דבר אחד מהבדיקה החוזרת', 'דברים מהבדיקה החוזרת'), one(w.unclear, 'כתב לא ברור אחד', 'מקומות עם כתב לא ברור'),
    one(w.lost, 'הורדה אחת בלי סימון', 'הורדות בלי סימון')].filter(Boolean);
  return w;
}
/* what a paper's grade hides: changed after she approved it, points lost with no mark on the page */
function paperFlags(s, ex) {
  const out = [];
  if (!s?.results || (s.status !== 'review' && s.status !== 'approved')) return out;
  const g = G.grade(s.results, s, ex).round;
  if (s.status === 'approved' && s.approvedGrade != null && g !== s.approvedGrade) out.push(`שונה אחרי האישור (היה ${s.approvedGrade})`);
  const um = Object.values(s.results).reduce((a, r) => a + lostOf(s, r).reduce((x, u) => x + u.gap, 0), 0);
  if (um) out.push(`${fmt(um)}% ירדו בלי סימון על הדף`);
  return out;
}
