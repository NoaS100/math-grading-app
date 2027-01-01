// By question, round 3 (cloud/docs/BYQ3.md), in a real browser on the real backend: the page as it will be returned and its
// zoom, the decision beside the pages, a student taken out of a shared decision, the margin text for everyone in it, and
// "מה יקרה" with each student's grade before and after.
//   node cloud/frontend/test/byq3_ui_test.mjs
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
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : ' ' + more)); };
const until = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 50)); } };
await fs.mkdir(OUT, { recursive: true });

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-byq3-'));
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).id;
    await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
    const j = await call('POST', `/api/v1/exams/${eid}/understanding`); await until(async () => (await call('GET', '/api/v1/jobs/' + j.id)).status === 'done');
    await call('POST', `/api/v1/exams/${eid}/confirm`, {});
    const sids = [];
    for (const name of NAMES.slice(0, 3)) { const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name }); sids.push(s.id); for (let k = 0; k < 2; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
    const run = await call('POST', `/api/v1/exams/${eid}/runs`, {}); await until(async () => (await call('GET', '/api/v1/jobs/' + run.id)).status === 'done');
    let q = null, item = null;
    for (const x of await call('GET', `/api/v1/exams/${eid}/questions`)) { const f = await call('GET', `/api/v1/exams/${eid}/questions/${x.q}/flow`); item = f.items.find(i => i.tier === 'shared' && i.kind === 'deduct' && i.members.length === 3); if (item) { q = x.q; break; } }
    is('a mistake shared by the three', !!item);

    const ctx = await browser.newContext(opts), p = await ctx.newPage(), wd = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
    // step 0: opening the question shows "השאלה במבט אחד" first, once
    await p.goto(`${base}/v2/#/e/${eid}/q/${q}`); await p.waitForSelector('.glance .gl-r .pc');
    is('opening the question: "השאלה במבט אחד", with the question, each part and its worth, what waits and the order',
      !!(await p.$('.glance .gl-q .qtext, .glance .gl-q canvas')) && (await p.$$('.glance .gl-r .pc .w')).length > 0 && /טעות אחת שחוזרת|טעויות שחוזרות/.test(await p.textContent('.gl-what')) && (await p.$$('.gl-what .gl-order li')).length >= 2, await p.textContent('.gl-what'));
    await p.screenshot({ path: path.join(OUT, `byq3-glance-${wd}.png`), fullPage: wd < 700 });
    await p.click('.gl-what .ink'); await p.waitForSelector('.byq3 .crop');
    is('"להתחיל": on to the first that waits, and the card is ✓ in the list', !(await p.$('main .glance')) && !!(await p.$('.map li.gl.dn')));
    await p.goto(`${base}/v2/#/e/${eid}/q/${q}`); await p.waitForSelector('.byq3 .crop');
    is('… and it does not come first again', !(await p.$('main .glance')));
    await p.goto(`${base}/v2/#/e/${eid}/q/${q}/${item.id}`); await p.waitForSelector('.byq3 .crop canvas.asret');
    if (wd > 700) {
      await p.keyboard.press('q'); await p.waitForSelector('dialog.gl-dlg .glance .gl-r .pc');
      is('the Q key opens it in a window, anywhere in the question', true);
      await p.screenshot({ path: path.join(OUT, `byq3-glance-dlg-${wd}.png`) });
      await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('dialog.gl-dlg'));
      await p.click('.bar .glb'); await p.waitForSelector('dialog.gl-dlg'); is('… and the button on the top line', true);
      await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('dialog.gl-dlg'));
    }
    await p.waitForFunction(() => document.querySelectorAll('.byq3 .who .r').length === 3);
    is('three columns, the decision in its own, never over the pages; no tools column', !!(await p.$('.byq3 > .side')) && !!(await p.$('.byq3 > .dec .decide')) && !(await p.$('.tools')));
    is('"מה יקרה": each student, the question\'s grade; as graded, the exam grade does not move', await p.$$eval('.who .r', rs => rs.every(r => /ציון השאלה/.test(r.textContent) && !r.querySelector('.g s'))), await p.textContent('.who'));
    await p.click('.decide .amount button:has-text("0%")');
    await p.waitForFunction(() => [...document.querySelectorAll('.who .r')].every(r => r.querySelector('.g s')));
    is('another amount: each one\'s exam grade, before and after', true);
    await p.click('.decide .amount button.claude');
    is('the margin stays as written unless she chooses: the box is closed, the sentence says so', await p.$eval('.mnote', t => t.hidden) && /נשאר המשפט שכבר כתוב/.test(await p.textContent('.dec .keepnote')));
    await p.click('.dec .dsec button.wr');
    const noteText = await p.$eval('.mnote', t => t.value);
    is('"לכתוב משפט אחד לכולם" opens it, from the line printed now', noteText.length > 2 && await p.isVisible('.mnote'), noteText);
    await p.waitForFunction(() => document.querySelector('canvas.asret').width > 100);
    await p.screenshot({ path: path.join(OUT, `byq3-shared-${wd}.png`), fullPage: wd < 700 });
    // take the third one out
    await p.click(`.crop[data-sid="${sids[2]}"] .inc input`);
    await p.waitForFunction(() => /הוצא\/ה מההחלטה/.test(document.querySelector('.who').textContent));
    is('taken out: the card dims, the button says two', (await p.getAttribute(`.crop[data-sid="${sids[2]}"]`, 'class')).includes('out') && (await p.textContent('.decide .ink')).includes('לכל ה־2'), await p.textContent('.decide .ink'));
    await p.fill('.mnote', 'חסר x^2 במכנה.');
    is('math in the box is shown as it will be printed', await p.isVisible('.dec .mpv') && !!(await p.$('.dec .mpv .katex')));
    await p.fill('.mnote', 'בהוצאת גורם משותף נשמטה החזקה.');
    await p.click('.decide .ink');
    await p.waitForFunction(() => /נשמר/.test(document.getElementById('toast').textContent));
    const [a, c] = [await call('GET', `/api/v1/exams/${eid}/papers/${sids[0]}`), await call('GET', `/api/v1/exams/${eid}/papers/${sids[2]}`)];
    is('the margin text went to the two in the decision, not to the one taken out', a.results[q].marks.some(m => m.why === 'בהוצאת גורם משותף נשמטה החזקה.') && !c.results[q].marks.some(m => m.why === 'בהוצאת גורם משותף נשמטה החזקה.'));
    const f2 = await call('GET', `/api/v1/exams/${eid}/questions/${q}/flow`);
    is('the one taken out waits for her alone', f2.items.some(i => i.reason === 'out' && !i.done && i.members[0].sid === sids[2]), JSON.stringify(f2.items.map(i => [i.reason, i.members.length, !!i.done])));
    await p.waitForSelector('.map li.fold', { state: 'attached' });
    if (wd > 700) { is('the queue folds what she went over into one line, and opens it on a click', await p.$$eval('.map li[data-fold]', ls => ls.length > 0 && ls.every(l => l.hidden)) && /עברת על 1/.test(await p.textContent('.map li.fold')));
    await p.click('.map li.fold'); is('… and shows it', await p.$$eval('.map li[data-fold]', ls => ls.every(l => !l.hidden)));
    await p.screenshot({ path: path.join(OUT, `byq3-fold-${wd}.png`) }); }
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
