// Rolling her rubric corrections forward (cloud/PLAN.md §9), with the fake Claude:
// - a grade she approved (or a paper she opened) never changes without her: a proposal waits for her;
// - the first two papers of her line are always graded and up to date; the rest wait for their turn;
// - a structured correction (weights) does not call Claude;
// - the filter's "maybe" goes on to the strong model with the pages, its "no" stops there;
// - the summary card, "put back", accept all, and a proposal that went stale.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';

const PAGE = png(850, 1100);
// invented names only (app/test/make_fake_exams.py)
const NAMES = ['נועה ברק', 'איתי לוי', 'מאיה כהן-שלום', 'יונתן אבוטבול', 'שירה דהן', 'עומר פרץ'];
let dir, app, base, fake, eid;
const sid = {};
async function call(method, p, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const r = await fetch(base + '/api/v1' + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body == null ? undefined : isBuf ? body : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
}
const get = async p => (await call('GET', p)).body;
async function until(fn, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 30)); }
}
/** every job of hers has finished */
const idle = () => until(async () => { await new Promise(r => setTimeout(r, 60)); return (await get('/jobs')).every(j => !['queued', 'running', 'waiting'].includes(j.status)); });
const paper = n => get(`/exams/${eid}/papers/${sid[n]}`);
const calls = () => fake.calls.length;
const since = n => fake.calls.slice(n);
/** her line: the papers she has not opened, in her order; the first two must be graded and up to date */
async function lineReady() {
  const ex = await get(`/exams/${eid}`), ps = await get(`/exams/${eid}/papers`);
  const line = ps.filter(s => !s.seen && s.status !== 'approved' && s.status !== 'error');
  return line.slice(0, 2).map(s => ({ name: s.name, ready: s.status === 'review' && (s.rubricVersion || 0) === (ex.rubricVersion || 0) }));
}
const correct = async b => { const r = await call('POST', `/exams/${eid}/corrections`, b); assert.equal(r.status, 201, JSON.stringify(r.body)); await idle(); return r.body; };

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-corr-'));
  fake = new FakeClaude({ delayMs: 3 });
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_BACKGROUND: 'auto', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: fake, log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
  eid = (await call('POST', '/exams', { title: 'מתכונת חורף' })).body.id;
  await call('PUT', `/exams/${eid}/rubric`, { text: RUBRIC });
  await call('POST', `/exams/${eid}/understanding`); await idle();
  await call('POST', `/exams/${eid}/confirm`, {});
  for (const [i, name] of NAMES.entries()) {
    sid[i + 1] = (await call('POST', `/exams/${eid}/papers`, { name })).body.id;
    for (let k = 0; k < 3; k++) await call('POST', `/exams/${eid}/papers/${sid[i + 1]}/pages`, PAGE);
  }
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

test('rolling: after her first two, the next two in her line are graded as soon as she opens one', async () => {
  await call('POST', `/exams/${eid}/runs`, { limit: 2 }); await idle();       // בדיקת 2 מבחנים ראשונים
  assert.deepEqual((await get(`/exams/${eid}/papers`)).map(s => s.status), ['review', 'review', 'new', 'new', 'new', 'new']);
  await call('POST', `/exams/${eid}/papers/${sid[1]}/open`);
  await call('POST', `/exams/${eid}/papers/${sid[1]}/approve`);
  await call('POST', `/exams/${eid}/papers/${sid[2]}/open`); await idle();
  assert.deepEqual(await lineReady(), [{ name: NAMES[2], ready: true }, { name: NAMES[3], ready: true }]);
  assert.equal((await paper(5)).status, 'new', 'only two ahead: the fifth waits');
  await call('POST', `/exams/${eid}/runs`, {}); await idle();                 // בדיקת כל השאר
  assert.equal((await paper(1)).grade.round, 94);
});

let A;
test('a structured correction (weights) is applied by code: no call to Claude', async () => {
  const before = calls();
  const bad = await call('POST', `/exams/${eid}/corrections`, { kind: 'weights', changes: [{ q: 2, part: 'א', weight: 20 }] });
  assert.equal(bad.status, 400, 'weights that do not add up to 100 are refused'); assert.equal(bad.body.error.code, 'weights_sum');
  A = await correct({ kind: 'weights', changes: [{ q: 2, part: 'א', weight: 20 }, { q: 2, part: 'ב', weight: 80 }] });
  assert.equal(A.rubricVersion, 1);
  assert.equal(calls(), before, 'no Claude call for a weight change');
  const p3 = await paper(3);                                                    // first in her line, not opened: applied and marked
  assert.equal(p3.rubricVersion, 1);
  assert.deepEqual(p3.results[2].parts.map(p => p.steps[0].weight), [20, 80]);
  assert.equal(p3.grade.round, 93, '−5 of 60 is now −6.67 of 80: 93.3% on question 2');
  assert.match(p3.updates.at(-1).text, /^עודכן לפי התיקון במחוון: שאלה 2: סעיף א שווה 20%/);
  assert.equal(p3.approvedGrade, undefined, 'its grade is set only when she approves it');
  assert.deepEqual(await lineReady(), [{ name: NAMES[2], ready: true }, { name: NAMES[3], ready: true }], 'still two ready, now up to date');
  assert.equal((await paper(5)).rubricVersion, 0, 'the papers after the line wait for their turn');
});

