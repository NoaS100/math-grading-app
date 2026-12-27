// "כמה עבד Claude" (cloud/frontend/v2/usage.js) in a real browser, on the real backend with the fake Claude (given a price,
// so the work costs something): the month in shekels, per exam and per student, by day and by kind, one exam, and the
// default of the upload's choice, which the upload then starts on. At 1920×913 and on a phone (390×844, dark).
//   node cloud/frontend/test/usage_ui_test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.env.BODEKET_PRICES = JSON.stringify({ fake: { in: 4, out: 20, cacheRead: 0.2 } });      // read when claude.js loads
const { createApp } = await import('../../backend/src/server.js');
const { FakeClaude } = await import('../../backend/src/claude.js');
const { png, RUBRIC, NAMES } = await import('../../backend/test/fixtures.mjs');

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../../private/out/cloud/v2');
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };
const until = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 50)); } };
await fs.mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-us-'));
    const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
    const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
    const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
    const job = async id => until(async () => (await call('GET', '/api/v1/jobs/' + id)).status === 'done');
    const eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).id;
    await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
    await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).id);
    await call('POST', `/api/v1/exams/${eid}/confirm`, {});
    for (const name of NAMES.slice(0, 3)) { const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name });
      for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
    await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).id);
    const S = await call('GET', '/api/v1/usage/summary');
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdnjs/, r => r.abort());
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));

    await p.goto(`${base}/v2/#/exams`); await p.waitForSelector('.side .quiet');
    await p.click('.side .quiet a >> text=כמה עלתה הבדיקה');
    await p.waitForSelector('.us .hero');
    is('the month in shekels, from the home screen', S.ils > 0 && /החודש: בערך .*₪/.test(await p.textContent('.what h1')), JSON.stringify(S).slice(0, 200));
    is('per student, and the exam in the table', /למבחן של תלמיד\/ה/.test(await p.textContent('.hero')) && /מבחן לדוגמה/.test(await p.textContent('.panel table')));
    is('by day: thirty days, today has a bar', (await p.locator('.days i').count()) === 30 && !/height:0%/.test(await p.getAttribute('.days i:last-child', 'style')));
    is('by kind of work, in her words', w < 700 ? /בדיקת השאלות/.test(await p.textContent('.side')) : /בדיקת השאלות/.test(await p.textContent('.side .kinds')));
    is('the counts are folded', (await p.locator('details.more:not([open])').count()) === 1);
    await p.screenshot({ path: path.join(OUT, `usage-${w}.png`), fullPage: w < 700 });
    await p.click('.opt[data-k="tomorrow"]');
    await until(async () => (await call('GET', '/api/v1/settings/grading')).default === 'tomorrow');
    is('the default of the upload\'s choice is kept', true);
    await p.click('.panel table a');
    await p.waitForSelector('.us .what h1 >> text=מבחן לדוגמה');
    is('one exam: what it cost, and what cost more', /מבחן לדוגמה: בערך/.test(await p.textContent('.what h1')) && (await p.locator('.panel tbody tr').count()) >= 2);
    await p.screenshot({ path: path.join(OUT, `usage-exam-${w}.png`), fullPage: w < 700 });
    for (const n of [NAMES[3], 'שירה דהן', 'עומר פרץ', 'אדם רוזן']) {   // more than 3 waiting: only then the choice of now or tomorrow
      const s4 = await call('POST', `/api/v1/exams/${eid}/papers`, { name: `${n} ${w}` });
      await call('POST', `/api/v1/exams/${eid}/papers/${s4.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
    await p.goto(`${base}/v2/#/e/${eid}/upload`); await p.waitForSelector('#grade');
    is('and the upload starts on it', (await p.getAttribute('.opt[data-k="tomorrow"]', 'aria-checked')) === 'true');
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true });
  }
} finally { await browser.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
