// "איך אני בודקת" (cloud/design/concepts/rules.html, approved 27.12): her grading policy by topic, in one page.
//   - her rules (rules/*): { text, topic, scope ('all' | an exam id), from, on, created }; scope narrows what the grading
//     prompt gets (grading.js sessionRules), topic is where the page shows it (the text says when it applies)
//   - what each exam keeps for itself (its rubric corrections and decisions): "רק במבחן …"
//   - the standing rules of her skill (shared/rules.md), as short Hebrew titles
//   - suggestions, in pencil: a class decision where she changed Claude's amount, the same change on two students or more,
//     found by code from the by-question decisions (flow/*); Claude only phrases a rule she writes (job rulephrase)
import crypto from 'node:crypto';
import { G } from './grading.js';

export const GENERAL = 'בכל השאלות', NOTES = 'ההערות לתלמיד';
const hash = v => crypto.createHash('sha256').update(String(v)).digest('hex').slice(0, 12);
const norm = t => String(t || '').replace(/[״"׳']/g, '').trim();

/** the standing rules of the skill, by id: a short Hebrew title and a topic (the skill itself is in English) */
const SKILL = {
  R1: 'סקיצה של פונקציה: אין ניקוד חלקי', R2: 'תחום הגדרה: אי־שוויון חזק במקום חלש (או הפוך) → 0 לסעיף', R3: 'קיצון בקצה התחום: לציין את סוגו, אחרת −5%',
  R4: 'סימון אינטגרל: −5% פעם אחת בשאלה', R5: 'תחומי עלייה וירידה שמתעלמים מתחום ההגדרה: −5%', R6: 'גבול קעירות מנקודה לא נכונה: אפשר ניקוד חלקי',
  R6b: 'קעירות לפי עלייה וירידה: 0 לסעיף', R7: 'קיצון מנגזרת לא נכונה', R7b: 'נתון שהועתק לא נכון', R8: 'נתון חסר', R9: 'אלגברה שהורסת את ההיגיון של השלב',
  R10: 'הזזות ומתיחות של פונקציות', R10b: 'נגזרת שנכתבה כשווה למונה בלבד: −5%', R10c: 'טעות נגררת: בלי הורדה שנייה (רק בטעות קלה)', R10d: 'נגזרת שגויה אינה טעות נגררת',
  R11: 'סתירה בין מסקנות', R12: 'כתב לא קריא או דו־משמעי', R13: 'אסור לנחש ערך: מה שנשען על ניחוש לא נבדק', R14: 'סימן הנגזרת אחרי צמצום', R15: 'גבול אינטגרל שגוי והשטח זוהה נכון: לשאול אותך',
  G1: 'טענות („קבע אם הטענה נכונה, נמק”)', G2: 'רק הטענה הנכונה טופלה: −5%', G3: 'נימוקים שנחשבים', G4: 'ערכי פרמטר', G5: 'נקודות חיתוך', G6: 'אי־שוויון f(x) ≤ 0',
  G7: 'ערכים בנקודות הקיצון', G8: 'אחרי סקיצה שגויה', G9: 'סעיפים שלא נענו',
};
const SECTIONS = { A0: ['חוזר המפמ״ר: עקרונות לכתיבת פתרונות בבגרות', GENERAL], A1: ['מסגרת הניקוד', GENERAL], A3: ['מה לא מורידים עליו (סימון, צורה): הערה ותיקון', GENERAL],
  A4: ['איך מסמנים על הפתרון של התלמיד/ה', NOTES], A5: ['הערות בשוליים', NOTES], A6: ['דף הסיכום', NOTES] };
export function skillRules(text) {
  const out = [];
  for (const m of String(text || '').matchAll(/^##(#?) (A\d+|R\d+[a-z]?|G\d+)\. (.*)$/gm)) {
    const id = m[2];
    if (SKILL[id]) out.push({ id, text: SKILL[id], topic: 'חדו״א', en: m[3] });
    else if (SECTIONS[id]) out.push({ id, text: SECTIONS[id][0], topic: SECTIONS[id][1], en: m[3] });
  }
  return out;
}

/** a rule's topic: hers, or the first topic of her exams its text names, else every question */
export function topicOf(r, topics) {
  if (r.topic) return r.topic;
  const t = norm(r.text);
  return topics.find(x => t.includes(norm(x))) || (/הערה|בשוליים|דף הסיכום|לתלמיד/.test(t) ? NOTES : GENERAL);
}

/** suggestions from her class decisions: the same change of Claude's amount, for the same reason, in one topic */
export function suggestions(exams, flows, dismissed = []) {
  const by = new Map();
  for (const ex of exams) for (const [q, doc] of Object.entries(flows[ex.id] || {})) for (const d of Object.values(doc?.done || {})) {
    if (d.amount == null || d.from == null || d.amount === d.from || !d.why) continue;
    const topic = (ex.understanding?.questions || []).find(x => x.q === +q)?.topic || GENERAL;
    const key = hash([norm(topic), norm(d.why), d.from, d.amount].join('|'));
    const s = by.get(key) || { id: key, topic, why: d.why, from: d.from, amount: d.amount, students: 0, from_: [], evidence: [] };
    s.students += d.n || 1; s.from_.push(`${ex.title}, שאלה ${q}`);
    for (const m of (d.members || []).slice(0, 3)) if (s.evidence.length < 3) s.evidence.push({ eid: ex.id, q: +q, ...m });
    by.set(key, s);
  }
  return [...by.values()].filter(s => s.students >= 2 && !dismissed.includes(s.id)).map(s => ({
    id: s.id, topic: s.topic, from: s.from, amount: s.amount, students: s.students, where: [...new Set(s.from_)], evidence: s.evidence,
    text: `${s.topic !== GENERAL ? `בשאלות ${s.topic}: ` : ''}${s.why}: ${s.amount ? `מורידים ${s.amount}%` : 'לא מורידים'} (ולא ${s.from}%)` }));
}

/** the page: topics in a steady order, each with its rules */
export function policy({ rules, skill, exams, suggested, gradedAfter = () => 0, names = {} }) {
  const topics = [...new Set(exams.flatMap(e => (e.understanding?.questions || []).map(q => q.topic).filter(Boolean)))];
  // one topic however its quotes are typed (חדו"א in her exam, חדו״א in the skill): the name her exam uses wins
  const named = new Map(topics.map(t => [norm(t), t]));
  const groups = new Map(), add = (t, x) => { t = named.get(norm(t)) || t; named.set(norm(t), t); if (!groups.has(t)) groups.set(t, []); groups.get(t).push(x); };
  for (const r of rules.sort((a, b) => (a.created || 0) - (b.created || 0))) add(topicOf(r, topics), { kind: 'mine', id: r.id, text: r.text, on: r.on !== false, scope: r.scope || 'all',
    scopeName: r.scope && r.scope !== 'all' ? names[r.scope] || exams.find(e => e.id === r.scope)?.title || 'מבחן שנמחק' : null, from: r.from || '', created: r.created || null,
    since: r.created ? gradedAfter(r.created, r.scope) : 0 });
  for (const e of exams) for (const [i, n] of [...(e.setupNotes || []), ...(e.notes || [])].entries()) add(GENERAL, { kind: 'exam', id: `${e.id}:${i}`, text: n, on: true, scope: e.id, scopeName: e.title, from: 'החלטה במבחן' });
  for (const s of suggested) add(s.topic, { kind: 'suggestion', ...s });
  for (const r of skill) add(r.topic, { kind: 'skill', id: r.id, text: r.text, on: true, scope: 'all', from: 'מהסקיל' });
  const order = [...topics, GENERAL, NOTES].filter((t, i, a) => a.indexOf(t) === i);
  for (const t of groups.keys()) if (!order.includes(t)) order.push(t);
  return { topics: order.filter(t => groups.has(t)).map(t => ({ topic: t, rules: groups.get(t).sort((a, b) => ({ suggestion: 0, mine: 1, exam: 2, skill: 3 })[a.kind] - ({ suggestion: 0, mine: 1, exam: 2, skill: 3 })[b.kind]) })),
    counts: { mine: rules.filter(r => r.on !== false).length, suggestions: suggested.length, skill: skill.length } };
}

/** what saving a rule would change, before she saves it: per exam that has the topic */
export function impact(exams, papersOf, topic) {
  let update = 0, propose = 0, none = 0; const per = [];
  for (const e of exams) {
    const qs = (e.understanding?.questions || []).filter(q => topic === GENERAL || topic === NOTES || norm(q.topic) === norm(topic)).map(q => q.q);
    const ps = papersOf(e.id);
    if (!qs.length) { none += ps.length; continue; }
    let u = 0, p = 0;
    for (const s of ps) {
      if (!qs.some(q => s.results?.[q])) { none++; continue; }
      if (s.status === 'approved' || s.seen || qs.some(q => s.qSeen?.[q] || s.qApproved?.[q])) p++; else u++;
    }
    update += u; propose += p; if (u || p) per.push({ eid: e.id, title: e.title, qs, update: u, propose: p });
  }
  return { update, propose, none, exams: per };
}
export const cleanText = t => G.clean(String(t || '')).slice(0, 2000);
