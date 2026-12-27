// "של מי כל מבחן?" (cloud/backend/src/people.js) through the API: each file against her class list, sure or in doubt
// with the reason, and who of the group has no paper yet. Invented names only.
//   node --test cloud/backend/test/people_test.mjs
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
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-people-'));
  fake = new FakeClaude({ delayMs: 2 });
  app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: fake, log: () => {} });
  base = `http://127.0.0.1:${(await app.listen(0)).port}`;
});
after(async () => { await app?.close(); await fs.rm(dir, { recursive: true, force: true }); });

test('each file against the class list: sure, near, already here, another level, unknown; and who is missing', async () => {
  const P = {};
  for (const [n, u] of [['נועה ברק', '5'], ['עומר פרץ', '5'], ['ליה מזרחי', '5'], ['אדם רוזן', '5'], ['שירה דהן', '4']]) P[n] = (await call('POST', '/api/v1/people', { name: n, units: u })).body.id;
  assert.equal((await call('GET', '/api/v1/people')).body.length, 5);
  eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', units: '5' })).body.id;
  await call('POST', `/api/v1/exams/${eid}/papers`, { name: 'ליה מזרחי', pid: P['ליה מזרחי'] });
  const m = (await call('POST', `/api/v1/exams/${eid}/papers/match`, { files: ['נועה ברק.pdf', 'עומר פ.pdf', 'ליה_מזרחי (2).pdf', 'שירה דהן.pdf', 'סריקה 0042.pdf'] })).body;
  const by = Object.fromEntries(m.rows.map(r => [r.file, r]));
  assert.deepEqual([by['נועה ברק.pdf'].pid, by['נועה ברק.pdf'].sure, by['נועה ברק.pdf'].why], [P['נועה ברק'], true, '']);
  assert.equal(by['עומר פ.pdf'].pid, P['עומר פרץ']); assert.match(by['עומר פ.pdf'].why, /לא זהה/);
  assert.ok(by['ליה_מזרחי (2).pdf'].had, 'a paper already here'); assert.match(by['ליה_מזרחי (2).pdf'].why, /להחליף/);
  assert.match(by['שירה דהן.pdf'].why, /4 יח״ל/);
  assert.equal(by['סריקה 0042.pdf'].pid, null); assert.match(by['סריקה 0042.pdf'].why, /לא מצאתי/);
  assert.deepEqual(m.missing.map(x => x.name).sort(), ['אדם רוזן', 'נועה ברק', 'עומר פרץ'].sort(), 'the 5 יח״ל group without a paper');
});

test('the class: several added at once, a doubled name, a new name on every paper, merging', async () => {
  const r = (await call('POST', '/api/v1/people', { units: '5', names: [{ name: 'נועה ברק', hr: 'יא 5' }, { name: 'דניאל אזולאי', hr: 'יא 5' }, 'רוני שגיא'] })).body;
  assert.deepEqual([r.added.map(x => x.name), r.had], [['דניאל אזולאי', 'רוני שגיא'], ['נועה ברק']]);
  const twin = (await call('POST', '/api/v1/people', { name: 'ליה_מזרחי (2)' })).body.id;
  let s = (await call('GET', '/api/v1/people/summary')).body;
  assert.equal(s.doubles.length, 1, JSON.stringify(s.doubles));
  const lia = s.rows.find(x => x.name === 'ליה מזרחי');
  await call('POST', `/api/v1/exams/${eid}/papers`, { name: 'ליה_מזרחי (2)', pid: twin });
  const m = (await call('POST', `/api/v1/people/${twin}/merge`, { into: lia.id })).body;
  assert.equal(m.moved, 1);
  const papers = (await call('GET', `/api/v1/exams/${eid}/papers`)).body.filter(x => x.pid === lia.id);
  assert.ok(papers.length === 2 && papers.every(x => x.name === 'ליה מזרחי'), 'both papers are hers now, under her name');
  assert.equal((await call('GET', '/api/v1/people/summary')).body.doubles.length, 0);
  await call('PATCH', `/api/v1/people/${lia.id}`, { name: 'ליה מזרחי-כהן', note: 'הארכת זמן' });
  assert.ok((await call('GET', `/api/v1/exams/${eid}/papers`)).body.filter(x => x.pid === lia.id).every(x => x.name === 'ליה מזרחי-כהן'), 'the new name on every paper');
  const one = (await call('GET', `/api/v1/people/${lia.id}`)).body;
  assert.deepEqual([one.name, one.note, one.exams.length], ['ליה מזרחי-כהן', 'הארכת זמן', 0], 'papers not graded are not in the year (the exam is not confirmed)');
});
