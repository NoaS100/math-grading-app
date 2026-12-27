// The grades table (cloud/design/concepts/grades.html, approved 27.12), at #/e/{eid}/grades. Its one job is to give the
// grades back. The table is the evidence, read from the right: the student, each question, the grade; giving them back is
// the decision, last: "להעתיק למשוב", Excel, the corrected papers. When papers still wait, approving them is the one next
// step. Under it, what the class shows (where points were lost, mistakes that repeat, who to look at, how many answered
// each question). Beside it: how the grades spread, and the question that was hardest for the class.
// Colour, one job each: blue is the grade (and a question's cell, tinted by its score, light to dark, the number written
// in it); red only under 55 and for the hardest question; green approved, yellow waiting. The data: GET …/grades.
import { api } from './api.js';
import { logo } from './chrome.js';
import { h, toast, errText, count } from './dom.js';
import { topNav } from './policy.js';
import { downloadClass, engineOnly } from './download.js';

const enc = encodeURIComponent;
const LOW = 55;
const r0 = n => Math.round(n);
const tint = n => n < LOW ? null : `background:color-mix(in srgb, var(--blue) ${r0(4 + (Math.min(100, n) - LOW) / (100 - LOW) * 28)}%, var(--surface))`;
const avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const BANDS = [[0, 54, 'עד 54'], [55, 64, '55'], [65, 74, '65'], [75, 84, '75'], [85, 94, '85'], [95, 100, '95+']];

