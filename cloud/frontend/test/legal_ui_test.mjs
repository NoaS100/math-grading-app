// פרטיות, תנאי שימוש, הצהרת נגישות (legal.js) in a real browser on the real backend: open before sign-in, linked from the
// sign-in page and from the settings, the contact from BODEKET_CONTACT, and no page asks another server for its fonts.
//   node cloud/frontend/test/legal_ui_test.mjs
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
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-legal-'));
await fs.mkdir(OUT, { recursive: true });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'her-code:t1', BODEKET_CONTACT: 'help@example.org' }, claude: new FakeClaude({ delayMs: 1 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = [], away = new Set();
    p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/401/.test(m.text())) errors.push(m.text()); });
    p.on('request', r => { const u = new URL(r.url()); if (u.origin !== base) away.add(u.host); });
    await p.goto(`${base}/v2/`); await p.waitForSelector('.signin2');
    is('the sign-in page links to the three pages', (await p.$$eval('.signin-page .legal-links a', as => as.map(a => a.getAttribute('href')).join(' '))) === '#/privacy #/terms #/access');
    await p.click('.signin-page .legal-links a[href="#/privacy"]'); await p.waitForSelector('.legal .doc h1');
    is('פרטיות opens before sign-in', (await p.textContent('.legal .doc h1')) === 'פרטיות');
    const text = await p.textContent('.legal .doc');
    is('it says what is sent for grading, without names, and the 30 days', /Anthropic/.test(text) && /שמות התלמידים לא נשלחים/.test(text) && /30 יום/.test(text));
    is('the contact comes from the host setting', await p.isVisible('.legal .doc a[href="mailto:help@example.org"]'));
    is('marked as a first draft', (await p.textContent('.legal .draft')).includes('עורך/ת דין'));
    is('no screen names Claude', !/Claude/.test(text));
    await p.screenshot({ path: path.join(OUT, `privacy-${w}.png`), fullPage: true });
    await p.click('.legal .also a[href="#/access"]'); await p.waitForSelector('.legal .doc h1:text-is("הצהרת נגישות")');
    is('הצהרת נגישות: the standard, what is not accessible yet, and a date', /5568/.test(await p.textContent('.legal .doc')) && /מה עוד לא נגיש/.test(await p.textContent('.legal .doc')) && await p.isVisible('.legal .updated'));
    await p.screenshot({ path: path.join(OUT, `access-${w}.png`), fullPage: true });
    await p.goto(`${base}/v2/#/terms`); await p.waitForSelector('.legal .doc h1:text-is("תנאי שימוש")');
    is('תנאי שימוש: grading is a proposal she decides', /את מחליטה/.test(await p.textContent('.legal .doc')));
    await p.goto(`${base}/v2/#/`); await p.waitForSelector('.signin2');
    await p.fill('#token', 'her-code'); await p.click('#signin'); await p.waitForSelector('.map .hello');
    await p.goto(`${base}/v2/#/settings`); await p.waitForSelector('text=פרטיות ונגישות');
    is('the settings link to them', await p.isVisible('.srow .legal-links a[href="#/access"]'));
    await p.goto(`${base}/v2/#/privacy`); await p.waitForSelector('.legal .doc h1');
    is('signed in: the menu of the site is there', await p.isVisible('.bar a[href="#/settings"]'));
    await p.goto(`${base}/v2/#/students/add`); await p.waitForSelector('.data-note');
    is('adding students says what the names are for', (await p.textContent('.data-note')).includes('לא נשלחים לבדיקה'));
    const fonts = await p.evaluate(() => document.fonts.ready.then(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family).join(',')));
    is('the fonts load from this site', /Heebo/.test(fonts) && /Assistant/.test(fonts), fonts);
    is('no request left this site', away.size === 0, [...away].join(' '));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
