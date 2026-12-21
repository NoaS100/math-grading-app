/* בודקת: working by question, inside the app she knows (cloud/PLAN.md §11, cloud/FLOW.md).
 * Loaded after app/start.js, in the same shared scope as the app's own scripts (app/ itself is not changed): it adds a screen
 * (#bq-<exam>-<question>), a box on the exam screen, and a focus mode on the real review screen, and uses the app's own
 * functions (h, ask, mapPaper, herWay, G.*) so grading by question is the same grading.
 *
 *  - The question screen lists every student's answer to one question, in her order, with its state and its share of the question.
 *  - Two answers are always ready: the first two in her line for this question (answered, not opened, not approved) are graded,
 *    one question of one paper at a time, in this window. Papers are mapped (which question is on which page) as needed.
 *  - "פתיחה" opens the real review screen focused on the question: only its pages, a bar with "אישור שאלה" and "לתשובה הבאה".
 *  - "אישור שאלה" is kept on the paper (qApproved). When every question of a paper is approved (and nothing about the whole paper
 *    waits for her, such as the track) the paper is approved with the grade it has: approving changes no grade.
 * While she works by question, the app's own rolling grading (whole papers, two ahead) waits, so the two do not compete. */
'use strict';
(() => {
  const AHEAD = 2;
  const FKEY = 'bodeket-bq';
  const focus = () => { try { return JSON.parse(sessionStorage.getItem(FKEY) || 'null'); } catch { return null; } };
  const setFocus = f => { try { f ? sessionStorage.setItem(FKEY, JSON.stringify(f)) : sessionStorage.removeItem(FKEY); } catch {} };
  const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
  const answered = (s, q) => !!s.map?.questions?.some(x => +x.q === +q && x.pages?.length);
  const mappedQs = s => (s.map?.questions || []).filter(x => x.pages?.length).map(x => +x.q);
  const pct = n => `${Math.round(n * 10) / 10}%`;
  /** her line for question q: papers that answered it, whose answer she has not opened or approved, in her order */
  const qLine = (sts, q) => sts.filter(s => s.status !== 'error' && s.status !== 'approved' && !s.qSeen?.[q] && !s.qApproved?.[q] && (answered(s, q) || !s.map)).sort(byOrder);
  const allApproved = s => mappedQs(s).length > 0 && mappedQs(s).every(k => s.qApproved?.[k]);

  /* ------------------------------------------------------------ grading one question of one paper (as gradeStudent does) */
  const BQ = { eid: null, q: null, running: false, now: '', stop: false, onChange: null };
  const tickBQ = () => BQ.onChange?.();
  async function ensureMap(ex, stu) {
    if (stu.map) return stu;
    BQ.now = `${stu.name}: מזהה איזו שאלה בכל דף`; tickBQ();
    const sp = path('exams', ex.id, 'students', stu.id);
    let pages = await Promise.all(stu.pages.map(pageCanvas));
    if (!R.ctl) R.ctl = new AbortController();                   // mapPaper reads R.ctl.signal
    const map = await mapPaper(stu, pages, ex);
    const turned = stu.pages.map((p, i) => { const r = map.pages.find(x => x.page === i + 1)?.rotate || 0; return r ? { ...p, rotate: ((p.rotate || 0) + r) % 360 } : p; });
    await patch(sp, { map, pages: turned });
    return { ...stu, map, pages: turned };
  }
  async function gradeQ(ex, stu, q, sts) {
    const sp = path('exams', ex.id, 'students', stu.id);
    const rubric = (await getDoc(path('exams', ex.id, 'files', 'rubric')))?.text || '';
    const rules = await activeRules();
    const qq = stu.map.questions.find(x => +x.q === +q), rub = G.rubricSection(rubric, q);
    if (!rub.section) { await patch(sp, { skipped: [...new Set([...(stu.skipped || []), q])] }); return; }
    BQ.now = `${stu.name}: שאלה ${q}`; tickBQ();
    const pages = await Promise.all(stu.pages.map(pageCanvas));
    const pgs = qq.pages.filter(p => pages[p - 1]);
    const bands = pgs.length * 2 <= maxImages() ? 2 : 1, vs = [];
    for (const p of pgs) for (const v of await G.views(pages[p - 1], bands)) vs.push({ ...v, page: p });
    const used = vs.slice(0, maxImages());
    const statement = (ex.understanding?.questions || []).find(x => x.q === q)?.statement;
    const gp = G.grade(stu.results || {}, stu, ex);
    if (!R.ctl) R.ctl = new AbortController();
    const res = await ask(G.prompt({ q, points: gp.points(q), rules: G.rulesFor(A.rules, topicOf(ex, q)), rubric: rub, views: used, studentLabel: 'תלמיד/ה',
      sessionRules: rules, herWay: herWay(sts, q, stu.id) || '', examNotes: [...(ex.setupNotes || []), ...(ex.notes || [])], statement }), used.map(v => v.blob), R.ctl.signal,
      n => { BQ.now = `${stu.name}: שאלה ${q} · ${secs(n)}`; tickBQ(); }, { job: 'grade', eid: ex.id });
    if (!Array.isArray(res.parts)) throw { code: 'invalid_json' };
    G.toPage(res, used, pgs); G.snapAll(res, n => pages[n - 1]);
    res.q = q; res.firstPage = pgs[0];
    res.pending = (res.pending || []).map(d => { const c = { ...d }; delete c.chosen; delete c.by; return c; });   // decisions are hers to make
    G.tidy(res, n => pageH(pages[n - 1]));
    const fresh = await getDoc(sp);
    const results = { ...(fresh.results || {}), [q]: res };
    const done = mappedQs(fresh).every(k => results[k] || (fresh.skipped || []).includes(k));
    await patch(sp, { results, ...(done && (fresh.status === 'new' || fresh.status === 'running') ? { status: 'review', gradedAt: Date.now() } : {}) });
  }
  /** keep the first two answers to question q ready; then map the rest of the class, so the list is complete */
  async function keepReady(eid, q) {
    if (BQ.running) { BQ.again = true; return; }
    Object.assign(BQ, { eid, q, running: true, stop: false, now: '', error: '' }); tickBQ();
    try {
      for (let guard = 0; guard < 200 && !BQ.stop; guard++) {
        if (R.running && R.eid === eid) { BQ.now = 'מחכה שהבדיקה של כל המבחנים תסתיים…'; tickBQ(); await sleep(3000); continue; }
        const ex = await getDoc(path('exams', eid)); if (!ex || ex.status !== 'ready') break;
        const sts = (await list(path('exams', eid, 'students'))).sort(byOrder);
        const line = qLine(sts, q), first = [];
        for (const s of line) { if (first.length >= AHEAD) break; first.push(s); }
        const unmappedInLine = first.find(s => !s.map);
        if (unmappedInLine) { await ensureMap(ex, unmappedInLine); continue; }
        const next = first.find(s => answered(s, q) && !s.results?.[q]);
        if (next) { await gradeQ(ex, next, q, sts); continue; }
        const unmapped = sts.find(s => !s.map && s.pages?.length && s.status !== 'error');
        if (unmapped) { await ensureMap(ex, unmapped); continue; }
        if (BQ.again) { BQ.again = false; continue; }
        break;
      }
    } catch (e) {
      console.error(e);
      BQ.error = e?.code === 'rate_limited' ? errText(e) : 'הבדיקה של השאלה נעצרה. ' + errText(e);
    } finally { BQ.running = false; BQ.now = ''; tickBQ(); }
  }

  /* while she works by question, the app's rolling grading of whole papers waits */
  const appKeepAhead = keepAhead;
  keepAhead = async eid => { const f = focus(); if (f && f.eid === eid) return keepReady(eid, f.q); return appKeepAhead(eid); };

  /* ------------------------------------------------------------ the question screen: #bq-<exam>-<q> */
  async function vByQuestion(eid, qs) {
    const main = VIEW, q = +qs;
    const ex = await getDoc(path('exams', eid));
    if (!ex) { go('exams'); return; }
    setFocus({ eid, q });
    const info = (ex.understanding?.questions || []).find(x => x.q === q);
    const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
    const rub = G.rubricSection(rubric, q);
    const statusBox = h('div'), listBox = h('div', { class: 'students' }), headBox = h('div');
    async function draw() {
      if (!main.isConnected) return;
      const sts = (await list(path('exams', eid, 'students'))).sort(byOrder);
      const mine = sts.filter(s => answered(s, q)), noMap = sts.filter(s => !s.map && s.pages?.length);
      const line = new Set(qLine(sts, q).filter(s => answered(s, q)).slice(0, AHEAD).map(s => s.id));
      const approved = mine.filter(s => s.qApproved?.[q] || s.status === 'approved').length;
      const ready = sts.filter(allApproved).length;
      set(headBox, h('p', { class: 'small' }, `${mine.length} תלמידים ענו על השאלה · אושרו ${approved} מתוך ${mine.length}`,
        noMap.length ? ` · עוד ${noMap.length} מבחנים לא זוהו` : '', ready ? ` · ${ready} מבחנים מוכנים להחזרה` : ''));
      set(statusBox, BQ.running ? h('div', { class: 'msg' }, h('span', { class: 'spin' }), ' ', BQ.now || 'עובד…')
        : BQ.error ? h('div', { class: 'msg err' }, BQ.error, ' ', h('button', { class: 'btn sec mini', onclick: () => { BQ.error = ''; keepReady(eid, q); } }, 'לנסות שוב')) : null);
      const state = s => s.qApproved?.[q] || s.status === 'approved' ? ['done', 'אושר']
        : BQ.running && BQ.now.startsWith(s.name + ':') ? ['', 'בבדיקה…']
        : s.results?.[q] ? (s.qSeen?.[q] ? ['', 'פתחת'] : ['wait', line.has(s.id) ? 'מוכן ✓' : 'נבדק']) : ['', 'בתור'];
      const row = s => {
        const [cls, label] = state(s), r = s.results?.[q];
        const qq = s.map.questions.find(x => +x.q === q), turned = qq.pages.some(n => s.pages[n - 1]?.rotate);
        return h('div', { class: 'stu bq-row ' + cls, 'data-sid': s.id, 'data-state': label },
          h('span', {}, r ? h('a', { href: '#', onclick: e => { e.preventDefault(); openAnswer(eid, q, s.id); } }, s.name) : s.name,
            h('span', { class: 'small' }, ` · ${qq.pages.length > 1 ? `דפים ${qq.pages.join(', ')}` : `דף ${qq.pages[0]}`}${turned ? ' · דף הפוך' : ''}`),
            ' ', h('a', { class: 'small', href: `#paper-${eid}-${s.id}`, onclick: () => setFocus(null) }, 'לכל המבחן')),
          h('span', {}, r ? `${pct(G.score(r).pct)} · ${label}` : label));
      };
      set(listBox, mine.length ? mine.map(row) : h('p', { class: 'empty' }, noMap.length ? 'מזהה איזו שאלה בכל דף…' : 'אף תלמיד לא ענה על השאלה הזו.'));
    }
    const go1 = h('button', { class: 'btn', id: 'bqStart', onclick: async () => {
      const sts = (await list(path('exams', eid, 'students'))).sort(byOrder);
      const s = sts.find(x => answered(x, q) && x.results?.[q] && !x.qApproved?.[q] && x.status !== 'approved');
      if (s) openAnswer(eid, q, s.id); else toast(BQ.running ? 'עוד רגע: התשובה הראשונה עוד נבדקת.' : 'אין כרגע תשובה שמחכה לך בשאלה הזו.');
    } }, 'לתשובה הבאה');
    set(main,
      h('p', { class: 'small' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' › ', h('a', { href: `#exam-${eid}`, onclick: () => setFocus(null) }, ex.title), ' › ', `שאלה ${q}`),
      h('h1', {}, `שאלה ${q}`, info?.topic ? ` · ${info.topic}` : ''),
      headBox,
      h('div', { class: 'row' }, go1, h('span', { class: 'small' }, 'שתי התשובות הבאות תמיד בדוקות. כאן עוברים על התשובות של כל הכיתה לשאלה אחת.')),
      statusBox,
      rub.section ? h('details', { class: 'box bq-rubric' }, h('summary', {}, h('b', {}, `המחוון של שאלה ${q}`)), h('div', { style: 'white-space:pre-wrap;margin-top:10px' }, rub.section)) : null,
      h('div', { class: 'box', style: 'margin-top:18px' }, listBox));
    BQ.onChange = () => draw().catch(soft());
    onLeave(() => { BQ.onChange = null; clearInterval(t); });
    const t = setInterval(() => draw().catch(soft()), 4000);
    await draw();
    keepReady(eid, q);
  }
  views.bq = vByQuestion;

  async function openAnswer(eid, q, sid) {
    setFocus({ eid, q, sid });
    const sp = path('exams', eid, 'students', sid), s = await getDoc(sp);
    if (s && !s.qSeen?.[q]) await patch(sp, { qSeen: { ...(s.qSeen || {}), [q]: Date.now() } });
    go(`paper-${eid}-${sid}`);
    keepReady(eid, q);                                          // she opened one: the next one gets ready
  }
  async function nextAnswer(eid, q, after) {
    const sts = (await list(path('exams', eid, 'students'))).sort(byOrder);
    const at = sts.findIndex(s => s.id === after);
    const ok = s => s.id !== after && answered(s, q) && s.results?.[q] && !s.qApproved?.[q] && s.status !== 'approved';
    return sts.slice(at + 1).find(ok) || sts.find(ok) || null;
  }

  /* ------------------------------------------------------------ focus mode on the real review screen */
  const appPaper = views.paper;
  views.paper = async (eid, sid, ...rest) => {
    await appPaper(eid, sid, ...rest);
    const f = focus();
    if (!f || f.eid !== eid || !VIEW.isConnected) return;
    const main = VIEW, q = f.q;
    const s = await getDoc(path('exams', eid, 'students', sid)); if (!s) return;
    const qq = s.map?.questions?.find(x => +x.q === q);
    if (!qq) { setFocus(null); return; }
    const rows = [...main.querySelectorAll('.rows > .prow')];
    let all = false;
    const show = () => rows.forEach((r, i) => { r.style.display = all || qq.pages.includes(i + 1) ? '' : 'none'; });
    show();
    const sts = (await list(path('exams', eid, 'students'))).sort(byOrder).filter(x => answered(x, q));
    const pos = sts.findIndex(x => x.id === sid) + 1;
    const allBtn = h('button', { class: 'btn sec mini', onclick: () => { all = !all; show(); allBtn.textContent = all ? `רק הדפים של שאלה ${q}` : 'כל הדפים'; } }, 'כל הדפים');
    const approveBtn = h('button', { class: 'btn', id: 'bqApprove', onclick: () => approveQuestion(eid, q, sid, approveBtn) }, s.qApproved?.[q] ? `✓ שאלה ${q} אושרה` : `אישור שאלה ${q}`);
    const top = (document.querySelector('header')?.offsetHeight || 0) + 8;   // under the app's own header, which also stays on top
    const bar = h('div', { class: 'box bq-bar', style: `position:sticky;top:${top}px;z-index:20;display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:12px 16px;margin-bottom:12px;box-shadow:0 2px 10px rgba(0,0,0,.12)` },
      h('b', {}, `שאלה ${q}`), h('span', { class: 'small' }, `${s.name} · תשובה ${pos} מתוך ${sts.length}`),
      approveBtn,
      h('button', { class: 'btn sec', onclick: async () => { const n = await nextAnswer(eid, q, sid); if (n) openAnswer(eid, q, n.id); else { toast('אין עוד תשובה שמחכה לך בשאלה הזו.'); go(`bq-${eid}-${q}`); } } }, 'לתשובה הבאה ←'),
      allBtn,
      h('a', { class: 'small', href: `#bq-${eid}-${q}` }, `לכל התשובות לשאלה ${q}`));
    main.prepend(bar);
    const first = rows[qq.pages[0] - 1]; if (first) setTimeout(() => first.scrollIntoView({ block: 'start' }), 50);
  };
  async function approveQuestion(eid, q, sid, btn) {
    btn.disabled = true;
    await sleep(900);                                            // her last edits are saved half a second after she makes them
    const sp = path('exams', eid, 'students', sid), s = await getDoc(sp), ex = await getDoc(path('exams', eid)), r = s?.results?.[q];
    if (!r) { toast('השאלה עוד לא נבדקה.'); btn.disabled = false; return; }
    if (G.noReason(r).length) { toast('לכל הורדה צריך נימוק לפני האישור.'); btn.disabled = false; return; }
    const qApproved = { ...(s.qApproved || {}), [q]: { at: Date.now(), pct: G.score(r).pct } };
    const upd = { qApproved };
    const whole = { ...s, qApproved }, g = G.grade(s.results || {}, s, ex);
    if (allApproved(whole) && s.status !== 'approved') {
      if (g.ask) toast('כל השאלות אושרו. נשאר לבחור במבחן המלא איך מחושב הציון, ואז לאשר אותו.');
      else Object.assign(upd, { status: 'approved', approvedGrade: g.round ?? null, approvedAt: Date.now(), seen: s.seen || Date.now() });   // the grade it has: no change
    }
    await patch(sp, upd);
    const n = await nextAnswer(eid, q, sid);
    toast(upd.status === 'approved' ? `✓ אושר. כל השאלות של ${s.name} אושרו: המבחן מוכן להחזרה.` : `✓ שאלה ${q} אושרה.`);
    if (n) openAnswer(eid, q, n.id); else { toast(`✓ אושר. אין עוד תשובות שמחכות לך בשאלה ${q}.`); go(`bq-${eid}-${q}`); }
  }

  /* ------------------------------------------------------------ on the exam screen: work by question */
  const appExam = views.exam;
  views.exam = async (eid, ...rest) => {
    setFocus(null);                                              // back on the exam: whole papers again
    await appExam(eid, ...rest);
    const main = VIEW; if (!main.isConnected) return;
    const ex = await getDoc(path('exams', eid)); if (!ex || ex.status !== 'ready') return;
    const sts = await list(path('exams', eid, 'students')); if (!sts.length) return;
    const qs = (ex.understanding?.questions || []);
    const box = h('div', { class: 'box bq-box', style: 'margin:18px 0' },
      h('h2', { style: 'margin-top:0' }, 'עבודה לפי שאלה'),
      h('p', { class: 'small' }, 'עוברים על שאלה אחת אצל כל הכיתה, ואחר כך על הבאה. שתי התשובות הבאות תמיד בדוקות ומוכנות.'),
      h('div', { class: 'row', style: 'flex-wrap:wrap;gap:10px' }, qs.map(x => {
        const ans = sts.filter(s => answered(s, x.q)), ok = ans.filter(s => s.qApproved?.[x.q] || s.status === 'approved').length;
        return h('a', { class: 'btn sec bq-q', href: `#bq-${eid}-${x.q}` }, `שאלה ${x.q}`, x.topic ? ` · ${x.topic}` : '', ans.length ? h('span', { class: 'small' }, ` (${ok}/${ans.length})`) : null);
      })));
    const h1 = main.querySelector('h1');
    h1 ? h1.after(box) : main.prepend(box);
  };
})();
