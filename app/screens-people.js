/* בודקת: screens: the grades table, my students, one student. */
'use strict';
/* ------------------------------------------------------------ screen: grades table */
const topicOf = (ex, q) => (ex.understanding?.questions || []).find(x => String(x.q) === String(q))?.topic || '';
async function vTable(eid) {
  const main = VIEW;
  const ex = await getDoc(path('exams', eid));
  if (!ex) return go('exams');
  await syncPeople();
  const people = new Map((await list(path('people')).catch(soft([]))).map(p => [p.id, p]));
  const home = s => people.get(s.pid)?.homeroom || '';
  const ui = await getDoc(path('settings', 'table')).catch(soft(null));
  const byHome = ui?.order === 'home';
  const abc = (a, b) => a.name.localeCompare(b.name, 'he');
  const st = (await list(path('exams', eid, 'students'))).sort(byHome ? (a, b) => (home(a) || 'תתת').localeCompare(home(b) || 'תתת', 'he') || abc(a, b) : abc);
  const setOrder = async o => { await put(path('settings', 'table'), { order: o }); route(); };
  const qn = [...new Set(st.flatMap(s => Object.keys(s.results || {}).map(Number)))].sort((a, b) => a - b);
  const g = s => (s.status === 'review' || s.status === 'approved') ? G.grade(s.results, s, ex).round : null;
  const out = h('div');
  function copy(text, what) {
    const ta = h('textarea', { class: 'copy', readonly: true }, text);
    navigator.clipboard?.writeText(text).then(() => toast(`✓ ${what} הועתקו. עכשיו מדביקים במשוב.`), () => {
      set(out, h('p', {}, `סמני את הטקסט והעתיקי (${KEY}C):`), ta); ta.focus({ preventScroll: true }); ta.select();
    });
    if (!navigator.clipboard) { set(out, h('p', {}, `סמני את הטקסט והעתיקי (${KEY}C):`), ta); ta.focus({ preventScroll: true }); ta.select(); }
  }
  const zipBtn = h('button', { class: 'btn sec', onclick: async () => {
    const ok = st.filter(s => s.status === 'approved'); if (!ok.length) { toast('עוד אין מבחנים מאושרים. ה־ZIP כולל רק מבחנים שאישרת.'); set(out, h('div', { class: 'msg warn' }, 'עוד אין מבחנים מאושרים. ה־ZIP כולל רק מבחנים שאישרת: פותחים כל מבחן ולוחצים „אישור המבחן”.')); return; }
    zipBtn.disabled = true; const zip = new JSZip();
    for (const [k, s] of ok.entries()) {
      zipBtn.textContent = `מכין ${k + 1} מתוך ${ok.length}…`;
      zip.file(`${s.name}.pdf`, await paperPdf(ex, s));
    }
    zipBtn.textContent = 'מכין קובץ…';
    await saveFile(`${ex.title} - מבחנים מתוקנים.zip`, await zip.generateAsync({ type: 'blob' }));
    zipBtn.disabled = false; zipBtn.textContent = 'הורדת כל המבחנים המאושרים (ZIP)';
  } }, 'הורדת כל המבחנים המאושרים (ZIP)');
  /* the whole table as a file Excel opens (CSV, UTF-8 with BOM so Hebrew shows right): a row of what each question is
   * worth in every track, then per student the track, each question's % and points, the exact and the rounded grade */
  const exportTable = async () => {
    const cell = v => { let t = v == null ? '' : String(v); if (/^[=+\-@]/.test(t)) t = "'" + t; return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const num = v => v == null || v === '' ? '' : String(Math.round(v * 100) / 100);
    const sc = G.scheme(ex), rows = [];
    rows.push(['שם', 'כיתת אם', 'מסלול', ...qn.flatMap(q => [`שאלה ${q} (%)`, `שאלה ${q} (נקודות)`]), 'ציון מדויק', 'ציון', 'מצב']);
    for (const t of sc.tracks) rows.push([`משקל: ${t.name || 'מסלול'}`, '', `${t.n} שאלות נספרות`, ...qn.flatMap(q => ['', num(G.qPoints(t, q))]), '100', '', '']);
    for (const s of st) {
      const ok = s.status === 'review' || s.status === 'approved', gr = ok && s.results ? G.grade(s.results, s, ex) : null;
      rows.push([s.name, home(s), gr ? (gr.acc ? `הקלה (${gr.acc} שאלות)` : gr.name) : '',
        ...qn.flatMap(q => { const r = s.results?.[q]; if (!r?.parts || !gr) return ['', ''];
          const pct = G.score(r).pct; return [num(pct), gr.extra.includes(q) ? 'לא נספרה' : num(pct * gr.points(q) / 100)]; }),
        gr ? num(gr.exact) : '', gr ? gr.round : '', (ST[s.status] || ST.new)[1]]);
    }
    rows.push(['ממוצע', '', '', ...qn.flatMap(q => { const xs = graded.filter(s => s.results?.[q]?.parts).map(s => G.score(s.results[q]).pct); return [xs.length ? avg(xs) : '', '']; }), '', avg(graded.map(g)), '']);
    const csv = '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
    await saveFile(`${ex.title} - טבלת ציונים.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    toast('✓ הטבלה ירדה. אפשר לפתוח אותה באקסל.');
  };
  const notAll = st.some(s => s.status !== 'approved');
  const graded = st.filter(s => g(s) != null);
  const avg = xs => xs.length ? fmt(Math.round(xs.reduce((a, b) => a + b, 0) / xs.length * 10) / 10) : '';
  const avgRow = () => h('tfoot', {}, h('tr', { class: 'avg' }, h('td', { 'data-l': '' }, h('b', {}, 'ממוצע')), byHome ? h('td', {}, '') : null,
    qn.map(q => { const xs = graded.filter(s => s.results?.[q]?.parts).map(s => G.score(s.results[q]).pct); return h('td', { class: 'ltr', 'data-l': 'שאלה ' + q }, xs.length ? avg(xs) + '%' : ''); }),
    h('td', { 'data-l': 'ציון' }, h('b', {}, avg(graded.map(g)))), h('td', {}, '')));
  /* ---------------- what the class did: question choice, weak parts, mistakes many made, lessons ---------------- */
  const insightsBox = h('div', { class: 'insights' });
  {
    const und = ex.understanding?.questions || [];
    const topic = q => und.find(x => String(x.q) === String(q))?.topic || '';
    const allQ = [...new Set([...und.map(x => +x.q), ...qn])].filter(q => !isNaN(q)).sort((a, b) => a - b);
    const N = graded.length;
    const answered = q => graded.filter(s => s.results?.[q]?.parts);
    const pctOf = (s, q) => G.score(s.results[q]).pct;
    const bar = (v, max, low) => h('div', { class: 'tbar' }, v > 0 ? h('i', { style: `width:${max ? Math.max(2, v / max * 100) : 0}%`, class: low ? 'low' : '' }) : null);
    // 1. which questions they chose
    const choice = allQ.map(q => { const a = answered(q); return { q, n: a.length, avg: a.length ? Math.round(a.reduce((x, s) => x + pctOf(s, q), 0) / a.length) : null }; });
    // 2. parts: was there a choice inside a question, and which parts were weak
    const partRows = [], choiceParts = [];
    for (const q of allQ) {
      const a = answered(q); if (!a.length) continue;
      const names = [...new Set(a.flatMap(s => s.results[q].parts.map(p => p.part)))];
      const per = names.map(part => {
        const did = a.filter(s => { const r = s.results[q], p = r.parts.find(x => x.part === part); if (!p) return false;
          const got = G.score(r).parts.find(x => x.part === part)?.got || 0; return got > 0 || (r.marks || []).some(m => m.part === part && m.kind !== 'ok'); });
        const sc = a.filter(s => s.results[q].parts.some(x => x.part === part)).map(s => { const pp = G.score(s.results[q]).parts.find(x => x.part === part); return pp && pp.max ? pp.got / pp.max * 100 : 0; });
        return { q, part, did: did.length, of: a.length, avg: sc.length ? Math.round(sc.reduce((x, y) => x + y, 0) / sc.length) : 0, n: sc.length };
      });
      // a choice between parts looks like two parts that each only some answered, adding up to about everyone
      const part_ = per.filter(x => x.did < x.of * 0.85);
      if (part_.some((x, i) => part_.slice(i + 1).some(y => x.did + y.did >= x.of * 0.8 && x.did + y.did <= x.of * 1.2))) choiceParts.push({ q, per });
      partRows.push(...per.filter(x => x.n >= Math.min(3, N)));
    }
    const weak = partRows.sort((a, b) => a.avg - b.avg).slice(0, 6);
    // 3. the same step lost by many students
    const lostMap = new Map();
    for (const s of graded) for (const q of qn) { const r = s.results?.[q]; if (!r?.parts) continue;
      for (const p of r.parts) p.steps.forEach((stp, j) => { if (!(+stp.score < +stp.weight)) return;
        const k = `${q}|${p.part}|${j}`, o = lostMap.get(k) || { q, part: p.part, step: stp.name || `שלב ${j + 1}`, n: 0, lost: 0, why: [] };
        o.n++; o.lost += (+stp.weight - +stp.score); if (stp.why && o.why.length < 6 && !o.why.includes(stp.why)) o.why.push(stp.why); lostMap.set(k, o); }); }
    const common = [...lostMap.values()].filter(o => o.n >= 2 && o.n >= N * 0.25).sort((a, b) => b.n - a.n || b.lost - a.lost).slice(0, 8);
    const sumOut = h('div');
    const drawSum = () => {
      const I = ex.insights;
      if (!I) { set(sumOut, h('p', { class: 'small' }, 'Claude יכול לקרוא את כל ההורדות במבחן (בלי השמות ובלי הדפים עצמם) ולכתוב: אילו טעויות חזרו, מה כדאי להגיד לתלמידים, ומה אפשר לשפר להבא. זה מהיר ולוקח מעט מהמנוי.'),
        h('button', { class: 'btn blue', disabled: N < 2, onclick: summarize }, N < 2 ? 'אחרי שיהיו לפחות 2 מבחנים בדוקים' : 'לסכם את המבחן עם Claude')); return; }
      const lessons = (I.lessons || []).join('\n');
      set(sumOut,
        I.common?.length ? h('div', {}, h('h4', {}, 'טעויות שחזרו אצל הרבה תלמידים'), h('ul', {}, I.common.map(c => h('li', {}, c.q ? h('b', {}, `שאלה ${c.q}${c.part ? ', סעיף ' + c.part : ''}: `) : null, c.text, c.count ? h('span', { class: 'small' }, ` (${c.count === 1 ? 'תלמיד אחד' : c.count + ' תלמידים'})`) : null)))) : null,
        I.lessons?.length ? h('div', {}, h('h4', {}, 'מה להגיד לתלמידים על המבחן'), h('ul', {}, I.lessons.map(l => h('li', {}, l))),
          h('button', { class: 'btn sec mini', onclick: () => copyText(`מה כדאי לקחת מהמבחן ${ex.title}:\n` + (I.lessons || []).map(l => '• ' + l).join('\n'), '✓ הועתק. אפשר להדביק בהודעה לתלמידים.', sumOut) }, 'העתקה, לשלוח לתלמידים')) : null,
        I.next?.length ? h('div', {}, h('h4', {}, 'מה אפשר לשפר להבא'), h('ul', {}, I.next.map(l => h('li', {}, l)))) : null,
        h('p', { class: 'small' }, `נכתב ב־${new Date(I.at).toLocaleDateString('he-IL')}, מתוך ${I.n === 1 ? 'מבחן אחד' : I.n + ' מבחנים'}. `, h('button', { class: 'lnk', onclick: summarize }, 'לכתוב שוב'), lessons ? '' : ''));
    };
    async function summarize() {
      if (!A.sample) { toast('אין חיבור ל־Claude בתצוגה הזו.'); return; }
      set(sumOut, h('p', {}, h('span', { class: 'spin' }), ' Claude קורא את ההורדות של כל הכיתה…'));
      const data = {
        exam: ex.title, papers: N,
        questions: choice.map(c => ({ q: c.q, topic: topic(c.q), answeredBy: c.n, average: c.avg })),
        lostPoints: [...lostMap.values()].sort((a, b) => b.n - a.n).slice(0, 40).map(o => ({ q: o.q, part: o.part, step: o.step, students: o.n, avgLost: Math.round(o.lost / o.n * 10) / 10, why: o.why })),
        fixes: graded.flatMap(s => qn.flatMap(q => (s.results?.[q]?.marks || []).filter(m => m.kind === 'deduct' && m.fix).map(m => `${q}${m.part}: ${m.fix}`))).slice(0, 150),
      };
      try {
        const out = await ask(`You help a high-school math teacher in Israel look back at one exam her class took.
Below is what the grading found, for the whole class, with no student names: which questions were chosen, where points were lost, why, and the corrections written on the papers.
Write in Hebrew, short and concrete (topic, kind of mistake), and only from the data:
- "common": up to 6 mistakes that many students made: {"q": question number, "part": part or "", "text": the mistake, "count": how many students};
- "lessons": 3 to 6 short lines to tell the students about this exam (what to remember, what to check next time), addressed to the students, warm and clear;
- "next": 2 to 5 short lines for the teacher: what to practise again in class, or what to change next time.
Answer only JSON: {"common": [...], "lessons": [...], "next": [...]}

EXAM SUMMARY DATA:
${JSON.stringify(data)}`, undefined, undefined, undefined, { job: 'summary', eid });
        const clean = a => (Array.isArray(a) ? a : []).slice(0, 8);
        ex.insights = { common: clean(out.common).map(c => ({ q: c.q ?? '', part: c.part || '', text: String(c.text || ''), count: +c.count || 0 })).filter(c => c.text),
          lessons: clean(out.lessons).map(String).filter(Boolean), next: clean(out.next).map(String).filter(Boolean), at: Date.now(), n: N };
        await patch(path('exams', eid), { insights: ex.insights });
      } catch (e) { console.error(e); set(sumOut, h('div', { class: 'msg err' }, errText(e)), h('button', { class: 'btn sec', onclick: summarize }, 'לנסות שוב')); return; }
      drawSum();
    }
    drawSum();
    set(insightsBox, N ? [
      h('h2', {}, 'סיכום המבחן'),
      h('div', { class: 'cols2' },
        h('div', { class: 'box' }, h('h3', {}, 'אילו שאלות בחרו'),
          h('div', { class: 'topics' }, choice.map(c => h('div', { class: 'topic' }, h('span', { title: [`שאלה ${c.q}`, topic(c.q)].filter(Boolean).join(' · ') }, `שאלה ${c.q}`, topic(c.q) ? h('span', { class: 'small' }, ' · ' + topic(c.q)) : null),
            bar(c.n, N), h('b', {}, `${c.n}`), h('span', { class: 'small' }, c.avg != null ? `ממוצע ${c.avg}%` : 'אף אחד')))),
          h('p', { class: 'small' }, `מתוך ${N} מבחנים שנבדקו. הפס = כמה תלמידים ענו על השאלה.`),
          choiceParts.length ? [h('h4', {}, 'בחירה בין סעיפים'), choiceParts.map(cp => h('p', {}, h('b', {}, `שאלה ${cp.q}: `), cp.per.map(x => `סעיף ${x.part}: ${x.did}`).join(' · ')))] : null),
        h('div', { class: 'box' }, h('h3', {}, 'הסעיפים החלשים'),
          weak.length ? h('div', { class: 'topics' }, weak.map(w => h('div', { class: 'topic' }, h('span', {}, `שאלה ${w.q}, סעיף ${w.part}`), bar(w.avg, 100, w.avg < 60), h('b', {}, w.avg + '%'), h('span', { class: 'small' }, w.n === 1 ? 'תלמיד אחד' : `${w.n} תלמידים`))))
            : h('p', { class: 'small' }, 'עוד אין מספיק מבחנים.'),
          h('p', { class: 'small' }, 'הממוצע בכל סעיף, מכל מי שענה עליו. החלשים למעלה. פס אדום = ממוצע מתחת ל־60%.'))),
      common.length ? h('div', { class: 'box', style: 'margin-top:16px' }, h('h3', {}, 'איפה הרבה תלמידים איבדו נקודות'),
        h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, h('th', {}, 'שאלה'), h('th', {}, 'שלב'), h('th', {}, 'תלמידים'), h('th', {}, 'הורדה ממוצעת'))),
          h('tbody', {}, common.map(o => h('tr', {}, h('td', {}, `${o.q}${o.part ? ' · ' + o.part : ''}`), h('td', { 'data-l': 'שלב' }, o.step, o.why[0] ? h('div', { class: 'small' }, o.why[0].length > 120 ? o.why[0].slice(0, 117) + '…' : o.why[0]) : null),
            h('td', { 'data-l': 'תלמידים' }, `${o.n} מתוך ${N}`), h('td', { 'data-l': 'הורדה ממוצעת', class: 'ltr' }, `−${fmt(Math.round(o.lost / o.n * 10) / 10)}%`)))))) : null,
      h('div', { class: 'box', style: 'margin-top:16px' }, h('h3', {}, 'טעויות נפוצות, לקחים לתלמידים ומה לשפר'), sumOut),
    ] : null);
  }
  if (!main.isConnected) return;
  outlet.classList.add('wide'); leaveWide = true;     // the whole width of the screen, so more of the class fits
  set(main,
    h('div', { class: 'crumbs' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' ‹ ', h('a', { href: '#exam-' + eid }, ex.title), ' ‹ טבלת ציונים'),
    h('div', { class: 'top' }, h('div', {}, h('h1', {}, 'טבלת ציונים וסיכום'),
      h('p', { class: 'lead' }, 'הציון מעוגל כלפי מעלה. לחיצה על שם פותחת את המבחן לעריכה. בחרי את הסדר שבו התלמידים מופיעים במשוב, כדי שההדבקה תתאים.')),
      h('a', { class: 'btn sec', href: '#exam-' + eid }, '← לעמוד המבחן (עריכה, תלמידים)')),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'סדר התלמידים' }, h('span', {}, 'סדר: '),
      h('button', { class: byHome ? '' : 'on', 'aria-pressed': String(!byHome), onclick: () => setOrder('abc') }, 'כל הקבוצה לפי א״ב'),
      h('button', { class: byHome ? 'on' : '', 'aria-pressed': String(byHome), onclick: () => setOrder('home') }, 'לפי כיתת אם, ובתוכה א״ב')),
    byHome && st.some(s => !home(s)) ? h('p', { class: 'small' }, 'לחלק מהתלמידים לא רשומה כיתת אם, והם בסוף. אפשר להוסיף אותה ב„התלמידים שלי”.') : null,
    notAll ? h('div', { class: 'msg warn' }, 'יש מבחנים שעוד לא אישרת. הציון שלהם עלול להשתנות.') : null,
    h('div', { class: 'box scroll gtab', style: 'margin-top:20px' }, h('table', { class: 'stack' },
      h('thead', {}, h('tr', {}, h('th', {}, 'שם'), byHome ? h('th', {}, 'כיתת אם') : null, qn.map(q => h('th', {}, 'שאלה ' + q)), h('th', {}, 'ציון'), h('th', {}, 'מצב'))),
      h('tbody', {}, st.map(s => h('tr', {},
        h('td', {}, h('a', { href: `#paper-${eid}-${s.id}`, title: 'לפתוח את המבחן לעריכה' }, s.name)), byHome ? h('td', { 'data-l': 'כיתת אם' }, home(s)) : null,
        qn.map(q => h('td', { class: 'ltr' }, s.results?.[q]?.parts ? fmt(G.score(s.results[q]).pct) + '%' : '')),
        h('td', {}, h('b', {}, g(s) ?? '')), h('td', {}, (ST[s.status] || ST.new)[1], paperFlags(s, ex).map(t => h('div', { class: 'small warnc' }, '⚠ ' + t)))))),
      avgRow())),
    h('p', { class: 'small' }, `הממוצע מחושב מ־${graded.length} מבחנים שנבדקו${graded.length < st.length ? ` (מתוך ${st.length})` : ''}, לפי הציונים המעוגלים.`),
    h('div', { class: 'row', style: 'margin-top:20px' },
      h('button', { class: 'btn', onclick: () => copy(st.map(s => g(s) ?? '').join('\n'), 'הציונים') }, 'העתקת עמודת הציונים'),
      h('button', { class: 'btn sec', onclick: () => copy(st.map(s => `${s.name}\t${g(s) ?? ''}`).join('\n'), 'השמות והציונים') }, 'העתקת שמות וציונים'),
      h('button', { class: 'btn sec', onclick: exportTable }, 'ייצוא הטבלה לאקסל'),
      zipBtn),
    h('p', { class: 'small' }, `במשוב: פותחים את הזנת הציונים של המבחן, לוחצים על התא של התלמיד הראשון ומדביקים (${KEY}V). כדאי לוודא שהסדר זהה.`),
    out, insightsBox);
}

