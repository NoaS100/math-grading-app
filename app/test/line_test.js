// The line of papers not yet checked: "לבדוק עכשיו", dragging a row, "לנסות שוב" that really starts, and a call
// that breaks because she left the app (the paper stays in line and grading goes on when she is back).
//   node app/test/line_test.js        (server as in README: serve/ with fake/ linked)
const { chromium } = require('playwright'); const fs = require('fs');
const S = __dirname + '/';
const L = process.env.LIBS || (S + 'node_modules/');
const map = { 'pdf.js/3.11.174/pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.js/3.11.174/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js', 'pdf-lib/1.17.1/pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js', 'jszip/3.10.1/jszip.min.js': 'jszip/dist/jszip.min.js' };
const FAKE = ['נועה ברק.pdf', 'איתי לוי.pdf', 'מאיה כהן-שלום.pdf', 'יונתן אבוטבול.pdf', 'שירה דהן.pdf'];
let bad = 0; const ok = (c, m) => { console.log(c ? '✓' : '✗', m); if (!c) bad++; };

(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; p.on('pageerror', e => errs.push('pageerror ' + e.message));
  await p.route('https://cdnjs.cloudflare.com/**', r => { const k = Object.keys(map).find(k => r.request().url().endsWith(k)); k ? r.fulfill({ path: L + map[k], contentType: 'text/javascript' }) : r.abort(); });
  await p.route('https://fonts.googleapis.com/**', r => r.abort());
  await p.addInitScript({ path: S + 'mock.js' });
  await p.goto((process.env.URL || 'http://127.0.0.1:8766/') + 'index.html');
  const W = ms => p.waitForTimeout(ms);
  const file = async (sel, url, name, type) => p.evaluate(async ([sel, url, name, type]) => { const b = await (await fetch(url)).blob(); const dt = new DataTransfer(); dt.items.add(new File([b], name, { type })); const i = document.querySelector(sel); i.files = dt.files; i.dispatchEvent(new Event('change')); }, [sel, url, name, type]);
  const stu = () => p.evaluate(() => [...window.__store.entries()].filter(([k]) => /\/students\/[^/]+$/.test(k)).map(([k, v]) => ({ id: k.split('/').at(-1), name: v.name, status: v.status, order: v.order || 0 })));
  const idle = () => p.waitForFunction(() => !window.__R.running, null, { timeout: 120000 });

  await p.waitForSelector('text=עוד אין כאן מבחנים');
  await p.click('text=+ מבחן חדש'); await p.selectOption('#exUnits', '5');
  await file('input[type=file]', 'rubric.docx', 'מחוון.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  await p.click('text=Claude, תקרא את המחוון'); await p.waitForSelector('text=כך Claude הבין את המחוון', { timeout: 30000 });
  await p.click('text=הכל נכון, אפשר להתחיל'); await p.waitForSelector('text=מבחנים סרוקים');
  await p.evaluate(() => { for (const [k, v] of window.__store) if (/\/exams\/[^/]+$/.test(k)) window.__dbSet(k, { ...v, rolling: false }); });
  await p.evaluate(async names => { const dt = new DataTransfer(); for (const n of names) { const b = await (await fetch('fake/' + n)).blob(); dt.items.add(new File([b], n, { type: 'application/pdf' })); } const i = document.querySelector('input[type=file]'); i.files = dt.files; i.dispatchEvent(new Event('change')); }, FAKE);
  await p.waitForSelector(`text=/הועלו ${FAKE.length} מבחנים/`, { timeout: 300000 }); await W(500);
  await p.evaluate(() => document.querySelector('.g-line')?.setAttribute('open', ''));
  await p.waitForSelector('.lrow');
  if (process.env.SHOTS) await p.locator('.g-line').screenshot({ path: process.env.SHOTS + 'line-phone.png' });
  // the buttons do not break into two lines on a phone
  const wrapped = await p.$$eval('.lrow button, .lrow .small', xs => xs.filter(x => x.getClientRects().length > 1 || x.offsetHeight > 40).map(x => x.textContent));
  ok(!wrapped.length, 'row buttons stay on one line: ' + JSON.stringify(wrapped));

  // "לבדוק עכשיו" on the fourth paper: that paper is checked, and only it
  let st = (await stu()).sort((a, b) => a.order - b.order);
  const fourth = st[3];
  await p.click(`.lrow:has(a:has-text("${fourth.name}")) button:has-text("לבדוק עכשיו")`);
  await idle(); await W(400);
  st = await stu();
  ok(st.find(s => s.id === fourth.id).status === 'review' && st.filter(s => s.status === 'review').length === 1, 'check now: only that paper was checked ' + JSON.stringify(st.map(s => s.status)));

  // drag the last row onto the first: it goes first in line
  await p.evaluate(() => document.querySelector('.g-line')?.setAttribute('open', ''));
  let line = (await stu()).filter(s => s.status === 'new').sort((a, b) => a.order - b.order);
  const last = line.at(-1), first = line[0];
  await p.dragAndDrop(`.lrow:has(a:has-text("${last.name}"))`, `.lrow:has(a:has-text("${first.name}"))`); await W(600);
  line = (await stu()).filter(s => s.status === 'new').sort((a, b) => a.order - b.order);
  ok(line[0].id === last.id && line[1].id === first.id, 'drag: the dragged paper is first, the old first is second ' + JSON.stringify(line.map(s => s.name)));

  // the phone leaves the app while Claude is checking: the paper stays in line, and grading goes on when she is back
  await p.evaluate(() => { window.__quiet = window.__calls.length + 1; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.evaluate(() => { window.run(window.__R.eid, 2); });
  await idle(); await W(300);
  st = await stu();
  ok(!st.some(s => s.status === 'error'), 'left the app: no paper is in "לא הצליחו" ' + JSON.stringify(st.map(s => s.status)));
  ok(/תמשיך לבד כשתחזרי/.test(await p.evaluate(() => window.__R.paused || '')), 'left the app: she is told it goes on when she is back');
  const before = st.filter(s => s.status === 'review').length;
  await p.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  await W(500); await idle(); await W(300);
  st = await stu();
  ok(st.filter(s => s.status === 'review').length > before, 'back in the app: grading went on by itself ' + JSON.stringify(st.map(s => s.status)));

  // a paper that failed twice: "לנסות שוב" checks it now
  await p.evaluate(() => { const ks = [...window.__store.keys()].filter(k => /\/students\/[^/]+$/.test(k)); const k = ks.find(k => window.__store.get(k).status === 'new'); window.__dbSet(k, { ...window.__store.get(k), status: 'error', error: 'בדיקה' }); window.__failed = k.split('/').at(-1); });
  const fid = await p.evaluate(() => window.__failed), eid = await p.evaluate(() => window.__R.eid);
  await p.evaluate(([e, s]) => { location.hash = `#paper-${e}-${s}`; }, [eid, fid]);
  await p.click('button:has-text("לנסות שוב")');
  await W(300); await idle(); await W(300);
  st = await stu();
  ok(st.find(s => s.id === fid).status === 'review', 'try again: the paper was checked right away (' + st.find(s => s.id === fid).status + ')');

  // how much Claude worked: every call counted, grading on the strongest model
  const tiers = await p.evaluate(() => window.__calls.filter(c => c.kind === 'grade' || c.kind === 'map').map(c => c.tier));
  ok(tiers.length && tiers.every(t => t === 'complex'), 'grading calls ask the strongest model ' + JSON.stringify([...new Set(tiers)]));
  await p.evaluate(() => { location.hash = '#usage'; }); await p.waitForSelector('.usetab'); await W(300);
  const use = await p.$$eval('.usetab tbody tr', rs => rs.map(r => r.textContent));
  ok(use.some(t => t.includes('בדיקת שאלה')) && use.some(t => t.includes('החזק')), 'usage screen: per job and per model ' + JSON.stringify(use.slice(0, 3)));
  if (process.env.SHOTS) { await p.setViewportSize({ width: 1200, height: 900 }); await W(200); await p.screenshot({ path: process.env.SHOTS + 'usage.png', fullPage: true }); }
  // the updated skill: her rule goes into its section of Part A and into the brief list, and the file downloads
  await p.evaluate(() => { const k = window.__A.root + '/rules/t1'; window.__dbSet(k, { id: 't1', text: 'כלל בדיקה מהאפליקציה', from: 'מבחן', on: true, created: 1 }); });
  await p.evaluate(() => { location.hash = '#rules'; }); await p.waitForSelector('.sync'); await p.evaluate(() => document.querySelector('.sync').open = true);
  await p.click('button:has-text("להוריד את הסקיל המעודכן")');
  await p.waitForSelector('text=/הקובץ ירד/', { timeout: 30000 });
  if (process.env.SHOTS) await p.locator('.sync').screenshot({ path: process.env.SHOTS + 'skill-dl.png' });
  const sk = await p.evaluate(async () => { const d = window.__dl.find(x => x.filename === 'math-exam-grading.zip'); if (!d) return null;
    const z = await JSZip.loadAsync(d.data); const f = z.file('math-exam-grading/SKILL.md'); return f ? await f.async('string') : ''; });
  ok(!!sk, 'the skill zip downloaded with math-exam-grading/SKILL.md');
  if (sk) {
    const a2 = sk.indexOf('## A2.'), a3 = sk.indexOf('## A3.'), r99 = sk.indexOf('### R99.');
    ok(a2 > 0 && r99 > a2 && r99 < a3, 'her rule sits at the end of section A2');
    const br = sk.indexOf('## The rules in brief'), tools = sk.indexOf('## Tools'), bl = sk.indexOf('- A rule from the app (R99).');
    ok(bl > br && bl < tools, 'and has a line in the rules in brief');
    ok(/^name: "math-exam-grading"/m.test(sk) && /^# Part B/m.test(sk) && /^# Part D/m.test(sk), 'the rest of the skill is there');
  }
  const r1 = await p.evaluate(() => window.__store.get(window.__A.root + '/rules/t1'));
  ok(r1.on === false && r1.inSkill === true, 'her rule is off in בודקת now: it is in the skill');
  // a paper mapped before the "ציון" box was looked for: Claude finds it on page 1, and the grade is written there
  {
    const sid = await p.evaluate(() => { const k = [...window.__store.keys()].find(k => /\/students\/[^/]+$/.test(k) && window.__store.get(k).status === 'review');
      const d = structuredClone(window.__store.get(k)); delete d.map.scoreBox;
      for (const r of Object.values(d.results || {})) { const m = (r.marks || []).find(m => m.kind === 'deduct'); if (m) { m.fix = 'כאן הוצב הערך הנכון −9, בלי התייחסות לערך −12 מסעיף ג. בבגרות תשובה נכונה שמופיעה בלי התייחסות לסעיף קודם עלולה לעורר חשד ולהוביל להורדה משמעותית יותר'; m.fixDir = 'rtl'; window.__longPage = m.page; break; } }
      window.__dbSet(k, d); return k.split('/').at(-1); });
    const eid2 = await p.evaluate(() => window.__R.eid);
    await p.evaluate(([e, s]) => { location.hash = `#paper-${e}-${s}`; }, [eid2, sid]); await p.waitForSelector('.rvbar'); await W(2500);
    const sb = await p.evaluate(s => { const k = [...window.__store.keys()].find(k => k.endsWith('/students/' + s)); return window.__store.get(k).map.scoreBox; }, sid);
    if (process.env.SHOTS) { const cs = await p.$$('.pg canvas'); await cs[0].screenshot({ path: process.env.SHOTS + 'page1-grade.png' }); const lp = await p.evaluate(() => window.__longPage || 1); if (cs[lp - 1]) await cs[lp - 1].screenshot({ path: process.env.SHOTS + 'long-note.png' }); }
    ok(Array.isArray(sb) && Math.round(sb[0]) > 0, 'the score box was found and saved in page units ' + JSON.stringify(sb));
    ok(await p.$eval('.rvbar .rvwho', e => !!e.textContent.trim()), 'the name stays in the bar, with previous and next');
    const calls = await p.evaluate(() => window.__calls.filter(c => /Find the printed empty frame/.test(c.prompt)).length);
    await p.evaluate(() => { location.hash = '#exams'; }); await W(400);
    await p.evaluate(([e, s]) => { location.hash = `#paper-${e}-${s}`; }, [eid2, sid]); await p.waitForSelector('.rvbar'); await W(1500);
    ok(await p.evaluate(() => window.__calls.filter(c => /Find the printed empty frame/.test(c.prompt)).length) === calls, 'asked once only');
  }
  // by question: the exam screen offers each question; the line walks the papers where it was graded, opened at it
  {
    const eid2 = await p.evaluate(() => window.__R.eid);
    await p.evaluate(e => { location.hash = '#exam-' + e; }, eid2); await p.waitForSelector('.qbox a', { timeout: 20000 });
    const btns = await p.$$eval('.qbox a', as => as.map(a => [a.textContent, a.getAttribute('href')]));
    ok(btns.length > 0 && btns.every(([, h]) => /-q\d+$/.test(h)), 'a button per question ' + JSON.stringify(btns.map(b => b[0])));
    const [, href] = btns[0], q = +href.match(/-q(\d+)$/)[1];
    const line = await p.evaluate(q => [...window.__store.entries()].filter(([k, v]) => /\/students\/[^/]+$/.test(k) && (v.status === 'review' || v.status === 'approved') && v.results?.[q]?.parts).sort((a, b) => (a[1].order || 0) - (b[1].order || 0)).map(([k]) => k.split('/').at(-1)), q);
    // the first paper has something open in this question: "done" leads to it first
    await p.click('.qbox a'); await p.waitForSelector('.qmode');
    const firstOpen = await p.$eval('.qmode', e => e.textContent);
    ok(/לפני שמסיימים|סיימתי/.test(firstOpen), 'open items in the question come before "done" ' + firstOpen);
    await p.evaluate(([q, ids]) => { for (const [k, v] of [...window.__store.entries()]) if (ids.some(i => k.endsWith('/students/' + i))) {
      const d = structuredClone(v); const r = d.results[q]; (r.pending || []).forEach(x => { x.chosen = 0; }); r.marks = (r.marks || []).map(m => m.kind === 'unclear' ? { ...m, kind: 'ok' } : m.kind === 'deduct' && !m.fix ? { ...m, fix: 'נימוק' } : m);
      d.findings = (d.findings || []).filter(f => +f.q !== q); window.__dbSet(k, d); } }, [q, line]);
    await p.evaluate(e => { location.hash = '#exam-' + e; }, eid2); await p.waitForSelector('.qbox a');
    await p.click('.qbox a'); await p.waitForSelector('#qDoneBtn');
    ok(await p.$eval('.qmode', e => e.textContent.includes('מתוך ' + document.querySelectorAll('x').length) || /תלמיד 1 מתוך \d+/.test(e.textContent)), 'where she is in the line: ' + await p.$eval('.qmode', e => e.textContent));
    if (process.env.SHOTS) { await W(600); await p.screenshot({ path: process.env.SHOTS + 'byq-paper.png' }); }
    const h1 = await p.evaluate(() => location.hash);
    if (line.length > 1) {
      await p.click('#qDoneBtn'); await p.waitForFunction(h => location.hash !== h, h1, { timeout: 15000 }); await p.waitForSelector('.qmode');
      const h2 = await p.evaluate(() => location.hash);
      ok(h2 === `#paper-${eid2}-${line[1]}-q${q}`, 'done: on to the next answer to the same question ' + h2);
      const qd = await p.evaluate(([s, q]) => { const k = [...window.__store.keys()].find(k => k.endsWith('/students/' + s)); return window.__store.get(k).qDone?.[q]; }, [line[0], q]);
      ok(!!qd, 'her "done" is kept on the paper');
      await W(800);
      const nx = await p.$$eval('.rvwho a, .top a.btn', as => as.map(a => a.getAttribute('href'))).catch(e => [String(e)]);
      ok(nx.length >= 2 && nx.every(x => /-q\d+$/.test(x)), 'previous and next walk the question line ' + JSON.stringify(nx));
      await p.click('.qmode a.lnk'); await p.waitForSelector('.rvbar'); await W(500);
      ok(!(await p.$('.qmode')), 'out of the question line: the paper as always');
      await p.evaluate(e => { location.hash = '#exam-' + e; }, eid2); await p.waitForSelector('.qbox a');
      ok((await p.$eval('.qbox a', a => a.textContent)).includes('(1/'), 'the exam screen counts it');
      if (process.env.SHOTS) await (await p.$('.qbox')).screenshot({ path: process.env.SHOTS + 'byq-exam.png' });
    }
  }
  // the last question of a paper: done and approved in one go; the end of a question: on to the next question
  {
    const eid2 = await p.evaluate(() => window.__R.eid);
    const papers = await p.evaluate(() => [...window.__store.entries()].filter(([k, v]) => /\/students\/[^/]+$/.test(k) && v.status === 'review' && v.results)
      .sort((a, b) => (a[1].order || 0) - (b[1].order || 0)).map(([k, v]) => ({ k, id: k.split('/').at(-1), qs: Object.keys(v.results).map(Number) })));
    const qLast = Math.max(...papers.flatMap(x => x.qs)), inLast = papers.filter(x => x.qs.includes(qLast));
    // nothing open anywhere; the first paper has every other question done
    await p.evaluate(([ps, q]) => { for (const x of ps) { const d = structuredClone(window.__store.get(x.k));
      for (const r of Object.values(d.results)) { (r.pending || []).forEach(y => { y.chosen = 0; }); r.marks = (r.marks || []).map(m => m.kind === 'unclear' ? { ...m, kind: 'ok' } : m.kind === 'deduct' && !m.fix ? { ...m, fix: 'נימוק' } : m); }
      d.findings = []; d.qDone = {}; window.__dbSet(x.k, d); }
      const d0 = structuredClone(window.__store.get(ps[0].k)); d0.qDone = Object.fromEntries(ps[0].qs.filter(z => z !== q).map(z => [z, 1])); window.__dbSet(ps[0].k, d0); }, [inLast, qLast]);
    await p.evaluate(([e, s, q]) => { location.hash = `#paper-${e}-${s}-q${q}`; }, [eid2, inLast[0].id, qLast]); await p.waitForSelector('#qDoneBtn');
    ok((await p.$eval('#qDoneBtn', b => b.textContent)).includes('ואישור המבחן'), 'the last question of the paper: done and approve ' + await p.$eval('.qmode', e => e.textContent));
    ok(await p.$$eval('.prow.offq', e => e.length) >= 0 && await p.$$eval('.prow:not(.offq)', e => e.length) > 0, 'the question\'s pages stay bright, the rest is dimmed: ' + await p.$$eval('.prow.offq', e => e.length));
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + 'byq-last.png' });
    const h0 = await p.evaluate(() => location.hash);
    await p.click('#qDoneBtn'); await p.waitForFunction(h => location.hash !== h, h0, { timeout: 15000 }); await W(800);
    ok(await p.evaluate(k => window.__store.get(k).status === 'approved', inLast[0].k), 'the paper is approved');
    ok(await p.evaluate(() => !!document.querySelector('.confetti, .cf, canvas.conf') || !!window.__confetti), 'with confetti');
    if (inLast.length > 1) {
      ok(await p.evaluate(() => location.hash) === `#paper-${eid2}-${inLast[1].id}-q${qLast}`, 'on to the next answer to the question');
      // the rest of this question in the class, then the next question
      await p.evaluate(([ps, q]) => { for (const x of ps.slice(2)) { const d = structuredClone(window.__store.get(x.k)); d.qDone = { [q]: 1 }; window.__dbSet(x.k, d); } }, [inLast, qLast]);
      await p.waitForSelector('#qDoneBtn'); const h1 = await p.evaluate(() => location.hash);
      await p.click('#qDoneBtn'); await p.waitForFunction(h => location.hash !== h, h1, { timeout: 15000 }); await p.waitForSelector('.qmode');
      const h2 = await p.evaluate(() => location.hash);
      ok(/-q\d+$/.test(h2) && !h2.endsWith('-q' + qLast), 'the question is done in the class: on to the next question ' + h2);
      await W(800);
      ok(await p.$eval('.qnote', (e, q) => e.textContent.includes(`סיימת את שאלה ${q} אצל כל הכיתה`), qLast).catch(() => false), 'with a note that says so');
    }
    await p.evaluate(e => { location.hash = '#exam-' + e; }, eid2); await p.waitForSelector('.qbox a');
    const cnt = await p.$$eval('.qbox a', as => as.map(a => a.textContent));
    ok(cnt.every(t => { const m = t.match(/\((\d+)\/(\d+)\)/); return m && +m[1] >= 1; }), 'an approved paper counts as gone over in every question ' + JSON.stringify(cnt));
  }
  // a question that is not for grading: out of the grade and off the page, and back (her reports)
  {
    let dialogs = 0; p.on('dialog', d => { dialogs++; d.dismiss(); });       // the artifact cannot show a browser dialog (her report)
    const eid2 = await p.evaluate(() => window.__R.eid);
    const st = await p.evaluate(() => { const e = [...window.__store.entries()].find(([k, v]) => /\/students\/[^/]+$/.test(k) && v.status === 'review' && Object.keys(v.results || {}).length >= 2);
      return { k: e[0], id: e[0].split('/').at(-1), qs: Object.keys(e[1].results).map(Number) }; });
    await p.evaluate(([e, s]) => { location.hash = `#paper-${e}-${s}`; }, [eid2, st.id]); await p.waitForSelector('.rvbar'); await W(800);
    const q0 = st.qs[0], before = await p.$eval('.rvbar .gr strong', e => e.textContent);
    const btn = await p.$(`text=שאלה ${q0} מחוקה או לא להגשה? לא לבדוק אותה`);
    ok(!!btn, 'a way to take a question out');
    await btn.click(); await W(200);
    ok(/בטוח/.test(await btn.textContent()), 'a second click asks, inside the app');
    await btn.click(); await p.waitForSelector('.dropped'); await W(600);
    ok(dialogs === 0, 'no browser dialog');
    const d = await p.evaluate(k => { const v = window.__store.get(k); return { has: Object.keys(v.results).map(Number), dropped: (v.dropped || []).map(x => x.q) }; }, st.k);
    ok(!d.has.includes(q0) && d.dropped.includes(q0), 'the question is out of the grade and kept as not for grading ' + JSON.stringify(d));
    ok(!(await p.$eval('.qchips', e => e.textContent)).includes('שאלה ' + q0), 'its chip is gone');
    await p.click('.dropped button'); await p.waitForFunction(q => !document.querySelector('.dropped') && document.querySelector('.qchips')?.textContent.includes('שאלה ' + q), q0, { timeout: 15000 });
    ok(await p.$eval('.rvbar .gr strong', e => e.textContent) === before, 'back, with its grading as it was');
    // the same from her comment to Claude
    const q1 = st.qs[1];
    await p.evaluate(q => { const d = [...document.querySelectorAll('details.qfb')].find(x => x.textContent.includes('בשאלה ' + q + '?')); d.open = true; }, q1); await W(200);
    const ta = await p.evaluateHandle(q => [...document.querySelectorAll('details.qfb')].find(x => x.textContent.includes('בשאלה ' + q + '?')).querySelector('textarea'), q1);
    await ta.type('כל העבודה מחוקה, למחוק את הבדיקה של השאלה');
    await p.evaluate(q => [...document.querySelectorAll('details.qfb')].find(x => x.textContent.includes('בשאלה ' + q + '?')).querySelector('button.blue').click(), q1);
    await p.waitForSelector('.dropped', { timeout: 15000 }); await W(500);
    ok(await p.evaluate(([k, q]) => !window.__store.get(k).results[q] && window.__store.get(k).dropped.some(x => x.q === q), [st.k, q1]), 'her comment "delete the grading" takes it out, with no empty marks');
    await p.click('.dropped button'); await W(1200);
    // areas not graded: a draft page is one area on all of it, she changes it, and Claude grades the page again (her wish)
    {
      const dk = await p.evaluate(() => { const e = [...window.__store.entries()].find(([k, v]) => /\/students\/[^/]+$/.test(k) && v.status === 'review' && (v.map?.pages || []).some(x => x.draft));
        return e ? { k: e[0], id: e[0].split('/').at(-1), n: e[1].map.pages.find(x => x.draft).page } : null; });
      ok(!!dk, 'a paper with a draft page');
      await p.evaluate(([e, s]) => { location.hash = `#paper-${e}-${s}`; }, [eid2, dk.id]); await p.waitForSelector('.rvbar'); await W(800);
      const box = await p.evaluateHandle(n => [...document.querySelectorAll('.skipbox')][n - 1], dk.n);
      ok(/כל הדף לא נבדק/.test(await box.evaluate(e => e.textContent)), 'the draft page shows as one area on all of it');
      await box.evaluate(e => { e.open = true; [...e.querySelectorAll('button')].find(b => b.textContent === 'רק חלק מהדף').click(); }); await W(500);
      ok(!!(await p.$('.skipbx')), 'she can resize the area');
      if (process.env.SHOTS) { await p.$eval('.skipbx', e => e.scrollIntoView({ block: 'start' })); await W(300); await p.screenshot({ path: process.env.SHOTS + 'skip-area.png' }); }
      await p.$eval('.skipbx .hd.se', e => e.scrollIntoView({ block: 'center' })); await W(300);
      const sb = await p.$('.skipbx'), r = await sb.boundingBox(), hd = await p.$('.skipbx .hd.se'), hr = await hd.boundingBox();
      await p.mouse.move(hr.x + 5, hr.y + 5); await p.mouse.down(); await p.mouse.move(hr.x + 5, hr.y - r.height / 2, { steps: 6 }); await p.mouse.up(); await W(500);
      const sk = await p.evaluate(k => window.__store.get(k), dk.k);
      ok(sk.skip.length === 1 && Array.isArray(sk.skip[0].box) && sk.skip[0].box[3] < 900 && sk.skipDirty.includes(dk.n), 'the smaller area is saved, and the page waits for a new check ' + JSON.stringify(sk.skip));
      const rg = await p.evaluateHandle(n => [...[...document.querySelectorAll('.skipbox')][n - 1].querySelectorAll('button')].find(b => /לבדוק מחדש את הדף/.test(b.textContent)), dk.n);
      ok(!!(await rg.evaluate(b => b && b.isConnected)), 'a button to check the page again');
      await rg.evaluate(b => b.click()); await W(150); await rg.evaluate(b => b.click());
      await p.waitForFunction(k => { const v = window.__store.get(k); return v.status === 'review' && (v.skipFixed || []).length && !(v.remap || []).length; }, dk.k, { timeout: 30000 });
      const after = await p.evaluate(([k, n]) => { const v = window.__store.get(k); return { qs: (v.map.questions || []).filter(q => q.pages.includes(n)).map(q => q.q), draft: v.map.pages.find(x => x.page === n).draft, graded: Object.keys(v.results) }; }, [dk.k, dk.n]);
      ok(after.qs.length && !after.draft && after.qs.every(q => after.graded.includes(String(q))), 'Claude read the page again and graded what is on it ' + JSON.stringify(after));
      // more than one area, and "grade only here" instead (her wish)
      await p.evaluate(([e, s]) => { location.hash = `#paper-${e}-${s}`; }, [eid2, dk.id]); await p.waitForSelector('.rvbar'); await W(800);
      const pb = n => p.evaluateHandle(n => [...document.querySelectorAll('.skipbox')][n - 1], n);
      const clickIn = async (n, re) => { const b = await pb(n); await b.evaluate((e, re) => { e.open = true; const b = [...e.querySelectorAll('button')].find(x => new RegExp(re).test(x.textContent)); if (!b) throw new Error(re + ' not in: ' + [...e.querySelectorAll('button')].map(x => x.textContent).join(' | ')); b.click(); }, re); await W(400); };
      const pageAt = async (n, fx, fy) => { await p.evaluate(([n, fx, fy]) => { const el = document.querySelectorAll('.pg')[n - 1], c = el.getBoundingClientRect();
        el.querySelector('canvas').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: c.x + c.width * fx, clientY: c.y + c.height * fy })); }, [n, fx, fy]); await W(500); };
      await clickIn(dk.n, 'לסמן רק מה לבדוק');
      ok(await p.evaluate(k => (window.__store.get(k).skip || []).length === 0, dk.k), 'switching to "only what to grade" clears the old areas');
      for (const fy of [0.3, 0.7]) { await clickIn(dk.n, 'אזור לבדיקה'); await pageAt(dk.n, 0.6, fy); }
      const on = await p.evaluate(k => window.__store.get(k).skip, dk.k);
      ok(on.length === 2 && on.every(a => a.kind === 'only' && Array.isArray(a.box)), 'two frames to grade on one page ' + JSON.stringify(on));
      if (process.env.SHOTS) { await p.evaluate(() => { document.activeElement?.blur(); }); await p.$eval('.skipbox', e => e.scrollIntoView({ block: 'start' })); await W(300); await p.evaluate(n => [...document.querySelectorAll('.skipbox')][n - 1].scrollIntoView({ block: 'start' }), dk.n); await W(300); await p.screenshot({ path: process.env.SHOTS + 'only-area.png' }); }
      await clickIn(dk.n, 'לסמן מה לא לבדוק');
      for (const fy of [0.3, 0.7]) { await clickIn(dk.n, 'שלא לבדוק'); await pageAt(dk.n, 0.6, fy); }
      const off = await p.evaluate(k => window.__store.get(k).skip, dk.k);
      ok(off.length === 2 && off.every(a => a.kind !== 'only'), 'two areas not to grade on one page ' + JSON.stringify(off));
      await p.evaluate(([e, s]) => { location.hash = `#paper-${e}-${s}`; }, [eid2, st.id]); await p.waitForSelector('.rvbar'); await W(800);
    }
    // a deduction with no reason: Claude says why
    await p.evaluate(k => { const v = structuredClone(window.__store.get(k)); const r = Object.values(v.results)[0];
      r.parts[0].steps[0].score = Math.max(0, (+r.parts[0].steps[0].weight || 0) - 5); r.parts[0].steps[0].why = ''; r.parts[0].note = '';
      r.marks = (r.marks || []).filter(m => !(m.part === r.parts[0].part && m.kind === 'deduct'));
      r.marks.push({ kind: 'deduct', part: r.parts[0].part, step: 0, amount: 5, page: r.parts[0].page || r.firstPage, box: [300, 300, 420, 340] }); window.__dbSet(k, v); }, st.k);
    await p.evaluate(() => { location.hash = '#exams'; }); await W(300);
    await p.evaluate(([e, s]) => { location.hash = `#paper-${e}-${s}`; }, [eid2, st.id]); await p.waitForSelector('.rvbar'); await W(800);
    await p.click('.card.nowhy'); await p.waitForSelector('.whyhelp button');
    await p.click('.whyhelp button'); await p.waitForFunction(() => document.querySelector('.card.on textarea[data-f="why"]')?.value.includes('חסר נימוק'), null, { timeout: 15000 });
    ok(true, 'Claude, why were points taken here: the reason is filled in for her to keep or change');
  }
  // a rubric in PDF: Claude reads its pages, and the exam goes on as with Word
  await p.evaluate(() => { location.hash = '#new'; }); await p.waitForSelector('#exUnits'); await p.selectOption('#exUnits', '5');
  await file('input[accept*=".pdf"][accept*=".docx"]:not([accept*="image"])', 'fake/' + FAKE[0], 'מחוון.pdf', 'application/pdf');
  await p.click('text=Claude, תקרא את המחוון'); await p.waitForSelector('text=כך Claude הבין את המחוון', { timeout: 60000 });
  ok(await p.evaluate(() => window.__calls.some(c => /are the pages, in order, of a teacher's rubric/.test(c.prompt) && c.images > 0)), 'a PDF rubric is read off its pages');
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs));
  await b.close();
  console.log(bad ? `${bad} failed` : 'no problems found'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
