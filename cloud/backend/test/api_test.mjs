// The whole flow through the API, with the fake Claude and a fresh data folder:
// exam → rubric → understanding → confirm → papers with pages → grading run (a job) → review → decision → approve
// → grades → usage → rate limit and resume → a restart in the middle of a run → trash → export/import → isolation.
//   node --test cloud/backend/test/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC, NAMES as ALL_NAMES } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';
import { FileStore } from '../src/store.js';

const PAGE = png(850, 1100);
const NAMES = ALL_NAMES.slice(0, 3);

let dir, app, base, fake;
const env = () => ({ BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher,tok-b:tb:teacher,tok-o:owner:admin' });
async function call(method, p, body, token = 'tok-a', headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const r = await fetch(base + p, { method, headers: { Authorization: `Bearer ${token}`, ...(body && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body == null ? undefined : isBuf ? body : JSON.stringify(body) });
  const type = r.headers.get('content-type') || '';
  return { status: r.status, body: type.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
async function until(fn, ms = 8000) {
  const t0 = Date.now();
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); }
}
const waitJob = (id, ok = s => ['done', 'failed', 'cancelled'].includes(s)) => until(async () => { const j = (await call('GET', '/api/v1/jobs/' + id)).body; return ok(j.status) && j; });
async function start(claude) {
  app = createApp({ env: env(), claude, log: () => {} });
  const a = await app.listen(0); base = `http://127.0.0.1:${a.port}`;
}

before(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-')); fake = new FakeClaude({ delayMs: 5 }); await start(fake); });
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

let eid;
const sids = [];
test('no token, no data', async () => {
  assert.equal((await call('GET', '/api/v1/exams', null, 'nope')).status, 401);
});

test('a new exam, its rubric, and how Claude understood it', async () => {
  const ex = await call('POST', '/api/v1/exams', { title: 'מתכונת חורף', cls: 'יא 3', units: '5' });
  assert.equal(ex.status, 200); eid = ex.body.id;
  assert.equal((await call('POST', `/api/v1/exams/${eid}/understanding`)).status, 202, 'a job even with no rubric');
  assert.equal((await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC, name: 'rubric.docx' })).status, 200);
  const j = await call('POST', `/api/v1/exams/${eid}/understanding`);
  assert.equal(j.status, 202);
  const done = await waitJob(j.body.id);
  assert.equal(done.status, 'done', JSON.stringify(done.error));
  const e = (await call('GET', `/api/v1/exams/${eid}`)).body;
  assert.equal(e.status, 'setup');
  assert.deepEqual(e.understanding.questions.map(q => q.q), [2, 4, 6]);
  assert.equal((await call('POST', `/api/v1/exams/${eid}/runs`, {})).status, 409, 'no grading before she confirms');
  const c = await call('POST', `/api/v1/exams/${eid}/confirm`, { setupNotes: ['סקיצה בלי חישוב: אין ניקוד חלקי'] });
  assert.equal(c.body.status, 'ready');
  assert.equal(c.body.scheme.tracks[0].n, 3);
});

test('papers with their pages', async () => {
  for (const name of NAMES) {
    const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name });
    sids.push(s.body.id);
    for (let k = 0; k < 3; k++) assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${s.body.id}/pages`, PAGE, 'tok-a', { 'Content-Type': 'image/png' })).status, 200);
  }
  const s = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}`)).body;
  assert.equal(s.pages.length, 3); assert.equal(s.pages[0].width, 850);
  const img = await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}/pages/1`);
  assert.equal(img.status, 200); assert.ok(img.body.equals(PAGE), 'the page comes back as it was sent');
  assert.equal((await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/pages`, Buffer.from('not an image'))).status, 415);
  const raw = await fs.readFile(path.join(dir, 'blobs', 't', 'ta', 'pages', s.pages[0].blob));
  assert.ok(!raw.includes(PAGE.subarray(0, 16)), 'page images are encrypted on disk');
});

