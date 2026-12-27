// Load test (the owner's video, 28.12: "load testing"): many teachers at once on one server, with the fake Claude, invented
// papers. Each teacher has an exam of PAPERS papers × 3 pages, graded; then all of them work at once, as the screens do
// (home, the exam, a question's flow, students, pages), ROUNDS times. Prints how many failed and the slowest answers.
//   node cloud/backend/load.mjs [teachers=20] [papers=30] [rounds=20]
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from './src/server.js';
import { FakeClaude } from './src/claude.js';
import { png, RUBRIC } from './test/fixtures.mjs';

const [TEACHERS = 20, PAPERS = 30, ROUNDS = 20] = process.argv.slice(2).map(Number);
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-load-'));
const tokens = Array.from({ length: TEACHERS }, (_, i) => `load-${i}:lt${i}:teacher`).join(',');
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: tokens, BODEKET_WORKERS: '4' }, claude: new FakeClaude({ delayMs: 5 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
const times = [], fails = {};
async function call(tok, method, p, body, raw) {
  const t0 = performance.now();
  try {
    const r = await fetch(base + p, { method, headers: { Authorization: 'Bearer ' + tok, ...(raw ? { 'Content-Type': 'image/png' } : body ? { 'Content-Type': 'application/json' } : {}) }, body: raw || (body ? JSON.stringify(body) : undefined) });
    const out = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.arrayBuffer();
    if (!r.ok) fails[`${method} ${p.replace(/\/[a-z0-9]{12,}/g, '/…')} ${r.status}`] = (fails[`${method} ${p.replace(/\/[a-z0-9]{12,}/g, '/…')} ${r.status}`] || 0) + 1;
    return out;
  } catch (e) { fails[`${method} network ${e.code || e.name}`] = (fails[`${method} network ${e.code || e.name}`] || 0) + 1; return null; }
  finally { times.push([performance.now() - t0, method + ' ' + p.split('/').slice(3, 6).map(x => /^[a-z0-9]{12,}$/.test(x) ? '…' : x).join('/')]); }
}
const until = async fn => { for (let i = 0; i < 2000; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 50)); } throw new Error('timed out'); };
const page = png(850, 1100);

console.log(`setting up: ${TEACHERS} teachers × ${PAPERS} papers × 3 pages…`);
const t0 = performance.now();
const setup = await Promise.all(Array.from({ length: TEACHERS }, async (_, i) => {
  const tok = `load-${i}`, eid = (await call(tok, 'POST', '/api/v1/exams', { title: 'מבחן עומס', cls: 'יא' })).id;
  await call(tok, 'PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
  const j = await call(tok, 'POST', `/api/v1/exams/${eid}/understanding`); await until(async () => (await call(tok, 'GET', '/api/v1/jobs/' + j.id))?.status === 'done');
  await call(tok, 'POST', `/api/v1/exams/${eid}/confirm`, {});
  const sids = [];
  for (let k = 0; k < PAPERS; k++) { const s = await call(tok, 'POST', `/api/v1/exams/${eid}/papers`, { name: `תלמיד/ה ${k + 1}` }); sids.push(s.id);
    for (let n = 0; n < 3; n++) await call(tok, 'POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, null, page); }
  const run = await call(tok, 'POST', `/api/v1/exams/${eid}/runs`, {}); await until(async () => ['done', 'failed'].includes((await call(tok, 'GET', '/api/v1/jobs/' + run.id))?.status));
  return { tok, eid, sids };
}));
const setupS = (performance.now() - t0) / 1000;
times.length = 0;
console.log(`set up in ${setupS.toFixed(1)} s. Now everyone at once, ${ROUNDS} rounds…`);
const t1 = performance.now();
await Promise.all(setup.map(async ({ tok, eid, sids }) => {
  for (let r = 0; r < ROUNDS; r++) {
    const sid = sids[r % sids.length];
    await Promise.all([call(tok, 'GET', '/api/v1/home'), call(tok, 'GET', `/api/v1/exams/${eid}`), call(tok, 'GET', `/api/v1/exams/${eid}/questions`)]);
    await Promise.all([call(tok, 'GET', `/api/v1/exams/${eid}/questions/2/flow`), call(tok, 'GET', `/api/v1/exams/${eid}/students`), call(tok, 'GET', `/api/v1/exams/${eid}/papers/${sid}`)]);
    await Promise.all([1, 2, 3].map(n => call(tok, 'GET', `/api/v1/exams/${eid}/papers/${sid}/pages/${n}`)));
    await call(tok, 'GET', '/api/v1/people/summary');
  }
}));
const runS = (performance.now() - t1) / 1000;
const ms = times.map(t => t[0]).sort((a, b) => a - b), q = f => ms[Math.min(ms.length - 1, Math.floor(ms.length * f))];
const byRoute = {}; for (const [t, k] of times) (byRoute[k] ||= []).push(t);
console.log(`${times.length} requests in ${runS.toFixed(1)} s (${(times.length / runS).toFixed(0)}/s). p50 ${q(0.5).toFixed(0)} ms, p95 ${q(0.95).toFixed(0)} ms, max ${ms.at(-1).toFixed(0)} ms.`);
console.log('slowest kinds (p95):'); for (const [k, v] of Object.entries(byRoute).map(([k, v]) => [k, v.sort((a, b) => a - b)[Math.floor(v.length * 0.95)]]).sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`  ${v.toFixed(0).padStart(6)} ms  ${k}`);
const nf = Object.values(fails).reduce((a, b) => a + b, 0);
console.log(nf ? `failed: ${nf}` : 'failed: none'); for (const [k, v] of Object.entries(fails)) console.log(`  ${v} × ${k}`);
await app.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 });
process.exit(nf ? 1 : 0);
