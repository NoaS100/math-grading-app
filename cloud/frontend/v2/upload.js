// Uploading the class's papers (cloud/design/concepts/upload.html, approved 27.12), at #/e/{eid}/upload. One thing per
// screen, the decision last: 1 the scans (one PDF or image per student; cut into pages here, only the pages go up),
// 2 "של מי כל מבחן?" only when a name is in doubt (the server matches the names against her class list, people.js),
// the sure ones folded, 3 the class arriving and Claude grading. Grading costs, so it starts when she says how: now, or
// the first papers now and the rest by tomorrow at half the price (the Message Batches API).
import { api } from './api.js';
import { logo } from './chrome.js';
import { dataNote } from './legal.js';
import { cheer } from './cheer.js';
import { clock } from './working.js';
import { h, toast, errText, count } from './dom.js';
import { topNav } from './policy.js';
import { eachPage } from './pdf.js';

const enc = encodeURIComponent;
const ok = f => /pdf$|^image\/(jpeg|png)$/i.test(f.type) || /\.(pdf|jpe?g|png)$/i.test(f.name);
const SVG = 'http://www.w3.org/2000/svg';
const icon = id => { const s = document.createElementNS(SVG, 'svg'), u = document.createElementNS(SVG, 'use'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#' + id); s.append(u); return s; };
const NOW_FIRST = 3;                       // with "השאר עד מחר": the papers she opens first are graded now

/* what is going up, by exam (it goes on if she looks at another screen meanwhile) */
const sending = new Map();                 // eid → Map(file name → { name, page, pages, done, failed })
let poll = null;
const watched = new Set();

function shell(root, ex, main, side) {
  root.replaceChildren(h('div', { class: 'app up' }, h('header', { class: 'bar' }, logo(),
    h('span', { class: 'crumb' }, h('a', { href: '#/exams' }, 'המבחנים שלי'), ' › ', h('b', {}, ex.title, ex.cls ? ` · ${ex.cls}` : '')), topNav('exams')), main, side));
}
const phase = (on, papers) => h('div', { class: 'where' }, h('span', { class: 'phase' }, h('span', { class: 'dn' }, '✓ המחוון'),
  h('span', { class: on === 1 ? 'on' : on > 1 ? 'dn' : null }, on > 1 ? '✓ ' : '', papers ? `המבחנים · ${papers}` : 'המבחנים'),
  h('span', { class: on === 2 ? 'on' : null }, 'הבדיקה')));
function side(on, miss) {
  const steps = [['המחוון', 'אושר'], ['העלאת המבחנים', 'PDF לכל תלמיד/ה'], ['הבדיקה', 'אפשר להתחיל לעבור באמצע'], ['מעבר לפי שאלה', 'ואישור המבחנים']];
  return h('aside', { class: 'side' }, h('h2', {}, 'איך זה הולך'),
    h('ol', { class: 'smap' }, steps.map(([t, s], i) => h('li', { class: i < on ? 'dn' : i === on ? 'now' : null }, h('i', {}, i < on ? '✓' : i + 1), t, h('small', {}, s)))),
    miss?.length ? h('div', { class: 'card warn' }, h('b', {}, miss.length === 1 ? 'חסר מבחן אחד מהקבוצה' : `חסרים ${miss.length} מבחנים מהקבוצה`),
      h('p', {}, miss.slice(0, 8).map(m => m.name).join(', '), miss.length > 8 ? ' ועוד' : '', '. אם מישהו לא נבחן, אפשר להתעלם.')) : null);
}

export async function uploadPage(root, eid, again = false) {
  clearTimeout(poll);
  const [ex, papers, cls] = await Promise.all([api.exam(eid), api.papers(eid), api.match(eid, [])]);
  if (ex.status !== 'ready') { location.hash = `#/e/${enc(eid)}/setup`; return; }
  if ((papers.length || sending.has(eid)) && !again) return progress(root, ex, papers, cls.missing);   // while files go up, their progress (even before the first paper exists)
  pick(root, ex, papers, cls.missing);
}

/* ------------------------------------------------------------ 1 · the scans */
function pick(root, ex, papers, miss) {
  const inp = h('input', { type: 'file', multiple: true, accept: '.pdf,image/jpeg,image/png', hidden: true, onchange: e => chosen([...e.target.files]) });
  const drop = h('label', { class: 'drop', ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); chosen([...e.dataTransfer.files]); } },
    icon('i-addpage'), h('b', {}, 'הסריקות'), h('span', {}, 'לגרור לכאן את הקבצים, או ללחוץ ולבחור.'), inp);
  async function chosen(files) {
    const fs = files.filter(ok); if (!fs.length) return toast('אפשר להעלות PDF או תמונות.');
    if (drop.classList.contains('busy')) return;           // one batch of files at a time
    busy(fs);                                              // at once, before anything is read: she sees it took them
    try {
      const m = await api.match(ex.id, fs.map(f => f.name));
      const rows = m.rows.map((r, i) => ({ ...r, f: fs[i], replace: false, skip: false }));
      if (rows.some(r => r.why)) return matchView(root, ex, rows, papers, miss);
      send(root, ex, rows);
    } catch (e) { toast(errText(e)); idle(); }
  }
  const face = [...drop.childNodes];
  function busy(fs) {
    drop.classList.add('busy'); inp.disabled = true; drop.setAttribute('aria-busy', 'true');
    drop.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), h('b', {}, `מכין ${count(fs.length, 'קובץ אחד', 'קבצים')}…`),
      h('span', {}, fs.slice(0, 4).map(f => f.name).join(' · ') + (fs.length > 4 ? ` ועוד ${fs.length - 4}` : '')), inp);
  }
  function idle() { drop.classList.remove('busy'); inp.disabled = false; drop.removeAttribute('aria-busy'); drop.replaceChildren(...face); }
  const main = h('main', {}, phase(1),
    h('div', { class: 'what' }, h('h1', {}, papers.length ? 'עוד מבחנים לכיתה' : 'מעלים את המבחנים של הכיתה'),
      h('p', {}, 'קובץ PDF אחד לכל תלמיד/ה, בשם שלו או שלה. אפשר לבחור את כולם ביחד.')),
    drop, h('p', { class: 'hint' }, 'הקבצים נחתכים לדפים כאן, במחשב שלך, ורק הדפים עולים. קובץ אחד של כל הכיתה? עדיף לפצל אותו לפני, קובץ לכל תלמיד/ה.'),
    dataNote('הדפים נשמרים מוצפנים, ונשלחים רק לבדיקה, בלי שם התלמיד/ה.'),
    h('div', { class: 'decide' }, h('div', { class: 'go' }, h('button', { class: 'ink', id: 'pick', onclick: () => inp.click() }, 'לבחור קבצים'),
      papers.length ? h('a', { class: 'ghost keep', href: `#/e/${enc(ex.id)}/upload` }, 'חזרה לכיתה') : null,
      ex.units ? h('span', { class: 'note' }, `רק תלמידים של ${ex.units} יח״ל, לפי השאלון.`) : null)));
  shell(root, ex, main, side(1, papers.length ? miss : null));
}

