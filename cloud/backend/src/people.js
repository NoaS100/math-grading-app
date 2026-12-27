// The class list (people/*: { name, units, active }) and "של מי כל מבחן?" (cloud/design/concepts/upload.html, approved 27.12):
// each file's name against the list, as the app does it (app/screens-people.js matchPerson): an exact name is sure; a
// near one, a student who already has a paper here, a level that is not the exam's, or two files for one student are in
// doubt, with the reason; a file with no name she knows becomes a new student. Also who of the group has no paper yet.

export const norm = t => String(t || '').replace(/\.(pdf|jpe?g|png)$/i, '').replace(/[_\-.,()]+/g, ' ').replace(/["'״׳`]/g, '').replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim();
const toks = t => norm(t).split(' ').filter(Boolean);
const units = u => `${u} יח״ל`;

/** how near a file's name is to a student's: 1 the same, else the share of words that agree (a word may be cut short) */
function near(file, name) {
  const a = toks(file), b = toks(name); if (!a.length || !b.length) return 0;
  if (a.join(' ') === b.join(' ')) return 1;
  const hit = a.filter(w => b.some(x => x === w || (w.length >= 1 && x.startsWith(w)) || (x.length >= 2 && w.startsWith(x)))).length;
  return hit / Math.max(a.length, b.length) * 0.9;
}

/** files: their names; people: the class list; papers: the exam's papers; examUnits: the exam's level */
export function match(files, people, papers, examUnits) {
  const had = new Map(papers.filter(s => s.pid).map(s => [s.pid, s]));
  const rows = files.map(f => {
    const ranked = people.map(p => ({ p, s: near(f, p.name) })).filter(x => x.s >= 0.4).sort((a, b) => b.s - a.s);
    const best = ranked[0], sure = best?.s === 1;
    return { file: f, name: norm(f) || 'תלמיד/ה', pid: best ? best.p.id : null, sure, options: ranked.slice(0, 5).map(x => x.p.id) };
  });
  const count = new Map(); for (const r of rows) if (r.pid) count.set(r.pid, (count.get(r.pid) || 0) + 1);
  const nameOf = id => people.find(p => p.id === id)?.name || '';
  for (const r of rows) {
    const p = people.find(x => x.id === r.pid);
    r.why = !r.pid ? (people.length ? 'לא מצאתי שם כזה ברשימת הכיתה. אפשר לבחור מהרשימה, או תלמיד/ה חדש/ה.' : '')
      : count.get(r.pid) > 1 ? `עוד קובץ כאן נראה של ${nameOf(r.pid)}. כדאי לבדוק של מי כל אחד.`
      : had.has(r.pid) ? `כבר יש ל${nameOf(r.pid)} מבחן כאן. אם זו סריקה חדשה של אותו מבחן: „להחליף את הסריקה”.`
      : examUnits && p?.units && p.units !== examUnits ? `ברשימה רשום ${units(p.units)}, והשאלון של ${units(examUnits)}.`
      : !r.sure ? 'השם לא זהה בדיוק. כדאי לוודא שזה התלמיד/ה הנכון/ה.' : '';
    r.had = r.pid && had.has(r.pid) ? had.get(r.pid).id : null;
  }
  return rows;
}

/** who of the exam's group has no paper here yet */
export function missing(people, papers, examUnits) {
  const has = new Set(papers.map(s => s.pid).filter(Boolean));
  return people.filter(p => p.active !== false && (!examUnits || !p.units || p.units === examUnits) && !has.has(p.id)).map(p => ({ id: p.id, name: p.name }));
}
