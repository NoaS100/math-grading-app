// A question on more pages than one call takes (her plan: 4 images a call) is graded on ALL its pages
// (her report, 26.12: pages 5, 6, 11 and 16 were never sent). Same setup as app_test.js:
// LIBS=/path/to/node_modules/ URL=http://127.0.0.1:8766/ node app/test/long_question_test.js
const { chromium } = require('playwright');
const S = __dirname + '/';
const L = process.env.LIBS || (S + 'node_modules/');
const map = { 'pdf.js/3.11.174/pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.js/3.11.174/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js', 'pdf-lib/1.17.1/pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js', 'jszip/3.10.1/jszip.min.js': 'jszip/dist/jszip.min.js' };
let bad = 0;
const is = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + what + (ok ? '' : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } });
  await p.route('https://cdnjs.cloudflare.com/**', r => { const k = Object.keys(map).find(k => r.request().url().endsWith(k)); k ? r.fulfill({ path: L + map[k], contentType: 'text/javascript' }) : r.abort(); });
  await p.route('https://fonts.googleapis.com/**', r => r.abort());
  await p.clock.install();
  await p.addInitScript(() => { window.__max = 4; window.__longQ = true; });
  await p.addInitScript({ path: S + 'mock.js' });
  await p.goto((process.env.URL || 'http://127.0.0.1:8766/') + 'index.html');
  const file = async (sel, url, name, type) => p.evaluate(async ([sel, url, name, type]) => { const b = await (await fetch(url)).blob(); const dt = new DataTransfer(); dt.items.add(new File([b], name, { type })); const i = document.querySelector(sel); i.files = dt.files; i.dispatchEvent(new Event('change')); }, [sel, url, name, type]);
  await p.waitForSelector('text=עוד אין כאן מבחנים');
  await p.click('text=+ מבחן חדש'); await p.fill('#exClass', 'יא5');
  await file('input[type=file]', 'rubric.docx', 'מחוון.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  await p.click('text=Claude, תקרא את המחוון');
  await p.waitForSelector('text=כך Claude הבין את המחוון', { timeout: 30000 });
  await p.click('text=הכל נכון, אפשר להתחיל');
  await p.waitForSelector('text=מבחנים סרוקים');
  await p.evaluate(async () => { const dt = new DataTransfer(); for (const n of ['תלמיד1.pdf', 'תלמיד2.pdf']) { const b = await (await fetch('s1.pdf')).blob(); dt.items.add(new File([b], n, { type: 'application/pdf' })); } const i = document.querySelector('input[type=file]'); i.files = dt.files; i.dispatchEvent(new Event('change')); });
  await p.waitForSelector('text=✓ הועלו 2 מבחנים', { timeout: 240000 });
  await p.click('text=בדיקת 2 מבחנים ראשונים');
  await p.waitForFunction(() => !window.__R.running && window.__calls.filter(c => c.kind === 'grade').length >= 4, null, { timeout: 120000 });
  const calls = await p.evaluate(() => window.__calls.filter(c => c.kind === 'grade').map(c => ({ images: c.images, pages: [...new Set([...c.prompt.matchAll(/image \d+: \d+×\d+ px, page (\d+)/g)].map(m => +m[1]))], soFar: /<so_far>/.test(c.prompt) })));
  console.log('grade calls', JSON.stringify(calls));
  is('question 2 on 5 pages: every page sent to grading', [...new Set(calls.flatMap(c => c.pages))].sort(), [1, 2, 3, 4, 5]);
  is('no call over 4 images', calls.every(c => c.images <= 4), true);
  is('each paper: two calls, the second gets the result so far', calls.map(c => c.soFar), [false, true, false, true]);
  await b.close();
  console.log(bad ? `\n${bad} problem(s)` : '\nno problems found'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
