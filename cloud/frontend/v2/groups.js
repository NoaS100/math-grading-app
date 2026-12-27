// "הקבוצות" (the owner, 28.12): the students she teaches together, e.g. "יא 5 · 5 יח״ל", for a school year, and a look
// across the group's exams rather than one exam at a time. #/groups the list, and groups she can make from exams that have
// none (one press); #/groups/new a group by hand; #/groups/{gid} every member's grade in every exam, the exam averages,
// the topics from the weakest, who has no paper, and students of its exams who are not in it. The data: /groups.
import { api } from './api.js';
import { h, toast, errText, count } from './dom.js';
import { topNav } from './policy.js';
import { yearName, yearOf, hebYear } from './settings.js';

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

const SVG = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
/** the group's exams, a small line of their averages (the low line dashed); aria-hidden: the last average is written beside */
function line(avgs) {
  const svg = sv('svg', { viewBox: '0 0 160 40', 'aria-hidden': 'true' }), xs = avgs.filter(x => x != null);
  const y = g => 36 - (Math.max(30, Math.min(100, g)) - 30) / 70 * 32;
  svg.append(sv('line', { x1: 0, y1: y(LOW), x2: 160, y2: y(LOW) }));
  if (xs.length) { const x = i => xs.length === 1 ? 152 : 8 + i * (144 / (xs.length - 1));
    if (xs.length > 1) svg.append(sv('polyline', { points: xs.map((g, i) => `${x(i)},${y(g)}`).join(' ') }));
    svg.append(sv('circle', { cx: x(xs.length - 1), cy: y(xs.at(-1)), r: 3.5 })); }
  return svg;
}
const HIDE = 'bodeket.groups.later';
const later = () => { try { return JSON.parse(localStorage.getItem(HIDE) || '[]'); } catch { return []; } };

export async function groupsPage(root, gid) {
  if (gid === 'new') return newGroup(root);
  if (gid) return oneGroup(root, gid);
  const [d, people] = await Promise.all([api.groups(), api.people().catch(() => [])]), again = () => groupsPage(root);
  const nameOf = id => people.find(p => p.id === id)?.name;
  const main = h('main', {}, where(d.groups.length),
    h('div', { class: 'ttl' }, h('div', { class: 'what' }, h('h1', {}, 'הקבוצות שלי'), h('p', {}, 'בקבוצה רואים את כל המבחנים שלה יחד: מי עלה, מי ירד, ואיזה נושא קשה לכולם.')),
      h('a', { class: 'ghost btnlink', href: '#/groups/new' }, '+ קבוצה חדשה')));
  const hidden = later();
  for (const x of d.suggested.filter(x => !hidden.includes(x.name)).slice(0, 2)) { const names = x.members.map(nameOf).filter(Boolean);
    main.append(h('div', { class: 'sugg' }, h('b', {}, `${x.name}: קבוצה חדשה?`),
      h('p', {}, `${count(x.members.length, 'תלמיד/ה אחד/ת', 'תלמידים')} ב${x.exams.length === 1 ? `מבחן „${x.exams[0].title}”` : `־${x.exams.length} מבחנים`}, שעוד לא בקבוצה:`),
      h('div', { class: 'who' }, names.slice(0, 4).map(n => h('span', {}, n)), names.length > 4 ? h('span', {}, `ועוד ${names.length - 4}`) : null),
      h('div', { class: 'go' }, h('button', { class: 'ink', onclick: async () => { try { const g = await api.newGroup({ name: x.name, units: x.units, year: x.year, members: x.members, exams: x.exams.map(e => e.eid) }); toast('הקבוצה נוצרה.'); go(`#/groups/${enc(g.id)}`); } catch (e) { toast(errText(e)); } } }, 'ליצור את הקבוצה'),
        h('button', { class: 'ghost', onclick: () => { try { localStorage.setItem(HIDE, JSON.stringify([...later(), x.name].slice(-50))); } catch {} again(); } }, 'לא עכשיו')))); }
  if (!d.groups.length) main.append(h('div', { class: 'grp' }, h('h2', {}, 'עוד אין קבוצות'), h('p', { class: 'empty' }, d.suggested.length ? 'אפשר ליצור קבוצה מהמבחנים שכבר בדקת, למעלה, או קבוצה חדשה.' : 'אפשר ליצור קבוצה חדשה ולבחור את התלמידים שלה.')));
  const years = [...new Set(d.groups.map(g => g.year))].sort((a, b) => b - a);
  for (const y of years) main.append(h('div', { class: 'glist' }, years.length > 1 ? h('h2', { class: 'yh' }, yearName(y)) : null, d.groups.filter(g => g.year === y).map(g =>
    h('a', { class: 'gcard', href: `#/groups/${enc(g.id)}` }, h('b', {}, g.name),
      h('p', {}, [count(g.members, 'תלמיד/ה אחד/ת', 'תלמידים'), count(g.exams, 'מבחן אחד', 'מבחנים'), g.last ? `האחרון: ${g.last.title}` : 'עוד אין מבחן'].join(' · ')),
      line(g.avgs || []), h('span', { class: 'avg' + (g.last?.avg != null && g.last.avg < LOW ? ' low' : '') }, g.last?.avg ?? '—', h('small', {}, 'ממוצע אחרון'))))));
  shell(root, h('b', {}, 'הקבוצות'), main, h('aside', { class: 'side' }, h('h2', {}, 'איך זה עובד'),
    h('p', { class: 'how' }, 'מבחן שייך לקבוצה אחת. כשמשייכים מבחן לקבוצה, התלמידים שלו נכנסים אליה.'),
    h('p', { class: 'how small' }, 'תלמיד/ה יכול/ה להיות בכמה קבוצות. מחיקת קבוצה לא מוחקת תלמידים או מבחנים.')));
}

