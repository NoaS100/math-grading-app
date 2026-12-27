// "איך אני בודקת" (cloud/backend/src/policy.js) through the API, with the fake Claude: the page by topic, a suggestion from her
// class decisions, a rule in her words with what it would change, and a rule kept to one exam.
//   node --test cloud/backend/test/policy_test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC, NAMES } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';

let dir, app, base, eid, fake; const sids = [];
async function call(method, p, body, headers = {}) {
  const r = await fetch(base + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body == null ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
}
const until = async (fn, ms = 10000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };
const job = async id => until(async () => { const j = (await call('GET', '/api/v1/jobs/' + id)).body; return ['done', 'failed', 'cancelled'].includes(j.status) && j; });
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-policy-'));
  fake = new FakeClaude({ delayMs: 2 });
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: fake, log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
  eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).body.id;
  await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
  await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).body.id);
  await call('POST', `/api/v1/exams/${eid}/confirm`, {});
  for (const name of NAMES.slice(0, 3)) {
    const s = (await call('POST', `/api/v1/exams/${eid}/papers`, { name })).body; sids.push(s.id);
    for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' });
  }
  await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).body.id);
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

test('the page by topic: the skill\'s standing rules in Hebrew, no suggestion yet', async () => {
  const p = (await call('GET', '/api/v1/policy')).body;
  assert.ok(p.topics.length >= 2, JSON.stringify(p.topics.map(t => t.topic)));
  const all = p.topics.flatMap(t => t.rules);
  assert.ok(all.some(r => r.kind === 'skill' && /טעות נגררת/.test(r.text)), 'the skill, in Hebrew');
  assert.equal(p.counts.suggestions, 0);
});

test('she changed Claude\'s amount for the class: a suggestion in pencil, with its papers; accepting it is her rule', async () => {
  const it = (await call('GET', `/api/v1/exams/${eid}/questions/6/flow`)).body.items[0];
  await call('POST', `/api/v1/exams/${eid}/questions/6/flow/${it.id}/decide`, { amount: 2 });
  const p = (await call('GET', '/api/v1/policy')).body, sug = p.topics.flatMap(t => t.rules).find(r => r.kind === 'suggestion');
  assert.ok(sug, 'a suggestion'); assert.equal(sug.students, 3); assert.equal(sug.from, 5); assert.equal(sug.amount, 2);
  assert.match(sug.text, /מורידים 2%/); assert.ok(sug.evidence.length >= 2 && sug.evidence[0].box, 'with the crops it comes from');
  const a = await call('POST', `/api/v1/policy/suggestions/${sug.id}/accept`, {});
  assert.equal(a.status, 200, JSON.stringify(a.body)); assert.match(a.body.text, /מורידים 2%/); assert.ok(a.body.applied, 'and what it changed');
  const p2 = (await call('GET', '/api/v1/policy')).body;
  assert.equal(p2.counts.suggestions, 0, 'it does not come back'); assert.ok(p2.topics.flatMap(t => t.rules).some(r => r.kind === 'mine' && r.id === a.body.id));
});

test('a rule in her words: how Claude understood it, one question, and what it would change; nothing saved yet', async () => {
  const n0 = (await call('GET', '/api/v1/rules')).body.length;
  const d = await call('POST', '/api/v1/policy/draft', { text: 'בגאומטריה הוכחה בלי נימוק לשלב אחד מורידים 3' });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.equal(d.body.topic, 'גאומטריה'); assert.match(d.body.text, /3%/); assert.ok(d.body.question && d.body.options.length === 2);
  assert.equal(typeof d.body.impact.update, 'number'); assert.equal(d.body.impact.update + d.body.impact.propose, 3, 'the three papers have geometry');
  assert.equal((await call('GET', '/api/v1/rules')).body.length, n0, 'nothing saved');
  assert.equal(fake.calls.at(-1).job, 'rulephrase'); assert.equal(fake.calls.at(-1).tier, 'default');
});

test('a rule kept to one exam reaches only that exam\'s grading', async () => {
  const other = (await call('POST', '/api/v1/exams', { title: 'מבחן אחר' })).body.id;
  const r = await call('POST', '/api/v1/rules', { text: 'כלל לבדיקה בלבד XYZ', scope: other });
  assert.equal(r.status, 200); assert.equal(r.body.scope, other);
  const n0 = fake.calls.length;
  await call('POST', `/api/v1/exams/${eid}/papers/${sids[2]}/recheck`, { all: true }).then(x => job(x.body.id));
  const prompts = fake.calls.slice(n0).filter(c => c.job === 'grade').map(c => c.text);
  assert.ok(prompts.length && prompts.every(t => !t.includes('XYZ')), 'not in this exam\'s grading');
  const p = (await call('GET', '/api/v1/policy')).body.topics.flatMap(t => t.rules).find(x => x.id === r.body.id);
  assert.equal(p.scopeName, 'מבחן אחר');
});
