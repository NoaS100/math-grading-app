// Study groups (groups.js): a group from an exam's class, its exams and members, the view across its exams, and what
// stays when it goes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC, NAMES } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';
import { yearOf } from '../src/groups.js';

let dir, app, base;
const call = async (method, p, body, headers = {}) => { const r = await fetch(base + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body == null ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) }; };
const until = async fn => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > 15000) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };
const job = id => until(async () => ['done', 'failed'].includes((await call('GET', '/api/v1/jobs/' + id)).body.status));
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-groups-'));
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 1 }), log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
async function graded(title, names) {
  const eid = (await call('POST', '/api/v1/exams', { title, cls: 'יא 5', units: '5' })).body.id;
  await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC }); await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).body.id);
  await call('POST', `/api/v1/exams/${eid}/confirm`, {});
  for (const name of names) {
    const ppl = (await call('GET', '/api/v1/people')).body, pid = ppl.find(x => x.name === name)?.id || (await call('POST', '/api/v1/people', { name, units: '5' })).body.id;
    const s = (await call('POST', `/api/v1/exams/${eid}/papers`, { name, pid })).body;
    await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
  await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).body.id);
  return eid;
}

test('the school year runs from September to August', () => {
  assert.equal(yearOf(new Date(2026, 8, 1)), 2026); assert.equal(yearOf(new Date(2027, 7, 31)), 2026); assert.equal(yearOf(new Date(2026, 7, 31)), 2025);
});

test('a group from an exam, a second exam, the view across them, and what stays when it goes', async () => {
  const e1 = await graded('מבחן ראשון', NAMES.slice(0, 3));
  const g0 = (await call('GET', '/api/v1/groups')).body;
  assert.equal(g0.groups.length, 0); assert.equal(g0.suggested.length, 1, 'the exam\'s class is offered as a group');
  const sug = g0.suggested[0]; assert.equal(sug.name, 'יא 5 · 5 יח״ל'); assert.equal(sug.members.length, 3);
  assert.equal((await call('POST', '/api/v1/groups', { name: '' })).status, 400);
  const g = (await call('POST', '/api/v1/groups', { name: sug.name, units: sug.units, year: sug.year, members: sug.members, exams: sug.exams.map(x => x.eid) })).body;
  assert.ok(g.id); assert.equal((await call('GET', `/api/v1/exams/${e1}`)).body.gid, g.id);
  assert.equal((await call('GET', '/api/v1/groups')).body.suggested.length, 0, 'not offered again');
  const e2 = await graded('מבחן שני', [NAMES[0], NAMES[1], NAMES[3]]);
  await call('POST', `/api/v1/groups/${g.id}/exams`, { eid: e2, members: false });
  let s = (await call('GET', `/api/v1/groups/${g.id}`)).body;
  assert.deepEqual(s.exams.map(x => x.title), ['מבחן ראשון', 'מבחן שני'], 'the exams in order');
  assert.equal(s.rows.length, 3); assert.ok(s.rows.every(r => r.grades.length === 2));
  const third = s.rows.find(r => r.name === NAMES[2]); assert.equal(third.grades[1], null); assert.deepEqual(third.missing, [e2], 'no paper in the second exam');
  assert.equal(s.exams[1].missing, 1); assert.deepEqual(s.others.map(o => o.name), [NAMES[3]], 'a student of its exam who is not in the group');
  assert.ok(s.exams.every(x => x.avg != null) && s.topics.length);
  await call('PATCH', `/api/v1/groups/${g.id}`, { add: [s.others[0].pid], remove: [third.pid], name: 'יא 5 מתמטיקה' });
  s = (await call('GET', `/api/v1/groups/${g.id}`)).body;
  assert.equal(s.name, 'יא 5 מתמטיקה'); assert.ok(s.rows.some(r => r.name === NAMES[3]) && !s.rows.some(r => r.name === NAMES[2]));
  const l = (await call('GET', '/api/v1/groups')).body.groups[0]; assert.deepEqual([l.members, l.exams, l.last.title], [3, 2, 'מבחן שני']);
  assert.equal(l.avgs.length, 2, 'each exam\'s average, for the small line'); assert.equal(l.last.avg, l.avgs[1]);
  assert.ok(s.rows.every(r => r.delta.length === 2 && r.delta[0] == null), 'what changed since the last exam: nothing before the first');
  await call('DELETE', `/api/v1/groups/${g.id}/exams/${e2}`); assert.equal((await call('GET', `/api/v1/groups/${g.id}`)).body.exams.length, 1);
  assert.equal((await call('DELETE', `/api/v1/groups/${g.id}`)).status, 200);
  assert.equal((await call('GET', `/api/v1/groups/${g.id}`)).status, 404);
  assert.equal((await call('GET', `/api/v1/exams/${e1}`)).body.gid ?? null, null, 'the exam stays, without the group');
  assert.equal((await call('GET', '/api/v1/people')).body.length, 4, 'the students stay');
});
