// "לפני שמתחילים" (B11) at /v2/: from the exam page she asks for a look at the whole class; then each question opens with
// its questions about the class, the students' own lines as examples, and her answer goes into the rubric.
//   node cloud/frontend/test/survey_ui_test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../backend/src/server.js';
import { FakeClaude } from '../../backend/src/claude.js';
import { png, RUBRIC, NAMES } from '../../backend/test/fixtures.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../../private/out/cloud/v2');
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };
const until = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 60)); } };
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-sv-'));
await fs.mkdir(OUT, { recursive: true });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 1 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
async function exam(title) {
  const eid = (await call('POST', '/api/v1/exams', { title, cls: 'יא 5' })).id;
  await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
  const j = await call('POST', `/api/v1/exams/${eid}/understanding`); await until(async () => (await call('GET', '/api/v1/jobs/' + j.id)).status === 'done');
  await call('POST', `/api/v1/exams/${eid}/confirm`, {});
  for (const name of NAMES) { const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name });
    for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
  return eid;
}
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const eid = await exam(`לפני שמתחילים ${label}`);
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdnjs/, r => r.abort());
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
    await p.goto(`${base}/v2/#/e/${eid}`); await p.waitForSelector('.ex2');
    await p.click('.side a:has-text("לפני שמתחילים")');
    await until(async () => (await call('GET', `/api/v1/exams/${eid}/survey`)).job?.status === 'done');
    const card = (await call('GET', `/api/v1/exams/${eid}/survey`)).card;
    is('the whole class is read, and there are questions about it', card.main.length > 0, JSON.stringify(card).slice(0, 200));
    const q = card.main[0].q;
    await p.reload(); await p.waitForSelector('.ex2');
    is('the exam page says what waits before starting', (await p.textContent('.side')).includes('על הכיתה'));
    await p.goto(`${base}/v2/#/e/${eid}/q/${q}`); await p.waitForSelector('.gl-what .ink'); await p.click('.gl-what .ink'); await p.waitForSelector('.kind:has-text("לפני שמתחילים")');
    is('the question opens with "לפני שמתחילים"', (await p.textContent('.where')).includes('לפני שמתחילים') && (await p.locator('.before-opts .opt').count()) >= 1);
    await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(OUT, `before-${w}.png`), fullPage: w < 700 });
    const before = (await call('GET', `/api/v1/exams/${eid}`)).rubricVersion || 0;
    await p.click('.decide .ink:has-text("להחליט כך")');
    await until(async () => (await call('GET', `/api/v1/exams/${eid}/survey`)).card.answered >= 1);
    const after = await call('GET', `/api/v1/exams/${eid}`);
    is('her answer is kept (and when it changes the rubric, a new version)', (after.rubricVersion || 0) >= before);
    await p.waitForTimeout(400);
    is('then the next question about the class, or the question\'s own work', await p.isVisible('.where'));
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