/* ------------------------------------------------------------ a new group: the details in one row, the students by class */
async function newGroup(root, edit = null) {
  const people = (await api.people()).filter(p => p.active !== false);
  const name = h('input', { type: 'text', maxlength: 80, value: edit?.name || '', 'aria-label': 'שם הקבוצה', placeholder: 'למשל: יא 5 · 5 יח״ל' });
  const lvl = h('select', { 'aria-label': 'רמה' }, [['', 'בלי רמה'], ['5', '5 יח״ל'], ['4', '4 יח״ל'], ['3', '3 יח״ל']].map(([v, t]) => h('option', { value: v, selected: (edit?.units || '') === v ? '' : null }, t)));
  const now = yearOf(), yr = h('select', { 'aria-label': 'שנת הלימודים' }, [now + 1, now, now - 1, now - 2].map(y => h('option', { value: y, selected: (edit?.year ?? now) === y ? '' : null }, hebYear(y))));
  const chosen = new Set(edit?.rows?.map(r => r.pid) || []);
  const boxes = h('div', { class: 'classes' });
  const save = h('button', { class: 'ink', onclick: () => doSave() });
  const sayN = () => { save.textContent = `${edit ? 'לשמור' : 'ליצור את הקבוצה'}${chosen.size ? ` · ${count(chosen.size, 'תלמיד/ה אחד/ת', 'תלמידים')}` : ''}`; };
  const chip = p => { const c = h('button', { type: 'button', class: 'chip2' + (chosen.has(p.id) ? ' on' : ''), 'aria-pressed': String(chosen.has(p.id)), onclick: () => {
    chosen.has(p.id) ? chosen.delete(p.id) : chosen.add(p.id); c.classList.toggle('on', chosen.has(p.id)); c.setAttribute('aria-pressed', String(chosen.has(p.id))); sayN(); } }, p.name); return c; };
  const draw = () => {
    const u = lvl.value, xs = people.filter(p => !u || !p.units || p.units === u || chosen.has(p.id));
    const by = new Map(); for (const p of xs) { const k = p.hr || ''; (by.get(k) || by.set(k, []).get(k)).push(p); }
    boxes.replaceChildren(...[...by.entries()].sort(([a], [b]) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b, 'he')).map(([hr, ps]) => h('div', { class: 'cls' },
      h('h3', {}, `${hr || 'בלי כיתה'} · ${ps.length}`, h('button', { type: 'button', onclick: () => { const all = ps.every(p => chosen.has(p.id)); for (const p of ps) all ? chosen.delete(p.id) : chosen.add(p.id); draw(); sayN(); } },
        ps.every(p => chosen.has(p.id)) ? 'להוריד את כולם' : `לבחור את כל ${hr || 'הרשימה'}`)),
      h('div', { class: 'chips' }, ps.map(chip)))));
  };
  lvl.addEventListener('change', draw); draw(); sayN();
  async function doSave() {
    if (!name.value.trim()) { toast('צריך שם לקבוצה.'); name.focus(); return; }
    try { const b = { name: name.value, units: lvl.value, year: +yr.value, members: [...chosen] };
      const g = edit ? await api.patchGroup(edit.id, b) : await api.newGroup(b); toast(edit ? 'נשמר.' : 'הקבוצה נוצרה.'); go(`#/groups/${enc(edit ? edit.id : g.id)}`); } catch (e) { toast(errText(e)); } }
  const main = h('main', {}, h('div', { class: 'what' }, h('h1', {}, edit ? `לשנות את ${edit.name}` : 'קבוצה חדשה')),
    h('div', { class: 'panel' }, h('div', { class: 'row3' }, h('label', { class: 'fl2' }, h('b', {}, 'שם'), name), h('label', { class: 'fl2' }, h('b', {}, 'רמה'), lvl), h('label', { class: 'fl2' }, h('b', {}, 'שנה'), yr))),
    h('div', { class: 'panel' }, h('h2', { style: 'margin:0' }, 'מי בקבוצה'), people.length ? [h('p', { class: 'sub0' }, 'לפי כיתה. אפשר לבחור כיתה שלמה.'), boxes] : h('p', { class: 'sub0' }, 'עוד אין תלמידים. הם נוספים כשמעלים מבחן, או ב„התלמידים”.')),
    h('div', { class: 'decide' }, h('div', { class: 'go' }, save, h('a', { class: 'ghost btnlink keep', href: edit ? `#/groups/${enc(edit.id)}` : '#/groups' }, 'ביטול'))));
  shell(root, h('b', {}, edit ? edit.name : 'קבוצה חדשה'), main, h('aside', { class: 'side' }, h('h2', {}, 'רמה'), h('p', { class: 'how' }, 'כשבוחרים רמה, הרשימה מראה רק את התלמידים שלה (ומי שכבר נבחר/ה).')));
}

