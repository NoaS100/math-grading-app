// The top line of every screen (chrome.js) and "דף הבית" (map.js), in a real browser on the real backend: on every screen
// "בודקת" goes to דף הבית, the site's menu is there (pills, or "תפריט" where the screen has its own menu), "דיווח על תקלה"
// is there and works, and the tools column is only where there are tools. The owner reads the report in #/admin.
//   node cloud/frontend/test/chrome_ui_test.mjs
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
const until = async (fn, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-chrome-'));
await fs.mkdir(OUT, { recursive: true });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher,own-code:owner:admin,tok-new:tn:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
const call = async (m, p, b, hd = {}, tok = 'tok-a') => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer ' + tok, ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
const eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).id;
await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
const j = await call('POST', `/api/v1/exams/${eid}/understanding`); await until(async () => (await call('GET', '/api/v1/jobs/' + j.id)).status === 'done');
await call('POST', `/api/v1/exams/${eid}/confirm`, {});
const sids = [];
for (const name of NAMES.slice(0, 2)) { const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name }); sids.push(s.id); for (let k = 0; k < 2; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
const run = await call('POST', `/api/v1/exams/${eid}/runs`, {}); await until(async () => (await call('GET', '/api/v1/jobs/' + run.id)).status === 'done');
await call('POST', `/api/v1/exams/${eid}/papers/${sids[1]}/approve`);
// a second exam, all approved; a third still being set up
const done = (await call('POST', '/api/v1/exams', { title: 'בוחן שנבדק', cls: 'יא 2' })).id;
await call('PUT', `/api/v1/exams/${done}/rubric`, { text: RUBRIC });
const j2 = await call('POST', `/api/v1/exams/${done}/understanding`); await until(async () => (await call('GET', '/api/v1/jobs/' + j2.id)).status === 'done');
await call('POST', `/api/v1/exams/${done}/confirm`, {});
const sd = await call('POST', `/api/v1/exams/${done}/papers`, { name: NAMES[2] }); await call('POST', `/api/v1/exams/${done}/papers/${sd.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' });
const run2 = await call('POST', `/api/v1/exams/${done}/runs`, {}); await until(async () => (await call('GET', '/api/v1/jobs/' + run2.id)).status === 'done');
await call('POST', `/api/v1/exams/${done}/papers/${sd.id}/approve`);
const prep = (await call('POST', '/api/v1/exams', { title: 'מבחן בהכנה', cls: 'יב 1' })).id;

// [hash, has its own menu in the line, has tools]
const SCREENS = [['#/', false, false], ['#/exams', false, false], ['#/new', false, false], ['#/students', false, false], ['#/groups', false, false], ['#/rules', false, false],
  ['#/settings', false, false], ['#/usage', false, false], [`#/e/${eid}`, false, false], [`#/e/${eid}/grades`, false, false], [`#/e/${eid}/upload`, false, false],
  [`#/e/${eid}/understood`, false, false], [`#/e/${eid}/s`, true, false], [`#/e/${eid}/s/${sids[0]}/pages`, true, true], [`#/e/${eid}/q/2`, true, true], ['#/privacy', false, false]];
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
    const wrong = [];
    for (const [hash, local, tools] of SCREENS) {
      await p.goto(`${base}/v2/${hash}`); await p.reload(); await p.waitForSelector('.bar a.logo');
      await p.waitForTimeout(150);
      const s = await p.evaluate(() => ({ logo: document.querySelector('.bar a.logo')?.getAttribute('href'), report: !!document.querySelector('.bar button.report'),
        pills: document.querySelectorAll('.bar nav.qs.mode a[href="#/exams"]').length, menu: !!document.querySelector('.bar details.menu'),
        tools: !!document.querySelector('.app > aside.tools'), dead: !!document.querySelector('.tools button[disabled]'),
        wide: document.documentElement.scrollWidth > innerWidth + 1, bar: document.querySelector('.bar').getBoundingClientRect().height }));
      const ok = s.logo === '#/' && s.report && (local ? s.menu : s.pills === 1) && s.tools === tools && !s.dead && !s.wide;
      if (!ok) wrong.push(`${hash} ${JSON.stringify(s)}`);
      if (w < 700 && s.bar > 100) wrong.push(`${hash}: the top line is ${s.bar}px high`);
    }
    is(`every screen (${SCREENS.length}): "בודקת" to דף הבית, the menu, "דיווח על תקלה", tools only where there are tools`, !wrong.length, '\n   ' + wrong.join('\n   '));

    // דף הבית: only her work. What waits now, what is left, a new exam, what is done
    await p.goto(`${base}/v2/#/`); await p.reload(); await p.waitForSelector('.map .hello');
    is('דף הבית: what waits for her, first, with the way on', (await p.textContent('.now-card')).includes('מחכה לך עכשיו') && await p.isVisible(`.now-card a[href="#/e/${eid}"]`));
    is('a new exam and every exam, at the top', await p.isVisible('.hello a[href="#/new"]') && await p.isVisible('.hello a[href="#/exams"]'));
    const left = await p.textContent('.hgrp >> nth=0'), doneT = await p.textContent('.hgrp >> nth=1');
    is('what is left: the exam being set up, with its way on', left.includes('נשאר לבדוק') && left.includes('מבחן בהכנה') && await p.isVisible(`.hgrp a[href="#/e/${prep}/setup"]`));
    is('what is done: approved, its average, its grades', doneT.includes('נבדקו') && doneT.includes('בוחן שנבדק') && /כל המבחנים אושרו|המבחן אושר/.test(doneT) && await p.isVisible(`.hgrp a[href="#/e/${done}/grades"]`));
    const mainHrefs = await p.$$eval('main a', as => as.map(a => a.getAttribute('href')));
    is('nothing else: no settings, no legal pages, no costs', !mainHrefs.some(x => /#\/(settings|privacy|terms|access|usage|admin)/.test(x)), mainHrefs.join(' '));
    await p.screenshot({ path: path.join(OUT, `map-${w}.png`), fullPage: true });
    // an exam with no rubric yet: "להמשיך להכין" is the same exam; a name typed in a new exam stays when she steps away
    await p.goto(`${base}/v2/#/e/${prep}/setup`); await p.reload(); await p.waitForSelector('.what h1');
    is('"להמשיך להכין": the same exam, by its name, not a new one', /להמשיך להכין: מבחן בהכנה/.test(await p.textContent('.what h1')));
    await p.goto(`${base}/v2/#/new`); await p.waitForSelector('#exName', { state: 'attached' }); await p.evaluate(() => { document.querySelector('details.details').open = true; });
    await p.fill('#exName', `שם שנשמר ${w}`); await p.goto(`${base}/v2/#/`); await p.waitForSelector('.map .hello'); await p.goto(`${base}/v2/#/new`); await p.waitForSelector('#exName', { state: 'attached' });
    is('a name typed in a new exam stays after a step away', (await p.inputValue('#exName')) === `שם שנשמר ${w}` && await p.$eval('details.details', d => d.open));
    await p.evaluate(() => sessionStorage.removeItem('bodeket.newExam')); await p.goto(`${base}/v2/#/`); await p.waitForSelector('.map .hello');
    // deleting an exam from דף הבית: "בטוח?" first, then gone from here and back from the deleted exams
    { const gone = (await call('POST', '/api/v1/exams', { title: `למחיקה ${w}`, cls: 'ט 1' })).id;
      await p.reload(); await p.waitForSelector(`.hrow button.del[aria-label$="למחיקה ${w}"]`);
      await p.click(`.hrow button.del[aria-label$="למחיקה ${w}"]`); await p.waitForSelector('dialog.dlg');
      is('a trash button on each exam asks "בטוח?" first', /למחוק את המבחן\?/.test(await p.textContent('dialog.dlg h2')) && /30 יום/.test(await p.textContent('dialog.dlg')));
      if (w > 700) await p.screenshot({ path: path.join(OUT, `map-delete-${w}.png`) });
      await p.click('dialog.dlg .go button:has-text("כן, למחוק")'); await p.waitForFunction(t => !document.body.textContent.includes(t), `למחיקה ${w}`);
      const del = await call('GET', '/api/v1/exams?deleted=1');
      is('deleted: gone from דף הבית, and kept with the deleted exams', del.some(x => x.id === gone));
      await call('POST', `/api/v1/exams/${gone}/restore`); await call('DELETE', `/api/v1/exams/${gone}`); }

    // the folded menu on a screen with its own menu
    await p.goto(`${base}/v2/#/e/${eid}/q/2`); await p.reload(); await p.waitForSelector('.bar details.menu');
    await p.click('.bar details.menu summary'); await p.waitForSelector('.bar details.menu[open] nav a[href="#/students"]');
    await p.screenshot({ path: path.join(OUT, `menu-${w}.png`) });
    await p.click('.bar details.menu nav a[href="#/students"]'); await p.waitForSelector('.pp .grp');
    is('"תפריט" opens the site\'s menu, and it goes', true);

    // a report, from the grades table
    await p.goto(`${base}/v2/#/e/${eid}/grades`); await p.reload(); await p.waitForSelector('.bar button.report');
    await p.click('.bar button.report'); await p.waitForSelector('dialog.dlg #issue');
    await p.screenshot({ path: path.join(OUT, `report-${w}.png`) });
    await p.click('dialog.dlg .go .ink'); is('an empty report is not sent', await p.isVisible('dialog.dlg #issue'));
    await p.fill('#issue', `הטבלה לא נפתחה ${w}`); await p.click('dialog.dlg .go .ink');
    await p.waitForFunction(() => /הדיווח נשלח/.test(document.getElementById('toast').textContent));
    const got = (await call('GET', '/api/v1/admin/issues', null, {}, 'own-code')).find(x => x.text === `הטבלה לא נפתחה ${w}`);
    is('it reaches the owner, with the screen it came from', got && got.where === `#/e/${eid}/grades` && got.size === `${w}×${opts.viewport.height}`, JSON.stringify(got));
    is('a teacher cannot read the reports', (await fetch(base + '/api/v1/admin/issues', { headers: { Authorization: 'Bearer tok-a' } })).status === 403);
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // a teacher with no exam yet: the first one
  { const ctx = await browser.newContext({ viewport: { width: 1920, height: 913 } }), p = await ctx.newPage();
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-new'));
    await p.goto(`${base}/v2/`); await p.waitForSelector('.map .now-card');
    is('no exam yet: the first one, and nothing else', (await p.textContent('.now-card')).includes('המבחן הראשון שלך') && !(await p.$('.hgrp')));
    await p.screenshot({ path: path.join(OUT, 'map-first-1920.png') });
    await ctx.close(); }
  // the owner's screen: the reports, and one marked handled
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 913 } }), p = await ctx.newPage();
  await ctx.addCookies([{ name: 'bdk', value: 'own-code', url: base }]);
  await p.goto(`${base}/v2/#/admin`); await p.waitForSelector('.issues .issue');
  is('the owner sees the reports in "קודי כניסה ודיווחים"', (await p.locator('.issues .issue').count()) === 2 && (await p.textContent('.issues')).includes('הטבלה לא נפתחה 1920'));
  await p.screenshot({ path: path.join(OUT, 'issues-1920.png'), fullPage: true });
  await p.click('.issues .issue >> nth=0 >> button:has-text("טופל")');
  await p.waitForFunction(() => document.querySelectorAll('.issues > .issue').length === 1);
  is('and marks one handled', (await p.locator('.issues > .issue').count()) === 1);
  await ctx.close();
} finally { await browser.close(); await app.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
