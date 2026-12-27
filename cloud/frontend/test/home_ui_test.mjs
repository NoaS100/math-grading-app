// "המבחנים שלי" (cloud/frontend/v2/home.js) in a real browser, on the real backend with the fake Claude: the exam that
// waits and the question to start with, the other exams by what they need, and once all is approved, the class's
// corrected papers in one ZIP. At 1920×913 and on a phone (390×844, dark). Screenshots in private/out/cloud/v2/.
//   LIBS=<node_modules with pdf-lib@1.17.1 and jszip@3.10.1> node cloud/frontend/test/home_ui_test.mjs   (without LIBS the ZIP step is skipped)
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
const until = async (fn, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };
await fs.mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 }, acceptDownloads: true }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true, acceptDownloads: true }]]) {
    console.log(`— ${label}`);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-home-'));
    const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
    const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
    const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.status === 204 ? null : r.json(); };
    const job = async id => until(async () => (await call('GET', '/api/v1/jobs/' + id)).status === 'done');
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await ctx.route('https://cdnjs.cloudflare.com/**', r => { const k = LIBS && Object.keys(CDN).find(k => r.request().url().endsWith(k)); return k ? r.fulfill({ path: path.join(LIBS, CDN[k]), contentType: 'text/javascript' }) : r.abort(); });
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));

    await p.goto(`${base}/v2/`);
    await p.waitForSelector('.next');
    is('the first time: one thing, a new exam', /מבחן ראשון/.test(await p.textContent('.next')) && (await p.locator('.ex').count()) === 0);
    await p.screenshot({ path: path.join(OUT, `home-first-${w}.png`), fullPage: w < 700 });

    await call('POST', '/api/v1/exams', { title: 'מתכונת אביב', cls: 'יב 1' });
    const eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).id;
    await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
    await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).id);
    await call('POST', `/api/v1/exams/${eid}/confirm`, {});
    const sids = [];
    for (const name of NAMES.slice(0, 3)) { const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name }); sids.push(s.id);
      for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
    await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).id);
    const H = await call('GET', '/api/v1/home'), q = H.exams.find(e => e.eid === eid).next.q;

    await p.reload(); await p.waitForSelector('.next .qmap', { timeout: 8000 }).catch(async e => { console.log(JSON.stringify(H).slice(0, 900), (await p.textContent('#root')).slice(0, 400), errors); throw e; });
    is('the one that waits comes first, with where to start', /מבחן לדוגמה/.test(await p.textContent('.next h2')) && (await p.textContent('.next .ink')).includes(`שאלה ${q}`));
    is('the class at a glance', /3 מחכים לך/.test(await p.textContent('.next .legend')));
    is('the other exam, with its one step', /מתכונת אביב/.test(await p.textContent('.list')) && /להעלות מחוון/.test(await p.textContent('.list .ex .b')));
    is('a link to the app for what is not here yet', (await p.getAttribute('.list .ex .b a', 'href')).startsWith('/app/#setup-'));
    await p.screenshot({ path: path.join(OUT, `home-${w}.png`), fullPage: w < 700 });
    await p.click('.next .ink');
    await p.waitForSelector('.where .phase');
    is('the button opens that question', p.url().endsWith(`/q/${q}`));

    for (const sid of sids) await call('POST', `/api/v1/exams/${eid}/papers/${sid}/approve`, {});
    await p.goto(`${base}/v2/#/`); await p.waitForSelector('.next .kicker.calm');
    is('all approved: ready to give back', /מוכן להחזרה/.test(await p.textContent('.next h2')) && (await p.locator('details.closed-list').count()) === 0);
    await p.screenshot({ path: path.join(OUT, `home-ready-${w}.png`), fullPage: w < 700 });
    if (LIBS) {
      const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('.next .ink')]);
      const file = path.join(dir, 'class.zip'); await dl.saveAs(file);
      const JSZip = createRequire(import.meta.url)(path.join(LIBS, 'jszip'));
      const z = await JSZip.loadAsync(await fs.readFile(file)), names = Object.keys(z.files);
      is('one ZIP, a PDF for each student', names.length === 3 && names.every(n => n.endsWith('.pdf')), names.join(', '));
      is('and the PDFs are whole', (await z.file(names[0]).async('uint8array')).length > 1000);
    } else console.log('· the ZIP step is skipped: set LIBS');

    await call('DELETE', `/api/v1/exams/${eid}`);
    await p.reload(); await p.waitForSelector('.side .quiet');
    await p.click('.side .quiet a >> text=מבחנים שנמחקו');
    await p.click('dialog .ex button');
    await until(async () => (await p.locator('.next .kicker.calm').count()) === 1);
    is('a deleted exam comes back', true);
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true });
  }
} finally { await browser.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
