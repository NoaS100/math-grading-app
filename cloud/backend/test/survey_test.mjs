// The class survey before grading (PLAN.md §10) and working by question (§11), with the fake Claude:
// - fingerprints come from the map calls: no other call sends images;
// - the class analysis gets no names (labels only) and no images;
// - an answer on the card becomes a structured decision and a new rubric version, before any grading, and grading gets it;
// - by question: the first two answers to the question are always graded and up to date; a correction in another question
//   does not touch them;
// - no grade changes without her, by question too; a paper is ready to return only when all its questions are approved.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { png, RUBRIC } from './fixtures.mjs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';
import { createRequire } from 'node:module';
const G = createRequire(import.meta.url)('../../shared/grader.cjs');

const PAGE = png(850, 1100);
const NAMES = ['נועה ברק', 'איתי לוי', 'מאיה כהן-שלום', 'יונתן אבוטבול', 'שירה דהן'];   // invented (make_fake_exams.py)
let dir, app, base, fake, eid;
const sid = {};
async function call(method, p, body) {
  const r = await fetch(base + '/api/v1' + p, { method, headers: { Authorization: 'Bearer tok-a', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
}
const get = async p => (await call('GET', p)).body;
async function until(fn, ms = 10000) { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 30)); } }
const idle = () => until(async () => { await new Promise(r => setTimeout(r, 60)); return (await get('/jobs')).every(j => !['queued', 'running', 'waiting'].includes(j.status)); });
const paper = n => get(`/exams/${eid}/papers/${sid[n]}`);
const since = n => fake.calls.slice(n);
const answers = q => get(`/exams/${eid}/questions/${q}/answers`);
const lineOf = async q => (await answers(q)).filter(a => a.inLine).map(a => ({ name: a.name, ready: a.ready }));

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-survey-'));
  fake = new FakeClaude({ delayMs: 3 });
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_BACKGROUND: 'auto', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: fake, log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
  eid = (await call('POST', '/exams', { title: 'מתכונת חורף' })).body.id;
  await call('PUT', `/exams/${eid}/rubric`, { text: RUBRIC });
  await call('POST', `/exams/${eid}/understanding`); await idle();
  await call('POST', `/exams/${eid}/confirm`, {});
  for (const [i, name] of NAMES.entries()) {
    sid[i + 1] = (await call('POST', `/exams/${eid}/papers`, { name })).body.id;
    for (let k = 0; k < 3; k++) await fetch(`${base}/api/v1/exams/${eid}/papers/${sid[i + 1]}/pages`, { method: 'POST', headers: { Authorization: 'Bearer tok-a', 'Content-Type': 'image/png' }, body: PAGE });
  }
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

let survey;
test('the survey: fingerprints come with the map calls, no other call sends images', async () => {
  const n = fake.calls.length;
  assert.equal((await call('POST', `/exams/${eid}/survey`, {})).status, 202);
  await idle();
  const c = since(n);
  assert.deepEqual(c.filter(x => x.images > 0).map(x => x.job), Array(5).fill('map'), 'one map call per paper, and nothing else with images');
  assert.deepEqual(c.filter(x => x.job === 'analyze').length, 3, 'one analysis per question');
  const p1 = await paper(1);
  assert.equal(p1.map.prints.length, 6, 'a fingerprint for every part of every question');
  assert.deepEqual(Object.keys(p1.map.prints[0]).sort(), ['answer', 'box', 'flags', 'method', 'page', 'part', 'q', 'sure']);
  assert.ok(p1.map.prints.every(x => x.box.every(Number.isFinite)), 'positions in page units');
  assert.deepEqual(Object.keys(p1.results || {}), [], 'nothing is graded by the survey');
  survey = (await get(`/exams/${eid}/survey`)).card;
});

test('the class analysis gets no names and no images', () => {
  const an = fake.calls.filter(x => x.job === 'analyze');
  for (const x of an) {
    assert.equal(x.images, 0);
    for (const name of NAMES) assert.ok(!x.text.includes(name), `no "${name}" in the analysis`);
    assert.match(x.text, /^S1: /m, 'students are labels');
  }
});

test('the card: at most six questions by impact, the rest under "less important", examples near the answer', async () => {
  assert.equal(survey.main.length, 6);
  assert.ok(survey.minor.length >= 3);
  const imp = survey.main.map(i => i.impact);
  assert.deepEqual(imp, [...imp].sort((a, b) => b - a), 'sorted by students × points');
  assert.equal(survey.main[0].kind, 'value'); assert.equal(survey.main[0].count, 5);
  assert.ok(survey.main.every(i => i.options.length >= 2 && i.options.length <= 3), '2-3 ready answers, the recommendation first');
  const ex = (await call('GET', `/exams/${eid}/survey/items/${survey.main[0].id}/examples/0`)).body;
  assert.ok(ex.crop[1] >= Math.round(1000 * 1100 / 850 * 0.12) - 1 || ex.page > 1, 'never the top of the first page, where the name is');
  assert.ok(ex.crop[0] <= ex.box[0] && ex.crop[3] >= ex.box[3], 'the answer is inside the crop');
});

