// "הקבוצות" (the owner, 28.12): the students she teaches together, e.g. "יא 5 · 5 יח״ל", for a school year, and a look
// across the group's exams rather than one exam at a time. #/groups the list, and groups she can make from exams that have
// none (one press); #/groups/new a group by hand; #/groups/{gid} every member's grade in every exam, the exam averages,
// the topics from the weakest, who has no paper, and students of its exams who are not in it. The data: /groups.
import { api } from './api.js';
import { h, toast, errText, count } from './dom.js';
import { topNav } from './policy.js';
import { yearName, yearOf } from './settings.js';

const enc = encodeURIComponent;
const LOW = 55;
const units = u => u ? `${u} יח״ל` : '';
const go = t => { if (location.hash === t) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = t; };

function shell(root, crumb, main, side) {
  root.replaceChildren(h('div', { class: 'app pp grps' }, h('header', { class: 'bar' }, h('span', { class: 'logo' }, 'בודקת ', h('i', {}, '✓')),
    h('span', { class: 'crumb' }, h('a', { href: '#/students' }, 'התלמידים'), ' › ', crumb), topNav('students')), main, side));
}
const where = (n, on = 'groups') => h('div', { class: 'where' }, h('span', { class: 'phase' },
  h('a', { href: '#/students', class: on === 'students' ? 'on' : null }, 'התלמידים'), h('a', { href: '#/groups', class: on === 'groups' ? 'on' : null }, `הקבוצות${n != null ? ' · ' + n : ''}`)));

export async function groupsPage(root, gid) {
  if (gid === 'new') return newGroup(root);
  if (gid) return oneGroup(root, gid);
  const d = await api.groups(), again = () => groupsPage(root);
  const main = h('main', {}, where(d.groups.length), h('div', { class: 'what' }, h('h1', {}, 'הקבוצות שלי'),
    h('p', {}, 'קבוצה היא התלמידים שאת מלמדת יחד בשנה אחת. בקבוצה רואים את כל המבחנים שלה יחד: מי עלה, מי ירד, ואיזה נושא קשה לכולם.')));
  for (const x of d.suggested.slice(0, 3)) main.append(h('div', { class: 'ask' },
    h('b', {}, `${x.name}?`), h('span', {}, `${count(x.members.length, 'תלמיד/ה אחד/ת', 'תלמידים')} ב${x.exams.length === 1 ? `מבחן „${x.exams[0].title}”` : `־${x.exams.length} מבחנים`}, בלי קבוצה.`),
    h('button', { onclick: async () => { try { const g = await api.newGroup({ name: x.name, units: x.units, year: x.year, members: x.members, exams: x.exams.map(e => e.eid) }); toast('הקבוצה נוצרה.'); go(`#/groups/${enc(g.id)}`); } catch (e) { toast(errText(e)); } } }, 'ליצור את הקבוצה')));
  const years = [...new Set(d.groups.map(g => g.year))].sort((a, b) => b - a);
  if (!d.groups.length) main.append(h('div', { class: 'grp' }, h('h2', {}, 'עוד אין קבוצות'), h('p', { class: 'empty' }, d.suggested.length ? 'אפשר ליצור קבוצה מהמבחנים שכבר בדקת, למעלה, או קבוצה חדשה.' : 'אפשר ליצור קבוצה חדשה ולבחור את התלמידים שלה.')));
  for (const y of years) main.append(h('div', { class: 'grp' }, h('h2', {}, yearName(y)), d.groups.filter(g => g.year === y).map(g =>
    h('a', { class: 'prow grow', href: `#/groups/${enc(g.id)}` }, h('b', {}, g.name), h('span', { class: 'hr' }, units(g.units)), h('span', { class: 'n' }, `${count(g.members, 'תלמיד/ה', 'תלמידים')} · ${count(g.exams, 'מבחן אחד', 'מבחנים')}`),
      h('span', { class: 'g' + (g.last?.avg != null && g.last.avg < LOW ? ' low' : '') }, g.last?.avg ?? '—'), h('span', { class: 'n' }, g.last ? `ממוצע ב„${g.last.title}”` : 'עוד אין מבחן')))));
  main.append(h('div', { class: 'decide' }, h('div', { class: 'go' }, h('a', { class: 'ink btnlink', href: '#/groups/new' }, '+ קבוצה חדשה'), h('span', { class: 'note' }, 'תלמיד/ה יכול/ה להיות בכמה קבוצות.'))));
  shell(root, h('b', {}, 'הקבוצות'), main, h('aside', { class: 'side' }, h('h2', {}, 'איך זה עובד'),
    h('p', { class: 'how' }, 'מבחן שייך לקבוצה אחת. כשמשייכים מבחן לקבוצה, התלמידים שלו נכנסים אליה.'),
    h('p', { class: 'how small' }, 'מחיקת קבוצה לא מוחקת תלמידים או מבחנים.')));
}