/* ------------------------------------------------------------ students (people) across exams */
// A person is one student of hers. An exam paper points to its person by pid.
// The level (units) belongs to the person and can change during the year; each exam keeps its own level.
const unitsText = u => u ? `${u} יח׳` : '';
function unitsSelect(id, value) {
  return h('select', { id }, h('option', { value: '' }, 'לבחור…'), ['5', '4', '3'].map(u => h('option', { value: u, selected: u === String(value) }, unitsText(u))));
}
const norm = t => (t || '').replace(/\.(pdf|jpe?g|png)$/i, '').replace(/[_\-.,()]+/g, ' ').replace(/["'״׳`]/g, '').replace(/\s+/g, ' ').trim();
const niceName = file => norm(file) || 'תלמיד';
const toks = t => norm(t).split(' ').filter(w => w && !/\d/.test(w));
const unitsOf = (people, pid) => people.find(p => p.id === pid)?.units || '';
function nameScore(file, p) {
  if (norm(file) === norm(p.name)) return 1;
  const f = toks(file), n = toks(p.name);
  if (!n.length || !f.length) return 0;
  const hit = n.filter(w => f.includes(w)).length, extra = f.filter(w => !n.includes(w)).length;
  if (hit === n.length) return extra ? 0.85 : 0.9 + n.length / 100;   // more words in the file than in the name: ask her first
  if (extra) return hit ? 0.3 : 0;      // the same first name with another last name is another student (her report)
  return hit / Math.max(n.length, f.length);
}
const rankPeople = (file, people) => [...people].sort((a, b) => nameScore(file, b) - nameScore(file, a) || (a.active === false) - (b.active === false) || a.name.localeCompare(b.name, 'he'));
function matchPerson(file, people) {
  const sc = people.map(p => [p, nameScore(file, p)]).filter(x => x[1] >= 0.5).sort((a, b) => b[1] - a[1]);
  if (!sc.length) return null;
  const tie = sc[1] && sc[1][1] === sc[0][1];
  return { p: sc[0][0], sure: sc[0][1] >= 0.9 && !tie };
}
// a file's pages as stored images; say(i, n) reports progress
async function scanPages(f, say) {
  const pages = [];
  const keep = async c => {
    const blob = await G.jpeg(c, 4.2e6, 0.72);
    const a = await A.assets.upload(blob);
    A.urls.set(a.id, URL.createObjectURL(blob));
    pages.push({ asset: a.id, w: c.width, h: c.height, rotate: 0 });
  };
  if (/pdf/i.test(f.type) || /\.pdf$/i.test(f.name)) await G.pdfEach(f, async (c, i, n) => { say?.(i, n); await keep(c); });
  else { say?.(1); await keep(await G.imagePage(f)); }
  return pages;
}
// a new scan for a paper that is already here: same student and place in the list, graded again from the start
async function replaceScan(sp, old, f, say) {
  const pages = await scanPages(f, say);
  const { id, name, pid, order, created } = old;
  await put(sp, { id, name, pid: pid || '', order, created, replaced: Date.now(), status: 'new', pages, results: {} });
  if (A.assets) for (const p of old.pages || []) await A.assets.delete(p.asset).catch(soft());
}
async function newPerson(d) {
  const id = newId();
  await put(path('people', id), { id, name: d.name, units: d.units || '', homeroom: d.homeroom || '', notes: '', active: true, created: Date.now(), unitsLog: d.units ? [{ units: d.units, date: today() }] : [] });
  return id;
}
// papers from before profiles existed: give each one its person, by exact name, or a new person
let synced = 0;
/* One name for a student: the person's. A paper whose name says otherwise was renamed before renaming moved it
 * (the old way kept it in the old profile). Clear cases are fixed here, by the same rule as a rename now:
 * another person has that name → the paper goes there; the paper is the person's only one → the person is renamed.
 * Anything else is hers to decide: A.nameCheck lists it on the students screen. */
async function syncPeople(force) {
  if (!force && Date.now() - synced < 15000) return;
  synced = Date.now();
  const people = await list(path('people')).catch(soft([]));
  const byName = new Map(people.map(p => [norm(p.name), p])), byId = new Map(people.map(p => [p.id, p]));
  const papers = [];
  for (const ex of await examList().catch(soft([])))
    for (const s of await list(path('exams', ex.id, 'students')).catch(soft([]))) papers.push({ ex, s, sp: path('exams', ex.id, 'students', s.id) });
  for (const x of papers) {
    if (x.s.pid && byId.has(x.s.pid)) continue;
    let p = byName.get(norm(x.s.name));
    if (!p) { const id = await newPerson({ name: x.s.name, units: x.ex.units || '' }); p = { id, name: x.s.name }; byName.set(norm(x.s.name), p); byId.set(id, p); }
    x.s.pid = p.id; await patch(x.sp, { pid: p.id });
  }
  const check = [];
  for (const x of papers) {
    const p = byId.get(x.s.pid); if (!p || norm(p.name) === norm(x.s.name)) continue;
    const other = byName.get(norm(x.s.name));
    const rest = papers.filter(y => y !== x && y.s.pid === p.id);
    if (other && other.id !== p.id) { x.s.pid = other.id; await patch(x.sp, { pid: other.id }); }
    else if (!rest.length) { byName.delete(norm(p.name)); p.name = x.s.name; byName.set(norm(p.name), p); await patch(path('people', p.id), { name: p.name }); }
    else if (rest.every(y => norm(y.s.name) === norm(x.s.name))) { p.name = x.s.name; await patch(path('people', p.id), { name: p.name }); }   // all its papers agree on the new name
    else check.push({ eid: x.ex.id, exam: x.ex.title, sid: x.s.id, name: x.s.name, pid: p.id, pname: p.name });
  }
  A.nameCheck = check;
}
// every paper of one person, newest first, with what is needed to show it
async function papersOf(pid) {
  const out = [];
  for (const ex of await examList().catch(soft([]))) {
    for (const s of await list(path('exams', ex.id, 'students')).catch(soft([]))) {
      if (s.pid !== pid) continue;
      const done = s.status === 'review' || s.status === 'approved';
      const gr = done ? G.grade(s.results, s, ex) : null;
      const qs = Object.values(s.results || {}).filter(r => r?.parts).sort((a, b) => a.q - b.q)
        .map(r => ({ q: r.q, pct: G.score(r).pct, topic: (ex.understanding?.questions || []).find(x => String(x.q) === String(r.q))?.topic || '', r }));
      out.push({ ex, s, done, grade: gr?.round ?? null, qs });
    }
  }
  return out.sort((a, b) => (b.ex.date || '').localeCompare(a.ex.date || '') || (b.ex.created || 0) - (a.ex.created || 0));
}

/* a paper whose name is not its profile's, and it is not clear which is right */
function nameChecks() {
  const xs = A.nameCheck || []; if (!xs.length) return null;
  return h('div', { class: 'msg warn', style: 'margin:14px 0' }, h('p', {}, h('b', {}, xs.length === 1 ? 'מבחן אחד רשום בשם אחר מהפרופיל שלו:' : `${xs.length} מבחנים רשומים בשם אחר מהפרופיל שלהם:`)),
    xs.map(x => h('div', { class: 'row', style: 'margin:6px 0;gap:8px' },
      h('span', {}, `במבחן „${x.exam}” כתוב `, h('b', {}, x.name), ', והוא בפרופיל של ', h('a', { href: '#student-' + x.pid }, x.pname), '.'),
      h('button', { class: 'opt', onclick: async () => { const id = await newPerson({ name: x.name }); await patch(path('exams', x.eid, 'students', x.sid), { pid: id }); toast(`✓ נפתח פרופיל חדש: ${x.name}`); synced = 0; route(); } }, `אלה שני תלמידים: פרופיל חדש ל${x.name}`),
      h('button', { class: 'opt', onclick: async () => { await patch(path('exams', x.eid, 'students', x.sid), { name: x.pname }); toast(`✓ המבחן נקרא עכשיו ${x.pname}`); synced = 0; route(); } }, `זה אותו תלמיד: לקרוא למבחן ${x.pname}`))));
}
/* ------------------------------------------------------------ screen: my students */
async function vStudents(tab) {
  const main = VIEW;
  await syncPeople(true);
  const people = (await list(path('people'))).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const counts = new Map();
  for (const ex of await examList().catch(soft([])))
    for (const s of await list(path('exams', ex.id, 'students')).catch(soft([]))) if (s.pid) counts.set(s.pid, (counts.get(s.pid) || 0) + 1);
  const away = tab === 'away';
  const shown = people.filter(p => (p.active === false) === away);
  const levels = [...new Set(people.filter(p => p.active !== false).map(p => p.units).filter(Boolean))].sort().reverse();
  const msg = h('div', { class: 'msg' });
  const name = h('input', { id: 'pName', placeholder: 'שם פרטי ושם משפחה' });
  const units = unitsSelect('pUnits', A.lastUnits || levels[0] || '');
  const home = h('input', { id: 'pHome', placeholder: 'למשל: יא3' });
  const add = async () => {
    const n = name.value.trim(); if (!n) { name.focus(); return; }
    if (people.some(p => norm(p.name) === norm(n))) { msg.className = 'msg warn'; set(msg, 'יש כבר תלמיד בשם הזה ברשימה.'); return; }
    await newPerson({ name: n, units: units.value, homeroom: home.value.trim() }); toast('✓ נוסף לרשימה'); route();
  };
  const many = h('textarea', { rows: 5, placeholder: 'שם בכל שורה. אפשר להדביק עמודת שמות ממשוב.' });
  const addMany = async () => {
    const names = many.value.split('\n').map(l => l.split('\t')[0].trim()).filter(Boolean);
    let n = 0; const have = new Set(people.map(p => norm(p.name)));
    for (const x of names) if (!have.has(norm(x))) { await newPerson({ name: x, units: units.value }); have.add(norm(x)); n++; }
    const dup = names.length - n;
    toast(`✓ ${n === 1 ? 'נוסף תלמיד אחד' : `נוספו ${n} תלמידים`}${dup ? ` (${dup === 1 ? 'אחד כבר היה' : dup + ' כבר היו'} ברשימה)` : ''}`); route();
  };
  const row = p => h('tr', {},
    h('td', {}, h('a', { href: '#student-' + p.id }, p.name)),
    h('td', { 'data-l': 'רמה' }, unitsText(p.units) || h('span', { class: 'muted' }, 'לא נבחר')),
    h('td', { 'data-l': 'כיתת אם' }, p.homeroom || ''),
    h('td', { 'data-l': 'מבחנים' }, String(counts.get(p.id) || 0)));
  const groups = away ? [['', shown]] : [...levels.map(u => [u, shown.filter(p => p.units === u)]), ['', shown.filter(p => !p.units)]].filter(g => g[1].length);
  set(main,
    h('div', { class: 'top' }, h('div', {}, h('h1', {}, 'התלמידים שלי'),
      h('p', { class: 'lead' }, 'כל תלמיד מופיע כאן פעם אחת, עם כל המבחנים שלו. תלמיד חדש נוסף לבד כשמעלים מבחן שלו, ואפשר גם להוסיף ידנית.'))),
    nameChecks(),
    h('div', { class: 'seg', role: 'tablist' },
      h('a', { class: away ? '' : 'on', href: '#students' }, `בקבוצה שלי (${people.filter(p => p.active !== false).length})`),
      h('a', { class: away ? 'on' : '', href: '#students-away' }, `יצאו מהקבוצה (${people.filter(p => p.active === false).length})`)),
    shown.length ? groups.map(([u, ps]) => h('div', { class: 'box scroll', style: 'margin-top:16px' },
      groups.length > 1 || u ? h('h3', {}, u ? `${unitsText(u)} · ${ps.length}` : `בלי רמה · ${ps.length}`) : null,
      h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, h('th', {}, 'שם'), h('th', {}, 'רמה'), h('th', {}, 'כיתת אם'), h('th', {}, 'מבחנים'))), h('tbody', {}, ps.map(row)))))
      : h('div', { class: 'box', style: 'text-align:center;margin-top:16px' }, emptyArt(), h('p', { class: 'lead' }, away ? 'אין כאן אף אחד. תלמיד שעבר לקבוצה אחרת יופיע כאן, עם המבחנים שכבר בדקת.' : 'עוד אין תלמידים. הם נוספים לבד כשמעלים מבחנים, או כאן למטה.')),
    away ? null : h('details', { class: 'box addp', style: 'margin-top:20px' }, h('summary', {}, '+ הוספת תלמידים'),
      h('div', { class: 'row', style: 'margin-top:14px;gap:14px' },
        h('div', { class: 'field' }, h('label', { for: 'pName' }, 'שם'), name),
        h('div', { class: 'field' }, h('label', { for: 'pUnits' }, 'רמה'), units),
        h('div', { class: 'field' }, h('label', { for: 'pHome' }, 'כיתת אם (לא חובה)'), home),
        h('button', { class: 'btn', onclick: add }, 'הוספה')),
      h('p', { class: 'small', style: 'margin-top:16px' }, 'או כמה ביחד, כולם באותה רמה:'), many,
      h('div', { class: 'row' }, h('button', { class: 'btn sec', onclick: addMany }, 'להוסיף את כל השמות'))),
    msg);
}

