// The frontend skeleton in a real browser, against the real backend with the fake Claude:
// sign in → new exam → rubric → "Claude, תקרא את המחוון" → confirm → upload two papers → "בדיקת 2 מבחנים ראשונים"
// → the paper → approve → grades table. At her screen size (1920×913) and on a phone, in both themes.
//   node cloud/frontend/test/ui_test.mjs        (Playwright and Chromium preinstalled; screenshots in private/out/cloud/)
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../backend/src/server.js';
import { FakeClaude } from '../../backend/src/claude.js';
import { png, RUBRIC, NAMES } from '../../backend/test/fixtures.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');   // the preinstalled one (require finds it, import does not)
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../../private/out/cloud');
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-ui-'));
await fs.mkdir(OUT, { recursive: true });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir }, claude: new FakeClaude({ delayMs: 30 }), log: () => {} });
const { port } = await app.listen(0);
const base = `http://127.0.0.1:${port}/`;
const page1 = { name: 'p1.png', mimeType: 'image/png', buffer: png(850, 1100) };
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark' }]]) {
    console.log(`— ${label}`);
    const ctx = await browser.newContext(opts), p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await p.goto(base);
    await p.fill('#token', 'dev-teacher'); await p.click('#signin');
    await p.fill('#title', `מתכונת חורף ${label}`); await p.fill('#cls', 'יא 3'); await p.click('#create');
    await p.waitForSelector('#rubric');
    await p.fill('#rubric', RUBRIC); await p.click('#understand');
    await p.waitForSelector('#confirm', { timeout: 10000 });
    is('Claude\'s reading of the rubric is shown', (await p.locator('tbody tr').count()) === 3);
    await p.click('#confirm');
    for (const name of NAMES.slice(0, 3)) {
      await p.waitForSelector('#pname');
      await p.fill('#pname', name); await p.setInputFiles('#pfiles', [page1, { ...page1, name: 'p2.png' }, { ...page1, name: 'p3.png' }]); await p.click('#upload');
      await p.waitForSelector(`#papers td:text-is("${name}")`);
    }
    await p.click('#pilot');
    await p.waitForSelector('#jobstate[data-status="running"], #jobstate[data-status="queued"], #jobstate[data-status="done"]');
    await p.waitForFunction(() => document.querySelectorAll('#papers a').length === 2, null, { timeout: 15000 });
    const states = await p.locator('#papers .status').allTextContents();
    is('the first two papers are graded, the third waits', JSON.stringify(states) === JSON.stringify(['מחכה לך', 'מחכה לך', 'עוד לא נבדק']), JSON.stringify(states));
    is('the button now grades the rest', (await p.textContent('#pilot')) === 'בדיקת כל השאר');
    await p.screenshot({ path: path.join(OUT, `exam-${opts.viewport.width}.png`), fullPage: true });
    is('the exam screen fits the window', !(await p.evaluate(() => [...document.querySelectorAll('main *')].some(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1); }))));
    await p.click('#papers a >> nth=0');
    await p.waitForSelector('#approve');
    is('the paper shows its grade', (await p.textContent('#grade')) === '94', await p.textContent('#grade'));
    await p.waitForFunction(() => document.querySelectorAll('.pages img').length === 3);
    is('the pages come from the server', (await p.locator('.pages img').count()) === 3);
    await p.screenshot({ path: path.join(OUT, `paper-${opts.viewport.width}.png`), fullPage: true });
    await p.click('#approve'); await p.waitForSelector('text=✓ אושר עם ציון 94');
    await p.click('text=חזרה למבחן'); await p.click('text=טבלת ציונים'); await p.waitForSelector('#grades');
    const rows = await p.locator('#grades tr').allTextContents();
    is('grades table, sorted א״ב', rows.length === 3 && rows[0].startsWith('איתי לוי'), JSON.stringify(rows));
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 ||     // in RTL, overflow goes left and does not scroll: look at every element
      [...document.querySelectorAll('main *')].some(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1); }));
    is('no sideways scrolling', !wide);
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true }); }
console.log(bad ? `${bad} problems` : 'no problems found'); process.exit(bad ? 1 : 0);
