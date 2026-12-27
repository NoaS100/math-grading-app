// "השאלה המקורית" (the original question, cloud/design/concepts/byq2.html): the questionnaire's pages, kept with the exam,
// and where each question is printed on them. The questionnaire is the exam paper itself, not a student's: no student data.
// Finding the questions is one call of the everyday model per exam (job locate), after she uploads it.
import { G } from './grading.js';
import { wholePage } from './images.js';
import { locatePrompt } from './prompts.js';
import { ClaudeError } from './claude.js';

const MAX = 8;                                                    // pages Claude sees at once; a questionnaire is shorter

export async function locateJob(sp, job, ctx) {
  const ex = await sp.store.get(sp.T('exams', job.eid));
  const pages = ex?.questionnaire?.pages || [];
  if (!pages.length) throw new ClaudeError('not_ready', 'no questionnaire');
  await ctx.progress({ now: 'Claude מוצא כל שאלה בשאלון', done: 0, total: 1 });
  const views = [], imgs = [];
  for (const [i, p] of pages.slice(0, MAX).entries()) {
    const buf = await sp.store.getBlob(sp.T('pages', p.blob)), pg = { ...p, buf };
    const v = { ...wholePage(pg, G.fitClaude), page: i + 1 }; views.push(v); imgs.push(await sp.images.render(pg, v));
  }
  const out = await sp.ask('locate', locatePrompt({ questions: ex.understanding?.questions || [], views }), imgs, ctx.signal, ex.id);
  const where = {};
  for (const x of Array.isArray(out?.questions) ? out.questions : []) {
    const v = views[Math.max(0, Math.min(views.length - 1, (+x.img || 1) - 1))];
    if (!Number.isFinite(+x.q) || !(Array.isArray(x.box) && x.box.length === 4)) continue;
    const b = x.box.map(Number);
    where[+x.q] = { page: v.page, box: [b[0] / v.w * 1000, v.y0 + b[1] / v.h * (v.y1 - v.y0), b[2] / v.w * 1000, v.y0 + b[3] / v.h * (v.y1 - v.y0)].map(n => Math.max(0, Math.round(n))) };
  }
  await sp.store.patch(sp.T('exams', ex.id), x => ({ questionnaire: { ...(x.questionnaire || {}), where, located: Date.now() } }));
  return { found: Object.keys(where).length };
}

/** what her screen shows for question q */
export function original(ex, q) {
  const qn = ex.questionnaire || {}, w = qn.where?.[q] || null;
  return { q: +q, statement: (ex.understanding?.questions || []).find(x => x.q === +q)?.statement || '', pages: (qn.pages || []).length,
    page: w?.page ?? null, box: w?.box ?? null, located: qn.located || null };
}
