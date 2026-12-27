// The grades table (cloud/frontend/v2/grades.js) in a real browser, on the real backend with the fake Claude: papers that
// still wait come first and the next step is to approve them; once all are approved, the grades go back: copied for משוב,
// Excel (CSV), the corrected papers (ZIP, with LIBS). At 1920×913 and on a phone (390×844, dark). Invented names only.
//   LIBS=<node_modules with pdf-lib@1.17.1 and jszip@3.10.1> node cloud/frontend/test/grades_ui_test.mjs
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
const LIBS = process.env.LIBS ? path.resolve(process.env.LIBS) : null;
const CDN = { 'pdf-lib/1.17.1/pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js', 'jszip/3.10.1/jszip.min.js': 'jszip/dist/jszip.min.js' };
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };
const until = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 50)); } };
await fs.mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 }, acceptDownloads: true }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true, acceptDownloads: true }]]) {
    console.log(`— ${label}`);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-gr-'));
    const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
    const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
    const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
    const job = async id => until(async () => (await call('GET', '/api/v1/jobs/' + id)).status === 'done');
    const eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).id;
    await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
    await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).id);
    await call('POST', `/api/v1/exams/${eid}/confirm`, {});
    const sids = [];
    for (const name of NAMES) { const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name }); sids.push(s.id);
      for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
    await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).id);
    for (const sid of sids.slice(0, 2)) await call('POST', `/api/v1/exams/${eid}/papers/${sid}/approve`, {});
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await ctx.route('https://cdnjs.cloudflare.com/**', r => { const k = LIBS && Object.keys(CDN).find(k => r.request().url().endsWith(k)); return k ? r.fulfill({ path: path.join(LIBS, CDN[k]), contentType: 'text/javascript' }) : r.abort(); });
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));

    await p.goto(`${base}/v2/#/e/${eid}/grades`);
    await p.waitForSelector('.gr table');
    is('two still wait: they come first, and approving them is the next step', /עוד 2 מבחנים מחכים לך/.test(await p.textContent('.what h1')) && (await p.locator('tbody tr.wait').count()) === 2
      && (await p.getAttribute('.decide a.ink', 'href')).endsWith('/s'));
    is('each question\'s cell, tinted by its score', w < 700 || (await p.locator('tbody td.q[style*="color-mix"], tbody td.q.low').count()) >= 4 * 3);
    await p.screenshot({ path: path.join(OUT, `grades-wait-${w}.png`), fullPage: w < 700 });
    await p.click('#copyAnyway');
    is('"להעתיק בכל זאת": the ones not approved are marked', /\(לא אושר\)/.test(await p.evaluate(() => navigator.clipboard.readText())));

    for (const sid of sids.slice(2)) await call('POST', `/api/v1/exams/${eid}/papers/${sid}/approve`, {});
    await p.reload(); await p.waitForSelector('#copy');
    is('all approved: the average, and giving the grades back', /ממוצע/.test(await p.textContent('.what h1')) && (await p.locator('tbody tr.wait').count()) === 0);
    await p.waitForFunction(() => document.querySelectorAll('.insights .ins').length >= 3 && !document.querySelector('.insights .wait'));
    is('under the table, what the class shows: where points were lost, repeated mistakes, who to look at', /איפה ירדו/.test(await p.textContent('.insights')) && /טעויות שחוזרות/.test(await p.textContent('.insights')) && /כדאי לשים לב/.test(await p.textContent('.insights')) && (await p.$$('.insights .lostl li')).length > 0);
    is('every row of the table shows (the table is not squeezed)', (await p.$$eval('.tbl tbody tr', rs => rs.filter(r => r.getBoundingClientRect().height > 20).length)) === (await p.$$('.tbl tbody tr')).length);
    await p.screenshot({ path: path.join(OUT, `grades-${w}.png`), fullPage: w < 700 });
    await p.click('#copy');
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    is('copied for משוב: a name and a grade on each line', clip.split('\n').length === NAMES.length && clip.split('\n').every(l => /^[^\t]+\t\d+$/.test(l)), JSON.stringify(clip));
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#csv')]);
    const csv = await fs.readFile(await dl.path(), 'utf8');
    is('Excel: every question and the grade, in Hebrew', /^\ufeffשם,שאלה 2,שאלה 4,שאלה 6,ציון,מצב/.test(csv) && csv.split('\r\n').length === NAMES.length + 1, csv.slice(0, 80));
    if (LIBS) { const [z] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('.decide button >> text=להוריד את המבחנים המתוקנים')]);
      is('the corrected papers, in one ZIP', /\.zip$/.test(z.suggestedFilename()) || (await fs.stat(await z.path())).size > 1000); }
    else console.log('· the ZIP step is skipped: set LIBS');
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true });
  }
} finally { await browser.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
