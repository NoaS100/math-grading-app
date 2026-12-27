// "התלמידים" (cloud/design/concepts/students.html, approved 27.12): #/students the class by level, one row each (the last
// grade, how the grades went, a note), a doubled name as one quiet question at the top; #/students/{pid} one student (the
// year, by topic across the exams, every exam; the details and a note beside, never sent to Claude); #/students/add names
// pasted from משוב. Students are written in neutral forms (תלמיד/ה). The data: /people/summary, /people/{pid}.
import { api } from './api.js';
import { dataNote } from './legal.js';
import { h, toast, errText, count } from './dom.js';
import { topNav } from './policy.js';
import { downloadPapers } from './download.js';

const enc = encodeURIComponent;
const LOW = 55;
const SVG = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...kids) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); e.append(...kids); return e; };
const units = u => u ? `${u} יח״ל` : 'בלי רמה';
const dm = d => { const m = String(d || '').match(/^\d{4}-(\d{2})-(\d{2})/); return m ? `${+m[2]}.${+m[1]}` : ''; };

function shell(root, crumb, main, side) {
  root.replaceChildren(h('div', { class: 'app pp' }, h('header', { class: 'bar' }, h('span', { class: 'logo' }, 'בודקת ', h('i', {}, '✓')),
    h('span', { class: 'crumb' }, h('a', { href: '#/' }, 'המבחנים שלי'), ' › ', crumb), topNav('students')), main, side));
}
/** how the grades went: a small line, the last one marked (aria-hidden: the grade is written beside it) */
function spark(xs) {
  const svg = s('svg', { class: 'spark', viewBox: '0 0 120 28', 'aria-hidden': 'true' });
  if (xs.length < 2) return svg;
  const y = g => 26 - (Math.max(30, Math.min(100, g)) - 30) / 70 * 24, x = i => 4 + i * (112 / (xs.length - 1));
  svg.append(s('line', { x1: 0, y1: y(LOW), x2: 120, y2: y(LOW) }), s('polyline', { points: xs.map((g, i) => `${x(i)},${y(g)}`).join(' ') }), s('circle', { cx: x(xs.length - 1), cy: y(xs.at(-1)), r: 3 }));
  return svg;
}

export async function peoplePage(root, pid) {
  if (pid === 'add') return addPage(root);
  if (pid) return onePage(root, pid);
  const r = await api.roster(), again = () => peoplePage(root);
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' }, h('span', { class: 'on' }, `התלמידים · ${r.rows.filter(x => x.active).length}`), h('a', { href: '#/groups' }, 'הקבוצות'))),
    h('div', { class: 'what' }, h('h1', {}, 'התלמידים שלי'), h('p', {}, 'כל תלמיד/ה פעם אחת, עם כל המבחנים. תלמיד/ה חדש/ה נוסף/ה לבד כשמעלים מבחן.')));
  const byId = new Map(r.rows.map(x => [x.id, x]));
  for (const [a, b] of r.doubles.slice(0, 1)) {                    // one doubled name at a time, a quiet question
    const A = byId.get(a), B = byId.get(b), keep = A.exams >= B.exams ? A : B, go = keep === A ? B : A;
    main.append(h('div', { class: 'ask' }, h('b', {}, `${keep.name} ברשימה פעמיים.`), h('span', {}, 'אם זה אותו תלמיד/ה, אפשר לאחד: כל המבחנים יעברו לפרופיל אחד.'),
      h('button', { onclick: async () => { try { const m = await api.mergePerson(go.id, keep.id); toast(m.moved ? `אוחד. ${count(m.moved, 'מבחן אחד עבר', 'מבחנים עברו')}.` : 'אוחד.'); again(); } catch (e) { toast(errText(e)); } } }, 'לאחד'),
      h('button', { onclick: async () => { try { await api.patchPerson(go.id, { distinct: [...(go.distinct || []), keep.id] }); toast('בסדר, הם יישארו שני תלמידים.'); again(); } catch (e) { toast(errText(e)); } } }, 'אלה שני תלמידים שונים')));
  }
  const row = x => h('a', { class: 'prow', href: `#/students/${enc(x.id)}` }, h('b', {}, x.name), h('span', { class: 'hr' }, x.hr), spark(x.trend),
    h('span', { class: 'g' + (x.last != null && x.last < LOW ? ' low' : '') }, x.last ?? '—'), x.note ? h('span', { class: 'note', title: x.note }, 'הערה') : h('span', { class: 'n' }, count(x.exams, 'מבחן אחד', 'מבחנים')));
  const levels = [...new Set(r.rows.filter(x => x.active).map(x => x.units))].sort((a, b) => (+b || 0) - (+a || 0));
  if (!r.rows.length) main.append(h('div', { class: 'grp' }, h('h2', {}, 'עוד אין תלמידים'), h('p', { style: 'margin:0;padding:0 20px 14px;color:var(--ink-2)' }, 'הם נוספים לבד כשמעלים מבחנים, או כאן.')));
  for (const u of levels) { const xs = r.rows.filter(x => x.active && x.units === u); main.append(h('div', { class: 'grp' }, h('h2', {}, `${units(u)} · ${xs.length}`), xs.map(row))); }
  const out = r.rows.filter(x => !x.active);
  if (out.length) main.append(h('details', { class: 'grp' }, h('summary', { class: 'gsum' }, `יצאו מהקבוצה · ${out.length}`), out.map(row)));
  main.append(h('div', { class: 'decide' }, h('div', { class: 'go' }, h('a', { class: 'ink', href: '#/students/add' }, 'להוסיף תלמידים'), h('span', { class: 'note' }, 'אפשר להדביק רשימת שמות ממשוב.'))));
  const side = h('aside', { class: 'side' }, h('h2', {}, 'הכיתה במבט אחד'));
  if (r.drops.length) side.append(h('div', { class: 'card' }, h('b', {}, 'מי ירד במבחן האחרון'), h('p', {}, r.drops.slice(0, 6).map((d, i) => [i ? '. ' : '', h('a', { href: `#/students/${enc(d.id)}` }, d.name), `: מ־${d.from} ל־${d.to}`]), '.')));
  if (r.lastExam?.missing.length) side.append(h('div', { class: 'card' }, h('b', {}, 'חסרים במבחן האחרון'),
    h('p', {}, `${r.lastExam.missing.slice(0, 8).map(m => m.name).join(', ')}${r.lastExam.missing.length > 8 ? ' ועוד' : ''}: ${r.lastExam.missing.length === 1 ? 'אין מבחן' : 'אין מבחנים'} ב„${r.lastExam.title}”.`)));
  if (side.children.length === 1) side.append(h('div', { class: 'card' }, h('p', {}, 'כשיהיו כמה מבחנים, יופיע כאן מי ירד ומי חסר/ה.')));
  shell(root, h('b', {}, 'התלמידים'), main, side);
}

