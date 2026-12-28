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
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_BACKGROUND: 'auto', BODEKET_DATA_DIR: dir }, claude: new FakeClaude({ delayMs: 30 }), log: () => {} });
const { port } = await app.listen(0);
const base = `http://127.0.0.1:${port}/skeleton/`;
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
    // a correction to the rubric: the approved paper waits for her, the unopened ones are updated and marked
    await p.click('text=חזרה למבחן'); await p.waitForSelector('#fixText');
    await p.fill('#fixText', 'גם דרך אחרת מקבלת ניקוד מלא [אולי]'); await p.click('#saveFix');
    const waitFor = async (sel, ms = 15000) => { const t0 = Date.now(); for (;;) { await p.waitForTimeout(300); await p.reload(); if (await p.locator(sel).count()) return; if (Date.now() - t0 > ms) throw new Error('no ' + sel); } };
    await waitFor('#waiting tr');
    const row = await p.textContent('#waiting tr');
    is('the approved paper waits for her: old ← new', row.includes('94 ← 100'), row);
    await p.click('text=טבלת ציונים'); await p.waitForSelector('#grades');
    const before = await p.locator('#grades tr').allTextContents();
    is('until she accepts, its grade stays', before.some(r => r.startsWith('נועה ברק94')), JSON.stringify(before));
    await p.click('text=חזרה למבחן'); await p.waitForSelector('#acceptAll'); await p.click('#acceptAll');
    await p.waitForSelector('#fixCard'); await p.waitForFunction(() => !document.querySelector('#waiting'));
    is('the summary card', /נבדק ב־\d+ מתוך \d+ מבחנים/.test(await p.textContent('#fixCard')), await p.textContent('#fixCard'));
    await p.screenshot({ path: path.join(OUT, `fix-${opts.viewport.width}.png`), fullPage: true });
    await p.click('#papers a:text-is("איתי לוי")'); await p.waitForSelector('.bar.update');
    is('an unopened paper shows what the correction changed', (await p.textContent('.bar.update')).startsWith('עודכן לפי התיקון במחוון'));
    const n = await p.locator('.bar.update').count();
    is('one marked change per question it changed', n === 3, String(n));
    for (let k = n; k > 0; k--) { await p.click('.bar.update button >> nth=0'); await p.waitForFunction(k => document.querySelectorAll('.bar.update').length === k - 1, k); }
    is('put back as it was', (await p.textContent('#grade')) === '94', await p.textContent('#grade'));
    // a fresh exam: the class survey first, then work by question
    await p.click('text=המבחנים שלי >> nth=0'); await p.waitForSelector('#title');
    await p.fill('#title', `מבחן לפי שאלה ${label}`); await p.click('#create');
    await p.waitForSelector('#rubric'); await p.fill('#rubric', RUBRIC); await p.click('#understand');
    await p.waitForSelector('#confirm', { timeout: 10000 }); await p.click('#confirm');
    for (const name of NAMES.slice(0, 4)) {
      await p.waitForSelector('#pname'); await p.fill('#pname', name);
      await p.setInputFiles('#pfiles', [page1, { ...page1, name: 'p2.png' }, { ...page1, name: 'p3.png' }]); await p.click('#upload');
      await p.waitForSelector(`#papers td:text-is("${name}")`);
    }
    await p.click('#survey');
    await p.waitForSelector('#surveyCard', { timeout: 15000 });
    const main = await p.locator('#surveyCard > .item').count();
    is('the card: at most six questions, the rest folded under "פחות חשוב"', main > 0 && main <= 6 && (await p.locator('#surveyCard details summary').count()) === 1, String(main));
    is('the first answer is the recommendation', (await p.textContent('#surveyCard > .item >> nth=0 >> button >> nth=0')).includes('(מומלץ)'));
    await p.waitForSelector('#surveyCard canvas.crop');
    is('examples cut from the page', (await p.locator('#surveyCard > .item >> nth=0 >> canvas.crop').count()) >= 1);
    await p.screenshot({ path: path.join(OUT, `survey-${opts.viewport.width}.png`), fullPage: true });
    const items0 = await p.locator('#surveyCard .item').count();
    await p.click('#surveyCard > .item >> nth=0 >> button >> nth=0');
    await p.waitForFunction(n => document.querySelectorAll('#surveyCard .item').length === n - 1, items0);
    is('her answer is saved and the question leaves the card', true);
    await p.click('#byq a >> nth=0'); await p.waitForSelector('#answers');
    await p.waitForFunction(() => document.querySelectorAll('#answers tr[data-ready="1"]').length === 2, null, { timeout: 15000 });
    is('by question: two answers ready', (await p.locator('#answers tr[data-state="waiting"]').count()) === 2);
    await p.click('#answers tr[data-ready="1"] >> nth=0 >> a >> nth=0'); await p.waitForSelector('#approveQ');
    await p.click('#approveQ'); await p.waitForSelector('#answer .ok');
    await p.waitForFunction(() => document.querySelectorAll('#answers tr[data-ready="1"]').length >= 2 && document.querySelectorAll('#answers tr[data-state="approved"]').length === 1, null, { timeout: 15000 });
    is('she approved one: the next one is ready', true);
    await p.screenshot({ path: path.join(OUT, `question-${opts.viewport.width}.png`), fullPage: true });
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 ||     // in RTL, overflow goes left and does not scroll: look at every element
      [...document.querySelectorAll('main *')].some(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1); }));
    is('no sideways scrolling', !wide);
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true }); }
console.log(bad ? `${bad} problems` : 'no problems found'); process.exit(bad ? 1 : 0);
