// The new by-student screen (cloud/frontend/v2/bys.js) in a real browser, on the real backend with the fake Claude: a class
// decision on a paper she approved waits as a proposal; she accepts it, looks over the pages, approves, and goes on.
// At 1920×913 and on a phone (390×844), light and dark. Screenshots in private/out/cloud/v2/.
//   node cloud/frontend/test/bys_test.mjs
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
// LIBS (optional): node_modules with pdf-lib@1.17.1, served in place of the CDN, for the download step
const LIBS = process.env.LIBS ? path.resolve(process.env.LIBS) : null;
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };
const until = async (fn, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-bys-'));
await fs.mkdir(OUT, { recursive: true });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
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
  // she approved the first paper, then decided 10% for the class in question 6: on the first paper it waits as a proposal
  await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/approve`);
  const it = (await call('GET', `/api/v1/exams/${eid}/questions/6/flow`)).items[0];
  await call('POST', `/api/v1/exams/${eid}/questions/6/flow/${it.id}/decide`, { amount: 10 });
  return { eid, sids };
}
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const { eid, sids } = await exam(`מבחן לדוגמה ${label}`);
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await ctx.route('https://cdnjs.cloudflare.com/**', r => LIBS && r.request().url().endsWith('pdf-lib/1.17.1/pdf-lib.min.js') ? r.fulfill({ path: path.join(LIBS, 'pdf-lib/dist/pdf-lib.min.js'), contentType: 'text/javascript' }) : r.abort());
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
    await p.goto(`${base}/v2/#/e/${eid}/s`);
    await p.waitForSelector('.queue .qr');
    is('the student with a proposal comes first', (await p.textContent('.queue .qgroup >> nth=0')).includes('מחכה לך') && (await p.textContent('.queue .qr >> nth=0')).includes(NAMES[0]));
    is('the queue says what waits', (await p.textContent('.queue .qr >> nth=0')).includes('הצעה אחת'));
    await p.screenshot({ path: path.join(OUT, `bys-queue-${w}.png`), fullPage: w < 700 });
    await p.click('.decide .ink');
    await p.waitForSelector('text=הצעה · על מבחן שכבר אישרת');
    is('the proposal shows the grade before and after', (await p.textContent('.ba2')).includes('←'));
    is('the exam column lists the questions', (await p.locator('.side .exam li').count()) === 3 || w < 700);
    await p.screenshot({ path: path.join(OUT, `bys-proposal-${w}.png`), fullPage: w < 700 });
    const g0 = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}`)).approvedGrade;
    await p.click('.decide .ink');
    await p.waitForSelector('text=דברים מחכים לך');
    is('after the proposal: what still waits in the questions, each a link to it', (await p.locator('main .list a.lrow').count()) === 2);
    await p.click('text=לדפים בינתיים');
    await p.waitForSelector('canvas.sheet');
    const s0 = await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}`);
    is('accepting changes the approved grade (her approval)', s0.approvedGrade !== g0 && s0.approvedGrade === s0.grade.round, `${g0} → ${s0.approvedGrade}`);
    is('then the pages, one by one', (await p.textContent('.card .what h1')).includes('דף 1 מתוך 3'));
    await p.screenshot({ path: path.join(OUT, `bys-pages-${w}.png`), fullPage: w < 700 });
    // B8: a tap on a mark says what it is
    { const s1 = await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}`), mk = Object.values(s1.results).flatMap(r => (r.marks || []).map(m => ({ ...m, q: r.q }))).find(m => m.page === 1 && m.box && m.kind === 'deduct');
      if (mk) { const cb = await p.locator('canvas.sheet').boundingBox(), dims = await p.evaluate(() => { const c = document.querySelector('canvas.sheet'); return [c.width, c.height]; });
        const sc = Math.min(cb.width / dims[0], cb.height / dims[1]), ox = (cb.width - dims[0] * sc) / 2, oy = (cb.height - dims[1] * sc) / 2, kk = dims[0] / 1470;   // the artifact's page: 470 units of margin on the left
        await p.mouse.click(cb.x + ox + (470 + (mk.box[0] + mk.box[2]) / 2) * kk * sc, cb.y + oy + (mk.box[1] + mk.box[3]) / 2 * kk * sc);
        await p.waitForSelector('dialog.dlg'); is('a tap on a mark opens it to edit: the amount, the reason', (await p.textContent('dialog.dlg h2')).includes(`שאלה ${mk.q}`) && +(await p.inputValue('dialog.dlg .em-amt')) === +mk.amount && !!(await p.$('dialog.dlg .em-why')));
        if (w > 700) await p.screenshot({ path: path.join(OUT, `bys-editmark-${w}.png`) });
        await p.fill('dialog.dlg .em-amt', String(+mk.amount + 5)); await p.fill('dialog.dlg .em-why', 'חסר שלב בדרך.'); await p.click('dialog.dlg .go button:has-text("שמירה")');
        await p.waitForSelector('dialog.dlg', { state: 'detached' });
        const s2 = await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}`), m2 = s2.results[mk.q].marks.find(m => m.kind === 'deduct' && m.part === mk.part && (m.step ?? 0) === (mk.step ?? 0));
        is('her amount and reason are saved, and the grade follows', +m2?.amount === +mk.amount + 5 && m2.why === 'חסר שלב בדרך.' && s2.grade.round <= s1.grade.round, JSON.stringify([m2?.amount, s1.grade.round, s2.grade.round]));
        // and back to what it was: the grade she approved again, so it is approved again (the Chrome pass: it stayed unapproved, silently)
        if (s1.status === 'approved') {
          const k2 = s2.results[mk.q].marks.indexOf(m2), back = await call('PATCH', `/api/v1/exams/${eid}/papers/${sids[0]}/questions/${mk.q}/marks/${k2}`, { amount: +mk.amount }, { 'If-Match': `"${s2.version}"` });
          is('her change undone: the same grade, approved again', back.status === 'approved' && back.grade.round === s1.approvedGrade, JSON.stringify([back.status, back.grade?.round, s1.approvedGrade]));
          const s3 = await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}`), k3 = s3.results[mk.q].marks.findIndex(m => m.kind === 'deduct' && m.part === mk.part);
          await call('PATCH', `/api/v1/exams/${eid}/papers/${sids[0]}/questions/${mk.q}/marks/${k3}`, { amount: +mk.amount + 5 }, { 'If-Match': `"${s3.version}"` });
        }
        await p.goto(p.url()); await p.reload();
        await p.waitForSelector('canvas.sheet'); await p.waitForTimeout(400);
        const cb2 = await p.locator('canvas.sheet').boundingBox(); await p.mouse.click(cb2.x + ox + (470 + (mk.box[0] + mk.box[2]) / 2) * kk * sc, cb2.y + oy + (mk.box[1] + mk.box[3]) / 2 * kk * sc);
        await p.waitForSelector('dialog.dlg'); await p.click('dialog.dlg .go button:has-text("ביטול")'); await p.waitForSelector('dialog.dlg', { state: 'detached' }); } }
    // "בכתב ברור" (C10): the scan by default; "שניהם" reads the page (once), an unsure word opens a choice; the page in clear type
    is('the scan by default, with the switch', (await p.textContent('.card .seg button.on')) === 'הסריקה' && !(await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}/pages/1/reading`)).reading);
    await p.click('.card .seg >> text=שניהם');
    await p.waitForSelector('.pairs .pair');
    is('both: each line of the scan, and under it the line in clear type', (await p.locator('.pairs .pair').count()) === 3 && (await p.textContent('.pairs')).includes('S = 5/4'));
    is('an unsure word is dotted, and nothing names Claude', (await p.locator('.pairs u.unc').count()) === 1 && !(await p.textContent('main')).includes('Claude'));
    await p.screenshot({ path: path.join(OUT, `bys-both-${w}.png`), fullPage: w < 700 });
    await p.click('.pairs u.unc');
    await p.waitForSelector('.pop');
    is('the choice: what was read, the other reading, something else', (await p.locator('.pop .amount button').count()) === 3 && (await p.textContent('.pop')).includes('כך נקרא'));
    await p.click('.pop .amount >> text=5/9');
    is('a different reading offers to check the question again (her press)', await p.isVisible('.pop >> text=ולבדוק את שאלה'));
    await p.screenshot({ path: path.join(OUT, `bys-word-${w}.png`), fullPage: w < 700 });
    const before = (await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}`)).grade.round;
    await p.click('.pop >> text=כן, כתוב 5/9');
    await p.waitForSelector('.pairs >> text=S = 5/9');
    is('her choice is kept, and no grade changes', (await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}`)).grade.round === before && (await p.locator('.pairs u.unc').count()) === 0);
    await p.click('.card .seg >> text=בכתב ברור');
    await p.waitForSelector('canvas.sheet[aria-label$="בכתב ברור"]');
    await p.waitForTimeout(300);
    is('the page in clear type, read once only', (await p.textContent('.card .what h1')) === 'הדף בכתב ברור');
    await p.screenshot({ path: path.join(OUT, `bys-clear-${w}.png`), fullPage: w < 700 });
    await p.click('.card .seg >> text=הסריקה');
    await p.waitForSelector('.card .seg button.on >> text=הסריקה');
    await (w < 700 ? p.goto(`${base}/v2/#/e/${eid}/s/${sids[0]}/grade`) : p.click('.card .decide .ghost'));      // to the grade (on the phone: page by page, or straight there)
    await p.waitForSelector('.sumt table');
    is('the grade, and how each question was decided', (await p.textContent('.sumt')).includes('טעות שחוזרת, החלטה לכל הכיתה'));
    is('she changed a deduction after approving: the paper waits for her approval again', (await p.textContent('.decide')).includes('✓ אישור המבחן') && (await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}`)).status === 'review');
    await p.goto(`${base}/v2/#/e/${eid}/s/${sids[1]}/grade`);
    await p.waitForSelector('.sumt table');
    await p.screenshot({ path: path.join(OUT, `bys-grade-${w}.png`), fullPage: w < 700 });
    if (LIBS) {      // the corrected paper, drawn in the browser by the artifact's own code
      const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click('.decide button:has-text("המבחן המתוקן")')]);
      const file = path.join(OUT, `bys-paper-${w}.pdf`); await dl.saveAs(file);
      const { PDFDocument } = createRequire(import.meta.url)(path.join(LIBS, 'pdf-lib'));
      const doc = await PDFDocument.load(await fs.readFile(file));
      await p.waitForFunction(() => /הורד:/.test(document.getElementById('toast').textContent));
      is('the corrected paper downloads: its pages and the summary', doc.getPageCount() >= 4 && /\.pdf$/.test(await p.textContent('#toast')), `${doc.getPageCount()} pages, ${await p.textContent('#toast')}`);
    } else console.log('· the download step is skipped: set LIBS');
    await p.click('.decide .ink');
    await p.waitForFunction(sid => !location.hash.includes(sid), sids[1]);
    const s1 = await call('GET', `/api/v1/exams/${eid}/papers/${sids[1]}`);
    is('approving keeps the grade, and moves to the next student', s1.status === 'approved' && s1.approvedGrade === s1.grade.round);
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true }); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