/* ------------------------------------------------------------ screen: one student */
async function vStudent(pid) {
  const main = VIEW;
  const pp = path('people', pid);
  const p = await getDoc(pp);
  if (!p) return go('students');
  const papers = await papersOf(pid);
  const done = papers.filter(x => x.done);
  const save = d => { Object.assign(p, d); return patch(pp, d); };

  const nameIn = h('input', { value: p.name, class: 'namein', 'aria-label': 'שם התלמיד', onchange: async e => {
    const n = e.target.value.trim(); if (!n || n === p.name) return;
    const other = (await list(path('people')).catch(soft([]))).find(o => o.id !== pid && norm(o.name) === norm(n));
    if (other) {   // the same student twice: offer to join them (her report)
      e.target.closest('.top').after(h('div', { class: 'msg ask' },
        `כבר יש ברשימה תלמיד בשם ${other.name}. אם זה אותו תלמיד, אפשר לאחד: כל המבחנים יעברו לפרופיל שלו, והפרופיל הזה יימחק.`,
        h('div', { class: 'row', style: 'margin-top:10px' },
          h('button', { class: 'btn', onclick: async ev => {
            ev.target.disabled = true;
            for (const x of papers) await patch(path('exams', x.ex.id, 'students', x.s.id), { name: other.name, pid: other.id });
            if (p.notes && !(other.notes || '').includes(p.notes)) await patch(path('people', other.id), { notes: [other.notes, p.notes].filter(Boolean).join('\n') });
            await del(pp); toast('✓ הפרופילים אוחדו'); go('student-' + other.id);
          } }, 'לאחד לתלמיד אחד'),
          h('button', { class: 'lnk', onclick: ev => { e.target.value = p.name; ev.target.closest('.ask').remove(); } }, 'לא, אלה שני תלמידים שונים'))));
      return;
    }
    await save({ name: n });
    for (const x of papers) await patch(path('exams', x.ex.id, 'students', x.s.id), { name: n });
    toast('✓ השם עודכן, גם בכל המבחנים שלו');
  } });
  const units = unitsSelect('sUnits', p.units);
  units.onchange = async () => {
    if (units.value === (p.units || '')) return;
    const log = [...(p.unitsLog || []), { units: units.value, date: today() }];
    await save({ units: units.value, unitsLog: log }); toast(`✓ מעכשיו ${unitsText(units.value)}. המבחנים הקודמים לא משתנים.`); route();
  };
  const home = h('input', { id: 'sHome', value: p.homeroom || '', placeholder: 'למשל: יא3', onchange: e => save({ homeroom: e.target.value.trim() }).then(() => toast('✓ נשמר')) });
  let nt; const notes = h('textarea', { id: 'sNotes', rows: 4, placeholder: 'למשל: הארכת זמן, הקראה, מה לשים לב אליו', oninput: e => { clearTimeout(nt); nt = setTimeout(() => save({ notes: e.target.value }), 600); } }, p.notes || '');

  // per topic, over all checked exams
  const topics = new Map();
  for (const x of done) for (const q of x.qs) { const k = q.topic || `שאלה ${q.q}`; const t = topics.get(k) || []; t.push(q.pct); topics.set(k, t); }
  const avg = xs => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
  const tlist = [...topics].map(([k, xs]) => [k, avg(xs), xs.length]).sort((a, b) => a[1] - b[1]);
  const grades = done.filter(x => x.grade != null).map(x => x.grade);
  const trend = grades.length >= 2 ? grades[0] - grades[1] : null;

  const dl = async (x, btn) => {
    btn.disabled = true; btn.textContent = 'מכין…';
    try { await saveFile(`${p.name} - ${x.ex.title}.pdf`, new Blob([await paperPdf(x.ex, x.s)], { type: 'application/pdf' })); }
    catch (e) { console.error(e); toast('לא הצלחתי להכין את הקובץ.'); }
    btn.disabled = false; btn.textContent = 'הורדה';
  };
  const examRows = papers.map(x => h('tr', {},
    h('td', {}, h('a', { href: `#paper-${x.ex.id}-${x.s.id}` }, x.ex.title), h('div', { class: 'small' }, [heDate(x.ex.date), unitsText(x.ex.units)].filter(Boolean).join(' · '))),
    h('td', { 'data-l': 'שאלות' }, h('div', { class: 'qs' }, x.qs.map(q => h('span', { class: 'qchip' + (q.pct < 60 ? ' low' : ''), title: q.topic }, `ש׳${q.q}: ${fmt(q.pct)}%`)))),
    h('td', { 'data-l': 'ציון' }, h('b', {}, x.grade ?? '')),
    h('td', { 'data-l': 'מצב' }, (ST[x.s.status] || ST.new)[1]),
    h('td', {}, x.s.status === 'approved' ? h('button', { class: 'btn sec mini', onclick: e => dl(x, e.currentTarget) }, 'הורדה') : '', paperFix(x))));
  // a paper that is not his (her report): move it to the right student, or delete it
  function paperFix(x) {
    const sp2 = path('exams', x.ex.id, 'students', x.s.id), box = h('div', { class: 'pfix' });
    const pick = async () => {
      const people = (await list(path('people')).catch(soft([]))).filter(o => o.id !== pid).sort((a, b) => a.name.localeCompare(b.name, 'he'));
      const sel = h('select', { 'aria-label': 'לאיזה תלמיד להעביר' }, h('option', { value: '' }, 'לבחור תלמיד…'), h('option', { value: 'new' }, 'תלמיד חדש…'), people.map(o => h('option', { value: o.id }, o.name)));
      const nm = h('input', { placeholder: 'שם התלמיד', 'aria-label': 'שם התלמיד החדש', hidden: true });
      sel.onchange = () => { nm.hidden = sel.value !== 'new'; if (!nm.hidden) nm.focus(); };
      set(box, sel, nm, h('div', { class: 'row' },
        h('button', { class: 'btn mini', onclick: async e => {
          let to = sel.value, name = people.find(o => o.id === to)?.name;
          if (to === 'new') { name = nm.value.trim(); if (!name) return nm.focus(); to = await newPerson({ name, units: x.ex.units || '' }); }
          if (!to) return sel.focus();
          e.target.disabled = true; await patch(sp2, { pid: to, name }); toast(`✓ המבחן הועבר ל־${name}`); route();
        } }, 'להעביר'),
        h('button', { class: 'lnk', onclick: () => set(box, open()) }, 'ביטול')));
    };
    const open = () => h('details', { class: 'more' }, h('summary', { class: 'small' }, 'זה לא המבחן שלו?'),
      h('div', { class: 'row', style: 'margin-top:6px' },
        h('button', { class: 'btn sec mini', onclick: pick }, 'להעביר לתלמיד אחר'),
        sure('מחיקת המבחן', async () => { await trashPaper(x.ex.id, x.s); toast('המבחן נמחק. אפשר להחזיר אותו מדף המבחן עד 30 יום.'); route(); }, 'btn sec mini')));
    set(box, open()); return box;
  }

  // what keeps going wrong: Claude sums up the deductions (text only, no pages)
  const sumBox = h('div');
  const drawSum = () => set(sumBox, p.summary?.lines?.length
    ? [h('ul', {}, p.summary.lines.map(l => h('li', {}, l))), h('p', { class: 'small' }, `נכתב ב־${new Date(p.summary.at).toLocaleDateString('he-IL')}, מתוך ${p.summary.n === 1 ? 'מבחן אחד' : p.summary.n + ' מבחנים'}. `, h('button', { class: 'lnk', onclick: summarize }, 'לכתוב שוב'))]
    : done.length ? [h('p', { class: 'small' }, 'Claude יכול לעבור על כל ההורדות של התלמיד ולכתוב מה חוזר אצלו. זה מהיר ולא שולח את הדפים עצמם.'), h('button', { class: 'btn sec', onclick: summarize }, 'מה חוזר אצלו?')]
    : h('p', { class: 'small' }, 'אחרי שיהיה לו מבחן בדוק, אפשר יהיה לבקש כאן סיכום של הטעויות שחוזרות.'));
  async function summarize(e) {
    if (!A.sample) { toast('אין חיבור ל־Claude בתצוגה הזו.'); return; }
    const b = e?.currentTarget; if (b) b.disabled = true;
    set(sumBox, h('p', {}, h('span', { class: 'spin' }), ' Claude קורא את ההורדות…'));
    const items = done.slice(0, 12).map(x => ({ exam: x.ex.title, date: x.ex.date, grade: x.grade,
      questions: x.qs.map(q => ({ q: q.q, topic: q.topic, pct: q.pct,
        lost: (q.r.parts || []).flatMap(pt => (pt.steps || []).filter(st => st.score < st.weight).map(st => `${pt.part}: ${st.why || st.name || ''}`)).slice(0, 8) })) }));
    try {
      const out = await ask(`You help a high-school math teacher in Israel. Below are the graded exams of a single student (newest first), with where points were lost.
Write 3 to 6 short lines in Hebrew, for the teacher, about what keeps going wrong for this student: recurring mistake types and weak topics, and one line on what improved if anything did.
Be concrete (topic and kind of mistake). No names. Do not invent anything not in the data.
Answer only JSON: {"lines": ["..."]}

DATA:
${JSON.stringify(items)}`, undefined, undefined, undefined, { job: 'student', eid: null });
      const lines = (out?.lines || []).map(String).filter(Boolean).slice(0, 8);
      await save({ summary: { lines, at: Date.now(), n: items.length } });
    } catch (err) { console.error(err); set(sumBox, h('div', { class: 'msg err' }, errText(err))); return; }
    drawSum();
  }
  drawSum();

  const log = (p.unitsLog || []).filter(x => x.units);
  set(main,
    h('div', { class: 'crumbs' }, h('a', { href: '#students' }, 'התלמידים שלי'), ' ‹ ', p.name),
    h('div', { class: 'top' }, nameIn, p.active === false ? h('span', { class: 'tag' }, 'לא בקבוצה') : null),
    h('div', { class: 'stats' },
      h('div', {}, h('b', {}, grades.length ? avg(grades) : '–'), h('span', {}, 'ממוצע')),
      h('div', {}, h('b', {}, grades[0] ?? '–'), h('span', {}, 'במבחן האחרון')),
      h('div', {}, h('b', { class: trend == null ? '' : trend >= 0 ? 'up' : 'down' }, trend == null ? '–' : (trend > 0 ? '▲ ' : trend < 0 ? '▼ ' : '') + Math.abs(trend)), h('span', {}, 'לעומת המבחן הקודם')),
      h('div', {}, h('b', {}, String(papers.length)), h('span', {}, 'מבחנים'))),
    h('div', { class: 'cols2' },
      h('div', {},
        h('div', { class: 'box scroll' }, h('h3', {}, 'המבחנים שלו'),
          papers.length ? h('table', { class: 'stack' }, h('thead', {}, h('tr', {}, h('th', {}, 'מבחן'), h('th', {}, 'שאלות'), h('th', {}, 'ציון'), h('th', {}, 'מצב'), h('th', {}, ''))), h('tbody', {}, examRows))
            : h('p', { class: 'small' }, 'עוד אין מבחנים. כשמעלים מבחן בשם שלו, הוא מופיע כאן.')),
        h('div', { class: 'box', style: 'margin-top:16px' }, h('h3', {}, 'מה חוזר אצלו'), sumBox),
        tlist.length ? h('div', { class: 'box', style: 'margin-top:16px' }, h('h3', {}, 'לפי נושא'),
          h('div', { class: 'topics' }, tlist.map(([k, v, n]) => h('div', { class: 'topic' },
            h('span', {}, k), h('div', { class: 'tbar' }, h('i', { style: `width:${Math.max(3, v)}%`, class: v < 60 ? 'low' : '' })), h('b', {}, v + '%'), h('span', { class: 'small' }, n === 1 ? 'פעם אחת' : `${n} פעמים`)))),
          h('p', { class: 'small' }, 'הממוצע בכל נושא, מכל המבחנים הבדוקים. החלשים למעלה.')) : null),
      h('div', {},
        h('div', { class: 'box' }, h('h3', {}, 'פרטים'),
          h('div', { class: 'field' }, h('label', { for: 'sUnits' }, 'רמה עכשיו'), units),
          log.length > 1 ? h('p', { class: 'small' }, 'היסטוריה: ' + log.map(x => `${unitsText(x.units)} מ־${heDate(x.date)}`).join(' ← ')) : null,
          h('div', { class: 'field' }, h('label', { for: 'sHome' }, 'כיתת אם'), home),
          h('div', { class: 'field' }, h('label', { for: 'sNotes' }, 'הערות שלי'), notes),
          h('p', { class: 'small' }, 'ההערות נשמרות לבד, ולא מגיעות לתלמיד או ל־Claude.')),
        h('div', { class: 'box', style: 'margin-top:16px' },
          p.active === false
            ? [h('p', { class: 'small' }, 'התלמיד לא מופיע ברשימת הקבוצה. המבחנים שלו נשמרו.'), h('button', { class: 'btn sec', onclick: async () => { await save({ active: true }); route(); } }, 'החזרה לקבוצה')]
            : [h('p', { class: 'small' }, 'עבר לקבוצה אחרת, או עזב? המבחנים שכבר בדקת נשמרים.'), h('button', { class: 'btn sec', onclick: async () => { await save({ active: false }); toast('✓ הועבר ל„יצאו מהקבוצה”'); route(); } }, 'יצא מהקבוצה')],
          papers.length ? null : h('div', { style: 'margin-top:14px' }, sure('מחיקה מהרשימה', async () => { await del(pp); go('students'); }))))));
}