test('the first two papers: a grading run that goes on without the browser', async () => {
  const j = await call('POST', `/api/v1/exams/${eid}/runs`, { limit: 2 });
  assert.equal(j.status, 202);
  assert.equal((await call('POST', `/api/v1/exams/${eid}/runs`, {})).body.id, j.body.id, 'pressing again shows the same run');
  const done = await waitJob(j.body.id);
  assert.equal(done.status, 'done', JSON.stringify(done.error));
  assert.deepEqual(done.result, { done: 2, failed: 0 });
  const list = (await call('GET', `/api/v1/exams/${eid}/papers`)).body;
  assert.deepEqual(list.map(s => s.status), ['review', 'review', 'new']);
  const s = list[0];
  assert.deepEqual(Object.keys(s.results).sort(), ['2', '4', '6']);
  // fake: −5% on questions 2 and 6, −10% on 4, each worth ⅓ → 100 − (5 + 10 + 5) / 3 = 93.3 → 94
  assert.equal(s.grade.round, 94);
  const m = s.results[4].marks.find(x => x.kind === 'deduct');
  assert.ok(m.page >= 1 && Array.isArray(m.box) && m.box.every(Number.isFinite), 'marks come back in page units, on a page');
  assert.ok(fake.calls.some(c => c.job === 'map') && fake.calls.filter(c => c.job === 'grade').length === 6);
});

test('her edits: a question saved, a stale window refused, a decision, approval', async () => {
  const s = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}`)).body;
  const r = structuredClone(s.results[2]);
  r.parts[1].steps[0].score = 60; r.marks = r.marks.filter(x => x.kind !== 'deduct');
  r.pending = [{ text: 'סעיף ב: חסר נימוק. להוריד?', part: 'ב', step: 0, options: [{ label: 'כן, 6%', score: 54 }, { label: 'לא להוריד', score: 60 }] }];
  const put = await call('PUT', `/api/v1/exams/${eid}/papers/${sids[0]}/questions/2`, { result: r }, 'tok-a', { 'If-Match': `"${s.version}"` });
  assert.equal(put.status, 200); assert.equal(put.body.grade.round, 95);      // (10 + 5) / 3 lost
  const stale = await call('PUT', `/api/v1/exams/${eid}/papers/${sids[0]}/questions/2`, { result: r }, 'tok-a', { 'If-Match': `"${s.version}"` });
  assert.equal(stale.status, 409, 'an edit from an older copy (another window) is refused, not lost');
  const d = await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/questions/2/decisions/0`, { chosen: 0 });
  assert.equal(d.status, 200); assert.equal(d.body.grade.round, 93);
  assert.ok(d.body.results[2].marks.some(x => x.kind === 'deduct' && x.amount === 6), 'the decision got its mark');
  const no = await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/approve`);
  assert.equal(no.status, 409, 'her rule: no deduction without a reason, so no approval yet');
  assert.equal(no.body.error.code, 'missing_reason');
  const withWhy = structuredClone(d.body.results[2]);
  withWhy.marks.find(x => x.kind === 'deduct' && x.amount === 6).why = 'חסר נימוק';
  assert.equal((await call('PUT', `/api/v1/exams/${eid}/papers/${sids[0]}/questions/2`, { result: withWhy }, 'tok-a', { 'If-Match': `"${d.body.version}"` })).status, 200);
  const a = await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/approve`);
  assert.equal(a.status, 200, JSON.stringify(a.body)); assert.equal(a.body.status, 'approved'); assert.equal(a.body.approvedGrade, 93);
  const g = (await call('GET', `/api/v1/exams/${eid}/grades`)).body;
  // (the third paper may already be graded too: approving starts the rolling grading of the next ones)
  assert.deepEqual(g.filter(x => x.name !== 'מאיה כהן-שלום').map(x => [x.name, x.grade]), [['איתי לוי', 94], ['נועה ברק', 93]]);
  assert.deepEqual(g.map(x => x.name), ['איתי לוי', 'מאיה כהן-שלום', 'נועה ברק'], 'sorted א״ב');
});

test('her comment on a question goes to Claude as a job', async () => {
  const j = await call('POST', `/api/v1/exams/${eid}/papers/${sids[1]}/questions/4/feedback`, { comment: 'אין ניקוד חלקי על סקיצה' });
  const done = await waitJob(j.body.id);
  assert.equal(done.status, 'done', JSON.stringify(done.error));
  const s = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).body;
  assert.equal(s.feedback.length, 1);
});