/* ------------------------------------------------------------ one group: the one thing to know, then the table */
const tint = n => n == null || n < LOW ? null : `background:color-mix(in srgb, var(--blue) ${Math.round(4 + (Math.min(100, n) - LOW) / (100 - LOW) * 28)}%, var(--surface))`;
const dm = d => { const m = String(d || '').match(/^\d{4}-(\d{2})-(\d{2})/); return m ? `${+m[2]}.${+m[1]}` : ''; };
function insight(g) {
  const weak = g.topics[0], drops = g.drops;
  if (!weak && !drops.length) return null;
  const head = weak && weak.pct < 70 ? `${weak.topic} ${weak.pct < LOW ? 'קשה לכולם' : 'הכי קשה בקבוצה'}: ${weak.pct}% בממוצע` : drops.length ? `${count(drops.length, 'תלמיד/ה אחד/ת ירד/ה', 'תלמידים ירדו')} במבחן האחרון` : 'אין נושא שקשה לקבוצה';
  const more = drops.length ? `${weak && weak.pct < 70 ? (drops.length === 1 ? 'ותלמיד/ה אחד/ת ירד/ה' : `ו־${drops.length} תלמידים ירדו`) + ' ביותר מ־10: ' : 'ביותר מ־10: '}${drops.slice(0, 4).map(d => d.name).join(', ')}${drops.length > 4 ? ' ועוד' : ''}.` : weak && weak.pct >= 70 ? `הכי נמוך: ${weak.topic}, ${weak.pct}% בממוצע, בכל המבחנים של הקבוצה.` : weak ? 'בכל המבחנים של הקבוצה יחד.' : '';
  return h('div', { class: 'insight' }, h('span', { class: 'k' }, 'מה לדעת על הקבוצה'), h('h2', {}, head), more ? h('p', {}, more) : null);
}
async function oneGroup(root, gid) {
  const [g, all] = await Promise.all([api.group(gid), api.exams()]);
  const again = () => oneGroup(root, gid);
  const free = all.filter(e => !e.gid && !e.deleted);
  const cell = (x, d) => h('td', { class: 'c' + (x != null && x < LOW ? ' low' : '') + (x == null ? ' none' : ''), style: tint(x) }, x ?? '—',
    d != null && Math.abs(d) >= 10 ? h('span', { class: d > 0 ? 'up' : 'dn', title: d > 0 ? 'עלה/תה מהמבחן הקודם' : 'ירד/ה מהמבחן הקודם' }, `${d > 0 ? '↑' : '↓'}${Math.abs(d)}`) : null);
  const main = h('main', {}, h('div', { class: 'what' }, h('h1', {}, g.name),
    h('p', {}, [units(g.units), hebYear(g.year), count(g.rows.length, 'תלמיד/ה אחד/ת', 'תלמידים'), count(g.exams.length, 'מבחן אחד', 'מבחנים')].filter(Boolean).join(' · '), g.avg != null ? `. הממוצע: ${g.avg}.` : '.')));
  const ins = insight(g); if (ins) main.append(ins);
  if (!g.exams.length) main.append(h('div', { class: 'grp' }, h('h2', {}, 'עוד אין מבחנים בקבוצה'), h('p', { class: 'empty' }, 'אפשר לשייך מבחן מהרשימה בצד, או לבחור את הקבוצה כשבונים מבחן.')));
  else main.append(h('div', { class: 'mx' }, h('table', { class: 'gm' },
      h('thead', {}, h('tr', {}, h('th', {}, 'תלמיד/ה'), g.exams.map(e => h('th', { class: 'c', title: e.title }, h('a', { href: `#/e/${enc(e.eid)}` }, e.title.length > 18 ? e.title.slice(0, 17) + '…' : e.title), e.date ? h('small', {}, dm(e.date)) : null)), h('th', { class: 'c' }, 'ממוצע'))),
      h('tbody', {}, g.rows.map(r => h('tr', {}, h('td', {}, h('a', { href: `#/students/${enc(r.pid)}` }, r.name)),
        r.grades.map((x, i) => r.missing.includes(g.exams[i].eid) ? h('td', { class: 'c miss' }, 'חסר/ה') : cell(x, r.delta?.[i])), h('td', { class: 'g' }, r.avg ?? '—')))),
      h('tfoot', {}, h('tr', {}, h('th', {}, 'ממוצע'), g.exams.map(e => h('td', { class: 'c' }, e.avg ?? '—')), h('td', { class: 'g' }, g.avg ?? '—'))))),
    h('p', { class: 'legend3' }, `כהה יותר: ציון גבוה יותר. אדום: מתחת ל־${LOW}. החץ: מה השתנה מהמבחן הקודם, 10 ומעלה. „חסר/ה”: אין מבחן.`));
  const side = h('aside', { class: 'side' }, h('h2', {}, 'הקבוצה במבט אחד'));
  if (g.topics.length) side.append(h('div', { class: 'card' }, h('b', {}, 'לפי נושא, מהקשה'), h('div', { class: 'topics' }, g.topics.slice(0, 6).map(t =>
    h('div', { class: 'tp2' + (t.pct < LOW ? ' low' : ''), style: `--w:${Math.max(2, t.pct)}%` }, h('span', {}, t.topic), h('b', {}, `${t.pct}%`), h('i'))))));
  if (g.others.length) side.append(h('div', { class: 'card' }, h('b', {}, 'במבחנים של הקבוצה, ולא בקבוצה'), h('p', {}, g.others.slice(0, 8).map(o => o.name).join(', ') + '.'),
    h('button', { class: 'ghost', onclick: async () => { try { await api.patchGroup(gid, { add: g.others.map(o => o.pid) }); toast('נוספו לקבוצה.'); again(); } catch (e) { toast(errText(e)); } } }, g.others.length === 1 ? 'להוסיף לקבוצה' : 'להוסיף את כולם')));
  if (free.length) { const sel = h('select', { 'aria-label': 'מבחן בלי קבוצה' }, free.map(e => h('option', { value: e.id }, `${e.title || 'מבחן'}${e.cls ? ' · ' + e.cls : ''}`)));
    side.append(h('div', { class: 'card' }, h('b', {}, 'לשייך מבחן לקבוצה'), h('p', {}, free.length === 1 ? `„${free[0].title || 'מבחן'}” עוד בלי קבוצה.` : `${free.length} מבחנים עוד בלי קבוצה.`), sel,
      h('button', { class: 'ghost', onclick: async () => { try { await api.groupExam(gid, sel.value); toast('המבחן שויך. התלמידים שלו נוספו לקבוצה.'); again(); } catch (e) { toast(errText(e)); } } }, 'לשייך'))); }
  side.append(h('p', { class: 'quiet' }, h('a', { href: '#', onclick: ev => { ev.preventDefault(); newGroup(root, g).catch(e => toast(errText(e))); } }, 'לשנות שם, רמה או תלמידים'), ' · ',
    h('a', { href: '#', onclick: async ev => { ev.preventDefault(); if (!confirm(`למחוק את הקבוצה „${g.name}”? התלמידים והמבחנים נשארים.`)) return; try { await api.delGroup(gid); toast('הקבוצה נמחקה.'); go('#/groups'); } catch (e) { toast(errText(e)); } } }, 'למחוק את הקבוצה')));
  shell(root, [h('a', { href: '#/groups' }, 'הקבוצות'), ' › ', h('b', {}, g.name)], main, side);
}
