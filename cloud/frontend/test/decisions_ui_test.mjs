// What waits for her by question, from her first real run (28.12), in a real browser on the real backend: a yellow decision
// that grading gave no place on the page still shows the page (placed where its part is) and saves and goes on; she can give
// any score for the step, not only the two options; a hard-to-read line says how it was read and takes her own reading.
//   node cloud/frontend/test/decisions_ui_test.mjs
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
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bodeket-dec-'));
await fs.mkdir(OUT, { recursive: true });
const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: dir, BODEKET_DEV_TOKENS: 'tok-a:ta:teacher' }, claude: new FakeClaude({ delayMs: 1 }), log: () => {} });
const base = `http://127.0.0.1:${(await app.listen(0)).port}`;
const call = async (m, p, b, hd = {}) => { const isBuf = Buffer.isBuffer(b); const r = await fetch(base + '/api/v1' + p, { method: m, headers: { Authorization: 'Bearer tok-a', ...(b && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...hd }, body: b == null ? undefined : isBuf ? b : JSON.stringify(b) }); return r.json(); };
const browser = await chromium.launch();
try {
  for (const [label, opts] of [['her Mac', { viewport: { width: 1920, height: 913 } }], ['a phone, dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true }]]) {
    console.log(`— ${label}`);
    const eid = (await call('POST', '/exams', { title: `מבחן ${label}`, cls: 'יא 5' })).id; await call('PUT', `/exams/${eid}/rubric`, { text: RUBRIC });
    const j = await call('POST', `/exams/${eid}/understanding`); await until(async () => (await call('GET', '/jobs/' + j.id)).status === 'done'); await call('POST', `/exams/${eid}/confirm`, {});
    for (const n of NAMES.slice(0, 2)) { const s = await call('POST', `/exams/${eid}/papers`, { name: n }); for (let k = 0; k < 2; k++) await call('POST', `/exams/${eid}/papers/${s.id}/pages`, png(850, 1100), { 'Content-Type': 'image/png' }); }
    const run = await call('POST', `/exams/${eid}/runs`, {}); await until(async () => (await call('GET', '/jobs/' + run.id)).status === 'done');
    const [s0, s1] = await call('GET', `/exams/${eid}/papers`);
    const part = s0.results[2].parts[0].part, w = +s0.results[2].parts[0].steps[0].weight;
    const pend = sid => app.store.patch(['t', 'ta', 'exams', eid, 'papers', sid], x => { x.results[2].pending = [{ part, step: 0, text: 'ההוכחה מלאה, אבל המנה נרשמה כ־q. האם להוריד?', options: [{ label: 'ניקוד מלא עם הערה', score: w }, { label: 'בלי ניקוד', score: 0 }], chosen: null }];
      x.results[2].unclear = []; return { results: x.results }; });
    await pend(s0.id); await pend(s1.id);
    await app.store.patch(['t', 'ta', 'exams', eid, 'papers', s0.id], x => { x.results[2].unclear = [{ page: 1, box: [300, 300, 600, 380], part, read: 'x = ∛(64)', sure: 'low', ifOther: 'אם זה ∛(54): הורדה של 5%' }]; x.results[2].marks.push({ kind: 'unclear', page: 1, part, box: [300, 300, 600, 380], fix: '? פוענח כ: x = ∛(64)', fixDir: 'rtl' }); return { results: x.results }; });
    const flow = await call('GET', `/exams/${eid}/questions/2/flow`);
    const items = flow.items.filter(i => i.kind === 'pending'), unc = flow.items.find(i => i.kind === 'unclear');
    is('a yellow decision with no place of its own is placed on the page, as approximate', items.length === 2 && items.every(i => i.members[0].page && i.members[0].box && i.members[0].approx));

    const ctx = await browser.newContext(opts), p = await ctx.newPage(), wd = opts.viewport.width;
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await p.addInitScript(() => sessionStorage.setItem('bodeket.token', 'tok-a'));
    await p.goto(`${base}/v2/#/e/${eid}/q/2/${items[0].id}`); await p.waitForSelector('.crop .ctx canvas');
    is('it shows the page, and says the place is approximate', /בקירוב/.test(await p.textContent('.crop .ctx')) && !/אין מיקום/.test(await p.textContent('main')));
    await p.screenshot({ path: path.join(OUT, `decision-${wd}.png`), fullPage: wd < 700 });
    await p.click('.crop canvas.asret'); await p.waitForSelector('dialog.dlg .zv canvas'); await p.waitForTimeout(150);
    const w0 = await p.$eval('dialog.dlg .zv canvas', c => c.getBoundingClientRect().width);
    await p.click('dialog.dlg button[aria-label="להגדיל"]'); await p.waitForTimeout(300);
    is('a click on the page: the whole page as it will be returned, and + makes it bigger', (await p.$eval('dialog.dlg .zv canvas', c => c.getBoundingClientRect().width)) > w0 * 1.2);
    await p.keyboard.press('Escape'); await p.waitForSelector('dialog.dlg', { state: 'detached' });
    await p.click(`.decide .go button:has-text("ניקוד מלא")`);
    await p.waitForFunction(() => /נשמר/.test(document.getElementById('toast').textContent));
    const after = await call('GET', `/exams/${eid}/questions/2/flow`);
    is('one of the options: saved, gone from what waits, no error', !after.items.some(i => i.id === items[0].id) && !/לא נמצא/.test(await p.textContent('#toast')));
    // her own score for the step
    await p.goto(`${base}/v2/#/e/${eid}/q/2/${items[1].id}`); await p.reload(); await p.waitForSelector('.decide .go button:has-text("ניקוד אחר")');
    await p.click('.decide .go button:has-text("ניקוד אחר")'); await p.fill('.decide .own-score', String(w / 2)); await p.click('.decide .go button:has-text("לשמור")');
    await p.waitForFunction(() => /נשמר/.test(document.getElementById('toast').textContent));
    const d1 = (await call('GET', `/exams/${eid}/papers/${s1.id}`)).results[2].pending[0];
    is('any score she gives: saved as her own, the step counted by it', d1.options[d1.chosen]?.mine && +d1.options[d1.chosen].score === w / 2);
    // a deduction with no reason (her own score, a step graded as right): the grade step asks for it, and approving waits
    await app.store.patch(['t', 'ta', 'exams', eid, 'papers', s1.id], x => { const r = x.results[2]; r.parts.forEach(pp => pp.steps.forEach((st, i) => { st.why = 'נכון.'; st.score = pp.part === part && i === 0 ? +st.weight - 3 : +st.weight; }));
      r.marks = (r.marks || []).filter(m => m.kind !== 'deduct'); r.marks.push({ kind: 'deduct', page: 1, part, step: 0, amount: 3, box: [200, 200, 400, 260], fix: '', fixDir: 'rtl' }); return { results: x.results }; });
    await p.goto(`${base}/v2/#/e/${eid}/s/${s1.id}`); await p.reload(); await p.waitForSelector('.pp-why input');
    is('the paper says the deduction has no reason, beside its page, and approving waits for it', /חסר נימוק/.test(await p.textContent('.pp-row >> nth=0')) && /הורדה אחת בלי נימוק/.test(await p.textContent('.pp-top')) && await p.$eval('.pp-decide .ink', b => b.disabled));
    await p.screenshot({ path: path.join(OUT, `needwhy-${wd}.png`), fullPage: wd < 700 });
    await p.fill('.pp-why input', 'חסרה בדיקה של התשובה בהצבה.'); await p.click('.pp-why button:has-text("שמירה")');
    await p.waitForFunction(() => !document.querySelector('.pp-why') && document.querySelector('.pp-decide .ink') && !document.querySelector('.pp-decide .ink').disabled);
    const m1 = (await call('GET', `/exams/${eid}/papers/${s1.id}`)).results[2].marks.find(m => m.kind === 'deduct' && m.amount === 3);
    is('her reason is saved on the mark, and the paper can be approved', m1?.why === 'חסרה בדיקה של התשובה בהצבה.');
    // approving waits while something is open (the artifact's rule): s0 still has a hard-to-read place, beside its page
    await p.goto(`${base}/v2/#/e/${eid}/s/${s0.id}`); await p.reload(); await p.waitForSelector('.pp-rows');
    { const v = (await call('GET', `/exams/${eid}/papers/${s0.id}`)).version;                    // open the decision again, to see it
      await call('POST', `/exams/${eid}/papers/${s0.id}/questions/2/decisions/0`, { chosen: null }, { 'If-Match': `"${v}"` });
      await p.reload(); await p.waitForSelector('.pp-pend .pp-gw');
      is('a yellow decision on the paper says what the grade will be with each option', (await p.$$('.pp-pend .pp-gw')).length >= 2 && /ציון \d+/.test(await p.textContent('.pp-pend'))); }
    is('the paper says what is still open, beside its page, and approving waits', !!(await p.$('.pp-unc')) && /כתב לא ברור/.test(await p.textContent('.pp-top')) && await p.$eval('.pp-decide .ink', b => b.disabled) && !/null|undefined/.test(await p.textContent('main')));
    await p.waitForSelector('.pp-unc canvas.pp-crop'); await p.waitForFunction(() => document.querySelector('.pp-unc canvas.pp-crop').width > 0);
    await p.click('.pp-unc canvas.pp-crop'); await p.waitForSelector('dialog.dlg .zv canvas'); await p.waitForTimeout(150);
    const zw = () => p.$eval('dialog.dlg .zv canvas', c => c.getBoundingClientRect().width), z0 = await zw();
    await p.click('dialog.dlg button[aria-label="להגדיל"]'); await p.waitForTimeout(300); const z1 = await zw();
    const vb = await p.$eval('dialog.dlg .zv', v => { const r = v.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.mouse.move(...vb); await p.mouse.wheel(0, -300); await p.waitForTimeout(100); const z2 = await zw();
    const x0 = await p.$eval('dialog.dlg .zv canvas', c => c.getBoundingClientRect().x);
    await p.mouse.down(); await p.mouse.move(vb[0] + 80, vb[1] + 40, { steps: 4 }); await p.mouse.up(); const x1 = await p.$eval('dialog.dlg .zv canvas', c => c.getBoundingClientRect().x);
    await p.click('dialog.dlg .zv-t:nth-of-type(2)'); await p.waitForTimeout(300);
    is('the hard-to-read place, big beside its page; a click opens a viewer: + and the wheel zoom, dragging moves, "כל הקטע" fits, the percent shows', z1 > z0 * 1.2 && z2 > z1 * 1.1 && Math.abs(x1 - x0) > 20 && (await p.$eval('dialog.dlg .zv-pct', o => o.value)) === '100%');
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/zoom.png' });
    if (wd > 700) await p.screenshot({ path: path.join(OUT, `unclear-zoom-${wd}.png`) });
    await p.click('dialog.dlg .go button'); await p.waitForSelector('dialog.dlg', { state: 'detached' });
    is('the server refuses too: open items first', (await call('POST', `/exams/${eid}/papers/${s0.id}/approve`)).error?.code === 'open_items');
    if (wd > 700) await p.screenshot({ path: path.join(OUT, `open-${wd}.png`) });
    // a hard-to-read line
    await p.goto(`${base}/v2/#/e/${eid}/q/2/${unc.id}`); await p.reload(); await p.waitForSelector('.decide .readas');
    is('a hard-to-read line says how it was read, and what changes if it is otherwise', /נקרא כ:/.test(await p.textContent('.readas')) && /אם כתוב משהו אחר/.test(await p.textContent('.readas')));
    await p.screenshot({ path: path.join(OUT, `unclear-${wd}.png`), fullPage: wd < 700 });
    await p.click('.decide .go button:has-text("לא, כתוב")'); await p.fill('.decide input.other', 'x = ∛(54)'); await p.click('.decide .go button:has-text("לבדוק לפי זה")');
    await p.waitForFunction(() => /בדיקה חוזרת/.test(document.getElementById('toast').textContent));
    is('her reading goes to a re-check of the question', (await call('GET', `/jobs?eid=${eid}`)).some(x => x.kind === 'feedback'));
    const r0 = (await call('GET', `/exams/${eid}/papers/${s0.id}`)).results[2];
    is('gone over: the hard-to-read place leaves the paper (its frame too), the points stay', !(r0.unclear || []).length && !(r0.marks || []).some(m => m.kind === 'unclear'));
    // how the grade is counted: two ways (2 questions or 3) and an answer of 2 questions - the card says which, and she can change it
    await call('PATCH', `/exams/${eid}`, { scheme: { tracks: [{ id: 'a', name: 'מבחן', n: 2 }, { id: 'b', name: 'מתכונת', n: 3 }], def: 'b' } });
    await p.goto(`${base}/v2/#/e/${eid}/s/${s1.id}`); await p.reload(); await p.waitForSelector('.needwhy.count');
    const g2 = (await call('GET', `/exams/${eid}/papers/${s1.id}`)).grade;
    is('a choice of counting: shown, with what each gives, and which one counts now', /איך מחושב הציון/.test(await p.textContent('.needwhy.count')) && (await p.$$('.needwhy.count .cnt button')).length === 2 && /נבחר לפי מספר השאלות/.test(await p.textContent('.needwhy.count')) && g2.track === 'a');
    if (wd > 700) await p.screenshot({ path: path.join(OUT, `count-${wd}.png`) });
    await p.click('.needwhy.count .cnt button:has-text("מתכונת")'); await p.waitForFunction(() => /נשמר/.test(document.getElementById('toast').textContent));
    const g3 = (await call('GET', `/exams/${eid}/papers/${s1.id}`)).grade;
    is('her choice counts: 3 questions, the missing one is 0', g3.track === 'b' && g3.round < g2.round, JSON.stringify([g2.round, g3.round]));
    await call('PATCH', `/exams/${eid}`, { scheme: { tracks: [{ id: 'a', name: 'מבחן', n: 1 }, { id: 'b', name: 'מתכונת', n: 3 }], def: 'b' } });
    await call('PATCH', `/exams/${eid}/papers/${s1.id}/grading`, { track: null });
    is('no way fits the answers: approving waits for her choice', (await call('POST', `/exams/${eid}/papers/${s1.id}/approve`)).error?.code === 'choose_track');
    // math inside Hebrew, from the Chrome pass: a cube root with its index, a fraction joined to a Hebrew word, a power
    const mx = await p.evaluate(async () => { const { richText } = await import('/v2/mathtext.js'); const { engineOnly } = await import('/v2/download.js'); const G = await engineOnly();
      const one = s => { const d = document.createElement('div'); d.append(...richText(G, s)); return d; };
      const tex = (s, q) => one(s).querySelector('bdi.mx annotation')?.textContent || '';   // KaTeX keeps the TeX it set
      return { cube: /\\sqrt\[3\]/.test(tex('ה־∛m')) && !!one('ה־∛m').querySelector('.katex .sqrt'), frac: /\\frac/.test(tex('ב־(AB+OC)/2 שווה')) && !!one('ב־(AB+OC)/2 שווה').querySelector('.katex .mfrac'),
        heb: one('ב־(AB+OC)/2 שווה').firstChild.textContent === 'ב־', pow: /\^/.test(tex('ש-x^2 גדול')) && !!one('ש-x^2 גדול').querySelector('.katex .msupsub'),
        minus: /^-\\frac/.test(tex('מ־-m/2 = -1 מתקבל')), den: /\{\{\(.*\)\}\^\{4\}\}$/.test(tex('הנגזרת: (x+1)/(x^3-m)^4')) }; });
    is('math inside Hebrew, set by KaTeX: ∛ with its 3, a fraction after "ב־", x^2 raised, "מ־-m/2" keeps its minus, a power in the denominator stays there', mx.cube && mx.frac && mx.heb && mx.pow && mx.minus && mx.den, JSON.stringify(mx));
    is('no errors in the page', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); await app.close(); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
