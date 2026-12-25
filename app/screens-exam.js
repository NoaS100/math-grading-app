/* בודקת: screens: my exams, a new exam, what Claude understood of the rubric. */
'use strict';
/* ------------------------------------------------------------ screen: my exams */
async function vExams() {
  const main = VIEW;
  const everything = (await list(path('exams'))).sort((a, b) => (b.created || 0) - (a.created || 0));
  for (const e of everything.filter(e => e.deleted && trashOld(e.deleted))) await purgeExam(e.id).catch(soft());
  const exams = everything.filter(e => !e.deleted), gone = everything.filter(e => e.deleted && !trashOld(e.deleted));
  const counts = await Promise.all(exams.map(e => list(path('exams', e.id, 'students')).catch(soft([]))));
  const cards = exams.map((e, i) => {
    const st = counts[i], wait = st.filter(s => s.status === 'review').length, ok = st.filter(s => s.status === 'approved').length;
    const [cls, text, btn, to] = e.status !== 'ready' ? ['s-draft', 'צריך לאשר איך Claude הבין את המחוון', 'להמשיך', 'setup-' + e.id]
      : !st.length ? ['s-draft', 'עוד לא הועלו מבחנים', 'להעלות מבחנים', 'exam-' + e.id]
      : wait ? ['s-wait', `${wait} מבחנים מחכים לך`, 'לעבור על המבחנים', 'exam-' + e.id]
      : ok === st.length ? ['s-done', 'כל המבחנים אושרו', 'לפתוח את המבחן', 'exam-' + e.id]
      : ['s-wait', `${ok} מתוך ${st.length} אושרו`, 'להמשיך', 'exam-' + e.id];
    return h('div', { class: 'exam ' + cls },
      h('h3', {}, e.title || 'מבחן'), h('div', { class: 'meta' }, [/\d\s*יח/.test(e.cls || '') ? '' : unitsText(e.units), e.cls, heDate(e.date), st.length ? `${st.length} תלמידים` : ''].filter(Boolean).join(' · ')),
      h('div', { class: 'status' }, h('span', { class: 'dot' }), text),
      h('a', { class: 'btn', href: '#' + to }, btn));
  });
  const waitAll = counts.reduce((n, st) => n + st.filter(s => s.status === 'review').length, 0);
  const binBox = !gone.length ? null : h('details', { class: 'more', style: 'margin-top:28px' },
    h('summary', { class: 'small' }, `מבחנים שנמחקו (${gone.length}): אפשר להחזיר עד 30 יום`),
    h('div', { class: 'slist', style: 'margin-top:8px' }, gone.map(e => h('div', { class: 'srow binrow' },
      h('span', { class: 'nm' }, e.title || 'מבחן'), h('span', { class: 'nt' }, 'נמחק ב־' + new Date(e.deleted).toLocaleDateString('he-IL')),
      h('button', { class: 'btn sec mini', onclick: async ev => { ev.target.disabled = true; await patch(path('exams', e.id), { deleted: null }); toast('✓ המבחן חזר'); route(); } }, 'להחזיר')))));
  set(main,
    h('div', { class: 'top' },
      h('div', {}, h('p', { class: 'hello' }, hello()[0] + ' ', h('span', { class: 'wave' }, hello()[1])), h('h1', {}, 'המבחנים שלך'),
        h('p', { class: 'lead' }, waitAll ? `היום מחכים לך ${waitAll === 1 ? 'מבחן אחד' : waitAll + ' מבחנים'} לאישור. הכרטיס של המבחן מראה איפה.` : 'כל מבחן אומר לך מה השלב הבא. לחצי על הכפתור בכרטיס.')),
      h('a', { class: 'btn', href: '#new' }, '+ מבחן חדש')),
    cards.length ? h('div', { class: 'cards' }, cards)
      : h('div', { class: 'box', style: 'text-align:center' }, emptyArt(), h('h2', {}, 'עוד אין כאן מבחנים'), h('p', { class: 'lead' }, 'מתחילים ב„מבחן חדש”: מעלים את המחוון, Claude קורא אותו ומסביר איך הבין, ואחר כך מעלים את המבחנים הסרוקים.')),
    binBox, h('p', { class: 'small' }, h('span', { id: 'store' }), h('a', { href: '#usage', class: 'mutelnk' }, 'כמה עבד Claude')));
  newsCard(exams, counts);
  oldMathRules();
  if (A.assets) A.assets.list().then(r => { const mb = (r?.usage?.bytes ?? r?.usage?.usedBytes); if (mb != null && $('store')) $('store').textContent = `נפח תמונות שמור: ${Math.round(mb / 1048576)} MB · `; }).catch(soft());
}