test('usage is counted per job and per exam', async () => {
  await until(async () => (await call('GET', '/api/v1/jobs')).body.every(j => !['queued', 'running', 'waiting'].includes(j.status)));
  const u = (await call('GET', '/api/v1/usage?days=1')).body;
  assert.equal(u.length, 1);
  // 6, for the two papers she sent: approving one does not grade the third by itself (background work only when she asks)
  assert.equal(u[0].jobs.grade.n, fake.calls.filter(c => c.job === 'grade').length); assert.equal(u[0].jobs.grade.n, 6); assert.ok(u[0].jobs.grade.inTok > 0);
  assert.equal(u[0].exams[eid].n, fake.calls.length);
});

test('the rate limit: the run waits and goes on by itself', async () => {
  await app.close();
  fake = new FakeClaude({ delayMs: 5, rateLimitAt: 2 }); await start(fake);
  const late = (await call('POST', `/api/v1/exams/${eid}/papers`, { name: 'עומר פרץ' })).body;   // a paper nobody graded yet
  for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${late.id}/pages`, PAGE);
  const j = await call('POST', `/api/v1/exams/${eid}/runs`, {});
  await waitJob(j.body.id, s => s === 'waiting');
  const done = await waitJob(j.body.id);
  assert.equal(done.status, 'done', JSON.stringify(done.error));
  assert.equal((await call('GET', `/api/v1/exams/${eid}/papers/${late.id}`)).body.status, 'review');
});

test('a restart in the middle of a run: it starts again where it was', async () => {
  const s = (await call('POST', `/api/v1/exams/${eid}/papers`, { name: 'יונתן אבוטבול' })).body;
  for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, PAGE);
  await app.close();
  fake = new FakeClaude({ delayMs: 150 }); await start(fake);
  const j = await call('POST', `/api/v1/exams/${eid}/runs`, {});
  await until(async () => Object.keys((await call('GET', `/api/v1/exams/${eid}/papers/${s.id}`)).body.results || {}).length >= 1);
  await app.close();                                         // the server goes away mid-run (a deploy, a crash)
  const before = fake.calls.filter(c => c.job === 'grade').length;
  fake = new FakeClaude({ delayMs: 5 }); await start(fake);
  const done = await waitJob(j.body.id);
  assert.equal(done.status, 'done');
  assert.ok(fake.calls.filter(c => c.job === 'grade').length <= 3 - Math.min(before, 3) + 1, 'questions graded before the restart are not graded again');
  assert.equal((await call('GET', `/api/v1/exams/${eid}/papers/${s.id}`)).body.status, 'review');
});

test('trash: a paper comes back, and is gone after 30 days', async () => {
  assert.equal((await call('DELETE', `/api/v1/exams/${eid}/papers/${sids[2]}`)).status, 200);
  assert.equal((await call('GET', `/api/v1/exams/${eid}/papers/${sids[2]}`)).status, 404);
  assert.equal((await call('POST', `/api/v1/exams/${eid}/trash/${sids[2]}/restore`)).status, 200);
  assert.equal((await call('GET', `/api/v1/exams/${eid}/papers/${sids[2]}`)).body.name, 'מאיה כהן-שלום');
  await call('DELETE', `/api/v1/exams/${eid}/papers/${sids[2]}`);
  const t = (await call('GET', `/api/v1/exams/${eid}/trash`)).body[0];
  await app.store.patch(['t', 'ta', 'exams', eid, 'trash', t.id], { trashedAt: Date.now() - 31 * 864e5 });
  await app.purge();
  assert.equal((await call('GET', `/api/v1/exams/${eid}/trash`)).body.length, 0);
  await assert.rejects(fs.access(path.join(dir, 'blobs', 't', 'ta', 'pages', t.pages[0].blob)), 'its page images are deleted too');
});

test('another teacher sees nothing of hers', async () => {
  assert.deepEqual((await call('GET', '/api/v1/exams', null, 'tok-b')).body, []);
  assert.equal((await call('GET', `/api/v1/exams/${eid}`, null, 'tok-b')).status, 404);
  const j = (await call('GET', '/api/v1/jobs', null, 'tok-a')).body[0];
  assert.equal((await call('GET', `/api/v1/jobs/${j.id}`, null, 'tok-b')).status, 404);
  assert.equal((await call('GET', `/api/v1/exams/..%2F..%2Fsys/papers`, null, 'tok-b')).status, 404);
  assert.equal((await call('PUT', '/api/v1/notices', { state: 'soon' }, 'tok-a')).status, 403, 'only the owner writes notices');
  assert.equal((await call('PUT', '/api/v1/notices', { state: 'soon', text: 'עדכון בקרוב' }, 'tok-o')).status, 200);
  assert.equal((await call('GET', '/api/v1/notices', null, 'tok-b')).body.state, 'soon');
});

test('export everything, import into a new space', async () => {
  const bundle = (await call('GET', '/api/v1/export')).body;
  assert.equal(bundle.format, 'bodeket-export/1');
  assert.ok(bundle.docs.some(d => d.path === `exams/${eid}`));
  const imp = await call('POST', '/api/v1/import', Buffer.from(JSON.stringify(bundle)), 'tok-b', { 'Content-Type': 'application/json' });
  assert.equal(imp.status, 200, JSON.stringify(imp.body));
  const theirs = (await call('GET', `/api/v1/exams/${eid}/papers`, null, 'tok-b')).body;
  const mine = (await call('GET', `/api/v1/exams/${eid}/papers`)).body;
  assert.deepEqual(theirs.map(s => [s.name, s.grade.round]), mine.map(s => [s.name, s.grade.round]));
  assert.equal((await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}/pages/1`, null, 'tok-b')).body.length, PAGE.length);
  assert.equal((await call('DELETE', '/api/v1/me', null, 'tok-b')).status, 200);
  assert.deepEqual((await call('GET', '/api/v1/exams', null, 'tok-b')).body, [], 'deleting the account deletes her data');
});