/* ------------------------------------------------------------ a new group */
async function newGroup(root, edit = null) {
  const people = (await api.people()).filter(p => p.active !== false);
  const name = h('input', { type: 'text', maxlength: 80, value: edit?.name || '', 'aria-label': 'שם הקבוצה', placeholder: 'למשל: יא 5 · 5 יח״ל' });
  const lvl = h('select', { 'aria-label': 'רמה' }, [['', 'בלי רמה'], ['5', '5 יח״ל'], ['4', '4 יח״ל'], ['3', '3 יח״ל']].map(([v, t]) => h('option', { value: v, selected: (edit?.units || '') === v ? '' : null }, t)));
  const now = yearOf(), yr = h('select', { 'aria-label': 'שנת הלימודים' }, [now + 1, now, now - 1, now - 2].map(y => h('option', { value: y, selected: (edit?.year ?? now) === y ? '' : null }, yearName(y))));
  const chosen = new Set(edit?.rows?.map(r => r.pid) || []);
  const boxes = h('div', { class: 'pick' });
  const draw = () => { const u = lvl.value; boxes.replaceChildren(...people.filter(p => !u || !p.units || p.units === u || chosen.has(p.id)).map(p =>
    h('label', {}, h('input', { type: 'checkbox', checked: chosen.has(p.id) ? '' : null, onchange: ev => { ev.target.checked ? chosen.add(p.id) : chosen.delete(p.id); n.textContent = count(chosen.size, 'נבחר/ה אחד/ת', 'נבחרו'); } }), ' ', p.name, p.hr ? h('small', {}, ` ${p.hr}`) : null))); };
  lvl.addEventListener('change', draw);
  const n = h('span', { class: 'note' }, count(chosen.size, 'נבחר/ה אחד/ת', 'נבחרו')); draw();
  const save = async () => {
    if (!name.value.trim()) { toast('צריך שם לקבוצה.'); name.focus(); return; }
    try { const b = { name: name.value, units: lvl.value, year: +yr.value, members: [...chosen] };
      const g = edit ? await api.patchGroup(edit.id, b) : await api.newGroup(b); toast(edit ? 'נשמר.' : 'הקבוצה נוצרה.'); go(`#/groups/${enc(edit ? edit.id : g.id)}`); } catch (e) { toast(errText(e)); } };
  const main = h('main', {}, where(null), h('div', { class: 'what' }, h('h1', {}, edit ? `לשנות את ${edit.name}` : 'קבוצה חדשה')),
    h('div', { class: 'panel set' }, h('label', { class: 'fl' }, h('b', {}, 'שם'), name), h('div', { class: 'row2' }, h('label', { class: 'fl' }, h('b', {}, 'רמה'), lvl), h('label', { class: 'fl' }, h('b', {}, 'שנה'), yr))),
    h('div', { class: 'panel set' }, h('h2', {}, 'התלמידים'), people.length ? boxes : h('p', { class: 'sub' }, 'עוד אין תלמידים. הם נוספים כשמעלים מבחן, או ב„התלמידים”.')),
    h('div', { class: 'decide' }, h('div', { class: 'go' }, h('button', { class: 'ink', onclick: save }, edit ? 'לשמור' : 'ליצור את הקבוצה'), h('a', { class: 'ghost btnlink', href: edit ? `#/groups/${enc(edit.id)}` : '#/groups' }, 'ביטול'), n)));
  shell(root, h('b', {}, edit ? edit.name : 'קבוצה חדשה'), main, h('aside', { class: 'side' }, h('h2', {}, 'רמה'), h('p', { class: 'how' }, 'כשבוחרים רמה, הרשימה מראה רק את התלמידים שלה (ומי שכבר נבחר/ה).')));
}

