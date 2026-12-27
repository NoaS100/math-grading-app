// Grading in a batch (job kind "batch"): the papers she is not about to open are sent to Claude together, through the
// Message Batches API. Half the price; the answers come within 24 hours (most within one). For "check the rest by
// tomorrow" and the night run, never for the papers she is waiting for. When to use it: cloud/docs/MODELS.md.
//
// Two rounds, because grading needs the map: 1. map every paper that has none (one request per MAX_IMAGES pages),
// 2. grade every question found (one request per question of a paper). Each round is one or more batches.
// The job sends a round and then waits (status "waiting"): no worker is held while Claude works. It looks again every
// sp.batchPoll seconds and takes the answers when the whole round is back. job.state keeps what was sent.
//
// The rules of PLAN.md §9 hold: only papers she has not opened go in (status "new"), an answer never replaces a result
// a question already has (she may have graded the paper some other way meanwhile), and each question keeps the rubric
// version it was graded against, so a correction made meanwhile reaches it like any other paper.
// A paper whose request failed goes back to her line (status "new"), with what was graded kept: the regular run ends it.
import { ClaudeError, BATCH_MAX } from './claude.js';
import { mapAsks, mergeMap, saveMap, gradeAsk, saveGrade, gradingData, allGraded, checkCap } from './grading.js';
import { line } from './corrections.js';

const P = (sp, eid, sid) => sp.T('exams', eid, 'papers', sid);
const sizeOf = r => (typeof r.prompt === 'string' ? r.prompt.length : r.prompt.fixed.length + r.prompt.rest.length) + r.images.reduce((n, i) => n + i.data.length * 4 / 3, 0);
const pending = (sp, why) => new ClaudeError('batch_pending', why, { retryAfter: sp.batchPoll || 60 });

/** split the requests into batches that fit BATCH_MAX, send each */
export async function send(sp, reqs) {
  await checkCap(sp);                                            // the month's cap counts the batch too
  const out = [];
  let cur = [], bytes = 0;
  const flush = async () => { if (!cur.length) return; out.push({ id: await sp.claude.submitBatch(cur), reqs: cur.map(r => ({ id: r.id, job: r.job, ...(r.tier ? { tier: r.tier } : {}) })) }); cur = []; bytes = 0; };
  for (const r of reqs) {
    const n = sizeOf(r);
    if (cur.length && (cur.length >= BATCH_MAX.requests || bytes + n > BATCH_MAX.bytes)) await flush();
    cur.push(r); bytes += n;
  }
  await flush();
  return out;
}
/** every batch of the round: null while one still runs, else all the answers by request id */
export async function collect(sp, batches, eid) {
  const all = {};
  for (const b of batches) {
    const got = await sp.claude.pollBatch(b.id, b.reqs);
    if (!got) return null;
    Object.assign(all, got);
  }
  for (const b of batches) for (const r of b.reqs) {
    const a = all[r.id];
    await sp.count({ job: r.job, eid, usage: a.usage, images: 0, ms: 0, err: a.error || null });
  }
  return all;
}
/** a paper leaves the batch: back to her line, or graded */
async function release(sp, eid, sid, jobId, patch) {
  return sp.store.patch(P(sp, eid, sid), s => s.batch === jobId ? { batch: null, ...patch } : {});
}

