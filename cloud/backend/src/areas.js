// What Claude grades on a paper (the tools menu, "עריכת הבדיקה של הטופס"), and what she adds on the page herself.
// The data is the artifact's (app/screen-paper.js, app/run.js), so a paper moves between them unchanged:
//   skip      [{ id, page, box | null, why, by, kind? }]: an area not to grade (box null = the whole page), or with
//             kind 'only' the only part of the page to grade. Page units: the width is 1000.
//   skipFixed pages she checked herself: there her areas are the only ones (G.prompt "The teacher checked page …")
//   dropped   [{ q, why, by, at, was }]: a question taken out of grading and of the grade (crossed out, not for grading)
// Changing the areas only marks the paper (pagesChanged); grading again is her press (pages.js, recheck).
import crypto from 'node:crypto';
import { G } from './grading.js';

const bad = m => Object.assign(new Error(m), { code: 'bad' });
const id = () => crypto.randomBytes(6).toString('hex');
const num = v => typeof v === 'number' && Number.isFinite(v);

/** her list of areas for the paper → the fields to save */
export function setSkip(s, list) {
  if (!Array.isArray(list) || list.length > 60) throw bad('skip is a list of areas');
  const n = s.pages.length;
  const skip = list.map(a => {
    if (!(Number.isInteger(a?.page) && a.page >= 1 && a.page <= n)) throw bad('each area needs a page of this paper');
    if (a.box != null && !(Array.isArray(a.box) && a.box.length === 4 && a.box.every(num))) throw bad('box is [x0, y0, x1, y1] or null');
    const box = a.box ? [Math.min(a.box[0], a.box[2]), Math.min(a.box[1], a.box[3]), Math.max(a.box[0], a.box[2]), Math.max(a.box[1], a.box[3])].map(Math.round) : null;
    if (a.kind === 'only' && !box) throw bad('an area to grade needs a box');
    return { id: String(a.id || id()).slice(0, 20), page: a.page, box, why: G.clean(String(a.why || (a.kind === 'only' ? 'לבדוק רק כאן' : box ? 'סימנת' : 'כל הדף'))).slice(0, 80),
      by: a.by === 'claude' ? 'claude' : 'her', ...(a.kind === 'only' ? { kind: 'only' } : {}), ...(a.cross ? { cross: true } : {}) };
  });
  const key = a => JSON.stringify([a.page, a.box, a.kind || '']);
  const before = new Set((s.skip || []).map(key)), after = new Set(skip.map(key));
  const touched = [...new Set([...(s.skip || []).filter(a => !after.has(key(a))), ...skip.filter(a => !before.has(key(a)))].map(a => a.page))].sort((a, b) => a - b);
  return { skip, skipFixed: [...new Set([...(s.skipFixed || []), ...touched])], skipDirty: [...new Set([...(s.skipDirty || []), ...touched])],
    ...(touched.length && s.map ? { pagesChanged: { at: Date.now(), what: { kind: 'areas' }, pages: [...new Set([...(s.pagesChanged?.pages || []), ...touched])] } } : {}) };
}

/** "שאלה N מחוקה או לא להגשה? לא לבדוק אותה": out of grading and of the grade, with what it had (to bring it back) */
export function drop(s, q, why) {
  const was = s.results?.[q] ? structuredClone(s.results[q]) : null;
  const results = { ...(s.results || {}) }; delete results[q];
  return { results, dropped: [...(s.dropped || []).filter(d => +d.q !== +q), { q: +q, why: G.clean(String(why || 'המורה הוציאה את השאלה מהבדיקה')).slice(0, 120), by: 'her', at: Date.now(), was }] };
}
export function undrop(s, q) {
  const d = (s.dropped || []).find(x => +x.q === +q); if (!d) throw Object.assign(new Error('this question is not out'), { code: 'not_found' });
  return { dropped: s.dropped.filter(x => x !== d), ...(d.was ? { results: { ...(s.results || {}), [q]: d.was } } : {}), wasGraded: !!d.was };
}
export const isDropped = (s, q) => (s.dropped || []).some(d => +d.q === +q);

/** a deduction she adds where she clicked (box on the page), or a margin note with no deduction (text at y).
 * The part is the one written above that place on the page, the step the one that still has points (as the artifact does);
 * the points come off that step (the scores are the truth), and G.normalize makes the marks follow. */
export function addMark(res, { page, box, amount = 0, why = '', y, text, part }) {
  const r = structuredClone(res);
  if (text != null) {                                              // a margin note, no points
    if (!String(text).trim()) throw bad('text is empty');
    r.pageNotes = [...(r.pageNotes || []), { page: +page, y: Math.round(+y || (box ? box[1] : 0)), text: G.clean(String(text)).slice(0, 300), by: 'her' }];
    return r;
  }
  if (!(Array.isArray(box) && box.length === 4 && box.every(num))) throw bad('box is [x0, y0, x1, y1]');
  const a = +amount; if (!(a >= 0 && a <= 100)) throw bad('amount is a percent of the question');
  const onPage = (r.parts || []).filter(p => +p.page === +page);
  const p = (part && r.parts?.find(x => x.part === part)) || onPage.filter(x => (+x.y || 0) <= box[1] + 40).sort((x, y2) => (+y2.y || 0) - (+x.y || 0))[0] || onPage[0] || r.parts?.[0];
  if (!p) throw bad('this question has no parts');
  const k = p.steps.reduce((bi, st, j, all) => (+st.score || 0) > (+all[bi].score || 0) ? j : bi, 0), st = p.steps[k];
  const take = Math.min(a, +st.score || 0);
  st.score = (+st.score || 0) - take;
  r.marks = [...(r.marks || []), { kind: take ? 'deduct' : 'note', edited: true, by: 'her', page: +page, part: p.part, step: k, amount: take, box: box.map(Math.round), why: G.clean(String(why)).slice(0, 300), fix: '', fixDir: 'ltr' }];
  G.normalize(r);
  return r;
}
