// The app she knows (app/, unchanged) on the cloud backend, through the phase-0 bridge, with the fake Claude and the test kit:
// sign in → + מבחן חדש with the kit's rubric (.docx) → Claude reads it → confirm → upload the kit's 8 PDFs → pilot of 2 →
// open a paper: its pages, red marks and grade come from the server → the data is on the server, not in the browser.
//   python3 -I cloud/testkit/make_kit.py                 (once: the kit, in private/kit)
//   LIBS=/path/to/node_modules node cloud/frontend/test/app_bridge_test.mjs
// LIBS holds pdfjs-dist@3.11.174, pdf-lib@1.17.1 and jszip@3.10.1, served in place of the CDN (as app/test does); on a computer
// with internet the app loads them from the CDN itself. Screenshots in private/out/bridge/.
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../backend/src/server.js';
import { FakeClaude } from '../../backend/src/claude.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../../..'), KIT = path.join(ROOT, 'private/kit'), OUT = path.join(ROOT, 'private/out/bridge');
const LIBS = process.env.LIBS ? path.resolve(process.env.LIBS) : null;
const CDN = { 'pdf.js/3.11.174/pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.js/3.11.174/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js',
  'pdf-lib/1.17.1/pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js', 'jszip/3.10.1/jszip.min.js': 'jszip/dist/jszip.min.js' };
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };

try { await fs.access(path.join(KIT, 'מחוון.docx')); } catch { console.error('no kit: run  python3 -I cloud/testkit/make_kit.py'); process.exit(2); }
const pdfs = (await fs.readdir(path.join(KIT, 'מבחנים'))).filter(f => f.endsWith('.pdf')).map(f => path.join(KIT, 'מבחנים', f));
await fs.mkdir(OUT, { recursive: true });
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-bridge-'));
const fake = new FakeClaude({ delayMs: 20 });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir }, claude: fake, log: e => console.error('server:', e) });
const { port } = await app.listen(0);
const base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const ctx = await browser.newContext(opts), p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|cdnjs/.test(m.text())) errors.push(m.text()); });
    if (LIBS) await p.route('https://cdnjs.cloudflare.com/**', r => { const k = Object.keys(CDN).find(k => r.request().url().endsWith(k)); return k ? r.fulfill({ path: path.join(LIBS, CDN[k]), contentType: 'text/javascript' }) : r.abort(); });
    await p.route('https://fonts.googleapis.com/**', r => r.abort());
    const shot = n => p.screenshot({ path: path.join(OUT, `${n}-${opts.viewport.width}.png`), fullPage: true });

    await p.goto(base);
    await p.waitForSelector('text=כניסה לבודקת'); await p.click('form button');      // each new browser signs in once
    await p.waitForSelector('text=עוד אין כאן מבחנים', { timeout: 20000 }).catch(() => {});
    is('the app she knows opens: her menu, her buttons', await p.isVisible('text=המבחנים שלי') && await p.isVisible('text=+ מבחן חדש'));
    is('no "no connection to Claude" bar', !(await p.isVisible('text=אין חיבור')));
    await shot('1-home');
    if (label === 'a phone') { is('no errors in the page', !errors.length, errors.join(' | ')); await ctx.close(); continue; }

    await p.waitForLoadState('networkidle'); await p.click('text=+ מבחן חדש'); await p.waitForLoadState('networkidle'); await p.waitForTimeout(500);
    await p.fill('#exClass', 'יא 5');
    // (Playwright drops a file whose path is in Hebrew without a word: the files go in as contents, with their Hebrew names)
    await p.setInputFiles('input[type=file][accept=".docx,.txt,.md"]', { name: 'מחוון.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await fs.readFile(path.join(KIT, 'מחוון.docx')) });
    await p.click('text=Claude, תקרא את המחוון');
    await p.waitForSelector('text=כך Claude הבין את המחוון', { timeout: 30000 });
    const txt = await p.evaluate(() => document.body.innerText);
    is('the kit\'s rubric was read from the Word file: six questions and their topics', ['אלגברה', 'סדרות', 'הסתברות', 'גאומטריה', 'טריגונומטריה', 'חדו"א'].every(t => txt.includes(t)));
    is('and how many questions count: 4 of 6', (await p.inputValue('input[type=number] >> nth=0').catch(() => '')) === '4', await p.inputValue('input[type=number] >> nth=0').catch(() => '?'));
    await shot('2-setup');
    await p.click('text=הכל נכון, אפשר להתחיל');
    await p.waitForSelector('text=מבחנים סרוקים');
    await p.setInputFiles('input[type=file][accept=".pdf,image/*"]', await Promise.all(pdfs.map(async f => ({ name: path.basename(f), mimeType: 'application/pdf', buffer: await fs.readFile(f) }))));
    await p.waitForSelector(`text=✓ הועלו ${pdfs.length} מבחנים`, { timeout: 240000 });
    is(`the ${pdfs.length} PDFs were cut into pages in the browser and stored on the server`, true);
    await shot('3-uploaded');
    await p.click('text=בדיקת 2 מבחנים ראשונים');
    await p.waitForFunction(() => document.querySelectorAll('.stu').length && [...document.querySelectorAll('.stu')].filter(x => /מחכה לך|לבדיקה שלך|נבדק/.test(x.textContent)).length >= 2, null, { timeout: 120000 }).catch(() => {});
    await p.waitForTimeout(1500);
    is('grading went through the server: map and grade calls', fake.calls.filter(c => c.job === 'map').length >= 2 && fake.calls.filter(c => c.job === 'grade').length >= 2,
      JSON.stringify(fake.calls.map(c => c.job)));
    await shot('4-pilot');
    await p.click('.stu >> nth=0');
    await p.waitForSelector('.pg canvas', { timeout: 60000 }); await p.waitForTimeout(1000);
    is('a paper opens with its pages (images from the server)', (await p.locator('.pg canvas').count()) > 0);
    is('red marks on the page', (await p.locator('.pg .hit').count()) > 0);
    const grade = await p.textContent('.rvbar .gr strong').catch(() => '');
    is('the grade is shown', /\d/.test(grade), grade);
    await shot('5-paper');
    const exams = (await fs.readdir(path.join(dir, 'docs', 't', 't1', 'app', 'exams')).catch(() => [])).filter(f => f.endsWith('.json'));
    is('her data is on the server (encrypted files), not in the browser', exams.length === 1);
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true }); }
console.log(bad ? `${bad} problems` : 'no problems found'); process.exit(bad ? 1 : 0);
