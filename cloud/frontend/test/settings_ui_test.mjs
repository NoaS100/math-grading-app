// "הגדרות" (#/settings, settings.js) in a real browser on the real backend: the look (dark, large) is applied at once and
// kept after a reload and on the server; the school year filters the home and says what it hides; signing out.
//   node cloud/frontend/test/settings_ui_test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../backend/src/server.js';
import { FakeClaude } from '../../backend/src/claude.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../../private/out/cloud/v2');
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-set-'));
await fs.mkdir(OUT, { recursive: true });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
const call = async (m, p, b) => (await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b ? { 'Content-Type': 'application/json' } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
await call('POST', '/api/v1/exams', { title: 'מבחן השנה', cls: 'יא 5' });
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
    await p.goto(`${base}/v2/#/exams`); await p.waitForSelector('.home');
    is('the menu has הגדרות', await p.isVisible('.bar .qs a[href="#/settings"]'));
    await p.click('.bar .qs a[href="#/settings"]'); await p.waitForSelector('text=שנת הלימודים');
    await p.screenshot({ path: path.join(OUT, `settings-${w}.png`), fullPage: w < 700 });
    await p.click('[role=radiogroup][aria-label="מראה"] >> text=כהה');
    await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    is('dark at once', true);
    await p.click('[role=radiogroup][aria-label="גודל הטקסט"] >> text=גדול');
    await p.waitForFunction(() => document.documentElement.dataset.size === 'large');
    await p.waitForTimeout(300);
    is('kept on the server too', (await call('GET', '/api/v1/settings/ui')).theme === 'dark');
    await p.reload(); await p.waitForSelector('text=שנת הלימודים');
    is('kept after a reload', await p.evaluate(() => document.documentElement.dataset.theme === 'dark' && document.documentElement.dataset.size === 'large'));
    await p.screenshot({ path: path.join(OUT, `settings-dark-${w}.png`), fullPage: w < 700 });
    await p.click('[role=radiogroup][aria-label="מראה"] >> text=כמו המחשב'); await p.click('[role=radiogroup][aria-label="גודל הטקסט"] >> text=רגיל');
    await p.waitForFunction(() => !document.documentElement.dataset.theme && !document.documentElement.dataset.size);
    await p.waitForTimeout(500);                       // the two saves above are done
    is('the school years: this one, said her way', /תשפ״|תשצ״/.test(await p.textContent('[role=radiogroup][aria-label="שנת הלימודים"]')));
    await call('PUT', '/api/v1/settings/ui', { ...(await call('GET', '/api/v1/settings/ui')), year: 2001 });
    await p.goto(`${base}/v2/#/exams`); await p.waitForSelector('.home');
    is('another year: the home says what it hides, with a way to choose', (await p.textContent('.side')).includes('משנה אחרת') && await p.isVisible('.side a[href="#/settings"]'));
    await p.goto(`${base}/v2/#/settings`); await p.waitForSelector('text=שנת הלימודים');
    await p.click('[role=radiogroup][aria-label="שנת הלימודים"] >> text=כל השנים'); await p.waitForTimeout(300);
    is('all years again', (await call('GET', '/api/v1/settings/ui')).year == null);
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