test('moving in from the artifact: its own paths and page images', async () => {
  // the shape the artifact's db and assets have today: students under the exam, pages as assets
  const P = 'data/users/u-artifact/app';
  const bundle = { format: 'bodeket-export/1', at: Date.now(), blobs: { a1: PAGE.toString('base64'), a2: PAGE.toString('base64') }, docs: [
    { path: `${P}/exams/e9`, data: { id: 'e9', title: 'מבחן מהארטיפקט', status: 'ready', scheme: { tracks: [{ id: 't1', name: 'מבחן', n: 1, pts: null }], def: 't1' } } },
    { path: `${P}/exams/e9/files/rubric`, data: { text: RUBRIC } },
    { path: `${P}/exams/e9/students/s1`, data: { id: 's1', name: 'שירה דהן', status: 'approved', approvedGrade: 80, pages: [{ asset: 'a1', w: 850, h: 1100, rotate: 0 }, { asset: 'a2', w: 850, h: 1100, rotate: 90 }],
      results: { 2: { q: 2, parts: [{ part: 'א', steps: [{ name: 's', weight: 100, score: 80 }] }], marks: [] } } } },
    { path: `${P}/rules/r1`, data: { text: 'על טעות נגררת לא מורידים שוב.', on: true } },
    { path: 'reports/x', data: { text: 'not hers to import' } },
  ] };
  const r = await call('POST', '/api/v1/import', Buffer.from(JSON.stringify(bundle)), 'tok-b', { 'Content-Type': 'application/json' });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual([r.body.docs, r.body.pages], [4, 2]);
  const s = (await call('GET', '/api/v1/exams/e9/papers/s1', null, 'tok-b')).body;
  assert.equal(s.grade.round, 80, 'the same grade as in the artifact');
  assert.deepEqual(s.pages.map(p => [p.width, p.rotate]), [[850, 0], [850, 90]]);
  assert.equal((await call('GET', '/api/v1/exams/e9/papers/s1/pages/2', null, 'tok-b')).body.length, PAGE.length);
  assert.equal((await call('GET', '/api/v1/rules', null, 'tok-b')).body.length, 1);
  await call('DELETE', '/api/v1/me', null, 'tok-b');
  const broken = structuredClone(bundle); delete broken.blobs.a2;
  assert.equal((await call('POST', '/api/v1/import', Buffer.from(JSON.stringify(broken)), 'tok-b')).status, 400, 'a missing page image stops the import');
  assert.deepEqual((await call('GET', '/api/v1/exams', null, 'tok-b')).body, [], 'and nothing of it was written');
});

test('the store refuses a path that leaves her space, and a wrong key', async () => {
  const s = new FileStore({ dir, key: Buffer.alloc(32, 7) });
  assert.throws(() => s.file('docs', ['t', '..', 'x']));
  await assert.rejects(s.get(['t', 'ta', 'exams', eid]), 'data sealed with another key cannot be read');
});
