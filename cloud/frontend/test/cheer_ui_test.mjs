// The moment at the end (cheer.js) in a real browser on the real backend: a ✓ that draws itself when a paper is approved,
// confetti when the last paper of the class is, and with "less motion" only the message. Screenshots in private/out/cloud/v2/.
//   node cloud/frontend/test/cheer_ui_test.mjs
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
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-cheer-'));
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
  for (const name of NAMES.slice(0, 2)) {
    const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name }); sids.push(s.id);
    for (let k = 0; k < 2; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' });
  }
  const run = await call('POST', `/api/v1/exams/${eid}/runs`, {}); await until(async () => (await call('GET', '/api/v1/jobs/' + run.id)).status === 'done');
  return { eid, sids };
}
const approveIn = async (p, eid, sid) => { await p.goto(`${base}/v2/#/e/${eid}/s/${sid}/grade`); await p.reload(); await p.waitForSelector('.decide .ink:has-text("אישור המבחן")'); await p.click('.decide .ink:has-text("אישור המבחן")'); };
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }],
    ['less motion', { viewport: { width: 1920, height: 913 }, reducedMotion: 'reduce' }]]) {
    console.log(`— ${label}`);
    const { eid, sids } = await exam(`מבחן ${label}`), still = !!opts.reducedMotion;
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), w = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
    await approveIn(p, eid, sids[0]);
    await p.waitForSelector('#toast.on');
    is('one paper: the message', /אושר\/ה עם/.test(await p.textContent('#toast')));
    is(still ? 'less motion: no drawing, no confetti' : 'a ✓ that draws itself, and confetti for the paper', still ? !(await p.$('#toast .cheer-tick')) && !(await p.$('.cheer-sky')) : !!(await p.$('#toast .cheer-tick')) && !!(await p.$('.cheer-sky:not(.big)')) && !(await p.$('.cheer-moment')));
    if (!still) await p.waitForFunction(() => !document.querySelector('.cheer-sky'), null, { timeout: 6000 });
    await approveIn(p, eid, sids[1]);
    await p.waitForFunction(() => /כל 2 המבחנים של הכיתה אושרו/.test(document.getElementById('toast').textContent));
    is('the whole class: its own message', true);
    await p.waitForSelector('.cheer-moment');
    is('and a moment on the whole screen: a big ✓, the words', /כל הכיתה אושרה/.test(await p.textContent('.cheer-moment')) && (await p.$eval('.cheer-moment', e => e.getAttribute('aria-hidden'))) === 'true');
    if (still) { is('less motion: a still card, no confetti', !(await p.$('.cheer-sky')) && await p.$eval('.cheer-moment', e => e.classList.contains('still')));
      await p.screenshot({ path: path.join(OUT, `cheer-still-${w}.png`) }); }
    else {
      await p.waitForSelector('.cheer-sky.big'); await p.waitForTimeout(1300);
      await p.screenshot({ path: path.join(OUT, `cheer-class-${w}.png`) });
      is('confetti, that takes no clicks and is not read aloud', await p.$eval('.cheer-sky', c => getComputedStyle(c).pointerEvents === 'none' && c.getAttribute('aria-hidden') === 'true'));
      await p.waitForFunction(() => !document.querySelector('.cheer-sky') && !document.querySelector('.cheer-moment'), null, { timeout: 9000 });
      is('and it is gone after a moment', true);
    }
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
