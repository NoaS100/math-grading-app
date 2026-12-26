// The job queue: grading runs live here, not in the browser, so a run keeps going when she closes the page.
//
// A job is a document (sys/jobs/<id>): { tid, kind, eid, args, status, progress, error, resumeAt, ... }.
// status: queued → running → done | failed | cancelled, or → waiting (Claude's rate limit, or a batch sent to Claude that
// has not come back yet; it goes on by itself at resumeAt). job.state: what a job keeps between its runs (ctx.save).
// What a job did is saved as it goes (each graded question is written to the paper at once), so a job that stops
// for any reason starts again from where it was: graded questions are never graded twice.
//
// Local skeleton: the worker runs in the server process and finds work by reading the job documents.
// In the cloud: the same documents in Postgres, claimed with SELECT … FOR UPDATE SKIP LOCKED (or pg-boss), and
// one or more worker processes apart from the web server. See cloud/PLAN.md.
import crypto from 'node:crypto';
import { ClaudeError } from './claude.js';

const J = id => ['sys', 'jobs', id];
export const newId = () => Date.now().toString(36) + crypto.randomBytes(3).toString('hex');

export class Jobs {
  /** handlers: { kind: async (job, ctx) => result }, ctx = { progress(p), signal, ... } */
  constructor({ store, handlers, concurrency = 2, tickMs = 100, log = () => {}, onCancel = async () => {} }) {
    Object.assign(this, { store, handlers, concurrency, tickMs, log, onCancel });
    this.running = new Map();       // job id → AbortController
    this.promises = new Map();      // job id → the run, so stop() can wait for it
    this.timer = null;
  }
  /** lane: 'high' (her work, the line of papers) or 'low' (background checks); each teacher has one job at a time per lane */
  async add(tid, kind, { eid = null, args = {}, lane = 'high' } = {}) {
    if (!this.handlers[kind]) throw Object.assign(new Error('no such job: ' + kind), { code: 'bad_request' });
    const id = newId();
    return this.store.put(J(id), { tid, kind, eid, args, lane, status: 'queued', progress: { now: '', done: 0, total: 0 },
      error: null, resumeAt: null, created: Date.now(), started: null, finished: null, attempts: 0 });
  }
  /** add it unless the same job is already waiting to start (a running one looks again before it ends) */
  async ensure(tid, kind, opts = {}) {
    const args = JSON.stringify(opts.args || {});
    const same = await this.list(j => j.tid === tid && j.kind === kind && j.eid === (opts.eid ?? null) && JSON.stringify(j.args || {}) === args && (j.status === 'queued' || j.status === 'waiting'));
    return same[0] || this.add(tid, kind, opts);
  }
  async get(id) { return this.store.get(J(id)); }
  async list(filter = () => true) { return (await this.store.list(['sys', 'jobs'])).filter(filter); }
  async cancel(id) {
    this.running.get(id)?.abort();
    const j = await this.store.patch(J(id), j => ['done', 'failed', 'cancelled'].includes(j.status) ? {} : { status: 'cancelled', finished: Date.now() });
    await this.onCancel(j).catch(e => this.log('cancel', e));      // e.g. the batches it sent to Claude
    return j;
  }
  /** after a crash or a new deploy: what was running starts again */
  async recover() {
    for (const j of await this.list(j => j.status === 'running')) await this.store.patch(J(j.id), { status: 'queued' });
  }
  start() { if (!this.timer) this.timer = setInterval(() => this.tick().catch(e => this.log('jobs', e)), this.tickMs); return this; }
  /** shutting down (a deploy): running jobs stop at once and go back in line, to start again where they were */
  async stop() {
    clearInterval(this.timer); this.timer = null; this.stopping = true;
    for (const c of this.running.values()) c.abort();
    await Promise.allSettled([...this.promises.values()]);
  }

  async tick() {
    if (this.busy) return; this.busy = true;
    try {
      if (this.running.size >= this.concurrency) return;
      const now = Date.now(), all = await this.list();
      const laneOf = j => `${j.tid}|${j.lane || 'high'}`;
      const busy = new Set(all.filter(j => j.status === 'running').map(laneOf));
      const ready = all.filter(j => (j.status === 'queued' || (j.status === 'waiting' && j.resumeAt <= now)) && !this.running.has(j.id))
        .sort((a, b) => ((a.lane === 'low') - (b.lane === 'low')) || a.created - b.created);
      for (const j of ready) {
        if (this.running.size >= this.concurrency) break;
        if (busy.has(laneOf(j))) continue;                  // one job at a time per teacher and lane: her papers go in her order
        busy.add(laneOf(j));
        this.promises.set(j.id, this.runOne(j).finally(() => this.promises.delete(j.id)));
      }
    } finally { this.busy = false; }
  }
  async runOne(j) {
    const ctl = new AbortController(); this.running.set(j.id, ctl);
    const patch = f => this.store.patch(J(j.id), f);
    try {
      await patch({ status: 'running', started: j.started || Date.now(), attempts: (j.attempts || 0) + 1, resumeAt: null, error: null });
      const ctx = {
        signal: ctl.signal,
        progress: p => patch(x => ({ progress: { ...x.progress, ...p } })),
        state: j.state || null,
        save: state => patch({ state }),
        cancelled: async () => ctl.signal.aborted || (await this.get(j.id))?.status === 'cancelled',
      };
      const result = await this.handlers[j.kind](j, ctx);
      if (ctl.signal.aborted && this.stopping) { await patch({ status: 'queued' }); return; }
      await patch(x => x.status === 'cancelled' ? {} : { status: 'done', finished: Date.now(), result: result ?? null });
    } catch (e) {
      const code = e instanceof ClaudeError ? e.code : e?.code;
      if (this.stopping) {
        await patch(x => x.status === 'running' ? { status: 'queued' } : {});
      } else if (code === 'batch_pending') {                // sent to Claude as a batch: look again later, the worker is free meanwhile
        await patch({ status: 'waiting', resumeAt: Date.now() + Math.max(1, +e.retryAfter || 60) * 1000, error: null });
      } else if (code === 'rate_limited') {
        const wait = Math.max(1, +e.retryAfter || 60) * 1000;
        await patch({ status: 'waiting', resumeAt: Date.now() + wait, error: { code, message: 'Claude rate limit: going on by itself' } });
      } else if (code === 'cancelled' || ctl.signal.aborted) {
        await patch(x => x.status === 'cancelled' ? {} : { status: 'cancelled', finished: Date.now() });
      } else {
        this.log('job failed', j.kind, e);
        await patch({ status: 'failed', finished: Date.now(), error: { code: code || 'error', message: String(e?.message || e).slice(0, 300) } });
      }
    } finally { this.running.delete(j.id); }
  }
}