/* ------------------------------------------------------------ one group, across its exams */
async function oneGroup(root, gid) {
  const [g, all] = await Promise.all([api.group(gid), api.exams()]);
  const again = () => oneGroup(root, gid);
  const free = all.filter(e => !e.gid && !e.deleted);
  const cell = x => h('td', { class: 'n' + (x == null ? ' none' : x < LOW ? ' low' : '') }, x ?? '—');
  const short = t => t.length > 18 ? t.slice(0, 17) + '…' : t;
  const main = h('main', {}, where(null), h('div', { class: 'what' }, h('h1', {}, g.name),
    h('p', {}, [units(g.units), yearName(g.year), count(g.rows.length, 'תלמיד/ה אחד/ת', 'תלמידים'), count(g.exams.length, 'מבחן אחד', 'מבחנים')].filter(Boolean).flatMap((x, i) => i ? [' · ', x] : [x]),
      g.avg != null ? `. הממוצע של הקבוצה: ${g.avg}.` : '.')));
  if (!g.exams.length) main.append(h('div', { class: 'grp' }, h('h2', {}, 'עוד אין מבחנים בקבוצה'), h('p', { class: 'empty' }, 'אפשר לשייך מבחן מהרשימה בצד, או לבחור את הקבוצה כשבונים מבחן.')));
  else main.append(h('div', { class: 'panel gm-wrap' }, h('h2', {}, 'כל המבחנים, כל התלמידים'),
    h('div', { class: 'gm-scroll' }, h('table', { class: 'gm' },
      h('thead', {}, h('tr', {}, h('th', {}, 'תלמיד/ה'), g.exams.map(e => h('th', { class: 'n', title: e.title }, h('a', { href: `#/e/${enc(e.eid)}` }, short(e.title)))), h('th', { class: 'n' }, 'ממוצע'))),
      h('tbody', {}, g.rows.map(r => h('tr', {}, h('td', {}, h('a', { href: `#/students/${enc(r.pid)}` }, r.name)), r.grades.map((x, i) => r.missing.includes(g.exams[i].eid) ? h('td', { class: 'n miss' }, 'חסר/ה') : cell(x)), cell(r.avg)))),
      h('tfoot', {}, h('tr', {}, h('th', {}, 'ממוצע'), g.exams.map(e => cell(e.avg)), cell(g.avg))))),
    h('p', { class: 'sub' }, `מתחת ל־${LOW} באדום. „חסר/ה”: אין מבחן של התלמיד/ה במבחן הזה.`)));
  const side = h('aside', { class: 'side' }, h('h2', {}, 'הקבוצה במבט אחד'));
  if (g.topics.length) side.append(h('div', { class: 'card' }, h('b', {}, 'לפי נושא, מהקשה'), h('div', { class: 'kinds' }, g.topics.slice(0, 6).map(t => h('div', { class: 'wk' }, h('span', {}, t.topic), h('b', {}, `${t.pct}%`),
    h('span', { class: 'bar2' }, h('i', { class: t.pct < LOW ? 'low' : null, style: `width:${Math.max(2, t.pct)}%` })))))));
  if (g.drops.length) side.append(h('div', { class: 'card' }, h('b', {}, 'מי ירד'), h('p', {}, g.drops.slice(0, 6).map((d, i) => [i ? '. ' : '', h('a', { href: `#/students/${enc(d.pid)}` }, d.name), `: מ־${d.from} ל־${d.to}`]))));
  if (g.others.length) side.append(h('div', { class: 'card' }, h('b', {}, 'במבחנים של הקבוצה, ולא בקבוצה'), h('p', {}, g.others.slice(0, 8).map(o => o.name).join(', ') + '.'),
    h('button', { class: 'ghost', onclick: async () => { try { await api.patchGroup(gid, { add: g.others.map(o => o.pid) }); toast('נוספו לקבוצה.'); again(); } catch (e) { toast(errText(e)); } } }, g.others.length === 1 ? 'להוסיף לקבוצה' : 'להוסיף את כולם')));
  if (free.length) { const sel = h('select', { 'aria-label': 'מבחן בלי קבוצה' }, free.map(e => h('option', { value: e.id }, `${e.title || 'מבחן'}${e.cls ? ' · ' + e.cls : ''}`)));
    side.append(h('div', { class: 'card' }, h('b', {}, 'לשייך מבחן לקבוצה'), sel, h('button', { class: 'ghost', onclick: async () => { try { await api.groupExam(gid, sel.value); toast('המבחן שויך. התלמידים שלו נוספו לקבוצה.'); again(); } catch (e) { toast(errText(e)); } } }, 'לשייך'))); }
  side.append(h('p', { class: 'quiet' }, h('a', { href: '#', onclick: ev => { ev.preventDefault(); newGroup(root, g).catch(e => toast(errText(e))); } }, 'לשנות שם, רמה או תלמידים'), ' · ',
    h('a', { href: '#', onclick: async ev => { ev.preventDefault(); if (!confirm(`למחוק את הקבוצה „${g.name}”? התלמידים והמבחנים נשארים.`)) return; try { await api.delGroup(gid); toast('הקבוצה נמחקה.'); go('#/groups'); } catch (e) { toast(errText(e)); } } }, 'למחוק את הקבוצה')));
  shell(root, h('b', {}, g.name), main, side);
}