function file(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name.replace(/[\\/:*?"<>|]/g, '');
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function copy(text, n) {
  try { await navigator.clipboard.writeText(text); toast(`${n === 1 ? 'הועתקה שורה אחת' : `הועתקו ${n} שורות`}. עכשיו מדביקים במשוב.`); }
  catch { toast('לא הצלחתי להעתיק. אפשר לסמן את הטבלה ולהעתיק.'); }
}

export async function gradesPage(root, eid) {
  const [ex, all] = await Promise.all([api.exam(eid), api.grades(eid)]);
  const qs = (ex.understanding?.questions || []).map(x => x.q);
  const graded = all.filter(r => r.grade != null), waiting = graded.filter(r => !r.approved), approved = graded.filter(r => r.approved), notGraded = all.filter(r => r.grade == null);
  const rows = [...waiting, ...approved, ...notGraded];
  const qAvg = Object.fromEntries(qs.map(q => [q, avg(graded.map(r => r.qs?.[q]?.pct).filter(Number.isFinite))]));
  const pts = Object.fromEntries(qs.map(q => [q, graded.map(r => r.qs?.[q]?.pts).find(Number.isFinite) ?? null]));
  const hard = qs.filter(q => qAvg[q] != null).sort((a, b) => qAvg[a] - qAvg[b])[0];
  const mean = avg((waiting.length ? approved : graded).map(r => r.grade));

  // the table: the student, each question (tinted by its score), the grade, where it is
  const cell = r => qs.map(q => { const x = r.qs?.[q]; if (!x) return h('td', { class: 'q' }, '—');
    return h('td', { class: 'q' + (x.pct < LOW ? ' low' : ''), style: tint(x.pct), title: x.counted ? null : 'לא נספרה בציון' }, r0(x.pct), x.counted ? '' : '*'); });
  const table = h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, 'תלמיד/ה'), qs.map(q => h('th', { class: 'q' + (q === hard && qAvg[q] < 70 ? ' hard' : '') }, `שאלה ${q}`,
      pts[q] != null ? h('small', {}, `${r0(pts[q])} נק׳`) : null, qAvg[q] != null ? h('span', { class: 'qavg', title: `ממוצע ${r0(qAvg[q])}%` }, h('i', { style: `width:${r0(qAvg[q])}%` })) : null)),
      h('th', { class: 'g' }, 'ציון'), h('th', {}))),
    h('tbody', {}, rows.map(r => h('tr', { class: r.grade != null && !r.approved ? 'wait' : null },
      h('td', { class: 'nm' }, h('a', { href: `#/e/${enc(eid)}/s/${enc(r.sid)}` }, h('b', {}, r.name)), r.acc ? h('small', {}, 'הקלה') : null), cell(r),
      h('td', { class: 'g' }, r.grade != null ? h('span', {}, r.grade) : '—'),
      h('td', { class: 'stt' + (r.approved ? '' : ' w') }, h('span', {}, r.approved ? '✓ אושר' : r.grade != null ? 'מחכה לך' : 'עוד לא נבדק'))))),
    graded.length ? h('tfoot', {}, h('tr', {}, h('td', {}, 'ממוצע הכיתה'), qs.map(q => h('td', { class: 'q' + (qAvg[q] != null && qAvg[q] < LOW ? ' low' : ''), style: qAvg[q] != null ? tint(qAvg[q]) : null }, qAvg[q] != null ? r0(qAvg[q]) : '—')),
      h('td', { class: 'g' }, h('span', {}, r0(avg(graded.map(r => r.grade))))), h('td', {}))) : null);

  // giving the grades back: משוב (name, tab, grade), Excel (a CSV with every question), the corrected papers
  const tsv = list => list.map(r => `${r.name}\t${r.grade ?? ''}`).join('\n');
  const csv = () => '\ufeff' + [['שם', ...qs.map(q => `שאלה ${q}`), 'ציון', 'מצב'], ...rows.map(r => [r.name, ...qs.map(q => r.qs?.[q] ? r0(r.qs[q].pct) : ''), r.grade ?? '', r.approved ? 'אושר' : r.grade != null ? 'לא אושר' : 'לא נבדק'])]
    .map(l => l.map(v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(',')).join('\r\n');
  const zip = h('button', { class: 'ghost keep', onclick: async () => { zip.disabled = true; const was = zip.textContent;
    try { const r = await downloadClass(eid, (d, t) => { zip.textContent = `מכין ${d} מתוך ${t}…`; }); toast(`ירד קובץ אחד עם ${count(r.papers, 'מבחן אחד', 'מבחנים')}.`); }
    catch (e) { toast(e?.status ? errText(e) : 'ההורדה לא הצליחה. כדאי לנסות שוב.'); } finally { zip.disabled = false; zip.textContent = was; } } }, 'להוריד את המבחנים המתוקנים');
  const decide = waiting.length || !approved.length
    ? h('div', { class: 'decide' }, h('div', { class: 'go' },
      waiting.length ? h('a', { class: 'ink', href: `#/e/${enc(eid)}/s` }, `לאשר את ${waiting.length === 1 ? 'המבחן הנותר' : `${waiting.length} הנותרים`} ←`) : h('a', { class: 'ink', href: `#/e/${enc(eid)}/upload` }, 'לכיתה ←'),
      graded.length ? h('button', { class: 'ghost keep', id: 'copyAnyway', onclick: () => copy(graded.map(r => `${r.name}\t${r.grade}${r.approved ? '' : '\t(לא אושר)'}`).join('\n'), graded.length) }, 'להעתיק בכל זאת') : null,
      graded.length ? h('span', { class: 'note' }, '„להעתיק בכל זאת”: גם הציונים שעוד לא אושרו, מסומנים.') : null))
    : h('div', { class: 'decide' }, h('span', { class: 'q' }, 'להחזיר את הציונים'), h('div', { class: 'go' },
      h('button', { class: 'ink', id: 'copy', onclick: () => copy(tsv(approved), approved.length) }, 'להעתיק למשוב'),
      h('button', { class: 'ghost keep', id: 'csv', onclick: () => { file(`${ex.title}${ex.cls ? ' ' + ex.cls : ''} - ציונים.csv`, csv(), 'text/csv;charset=utf-8'); toast('הטבלה ירדה. אפשר לפתוח אותה באקסל.'); } }, 'להוריד לאקסל'),
      zip, h('span', { class: 'note' }, '„להעתיק למשוב”: שם וציון בכל שורה, מוכן להדבקה.')));

  const what = waiting.length ? [h('h1', {}, waiting.length === 1 ? 'עוד מבחן אחד מחכה לך' : `עוד ${waiting.length} מבחנים מחכים לך`),
      h('p', {}, 'הציונים שלהם עוד יכולים להשתנות.', mean != null && approved.length ? ` ממוצע ${approved.length === 1 ? 'המבחן שאושר' : `${approved.length} המבחנים שאושרו`}: ${r0(mean)}.` : '', notGraded.length ? ` ${count(notGraded.length, 'מבחן אחד עוד לא נבדק', 'מבחנים עוד לא נבדקו')}.` : '')]
    : approved.length ? [h('h1', {}, 'ממוצע ', h('em', {}, r0(mean))), h('p', {}, `${approved.length === all.length ? (all.length === 1 ? 'המבחן אושר' : `כל ${all.length} המבחנים אושרו`) : count(approved.length, 'מבחן אחד אושר', 'מבחנים אושרו')}. נשאר להחזיר את הציונים ואת המבחנים המתוקנים.${notGraded.length ? ` ${count(notGraded.length, 'מבחן אחד עוד לא נבדק', 'מבחנים עוד לא נבדקו')}.` : ''}`)]
    : [h('h1', {}, 'עוד אין ציונים'), h('p', {}, 'כשמבחנים ייבדקו, הם יופיעו כאן.')];
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' },
      waiting.length ? null : approved.length ? h('span', { class: 'dn' }, `✓ ${count(approved.length, 'מבחן אחד אושר', 'מבחנים אושרו')}`) : null,
      h('span', { class: 'on' }, 'טבלת ציונים'), waiting.length ? h('span', {}, `${approved.length} מתוך ${all.length} אושרו`) : null)),
    h('div', { class: 'what' }, what),
    graded.length ? h('p', { class: 'legend2', 'aria-hidden': 'true' }, 'כל משבצת: האחוז בשאלה ', [8, 18, 30].map(p => h('i', { style: `background:color-mix(in srgb,var(--blue) ${p}%,var(--surface))` })),
      ' גבוה יותר, כהה יותר · ', h('i', { style: 'background:color-mix(in srgb,var(--red) 16%,var(--surface))' }), ` מתחת ל־${LOW}`, qs.some(q => graded.some(r => r.qs?.[q] && !r.qs[q].counted)) ? ' · * לא נספרה בציון' : '') : null,
    h('div', { class: 'tbl' }, table), graded.length ? insightsOf(eid, qs, graded, qAvg) : null, decide);

  // beside it: how the grades spread, and the hardest question with its most repeated mistake
  const side = h('aside', { class: 'side' }, h('h2', {}, 'הכיתה במבט אחד'));
  if (graded.length) {
    const n = BANDS.map(([a, b]) => graded.filter(r => r.grade >= a && r.grade <= b).length), top = Math.max(1, ...n);
    side.append(h('div', { class: 'card' }, h('b', {}, 'איך הציונים התפזרו'),
      h('div', { class: 'hist', role: 'img', 'aria-label': 'מספר התלמידים בכל טווח ציונים: ' + BANDS.map(([a, b], i) => `${a}–${b}: ${n[i]}`).join(', ') },
        n.map((k, i) => h('div', { class: i === 0 ? 'lo' : null, style: `height:${k ? Math.max(4, r0(k / top * 100)) : 0}%`, title: `${BANDS[i][0]}–${BANDS[i][1]}: ${k}` }, k ? h('b', {}, k) : null))),
      h('div', { class: 'hist-x', 'aria-hidden': 'true' }, BANDS.map(([, , t], i) => h('span', { class: i === 0 ? 'lo' : null }, t)))));
  }
  if (hard != null && qAvg[hard] < 70) {
    const why = h('p', {}, `ממוצע ${r0(qAvg[hard])}% בשאלה.`);
    side.append(h('div', { class: 'card hard' }, h('b', {}, `הכי קשה לכיתה: שאלה ${hard}`), why, h('a', { href: `#/e/${enc(eid)}/q/${hard}` }, `לשאלה ${hard}`)));
    api.flow(eid, hard).then(f => { const it = f.items.filter(i => i.tier === 'shared').sort((a, b) => b.members.length - a.members.length)[0];
      if (it) why.append(` הטעות שחזרה הכי הרבה: ${it.why || it.stepName || `סעיף ${it.part}`}, אצל ${it.members.length} תלמידים.`); }).catch(() => {});
  }
  root.replaceChildren(h('div', { class: 'app gr' }, h('header', { class: 'bar' }, logo(),
    h('span', { class: 'crumb' }, h('a', { href: '#/exams' }, 'המבחנים שלי'), ' › ', h('a', { href: `#/e/${enc(eid)}` }, ex.title, ex.cls ? ` · ${ex.cls}` : ''), ' › ', h('b', {}, 'טבלת ציונים')), topNav('exams')), main, side));
}

