// The exam page (cloud/frontend/v2/exam.js) in a real browser, on the real backend with the fake Claude: the next step
// and why, the questions with what waits in each, "לפי תלמיד"; when every paper is approved, ready to give back; and
// deleting the exam (it can come back). At 1920×913 and on a phone (390×844, dark). Invented names only.
//   node cloud/frontend/test/exam_ui_test.mjs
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
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-ex-'));
    const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
    const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
    const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
    const job = async id => until(async () => (await call('GET', '/api/v1/jobs/' + id)).status === 'done');
    const eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).id;
    await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
    await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).id);
    await call('POST', `/api/v1/exams/${eid}/confirm`, {});
    const sids = [];
    for (const name of NAMES.slice(0, 3)) { const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name }); sids.push(s.id);
      for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
    await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).id);
    const H = (await call('GET', '/api/v1/home')).exams.find(e => e.eid === eid);
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdnjs/, r => r.abort());
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));

    await p.goto(`${base}/v2/#/exams`); await p.waitForSelector('.list .ex, .next');
    await p.goto(`${base}/v2/#/e/${eid}`); await p.waitForSelector('.ex2 .next');
    is('the next step: the question with the shared mistake, and why', (await p.textContent('.next h2')).includes(`שאלה ${H.next.q}`) && /טעות אחת חוזרת/.test(await p.textContent('.next p')));
    is('the questions in order, each with what waits in it', (await p.locator('.qs2 .qc').count()) === 3 && (await p.locator('.qs2 .qc.now').count()) === 1 && (await p.locator('.qs2 .tiers span').count()) >= 3);
    is('then by student, and the exam\'s own things', (await p.locator('.row2').count()) === 1 && /למחוק את המבחן/.test(await p.textContent('.side')));
    await p.screenshot({ path: path.join(OUT, `exam-${w}.png`), fullPage: w < 700 });
    // a correction after grading: nothing checked again by itself; the exam says how many, and her button checks them
    await call('POST', `/api/v1/exams/${eid}/corrections`, { kind: 'text', text: 'בשאלה 2 לא מורידים על יחידות', q: 2 });
    await p.reload(); await p.waitForSelector('.side .card.stale');
    is('the rubric corrected after grading: how many papers, not checked again by itself, and her button', /נבדקו לפני התיקון|נבדק לפני התיקון/.test(await p.textContent('.side .card.stale')) && /לבדוק לפי התיקון/.test(await p.textContent('.side .card.stale button')));
    if (w > 700) await p.screenshot({ path: path.join(OUT, `exam-stale-${w}.png`) });
    await p.click('.side .card.stale button'); await p.waitForFunction(() => /נבדקים לפי התיקון/.test(document.getElementById('toast').textContent));
    await until(async () => (await call('GET', `/api/v1/exams/${eid}/stale`)).papers === 0, 20000);
    is('her button: every paper up to date', true);
    await p.click('.next .ink');
    await p.waitForSelector('.where .phase');
    is('the button opens that question', p.url().endsWith(`/q/${H.next.q}`));

    // "כך הובן המחוון": from the exam's side, what grading goes by
    await p.goto(`${base}/v2/#/e/${eid}`); await p.waitForSelector('.ex2 .next');
    await p.click('.side a[href$="/understood"]'); await p.waitForSelector('.und .uq');
    is('"כך הובן המחוון": every question with its parts, and how the grade is computed', (await p.locator('.und .uq').count()) === 3 && (await p.textContent('.und .uscheme')).includes('נספרות') && (await p.textContent('.und .uq >> nth=0')).includes('סעיף א'));
    await p.waitForSelector('.und .uq .pc');
    is('each question: its parts as cards, each with "לא נכון?", and the counting panel with its ways', (await p.$$('.und .uq .pc')).length > 0 && /לא נכון/.test(await p.textContent('.und .uq')) && /איך מחושב הציון/.test(await p.textContent('.uscheme')));
    await p.screenshot({ path: path.join(OUT, `understood-${w}.png`), fullPage: w < 700 });
    await p.click('text=לקרוא את המחוון המקורי'); await p.waitForSelector('dialog pre.rubtext');
    is('the rubric itself, to read', (await p.textContent('dialog pre.rubtext')).length > 20);
    await p.click('dialog .go button');
    for (const sid of sids) await call('POST', `/api/v1/exams/${eid}/papers/${sid}/approve`, {});
    await p.goto(`${base}/v2/#/e/${eid}`); await p.waitForSelector('.ex2 .next .kicker.calm');
    is('every paper approved: ready to give back', /מוכן להחזרה/.test(await p.textContent('.next h2')) && (await p.getAttribute('.next .ink', 'href')).endsWith('/grades'));
    await p.screenshot({ path: path.join(OUT, `exam-ready-${w}.png`), fullPage: w < 700 });
    await p.click('.side a.del');
    await p.click('dialog .go .ink');
    await p.waitForURL(/#\/exams$/);
    const h = await call('GET', '/api/v1/home');
    is('deleted: back home, and it can come back', h.deleted === 1 && !h.exams.some(e => e.eid === eid));
    is('nothing is wider than the window', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true });
  }
} finally { await browser.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
