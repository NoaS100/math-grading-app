// Every screen of /v2/ and every link on it, on the real backend with the fake Claude and invented papers: page errors,
// failed requests, links to nowhere, anything wider than the window. A map for fixing, not a test of behaviour.
//   node cloud/frontend/test/crawl.mjs [outdir]          AXE=<axe.min.js> also runs axe-core (WCAG 2 A and AA) on every screen
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../backend/src/server.js';
import { FakeClaude } from '../../backend/src/claude.js';
import { png, RUBRIC, NAMES } from '../../backend/test/fixtures.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = path.resolve(process.argv[2] || 'private/out/cloud/crawl'); await fs.mkdir(OUT, { recursive: true });
const AXE = process.env.AXE ? await fs.readFile(process.env.AXE, 'utf8') : null;
const until = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 40)); } };
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-crawl-'));
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 2 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json().catch(() => null); };
const job = id => until(async () => ['done', 'failed'].includes((await call('GET', '/api/v1/jobs/' + id)).status));
// a graded exam, one in setup, one empty; the class list
await call('POST', '/api/v1/people', { names: NAMES.slice(0, 6), cls: 'יא 5' });
const eid = (await call('POST', '/api/v1/exams', { title: 'מבחן לדוגמה', cls: 'יא 5' })).id;
await call('PUT', `/api/v1/exams/${eid}/rubric`, { text: RUBRIC });
await job((await call('POST', `/api/v1/exams/${eid}/understanding`)).id);
await call('POST', `/api/v1/exams/${eid}/confirm`, {});
const sids = [];
for (const name of NAMES.slice(0, 4)) { const s = await call('POST', `/api/v1/exams/${eid}/papers`, { name }); sids.push(s.id);
  for (let k = 0; k < 3; k++) await call('POST', `/api/v1/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
await job((await call('POST', `/api/v1/exams/${eid}/runs`, {})).id);
await call('POST', `/api/v1/exams/${eid}/papers/${sids[0]}/approve`);
const e2 = (await call('POST', '/api/v1/exams', { title: 'בוחן בהכנה', cls: 'י 2' })).id;
await call('PUT', `/api/v1/exams/${e2}/rubric`, { text: RUBRIC }); await job((await call('POST', `/api/v1/exams/${e2}/understanding`)).id);
const e3 = (await call('POST', '/api/v1/exams', { title: 'מבחן ריק', cls: 'יב 1' })).id;
const people = await call('GET', '/api/v1/people');
const pid = (people.people || people.rows || people)[0]?.id;

const start = ['#/', '#/new', '#/settings', '#/groups', '#/groups/new', '#/students', '#/students/add', pid ? `#/students/${pid}` : null, '#/rules', '#/usage', `#/usage/${eid}`,
  `#/e/${eid}`, `#/e/${eid}/q/2`, `#/e/${eid}/q/6`, `#/e/${eid}/s`, `#/e/${eid}/s/${sids[1]}`, `#/e/${eid}/s/${sids[1]}/pages`, `#/e/${eid}/s/${sids[1]}/grade`,
  `#/e/${eid}/grades`, `#/e/${eid}/upload`, `#/e/${eid}/upload/more`, `#/e/${eid}/setup`, `#/e/${e2}`, `#/e/${e2}/setup`, `#/e/${e3}`, `#/e/${e3}/setup`, `#/e/${e3}/upload`].filter(Boolean);
const browser = await chromium.launch(), report = [];
for (const [size, opts] of [['1920', { viewport: { width: 1920, height: 913 } }], ['390', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark' }]]) {
  const ctx = await browser.newContext(opts);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdnjs/, r => r.abort());
  await ctx.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
  const p = await ctx.newPage(), seen = new Set(), queue = [...start];
  let cur = '';
  p.on('pageerror', e => report.push([size, cur, 'error', e.message]));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text()) && !(AXE && /connect-src/.test(m.text()))) report.push([size, cur, 'console', m.text()]); });
  p.on('response', r => { if (r.url().includes('/api/') && r.status() >= 400) report.push([size, cur, 'http ' + r.status(), r.request().method() + ' ' + r.url().replace(base, '')]); });
  while (queue.length && seen.size < 80) {
    const h = queue.shift(); if (seen.has(h)) continue; seen.add(h); cur = h;
    await p.goto(`${base}/v2/${h}`); await p.waitForTimeout(700);
    const info = await p.evaluate(() => ({ text: document.querySelector('#app, body').innerText.slice(0, 200), wide: document.documentElement.scrollWidth - innerWidth,
      links: [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href')), app: [...document.querySelectorAll('a[href^="/"]')].map(a => a.getAttribute('href')),
      err: [...document.querySelectorAll('.err')].map(e => e.textContent).join(' | '), claude: /Claude/.test(document.body.innerText) }));
    if (info.wide > 1) report.push([size, h, 'wide', info.wide + 'px']);
    if (info.err) report.push([size, h, 'shown error', info.err.slice(0, 200)]);
    if (info.claude) report.push([size, h, 'names Claude', (await p.evaluate(() => document.body.innerText.split('\n').filter(l => /Claude/.test(l)).join(' / '))).slice(0, 200)]);
    for (const a of info.app) report.push([size, h, 'link out of v2', a]);
    if (AXE) {                                                    // evaluate is not held by the page's CSP
      await p.evaluate(AXE);
      const vs = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'], resultTypes: ['violations'] })).violations
        .filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id} ×${v.nodes.length}: ${v.nodes[0]?.target?.join(' ')}`));
      for (const v of vs) report.push([size, h.replace(/\/[a-z0-9]{12,}/g, '/…'), 'a11y', v]);
    }
    for (const l of info.links) if (l !== '#' && !seen.has(l) && !queue.includes(l) && !/#\/e\/[^/]+\/q\/\d+\/./.test(l)) queue.push(l);
    await p.screenshot({ path: path.join(OUT, `${size}-${h.replace(/[#/]+/g, '_').replace(/^_|_$/g, '') || 'home'}.png`.replace(eid, 'E1').replace(e2, 'E2').replace(e3, 'E3')) });
  }
  console.log(`${size}: ${seen.size} screens`);
  await ctx.close();
}
await browser.close(); await app.close(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 });
const uniq = [...new Map(report.map(r => [r.join('|'), r])).values()];
for (const r of uniq) console.log(r.map(x => String(x).replace(eid, 'E1').replace(e2, 'E2').replace(e3, 'E3')).join(' · '));
console.log(uniq.length ? `${uniq.length} findings` : 'nothing found');
