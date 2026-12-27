// "What is happening now" (working.js) in a real browser, with a slow fake Claude: while the rubric is read, the steps, a
// moving bar, one line on the step and the time; while the class is graded, the paper and question being graded. With less
// motion the bar does not move. Screenshots in private/out/cloud/v2/.
//   node cloud/frontend/test/working_ui_test.mjs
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
const until = async (fn, ms = 30000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 50)); } };
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-work-'));
await fs.mkdir(OUT, { recursive: true });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2500 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }],
    ['less motion', { viewport: { width: 1920, height: 913 }, reducedMotion: 'reduce' }]]) {
    console.log(`— ${label}`);
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width, still = !!opts.reducedMotion;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
    // the rubric being read
    const eid = (await call('POST', '/api/v1/exams', { title: `מבחן ${label}`, cls: 'יא 5' })).id;
    await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
    const j = await call('POST', `/api/v1/exams/${eid}/understanding`);
    await p.goto(`${base}/v2/#/e/${eid}/setup`); await p.waitForSelector('.working .wnow');
    const first = await p.textContent('.working .wnow');
    is('while the rubric is read: the step, in bold, and what happens in it now', (await p.textContent('.working li.on')).includes('קריאת המחוון') && /עכשיו: .+/.test(first), first);
    is('how long it has been, and how long it usually takes', /עבר \d+:\d\d · בדרך כלל דקה או שתיים/.test(await p.textContent('.working .wtime')));
    const moves = await p.$eval('.wbar i.now b', b => getComputedStyle(b).animationName !== 'none' && getComputedStyle(b).display !== 'none').catch(() => false);
    is(still ? 'less motion: the bar does not move' : 'the bar moves', still ? !moves : moves);
    is('nothing names Claude', !/Claude/.test(await p.textContent('main')));
    await p.screenshot({ path: path.join(OUT, `working-${still ? 'still' : w}.png`) });
    await until(async () => (await call('GET', '/api/v1/jobs/' + j.id)).status === 'done');
    // the class being graded
    await call('POST', `/api/v1/exams/${eid}/confirm`, {});
    for (const name of NAMES.slice(0, 2)) { const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name }); await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
    const run = await call('POST', `/api/v1/exams/${eid}/runs`, {});
    await p.goto(`${base}/v2/#/e/${eid}/upload`); await p.reload();
    await p.waitForSelector('.nowline .wnow', { timeout: 20000 });
    const g = await p.textContent('.nowline');
    is('while the class is graded: whose paper and which step, and how many are done', /עכשיו: .+: (הדפים ממוינים לשאלות|נבדקת שאלה \d+ \(\d+ מתוך \d+\))/.test(g) && /\d+ מתוך 2 מבחנים נבדקו/.test(g), g);
    if (!still) await p.screenshot({ path: path.join(OUT, `working-grade-${w}.png`), fullPage: w < 700 });
    await until(async () => (await call('GET', '/api/v1/jobs/' + run.id)).status === 'done', 60000);
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
