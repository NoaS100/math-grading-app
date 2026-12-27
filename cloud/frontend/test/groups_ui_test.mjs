// "הקבוצות" (#/groups, groups.js) in a real browser on the real backend with the fake Claude: a group made from an exam's
// class in one press, a second exam joined, the table across exams with who is missing, a group by hand, deleting.
//   node cloud/frontend/test/groups_ui_test.mjs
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
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-grp-'));
await fs.mkdir(OUT, { recursive: true });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 1 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
const job = id => until(async () => ['done', 'failed'].includes((await call('GET', '/api/v1/jobs/' + id)).status));
async function graded(title, names) {
  const eid = (await call('POST', '/api/v1/exams', { title, cls: 'יא 5', units: '5' })).id;
  await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC }); await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).id);
  await call('POST', `/api/v1/exams/${eid}/confirm`, {});
  for (const name of names) { const ppl = await call('GET', '/api/v1/people'), pid = ppl.find(x => x.name === name)?.id || (await call('POST', '/api/v1/people', { name, units: '5' })).id;
    const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name, pid }); await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
  await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).id);
  return eid;
}
await graded('מבחן ראשון', NAMES.slice(0, 3));
const e2 = await graded('מבחן שני', [NAMES[0], NAMES[1], NAMES[3]]);
await call('POST', `/api/v1/exams/${e2}`, null).catch(() => {});
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    p.on('dialog', d => d.accept());
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
    await p.goto(`${base}/v2/#/students`); await p.waitForSelector('.pp');
    await p.click('.where a[href="#/groups"]'); await p.waitForSelector('text=הקבוצות שלי');
    is('the exams\' class is offered as a group', (await p.textContent('.sugg')).includes('יא 5 · 5 יח״ל') && (await p.locator('.sugg .who span').count()) >= 3);
    await p.screenshot({ path: path.join(OUT, `groups-${w}.png`), fullPage: w < 700 });
    await p.click('.sugg .ink'); await p.waitForSelector('table.gm');
    is('one press: the group, its two exams side by side', (await p.locator('table.gm thead th').count()) === 4, String(await p.locator('table.gm thead th').count()));
    is('every member, and who has no paper in an exam', (await p.locator('table.gm tbody tr').count()) === 4 && (await p.textContent('table.gm')).includes('חסר/ה'));
    is('the topics from the weakest', await p.isVisible('.side >> text=לפי נושא, מהקשה'));
    is('the one thing to know comes first', await p.isVisible('.insight h2'));
    await p.screenshot({ path: path.join(OUT, `group-${w}.png`), fullPage: w < 700 });
    await p.click('text=לשנות שם, רמה או תלמידים'); await p.waitForSelector('.classes');
    await p.fill('input[aria-label="שם הקבוצה"]', `יא 5 מתמטיקה ${w}`); await p.click('.decide .ink'); await p.waitForSelector(`h1 >> text=יא 5 מתמטיקה ${w}`);
    is('renamed', true);
    await p.click('text=למחוק את הקבוצה'); await p.waitForSelector('text=הקבוצות שלי');
    is('deleted: the students and exams stay', (await call('GET', '/api/v1/people')).length === 4 && (await call('GET', '/api/v1/exams')).length === 2);
    await p.click('text=+ קבוצה חדשה'); await p.waitForSelector('.classes');
    await p.fill('input[aria-label="שם הקבוצה"]', `קבוצה ${w}`); await p.click('.chip2 >> nth=0');
    is('the count on the button', (await p.textContent('.decide .ink')).includes('תלמיד/ה אחד/ת')); await p.click('.decide .ink');
    await p.waitForSelector(`h1 >> text=קבוצה ${w}`);
    is('a group by hand, with one student', (await p.textContent('main .what p')).includes('תלמיד/ה אחד/ת'));
    await p.selectOption('.side select', { index: 0 }); await p.click('.side button:text-is("לשייך")'); await p.waitForSelector('table.gm');
    is('an exam joins it, with its students', (await p.locator('table.gm tbody tr').count()) >= 3);
    for (const g of (await call('GET', '/api/v1/groups')).groups) await call('DELETE', `/api/v1/groups/${g.id}`);
    await p.goto(`${base}/v2/#/e/${e2}`); await p.waitForSelector('.ex2');
    await p.click('text=לשייך לקבוצה'); await p.waitForSelector('dialog select');
    await p.click('dialog .ink'); await p.waitForSelector('.side a[href^="#/groups/"]');
    is('from the exam page: a new group from its students, and the link to it', (await p.textContent('.side a[href^="#/groups/"]')).includes('יא 5'));
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    for (const g of (await call('GET', '/api/v1/groups')).groups) await call('DELETE', `/api/v1/groups/${g.id}`);
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