/* ------------------------------------------------------------ one student */
async function onePage(root, pid) {
  const [p, roster] = await Promise.all([api.person(pid), api.roster()]);
  const xs = p.exams.filter(x => x.grade != null);
  const first = xs[0]?.grade, last = xs.at(-1)?.grade;
  const strong = p.topics[0], weak = p.topics.length > 1 ? p.topics.at(-1) : null;
  const sum = [xs.length ? `${count(xs.length, 'מבחן אחד', 'מבחנים')} השנה${xs.length > 1 ? (first === last ? `, ${last} בכל אחד` : `, מ־${first} ל־${last}`) : `, ציון ${last}`}.` : 'עוד אין מבחנים שנבדקו.',
    strong && weak && strong.pct - weak.pct >= 8 ? ` הכי חזק: ${strong.topic}. ב${weak.topic} יש עוד מה לחזק.` : ''].join('');
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' }, h('a', { class: 'dn', href: '#/students' }, '✓ התלמידים'), h('span', { class: 'on' }, p.name)),
      h('span', {}, [units(p.units), p.hr].filter(Boolean).join(' · '))),
    h('div', { class: 'what' }, h('h1', {}, p.name), h('p', {}, sum)));
  if (xs.length >= 2) {                                             // the year: one line, time left to right, 55 marked
    const phone = matchMedia('(max-width:700px)').matches, W = phone ? 420 : 1000, cut = phone ? 9 : 14;      // on the phone: its own width, so the text stays readable
    const y = g => 150 - (Math.max(30, Math.min(100, g)) - 30) / 70 * 120, x = i => (phone ? 44 : 80) + i * ((W - (phone ? 96 : 160)) / (xs.length - 1));
    const svg = s('svg', { class: 'line', viewBox: `0 0 ${W} 175`, role: 'img', 'aria-label': 'הציונים: ' + xs.map(e => `${e.title} ${e.grade}`).join(', ') },
      s('line', { x1: 20, y1: 150, x2: W - 40, y2: 150 }), s('line', { class: 'p', x1: 20, y1: y(LOW), x2: W - 40, y2: y(LOW) }), s('text', { class: 'x', x: W - 34, y: y(LOW) + 4 }, String(LOW)),
      s('polyline', { points: xs.map((e, i) => `${x(i)},${y(e.grade)}`).join(' ') }),
      ...xs.map((e, i) => s('circle', { cx: x(i), cy: y(e.grade), r: 6 })),
      ...xs.map((e, i) => s('text', { x: x(i) - 10, y: y(e.grade) - 14 }, String(e.grade))),
      ...xs.map((e, i) => s('text', { class: 'x', x: x(i) - (phone ? 30 : 40), y: 170 }, e.title.length > cut ? e.title.slice(0, cut).trim() : e.title)));
    main.append(h('div', { class: 'panel' }, h('h2', {}, 'השנה'), svg));
  }
  if (p.topics.length) main.append(h('div', { class: 'panel' }, h('h2', {}, 'לפי נושא, בכל המבחנים'),
    h('div', { class: 'topics' }, p.topics.map(t => h('div', { class: 'tp' + (t.pct < LOW ? ' low' : '') }, h('span', {}, t.topic), h('span', { class: 'bar2' }, h('i', { style: `width:${t.pct}%` })), h('b', {}, `${t.pct}%`))))));
  if (p.exams.length) main.append(h('div', { class: 'panel' }, h('h2', {}, 'המבחנים'), h('div', { class: 'exs' }, [...p.exams].reverse().map(e =>
    h('a', { class: 'erow', href: `#/e/${enc(e.eid)}/s/${enc(e.sid)}` }, h('b', {}, e.title), h('span', {}, dm(e.date)),
      h('span', { class: 'g' + (e.grade != null && e.grade < LOW ? ' low' : '') }, e.grade ?? '—'), h('span', { class: e.approved ? 'ok' : '' }, e.approved ? '✓ אושר' : e.grade != null ? 'מחכה לך' : 'עוד לא נבדק'))))));
  const ok = p.exams.filter(e => e.approved);
  const dl = h('button', { class: 'ink', disabled: !ok.length, onclick: async () => { dl.disabled = true; const was = dl.textContent;
    try { const r = await downloadPapers(ok.map(e => ({ eid: e.eid, sid: e.sid })), `${p.name} - המבחנים`, (d, t) => { dl.textContent = `מכין ${d} מתוך ${t}…`; }); toast(`ירד קובץ אחד עם ${count(r.papers, 'מבחן אחד', 'מבחנים')}.`); }
    catch (e) { toast(e?.status ? errText(e) : 'ההורדה לא הצליחה. כדאי לנסות שוב.'); } finally { dl.disabled = !ok.length; dl.textContent = was; } } }, 'להוריד את כל המבחנים');
  main.append(h('div', { class: 'decide' }, h('div', { class: 'go' }, dl, h('span', { class: 'note' }, ok.length ? 'קובץ אחד, ובו כל המבחנים המתוקנים שאושרו.' : 'עוד אין מבחן שאושר.'))));

  // beside it: the details and the note, saved as she leaves each field
  const save = (k, el) => el.addEventListener('change', async () => { const v = k === 'active' ? el.checked : el.value;
    try { await api.patchPerson(pid, { [k]: v }); toast(k === 'name' ? 'השם עודכן, גם בכל המבחנים.' : 'נשמר.'); if (k === 'name') onePage(root, pid); } catch (e) { toast(errText(e)); } });
  const name = h('input', { value: p.name, id: 'pname' }), hr = h('input', { value: p.hr, placeholder: 'למשל: יא 5' });
  const lv = h('select', {}, h('option', { value: '' }, 'בלי רמה'), ['5', '4', '3'].map(u => h('option', { value: u, selected: u === p.units }, `${u} יח״ל`)));
  const note = h('textarea', { rows: 2, placeholder: 'למשל: הארכת זמן', id: 'pnote' }); note.value = p.note;
  [['name', name], ['hr', hr], ['units', lv], ['note', note]].forEach(([k, el]) => save(k, el));
  const others = roster.rows.filter(x => x.id !== pid);
  const into = h('select', { 'aria-label': 'עם מי לאחד' }, h('option', { value: '' }, 'לבחור תלמיד/ה…'), others.map(x => h('option', { value: x.id }, x.name)));
  const merge = h('details', { class: 'mergebox' }, h('summary', {}, 'לאחד עם תלמיד/ה אחר/ת'), h('p', {}, 'כל המבחנים של הפרופיל הזה יעברו לתלמיד/ה שתבחרי, והפרופיל הזה יימחק.'), into,
    h('button', { class: 'ghost keep', onclick: async () => { if (!into.value) return toast('צריך לבחור תלמיד/ה.');
      try { await api.mergePerson(pid, into.value); toast('אוחד.'); location.hash = `#/students/${enc(into.value)}`; } catch (e) { toast(errText(e)); } } }, 'לאחד'));
  const side = h('aside', { class: 'side' }, h('h2', {}, 'הפרטים'),
    h('div', { class: 'card' }, h('label', { class: 'fld' }, 'שם', name), h('label', { class: 'fld' }, 'כיתת אם', hr), h('label', { class: 'fld' }, 'רמה', lv)),
    h('div', { class: 'card notecard' }, h('b', {}, 'הערה'), h('p', {}, 'ההערה לא נכנסת לבדיקה. היא בשבילך, למשל הארכת זמן או הקראה.'), h('label', { class: 'fld' }, note)),
    merge, h('p', { class: 'quiet' }, h('a', { href: '#', onclick: async ev => { ev.preventDefault();
      try { await api.patchPerson(pid, { active: !p.active }); toast(p.active ? 'עבר/ה ל„יצאו מהקבוצה”.' : 'חזר/ה לקבוצה.'); onePage(root, pid); } catch (e) { toast(errText(e)); } } },
      p.active ? 'יצא/ה מהקבוצה' : 'להחזיר לקבוצה')));
  shell(root, [h('a', { href: '#/students' }, 'התלמידים'), ' › ', h('b', {}, p.name)], main, side);
}