/* What changed in the update of 20.12, said once on the home screen: the new rules on the page, and the papers she
 * checked before it that got marks for points lost with none (their grades did not change). */
const NEWS = 'v2612b';
async function newsCard(exams, counts) {
  const main = VIEW;
  const ui = await getDoc(path('settings', 'ui')).catch(soft(null));
  // "אחר כך": not again in this visit, also when she goes back to "המבחנים שלי" (her report: it came back every time)
  let later = null; try { later = sessionStorage.getItem('bodeket-news-later'); } catch (e) { /* private mode */ }
  if (ui?.news === NEWS || later === NEWS || !main.isConnected || !main.querySelector('.top')) return;
  const fixed = exams.flatMap((e, i) => counts[i].filter(s => s.fixedOld && (s.status === 'review' || s.status === 'approved')).map(s => ({ e, s })));
  const done = async () => { box.remove(); const u = (await getDoc(path('settings', 'ui')).catch(soft(null))) || {}; await put(path('settings', 'ui'), { ...u, news: NEWS }); };
  const box = h('div', { class: 'box news' },
    h('h2', {}, 'מה חדש בבודקת'),
    h('ul', { class: 'newsl' },
      h('li', {}, h('b', {}, 'כל נקודה שירדה מסומנת על הדף במספר'), ' (①, ②…), ובשוליים, ליד המספר, כתוב למה. אין יותר הורדה בלי סימון.'),
      h('li', {}, h('b', {}, 'סימון במסגרת כתומה מקווקוות'), ' בודקת הוסיפה לבד, כי ירדו שם נקודות בלי סימון. גררי אותו למקום הנכון, או לחצי עליו ו„הוא במקום הנכון”.'),
      h('li', {}, h('b', {}, 'אי אפשר לאשר מבחן עם הורדה בלי הסבר.'), ' כפתור האישור לוקח אותך ישר אליה.'),
      h('li', {}, h('b', {}, 'Claude בודק שני מבחנים קדימה'), ' בזמן שאת עוברת על מבחן, ולומד מהתיקונים שלך במבחנים שכבר ראית.'),
      h('li', {}, h('b', {}, 'משהו לא נכון בשאלה?'), ' כותבים ל־Claude בשדה אחד מתחת לשאלה, ובוחרים אם זה חל על כל המבחנים, רק על המבחן הזה או רק על התלמיד הזה.'),
      h('li', {}, h('b', {}, 'מחקת בטעות?'), ' מבחן שנמחק אפשר להחזיר עד 30 יום, מתחתית המסך.'),
      h('li', {}, h('b', {}, 'בטלפון:'), ' בכל דף יש כפתור „🔍 הגדלה”.'),
      h('li', {}, h('b', {}, 'תיקון במחוון שינה ציון של מבחן שאישרת?'), ' המבחן חוזר ל„מחכים לך”, ושם לוחצים „לאשר שוב”.')),
    fixed.length ? h('div', { class: 'msg warn', style: 'margin-top:12px' },
      h('p', { style: 'margin:0 0 6px' }, `במבחנים שכבר בדקת היו נקודות שירדו בלי סימון. הוספתי להם סימונים (${fixed.length === 1 ? 'במבחן אחד' : 'ב־' + fixed.length + ' מבחנים'}). הציונים לא השתנו. כדאי לפתוח כל אחד ולבדוק שהסימונים הכתומים במקום הנכון:`),
      h('div', { class: 'row' }, fixed.map(x => h('a', { class: 'btn sec mini', href: `#paper-${x.e.id}-${x.s.id}` }, x.s.name || 'בלי שם', x.s.status === 'approved' ? ' ✓' : ''))),
      fixed.some(x => x.s.status === 'approved') ? h('p', { class: 'small', style: 'margin:8px 0 0' }, '✓ = מבחן שכבר אישרת. אם כבר הורדת ממנו PDF, אפשר להוריד אותו שוב עם הסימונים החדשים.') : null) : null,
    h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'btn', onclick: done }, 'הבנתי, לא להציג שוב'),
      h('button', { class: 'btn sec', onclick: () => { try { sessionStorage.setItem('bodeket-news-later', NEWS); } catch (e) { /* private mode */ } box.remove(); } }, 'אחר כך (יופיע שוב כשתפתחי את בודקת)')));
  main.querySelector('.top').after(box);
}

