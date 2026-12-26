// "בדיקת כל השאר עד מחר, בחצי מחיר" in the app she knows (frontend/legacy/batch.js), with the fake Claude and the test kit.
// The same class is graded twice: exam A as today ("בדיקת כל השאר עכשיו"), exam B in a batch. Every paper must come out
// the same: its map, what was crossed out, its areas, every question's result. Also: every call of the batch went in a batch,
// the page closed in the middle picks the batch up again, and the button and its line on Mac and phone (screenshots).
//   LIBS=/path/to/node_modules node cloud/frontend/test/batch_bridge_test.mjs      (as app_bridge_test.mjs)
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../backend/src/server.js';
import { FakeClaude } from '../../backend/src/claude.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../../..'), KIT = path.join(ROOT, 'private/kit'), OUT = path.join(ROOT, 'private/out/batch');
const LIBS = process.env.LIBS ? path.resolve(process.env.LIBS) : null;
const CDN = { 'pdf.js/3.11.174/pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.js/3.11.174/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js',
  'pdf-lib/1.17.1/pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js', 'jszip/3.10.1/jszip.min.js': 'jszip/dist/jszip.min.js' };
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };

try { await fs.access(path.join(KIT, 'מחוון.docx')); } catch { console.error('no kit: run  python3 -I cloud/testkit/make_kit.py'); process.exit(2); }
const pdfs = (await fs.readdir(path.join(KIT, 'מבחנים'))).filter(f => f.endsWith('.pdf')).sort().map(f => path.join(KIT, 'מבחנים', f));
await fs.mkdir(OUT, { recursive: true });
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-batch-'));
const fake = new FakeClaude({ delayMs: 5 });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_BATCH_POLL_S: '1' }, claude: fake, log: e => console.error('server:', e) });
const { port } = await app.listen(0);
const base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch();

async function page(opts) {
  const ctx = await browser.newContext(opts), p = await ctx.newPage();
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|cdnjs/.test(m.text())) p.errors.push(m.text()); });
  if (LIBS) await p.route('https://cdnjs.cloudflare.com/**', r => { const k = Object.keys(CDN).find(k => r.request().url().endsWith(k)); return k ? r.fulfill({ path: path.join(LIBS, CDN[k]), contentType: 'text/javascript' }) : r.abort(); });
  await p.route('https://fonts.googleapis.com/**', r => r.abort());
  return p;
}
/** sign in, and wait for the app to have drawn its home screen. The header ("המבחנים שלי") is in the page before sign-in
 *  too, so it says nothing: going on before the sign-in's reload has loaded cancels that reload, and the page stays signed
 *  out ("רגע, טוען…", then "צריך לפתוח את הדף מתוך Claude"). "+ מבחן חדש" is drawn only once the app reached the server. */
async function signIn(p) {
  await p.goto(base); await p.waitForSelector('text=כניסה לבודקת'); await p.click('form button');
  await p.waitForSelector('text=+ מבחן חדש', { timeout: 60000 });
}
/** + מבחן חדש with the kit, confirmed, its 8 papers uploaded, the first 2 graded: the exam's id */
async function examWithPilot(p, cls) {
  await p.goto(base + 'app/#exams'); await p.waitForLoadState('networkidle');
  await p.waitForSelector('text=+ מבחן חדש', { timeout: 60000 }); await p.click('text=+ מבחן חדש'); await p.waitForLoadState('networkidle'); await p.waitForTimeout(500);
  await p.fill('#exClass', cls);
  await p.setInputFiles('main input[type=file]:not([accept=".pdf,.docx,image/*"])', { name: 'מחוון.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await fs.readFile(path.join(KIT, 'מחוון.docx')) });
  await p.click('text=Claude, תקרא את המחוון');
  await p.waitForSelector('text=כך Claude הבין את המחוון', { timeout: 30000 });
  await p.click('text=הכל נכון, אפשר להתחיל');
  await p.waitForSelector('text=מבחנים סרוקים');
  await p.setInputFiles('input[type=file][accept=".pdf,image/*"]', await Promise.all(pdfs.map(async f => ({ name: path.basename(f), mimeType: 'application/pdf', buffer: await fs.readFile(f) }))));
  await p.waitForSelector(`text=✓ הועלו ${pdfs.length} מבחנים`, { timeout: 240000 });
  const eid = await p.evaluate(() => location.hash.split('-')[1]);
  await p.click('text=בדיקת 2 מבחנים ראשונים');
  await until(p, eid, sts => sts.filter(s => s.status === 'review').length >= 2 && !sts.some(s => s.status === 'running'));
  await p.waitForSelector('text=/בדיקת כל השאר עכשיו/', { timeout: 30000 });
  return eid;
}
const students = (p, eid) => p.evaluate(async e => (await list(path('exams', e, 'students'))).sort((a, b) => (a.order || 0) - (b.order || 0)), eid);
async function until(p, eid, ok, ms = 300000) {
  const t0 = Date.now();
  for (;;) { const sts = await students(p, eid).catch(() => []); if (sts.length && ok(sts)) return sts; if (Date.now() - t0 > ms) throw new Error('timed out'); await p.waitForTimeout(500); }
}
/** what grading leaves on a paper, without ids, times and the paper's own place */
const NOISE = new Set(['id', 'at', 'gradedAt', 'created', 'order', 'version', '_v', 'error']);
const clean = v => Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !NOISE.has(k)).map(([k, x]) => [k, clean(x)])) : v;
const graded = s => clean({ status: s.status, map: s.map, crossed: s.crossed, skip: s.skip, results: s.results, dropped: s.dropped || [], skipped: s.skipped, pages: s.pages?.map(x => x.rotate || 0) });

