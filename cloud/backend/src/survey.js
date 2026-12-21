// The class survey before grading (cloud/PLAN.md §10): get the rubric right before one question is graded.
//
// 1. Fingerprints come with the map call (grading.js, mapPaper): every part's final answer as read, how sure, the way in a word
//    or two, flags. Read from downsized pages: for the survey only, never for a grade.
// 2. Per question, one call to the strong model, text only, students as labels (S1, S2, …): the class against the rubric.
//    What code can see by itself (more questions answered than counted, scanning problems) is found by code.
// 3. The card "לפני שמתחילים": at most CARD_MAIN questions, by impact (students × points), each with 2-3 ready answers, the
//    recommendation first, and examples cut from the page near the answer. The rest under "פחות חשוב".
// 4. Her answers become structured corrections (corrections.js), so they go into the rubric version before grading.
import { G, ensureMap, statementOf, examNotes } from './grading.js';
import { addCorrection } from './corrections.js';
import { analysisPrompt } from './prompts.js';
import { ClaudeError } from './claude.js';

export const CARD_MAIN = 6;
const KINDS = ['value', 'rubric_wrong', 'method', 'common_error', 'carried', 'ambiguous', 'extra_questions', 'scan'];
const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
const S = (T, eid, ...x) => T('exams', eid, 'survey', ...x);

/** the survey job: map every paper (with fingerprints), then analyse the questions asked (default: all) */
export async function surveyJob(sp, job, ctx) {
  const ex0 = await sp.store.get(sp.T('exams', job.eid));
  if (!ex0 || ex0.status !== 'ready') throw new ClaudeError('not_ready', 'confirm the rubric first');
  const papers = (await sp.store.list(sp.T('exams', ex0.id, 'papers'))).sort(byOrder).filter(s => s.pages?.length);
  const qs = (job.args.questions?.length ? job.args.questions : (ex0.understanding?.questions || []).map(q => q.q)).map(Number);
  await ctx.progress({ total: papers.length + qs.length, done: 0 });
  let done = 0;
  for (const s of papers) {                                       // 1. the map calls: the only calls with images
    if (await ctx.cancelled()) throw new ClaudeError('cancelled');
    if (!s.map) { try { await ensureMap(sp, ex0, s, ctx); } catch (e) { if (e?.code === 'rate_limited' || e?.code === 'cancelled') throw e; } }
    await ctx.progress({ done: ++done });
  }
  for (const q of qs) {                                           // 2. the class, one question at a time
    if (await ctx.cancelled()) throw new ClaudeError('cancelled');
    await analyse(sp, await sp.store.get(sp.T('exams', ex0.id)), q, ctx);
    await ctx.progress({ done: ++done });
  }
  return { papers: papers.length, questions: qs.length };
}

async function analyse(sp, ex, q, ctx) {
  await ctx.progress({ now: `סקר כיתה: שאלה ${q}` });
  const papers = (await sp.store.list(sp.T('exams', ex.id, 'papers'))).sort(byOrder).filter(s => s.map);
  const withQ = papers.filter(s => s.map.questions?.some(x => x.q === q && x.pages?.length));
  const labels = new Map(withQ.map((s, i) => [`S${i + 1}`, s.id]));                  // the labels stay here: Claude sees no names
  const sid = l => labels.get(l), points = G.grade({}, {}, ex).points(q);
  const rubric = (await sp.store.get(sp.T('exams', ex.id, 'files', 'rubric')))?.text || '';
  const findings = [];
  if (withQ.length) {
    const students = [...labels].map(([label, id]) => ({ label, prints: (withQ.find(s => s.id === id).map.prints || []).filter(p => p.q === q)
      .map(({ part, answer, sure, method, flags }) => ({ part, answer, sure, method, flags })) }));
    const out = await sp.ask('analyze', analysisPrompt({ q, rubric: G.rubricSection(rubric, q), statement: statementOf(ex, q), examNotes: examNotes(ex), students, points }), [], ctx.signal, ex.id);
    for (const f of Array.isArray(out?.findings) ? out.findings : []) {
      if (!KINDS.includes(f.kind)) continue;
      findings.push({ ...f, sids: (f.students || []).map(sid).filter(Boolean) });
    }
  }
  /* what code sees by itself */
  const track = G.scheme(ex).tracks.find(t => t.id === (ex.track || G.scheme(ex).def));
  const over = papers.filter(s => (s.map.questions || []).filter(x => x.pages?.length).length > (track?.n || 99));
  if (over.length && q === Math.min(...(ex.understanding?.questions || []).map(x => x.q))) findings.push({ kind: 'extra_questions', parts: [], sids: over.map(s => s.id), pct: 100, general: false,
    text: `${over.length} תלמידים ענו על יותר שאלות ממה שנספר.`, question: 'אילו שאלות לספור כשתלמיד ענה על יותר מדי?',
    options: [{ label: 'כמו בבגרות: הראשונות שנכתבו', decision: { kind: 'text', text: 'כשתלמיד ענה על יותר שאלות מהנדרש: נספרות הראשונות שנכתבו' } },
      { label: 'הטובות ביותר', decision: { kind: 'text', text: 'כשתלמיד ענה על יותר שאלות מהנדרש: נספרות הטובות ביותר' } }] });
  const scan = withQ.filter(s => (s.map.prints || []).some(p => p.q === q && (p.sure === 'low' || p.flags?.includes('unclear'))) || (s.map.pages || []).some(p => p.rotate));
  if (scan.length) findings.push({ kind: 'scan', parts: [], sids: scan.map(s => s.id), pct: 0, general: false, options: [],
    text: `${scan.length} מבחנים: דף הפוך או תשובה שקשה לקרוא בסריקה. כדאי להסתכל עליהם בעצמך.`, question: 'בעיות סריקה' });

  const items = findings.map((f, i) => {
    const pct = Math.max(0, Math.min(100, +f.pct || 0)), sids = [...new Set(f.sids)];
    return { id: `q${q}-${i + 1}`, q, kind: f.kind, parts: f.parts || [], text: String(f.text || ''), question: String(f.question || f.text || ''),
      sids, count: sids.length, pct, impact: Math.round(sids.length * pct / 100 * points * 10) / 10, general: !!f.general, check: f.check ? String(f.check) : '',
      options: (f.options || []).slice(0, 3).map(o => ({ label: String(o.label || ''), decision: o.decision ? { ...o.decision, q } : null })),
      examples: examplesFor(papers, f, q), state: 'open' };
  });
  return sp.store.put(S(sp.T, ex.id, `q${q}`), { q, at: Date.now(), version: ex.rubricVersion || 0, students: withQ.length, items });
}