test('a grade she approved does not change without her: a proposal waits', async () => {
  const p1 = await paper(1);
  assert.equal(p1.status, 'approved');
  assert.deepEqual([p1.grade.round, p1.approvedGrade], [94, 94], 'the approved paper keeps its grade');
  assert.deepEqual(p1.results[2].parts.map(p => p.steps[0].weight), [40, 60], 'and its results');
  const props = await get(`/exams/${eid}/proposals`);
  assert.deepEqual(props.map(p => [p.name, p.gradeFrom, p.gradeTo]).sort(), [[NAMES[0], 94, 93], [NAMES[1], 94, 93]].sort(), 'the opened and the approved paper: proposals');
  const card = await get(`/exams/${eid}/corrections/${A.id}`);
  assert.deepEqual([card.summary.graded, card.summary.checked, card.summary.changed, card.summary.waitingForHer.length, card.summary.notYetChecked.later],
    [6, 4, 4, 2, 2], JSON.stringify(card.summary));
  const p1prop = props.find(p => p.sid === sid[1]), p2prop = props.find(p => p.sid === sid[2]);
  const rej = await call('POST', `/exams/${eid}/proposals/${p2prop.id}/reject`);
  assert.equal(rej.status, 200); assert.equal((await paper(2)).grade.round, 94, 'rejected: nothing changes');
  const acc = await call('POST', `/exams/${eid}/proposals/${p1prop.id}/accept`);
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  assert.deepEqual([acc.body.grade.round, acc.body.approvedGrade], [93, 93], 'accepted: the new grade, approved by her');
  assert.equal((await call('POST', `/exams/${eid}/proposals/${p1prop.id}/accept`)).status, 409, 'a proposal is decided once');
});

let B, C;
test('the filter: "no" stops there, "maybe" goes to the strong model with the pages', async () => {
  let n = calls();
  B = await correct({ kind: 'text', q: 6, text: 'בסעיף ב מספיק לכתוב את התשובה בלי יחידות [לא]' });
  const b = since(n);
  assert.ok(b.length >= 4 && b.every(c => c.job === 'filter' && c.tier === 'default' && c.images === 0), JSON.stringify(b.map(c => c.job)));
  n = calls();
  C = await correct({ kind: 'text', q: 4, text: 'בסעיף ב גם הוכחה בדרך אחרת מקבלת ניקוד מלא [אולי]' });
  const c = since(n), filters = c.filter(x => x.job === 'filter'), refix = c.filter(x => x.job === 'refix');
  assert.equal(filters.length, 4); assert.equal(refix.length, 4, '"maybe" → the strong model, on every paper the filter saw');
  assert.ok(refix.every(x => x.tier === 'complex' && x.images > 0), 'with the pages');
  assert.ok(new Set(filters.map(x => x.fixed)).size === 1 && new Set(refix.map(x => x.fixed)).size === 1,
    'the fixed part (rules, rubric, correction) is the same for every paper and comes first: it can be cached');
  const p4 = await paper(4);
  assert.equal(p4.results[4].parts[1].steps[0].score, 60, 'unopened: applied (the fake gives the points back)');
  assert.equal(p4.updates.at(-1).cids[0], C.id);
  assert.deepEqual(await lineReady(), [{ name: NAMES[2], ready: true }, { name: NAMES[3], ready: true }]);
});

test('put back, a stale proposal, accept all', async () => {
  const p4 = await paper(4), key = p4.updates.at(-1).key;
  const back = await call('POST', `/exams/${eid}/papers/${sid[4]}/updates/${key}/revert`);
  assert.equal(back.body.results[4].parts[1].steps[0].score, 50, 'put back as it was');
  // paper 2 (opened) has a proposal from C; she edits question 4 herself first
  const prop = (await get(`/exams/${eid}/proposals`)).find(p => p.sid === sid[2]);
  const s2 = await paper(2), r = structuredClone(s2.results[4]); r.parts[0].steps[0].why = 'הערה שלה';
  await call('PUT', `/exams/${eid}/papers/${sid[2]}/questions/4`, { result: r });
  const st = await call('POST', `/exams/${eid}/proposals/${prop.id}/accept`);
  assert.equal(st.status, 409); assert.equal(st.body.error.code, 'stale', 'her own edit since then is never overwritten');
  await idle();
  const again = (await get(`/exams/${eid}/proposals`)).find(p => p.sid === sid[2]);
  assert.ok(again && again.id !== prop.id || again.at > prop.at, 'checked again, a new proposal');
  const all = await call('POST', `/exams/${eid}/proposals/accept-all`, {});
  assert.equal(all.status, 200); assert.ok(all.body.accepted.length >= 1);
  assert.equal((await get(`/exams/${eid}/proposals`)).length, 0, 'nothing waits for her');
  assert.equal((await paper(2)).results[4].parts[0].steps[0].why, 'הערה שלה', 'her edit is still there');
});

