// Signing in at /v2/ (admin.js) in a real browser on the real backend: a wrong code says so; the owner makes a code for a
// teacher (shown once), signs out; the teacher signs in with it, stays signed in in a new tab (the cookie), sees only her
// own exams; the code taken back stops working.
//   node cloud/frontend/test/signin_ui_test.mjs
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
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-in-'));
await fs.mkdir(OUT, { recursive: true });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'own-code:owner:admin,100200300400:t1:admin,1002003004005006:t2:teacher' }, claude: new FakeClaude({ delayMs: 1 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
await fetch(base + '/api/v1/exams', { method: 'POST', headers: { Authorization: 'Bearer own-code', 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'של הבעלים' }) });
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|401/.test(m.text())) errors.push(m.text()); });
    p.on('dialog', d => d.accept());
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await p.goto(`${base}/v2/`); await p.waitForSelector('.signin2');
    await p.screenshot({ path: path.join(OUT, `signin-${w}.png`) });
    await p.fill('#token', 'wrong'); await p.click('#signin'); await p.waitForSelector('.signin2 .err:not([hidden])');
    is('a wrong code says so', (await p.textContent('.signin2 .err')).includes('הקוד לא נכון'));
    await p.fill('#token', 'own-code'); await p.click('#signin'); await p.waitForSelector('.map .hello');
    await p.goto(`${base}/v2/#/settings`); await p.waitForSelector('text=קודי כניסה');
    await p.click('a[href="#/admin"]'); await p.waitForSelector('text=קוד חדש');
    await p.fill('input[aria-label="למי הקוד"]', `המורה ${w}`); await p.click('main .ink:text-is("ליצור קוד")'); await p.waitForSelector('.newcode code');
    const code = (await p.textContent('.newcode code')).trim();
    is('the code, once, with a way to send it', await p.isVisible('.newcode a[href^="https://wa.me/"]') && /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/.test(code) && (await p.textContent('.newcode')).includes('רק עכשיו'), code);
    await p.screenshot({ path: path.join(OUT, `admin-${w}.png`), fullPage: w < 700 });
    await p.goto(`${base}/v2/#/settings`); await p.waitForSelector('text=יציאה מהחשבון'); await p.click('text=יציאה מהחשבון'); await p.waitForSelector('.signin2');
    is('signed out', true);
    await p.fill('#token', code);
    is('the code pasted whole: into its four boxes', (await p.$$eval('.code4 .cbox', bs => bs.map(b => b.value).join('-'))) === code);
    await p.click('#signin'); await p.waitForSelector('.map .hello');
    is('her own exams only', !(await p.textContent('main')).includes('של הבעלים'));
    const p2 = await ctx.newPage(); await p2.goto(`${base}/v2/`); await p2.waitForSelector('.map .hello, .signin2');
    is('a new tab: still signed in (30 days on this computer)', await p2.isVisible('.map .hello'));
    await p2.close();
    const list = await (await fetch(base + '/api/v1/admin/codes', { headers: { Authorization: 'Bearer own-code' } })).json();
    await fetch(base + '/api/v1/admin/codes/' + list.find(c => c.name === `המורה ${w}`).id, { method: 'DELETE', headers: { Authorization: 'Bearer own-code' } });
    await p.reload(); await p.waitForSelector('.signin2');
    is('the code taken back: the sign-in again', true);
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // her own code (BODEKET_DEV_TOKENS), typed one key at a time: the boxes split it as she types, and it still works
  for (const own of ['100200300400', '1002003004005006']) {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 913 } }), p = await ctx.newPage();
    await p.goto(`${base}/v2/`); await p.waitForSelector('.signin2');
    await p.click('#token'); await p.keyboard.type(own, { delay: 15 });
    await p.click('#signin'); await p.waitForSelector('.map .hello, .signin2 .err:not([hidden])');
    is(`her own code of ${own.length} digits, typed: signed in`, await p.isVisible('.map .hello'));
    await p.goto(`${base}/v2/#/settings`); await p.waitForSelector('text=שנת הלימודים');
    is('and the screens after it work too', true);
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