/** up to 3 examples: where the final answer of that part is, on the pages of students it concerns */
function examplesFor(papers, f, q) {
  const out = [];
  for (const id of f.sids || []) {
    const s = papers.find(x => x.id === id); if (!s) continue;
    const pr = (s.map.prints || []).find(p => p.q === q && (!f.parts?.length || f.parts.includes(p.part)) && p.box);
    if (pr) out.push({ sid: s.id, page: pr.page, box: pr.box, crop: cropFor(s, pr) });
    if (out.length === 3) break;
  }
  return out;
}
/** the part of the page shown as an example: the answer with some room around it, in page units. Never the top of the first
 * page, where the name usually is (a crop can still show a name written elsewhere: see PLAN.md §10, risks). */
export function cropFor(s, pr) {
  const pg = s.pages[pr.page - 1], H = pg ? 1000 * pg.height / pg.width : 1414;
  const [x0, y0, x1, y1] = pr.box, top = pr.page === 1 ? H * 0.12 : 0;
  return [Math.max(0, x0 - 120), Math.max(top, y0 - 60), Math.min(1000, x1 + 120), Math.min(H, Math.max(y1 + 60, Math.max(top, y0 - 60) + 80))].map(Math.round);
}

/** the card "לפני שמתחילים": main questions by impact, the rest under "פחות חשוב". q: only that question's (by-question view) */
export async function card(store, T, eid, q = null) {
  const docs = (await store.list(S(T, eid))).filter(d => q == null || d.q === +q);
  const all = docs.flatMap(d => d.items).filter(i => i.state === 'open');
  const ask = all.filter(i => i.options.length).sort((a, b) => b.impact - a.impact || b.count - a.count);
  return { questions: docs.map(d => d.q).sort((a, b) => a - b), main: ask.slice(0, CARD_MAIN), minor: [...ask.slice(CARD_MAIN), ...all.filter(i => !i.options.length)],
    answered: docs.flatMap(d => d.items).filter(i => i.state !== 'open').length };
}

/** her answer to one item: an option (→ a structured correction, a new rubric version), "later" (→ a decision that waits
 * on every relevant paper), or keeping the rubric. general: she says it is a rule for all exams → a suggestion for הכללים שלי. */
export async function answer(store, T, eid, itemId, b) {
  const [qs] = itemId.split('-'), D = S(T, eid, qs), doc = await store.get(D);
  const item = doc?.items.find(i => i.id === itemId);
  if (!item) throw Object.assign(new Error('no such item'), { code: 'not_found' });
  if (item.state !== 'open') throw Object.assign(new Error('already answered'), { code: 'not_open' });
  let correction = null, state;
  if (b.later) {                                                  // "לא יודעת עכשיו": grading asks her on each paper it concerns
    const opts = item.options.map(o => o.label).filter(Boolean);
    ({ correction } = await addCorrection(store, T, eid, { kind: 'text', q: item.q, text: `לשאול את המורה בכל מבחן שזה נוגע לו (decision pending): ${item.question}${opts.length ? ` אפשרויות: ${opts.join(' / ')}; ההמלצה: ${opts[0]}.` : ''}` }));
    state = 'later';
  } else {
    const o = item.options[+b.option];
    if (!o) throw Object.assign(new Error('no such option'), { code: 'bad_request' });
    if (o.decision) {
      const d = o.decision.kind === 'weights' ? { kind: 'weights', changes: o.decision.changes.map(c => ({ ...c, q: item.q })) } : o.decision;
      ({ correction } = await addCorrection(store, T, eid, d));
    }
    state = 'answered';
  }
  const rule = b.general || (item.general && b.general !== false) ? { text: `${item.question} → ${b.later ? 'לשאול את המורה' : item.options[+b.option]?.label}`, suggested: true } : null;
  await store.patch(D, x => ({ items: x.items.map(i => i.id === itemId ? { ...i, state, chosen: b.later ? null : +b.option, correction: correction?.id || null, at: Date.now() } : i) }));
  return { item: itemId, state, correction, rule };
}