export async function batchRun(sp, job, ctx) {
  let st = ctx.state || { round: 'start' };
  const eid = job.eid;
  const save = async x => { st = { ...st, ...x }; await ctx.save(st); };

  if (st.round === 'start') {
    const ex = await sp.store.get(sp.T('exams', eid));
    if (!ex || ex.status !== 'ready') throw new ClaudeError('not_ready', 'the exam is not confirmed yet');
    const papers = await sp.store.list(sp.T('exams', eid, 'papers'));
    // the next papers of her line are graded one by one (job ahead) once she has started: they do not wait for a batch
    const started = papers.some(s => s.status === 'review' || s.status === 'approved' || s.seen);
    const near = new Set(started ? line(papers).slice(0, sp.ahead ?? 2).map(s => s.id) : []);
    const want = job.args.papers?.length ? papers.filter(s => job.args.papers.includes(s.id)) : papers.filter(s => !near.has(s.id));
    const take = want.filter(s => s.status === 'new' && !s.batch && s.pages?.length).sort((a, b) => (a.order || 0) - (b.order || 0));
    for (const s of take) await sp.store.patch(P(sp, eid, s.id), { batch: job.id, status: 'running', error: '' });
    await save({ round: 'map', papers: take.map(s => s.id), version: ex.rubricVersion || 0, failed: [] });
    if (!take.length) return { papers: 0, graded: 0, failed: 0 };
  }

  if (st.round === 'map' && !st.batches) {
    const ex = await sp.store.get(sp.T('exams', eid)), reqs = [], meta = {};
    for (const sid of st.papers) {
      const stu = await sp.store.get(P(sp, eid, sid));
      if (!stu || stu.batch !== job.id || stu.map) continue;
      (await mapAsks(sp, ex, stu)).forEach((a, k) => {
        const id = `${sid}_m${k}`;
        reqs.push({ id, job: 'map', prompt: a.prompt, images: a.imgs });
        meta[id] = { sid, k, views: a.views };
      });
    }
    await ctx.progress({ now: `שולח ${st.papers.length} מבחנים לבדיקה בקבוצה`, total: st.papers.length, done: 0 });
    if (reqs.length) { await save({ batches: await send(sp, reqs), meta }); throw pending(sp, 'map'); }
    await save({ round: 'grade', batches: null, meta: null });
  }
  if (st.round === 'map' && st.batches) {
    const got = await collect(sp, st.batches, eid);
    if (!got) { await ctx.progress({ now: `מזהה איזו שאלה בכל דף, ב־${st.papers.length} מבחנים. זה לוקח בדרך כלל עד שעה` }); throw pending(sp, 'map'); }
    const ex = await sp.store.get(sp.T('exams', eid)), bySid = {};
    for (const [id, m] of Object.entries(st.meta)) (bySid[m.sid] ||= []).push({ id, ...m });
    const failed = [...st.failed];
    for (const [sid, list] of Object.entries(bySid)) {
      list.sort((a, b) => a.k - b.k);
      if (list.some(m => got[m.id].error)) { failed.push(sid); await release(sp, eid, sid, job.id, { status: 'new' }); continue; }
      const stu = await sp.store.get(P(sp, eid, sid));
      if (stu.map) continue;                                   // mapped meanwhile (she opened it, or the line reached it)
      await saveMap(sp, ex, stu, mergeMap(list, list.map(m => got[m.id].value)));
    }
    await save({ round: 'grade', batches: null, meta: null, failed });
  }

  if (st.round === 'grade' && !st.batches) {
    const ex = await sp.store.get(sp.T('exams', eid)), data = await gradingData(sp, ex), reqs = [], meta = {};
    for (const sid of st.papers) {
      const stu = await sp.store.get(P(sp, eid, sid));
      if (!stu || stu.batch !== job.id || !stu.map) continue;
      const skipped = [];
      for (const q of (stu.map.questions || []).filter(x => x.pages?.length)) {
        if (stu.results?.[q.q]) continue;
        const a = await gradeAsk(sp, ex, stu, q, data);
        if (!a) { skipped.push(q.q); continue; }
        const id = `${sid}_q${q.q}`;
        reqs.push({ id, job: 'grade', prompt: a.prompt, images: a.imgs });
        meta[id] = { sid, q: q.q, pgs: a.pgs, used: a.used, version: a.version };
      }
      if (skipped.length) await sp.store.patch(P(sp, eid, sid), { skipped });
    }
    reqs.sort((a, b) => meta[a.id].q - meta[b.id].q);         // one question after another: the same fixed part in a row, for the cache
    await ctx.progress({ now: `שולח ${reqs.length} שאלות לבדיקה בקבוצה` });
    if (reqs.length) { await save({ batches: await send(sp, reqs), meta }); throw pending(sp, 'grade'); }
    await save({ round: 'end', batches: null, meta: {} });
  }
  if (st.round === 'grade' && st.batches) {
    const got = await collect(sp, st.batches, eid);
    if (!got) { await ctx.progress({ now: `${Object.keys(st.meta).length} שאלות בבדיקה בקבוצה. זה לוקח בדרך כלל עד שעה, לכל היותר יום` }); throw pending(sp, 'grade'); }
    const ex = await sp.store.get(sp.T('exams', eid));
    for (const [id, m] of Object.entries(st.meta)) {
      if (got[id].error) continue;
      try { await saveGrade(sp, ex, m.sid, m.q, got[id].value, m, { keep: true }); } catch { /* a bad answer: the question stays ungraded */ }
    }
    await save({ round: 'end', batches: null });
  }

  // the end: a paper with every question graded is ready for her; one with a question missing goes back to her line
  let graded = 0;
  const failed = new Set(st.failed);
  for (const sid of st.papers) {
    const stu = await sp.store.get(P(sp, eid, sid));
    if (!stu || stu.batch !== job.id) continue;
    if (allGraded(stu)) { graded++; await release(sp, eid, sid, job.id, { status: 'review', gradedAt: Date.now(), rubricVersion: st.version, viaBatch: true }); }
    else { failed.add(sid); await release(sp, eid, sid, job.id, { status: 'new' }); }
  }
  await ctx.progress({ now: '', done: st.papers.length });
  return { papers: st.papers.length, graded, failed: failed.size };
}

/** she stopped the batch: Claude stops, and the papers go back to her line (what was graded stays) */
export async function batchCancel(sp, job) {
  for (const b of job.state?.batches || []) await sp.claude.cancelBatch(b.id).catch(() => {});
  for (const sid of job.state?.papers || []) await release(sp, job.eid, sid, job.id, { status: 'new' });
}
