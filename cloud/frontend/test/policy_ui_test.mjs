// "איך אני בודקת" (cloud/frontend/v2/policy.js) in a real browser, on the real backend with the fake Claude: the policy by
// topic, a suggestion from her class decisions (one at a time, with its papers), and a rule in her words.
// At 1920×913 and on a phone (390×844), light and dark. Screenshots in private/out/cloud/v2/.
//   node cloud/frontend/test/policy_ui_test.mjs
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
await fs.mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-pol-'));
    const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
    const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
    const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
    const eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).id;
    await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
    const j = await call('POST', `/api/v1/exams/${eid}/understanding`); await until(async () => (await call('GET', '/api/v1/jobs/' + j.id)).status === 'done');
    await call('POST', `/api/v1/exams/${eid}/confirm`, {});
    for (const name of NAMES.slice(0, 3)) { const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name });
      for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
    const run = await call('POST', `/api/v1/exams/${eid}/runs`, {}); await until(async () => (await call('GET', '/api/v1/jobs/' + run.id)).status === 'done');
    const it = (await call('GET', `/api/v1/exams/${eid}/questions/6/flow`)).items[0];
    await call('POST', `/api/v1/exams/${eid}/questions/6/flow/${it.id}/decide`, { amount: 2 });     // she changed Claude's 5% to 2% for the class
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdnjs/, r => r.abort());
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
    await p.goto(`${base}/v2/#/rules`);
    await p.waitForSelector('.pol .topic');
    is('the policy, by topic', (await p.locator('.pol .topic').count()) >= 2);
    is('the suggestion is in pencil', (await p.locator('.rule.pencil').count()) === 1 && /מורידים 2%/.test(await p.textContent('.rule.pencil')));
    is('the skill\'s standing rules, folded, in Hebrew', /טעות נגררת/.test(await p.textContent('.pol')));
    await p.screenshot({ path: path.join(OUT, `policy-${w}.png`), fullPage: w < 700 });
    await p.click('.decide .ink');
    await p.waitForSelector('.ev .crop');
    is('one suggestion, with the papers it comes from', (await p.locator('.ev .crop').count()) >= 2 && /Claude הוריד 5%/.test(await p.textContent('.what')));
    await p.screenshot({ path: path.join(OUT, `policy-sug-${w}.png`), fullPage: w < 700 });
    await p.click('.decide .ink');
    await p.waitForSelector('.pol .topic');
    const rules = await call('GET', '/api/v1/rules');
    is('accepted: her rule, in ink, and no suggestion left', rules.length === 1 && /מורידים 2%/.test(rules[0].text) && (await p.locator('.rule.pencil').count()) === 0);
    await p.fill('#myrule', 'בגאומטריה הוכחה בלי נימוק לשלב אחד מורידים 3');
    await p.click('.mine .ink');
    await p.waitForSelector('.impact');
    is('Claude\'s reading: the topic, one question, what it will change', /גאומטריה/.test(await p.textContent('.read')) && (await p.locator('main .amount button').count()) === 2 && /3/.test(await p.textContent('.impact')));
    await p.screenshot({ path: path.join(OUT, `policy-draft-${w}.png`), fullPage: w < 700 });
    await p.click('main .amount button >> nth=1');
    await p.click('.decide .ink');
    await p.waitForSelector('.pol .topic');
    const r2 = await call('GET', '/api/v1/rules');
    is('saved in its topic, with her answer', r2.length === 2 && r2.some(r => r.topic === 'גאומטריה' && /פעם אחת בסעיף/.test(r.text)), JSON.stringify(r2.map(r => [r.topic, r.text])));
    is('and the graded papers follow: a correction in the exam', (await call('GET', `/api/v1/exams/${eid}/corrections`)).length >= 2);
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true });
  }
} finally { await browser.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
