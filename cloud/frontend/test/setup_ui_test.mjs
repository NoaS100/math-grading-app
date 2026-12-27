// Setting up an exam (cloud/frontend/v2/setup.js) in a real browser, on the real backend with the fake Claude: the rubric
// and the questionnaire, Claude reading, Claude's question, each question of the rubric (one with "משהו לא נכון"), how the
// grade is computed, and the exam ready, with her answers sent as the app sends them. At 1920×913 and on a phone (390×844,
// dark). With LIBS, the rubric is a PDF (cut into pages here, copied into text by Claude on the server).
//   LIBS=<node_modules with pdfjs-dist@3.11.174 and pdf-lib@1.17.1> node cloud/frontend/test/setup_ui_test.mjs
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
const LIBS = process.env.LIBS ? path.resolve(process.env.LIBS) : null;
const CDN = { 'pdf.js/3.11.174/pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.js/3.11.174/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js', 'pdf-lib/1.17.1/pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js' };
async function pdf(n) { const { PDFDocument } = createRequire(import.meta.url)(path.join(LIBS, 'pdf-lib')); const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([595, 842]); return Buffer.from(await d.save()); }
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };
await fs.mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-setup-'));
    const fake = new FakeClaude({ delayMs: 400 });          // slow enough to see Claude reading
    const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: fake, log: () => {} });
    const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
    const call = async (m, p) => (await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a' } })).json();
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|404/.test(m.text())) errors.push(m.text()); });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await ctx.route('https://cdnjs.cloudflare.com/**', r => { const k = LIBS && Object.keys(CDN).find(k => r.request().url().endsWith(k)); return k ? r.fulfill({ path: path.join(LIBS, CDN[k]), contentType: 'text/javascript' }) : r.abort(); });
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));

    await p.goto(`${base}/v2/#/new`);
    await p.waitForSelector('.drop');
    is('the rubric first; the button waits for it', await p.isDisabled('#read'));
    await p.screenshot({ path: path.join(OUT, `setup-new-${w}.png`) });
    await p.setInputFiles('.drop input[type=file]', LIBS ? [{ name: 'מחוון.pdf', mimeType: 'application/pdf', buffer: await pdf(3) }]
      : [{ name: 'מחוון.txt', mimeType: 'text/plain', buffer: Buffer.from(RUBRIC + '\n'.repeat(3) + 'פתרון מלא '.repeat(10)) }]);
    await p.setInputFiles('.drop.qn input[type=file]', [{ name: 'שאלון.png', mimeType: 'image/png', buffer: png(850, 1100) }]);
    is('chosen: the file\'s name, and the button is on', /✓/.test(await p.textContent('.drop b')) && !(await p.isDisabled('#read')));
    await p.click('#read');
    await p.waitForSelector('.reading', { timeout: 20000 });
    is('Claude reads, step by step', (await p.locator('.reading li').count()) === (LIBS ? 3 : 2));
    await p.screenshot({ path: path.join(OUT, `setup-reading-${w}.png`) });
    await p.waitForSelector('.ask h1', { timeout: 30000 });
    const jobs = fake.calls.map(c => c.job);
    is('on the server: copied (a PDF), read, located', JSON.stringify(jobs) === JSON.stringify(LIBS ? ['transcribe', 'understand', 'locate'] : ['understand', 'locate']), JSON.stringify(jobs));
    const eid = decodeURIComponent(p.url().match(/#\/e\/([^/]+)\/setup/)[1]);
    is('Claude named the exam', (await call('GET', `/api/v1/exams/${eid}`)).title === 'מבחן לדוגמה');
    is('Claude\'s question, with its suggestion marked', /סקיצה/.test(await p.textContent('.ask h1')) && /ההצעה/.test(await p.textContent('.amount.opts')));
    await p.waitForSelector('.askwhy');
    is('with what is unclear and a case', /מה לא ברור/.test(await p.textContent('.askwhy')) && /למשל/.test(await p.textContent('.askwhy')) && !/null/.test(await p.textContent('main')));
    const at = await p.evaluate(() => { const b = document.querySelector('.decide .go .ink').getBoundingClientRect(), d = document.querySelector('.decide').getBoundingClientRect(); return { left: b.left - d.left, right: d.right - b.right }; });
    is('"להמשיך" at the bottom, on the left', w < 700 || at.left < at.right, JSON.stringify(at));
    await p.screenshot({ path: path.join(OUT, `setup-ask-${w}.png`), fullPage: w < 700 });
    await p.click('.amount.opts button >> nth=0'); await p.click('.decide .ink');
    await p.waitForSelector('.qhead');
    const q1 = await p.textContent('.qhead h1');
    is('then each question of the rubric, with the question beside it', /שאלה/.test(q1) && (await p.locator('.pcs .pc').count()) >= 2 && (await p.locator('.qcard').count()) === 1);
    await p.waitForSelector('.qcard canvas', { timeout: 8000 }).catch(() => {});
    is('the printed question, from the questionnaire', (await p.locator('.qcard canvas').count()) === 1);
    await p.screenshot({ path: path.join(OUT, `setup-q-${w}.png`), fullPage: w < 700 });
    await p.click('.decide .ink');
    await p.waitForFunction(t => document.querySelector('.qhead h1')?.textContent !== t, q1);
    const q2 = await p.textContent('.qhead h1');
    await p.click('.pc >> nth=1 >> .pfix');                 // "לא נכון?" beside one part, in her words
    await p.fill('.pc >> nth=1 >> .pfix-edit textarea', 'חסר שלב: יחידות, 5%');
    await p.click('.pc >> nth=1 >> .pfix-edit .ink'); await p.waitForSelector('.pc.fixed');
    is('a part fixed beside it, and the way on says so', /התיקון שלך/.test(await p.textContent('.pc.fixed')) && /עם התיקונים/.test(await p.textContent('.decide .ink')));
    await p.click('.decide .ink');
    await p.waitForFunction(t => document.querySelector('.qhead h1')?.textContent !== t, q2);
    while (await p.locator('.qhead').count()) { const t = await p.textContent('.qhead h1'); await p.click('.decide .ink'); await p.waitForFunction(t => document.querySelector('.qhead h1')?.textContent !== t, t); }
    await p.waitForSelector('.tracks');
    is('how the grade is computed, Claude\'s first, with an example', (await p.locator('.track.on').count()) === 1 && /לדוגמה/.test(await p.textContent('.example')));
    is('the map shows what she fixed', /תיקנת/.test(await p.textContent('.smap')) || w < 700);
    await p.screenshot({ path: path.join(OUT, `setup-grade-${w}.png`), fullPage: w < 700 });
    await p.click('.decide .ink');
    await p.waitForURL(/\/upload$/, { timeout: 10000 }); await p.waitForSelector('.up .drop');
    const ex = await call('GET', `/api/v1/exams/${eid}`);
    is('ready, and her answers go to the grading as in the app', ex.status === 'ready' && ex.setupNotes.some(n => /סקיצה.*← לא/.test(n)) && ex.setupNotes.some(n => /תיקון של המורה.*יחידות/.test(n)), JSON.stringify(ex.setupNotes));
    is('the scheme as Claude read it', ex.scheme?.tracks?.length >= 1 && ex.track === ex.scheme.def);
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true });
  }
} finally { await browser.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