/* what the class shows, under the table: filled as the papers and the flow of each question come in */
function insightsOf(eid, qs, graded, qAvg) {
  const card = (title, cls) => { const body = h('div', { class: 'ib-body' }, h('p', { class: 'wait' }, 'נאסף…')); return { body, el: h('section', { class: 'ins ' + (cls || '') }, h('h2', {}, title), body) }; };
  const lost = card('איפה ירדו הכי הרבה נקודות'), rep = card('טעויות שחוזרות'), look = card('כדאי לשים לב'), took = card('כמה ענו על כל שאלה');
  const qLink = (q, text) => h('a', { href: `#/e/${enc(eid)}/q/${q}` }, text);
  // who to look at: under 55, and far under the class
  const mean = avg(graded.map(r => r.grade)), low = graded.filter(r => r.grade < LOW).sort((a, b) => a.grade - b.grade);
  const far = graded.filter(r => r.grade >= LOW && mean != null && r.grade <= mean - 15);
  look.body.replaceChildren(...(low.length || far.length ? [
    low.length ? h('p', {}, `מתחת ל־${LOW}: `, ...low.flatMap((r, i) => [i ? ', ' : '', h('a', { href: `#/e/${enc(eid)}/s/${enc(r.sid)}` }, `${r.name} (${r.grade})`)])) : null,
    far.length ? h('p', {}, 'רחוק מהממוצע של הכיתה: ', ...far.flatMap((r, i) => [i ? ', ' : '', h('a', { href: `#/e/${enc(eid)}/s/${enc(r.sid)}` }, `${r.name} (${r.grade})`)])) : null].filter(Boolean)
    : [h('p', {}, `אין תלמיד/ה מתחת ל־${LOW}, ואף אחד לא רחוק מהממוצע.`)]));
  // how many answered each question (when the students choose)
  const ans = qs.map(q => ({ q, n: graded.filter(r => r.qs?.[q]).length })).filter(x => x.n);
  took.body.replaceChildren(h('div', { class: 'took' }, ans.map(x => h('div', { class: 'tk' }, qLink(x.q, `שאלה ${x.q}`),
    h('span', { class: 'bar2' }, h('i', { style: `width:${r0(x.n / graded.length * 100)}%` })), h('small', {}, `${x.n} מתוך ${graded.length}${qAvg[x.q] != null ? ` · ממוצע ${r0(qAvg[x.q])}` : ''}`)))));
  // where points were lost: each part, the average lost of the question (% of the question), and by how many
  Promise.all([engineOnly(), api.papers(eid)]).then(([G, papers]) => {
    const per = new Map();
    for (const s of papers) for (const [q, r] of Object.entries(s.results || {})) { if (!r?.parts) continue;
      for (const p of G.score(r).parts) { const k = `${q}|${p.part}`, x = per.get(k) || { q: +q, part: p.part, lost: [], max: p.max };
        x.lost.push(Math.max(0, (p.max || 0) - (p.got || 0))); per.set(k, x); } }
    const top = [...per.values()].map(x => ({ ...x, avg: avg(x.lost), who: x.lost.filter(v => v > 0).length })).filter(x => x.avg > 0).sort((a, b) => b.avg - a.avg).slice(0, 4);
    lost.body.replaceChildren(...(top.length ? [h('ol', { class: 'lostl' }, top.map(x => h('li', {}, qLink(x.q, `שאלה ${x.q}, סעיף ${x.part}`),
      h('span', {}, ` · בממוצע ירדו ${r0(x.avg * 10) / 10}% מתוך ${r0(x.max)}%, אצל ${x.who} מתוך ${x.lost.length}`))))] : [h('p', {}, 'כמעט לא ירדו נקודות. יפה!')]));
  }).catch(() => lost.body.replaceChildren(h('p', {}, 'לא הצלחתי לאסוף את זה עכשיו.')));
  // mistakes that repeat: the class decisions of every question, the ones of the most students first
  Promise.all(qs.map(q => api.flow(eid, q).then(f => f.items.filter(i => i.tier === 'shared' && i.members.length > 1).map(i => ({ ...i, q }))).catch(() => []))).then(lists => {
    const all = lists.flat().sort((a, b) => b.members.length - a.members.length).slice(0, 4);
    rep.body.replaceChildren(...(all.length ? [h('ul', { class: 'repl' }, all.map(i => h('li', {}, h('b', {}, i.why || i.stepName || `סעיף ${i.part}`),
      h('span', {}, ` · שאלה ${i.q}, סעיף ${i.part}, אצל ${i.members.length} תלמידים`), ' ', qLink(i.q, 'לשאלה'))))] : [h('p', {}, 'אין טעות שחזרה אצל יותר מתלמיד/ה אחד/ת.')]));
  });
  const choose = ans.some(x => x.n < graded.length);   // only when the students chose questions
  return h('div', { class: 'insights', 'aria-label': 'מה הכיתה מראה' }, lost.el, rep.el, look.el, choose ? took.el : null);
}