/* Her saved rules on how to write formulas in the notes (they piled up, one per correction) are replaced by one
 * rule in the skill: math inside the Hebrew sentence, as in Word. Offer once to turn the old ones off. */
const looksLikeMathStyle = t => /נוסח|משווא|וורד|word|אינטגרל|שבר|חזק|אינדקס|שורש|מונה|מכנה|עילי|תחתי|כתיב מתמטי|סימון מתמטי|שורה נפרדת|לרדת שורה|ירידת שורה|שורה חדשה|רווח|latex|\^|_|∫|√/i.test(t)
  && !/%|להוריד|מורידים|יורד|ניקוד|נקודות|ציון/.test(t);
async function oldMathRules() {
  if (localStorage.getItem('bodeket-mathrules2') === 'done') return;
  const rs = (await list(path('rules')).catch(soft([]))).filter(r => r.on !== false && looksLikeMathStyle(r.text || ''));
  if (!rs.length || !$('main') || !main.querySelector('.top')) return;
  const picks = rs.map(r => ({ r, on: true }));
  const box = h('div', { class: 'box', style: 'margin-bottom:18px' },
    h('h3', {}, 'כללים ישנים על כתיבת נוסחאות'),
    h('p', {}, `מצאתי ${rs.length === 1 ? 'כלל אחד' : rs.length + ' כללים'} שלך על איך לכתוב נוסחאות בהערות. מעכשיו יש במקומם כלל אחד: כל נוסחה כתובה כמו בוורד, בתוך המשפט בעברית, ועוברת שורה רק כשאין לה מקום. כדאי לכבות את הישנים, כדי שלא יסתרו אותו.`),
    h('details', {}, h('summary', { class: 'small' }, 'להציג אותם'),
      picks.map(x => h('label', { class: 'small', style: 'display:flex;gap:8px;align-items:flex-start;margin-top:8px' },
        h('input', { type: 'checkbox', checked: true, onchange: e => { x.on = e.target.checked; } }), h('span', {}, x.r.text)))),
    h('div', { class: 'row', style: 'margin-top:12px' },
      h('button', { class: 'btn', onclick: async e => {
        e.target.disabled = true;
        for (const x of picks) if (x.on) await patch(path('rules', x.r.id), { on: false, oldMath: true });
        localStorage.setItem('bodeket-mathrules2', 'done'); box.remove(); toast('✓ הכללים הישנים כובו. אפשר להחזיר כל אחד מהם בעמוד „הכללים שלי”.');
      } }, 'לכבות אותם'),
      h('button', { class: 'lnk', onclick: () => { localStorage.setItem('bodeket-mathrules2', 'done'); box.remove(); } }, 'לא עכשיו')));
  main.querySelector('.top').after(box);
}

/* The rubric's text, from Word, text, or a PDF (her wish). A PDF's text is read by Claude off its pages, so a
 * scanned rubric works too and Hebrew with formulas keeps its order; the text is what grading uses from then on. */
const RUBRIC_TYPES = '.docx,.pdf,.txt,.md';
const isPdf = f => /pdf/i.test(f.type) || /\.pdf$/i.test(f.name);
async function rubricText(f, onTick) {
  if (/\.docx$/i.test(f.name)) return G.docxText(f);
  if (!isPdf(f)) return f.text();
  const imgs = []; let more = 0;
  await G.pdfEach(f, async c => { if (imgs.length < maxImages()) imgs.push(await G.claudeJpeg(c)); else more++; });
  if (!imgs.length) throw { mine: 'לא הצלחתי לפתוח את קובץ ה־PDF.' };
  if (more) throw { mine: `המחוון ארוך מדי (${imgs.length + more} עמודים). אפשר להעלות עד ${imgs.length} עמודים, או את קובץ ה־Word שלו.` };
  const out = await ask(`These ${imgs.length} images are the pages, in order, of a teacher's rubric (מחוון) for a Hebrew high school math
exam: the questions, the model solution, how points are split between parts and steps, and the deductions.
Copy ALL of it into plain text, exactly, in reading order: every question number, part letter, step, weight and percentage,
every deduction line, and the solution. Hebrew stays Hebrew. Write formulas in a plain linear form (x^2, (x+1)/(x−1), √x,
∫_(0)^(2) f(x)dx). Tables: one row per line, cells separated by " | ". Leave out nothing and add nothing of your own.
Reply with only JSON: {"text": "<the whole rubric>"}`, imgs, undefined, onTick, { job: 'transcribe', eid: null });
  return String(out?.text || '');
}