try {
  const p = await page({ viewport: { width: 1920, height: 913 } });
  await signIn(p);

  // A: as today
  const A = await examWithPilot(p, 'יא 1');
  await p.click('text=/^בדיקת כל השאר עכשיו/');
  const a = await until(p, A, sts => sts.every(s => s.status === 'review'));
  is('exam A: the class graded as today', a.length === pdfs.length);

  // B: in a batch
  const B = await examWithPilot(p, 'יא 2');
  const btn = p.locator('.bt-batch');
  is('the exam screen offers "בדיקת כל השאר עד מחר, בחצי מחיר", beside "בדיקת כל השאר עכשיו"', await btn.isVisible() && /בחצי מחיר/.test(await btn.textContent()));
  is('and says plainly how long it takes and that the page stays open', /הדף צריך להישאר פתוח/.test(await p.textContent('.bt-note')));
  await p.screenshot({ path: path.join(OUT, '1-button-1920.png') });
  const before = fake.calls.length;
  await btn.click();
  await p.waitForSelector('text=/Claude בודק בקבוצה/', { timeout: 120000 });
  is('while it runs, the app\'s own line says so, with its "עצירה" button', await p.isVisible('#nowLine') && await p.isVisible('button:has-text("עצירה")'));
  await p.screenshot({ path: path.join(OUT, '2-running-1920.png') });
  // the page is closed in the middle (here: loaded again): the batch it sent is picked up
  await p.reload(); await p.waitForSelector('text=המבחנים שלי', { timeout: 20000 });
  await p.goto(`${base}app/#exam-${B}`);
  const b = await until(p, B, sts => sts.every(s => s.status === 'review'));
  is('exam B: the class graded in a batch, also after the page was loaded again in the middle', b.length === pdfs.length);
  const sent = fake.calls.slice(before);
  is('every call of the batch went in a batch', sent.length > 0 && sent.every(c => c.batch), JSON.stringify(sent.filter(c => !c.batch).map(c => c.job)));
  is('in a few steps: the pages, what was crossed out, the questions', new Set(sent.map(c => c.batch)).size <= 5 && ['map', 'cross', 'grade'].every(j => sent.some(c => c.job === j)),
    `${new Set(sent.map(c => c.batch)).size} batches: ${[...new Set(sent.map(c => c.job))]}`);
  let same = 0;
  for (const s of a) {
    const t = b.find(x => x.name === s.name);
    const x = JSON.stringify(graded(s)), y = t && JSON.stringify(graded(t));
    if (x === y) same++; else console.log('  differs:', s.name, x?.slice(0, 300), '\n           ', y?.slice(0, 300));
  }
  is('every paper came out exactly as when graded as today', same === a.length, `${same} of ${a.length}`);
  const done = await p.evaluate(async () => (await fetch('/api/v1/compat/batches', { credentials: 'same-origin' })).json());
  is('no batch is left open', done.length === 0, JSON.stringify(done.map(x => x.status)));
  is('no errors in the page', !p.errors.length, p.errors.join(' | '));

  // stopping: the papers go back to her line, and Claude stops too
  const C = await examWithPilot(p, 'יא 3');
  fake.batchPolls = 1e9;
  await p.click('.bt-batch');
  await p.waitForSelector('text=/Claude בודק בקבוצה/', { timeout: 120000 });
  await p.click('button:has-text("עצירה")');
  const c = await until(p, C, sts => !sts.some(s => s.status === 'running'), 30000);
  fake.batchPolls = undefined;
  is('"עצירה" stops the batch: the papers are back in her line', c.filter(s => s.status === 'new').length === pdfs.length - 2);
  is('and it is cancelled at Claude', [...fake.batches.values()].at(-1).cancelled === true);

  // the phone
  const ph = await page({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await signIn(ph);
  await ph.goto(`${base}app/#exam-${C}`);
  await ph.waitForSelector('.bt-batch', { timeout: 60000 }).catch(async e => {
    await ph.screenshot({ path: path.join(OUT, 'x-phone-no-button.png'), fullPage: true });
    console.log('  phone state:', await ph.evaluate(async () => JSON.stringify({ hash: location.hash, running: R.running, eid: R.eid, now: R.now, paused: R.paused, resumeAt: R.resumeAt,
      open: await (await fetch('/api/v1/compat/batches', { credentials: 'same-origin' })).json(), buttons: [...document.querySelectorAll('main button')].map(b => b.textContent.trim()).slice(0, 12) })), ph.errors);
    throw e;
  });
  await ph.locator('.bt-batch').scrollIntoViewIfNeeded();
  await ph.screenshot({ path: path.join(OUT, '3-button-390.png') });
  const box = await ph.locator('.bt-batch').boundingBox();
  is('on the phone the button fits the screen', box && box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
} catch (e) { bad++; console.error(e); }
finally { await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true }); }
console.log(bad ? `${bad} problems` : 'no problems found');
process.exit(bad ? 1 : 0);
