/* בודקת: screen: one exam, and corrections to its rubric. */
'use strict';
/* ------------------------------------------------------------ screen: one exam */
const ST = {
  new: ['', 'עוד לא נבדק'], running: ['run', 'נבדק עכשיו…'], review: ['wait', 'מחכה לך'],
  approved: ['done', 'אושר'], error: ['bad', 'לא הצליח'], uploading: ['run', 'עולה…'],
};
async function vExam(eid) {
  const main = VIEW;
  const ex = await getDoc(path('exams', eid));
  if (!ex || ex.deleted) return go('exams');
  if (ex.status !== 'ready') return go('setup-' + eid);
  let st = [];
  const fixesBox = h('div'), binBox = h('div');
  const missBox = h('div'), listBox = h('div', { class: 'students' }), progBox = h('div', { class: 'prog' }), upMsg = h('div', { class: 'msg' });
  const grade = s => G.grade(s.results, s, ex).round;
  async function refresh() {
    st = (await list(path('exams', eid, 'students'))).sort((a, b) => (a.order || 0) - (b.order || 0));
    Object.assign(ex, await getDoc(path('exams', eid)) || {});
    const y0 = scrollY; draw(); if (Math.abs(scrollY - y0) > 2) scrollTo(0, y0);
    if (!fixesBox.contains(document.activeElement)) set(fixesBox, rubricFixes(ex, eid, st, refresh));
    const bin = (await purgeTrash(eid)).sort((a, b) => b.trashedAt - a.trashedAt);
    set(binBox, !bin.length ? null : h('details', { class: 'more', style: 'margin-top:22px' },
      h('summary', { class: 'small' }, `מבחנים של תלמידים שנמחקו (${bin.length}): אפשר להחזיר עד 30 יום`),
      h('div', { class: 'slist', style: 'margin-top:8px' }, bin.map(t => h('div', { class: 'srow binrow' },
        h('span', { class: 'nm' }, t.name || 'בלי שם'), h('span', { class: 'nt' }, 'נמחק ב־' + new Date(t.trashedAt).toLocaleDateString('he-IL')),
        h('button', { class: 'btn sec mini', onclick: async e => { e.target.disabled = true; await restorePaper(eid, t); toast('✓ המבחן של ' + (t.name || 'התלמיד') + ' חזר'); refresh(); } }, 'להחזיר'))))));
    const people = await list(path('people')).catch(soft([])), has = new Set(st.map(s => s.pid));
    const miss = ex.units ? people.filter(p => p.active !== false && p.units === ex.units && !has.has(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'he')) : [];
    set(missBox, !ex.units ? h('div', { class: 'msg warn', style: 'margin-top:14px' }, 'לאיזו רמה השאלון הזה? כך בודקת יודעת אילו תלמידים צריכים להיות כאן. ',
        ['5', '4', '3'].map(u => h('button', { class: 'btn sec', style: 'margin-inline-start:6px', onclick: async () => { await patch(path('exams', eid), { units: u }); for (const s of st) { const pr = people.find(x => x.id === s.pid); if (pr && !pr.units) await patch(path('people', pr.id), { units: u, unitsLog: [{ units: u, date: today() }] }); } refresh(); } }, unitsText(u))))
      : miss.length && st.length ? h('p', { class: 'small miss' }, `עוד לא הועלו מבחנים של ${miss.length === 1 ? 'תלמיד אחד' : miss.length + ' תלמידים'} מהקבוצה של ${unitsText(ex.units)}: `,
        miss.map((p, i) => [i ? ', ' : '', h('a', { href: '#student-' + p.id }, p.name)]), '. אם מישהו לא נבחן, אפשר להתעלם.') : null);
  }
  /* the exam in steps: what is done, what is now */
  const stepsBox = h('ol', { class: 'xsteps' }), waitBox = h('div'), S_open = {};
  function drawSteps() {
    const graded = st.filter(s => s.status === 'review' || s.status === 'approved'), ok = st.filter(s => s.status === 'approved');
    const ck = ex.check, checked = ck?.finished && !ck.running;
    const list_ = [
      ['העלאת המבחנים', st.length ? `${st.length} מבחנים` : 'עוד לא הועלו', st.length > 0],
      ['בדיקה של Claude', st.length ? `${graded.length} מתוך ${st.length}` : '', st.length > 0 && graded.length === st.length],
      ['מעבר ואישור', graded.length ? `${ok.length} מתוך ${st.length} אושרו` : '', st.length > 0 && ok.length === st.length],
      ['בדיקה חוזרת (לא חובה)', checked ? 'נעשתה' : '', !!checked],
      ['ציונים', '', false]];
    const now = list_.findIndex(x => !x[2]);
    set(stepsBox, list_.map(([t, sub, done], i) => h('li', { class: done ? 'done' : i === now ? 'now' : '' },
      h('span', { class: 'n' }, done ? '✓' : String(i + 1)), h('span', {}, h('b', {}, t), sub ? h('span', { class: 'small' }, ' · ' + sub) : null),
      i === 4 && st.length ? h('a', { class: 'lnk', href: '#table-' + eid }, ' לטבלה') : null)));
    // the upload area is the first step: once papers are in, it folds away (she can open it)
    if (!upFold.dataset.touched) upFold.open = !st.length;
  }
  function draw() {
    drawSteps();
    /* the students in groups by what she does next: one line each, a name, the grade, and one short note */
    const row = s => {
      const [c] = ST[s.status] || ST.new, done = s.status === 'review' || s.status === 'approved';
      const w = waitingOf(s, ex), fl = paperFlags(s, ex), g = done ? grade(s) : null;
      const note = s.status === 'error' ? 'לא הצליח' : s.status === 'running' ? 'נבדק עכשיו…' : s.status === 'uploading' ? 'עולה…' : s.status === 'new' ? 'בתור'
        : w.n ? (w.parts.length === 1 ? w.parts[0] : w.short.slice(0, 2).join(' · ') + (w.short.length > 2 ? ' ועוד' : '')) : fl.length ? 'הציון השתנה, לאשר שוב' : s.status === 'review' ? (s.seen ? 'לאשר' : 'חדש, מוכן לך') : '';
      return h('button', { class: `stu srow ${c}${w.n ? ' has' : ''}${s.status === 'review' && !s.seen ? ' fresh' : ''}`, onclick: () => go(`paper-${eid}-${s.id}`), title: [...w.parts, ...fl].join(' · ') },
        h('span', { class: 'nm' }, s.name),
        h('span', { class: 'nt' }, note, fl.length ? h('span', { class: 'fl', title: fl.join(' · ') }, ' ⚠') : null),
        h('span', { class: 'gr' }, g != null ? String(g) : s.status === 'approved' ? '' : ''),
        h('span', { class: 'ck', 'aria-label': s.status === 'approved' ? 'אושר' : '' }, s.status === 'approved' ? '✓' : ''));
    };
    const changedAfter = s => s.status === 'approved' && paperFlags(s, ex).length > 0;    // a fix changed a grade she approved: she sees it again
    const mineNow = st.filter(s => s.status === 'review' || (s.status === 'approved' && (waitingOf(s, ex).n || changedAfter(s))));
    const inLine = st.filter(s => s.status === 'new' || s.status === 'running' || s.status === 'uploading');
    const failed = st.filter(s => s.status === 'error');
    const okd = st.filter(s => s.status === 'approved' && !waitingOf(s, ex).n && !changedAfter(s));
    /* the line: she can choose who is checked next (her wish: sometimes in a set order) */
    const toFront = async s => {
      const first = Math.min(...st.filter(x => x.status === 'new').map(x => x.order || 0));
      await patch(path('exams', eid, 'students', s.id), { order: first - 1 }); toast(`✓ ${s.name} ייבדק ראשון`); refresh();
    };
    /* "לבדוק עכשיו": this paper first, and if Claude is not busy, it starts on it right away */
    const checkNow = async s => {
      await toFront(s);
      if (!R.running) run(eid, 1); else toast('Claude יבדוק אותו מיד אחרי המבחן שהוא בודק עכשיו');
    };
    /* drag a row to put it where she wants in the line: its order goes between its new neighbours */
    let dragId = null;
    const dropOn = async (e, target) => {
      e.preventDefault(); listBox.querySelectorAll('.lrow.over').forEach(x => x.classList.remove('over'));
      const line = inLine.filter(x => x.status === 'new'), from = line.find(x => x.id === dragId); dragId = null;
      if (!from || from === target) return;
      const rest = line.filter(x => x !== from), at = rest.indexOf(target);
      const before = rest[at - 1], after = target;          // dropped on a row: it goes just above that row
      const o = before ? ((before.order || 0) + (after.order || 0)) / 2 : (after.order || 0) - 1;
      await patch(path('exams', eid, 'students', from.id), { order: o }); toast(`✓ ${from.name} הועבר בתור`); refresh();
    };
    const lineRow = s => s.status !== 'new' ? row(s) : h('div', { class: 'srow lrow', draggable: 'true', title: 'אפשר לגרור כדי לשנות את הסדר',
        ondragstart: e => { dragId = s.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id); },
        ondragover: e => { if (dragId && dragId !== s.id) { e.preventDefault(); e.currentTarget.classList.add('over'); } },
        ondragleave: e => e.currentTarget.classList.remove('over'),
        ondrop: e => dropOn(e, s) },
      h('span', { class: 'grip', 'aria-hidden': 'true' }, '⋮⋮'),
      h('a', { class: 'nm', href: `#paper-${eid}-${s.id}` }, s.name),
      inLine.filter(x => x.status === 'new')[0] === s ? h('span', { class: 'small' }, 'ראשון בתור') : h('button', { class: 'lnk small', title: 'Claude יבדוק את המבחן הזה לפני האחרים', onclick: () => toFront(s) }, '↑ ראשון בתור'),
      h('button', { class: 'btn sec mini', title: 'לבדוק את המבחן הזה עכשיו', onclick: () => checkNow(s) }, 'לבדוק עכשיו'));
    const group = (title, xs, cls, closed) => xs.length ? h('details', { class: 'sgroup ' + cls, open: !closed || !!S_open[cls], ontoggle: e => { S_open[cls] = e.target.open; } },
      h('summary', {}, h('b', {}, title), h('span', { class: 'cnt' }, String(xs.length))), h('div', { class: 'slist' }, xs.map(cls === 'g-line' ? lineRow : row))) : null;
    set(listBox,
      group('מחכים לך', mineNow, 'g-mine'),
      group('לא הצליחו', failed, 'g-bad'),
      group(R.running && R.eid === eid ? 'Claude בודק' : 'עוד לא נבדקו', inLine, 'g-line'),
      group('אושרו', okd, 'g-ok', mineNow.length + inLine.length > 0));
    const done = st.filter(s => s.status === 'review' || s.status === 'approved').length, ok = st.filter(s => s.status === 'approved').length;
    const left = st.filter(s => s.status === 'new' || s.status === 'running').length;
    const mine = R.eid === eid;
    const kids = [h('h2', {}, 'בדיקה'),
      h('div', {}, `${st.length} מבחנים · ${done} נבדקו · ${ok} אישרת`),
      h('div', { class: 'track' }, (() => { const pc = st.length ? Math.min(done + (R.running && mine && st.some(s => s.status === 'running') ? R.frac || 0 : 0), st.length) / st.length * 100 : 0; return h('i', { class: pc <= 0 ? 'zero' : pc >= 100 ? 'full' : '', style: `width:${pc}%` }); })())];
    if (R.running && mine) kids.push(h('p', {}, h('span', { class: 'spin' }), ' ', h('span', { id: 'nowLine' }, R.now)), h('button', { class: 'btn sec', onclick: stopRun }, 'עצירה'),
      h('p', { class: 'small' }, 'אפשר לעבור על מבחנים שכבר נבדקו בזמן שהבדיקה רצה. אם סוגרים את החלון, הבדיקה נעצרת, ומה שנבדק נשמר.'));
    else if (R.running) kids.push(h('p', {}, 'עכשיו Claude בודק מבחנים ב', h('a', { href: '#exam-' + R.eid }, '„' + (R.title || 'מבחן אחר') + '”'), ' (בודקים מבחן אחד בכל פעם). כשזה ייגמר, אפשר להתחיל כאן.'),
      h('button', { class: 'btn sec', onclick: () => { stopRun(); toast('הבדיקה שם נעצרה. מה שנבדק נשמר.'); refresh(); } }, 'לעצור שם ולבדוק כאן'));
    else if (!st.length) kids.push(h('p', { class: 'small' }, 'קודם מעלים את המבחנים הסרוקים, למטה.'));
    else if (left) {
      const pilot = done === 0;
      if (pilot) kids.push(h('p', {}, 'נתחיל בשני מבחנים. תעברי עליהם ותתקני מה שצריך.'));
      else kids.push(h('p', {}, 'Claude בודק כל פעם 2 מבחנים לפנייך. כשאת פותחת או מאשרת מבחן, הבא בתור נבדק, לפי כל מה שתיקנת עד עכשיו.'),
        h('p', { class: 'small' }, 'בערב, או כשלא עוברים על מבחנים, אפשר לבדוק את כל השאר בבת אחת.'));
      if (!(R.resumeAt && mine)) kids.push(h('div', { class: 'row' }, pilot
        ? h('button', { class: 'btn', onclick: () => run(eid, 2) }, 'בדיקת 2 מבחנים ראשונים')
        : h('button', { class: 'btn sec', onclick: () => { R.autoOn = true; run(eid, 1e9); } }, R.paused && mine ? `המשך בדיקה (${left})` : `בדיקת כל השאר עכשיו (${left})`)));
    } else { if (ok === st.length && st.length && !ex.learned) learnFrom(ex); } if (!R.running && !left && st.length) kids.push(ok === st.length
      ? h('div', { class: 'party' }, h('span', { class: 'stamp', 'aria-hidden': 'true' }, 'A+'), h('div', {}, h('b', {}, 'כל המבחנים אושרו. כל הכבוד! 🎉'), h('div', { class: 'small' }, 'אפשר להעתיק את הציונים למשוב ולהוריד את המבחנים המתוקנים.')))
      : h('p', { class: 'ok' }, 'כל המבחנים נבדקו.'), (() => {
        const w = st.filter(s => s.status === 'review');
        return h('div', { class: 'row', style: 'margin-top:12px' }, w.length
          ? [h('a', { class: 'btn', href: `#paper-${eid}-${w[0].id}` }, w.length === 1 ? 'לעבור על המבחן האחרון שנשאר' : `לעבור על ${w.length} המבחנים שנשארו`), h('a', { class: 'btn sec', href: '#table-' + eid }, 'טבלת הציונים')]
          : h('a', { class: 'btn blue', href: '#table-' + eid }, 'לטבלת הציונים'));
      })());
    // by question (her wish): one question across the class, then the next
    const qsOf = [...new Set(st.flatMap(s => Object.values(s.results || {}).filter(r => r?.parts).map(r => +r.q)))].sort((a, b) => a - b).filter(q => qLineOf(st, q).length);
    if (qsOf.length && done) kids.push(h('div', { class: 'qbox' },
      h('b', {}, 'לעבור לפי שאלה'), h('span', { class: 'small' }, ' · שאלה אחת אצל כל הכיתה, ואחר כך הבאה. המבחן נפתח כרגיל, בשאלה הזו.'),
      left ? h('div', { class: 'small warnc' }, `עוד ${left} מבחנים לא נבדקו, והם לא ברשימה. כדי לעבור על כל הכיתה, קודם „בדיקת כל השאר”.`) : null,
      h('div', { class: 'qbtns' }, qsOf.map(q => {
        const line = qLineOf(st, q), fin = line.filter(s => s.qDone?.[q]).length;
        const first = line.find(s => !s.qDone?.[q]) || line[0];
        return h('a', { class: 'btn sec' + (fin === line.length ? ' okq' : ''), href: `#paper-${eid}-${first.id}-q${q}`, title: fin === line.length ? 'עברת על השאלה הזו אצל כולם' : '' },
          `שאלה ${q}`, h('span', { class: 'small' }, ` (${fin}/${line.length})`));
      }))));
    // the second look, once the class is graded
    const gradedN = st.filter(s => s.results && (s.status === 'review' || s.status === 'approved')).length;
    if (!left && gradedN >= 2 && !(R.running && mine)) {
      const flagged = st.filter(s => (s.findings || []).some(f => f.state === 'open'));
      const openN = flagged.reduce((a, s) => a + s.findings.filter(f => f.state === 'open').length, 0);
      const ck = ex.check, names = { compare: 'ההשוואה', reread: 'הקריאה החוזרת' };
      const unfinished = ck?.running && (!R.running);
      // folded to one line while papers still wait for her, unless it has news
      const unfold = ok === st.length || openN || unfinished || ck?.running || ck?.finished > Date.now() - 864e5;
      kids.push(h('details', { class: 'recheck', open: unfold || S_open.recheck || null, ontoggle: e => { S_open.recheck = e.target.open; } },
        h('summary', {}, h('h3', { style: 'display:inline' }, 'בדיקה חוזרת: לוודא שלא התפספס כלום'), unfold ? null : h('span', { class: 'small' }, ' · אחרי שעוברים על כל המבחנים')),
        h('p', {}, 'אחרי שכל המבחנים נבדקו, אפשר לבקש מ־Claude לעבור עליהם שוב ולחפש טעויות בבדיקה.'),
        h('p', {}, 'Claude ', h('b', {}, 'לא משנה שום ציון לבד'), '. כשהוא מוצא משהו, הוא משאיר לך הודעה כתומה ליד הדף במבחן, ואת מחליטה: לתקן או להשאיר. ברשימת התלמידים כתוב אצל מי יש מה לבדוק. מבחן שכבר אישרת נשאר מאושר.'),
        unfinished ? h('div', { class: 'pause' }, `${names[ck.mode] || 'הבדיקה החוזרת'} נעצרה באמצע. `, h('button', { class: 'lnk', onclick: () => runCheck(eid, ck.mode, ck.who, true) }, 'להמשיך מאיפה שנעצרה')) : null,
        ck?.finished && !ck.running ? h('p', { class: 'ok' }, ck.found ? `✓ ${names[ck.mode]} הסתיימה (${new Date(ck.finished).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}), ונמצאו ${ck.found} דברים לבדוק.` : `✓ ${names[ck.mode]} הסתיימה, ולא נמצא שום דבר חריג.`) : null,
        openN ? h('p', {}, h('b', {}, `${openN === 1 ? 'מחכה לך דבר אחד לבדוק' : `מחכים לך ${openN} דברים לבדוק`}, ${flagged.length === 1 ? 'אצל תלמיד אחד' : `אצל ${flagged.length} תלמידים`}. `), h('a', { href: `#paper-${eid}-${flagged[0].id}` }, flagged.length === 1 ? 'לפתוח את המבחן ←' : 'להתחיל מהתלמיד הראשון ←')) : null,
        h('div', { class: 'step2' },
          h('h4', {}, 'שלב 1: להשוות בין המבחנים'),
          h('p', { class: 'small' }, 'Claude בודק שעל אותה טעות כל התלמידים קיבלו אותה הורדה. למשל: אם תלמיד אחד קיבל ‎−5%‎ ותלמיד אחר ‎−3%‎ על אותה טעות בדיוק. ', h('b', {}, 'זה לוקח כמה דקות, ולא מבזבז הרבה מהמנוי.')),
          h('button', { class: 'btn blue', onclick: () => runCheck(eid, 'compare') }, 'להשוות בין המבחנים')),
        h('div', { class: 'step2' },
          h('h4', {}, 'שלב 2: לקרוא שוב את המבחנים (לא חובה)'),
          h('p', { class: 'small' }, 'Claude קורא שוב את מה שהתלמידים כתבו, ומחפש טעויות שפספס בפעם הראשונה. ', h('b', {}, 'זה לוקח הרבה זמן ומשתמש בהרבה מהמנוי'), ', כמו הבדיקה הראשונה. כדאי להשאיר את זה לערב או ללילה: אם המנוי נגמר באמצע, Claude ממשיך לבד כשהוא מתחדש.'),
          h('div', { class: 'row' },
            flagged.length ? h('button', { class: 'btn sec', onclick: () => runCheck(eid, 'reread', 'flagged') }, flagged.length === 1 ? 'לקרוא שוב רק את המבחן שנמצא בו משהו' : `לקרוא שוב רק את ${flagged.length} המבחנים שנמצא בהם משהו`) : null,
            h('button', { class: 'btn sec', onclick: () => runCheck(eid, 'reread', 'all') }, `לקרוא שוב את כל ${gradedN} המבחנים`)))));
    }
    if (R.paused && mine && !R.running) kids.push(h('div', { class: 'pause' }, R.resumeAt ? 'הגעת למגבלת השימוש של Claude לעכשיו. כל מה שנבדק נשמר.' : R.paused));
    if (R.resumeAt && mine && !R.running) {
      const hm = new Date(R.resumeAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
      kids.push(h('div', { class: 'autowait' },
        h('p', {}, h('b', {}, `אמשיך לבד בשעה ${hm}`), ', ואם המגבלה עוד לא נגמרה, אנסה שוב כל 20 דקות (עד 8 שעות).'),
        h('p', { class: 'small' }, 'כדי שזה יעבוד: להשאיר את החלון הזה פתוח, ושהמחשב לא ייכנס לשינה (מחשב נייד: מחובר לחשמל, בלי לסגור את המכסה).'),
        h('div', { class: 'row' }, h('button', { class: 'btn sec', onclick: () => R.again ? R.again() : run(eid, R.left || 1e9) }, 'לנסות עכשיו'),
          h('button', { class: 'lnk', onclick: () => { R.autoOn = false; cancelResume(); } }, 'לא להמשיך לבד'))));
    }
    set(progBox, kids);
  }
  // which student is each file? exact names go straight in; anything unsure is shown to her first
  async function upload(files) {
    if (!A.assets) { upMsg.className = 'msg err'; set(upMsg, 'אין אפשרות לשמור קבצים בתצוגה הזו.'); return; }
    const fs = [...files].filter(f => /pdf|image/.test(f.type) || /\.(pdf|jpe?g|png)$/i.test(f.name));
    if (!fs.length) return;
    await syncPeople();
    const people = await list(path('people')).catch(soft([]));
    const plan = fs.map(f => { const m = matchPerson(f.name, people); return { f, name: niceName(f.name), m, pid: m?.sure ? m.p.id : m ? m.p.id : 'new' }; });
    const had = new Set(st.map(s => s.pid).filter(Boolean));
    const doubt = x => !x.m?.sure || (x.pid !== 'new' && x.pid !== 'skip' && (had.has(x.pid) || (ex.units && unitsOf(people, x.pid) && unitsOf(people, x.pid) !== ex.units)));
    if (!people.length || !plan.some(doubt)) return send(plan, people);
    upMsg.className = '';
    const rows = plan.map(x => {
      const note = h('div', { class: 'small' });
      const opts = [['new', `תלמיד חדש: ${x.name}`], ['skip', 'לא להעלות את הקובץ הזה'],
        ...rankPeople(x.f.name, people).map(p => [p.id, p.name + (p.units && p.units !== ex.units ? ` (${unitsText(p.units)})` : '') + (p.active === false ? ' · לא בקבוצה' : '')])];
      const sel = h('select', { 'aria-label': 'של מי הקובץ ' + x.f.name, onchange: () => { x.pid = sel.value; say(); } }, opts.map(([v, t]) => h('option', { value: v, selected: v === x.pid }, t)));
      function say() {
        const u = unitsOf(people, x.pid);
        set(note, x.pid === 'new' ? (x.m ? '' : 'לא מצאתי תלמיד בשם הזה. ייפתח פרופיל חדש.')
          : x.pid === 'skip' ? ''
          : had.has(x.pid) ? '⚠ כבר יש לתלמיד הזה מבחן כאן. אם זו סריקה חדשה של אותו מבחן, סמני כאן למטה „להחליף”. אחרת עדיף לא להעלות שוב.'
          : ex.units && u && u !== ex.units ? `⚠ בפרופיל רשום ${unitsText(u)}, והשאלון הזה של ${unitsText(ex.units)}. אם עבר רמה, אפשר לעדכן בפרופיל שלו.`
          : !x.m?.sure && x.pid === x.m?.p.id ? 'השם לא זהה בדיוק. כדאי לוודא שזה התלמיד הנכון.' : '');
        row.classList.toggle('doubt', !!note.textContent);
        rpl.hidden = !had.has(x.pid); if (rpl.hidden) { x.replace = false; rpl.firstChild.checked = false; }
      }
      const rpl = h('label', { class: 'small rpl' }, h('input', { type: 'checkbox', onchange: e => { x.replace = e.target.checked; } }), ' להחליף את הסריקה הקודמת בקובץ הזה (המבחן ייבדק מחדש)');
      const row = h('div', { class: 'mrow' }, h('span', { class: 'fname' }, '📄 \u2068' + x.f.name + '\u2069'), h('span', { 'aria-hidden': 'true' }, '←'), sel, note, rpl);
      say(); return row;
    });
    set(upMsg, h('div', { class: 'match' },
      h('h3', {}, 'של מי כל מבחן?'),
      h('p', { class: 'small' }, 'בדקתי את שמות הקבצים מול רשימת התלמידים. מה שמסומן בכתום כדאי לבדוק. אפשר לשנות בכל שורה.'),
      rows,
      h('div', { class: 'row', style: 'margin-top:14px' },
        h('button', { class: 'btn', onclick: () => send(plan, people) }, 'להעלות'),
        h('button', { class: 'lnk', onclick: () => set(upMsg) }, 'ביטול'))));
  }
  async function send(plan, people) {
    const fs = plan.filter(x => x.pid !== 'skip');
    let order = st.reduce((m, s) => Math.max(m, s.order || 0), 0);
    upMsg.className = 'msg';
    for (const [k, x] of fs.entries()) {
      const f = x.f, id = newId(), sp = path('exams', eid, 'students', id);
      let pid = x.pid, name = x.name;
      if (pid === 'new') pid = await newPerson({ name, units: ex.units || '' });
      else name = people.find(p => p.id === pid)?.name || name;
      try {
        const say = (i, n) => set(upMsg, h('span', { class: 'spin' }), ` מעלה ${k + 1} מתוך ${fs.length}: ${name}, דף ${i}${n ? ' מתוך ' + n : ''}`);
        const old = x.replace && st.find(s => s.pid === pid);
        if (old) await replaceScan(path('exams', eid, 'students', old.id), old, f, say);
        else await put(sp, { id, name, pid, order: ++order, created: Date.now(), status: 'new', pages: await scanPages(f, say), results: {} });
      } catch (e) {
        console.error(e);
        upMsg.className = 'msg err'; set(upMsg, `לא הצלחתי להעלות את ${f.name}. ${e?.code === 'quota_exceeded' ? 'נגמר המקום לשמירת תמונות.' : 'אולי הקובץ פגום?'}`);
        return refresh();
      }
      await refresh();
    }
    set(upMsg, `✓ הועלו ${fs.length} מבחנים.`);
    keepAhead(eid).catch(soft());
  }
  const drop = h('label', { class: 'drop', ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); upload(e.dataTransfer.files); } },
    h('div', { class: 'big' }, 'מבחנים סרוקים'), h('div', {}, `קובץ PDF אחד לכל תלמיד, בשם התלמיד.${ex.units ? ` רק תלמידים של ${unitsText(ex.units)}.` : ''}`),
    h('div', { class: 'small' }, 'אפשר לבחור כמה קבצים ביחד, או לגרור אותם לכאן.'),
    h('input', { type: 'file', multiple: true, accept: '.pdf,image/*', onchange: e => upload(e.target.files) }));
  const upFold = h('details', { class: 'upfold', open: true },
    h('summary', {}, h('b', {}, 'להעלות מבחנים'), h('span', { class: 'small' }, ' · קובץ PDF לכל תלמיד')), h('div', { class: 'drops' }, drop));
  upFold.addEventListener('dragover', e => { e.preventDefault(); upFold.open = true; });
  upFold.querySelector('summary').addEventListener('click', () => { upFold.dataset.touched = 1; });
  set(main,
    h('div', { class: 'crumbs' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' ‹ ', ex.title),
    h('div', { class: 'top' }, h('div', {}, h('h1', {}, ex.title), h('p', { class: 'lead' }, [/\d\s*יח/.test(ex.cls || '') ? '' : unitsText(ex.units), ex.cls, heDate(ex.date), G.scheme(ex).tracks.map(t => t.name || G.trackText(t)).join(' או ')].filter(Boolean).join(' · '))),
      h('div', { class: 'row' }, h('a', { class: 'btn sec', href: '#setup-' + eid }, 'המחוון'), h('a', { class: 'btn sec', href: '#table-' + eid }, 'טבלת ציונים'))),
    stepsBox, upFold, upMsg,
    progBox,
    h('h2', { style: 'margin:26px 0 12px' }, 'התלמידים'), listBox, missBox,
    fixesBox,
    binBox,
    h('div', { style: 'margin-top:40px' }, sure('מחיקת המבחן כולו', async () => {
      stopRun(); await patch(path('exams', eid), { deleted: Date.now() });
      toast('המבחן נמחק. אפשר להחזיר אותו ממסך „המבחנים שלי” עד 30 יום.'); go('exams');
    })));
  if (!main.isConnected) return;     // she left while it loaded
  R.onChange = refresh; R.onNow = () => { const e = $('nowLine'); if (e) e.textContent = R.now; };
  onLeave(() => { R.onChange = null; R.onNow = null; });
  await refresh();
}

