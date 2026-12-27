// The corrected paper, as the student gets it, drawn in the browser by the artifact's own code (app/engine.js: G.render,
// G.summary, G.pdf, served unchanged at /v2/engine.js), so it is the same PDF as from the app. Nothing of it goes to the
// server. "עותק לעצמי" is her copy: the same, with the areas not graded shown (review: true, as the app's).
import { api } from './api.js';
import { pageBitmap } from './dom.js';

const CDN = '/lib/';                              // pdf-lib and JSZip from this site (server libs.js), the artifact's versions
const scripts = new Map();
export const lib = name => script(CDN + name);
const one = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('did not load: ' + src)); }; document.head.append(s); });
const script = src => { if (!scripts.has(src)) scripts.set(src, one(src).catch(e => { scripts.delete(src); throw e; })); return scripts.get(src); };
/** the engine alone (no pdf-lib): the pure helpers, G.docxText (with JSZip), G.rubricSection */
export async function engineOnly() { await script('engine.js'); return globalThis.Grader; }
export async function engine() { await script(CDN + 'pdf-lib/1.17.1/pdf-lib.min.js'); await script('engine.js'); return globalThis.Grader; }
const fmt = n => String(Math.round(n * 10) / 10);
const canvasOf = bm => { if (bm instanceof HTMLCanvasElement) return bm; const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); return c; };

/** the PDF bytes of one paper (app/screen-paper.js paperPdf, on the API's data). mine: her copy */
export async function paperPdf(eid, sid, { mine = false } = {}) {
  const [G, ex, s] = await Promise.all([engine(), api.exam(eid), api.paper(eid, sid)]);
  const pages = []; for (const [i, pg] of s.pages.entries()) pages.push(canvasOf(await pageBitmap(eid, sid, i + 1, pg.rotate || 0)));
  // the student's copy has only what is for the student: no "הכתב לא ברור" frames (they are hers; approving waits until she went over them)
  const rs = Object.values(s.results || {}).filter(r => r?.parts).map(r => mine ? r : { ...r, marks: (r.marks || []).filter(m => m.kind !== 'unclear') }).sort((a, b) => a.q - b.q);
  const drafts = new Set((s.map?.pages || []).filter(p => p.draft).map(p => p.page));
  const on = n => rs.filter(r => (r.marks || []).some(m => m.page === n) || (r.parts || []).some(p => p.page === n) || r.total?.page === n || (r.pageNotes || []).some(x => x.page === n) || r.firstPage === n);
  const gr = G.grade(s.results || {}, s, ex);
  const head = { title: `ציון: ${gr.round}`, lines: rs.map(r => `שאלה ${r.q}: ${fmt(G.score(r).pct)}%` + (gr.extra.includes(r.q) ? ' (לא נספרת)' : '')) };
  const canv = pages.map((p, i) => G.render(p, i + 1, on(i + 1), { review: mine, skip: mine ? (s.skip || []).filter(a => a.page === i + 1) : [], draft: drafts.has(i + 1), header: i === 0 ? head : null,
    score: i === 0 && Array.isArray(s.map?.scoreBox) ? { box: s.map.scoreBox, text: String(gr.round) } : null }).canvas);
  const sum = G.summary(rs, { student: s.name, cls: ex.cls, exam: ex.title, finalLine: [`ציון סופי: ${gr.round}`,
    ...(gr.extra.length ? [`${gr.extra.length === 1 ? 'שאלה ' + gr.extra[0] + ' נבדקה' : 'שאלות ' + gr.extra.join(', ') + ' נבדקו'} ללמידה בלבד ולא ${gr.extra.length === 1 ? 'נכנסה' : 'נכנסו'} לציון.`] : [])] });
  const bytes = await G.pdf([...canv, ...sum], `${ex.title} ${s.name}`);
  canv.forEach(c => { c.width = 0; });
  return { bytes, name: `${s.name} - ${ex.title}${mine ? ' (עותק שלי)' : ''}.pdf`.replace(/[\\/:*?"<>|]/g, '') };
}
/** download it */
export async function downloadPaper(eid, sid, opts) {
  const { bytes, name } = await paperPdf(eid, sid, opts);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return name;
}
/** every approved paper of the class, in one ZIP (a PDF per student), made in the browser; step(done, total) as it goes */
export async function downloadClass(eid, step = () => {}) {
  await script(CDN + 'jszip/3.10.1/jszip.min.js');
  const [ex, papers] = await Promise.all([api.exam(eid), api.papers(eid)]);
  const ok = papers.filter(s => s.status === 'approved'), zip = new globalThis.JSZip(), used = new Set();
  for (const [i, s] of ok.entries()) {
    step(i, ok.length);
    const { bytes, name } = await paperPdf(eid, s.id);
    let n = name; for (let k = 2; used.has(n); k++) n = name.replace(/\.pdf$/, ` (${k}).pdf`);
    used.add(n); zip.file(n, bytes);
  }
  step(ok.length, ok.length);
  const blob = await zip.generateAsync({ type: 'blob' }), name = `${ex.title}${ex.cls ? ' ' + ex.cls : ''} - המבחנים המתוקנים.zip`.replace(/[\\/:*?"<>|]/g, '');
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return { name, papers: ok.length };
}
/** some papers, from any exams, in one ZIP (a student's year): list [{ eid, sid }]; step(done, total) as it goes */
export async function downloadPapers(list, zipName, step = () => {}) {
  await script(CDN + 'jszip/3.10.1/jszip.min.js');
  const zip = new globalThis.JSZip(), used = new Set();
  for (const [i, x] of list.entries()) {
    step(i, list.length);
    const { bytes, name } = await paperPdf(x.eid, x.sid);
    let n = name; for (let k = 2; used.has(n); k++) n = name.replace(/\.pdf$/, ` (${k}).pdf`);
    used.add(n); zip.file(n, bytes);
  }
  step(list.length, list.length);
  const blob = await zip.generateAsync({ type: 'blob' }), name = `${zipName}.zip`.replace(/[\\/:*?"<>|]/g, '');
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return { name, papers: list.length };
}