test('an answer on the card is a structured decision and a new rubric version, before any grading', async () => {
  const value = survey.main.find(i => i.kind === 'value' && i.q === 2);
  const r = await call('POST', `/exams/${eid}/survey/items/${value.id}/answer`, { option: 0 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.correction.kind, r.body.correction.q, r.body.correction.answer], ['answer', 2, 'x = 2']);
  const ex = await get(`/exams/${eid}`);
  assert.equal(ex.rubricVersion, 1);
  assert.ok(ex.notes.some(t => t.includes('x = 2')), 'grading gets it with the exam\'s decisions');
  assert.equal((await call('POST', `/exams/${eid}/survey/items/${value.id}/answer`, { option: 0 })).status, 409, 'answered once');
  const method = [...survey.main, ...survey.minor].find(i => i.kind === 'method' && i.q === 4);
  const m = await call('POST', `/exams/${eid}/survey/items/${method.id}/answer`, { option: 1 });
  assert.deepEqual([m.body.correction.kind, m.body.correction.credit], ['method', 50]);
  const err = [...survey.main, ...survey.minor].find(i => i.kind === 'common_error' && i.q === 2);
  const d = await call('POST', `/exams/${eid}/survey/items/${err.id}/answer`, { option: 0 });
  assert.deepEqual([d.body.correction.kind, d.body.correction.amount], ['deduction', 5]);
  assert.ok(d.body.rule?.suggested, 'Claude thought it general: "save in my rules?" is offered');
  const later = [...survey.main, ...survey.minor].find(i => i.kind === 'common_error' && i.q === 6);
  const l = await call('POST', `/exams/${eid}/survey/items/${later.id}/answer`, { later: true });
  assert.match(l.body.correction.text, /לשאול את המורה/, '"not now" becomes a decision waiting on each paper it concerns');
  assert.equal((await get(`/exams/${eid}`)).rubricVersion, 4);
  assert.ok(fake.calls.every(x => x.job !== 'grade'), 'still nothing graded');
});

test('by question: the first two answers are graded and up to date, the rest wait', async () => {
  const n = fake.calls.length;
  const st = await call('POST', `/exams/${eid}/questions/2/start`);
  assert.equal(st.body.card.questions[0], 2, 'the card of this question only');
  await idle();
  assert.deepEqual(await lineOf(2), [{ name: NAMES[0], ready: true }, { name: NAMES[1], ready: true }]);
  const c = since(n).filter(x => x.job === 'grade');
  assert.equal(c.length, 2); assert.ok(c.every(x => /TASK: grade question 2/.test(x.text)), 'only question 2');
  assert.ok(c.every(x => x.text.includes('x = 2')), 'graded with her decision from the card');
  assert.deepEqual((await answers(2)).map(a => a.state), ['graded', 'graded', 'waiting', 'waiting', 'waiting']);
  await call('POST', `/exams/${eid}/papers/${sid[1]}/questions/2/open`); await idle();
  assert.deepEqual(await lineOf(2), [{ name: NAMES[1], ready: true }, { name: NAMES[2], ready: true }], 'she opened one: the next is ready');
  assert.ok((await answers(2))[0].paper.startsWith('#paper/'), 'a link to the whole paper');
});

test('a correction in another question does not touch this one; in this one, it updates the line and proposes the rest', async () => {
  let n = fake.calls.length;
  await call('POST', `/exams/${eid}/corrections`, { kind: 'text', q: 4, text: 'בסעיף א מספיק נימוק במילים [אולי]' }); await idle();
  assert.deepEqual(since(n).map(x => x.job), [], 'question 4: nothing to do on the answers to question 2');
  assert.deepEqual(await lineOf(2), [{ name: NAMES[1], ready: true }, { name: NAMES[2], ready: true }]);
  await call('POST', `/exams/${eid}/papers/${sid[2]}/questions/2/approve`);
  const before2 = (await paper(2)).results[2], before1 = (await paper(1)).results[2];
  n = fake.calls.length;
  await call('POST', `/exams/${eid}/corrections`, { kind: 'text', q: 2, text: 'בסעיף ב מספיקה תשובה בלי בדיקה [אולי]' }); await idle();
  assert.deepEqual(await lineOf(2), [{ name: NAMES[2], ready: true }, { name: NAMES[3], ready: true }]);
  assert.deepEqual((await paper(2)).results[2], before2, 'the question she approved: unchanged');
  assert.deepEqual((await paper(1)).results[2], before1, 'the question she opened: unchanged');
  const props = await get(`/exams/${eid}/proposals`);
  assert.deepEqual(props.map(p => p.sid).sort(), [sid[1], sid[2]].sort(), 'both wait for her');
  assert.ok((await paper(3)).updates.some(u => u.q === 2), 'the unopened answer in the line: updated and marked');
  assert.ok(since(n).every(x => x.job !== 'grade' || /question 2/.test(x.text)));
});

test('a paper is ready to return only when all its questions are approved; approving changes no grade', async () => {
  await call('POST', `/exams/${eid}/runs`, {}); await idle();        // the rest graded (בדיקת כל השאר)
  let p2 = await paper(2);
  assert.deepEqual([p2.questionsApproved, p2.questionsTotal, p2.readyToReturn, p2.approvedGrade], [1, 3, false, undefined]);
  const g = p2.grade.round;
  await call('POST', `/exams/${eid}/papers/${sid[2]}/questions/4/approve`);
  p2 = await paper(2); assert.equal(p2.readyToReturn, false);
  await call('POST', `/exams/${eid}/papers/${sid[2]}/questions/6/approve`);
  p2 = await paper(2);
  assert.deepEqual([p2.readyToReturn, p2.status, p2.approvedGrade, p2.grade.round], [true, 'approved', g, g]);
  const prop = (await get(`/exams/${eid}/proposals`)).find(p => p.sid === sid[2]);
  const acc = await call('POST', `/exams/${eid}/proposals/${prop.id}/accept`);
  assert.equal(acc.body.approvedGrade, acc.body.grade.round, 'she accepts: the new grade is the approved one');
  assert.equal(acc.body.qApproved[2].pct, G.score(acc.body.results[2]).pct, 'the approved question keeps her approval, with the accepted result');
  assert.notEqual(acc.body.grade.round, g, 'the grade moved only now, when she accepted');
});
