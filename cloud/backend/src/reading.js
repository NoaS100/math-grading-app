// "בכתב ברור" (C10, cloud/design/concepts/reading.html): a page of a paper read line by line into typed text, for her
// only. Made when she asks (the everyday model), once, and kept on the paper by page; a page turned or replaced is
// read again. Never in the corrected paper, and grading goes by the scan. Her choice for a word the reading was not
// sure of is kept with the reading; that it changes the grade is a recheck she sends (feedback), never by itself.
import { viewsFor } from './grading.js';
import { ClaudeError } from './claude.js';
import { readPrompt } from './prompts.js';

const keyOf = pg => `${pg.blob}:${pg.rotate || 0}`;                  // the reading belongs to this image, turned this way

/** the reading of page n, or null when it was not made (or the page changed since) */
export function readingOf(stu, n) {
  const pg = stu.pages[n - 1], r = stu.reading?.[n];
  return pg && r && r.key === keyOf(pg) ? out(r) : null;
}
const out = r => ({ page: r.page, lines: r.lines, at: r.at });

/** Claude's lines (pixels of each band) → page units (width 1000), in reading order, cleaned */
export function toLines(answer, used, n) {
  if (!Array.isArray(answer?.lines)) throw new ClaudeError('invalid_json', 'no lines in the answer');
  const lines = [], H = Math.max(...used.map(v => v.y1)), cl = (v, hi) => Math.max(0, Math.min(hi, v));
  for (const l of answer.lines.slice(0, 120)) {
    const v = used[Math.max(0, Math.min(used.length - 1, (+l.img || 1) - 1))];
    const b = Array.isArray(l.box) && l.box.length === 4 && l.box.every(Number.isFinite) ? l.box : null;
    const box = b ? [b[0] / v.w * 1000, v.y0 + b[1] / v.h * (v.y1 - v.y0), b[2] / v.w * 1000, v.y0 + b[3] / v.h * (v.y1 - v.y0)].map((x, i) => Math.round(cl(x, i % 2 ? H : 1000))) : null;
    const text = String(l.text ?? '').slice(0, 400);
    if (!box || !text.trim() || box[2] - box[0] < 4 || box[3] - box[1] < 4) continue;   // no line, or none on the page
    const unsure = (Array.isArray(l.unsure) ? l.unsure : []).map(u => ({ text: String(u?.text || ''), alt: (Array.isArray(u?.alt) ? u.alt : []).map(String).filter(a => a && a !== u.text).slice(0, 2) }))
      .filter(u => u.text && text.includes(u.text)).slice(0, 6);
    lines.push({ box, text, dir: l.dir === 'rtl' ? 'rtl' : 'ltr', unsure, ...(l.crossed ? { crossed: true } : {}) });
  }
  lines.sort((a, b) => a.box[1] - b.box[1] || b.box[2] - a.box[2]);
  // a line read twice (the bands overlap): keep the first
  return lines.filter((l, i) => !lines.slice(0, i).some(o => o.text === l.text && Math.abs(o.box[1] - l.box[1]) < 30));
}

/** read page n (once: a kept reading of the same image is returned as it is) */
export async function readPage(sp, ex, sid, n) {
  const P = sp.T('exams', ex.id, 'papers', sid), stu = await sp.store.get(P);
  if (!stu || !stu.pages[n - 1]) throw new ClaudeError('not_found', 'no such page');
  const have = readingOf(stu, n); if (have) return have;
  const { used, imgs } = await viewsFor(sp, stu, [n]);
  const lines = toLines(await sp.ask('read', readPrompt(used), imgs, undefined, ex.id), used, n);
  const r = { page: n, key: keyOf(stu.pages[n - 1]), lines, at: Date.now() };
  await sp.store.patch(P, s => ({ reading: { ...(s.reading || {}), [n]: r } }));
  return out(r);
}

/** her choice for an unsure word: kept with the reading, as what she saw ({ line, word, text }) */
export async function chooseWord(sp, ex, sid, n, { line, word, text }) {
  const P = sp.T('exams', ex.id, 'papers', sid);
  let res = null;
  await sp.store.patch(P, s => {
    const r = s.reading?.[n], l = r?.lines?.[+line], u = l?.unsure?.[+word];
    if (!r || r.key !== keyOf(s.pages[n - 1] || {}) || !l || !u) throw new ClaudeError('not_found', 'no such word');
    const t = String(text || '').trim().slice(0, 80); if (!t) throw new ClaudeError('bad', 'text is required');
    const was = u.chosen || u.text, lines = r.lines.map((x, i) => i !== +line ? x : { ...x, text: x.text.replace(was, t),
      unsure: x.unsure.map((y, j) => j !== +word ? y : { ...y, chosen: t, read: y.read || y.text, text: t, alt: [...new Set([y.read || y.text, ...y.alt])].filter(a => a !== t) }) });
    res = { ...r, lines };
    return { reading: { ...s.reading, [n]: res } };
  });
  return out(res);
}
