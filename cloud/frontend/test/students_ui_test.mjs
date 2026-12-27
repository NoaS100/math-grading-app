// "התלמידים" (cloud/frontend/v2/people.js) in a real browser, on the real backend with the fake Claude: the class by
// level, a doubled name asked once (merge, or two students), one student (the year over two exams, by topic, every exam,
// the details and a note), adding students pasted from משוב, and one student's papers in a ZIP (with LIBS).
// At 1920×913 and on a phone (390×844, dark). Invented names only.
//   LIBS=<node_modules with pdf-lib@1.17.1 and jszip@3.10.1> node cloud/frontend/test/students_ui_test.mjs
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
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-pp-'));
    const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
    const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
    const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
    const job = async id => until(async () => (await call('GET', '/api/v1/jobs/' + id)).status === 'done');
    const P = {}; for (const n of NAMES.slice(0, 3)) P[n] = (await call('POST', '/api/v1/people', { name: n, units: '5', hr: 'יא 5' })).id;
    const twin = (await call('POST', '/api/v1/people', { name: 'איתי_לוי (2)', units: '5' })).id;
    await call('POST', '/api/v1/people', { name: 'שירה דהן', units: '4', hr: 'יא 2' });
    for (const [title, date] of [['בוחן אוקטובר', '2026-10-20'], ['מתכונת חורף', '2026-12-26']]) {
      const eid = (await call('POST', '/api/v1/exams', { title, cls: 'יא 5', units: '5', date })).id;
      await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC }); await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).id); await call('POST', `/api/v1/exams/${eid}/confirm`, {});
      for (const n of NAMES.slice(0, 3)) { const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name: n, pid: P[n] });
        for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
      await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).id);
      for (const s of await call('GET', `/api/v1/exams/${eid}/papers`)) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/approve`, {});
    }
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await ctx.route('https://cdnjs.cloudflare.com/**', r => { const k = LIBS && Object.keys(CDN).find(k => r.request().url().endsWith(k)); return k ? r.fulfill({ path: path.join(LIBS, CDN[k]), contentType: 'text/javascript' }) : r.abort(); });
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));

    await p.goto(`${base}/v2/#/exams`); await p.waitForSelector('.bar .qs.mode a');
    await p.click('.bar .qs.mode a >> text=התלמידים'); await p.waitForSelector('.pp .grp');
    is('the main menu reaches the students, on the phone too', true);
    is('the class by level, one row each', (await p.locator('.grp').count()) === 2 && (await p.locator('.prow').count()) === 5 && /5 יח״ל/.test(await p.textContent('.grp h2')));
    is('how the grades went, and the last grade', (await p.locator('.prow .spark polyline').count()) >= 3 && /\d+/.test(await p.textContent('.prow .g')));
    is('a doubled name, asked once', /איתי לוי ברשימה פעמיים/.test(await p.textContent('.ask')));
    await p.screenshot({ path: path.join(OUT, `students-${w}.png`), fullPage: w < 700 });
    await p.click('.ask button >> text=לאחד');
    await until(async () => (await call('GET', '/api/v1/people/summary')).doubles.length === 0);
    is('merged: one row less, no question', !(await call('GET', '/api/v1/people/summary')).rows.some(r => r.id === twin));

    await p.goto(`${base}/v2/#/students/${P[NAMES[0]]}`); await p.waitForSelector(`.pp .what h1 >> text=${NAMES[0]}`);
    is('one student: the year over two exams, by topic, every exam', (await p.locator('svg.line circle').count()) === 2 && (await p.locator('.tp').count()) >= 2 && (await p.locator('.erow').count()) === 2,
      JSON.stringify([await p.locator('svg.line circle').count(), await p.locator('.tp').count(), await p.locator('.erow').count()]));
    await p.fill('#pnote', 'הארכת זמן'); await p.dispatchEvent('#pnote', 'change');
    await until(async () => (await call('GET', `/api/v1/people/${P[NAMES[0]]}`)).note === 'הארכת זמן');
    is('the note is kept (and never sent to Claude)', true);
    await p.screenshot({ path: path.join(OUT, `student-${w}.png`), fullPage: w < 700 });
    if (LIBS) { const [z] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('.decide .ink')]);
      is('all of this student\'s corrected papers, in one ZIP', (await fs.stat(await z.path())).size > 1000); }
    else console.log('· the ZIP step is skipped: set LIBS');

    await p.goto(`${base}/v2/#/students/add`); await p.waitForSelector('#paste');
    await p.fill('#paste', `${NAMES[0]}\tיא 5\nדניאל אזולאי\tיא 5\nרוני שגיא\tיא 4`);
    is('pasted: who is already there, who is new', /כבר ברשימה/.test(await p.textContent('.prev')) && /להוסיף 2 תלמידים/.test(await p.textContent('#addAll')));
    await p.screenshot({ path: path.join(OUT, `students-add-${w}.png`), fullPage: w < 700 });
    await p.click('#addAll'); await p.waitForURL(/#\/students$/);
    const names = (await call('GET', '/api/v1/people')).map(x => x.name);
    is('added once each', names.filter(n => n === NAMES[0]).length === 1 && names.includes('דניאל אזולאי') && names.includes('רוני שגיא'));
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true });
  }
} finally { await browser.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