/** while the class is graded: what is being done right now (the job's own line), and for how long (working.js) */
const nowLine = j => !j?.progress?.now ? null : h('div', { class: 'working nowline' },
  h('p', { class: 'wnow' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('b', {}, 'עכשיו: '), j.progress.now),
  j.progress.total ? h('p', { class: 'wtime' }, `${j.progress.done || 0} מתוך ${j.progress.total} מבחנים נבדקו`, j.started ? ` · עבר ${clock(Date.now() - j.started)}` : '')
    : j.kind === 'batch' && j.started ? h('p', { class: 'wtime' }, `נשלח לפני ${clock(Date.now() - j.started)} · הדף מתעדכן לבד`) : null);

/* ------------------------------------------------------------ 2 · whose is each paper: the rows in doubt, the sure ones folded */
async function matchView(root, ex, rows, papers, miss) {
  const people = await api.people(), byId = new Map(people.map(p => [p.id, p]));
  const doubt = rows.filter(r => r.why), sure = rows.filter(r => !r.why);
  const row = r => {
    // no one like this in the class list: a new student by default (her wish, 28.12), unless the file's name is not a name (סריקה 0042)
    const fresh = !r.pid && !(r.options || []).length && /[א-תa-z]{2,}/i.test(r.name || '') && !/סריקה|סרוק|תמונה|מסמך|scan|img|image|doc|page|^\d/i.test(r.name || '');
    if (fresh && !r.skip) r.isNew = true;
    const opts = [...new Set([r.pid, ...r.options, ...people.map(p => p.id)].filter(Boolean))];
    const sel = h('select', { 'aria-label': `של מי הקובץ ${r.f.name}` },
      r.pid || fresh ? null : h('option', { value: '' }, 'לבחור תלמיד/ה…'),
      opts.map(id => h('option', { value: id, selected: id === r.pid }, byId.get(id)?.name + (byId.get(id)?.units && ex.units && byId.get(id).units !== ex.units ? ` (${byId.get(id).units} יח״ל)` : ''))),
      h('option', { value: 'new', selected: fresh }, `תלמיד/ה חדש/ה: ${r.name}`), h('option', { value: 'skip' }, 'לא להעלות את הקובץ הזה'));
    const rpl = h('label', { class: 'rpl', hidden: !r.had }, h('input', { type: 'checkbox', onchange: e => { r.replace = e.target.checked; } }), ' להחליף את הסריקה הקודמת (המבחן ייבדק מחדש)');
    sel.addEventListener('change', () => { r.skip = sel.value === 'skip'; r.pid = sel.value === 'new' || sel.value === 'skip' || !sel.value ? null : sel.value; r.isNew = sel.value === 'new';
      r.had = r.pid ? papers.find(s => s.pid === r.pid)?.id || null : null; rpl.hidden = !r.had; if (!r.had) r.replace = false; });
    return h('div', { class: 'mrow' + (r.why ? ' doubt' : '') }, h('span', { class: 'f' }, h('bdi', {}, r.f.name)), h('span', { class: 'arr', 'aria-hidden': 'true' }, '←'), sel,
      r.why ? h('span', { class: 'why' }, fresh ? 'לא מצאתי שם כזה ברשימת הכיתה, אז זה יהיה תלמיד/ה חדש/ה. אם זה מישהו מהרשימה, אפשר לבחור אותו.' : r.why) : null, rpl);
  };
  const goB = h('button', { class: 'ink', id: 'send', onclick: () => {
    const left = rows.filter(r => !r.skip && !r.pid && !r.isNew);
    if (left.length) return toast(`צריך לבחור של מי ${left.length === 1 ? 'הקובץ' : 'הקבצים'}: ${left.map(r => r.f.name).join(', ')}`);
    send(root, ex, rows);
  } }, `להעלות ${count(rows.length, 'מבחן אחד', 'מבחנים')} ←`);
  const main = h('main', {}, phase(1, count(rows.length, 'קובץ אחד', 'קבצים')),
    h('div', { class: 'what' }, h('h1', {}, 'של מי כל מבחן?'),
      h('p', {}, sure.length ? `${count(sure.length, 'קובץ אחד התאים', 'קבצים התאימו')} בדיוק לשמות ברשימת הכיתה. ${doubt.length === 1 ? 'באחד' : `ב־${doubt.length}`} כדאי לבדוק.` : 'כדאי לבדוק של מי כל קובץ.')),
    h('div', { class: 'match' }, h('div', { class: 'mh' }, 'לבדוק'), doubt.map(row),
      sure.length ? h('details', { class: 'sure' }, h('summary', {}, `✓ ${count(sure.length, 'קובץ אחד התאים', 'קבצים התאימו')} בדיוק`), sure.map(row)) : null),
    h('div', { class: 'decide' }, h('span', { class: 'q' }, 'להעלות?'), h('div', { class: 'go' }, goB,
      h('button', { class: 'ghost keep', onclick: () => uploadPage(root, ex.id, true) }, 'ביטול'),
      h('span', { class: 'note' }, 'אפשר לשנות אחר כך: „להעביר דף לתלמיד/ה אחר/ת” בכלי הדפים.'))));
  shell(root, ex, main, side(1, papers.length ? miss : null));
}

/* send the papers: a student for each new name, then the pages, one at a time */
async function send(root, ex, rows) {
  const people = await api.people().catch(() => []), nameOf = r => r.pid ? people.find(p => p.id === r.pid)?.name || r.name : r.name;
  const todo = rows.filter(r => !r.skip), up = new Map(todo.map(r => [r.f.name, { file: r.f.name, name: nameOf(r), phase: 'wait', page: 0, pages: 0, done: false, failed: false }]));
  const tell = () => live.get(ex.id)?.();                      // the upload card on the screen follows each page
  sending.set(ex.id, up);
  location.hash = `#/e/${enc(ex.id)}/upload`; uploadPage(root, ex.id);
  for (const r of todo) {
    const u = up.get(r.f.name);
    try {
      let pid = r.pid;
      if (!pid) pid = (await api.newPerson({ name: r.name, units: ex.units || '' })).id;
      if (r.replace && r.had) await api.delPaper(ex.id, r.had);
      const name = nameOf(r);
      u.name = name;
      const s = await api.newPaper(ex.id, name, pid); u.sid = s.id;
      u.phase = 'prep'; tell();
      await eachPage([r.f], async (b, i, n) => { u.phase = 'send'; u.at = i; u.pages = n || u.pages; tell(); await api.addPage(ex.id, s.id, b); u.page++; tell(); },
        (i, n) => { u.phase = 'prep'; u.at = i; u.pages = n; tell(); });
      u.done = true; u.phase = 'done'; tell();
    } catch (e) { u.failed = true; u.phase = 'failed'; tell(); toast(`לא הצלחתי להעלות את ${r.f.name}. ${e?.status ? errText(e) : 'אולי הקובץ פגום?'}`); }
  }
  const failed = [...up.values()].filter(u => u.failed).length, pages = [...up.values()].reduce((a, u) => a + u.page, 0);
  sending.delete(ex.id); live.delete(ex.id);
  toast(failed ? `${count(todo.length - failed, 'מבחן אחד עלה', 'מבחנים עלו')}, ${failed} לא עלו.` : `${todo.length === 1 ? 'המבחן עלה' : `כל ${todo.length} המבחנים עלו`}: ${count(pages, 'דף אחד', 'דפים')}.`);
  if (location.hash.startsWith(`#/e/${enc(ex.id)}/upload`)) uploadPage(root, ex.id);
}

/* the upload, file by file and page by page, as the artifact shows it: "מכין דף 3 מתוך 6", then "שולח" */
const live = new Map();
const upLine = u => u.phase === 'wait' ? 'מחכה בתור' : u.phase === 'prep' ? `מכין דף ${u.at || 1}${u.pages ? ` מתוך ${u.pages}` : ''}`
  : u.phase === 'send' ? `שולח דף ${u.at || u.page + 1}${u.pages ? ` מתוך ${u.pages}` : ''}` : u.phase === 'failed' ? 'לא עלה' : `✓ עלה${u.page ? `: ${count(u.page, 'דף אחד', 'דפים')}` : ''}`;
function upCard(up) {
  const all = [...up.values()], done = all.filter(u => u.done).length, sent = all.reduce((a, u) => a + u.page, 0), known = all.reduce((a, u) => a + (u.pages || 0), 0);
  const nowU = all.find(u => u.phase === 'prep' || u.phase === 'send');
  return h('section', { class: 'upcard', 'aria-live': 'polite' },
    h('div', { class: 'uph' }, h('b', {}, `עלו ${done} מתוך ${all.length} קבצים`), h('span', {}, known ? `${sent} מתוך ${known} דפים${all.some(u => !u.pages) ? ' עד עכשיו' : ''}` : '')),
    h('div', { class: 'upbar' }, h('i', { style: `width:${Math.round((done + (nowU && nowU.pages ? nowU.page / nowU.pages : 0)) / all.length * 100)}%` })),
    h('ul', {}, all.map(u => h('li', { class: 'up-' + u.phase }, h('bdi', {}, u.name || u.file), h('span', {}, upLine(u))))));
}
/* ------------------------------------------------------------ 3 · the class arriving and Claude grading */
async function progress(root, ex, papers, miss) {
  const [jobs, hm, pref, use] = await Promise.all([api.jobs(ex.id), api.home().catch(() => null), api.setting('grading').catch(() => ({})), api.usageSummary(30).catch(() => null)]);
  const active = jobs.filter(j => ['grade', 'batch'].includes(j.kind) && ['queued', 'running', 'waiting'].includes(j.status));
  const up = sending.get(ex.id) || new Map(), upping = [...up.values()].filter(u => !u.done && !u.failed);
  papers = [...papers].sort((a, b) => (a.order || 0) - (b.order || 0));
  const ready = papers.filter(s => s.status === 'review' || s.status === 'approved').length;
  const waiting = papers.filter(s => s.status === 'new' && !s.batch && s.pages?.length && !upping.some(u => u.sid === s.id));
  const graded = !active.length && !waiting.length;
  if (active.length) watched.add(ex.id);                      // she saw it grading: when it ends, a small moment (cheer.js)
  else if (graded && watched.delete(ex.id)) cheer('graded', 'הכיתה נבדקה. המבחנים מחכים לך.');
  const batch = active.find(j => j.kind === 'batch');
  const summary = hm?.exams?.find(e => e.eid === ex.id);

  const status = s => {
    const u = [...up.values()].find(x => x.sid === s.id);
    if (u && !u.done) return h('span', { class: 'st-up' }, upLine(u));
    if (s.status === 'review') return h('span', { class: 'st-ok' }, '✓ מוכן לך');
    if (s.status === 'approved') return h('span', { class: 'st-ok' }, '✓ אושר');
    if (s.status === 'error') return h('span', { class: 'st-q' }, 'לא הצליח');
    if (s.batch) return h('span', { class: 'st-q' }, 'בבדיקה בקבוצה, בחצי מחיר');
    if (s.status === 'running') return h('span', { class: 'st-run' }, 'הבדיקה');
    return h('span', { class: 'st-q' }, active.length ? 'בתור' : 'מחכה לבדיקה');
  };
  const inUp = new Set([...up.values()].map(u => u.sid).filter(Boolean));   // the files going up are in the upload card, page by page
  const rest = papers.filter(s => !inUp.has(s.id) || !upping.length);
  const list = rest.length ? h('div', { class: 'class' }, rest.map(s => h('div', { class: 'crow' }, h('b', {}, s.name), h('span', { class: 'np' }, s.pages?.length ? count(s.pages.length, 'דף אחד', 'דפים') : ''), status(s)))) : null;

  const main = h('main', {}, phase(2, count(papers.length, 'מבחן אחד', 'מבחנים')));
  let choose = ['now', 'tomorrow', 'night'].includes(pref.default) ? pref.default : 'night';     // nothing chosen yet: all of it at half price     // what she chose in "כמה עבד Claude"
  if (waiting.length && !upping.length && !active.length) {                // the one decision: how to grade what waits
    const split = waiting.length > NOW_FIRST;             // a few papers: nothing to split, they are graded now
    if (!split && choose === 'tomorrow') choose = 'now';
    const opts = [['now', 'הכול עכשיו', `${waiting.length === 1 ? 'המבחן נבדק' : `כל ${waiting.length} המבחנים נבדקים`} עכשיו, בדרך כלל כמה דקות לכל מבחן.`, 'המחיר הרגיל'],
      ...(split ? [['tomorrow', `${NOW_FIRST} עכשיו, השאר בחצי מחיר`, `${NOW_FIRST} מבחנים נבדקים עכשיו, כדי שתוכלי להתחיל. ${waiting.length - NOW_FIRST === 1 ? 'האחד הנותר נבדק' : `${waiting.length - NOW_FIRST} האחרים נבדקים`} בקבוצה: בדרך כלל תוך שעה, לכל היותר עד מחר בבוקר.`, 'חצי מחיר על השאר']] : []),
      ['night', 'הכול עד מחר, בחצי מחיר', `${waiting.length === 1 ? 'המבחן נבדק' : `כל ${waiting.length} המבחנים נבדקים`} בקבוצה, ושום דבר לא נבדק במחיר המלא. בדרך כלל תוך שעה, לכל היותר עד מחר בבוקר.`, 'חצי מחיר על הכול']];
    // about what it costs, from what a paper cost her this month (an estimate; a batch is half)
    const per = use?.perPaper, ils = n => `₪${n < 10 ? Math.round(n * 10) / 10 : Math.round(n)}`;
    const price = k => !per ? null : k === 'now' ? per * waiting.length : k === 'night' ? per * waiting.length / 2 : per * Math.min(NOW_FIRST, waiting.length) + per * Math.max(0, waiting.length - NOW_FIRST) / 2;
    opts.forEach(o => { const v = price(o[0]); if (v != null) o[3] = `${o[3]} · בערך ${ils(v)}`; });
    const cards = opts.map(([k, t, s, p]) => h('div', { class: 'opt' + (k === choose ? ' on' : ''), role: 'radio', tabindex: 0, 'aria-checked': String(k === choose), 'data-k': k }, h('b', {}, t), h('span', {}, s), h('small', {}, p)));
    cards.forEach(c => { const sel = () => { choose = c.dataset.k; cards.forEach(x => { x.classList.toggle('on', x === c); x.setAttribute('aria-checked', String(x === c)); }); };
      c.addEventListener('click', sel); c.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); sel(); } }); });
    const goB = h('button', { class: 'ink', id: 'grade', onclick: async () => {
      goB.disabled = true;
      try {
        const ids = waiting.map(s => s.id);
        if (choose === 'now') await api.run(ex.id, { papers: ids });
        else if (choose === 'night') await api.run(ex.id, { kind: 'batch', papers: ids });     // all of it at half price, nothing now
        else { const first = ids.slice(0, ids.length > NOW_FIRST ? NOW_FIRST : 0), rest = ids.slice(first.length);
          if (first.length) await api.run(ex.id, { papers: first }); if (rest.length) await api.run(ex.id, { kind: 'batch', papers: rest }); }
        uploadPage(root, ex.id);
      } catch (e) { goB.disabled = false; toast(errText(e)); } } }, `לבדוק ${waiting.length === 1 ? 'את המבחן' : `את ${waiting.length} המבחנים`} ←`);
    main.append(h('div', { class: 'what' }, h('h1', {}, ready ? 'עוד מבחנים מחכים לבדיקה' : 'המבחנים עלו. איך לבדוק?'),
      h('p', {}, count(waiting.length, 'מבחן אחד מחכה', 'מבחנים מחכים'), ' לבדיקה. הבדיקה עולה כסף, ולכן היא מתחילה רק כשתבחרי.')),
      h('div', { class: 'choice', role: 'radiogroup', 'aria-label': 'איך לבדוק' }, cards), list,
      h('div', { class: 'decide' }, h('div', { class: 'go' }, goB, h('a', { class: 'ghost keep', href: `#/e/${enc(ex.id)}/upload/more` }, 'עוד מבחנים'))));
  } else {
    const next = summary?.next?.q, start = summary?.waiting ? (next ? h('a', { class: 'ink', href: `#/e/${enc(ex.id)}/q/${next}` }, `להתחיל משאלה ${next} ←`)
      : h('a', { class: 'ink', href: `#/e/${enc(ex.id)}/s` }, 'לעבור על המבחנים ←')) : null;
    main.append(h('div', { class: 'what' }, h('h1', {}, upping.length ? 'המבחנים עולים' : graded ? (ready ? 'הכיתה נבדקה' : 'הכיתה') : 'הכיתה בבדיקה'),
      h('p', {}, upping.length ? `עולים עוד ${count(upping.length, 'מבחן אחד', 'מבחנים')}. אחרי זה תבחרי איך לבדוק.`
        : graded ? (ready ? `${count(ready, 'מבחן אחד מוכן', 'מבחנים מוכנים')} לך.` : '')
        : ready ? `אפשר כבר להתחיל: ${count(ready, 'מבחן אחד מוכן', 'מבחנים מוכנים')}. הבדיקה ממשיכה בזמן שאת עוברת עליהם.` : 'המבחנים הראשונים יהיו מוכנים בעוד כמה דקות.',
        batch ? ' חלק מהמבחנים נבדקים בקבוצה, בחצי מחיר: בדרך כלל תוך שעה, לכל היותר עד מחר בבוקר.' : '')),
      h('div', { class: 'prog', role: 'img', 'aria-label': `${ready} מוכנים מתוך ${papers.length}` }, ready ? h('i', { class: 'ok', style: `flex:${ready}` }) : null,
        papers.length - ready ? h('i', { class: 'cl', style: `flex:${papers.length - ready}` }) : null),
      upping.length ? (() => { let c = upCard(up); live.set(ex.id, () => { const n = upCard(up); c.replaceWith(n); c = n; }); return c; })() : null,
      nowLine(active.find(j => j.kind === 'grade' && j.status === 'running')), batch ? nowLine(batch) : null,
      list, h('div', { class: 'decide' }, h('div', { class: 'go' }, start, h('a', { class: 'ghost keep', href: `#/e/${enc(ex.id)}/upload/more` }, 'עוד מבחנים'),
        start && summary?.next?.students >= 2 ? h('span', { class: 'note' }, `שאלה ${summary.next.q}: טעות אחת חוזרת אצל ${summary.next.students} תלמידים.`) : null)));
  }
  shell(root, ex, main, side(2, miss));
  if (upping.length || active.length) poll = setTimeout(() => { if (location.hash === `#/e/${enc(ex.id)}/upload`) uploadPage(root, ex.id); }, 2000);
}
