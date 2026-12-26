// Screenshots of the real app (app/, unchanged) for the redesign (B3, B4): the setup screen, the exam screen in each of its
// states, and the paper review screen (whole paper, and by question), on her Mac (1920×913) and a phone (390×844).
// The test kit and FakeClaude only, as app_bridge_test.mjs. The pictures go to private/out/design/ (git-ignored).
//   python3 -I cloud/testkit/make_kit.py
//   LIBS=/path/to/node_modules node cloud/design/shoot.mjs
// Each state: <n>-<name>-1920.png (the window, what she sees without scrolling), -1920-full.png (the whole page), -390.png.
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../backend/src/server.js';
import { FakeClaude } from '../backend/src/claude.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..'), KIT = path.join(ROOT, 'private/kit'), OUT = path.join(ROOT, 'private/out/design');
const LIBS = process.env.LIBS ? path.resolve(process.env.LIBS) : null;
const CDN = { 'pdf.js/3.11.174/pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.js/3.11.174/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js',
  'pdf-lib/1.17.1/pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js', 'jszip/3.10.1/jszip.min.js': 'jszip/dist/jszip.min.js' };

try { await fs.access(path.join(KIT, 'מחוון.docx')); } catch { console.error('no kit: run  python3 -I cloud/testkit/make_kit.py'); process.exit(2); }
const pdfs = (await fs.readdir(path.join(KIT, 'מבחנים'))).filter(f => f.endsWith('.pdf')).sort().map(f => path.join(KIT, 'מבחנים', f));
await fs.mkdir(OUT, { recursive: true });
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-design-'));
const fake = new FakeClaude({ delayMs: 400 });                 // slow enough to see the exam screen while Claude works
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_BATCH_POLL_S: '2' }, claude: fake, log: () => {} });
const { port } = await app.listen(0);
const base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch();