/* ------------------------------------------------------------ screen: new exam */
function vNew() {
  const main = VIEW;
  let file = null, examFile = null;
  const msg = h('div', { class: 'msg' });
  const fn2 = h('div', { class: 'fn' });
  const drop2 = h('label', { class: 'drop' },
    h('div', { class: 'big' }, 'השאלון'), h('div', {}, 'לא חובה: קובץ PDF או Word של המבחן עצמו, כמו שהתלמידים קיבלו'), fn2,
    h('input', { type: 'file', accept: '.pdf,.docx,image/*', onchange: e => { examFile = e.target.files[0]; fn2.textContent = examFile ? '✓ \u2068' + examFile.name + '\u2069' : ''; drop2.classList.toggle('has', !!examFile); } }));
  const fn = h('div', { class: 'fn' });
  const drop = h('label', { class: 'drop' },
    h('div', { class: 'big' }, 'המחוון'), h('div', {}, 'קובץ Word ‏(docx) או PDF עם הפתרון, החלוקה לסעיפים וההורדות'),
    h('div', { class: 'small' }, 'אין מחוון? בצ׳אט עם Claude מצרפים את השאלון וכותבים „תבנה מחוון לשאלון הזה”. Claude מכין קובץ Word, ואותו מעלים כאן.'), fn,
    h('input', { type: 'file', accept: RUBRIC_TYPES, onchange: e => { file = e.target.files[0]; fn.textContent = file ? '✓ \u2068' + file.name + '\u2069' : ''; drop.classList.toggle('has', !!file); go_.disabled = !file; } }));
  const title = h('input', { id: 'exName', placeholder: 'למשל: מתכונת 1' });
  const cls = h('input', { id: 'exClass', placeholder: 'למשל: קבוצת 5 יח׳ יא' });
  const units = unitsSelect('exUnits', A.lastUnits || '');
  const date = h('input', { id: 'exDate', type: 'date', value: today() });
  const go_ = h('button', { class: 'btn', disabled: true, onclick: start }, 'Claude, תקרא את המחוון');
  async function start() {
    if (!A.sample) { set(msg, 'אין חיבור ל־Claude בתצוגה הזו.'); msg.className = 'msg err'; return; }
    go_.disabled = true; msg.className = 'msg';
    const say = t => set(msg, h('span', { class: 'spin' }), ' Claude קורא את ' + (examFile ? 'המחוון והשאלון' : 'המחוון') + ' ובודק אותם. זה לוקח בערך דקה או שתיים. לא לסגור את החלון.', h('div', { class: 'small' }, t || ''));
    say();
    try {
      const text = await rubricText(file, n => say(`קורא את ה־PDF · עברו ${secs(n)}`));
      if (text.length < 200) throw { mine: 'לא מצאתי טקסט בקובץ. האם זה המחוון?' };
      let examText = '', imgs = [];
      if (examFile) {
        if (/\.docx$/i.test(examFile.name)) examText = await G.docxText(examFile);
        else if (/pdf/i.test(examFile.type) || /\.pdf$/i.test(examFile.name)) await G.pdfEach(examFile, async c => { if (imgs.length < maxImages()) imgs.push(await G.claudeJpeg(c)); });
        else imgs.push(await G.claudeJpeg(await G.imagePage(examFile)));
      }
      const u = await ask(G.understandPrompt({ rubricText: text, rules: A.rules, examText, examImages: imgs.length }), imgs, undefined, n => say(`עברו ${secs(n)}`), { job: 'understand', eid: null });
      const id = newId();
      await put(path('exams', id, 'files', 'rubric'), { text: text.slice(0, 240000) });
      A.lastUnits = units.value; put(path('settings', 'units'), { last: units.value }).catch(soft());
      /* a date Claude read off the papers goes in the date field, not in the title (her report) */
      let ttl = title.value.trim() || u.title || 'מבחן', day = date.value;
      const dm = ttl.match(/\s*[([]?\s*(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})\s*[)\]]?\s*$/);
      if (dm && !title.value.trim()) {
        ttl = ttl.slice(0, dm.index).replace(/[\s–—-]+$/, '').trim() || ttl;
        const yy = dm[3].length === 2 ? 2000 + +dm[3] : +dm[3], d0 = new Date(yy, +dm[2] - 1, +dm[1]);
        if (!isNaN(d0) && d0.getMonth() === +dm[2] - 1 && day === today()) day = `${yy}-${String(dm[2]).padStart(2, '0')}-${String(dm[1]).padStart(2, '0')}`;
      }
      await put(path('exams', id), { id, title: ttl, cls: cls.value.trim(), units: units.value, date: day, created: Date.now(), status: 'setup', understanding: u, notes: [] });
      go('setup-' + id);
    } catch (e) {
      console.error(e); msg.className = 'msg err'; set(msg, e.mine || errText(e)); go_.disabled = false;
    }
  }
  set(main,
    h('div', { class: 'crumbs' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' ‹ מבחן חדש'),
    h('h1', {}, 'מבחן חדש'),
    h('p', { class: 'lead' }, 'ממלאים שם, בוחרים לאיזו רמה השאלון, ומעלים את המחוון. אם יש, מעלים גם את השאלון: כך Claude יודע בדיוק מה נשאל. Claude יקרא ויראה לך איך הבין, לפני שהוא בודק מבחן אחד.'),
    h('div', { class: 'row', style: 'margin-top:22px;gap:18px' },
      h('div', { class: 'field' }, h('label', { for: 'exName' }, 'שם המבחן'), title),
      h('div', { class: 'field' }, h('label', { for: 'exUnits' }, 'שאלון של'), units),
      h('div', { class: 'field' }, h('label', { for: 'exClass' }, 'קבוצה (לא חובה)'), cls),
      h('div', { class: 'field' }, h('label', { for: 'exDate' }, 'תאריך'), date)),
    h('div', { class: 'drops' }, drop, drop2),
    h('div', { class: 'row' }, go_), msg);
}

