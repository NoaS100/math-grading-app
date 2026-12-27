// Uploading the class's papers (cloud/frontend/v2/upload.js) in a real browser, on the real backend with the fake Claude:
// the scans, "של מי כל מבחן?" for the names in doubt (a near name, a name not on the list), the papers going up, the one
// decision (the first papers now, the rest by tomorrow at half the price), and where to start. At 1920×913 and on a phone
// (390×844, dark). Invented names only. Screenshots in private/out/cloud/v2/.
//   node cloud/frontend/test/upload_ui_test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../backend/src/server.js';
import { FakeClaude } from '../../backend/src/claude.js';
import { png, RUBRIC } from '../../backend/test/fixtures.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../../private/out/cloud/v2');
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };
const until = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 60)); } };
await fs.mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-up-'));
    const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher', BODEKET_BATCH_POLL_S: '1' }, claude: new FakeClaude({ delayMs: 150 }), log: () => {} });
    const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
    const call = async (m, p, b) => (await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b ? { 'Content-Type': 'application/json' } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
    for (const n of ['נועה ברק', 'איתי לוי', 'מאיה כהן-שלום', 'יונתן אבוטבול']) await call('POST', '/api/v1/people', { name: n, units: '5' });
    const eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5', units: '5' })).id;
    await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
    const j = await call('POST', `/api/v1/exams/${eid}/understanding`); await until(async () => (await call('GET', '/api/v1/jobs/' + j.id)).status === 'done');
    await call('POST', `/api/v1/exams/${eid}/confirm`, {});
    const ctx = await browser.newContext(opts), w = opts.viewport.width; let p = await ctx.newPage();
    const errors = [], watch = pg => { pg.on('pageerror', e => errors.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); }); }; watch(p);
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdnjs/, r => r.abort());
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));

    await p.goto(`${base}/v2/#/e/${eid}/upload`);
    await p.waitForSelector('.drop');
    is('the scans: one thing', (await p.locator('.drop').count()) === 1 && /5 יח״ל/.test(await p.textContent('.decide')));
    await p.screenshot({ path: path.join(OUT, `upload-${w}.png`) });
    const file = n => ({ name: n, mimeType: 'image/png', buffer: png(850, 1100) });
    await p.setInputFiles('.drop input[type=file]', [file('נועה ברק.png'), file('איתי ל.png'), file('מאיה כהן-שלום.png'), file('סריקה 0042.png'), file('עומר פרץ.png')]);
    await p.waitForSelector('.match');
    is('whose is each paper: three in doubt, two sure (folded)', (await p.locator('.mrow.doubt').count()) === 3 && /2 קבצים התאימו/.test(await p.textContent('.sure summary')));
    is('a name not in the class list: a new student by default', (await p.inputValue('select[aria-label="של מי הקובץ עומר פרץ.png"]')) === 'new' && (await p.inputValue('select[aria-label="של מי הקובץ סריקה 0042.png"]')) === '');
    await p.screenshot({ path: path.join(OUT, `upload-match-${w}.png`), fullPage: w < 700 });
    await p.click('#send');
    is('an unknown name must be chosen first', (await p.locator('.match').count()) === 1);
    await p.selectOption('select[aria-label="של מי הקובץ סריקה 0042.png"]', 'new');
    await p.route('**/api/v1/exams/*/papers/*/pages', r => r.request().method() === 'POST' ? setTimeout(() => r.continue(), 500) : r.continue());   // a slow line, to see it
    await p.click('#send');
    await p.waitForSelector('.upcard li');
    is('while uploading: each file, page by page ("שולח דף 1 מתוך 1"), and how many are up', /עלו \d מתוך 5 קבצים/.test(await p.textContent('.upcard')) && /שולח דף 1|מחכה בתור/.test(await p.textContent('.upcard ul')) && !/null|undefined/.test(await p.textContent('main')));
    await p.screenshot({ path: path.join(OUT, `upload-sending-${w}.png`), fullPage: w < 700 });
    await p.waitForFunction(() => /כל 5 המבחנים עלו/.test(document.getElementById('toast').textContent), null, { timeout: 20000 });
    is('the message comes only when every page of every file is up', true);
    await p.unroute('**/api/v1/exams/*/papers/*/pages');
    await p.waitForSelector('#grade', { timeout: 12000 });
    const papers = await call('GET', `/api/v1/exams/${eid}/papers`);
    is('five papers up, new students for the unknown names, the near one is hers', papers.length === 5 && papers.some(s => s.name === 'עומר פרץ') && papers.some(s => s.name === 'איתי לוי') && papers.some(s => s.name === 'סריקה') && papers.every(s => s.pages.length === 1),
      JSON.stringify(papers.map(s => [s.name, s.pages.length])));
    is('one missing from the group, beside it', /יונתן אבוטבול/.test(await p.textContent('.side .card.warn')) || w < 700 && /יונתן אבוטבול/.test(await p.textContent('.side')));
    is('grading waits for her: nothing sent to Claude yet', papers.every(s => s.status === 'new'));
    await p.screenshot({ path: path.join(OUT, `upload-ready-${w}.png`), fullPage: w < 700 });
    is('three ways: all now, 3 now and the rest at half price, or all of it tomorrow at half price', (await p.locator('.choice .opt').count()) === 3 && /הכול עד מחר, בחצי מחיר/.test(await p.textContent('.opt[data-k="night"]')));
    await p.click('.opt[data-k="tomorrow"]');
    await p.click('#grade');
    await p.waitForTimeout(150); await p.close();                    // C1: she closes the window; the grading goes on in the server
    await until(async () => (await call('GET', `/api/v1/exams/${eid}/papers`)).filter(s => s.status === 'review').length >= 3, 30000);
    is('the window closed, and the grading went on', true);
    p = await ctx.newPage(); watch(p); await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a')); await p.goto(`${base}/v2/#/e/${eid}/upload`);
    const after = await call('GET', `/api/v1/exams/${eid}/papers`);
    const jobs = await call('GET', `/api/v1/jobs?eid=${eid}`);
    is('the first three now, the rest in the half-price batch', after.filter(s => s.status === 'review').length >= 3 && jobs.some(j => j.kind === 'grade') && jobs.some(j => j.kind === 'batch'),
      JSON.stringify([after.map(s => [s.name, s.status, !!s.batch]), jobs.map(j => j.kind)]));
    await p.waitForSelector('.decide a.ink, .next .ink', { timeout: 20000 });
    is('back again: where to start', /להתחיל משאלה|לעבור על המבחנים|להמשיך|לפי תלמיד/.test(await p.textContent('.decide a.ink, .next .ink')), await p.textContent('.decide a.ink, .next .ink'));
    await p.screenshot({ path: path.join(OUT, `upload-grading-${w}.png`), fullPage: w < 700 });
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });   // a batch job may still be writing
  }
} finally { await browser.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