/* ------------------------------------------------------------ a correction to this exam's rubric */
// Not a rule for every exam (that goes to "my rules"): a wrong weight, an answer that is also right, a clarification.
// It is kept with the exam, every paper graded from now on follows it, and she can apply it to papers already graded.
const pageHeightOf = s => n => { const pg = s.pages?.[n - 1]; if (!pg?.w) return 1414; const r = (pg.rotate || 0) % 180 ? pg.w / pg.h : pg.h / pg.w; return 1000 * r; };
function rubricFixes(ex, eid, st, refresh) {
  const again = () => { document.activeElement?.blur?.(); refresh(); };
  const qs = (ex.understanding?.questions || []).map(x => x.q);
  const notes = ex.notes || [];
  const graded = q => st.filter(s => (s.status === 'review' || s.status === 'approved') && (q == null ? Object.values(s.results || {}).some(r => r?.parts) : s.results?.[q]?.parts));
  const run = ex.fixRun;
  const out = h('div');
  const qSel = h('select', { id: 'fixQ', 'aria-label': 'על איזו שאלה' }, h('option', { value: '' }, 'כל המבחן'), qs.map(q => h('option', { value: q }, 'שאלה ' + q)));
  const ta = h('textarea', { id: 'fixText', 'aria-label': 'התיקון', placeholder: 'למשל: בשאלה 4 סעיף ב שווה 30% ולא 25%. או: בשאלה 2ג גם התשובה 81 נכונה.' });
  async function save() {
    const text = ta.value.trim(); if (!text) { ta.focus(); return; }
    const q = qSel.value ? +qSel.value : null, line = (q ? `שאלה ${q}: ` : '') + text;
    ex.notes = [...notes, line]; await patch(path('exams', eid), { notes: ex.notes });
    refreshUnseen(eid, line, q).then(k => { if (k) toast(`✓ ${k === 1 ? 'מבחן אחד שעוד לא פתחת עודכן' : k + ' מבחנים שעוד לא פתחת עודכנו'} לפי התיקון.`); }).catch(soft());
    const n = graded(q).filter(s => s.seen || s.status === 'approved').length;
    if (!n) { toast('✓ נשמר. כל מבחן שייבדק מעכשיו ייבדק לפי התיקון.'); again(); return; }
    set(out, h('div', { class: 'msg' }, h('p', {}, '✓ נשמר. כל מבחן שייבדק מעכשיו ייבדק לפי התיקון.'),
      h('p', {}, h('b', {}, `${n === 1 ? 'מבחן אחד כבר נבדק' : n + ' מבחנים כבר נבדקו'}. לתקן גם ${n === 1 ? 'אותו' : 'אותם'}?`)),
      h('p', { class: 'small' }, 'Claude עובר על איך שכל מבחן נבדק (בלי לקרוא שוב את הדפים) ומתקן רק את מה שהתיקון משנה. זה מהיר ולוקח מעט מהמנוי. אחר כך תראי מה השתנה אצל כל תלמיד, ואפשר להחזיר.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => apply(line, q) }, 'כן, לתקן גם אותם'),
        h('button', { class: 'btn sec', onclick: again }, 'לא, רק מבחנים שייבדקו מעכשיו'))));
  }
  async function apply(text, q, resume) {
    if (R.running && R.eid === eid) { toast('אפשר לתקן מבחנים שכבר נבדקו אחרי שהבדיקה נעצרת או מסתיימת.'); return; }
    if (!A.sample) { toast('אין חיבור ל־Claude בתצוגה הזו.'); return; }
    const r = resume || { text, q, todo: graded(q).flatMap(s => (q ? [q] : Object.keys(s.results || {}).map(Number).filter(k => s.results[k]?.parts)).map(k => [s.id, k])), log: [], at: Date.now() };
    r.total = r.total || r.todo.length;
    ex.fixRun = r; await patch(path('exams', eid), { fixRun: r });
    const rubric = (await getDoc(path('exams', eid, 'files', 'rubric')))?.text || '';
    const rules = await activeRules(), examNotes = [...(ex.setupNotes || []), ...(ex.notes || [])];
    while (r.todo.length) {
      const [sid, k] = r.todo[0], sp = path('exams', eid, 'students', sid), s = await getDoc(sp);
      const res = s?.results?.[k];
      set(out, h('p', {}, h('span', { class: 'spin' }), ` מתקן ${r.total - r.todo.length + 1} מתוך ${r.total}: ${s?.name || ''}, שאלה ${k}…`));
      if (res?.parts) {
        let o;
        try {
          o = await ask(G.fixPrompt({ q: k, rules: G.rulesFor(A.rules, topicOf(ex, k)), rubric: G.rubricSection(rubric, k), sessionRules: rules, examNotes,
            statement: (ex.understanding?.questions || []).find(x => x.q === k)?.statement, previous: res, correction: r.text }), [], undefined, undefined, { job: 'fix', eid });
        } catch (e) {
          console.error(e); await patch(path('exams', eid), { fixRun: r });
          set(out, h('div', { class: 'msg warn' }, e?.code === 'rate_limited' ? 'הגעת למגבלת השימוש של Claude לעכשיו. מה שתוקן נשמר. אפשר להמשיך מאוחר יותר.' : errText(e),
            h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'btn', onclick: () => apply(null, null, r) }, 'להמשיך לתקן'))));
          return;
        }
        if (o?.changed && Array.isArray(o.result?.parts)) {
          const nr = o.result; nr.q = k; nr.firstPage = res.firstPage; nr.marks = nr.marks || [];
          G.keepHerDecisions(res, nr); G.syncMarks(nr);
          G.tidy(nr, pageHeightOf(s));
          const from = G.score(res).pct, to = G.score(nr).pct, gFrom = G.grade(s.results, s, ex).round;
          s.results[k] = nr; const gTo = G.grade(s.results, s, ex).round;
          const entry = { at: Date.now(), src: 'תיקון במחוון: ' + String(r.text || '').slice(0, 200), from: gFrom, to: gTo, parts: [{ q: k, part: '', from, to }], approved: s.status === 'approved' };
          await patch(sp, { results: s.results, fixUndo: { ...(s.fixUndo || {}), [r.at + '-' + k]: res }, log: [...(s.log || []), entry].slice(-100) });
          r.log.push({ sid, name: s.name, q: k, from, to, gFrom, gTo, why: String(o.answer || ''), key: r.at + '-' + k });
        } else if (o?.look) r.log.push({ sid, name: s.name, q: k, look: true, why: String(o.answer || '') });
      }
      r.todo.shift(); await patch(path('exams', eid), { fixRun: r });
    }
    ex.fixRun = r; again();
  }
  async function putBack(e) {
    const sp = path('exams', eid, 'students', e.sid), s = await getDoc(sp), old = s?.fixUndo?.[e.key];
    if (!old) return;
    s.results[e.q] = old; const u = { ...s.fixUndo }; delete u[e.key];
    await patch(sp, { results: s.results, fixUndo: u });
    e.back = true; await patch(path('exams', eid), { fixRun: run }); again();
  }
  const changed = run ? run.log.filter(e => !e.look) : [], looks = run ? run.log.filter(e => e.look) : [];
  return h('details', { class: 'box fixes', style: 'margin-top:28px', open: !!run },
    h('summary', {}, h('b', {}, 'תיקון או הבהרה במחוון'), notes.length ? h('span', { class: 'small' }, ` · ${notes.length === 1 ? 'תיקון אחד' : notes.length + ' תיקונים'}`) : null),
    h('p', { class: 'small' }, 'משהו במחוון של המבחן הזה לא נכון או לא ברור? למשל ניקוד של סעיף, עוד תשובה שנכונה, או דרך פתרון שמקבלת ניקוד מלא. זה חל רק על המבחן הזה. כלל לכל המבחנים מוסיפים ב„הכללים שלי”.'),
    notes.length ? h('ul', { class: 'fixlist' }, notes.map((n, i) => h('li', {}, n, ' ', sure('מחיקה', async () => { ex.notes = notes.filter((_, j) => j !== i); await patch(path('exams', eid), { notes: ex.notes }); again(); })))) : null,
    h('div', { class: 'row', style: 'align-items:flex-start;margin-top:10px' }, h('div', { class: 'field' }, h('label', { for: 'fixQ' }, 'על איזו שאלה'), qSel), h('div', { class: 'field', style: 'flex:1' }, h('label', { for: 'fixText' }, 'התיקון'), ta)),
    h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'btn', onclick: save }, 'שמירת התיקון')),
    out,
    run && run.todo?.length && !(R.running && R.eid === eid) ? h('div', { class: 'msg warn' }, `התיקון „${run.text}” הוחל על ${run.total - run.todo.length} מתוך ${run.total}. `,
      h('button', { class: 'btn', onclick: () => apply(null, null, run) }, 'להמשיך לתקן')) : null,
    run && !run.todo?.length ? h('div', { class: 'fixdone' }, h('h3', {}, `התיקון „${run.text}”`),
      changed.length ? h('ul', {}, changed.map(e => h('li', {}, h('a', { href: `#paper-${eid}-${e.sid}` }, e.name), `, שאלה ${e.q}: `, e.from === e.to ? `${fmt(e.to)}%, הציון לא השתנה` : h('b', {}, `מ־${fmt(e.from)}% ל־${fmt(e.to)}%`),
        e.gFrom !== e.gTo ? ` (ציון מ־${e.gFrom} ל־${e.gTo})` : '', e.why ? h('div', { class: 'small' }, e.why) : null,
        e.back ? h('span', { class: 'small' }, ' · הוחזר כמו שהיה') : h('button', { class: 'lnk', onclick: () => putBack(e) }, 'להחזיר כמו שהיה'))))
        : h('p', {}, 'לא היה צריך לשנות אף מבחן.'),
      looks.length ? h('div', { class: 'msg warn' }, h('p', {}, 'כאן Claude צריך לראות את הדף כדי להחליט. פתחי את המבחן וכתבי הערה ל־Claude על השאלה:'),
        h('ul', {}, looks.map(e => h('li', {}, h('a', { href: `#paper-${eid}-${e.sid}` }, e.name), `, שאלה ${e.q}`, e.why ? ': ' + e.why : '')))) : null,
      h('button', { class: 'lnk', onclick: async () => { await patch(path('exams', eid), { fixRun: null }); again(); } }, 'לסגור את הסיכום')) : null);
}
