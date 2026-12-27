// Study groups (the owner, 28.12): the students she teaches together, e.g. "יא 5 · 5 יח״ל", for one school year. A group
// has members (people ids) and exams (an exam has gid). The group page looks across its exams, not one exam at a time:
// every member's grade in every exam, the exam averages in order, the topics, and who has no paper in an exam.
import { papersByPerson } from './people.js';

export const yearOf = t => { const d = new Date(t || Date.now()); return d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1; };
const avg = xs => xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;

/** a group's own fields, cleaned (name required) */
export function fields(b, { partial = false } = {}) {
  const out = {};
  if (!partial || b.name != null) { out.name = String(b.name || '').trim().slice(0, 80); if (!out.name) throw Object.assign(new Error('name is required'), { code: 'bad' }); }
  if (!partial || b.units != null) out.units = ['', '3', '4', '5'].includes(String(b.units ?? '')) ? String(b.units ?? '') : '';
  if (!partial || b.year != null) out.year = Number.isInteger(+b.year) && +b.year > 2000 ? +b.year : yearOf();
  if (b.members != null) out.members = [...new Set((Array.isArray(b.members) ? b.members : []).map(String))].slice(0, 300);
  if (b.note != null) out.note = String(b.note).slice(0, 1000);
  return out;
}

/** the list: each group with how many students and exams, and how the last exam went */
export function list(groups, exams, papersOf) {
  return groups.map(g => {
    const exs = exams.filter(e => e.gid === g.id && !e.deleted).sort(byDate), ready = exs.filter(e => e.status === 'ready');
    const by = papersByPerson(ready, papersOf), members = g.members || [];
    const avgs = ready.map(e => avg(members.map(pid => (by[pid] || []).find(x => x.eid === e.id)?.grade).filter(x => x != null)));   // each exam's average, in order
    const last = ready.at(-1), lastGraded = last ? members.filter(pid => (by[pid] || []).some(x => x.eid === last.id && x.grade != null)).length : 0;
    return { id: g.id, name: g.name, units: g.units || '', year: g.year, members: members.length, exams: exs.length, avgs,
      last: last ? { eid: last.id, title: last.title || 'מבחן', avg: avgs.at(-1), graded: lastGraded } : null };
  }).sort((a, b) => b.year - a.year || a.name.localeCompare(b.name, 'he'));
}
const byDate = (a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (a.created || 0) - (b.created || 0);

/** one group across its exams */
export function summary(g, people, exams, papersOf) {
  const exs = exams.filter(e => e.gid === g.id && !e.deleted).sort(byDate);
  const by = papersByPerson(exs, papersOf), name = id => people.find(p => p.id === id)?.name || 'תלמיד/ה';
  const members = (g.members || []).filter(id => people.some(p => p.id === id));
  const rows = members.map(pid => { const xs = by[pid] || [], at = Object.fromEntries(xs.map(x => [x.eid, x]));
    const gs = exs.map(e => at[e.id]?.grade ?? null), got = gs.filter(x => x != null);
    const delta = gs.map((x, i) => { if (x == null) return null; const prev = gs.slice(0, i).filter(v => v != null).at(-1); return prev == null ? null : x - prev; });   // since their last exam
    return { pid, name: name(pid), grades: gs, delta, avg: avg(got), trend: got.slice(-6), missing: exs.filter(e => e.status === 'ready' && !at[e.id]).map(e => e.id) }; })
    .sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const cols = exs.map((e, i) => { const got = rows.map(r => r.grades[i]).filter(x => x != null);
    return { eid: e.id, title: e.title || 'מבחן', date: e.date || '', status: e.status, avg: avg(got), graded: got.length, missing: rows.filter(r => r.missing.includes(e.id)).length }; });
  const acc = {};
  for (const pid of members) for (const x of by[pid] || []) for (const [t, v] of Object.entries(x.topics)) (acc[t] ||= []).push(v);
  const topics = Object.entries(acc).map(([topic, v]) => ({ topic, pct: avg(v) })).sort((a, b) => a.pct - b.pct);
  // outside the group: papers in its exams of students who are not members (to add them)
  const others = [...new Set(exs.flatMap(e => (papersOf(e.id) || []).map(s => s.pid)).filter(pid => pid && !members.includes(pid)))].map(pid => ({ pid, name: name(pid) }));
  const drops = rows.filter(r => r.trend.length >= 2 && r.trend.at(-2) - r.trend.at(-1) >= 10).map(r => ({ pid: r.pid, name: r.name, from: r.trend.at(-2), to: r.trend.at(-1) }));
  return { id: g.id, name: g.name, units: g.units || '', year: g.year, note: g.note || '', exams: cols, rows, topics, others, drops,
    avg: avg(rows.map(r => r.avg).filter(x => x != null)) };
}

/** groups she could make from exams that have none: the students of each exam's class */
export function fromExams(exams, papersOf, groups) {
  const taken = new Set(exams.filter(e => e.gid).map(e => e.id));
  const seen = new Map();
  for (const e of exams.filter(e => !e.deleted && !taken.has(e.id) && (papersOf(e.id) || []).some(s => s.pid))) {
    const k = `${e.cls || ''}|${e.units || ''}|${yearOf(e.date || e.created)}`;
    const x = seen.get(k) || { name: [e.cls, e.units ? `${e.units} יח״ל` : ''].filter(Boolean).join(' · ') || e.title || 'קבוצה', units: e.units || '', year: yearOf(e.date || e.created), exams: [], members: new Set() };
    x.exams.push({ eid: e.id, title: e.title || 'מבחן' }); for (const s of papersOf(e.id) || []) if (s.pid) x.members.add(s.pid);
    seen.set(k, x);
  }
  const names = new Set(groups.map(g => g.name));
  return [...seen.values()].filter(x => !names.has(x.name)).map(x => ({ ...x, members: [...x.members] }));
}