/* ------------------------------------------------------------ adding students: paste, see, add */
async function addPage(root) {
  const people = await api.people(), known = new Set(people.map(p => normName(p.name)));
  const ta = h('textarea', { class: 'paste', id: 'paste', 'aria-label': 'השמות', placeholder: 'שם בכל שורה. אפשר להדביק עמודה ממשוב, גם עם כיתת האם לידה.' });
  const prev = h('div', { class: 'prev', 'aria-live': 'polite' });
  let level = '5';
  const lv = ['5', '4', '3'].map(u => h('button', { class: u === level ? 'on' : null, onclick: () => { level = u; lv.forEach(b => b.classList.toggle('on', b.textContent.startsWith(u))); } }, `${u} יח״ל`));
  const add = h('button', { class: 'ink', id: 'addAll', disabled: true, onclick: async () => {
    const xs = parse().filter(x => !known.has(normName(x.name)));
    add.disabled = true;
    try { const r = await api.addPeople(xs, level); toast(r.added.length === 1 ? 'נוסף תלמיד/ה אחד/ת.' : `נוספו ${r.added.length} תלמידים.`); location.hash = '#/students'; }
    catch (e) { add.disabled = false; toast(errText(e)); } } }, 'להוסיף');
  const parse = () => ta.value.split('\n').map(l => l.split('\t')).map(([n, hr]) => ({ name: String(n || '').trim(), hr: String(hr || '').trim() })).filter(x => x.name);
  const draw = () => { const xs = parse(), fresh = xs.filter(x => !known.has(normName(x.name)));
    prev.replaceChildren(...(xs.length ? xs.map(x => known.has(normName(x.name)) ? h('span', { class: 'had' }, `✓ ${x.name}, כבר ברשימה`) : h('span', {}, x.name, x.hr ? ` · ${x.hr}` : ''))
      : [h('span', { class: 'empty' }, 'השמות יופיעו כאן.')]));
    add.disabled = !fresh.length; add.textContent = fresh.length ? (fresh.length === 1 ? 'להוסיף תלמיד/ה אחד/ת' : `להוסיף ${fresh.length} תלמידים`) : 'להוסיף'; };
  ta.addEventListener('input', draw); draw();
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' }, h('a', { class: 'dn', href: '#/students' }, '✓ התלמידים'), h('span', { class: 'on' }, 'להוסיף תלמידים'))),
    h('div', { class: 'what' }, h('h1', {}, 'להוסיף תלמידים'), h('p', {}, 'שם בכל שורה. אפשר להדביק עמודת שמות ממשוב, וגם עם כיתת האם לידה.')),
    ta, prev,
    h('div', { class: 'decide' }, h('span', { class: 'q' }, 'באיזו רמה?'), h('div', { class: 'amount', role: 'group', 'aria-label': 'רמה' }, lv),
      h('div', { class: 'go' }, add, h('a', { class: 'ghost keep', href: '#/students' }, 'ביטול'), h('span', { class: 'note' }, 'מי שכבר ברשימה לא נוסף פעמיים.'))),
    dataNote('השמות נשמרים מוצפנים, רק בשבילך, ולא נשלחים לבדיקה.'));
  shell(root, [h('a', { href: '#/students' }, 'התלמידים'), ' › ', h('b', {}, 'להוסיף')], main,
    h('aside', { class: 'side' }, h('h2', {}, 'טוב לדעת'), h('div', { class: 'card' }, h('b', {}, 'לא חייבים'), h('p', {}, 'תלמיד/ה נוסף/ה לבד כשמעלים מבחן בשם שלו או שלה. הרשימה עוזרת לדעת מי לא הגיש/ה.'))));
}
// the same as the server's (backend/src/people.js norm): a name, whatever its quotes, digits and separators
const normName = t => String(t || '').replace(/\.(pdf|jpe?g|png)$/i, '').replace(/[_\-.,()]+/g, ' ').replace(/["'״׳`]/g, '').replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim();
