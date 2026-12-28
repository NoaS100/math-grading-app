// The new by-question screen (cloud/frontend/v2) in a real browser, on the real backend with the fake Claude: three papers
// with the same mistake in question 6 are one item; her amount for the class changes the grades; the end of the question.
// At her screen size (1920×913) and on a phone (390×844), light and dark. Screenshots in private/out/cloud/v2/.
//   node cloud/frontend/test/v2_test.mjs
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
// LIBS (optional): node_modules with pdfjs-dist@3.11.174 and pdf-lib@1.17.1, served in place of the CDN, for the PDF steps
const LIBS = process.env.LIBS ? path.resolve(process.env.LIBS) : null;
const CDN = { 'pdf.js/3.11.174/pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.js/3.11.174/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js' };
async function twoPagePdf() {     // an invented scan: two blank pages
  const { PDFDocument } = createRequire(import.meta.url)(path.join(LIBS, 'pdf-lib'));
  const d = await PDFDocument.create(); d.addPage([595, 842]); d.addPage([595, 842]); return Buffer.from(await d.save());
}
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };
const until = async (fn, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-v2-'));
await fs.mkdir(OUT, { recursive: true });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
const { port } = await app.listen(0);
const base = `http://127.0.0.1:${port}`;
const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
async function exam(title) {
  const eid = (await call('POST', '/api/v1/exams', { title, cls: 'יא 5' })).id;
  await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
  const j = await call('POST', `/api/v1/exams/${eid}/understanding`); await until(async () => (await call('GET', '/api/v1/jobs/' + j.id)).status === 'done');
  await call('POST', `/api/v1/exams/${eid}/confirm`, {});
  const sids = [];
  for (const name of NAMES.slice(0, 3)) {
    const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name }); sids.push(s.id);
    for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' });
  }
  const run = await call('POST', `/api/v1/exams/${eid}/runs`, {}); await until(async () => (await call('GET', '/api/v1/jobs/' + run.id)).status === 'done');
  return { eid, sids };
}
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const { eid, sids } = await exam(`מבחן לדוגמה ${label}`);
    await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/questions/6/approve`);
    const before = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).grade.exact;
    const ctx = await browser.newContext(opts), p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await ctx.route('https://cdnjs.cloudflare.com/**', r => { const k = LIBS && Object.keys(CDN).find(k => r.request().url().endsWith(k)); return k ? r.fulfill({ path: path.join(LIBS, CDN[k]), contentType: 'text/javascript' }) : r.abort(); });
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
    const w = opts.viewport.width;
    await p.goto(`${base}/v2/#/e/${eid}`);
    await p.waitForSelector('.qs2 .qc', { timeout: 8000 }).catch(async e => { console.log('page:', (await p.content()).slice(0, 800), errors); throw e; });
    is('the exam page: the next step, the questions, and by student', (await p.locator('.next .ink').count()) === 1 && (await p.locator('.qs2 .qc').count()) === 3 && (await p.locator('.row2').count()) === 1);
    await p.click('.qs2 .qc >> nth=2');
    await p.waitForSelector('.decide .ink');
    is('the first item is the shared mistake', (await p.textContent('.where .phase .on')).includes('טעויות שחוזרות'), await p.textContent('.where'));
    is('one crop per student', (await p.locator('.evid .crop').count()) === 3);
    await p.waitForFunction(() => [...document.querySelectorAll('.evid canvas')].every(c => c.width > 0));
    is('the approved paper says a change waits as a proposal', (await p.locator('.crop .was').count()) === 1);
    is('the suggested amount is marked', (await p.textContent('.amount .claude')).includes('הוצע'));
    // the original question: the question as Claude read it, then the questionnaire she adds, cut to the question
    const ob = w < 700 ? '.orig-phone .origb' : '.side .origb', oc = w < 700 ? '.orig-phone .orig' : '.side .orig';
    await p.click(ob);
    await p.waitForSelector(`${oc} .upl`);
    is('with no questionnaire: the question as Claude read it, and a way to add it', (await p.textContent(oc)).includes('כך נקראה השאלה'));
    await p.setInputFiles(`${oc} input[type=file]`, [{ name: 'q1.png', mimeType: 'image/png', buffer: png(850, 1200) }]);
    await p.waitForSelector(`${oc} canvas.orig-img`, { timeout: 15000 });
    is('the questionnaire, cut to question 6', (await p.textContent(oc)).includes('מתוך השאלון שהעלית, עמוד 1'));
    await p.screenshot({ path: path.join(OUT, `original-${w}.png`), fullPage: w < 700 });
    await p.click(ob);
    await p.screenshot({ path: path.join(OUT, `shared-${w}.png`), fullPage: w < 700 });
    // the tools: every tool listed, the ones not offered yet say so; they act on the student she selected
    await p.click('.evid .crop >> nth=1');
    is('the selected student is outlined', (await p.getAttribute('.evid .crop >> nth=1', 'class')).includes('sel'));
    await p.click('.tools.closed button');
    await p.waitForSelector('.tools.open');
    is('the tools open on the right, the menu has the groups', (await p.locator('.tools.open details').count()) >= 7);
    is('no tool says "בקרוב" any more', !(await p.textContent('.tools.open')).includes('בקרוב'));
    is('selecting a student moves the tools to that paper', (await p.textContent('.tools details.ctx summary')).includes(NAMES[1]), await p.textContent('.tools details.ctx summary'));
    await p.click('.tools .it:has-text("לשנות את הטקסט בשוליים")');
    await p.waitForSelector('dialog.dlg textarea');
    await p.fill('dialog.dlg textarea', 'טעות בחישוב: 2 · 3 = 6');
    await p.screenshot({ path: path.join(OUT, `tools-${w}.png`), fullPage: w < 700 });
    await p.click('dialog.dlg .ink');
    await p.waitForSelector('dialog.dlg', { state: 'detached' });
    const s1 = await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`);
    is('the margin text is saved on that paper only', s1.results[6].marks.some(m => m.why === 'טעות בחישוב: 2 · 3 = 6'));
    if (await p.isVisible('.tools.closed button')) await p.click('.tools.closed button');
    if (!(await p.isVisible('.tools .it:has-text("למה ירדו כאן?")'))) await p.click('.tools details.ctx summary');
    await p.click('.tools .it:has-text("למה ירדו כאן?")'); await p.waitForSelector('dialog.dlg');
    is('"למה ירדו כאן?": what was kept for the mark', (await p.textContent('dialog.dlg')).includes('טעות בחישוב: 2 · 3 = 6'), await p.textContent('dialog.dlg'));
    await p.click('dialog.dlg .go button'); await p.waitForSelector('dialog.dlg', { state: 'detached' });
    // "להזיז או לשנות את המלבן": drag the box; only where it sits changes
    if (await p.isVisible('.tools.closed button')) await p.click('.tools.closed button');
    if (!(await p.isVisible('.tools .it:has-text("להזיז או לשנות את המלבן")'))) await p.click('.tools details.ctx summary');
    const m0 = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).results[6].marks.find(m => m.kind === 'deduct' && m.box);
    await p.click('.tools .it:has-text("להזיז או לשנות את המלבן")'); await p.waitForSelector('dialog.dlg canvas.ed-page');
    const cb = await p.locator('dialog.dlg canvas.ed-page').boundingBox(), sx = cb.width / 1000;
    const cx = cb.x + (m0.box[0] + m0.box[2]) / 2 * sx, cy = cb.y + (m0.box[1] + m0.box[3]) / 2 * sx;
    await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 60 * sx, cy + 40 * sx, { steps: 4 }); await p.mouse.up();
    await p.screenshot({ path: path.join(OUT, `move-${w}.png`) });
    await p.click('dialog.dlg .ink'); await p.waitForSelector('dialog.dlg', { state: 'detached' });
    const m1 = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).results[6].marks.find(m => m.moved);
    is('the box moved; the deduction and the text did not', m1 && Math.abs(m1.box[0] - m0.box[0] - 60) <= 3 && Math.abs(m1.box[1] - m0.box[1] - 40) <= 3 && m1.amount === m0.amount && m1.why === m0.why,
      JSON.stringify([m0?.box, m1?.box]));
    if (w < 700) await p.click('.tools.closed button');
    await p.waitForSelector('.tools.open .it:has-text("להגדיל את הדף")');
    await p.click('.tools .it:has-text("להגדיל את הדף")');
    await p.waitForSelector('dialog.dlg .zv canvas'); await p.waitForFunction(() => document.querySelector('dialog.dlg .zv-pct').value.endsWith('%'));
    is('the page opens large, in the viewer that zooms and moves', true);
    await p.keyboard.press('Escape'); await p.waitForSelector('dialog.dlg', { state: 'detached' });
    if (w < 700) await p.click('.tools.closed button');
    // the page tools: turn the page, then check again (her press); put the pages in order; move a page to another student
    await p.click('.tools .it:has-text("לסובב את הדף")');
    await p.click('dialog.dlg .ink');   // a quarter turn to the right
    await p.waitForSelector('.crop.sel .was.changed');
    is('turning a page changes no grade, and says to check again', (await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).pages.some(pg => pg.rotate === 90));
    await p.click('.crop.sel .was.changed button');
    await p.click('dialog.dlg .ink');
    await p.waitForFunction(() => /הבדיקה הסתיימה/.test(document.getElementById('toast').textContent), null, { timeout: 15000 });
    is('Claude checked again', !(await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).pagesChanged);
    if (w < 700) await p.click('.tools.closed button');
    await p.waitForSelector('.tools.open .it:has-text("לשנות את סדר הדפים")');
    await p.click('.tools .it:has-text("לשנות את סדר הדפים")');
    await p.waitForSelector('dialog.dlg .thumbs-row figure >> nth=2');
    await p.click('dialog.dlg .thumbs-row figure >> nth=2');
    await p.click('dialog.dlg button:has-text("מוקדם יותר")', { timeout: 5000 }).catch(async e => { await p.screenshot({ path: path.join(OUT, 'fail.png') }); throw e; });
    await p.screenshot({ path: path.join(OUT, `order-${w}.png`), fullPage: w < 700 });
    const blobs0 = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).pages.map(pg => pg.blob);
    await p.click('dialog.dlg .ink');
    await p.waitForSelector('dialog.dlg', { state: 'detached' });
    const blobs1 = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).pages.map(pg => pg.blob);
    is('the pages are in the new order', JSON.stringify(blobs1) === JSON.stringify([blobs0[0], blobs0[2], blobs0[1]]), JSON.stringify([blobs0, blobs1]));
    // a missing page as a PDF: drawn into pages in the browser, only the pages are sent
    if (LIBS) {
      const n0 = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).pages.length;
      if (w < 700 || !(await p.locator('.tools.open').count())) await p.click('.tools.closed button');
      await p.click('.tools .it:has-text("הוספת דפים שחסרו")');
      await p.setInputFiles('dialog.dlg input[type=file]', [{ name: 'missing.pdf', mimeType: 'application/pdf', buffer: await twoPagePdf() }]);
      await p.click('dialog.dlg .ink');
      await p.waitForSelector('dialog.dlg', { state: 'detached', timeout: 20000 });
      const s2 = await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`);
      is('a PDF of two pages adds two pages, as images', s2.pages.length === n0 + 2 && s2.pages.at(-1).type === 'image/jpeg', JSON.stringify(s2.pages.map(x => x.type)));
    } else console.log('· the PDF step is skipped: set LIBS');
    // what Claude grades, and what she adds: an area not to grade, a deduction where she drew it, a question taken out and back
    const drag = async (x0, y0, x1, y1) => { const b = await p.locator('dialog.dlg canvas.ed-page').boundingBox();
      await p.mouse.move(b.x + b.width * x0, b.y + b.height * y0); await p.mouse.down(); await p.mouse.move(b.x + b.width * x1, b.y + b.height * y1, { steps: 4 }); await p.mouse.up(); };
    const tool = async name => { if (w < 700 || !(await p.locator('.tools.open').count())) await p.click('.tools.closed button');
      const it = p.locator(`.tools .it:has-text("${name}")`);
      if (!(await it.isVisible())) await p.click(`.tools summary:has-text("להוסיף על הדף")`);
      await it.click(); };
    await tool('להוריד מקום מהבדיקה');
    await p.waitForSelector('dialog.dlg canvas.ed-page');
    await drag(0.2, 0.1, 0.8, 0.3);
    await p.click('dialog.dlg button:has-text("+ לסמן את המלבן כלא לבדיקה")');
    await p.screenshot({ path: path.join(OUT, `areas-${w}.png`), fullPage: w < 700 });
    await p.click('dialog.dlg .ink'); await p.waitForSelector('dialog.dlg', { state: 'detached' });
    const sa = await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`);
    is('the area is saved, and the paper waits for "check again"', sa.skip?.length === 1 && Array.isArray(sa.skip[0].box) && sa.pagesChanged?.pages?.length > 0, JSON.stringify(sa.skip));
    await tool('+ הוספת הורדה');
    await p.waitForSelector('dialog.dlg canvas.ed-page');
    await drag(0.3, 0.5, 0.6, 0.55);
    await p.click('dialog.dlg .amount button:has-text("10%")');
    await p.fill('dialog.dlg textarea', 'חסרה בדיקה בהצבה');
    await p.screenshot({ path: path.join(OUT, `deduct-${w}.png`), fullPage: w < 700 });
    await p.click('dialog.dlg .ink'); await p.waitForSelector('dialog.dlg', { state: 'detached' });
    const sd = await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`);
    is('her deduction is on the paper, with its reason', sd.results[6].marks.some(m => m.by === 'her' && m.kind === 'deduct' && m.amount === 10 && m.why === 'חסרה בדיקה בהצבה'));
    await tool('מחוקה או לא להגשה');
    await p.click('dialog.dlg .ink');
    await p.waitForSelector('dialog.dlg:has-text("יצאה מהבדיקה")');
    is('the question is out of the grade', !(await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).results[6]);
    await p.click('dialog.dlg button:has-text("להחזיר אותה")');
    await p.waitForSelector('dialog.dlg', { state: 'detached' });
    is('and back, as it was', !!(await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).results[6]);
    await p.waitForSelector('.decide .ink');
    if (w >= 700) { await p.click('.tools .th button'); await p.waitForSelector('.tools.closed'); }
    const top = await p.$$eval('.amount button', bs => Math.max(...bs.map(b => parseFloat(b.textContent)).filter(Number.isFinite)));
    is('no button takes off more than the step is worth', top <= (await call('GET', `/api/v1/exams/${eid}/questions/6/flow`)).items.find(i => i.kind === 'deduct' && i.tier === 'shared').weight, String(top));
    await p.click('.amount button:has-text("אחר")'); await p.fill('.amount input.own-score', '10'); await p.press('.amount input.own-score', 'Enter'); await p.locator('.amount input.own-score').dispatchEvent('change');
    is('the button says what happens', (await p.textContent('.decide .ink')) === 'לשמור: להוריד 10% לכל ה־3', await p.textContent('.decide .ink'));
    await p.click('.decide .ink');
    await p.waitForSelector('text=סיימת את שאלה 6');
    is('the toast says what changed', /2 מבחנים עודכנו, ואחד מחכה לך כהצעה/.test(await p.textContent('#toast')), await p.textContent('#toast'));
    const after = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`)).grade.exact;
    is('her amount changed the grade of a paper she had not approved', after < before, `${before} → ${after}`);
    is('the approved one has a proposal', (await call('GET', `/api/v1/exams/${eid}/proposals`)).filter(x => x.sid === sids[0]).length === 1);
    is('the end lists her decision', (await p.textContent('.endq')).includes('−10%'));
    await p.screenshot({ path: path.join(OUT, `end-${w}.png`), fullPage: w < 700 });
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true }); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