/* ------------------------------------------------------------ screen: what Claude understood */
async function vSetup(eid) {
  const main = VIEW;
  const ex = await getDoc(path('exams', eid));
  if (!ex) return go('exams');
  const u = ex.understanding || {};
  const qs = u.questions || [];
  // her earlier answers and corrections come back when she opens this screen again
  const prev = ex.setupNotes || [];
  const asks = (u.asks || []).map(a => {
    const n = prev.find(t => t.startsWith(a.text + ' ← ')), v = n ? n.slice(a.text.length + 3) : null, j = v == null ? 0 : (a.options || []).indexOf(v);
    return { ...a, pick: v == null ? 0 : j, other: v != null && j === -1 ? v : '' };
  });
  // the weighting of this exam: hers if she set it, else what Claude read in the rubric (she confirms it)
  const fromClaude = (u.tracks || []).filter(t => +t.questions > 0).map((t, i) => ({ id: 't' + (i + 1), name: t.name || '', n: +t.questions, pts: t.points && typeof t.points === 'object' ? t.points : null }));
  const sc0 = ex.scheme ? G.scheme(ex) : fromClaude.length ? { tracks: fromClaude, def: fromClaude[0].id } : G.scheme(ex);
  const scheme = { tracks: sc0.tracks.map(t => ({ ...t, pts: t.pts ? { ...t.pts } : null })), def: sc0.def };
  const fix = h('textarea', { placeholder: 'למשל: בשאלה 4 סעיף ב שווה 30% ולא 25%', value: prev.filter(t => t.startsWith('תיקון של המורה להבנת המחוון: ')).map(t => t.slice(29)).join('\n') });
  const opt = (on, label, small, click) => h('button', { class: 'opt' + (on ? ' on' : ''), onclick: click }, label, small ? h('small', {}, small) : null);
  const askBox = h('div');
  const drawAsks = () => set(askBox, asks.map((a, i) => h('div', { class: 'ask' }, h('p', {}, a.text),
    h('div', { class: 'opts' }, (a.options || []).map((o, j) => opt(a.pick === j, o, j === 0 ? 'ההצעה של Claude' : '', () => { a.pick = j; drawAsks(); })),
      opt(a.pick === -1, 'תשובה אחרת', '', () => { a.pick = -1; drawAsks(); })),
    a.pick === -1 ? h('input', { style: 'margin-top:10px;width:100%;min-height:44px', value: a.other, placeholder: 'כתבי כאן', oninput: e => a.other = e.target.value }) : null)));
  drawAsks();
  const trackBox = h('div');
  const qnums = qs.map(q => q.q);
  const drawTrack = () => {
    const many = scheme.tracks.length > 1;
    set(trackBox, scheme.tracks.map((t, i) => h('div', { class: 'tr' + (many && scheme.def === t.id ? ' def' : '') },
      h('div', { class: 'row' },
        h('label', {}, 'שם ', h('input', { value: t.name, placeholder: many ? 'למשל: מבחן בלבד' : 'למשל: מתכונת', style: 'width:150px', oninput: e => { t.name = e.target.value; } })),
        h('label', {}, 'כמה שאלות נספרות ', h('input', { type: 'number', min: 1, max: 12, step: 1, value: t.n, style: 'width:64px', onchange: e => { const n = Math.round(+e.target.value); if (n >= 1 && n <= 12) t.n = n; drawTrack(); } })),
        many ? h('button', { class: 'linkbtn', onclick: () => { scheme.tracks.splice(i, 1); if (!scheme.tracks.some(x => x.id === scheme.def)) scheme.def = scheme.tracks[0].id; drawTrack(); } }, 'הסרה') : null),
      h('div', { class: 'opts' },
        opt(!t.pts, 'ניקוד שווה', t.n === 3 ? 'כל שאלה ⅓ מהציון' : `${fmt(100 / t.n)} נקודות לכל שאלה`, () => { t.pts = null; drawTrack(); }),
        opt(!!t.pts, 'ניקוד לפי שאלה', 'כששאלות שוות ניקוד שונה', () => { t.pts = t.pts || Object.fromEntries(qnums.map(q => [q, +fmt(100 / t.n)])); drawTrack(); })),
      t.pts ? h('div', { class: 'row pts' }, qnums.map(q => h('label', {}, `שאלה ${q} `, h('input', { type: 'number', min: 0, max: 100, step: 0.5, value: t.pts[q] ?? '', style: 'width:64px', oninput: e => { t.pts[q] = +e.target.value || 0; } })))) : null,
      many ? h('label', { class: 'small' }, h('input', { type: 'radio', name: 'deftrack', checked: scheme.def === t.id, onchange: () => { scheme.def = t.id; drawTrack(); } }), ' רוב התלמידים במסלול הזה') : null)),
      h('div', { class: 'row' }, h('button', { class: 'btn sec', onclick: () => { scheme.tracks.push({ id: 't' + Date.now().toString(36), name: '', n: 3, pts: null }); drawTrack(); } }, '+ עוד מסלול (למשל מבחן בלבד)')));
  };
  drawTrack();
  const msg = h('div', { class: 'msg' });
  const repMsg = h('div');
  const repIn = h('input', { type: 'file', accept: RUBRIC_TYPES, style: 'display:none', onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (!A.sample) { set(repMsg, h('div', { class: 'msg err' }, 'אין חיבור ל־Claude בתצוגה הזו.')); return; }
    const say = t => set(repMsg, h('div', { class: 'msg' }, h('span', { class: 'spin' }), ' Claude קורא את המחוון החדש. זה לוקח דקה או שתיים. לא לסגור את החלון.', h('div', { class: 'small' }, t || '')));
    say();
    try {
      const text = await rubricText(f, n => say(`קורא את ה־PDF · עברו ${secs(n)}`));
      if (text.length < 200) throw { mine: 'לא מצאתי טקסט בקובץ. האם זה המחוון?' };
      const nu = await ask(G.understandPrompt({ rubricText: text, rules: A.rules, examText: '', examImages: 0 }), [], undefined, n => say(`עברו ${secs(n)}`), { job: 'understand', eid });
      await put(path('exams', eid, 'files', 'rubric'), { text: text.slice(0, 240000) });
      const keep = (ex.setupNotes || []).filter(t => t.startsWith('תיקון של המורה להבנת המחוון: '));   // her corrections stay; she sees them and can delete them
      await patch(path('exams', eid), { understanding: nu, status: 'setup', setupNotes: keep, rubricName: f.name, rubricAt: Date.now() });
      route();
    } catch (err) { console.error(err); set(repMsg, h('div', { class: 'msg err' }, err.mine || errText(err))); }
  } });
  const replaceBox = h('div', { class: 'box', style: 'margin-top:18px' }, h('h3', {}, 'המחוון השתנה?'),
    h('p', { class: 'small' }, 'בוחרים את קובץ המחוון החדש, ו־Claude קורא אותו מחדש. מבחנים שכבר נבדקו לא משתנים. כדי לבדוק אחד מהם לפי המחוון החדש: במסך התלמיד, עוד אפשרויות ← בדיקה מחדש מההתחלה.'),
    h('button', { class: 'btn sec', onclick: () => repIn.click() }, 'החלפת קובץ המחוון'), repIn, repMsg);
  async function done() {
    const notes = asks.map(a => `${a.text} ← ${a.pick === -1 ? a.other : (a.options || [])[a.pick]}`).filter(t => !/← ?$/.test(t));
    if (fix.value.trim()) notes.push('תיקון של המורה להבנת המחוון: ' + fix.value.trim());
    const sc = { tracks: scheme.tracks.map(t => ({ ...t, name: (t.name || '').trim(), pts: t.pts ? Object.fromEntries(Object.entries(t.pts).filter(([, v]) => +v > 0)) : null })), def: scheme.def };
    sc.tracks.forEach(t => { if (t.pts && !Object.keys(t.pts).length) t.pts = null; });
    await patch(path('exams', eid), { status: 'ready', scheme: sc, track: sc.def, setupNotes: notes });
    go('exam-' + eid);
  }
  set(main,
    h('div', { class: 'crumbs' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' ‹ ', ex.title),
    h('h1', {}, 'כך Claude הבין את המחוון'),
    h('p', { class: 'lead' }, 'עברי על זה בקצרה. אם משהו לא נכון, כתבי למטה. Claude יבדוק לפי מה שתאשרי.'),
    h('div', { class: 'grid2', style: 'margin-top:26px' },
      h('div', {},
        h('div', { class: 'box scroll' }, h('table', { class: 'stack' },
          h('thead', {}, h('tr', {}, h('th', {}, 'שאלה'), h('th', {}, 'נושא'), h('th', {}, 'סעיפים ומשקל'), h('th', {}, 'תשובות סופיות'))),
          h('tbody', {}, qs.map(q => h('tr', {},
            h('td', {}, h('b', {}, q.q), ' ', q.ok === false || (q.sum && Math.abs(q.sum - 100) > 0.5) ? h('span', { class: 'warn' }, '⚠') : h('span', { class: 'ok' }, '✓')),
            h('td', {}, q.topic || '', q.statement ? h('details', {}, h('summary', { class: 'small' }, 'השאלה'), h('div', { class: 'small' }, q.statement)) : null, q.note ? h('div', { class: 'small warn' }, q.note) : null),
            h('td', {}, h('div', { class: 'parts' }, (q.parts || []).map(p => h('span', {}, `${p.part}: `, h('b', { class: 'ltr' }, fmt(p.weight) + '%'))))),
            h('td', {}, h('span', { class: 'ltr' }, q.answers || ''))))))),
        (u.checks || []).length ? h('div', { class: 'box' }, h('h3', {}, 'מה Claude בדק'), h('ul', {}, u.checks.map(c => h('li', {}, c)))) : null),
      h('div', {},
        h('div', { class: 'box tracks' }, h('h3', {}, 'איך מחושב הציון במבחן הזה?'),
          h('p', { class: 'small' }, ex.scheme ? 'כך הגדרת. אפשר לשנות.' : 'זה מה ש־Claude הבין מהמחוון. בדקי ותקני: כמה שאלות נספרות והאם כולן שוות.'),
          trackBox,
          h('p', { class: 'small' }, 'אם יש כמה מסלולים, כל תלמיד מחושב לפי המסלול שמתאים למספר השאלות שענה עליהן. כשלא ברור, תתבקשי לבחור. ענה על יותר שאלות מהנדרש: בבגרות נספרות הראשונות לפי סדר הכתיבה, ובמבחן שלך תתבקשי לבחור (הראשונות או הטובות ביותר). תלמיד עם הקלה: במסך הבדיקה שלו לוחצים „הקלה…”.')),
        asks.length ? h('div', { class: 'box' }, h('h3', {}, 'שאלות של Claude אלייך'), askBox) : null,
        h('div', { class: 'box' }, h('h3', {}, 'משהו לא נכון? (לא חובה)'), fix),
        h('div', { class: 'row', style: 'margin-top:18px' }, h('button', { class: 'btn', onclick: done }, 'הכל נכון, אפשר להתחיל')), msg, replaceBox)));
}
