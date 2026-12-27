// The class list (people/*: { name, units, active }) and "של מי כל מבחן?" (cloud/design/concepts/upload.html, approved 27.12):
// each file's name against the list, as the app does it (app/screens-people.js matchPerson): an exact name is sure; a
// near one, a student who already has a paper here, a level that is not the exam's, or two files for one student are in
// doubt, with the reason; a file with no name she knows becomes a new student. Also who of the group has no paper yet.
import { G } from './grading.js';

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

/* ------------------------------------------------------------ "התלמידים" (cloud/design/concepts/students.html, approved 27.12) */

/** every graded paper of each student, across her exams: { pid → [{ eid, sid, title, date, grade, approved, topics: { topic → pct } }] } */
export function papersByPerson(exams, papersOf) {
  const out = {};
  for (const ex of exams.filter(e => !e.deleted && e.status === 'ready')) {
    const topic = Object.fromEntries((ex.understanding?.questions || []).map(q => [q.q, q.topic || '']));
    for (const s of papersOf(ex.id) || []) {
      if (!s.pid) continue;
      const done = s.status === 'review' || s.status === 'approved', g = done ? G.grade(s.results || {}, s, ex) : null;
      const topics = {};
      if (done) for (const r of Object.values(s.results || {}).filter(r => r?.parts)) { const t = topic[r.q]; if (t) (topics[t] ||= []).push(G.score(r).pct); }
      (out[s.pid] ||= []).push({ eid: ex.id, sid: s.id, title: ex.title || 'מבחן', cls: ex.cls || '', date: ex.date || '', created: ex.created || 0,
        grade: g?.round ?? null, approved: s.status === 'approved', topics: Object.fromEntries(Object.entries(topics).map(([t, xs]) => [t, xs.reduce((a, b) => a + b, 0) / xs.length])) });
    }
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.created - b.created);
  return out;
}

/** the class: a row per student, by level; a doubled name; who dropped in their last exam; who has no paper in the last exam */
export function roster(people, exams, papersOf) {
  const by = papersByPerson(exams, papersOf);
  const rows = people.map(p => { const xs = (by[p.id] || []).filter(x => x.grade != null);
    return { id: p.id, name: p.name, hr: p.hr || '', units: p.units || '', note: p.note || '', active: p.active !== false, distinct: p.distinct || [],
      exams: (by[p.id] || []).length, last: xs.at(-1)?.grade ?? null, trend: xs.slice(-6).map(x => x.grade) }; })
    .sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const seen = new Map(), doubles = [];
  const apart = (a, b) => (people.find(p => p.id === a)?.distinct || []).includes(b) || (people.find(p => p.id === b)?.distinct || []).includes(a);
  for (const p of people) { const k = norm(p.name); if (seen.has(k) && !apart(seen.get(k), p.id)) doubles.push([seen.get(k), p.id]); else if (!seen.has(k)) seen.set(k, p.id); }
  const drops = rows.filter(r => r.trend.length >= 2 && r.trend.at(-2) - r.trend.at(-1) >= 5).map(r => ({ id: r.id, name: r.name, from: r.trend.at(-2), to: r.trend.at(-1) }));
  const ready = exams.filter(e => !e.deleted && e.status === 'ready' && (papersOf(e.id) || []).length).sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.created - a.created)[0];
  const miss = ready ? missing(people, papersOf(ready.id) || [], ready.units || '') : [];
  return { rows, doubles, drops, lastExam: ready ? { eid: ready.id, title: ready.title, missing: miss } : null };
}

/** one student: the year, by topic across the exams, every exam */
export function person(p, exams, papersOf) {
  const xs = papersByPerson(exams, papersOf)[p.id] || [];
  const acc = {};
  for (const x of xs) for (const [t, v] of Object.entries(x.topics)) (acc[t] ||= []).push(v);
  const topics = Object.entries(acc).map(([topic, v]) => ({ topic, pct: Math.round(v.reduce((a, b) => a + b, 0) / v.length) })).sort((a, b) => b.pct - a.pct);
  return { id: p.id, name: p.name, hr: p.hr || '', units: p.units || '', note: p.note || '', active: p.active !== false, exams: xs, topics };
}