test('a paper that waited for its turn: one check covers every correction so far', async () => {
  assert.equal((await paper(5)).rubricVersion, 0);
  const n = calls();
  await call('POST', `/exams/${eid}/papers/${sid[3]}/open`); await idle();   // she opens the third: the fifth enters the line
  const p5 = await paper(5);
  assert.equal(p5.rubricVersion, 3, 'from version 0 to 3 in one go');
  const c = since(n);
  assert.deepEqual(c.map(x => x.job).sort(), ['filter', 'filter', 'refix'], 'A by code, B (q6) and C (q4) by the filter, C on with the pages');
  assert.deepEqual(await lineReady(), [{ name: NAMES[3], ready: true }, { name: NAMES[4], ready: true }]);
  assert.equal((await paper(6)).rubricVersion, 0, 'the sixth still waits');
  await call('POST', `/exams/${eid}/corrections/refresh-all`); await idle();  // the night run
  assert.equal((await paper(6)).rubricVersion, 3);
  const card = await get(`/exams/${eid}/corrections/${C.id}`);
  assert.equal(card.summary.done, true); assert.equal(card.summary.checked, 6);
});

test('she opens a paper while it is being brought up to date: it ends as a proposal, not a change behind her back', async () => {
  const props0 = (await get(`/exams/${eid}/proposals`)).length;
  fake.delayMs = 120;                                                         // slow enough to open it in the middle
  const n = calls();
  const r = await call('POST', `/exams/${eid}/corrections`, { kind: 'text', q: 4, text: 'בסעיף ב גם שרטוט בלי טבלה מקבל ניקוד מלא [אולי]' });
  assert.equal(r.status, 201);
  await until(async () => (await paper(4)).checking);                         // the line is checking paper 4 now
  await call('POST', `/exams/${eid}/papers/${sid[4]}/open`);
  await idle(); fake.delayMs = 3;
  const c = since(n);
  // papers 1-3 (opened before), 4 (opened now), 5 (in the line) and 6 (it came into the line): each checked once
  assert.equal(c.filter(x => x.job === 'filter').length, 6, JSON.stringify(c.map(x => x.job)));
  assert.equal(c.filter(x => x.job === 'refix').length, 6);
  const p4 = await paper(4);
  assert.ok(!p4.updates?.some(u => u.cids.includes(r.body.id)), 'not changed behind her back');
  assert.ok((await get(`/exams/${eid}/proposals`)).some(p => p.sid === sid[4] && p.cids.includes(r.body.id)), 'a proposal instead');
  assert.equal(p4.checking, null);
  assert.ok((await get(`/exams/${eid}/proposals`)).length >= props0);
});

test('two checks of the same paper at the same moment: the second one waits out (no double check)', async () => {
  const { refreshPaper } = await import('../src/corrections.js');
  const { teacherSpace } = await import('../src/grading.js');
  const { PassThroughImages } = await import('../src/images.js');
  await app.jobs.stop();                                                      // no jobs: the two checks below are the only ones
  const r = await call('POST', `/exams/${eid}/corrections`, { kind: 'text', q: 6, text: 'בסעיף א גם תשובה בשבר מקבלת ניקוד [אולי]' });
  assert.equal(r.status, 201);
  const sp = { ...teacherSpace({ store: app.store, claude: fake, images: new PassThroughImages() }, 'ta'), ahead: 2 };
  const ex = await app.store.get(['t', 'ta', 'exams', eid]), p5 = await app.store.get(['t', 'ta', 'exams', eid, 'papers', sid[5]]);
  const ctx = { signal: new AbortController().signal, progress: async () => {}, cancelled: async () => false };
  fake.delayMs = 80; const n = calls();
  const out = await Promise.all([refreshPaper(sp, ex, p5, ctx), refreshPaper(sp, ex, p5, ctx)]);
  fake.delayMs = 3;
  assert.deepEqual(out.map(o => !!o.busy).sort(), [false, true], 'one checks, the other sees it is taken');
  assert.deepEqual(since(n).map(x => x.job), ['filter', 'refix'], 'question 6 checked once');
  assert.equal((await paper(5)).checking, null, 'let go after the check');
});