async function open(opts) {
  const ctx = await browser.newContext(opts), p = await ctx.newPage();
  if (LIBS) await p.route('https://cdnjs.cloudflare.com/**', r => { const k = Object.keys(CDN).find(k => r.request().url().endsWith(k)); return k ? r.fulfill({ path: path.join(LIBS, CDN[k]), contentType: 'text/javascript' }) : r.abort(); });
  await p.goto(base); await p.waitForSelector('text=כניסה לבודקת'); await p.click('form button');
  await p.waitForSelector('text=המבחנים שלי', { timeout: 20000 });
  return p;
}
const mac = await open({ viewport: { width: 1920, height: 913 } });
const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
let n = 0;
/** the state on the Mac as it is; on the phone, the same address opened fresh */
async function shot(name, { phoneToo = true, settle = 1200 } = {}) {
  const tag = `${String(++n).padStart(2, '0')}-${name}`;
  await mac.waitForTimeout(settle);
  await mac.screenshot({ path: path.join(OUT, `${tag}-1920.png`) });
  await mac.screenshot({ path: path.join(OUT, `${tag}-1920-full.png`), fullPage: true });
  const h = await mac.evaluate(() => document.documentElement.scrollHeight);
  if (phoneToo) {
    const url = mac.url().replace(/^.*?(#.*)?$/, (m, hash) => base + 'app/' + (hash || ''));
    await phone.goto(url); await phone.waitForLoadState('networkidle'); await phone.waitForTimeout(settle + 800);
    await phone.screenshot({ path: path.join(OUT, `${tag}-390.png`) });
    await phone.screenshot({ path: path.join(OUT, `${tag}-390-full.png`), fullPage: true });
  }
  console.log(`${tag}: page height ${h}`);
}
const students = eid => mac.evaluate(async e => list(path('exams', e, 'students')), eid);
async function until(eid, ok, ms = 300000) {
  const t0 = Date.now();
  for (;;) { const s = await students(eid).catch(() => []); if (s.length && ok(s)) return s; if (Date.now() - t0 > ms) throw new Error('timed out'); await mac.waitForTimeout(500); }
}

try {
  await mac.goto(base + 'app/#exams'); await mac.waitForLoadState('networkidle');
  await shot('home-empty');
  await mac.click('text=+ מבחן חדש'); await mac.waitForLoadState('networkidle'); await mac.waitForTimeout(500);
  await mac.fill('#exClass', 'יא 5');
  await mac.setInputFiles('main input[type=file]:not([accept=".pdf,.docx,image/*"])', { name: 'מחוון.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await fs.readFile(path.join(KIT, 'מחוון.docx')) });
  await shot('new-exam', { phoneToo: false });
  await mac.click('text=Claude, תקרא את המחוון');
  await mac.waitForSelector('text=כך Claude הבין את המחוון', { timeout: 60000 });
  await shot('setup', { phoneToo: false });                  // the setup screen is not at an address of its own: the phone sees it below
  {
    const ph = await phone.context().newPage();             // the same steps on the phone, to see the setup screen there
    if (LIBS) await ph.route('https://cdnjs.cloudflare.com/**', r => { const k = Object.keys(CDN).find(k => r.request().url().endsWith(k)); return k ? r.fulfill({ path: path.join(LIBS, CDN[k]), contentType: 'text/javascript' }) : r.abort(); });
    await ph.goto(base + 'app/#exams'); await ph.waitForLoadState('networkidle');
    await ph.click('text=+ מבחן חדש'); await ph.waitForTimeout(800);
    await ph.setInputFiles('main input[type=file]:not([accept=".pdf,.docx,image/*"])', { name: 'מחוון.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await fs.readFile(path.join(KIT, 'מחוון.docx')) });
    await ph.click('text=Claude, תקרא את המחוון');
    await ph.waitForSelector('text=כך Claude הבין את המחוון', { timeout: 60000 }); await ph.waitForTimeout(1200);
    await ph.screenshot({ path: path.join(OUT, `${String(n).padStart(2, '0')}-setup-390.png`) });
    await ph.screenshot({ path: path.join(OUT, `${String(n).padStart(2, '0')}-setup-390-full.png`), fullPage: true });
    await ph.close();
  }
  await mac.click('text=הכל נכון, אפשר להתחיל');
  await mac.waitForSelector('text=מבחנים סרוקים');
  const eid = await mac.evaluate(() => location.hash.split('-')[1]);
  await shot('exam-empty');
  await mac.setInputFiles('input[type=file][accept=".pdf,image/*"]', await Promise.all(pdfs.map(async f => ({ name: path.basename(f), mimeType: 'application/pdf', buffer: await fs.readFile(f) }))));
  await mac.waitForSelector(`text=✓ הועלו ${pdfs.length} מבחנים`, { timeout: 240000 });
  await shot('exam-uploaded');
  await mac.click('text=בדיקת 2 מבחנים ראשונים');
  await mac.waitForSelector('text=עצירה', { timeout: 30000 });
  await shot('exam-running', { phoneToo: false, settle: 2500 });
  await until(eid, s => s.filter(x => x.status === 'review').length >= 2 && !s.some(x => x.status === 'running'));
  await mac.waitForSelector('text=/בדיקת כל השאר עכשיו/', { timeout: 30000 });
  await shot('exam-pilot-done');
  const sts = await students(eid), first = sts.find(s => s.status === 'review');
  await mac.goto(`${base}app/#paper-${eid}-${first.id}`); await mac.waitForSelector('.pg canvas', { timeout: 60000 });
  await shot('paper-whole', { settle: 2000 });
  await mac.mouse.wheel(0, 2400); await mac.waitForTimeout(600);
  await mac.screenshot({ path: path.join(OUT, `${String(n).padStart(2, '0')}-paper-whole-scrolled-1920.png`) });
  await mac.goto(`${base}app/#paper-${eid}-${first.id}-q2`); await mac.waitForSelector('.pg canvas', { timeout: 60000 });
  await shot('paper-byq', { settle: 2000 });
  await mac.goto(`${base}app/#exam-${eid}`); await mac.waitForSelector('.bt-batch', { timeout: 30000 });
  await mac.click('.bt-batch');
  await mac.waitForSelector('text=/Claude בודק בקבוצה/', { timeout: 120000 });
  await shot('exam-batch-waiting', { phoneToo: false, settle: 1500 });
  await until(eid, s => s.every(x => x.status === 'review' || x.status === 'approved' || x.status === 'error'));
  await mac.waitForTimeout(3000);
  await shot('exam-all-graded');
  await mac.goto(`${base}app/#table-${eid}`); await mac.waitForLoadState('networkidle');
  await shot('table');
} finally { await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true }); }
console.log('pictures in ' + path.relative(ROOT, OUT));
