// Acts like a teacher on the review screen, over many fake papers, and checks after every action
// that the grade on screen, the saved data and the marks agree. Collects problems instead of stopping.
//   python3 -I app/test/make_fake_exams.py private/fake    (fake papers, invented names)
//   node app/test/review_test.js                          (server as in README: serve/ with fake/ linked)
const { chromium } = require('playwright'); const fs = require('fs');
const S = __dirname + '/';
const L = process.env.LIBS || (S + 'node_modules/');  // pdfjs-dist@3.11.174, pdf-lib@1.17.1, jszip@3.10.1
const map = { 'pdf.js/3.11.174/pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.js/3.11.174/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js', 'pdf-lib/1.17.1/pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js', 'jszip/3.10.1/jszip.min.js': 'jszip/dist/jszip.min.js', 'html2canvas/1.4.1/html2canvas.min.js': 'html2canvas/dist/html2canvas.min.js' };
const OUT = process.env.OUT || (S + '../../private/out/review/'); fs.mkdirSync(OUT, { recursive: true });
const FAKE = ['נועה ברק.pdf', 'איתי לוי.pdf', 'מאיה כהן-שלום.pdf', 'יונתן אבוטבול.pdf', 'שירה דהן.pdf', 'עומר פרץ.pdf', 'ליה_מזרחי (2).pdf', 'אדם רוזן.pdf'];
const problems = [], seen = new Set();
const bad = (where, what) => { const k = where.split(' ·')[0] + '|' + what; if (seen.has(k)) return; seen.add(k); problems.push(`${where}: ${what}`); console.log('  ✗', where, '·', what); };
const step = m => console.log('▶', m);
// ONLY=<regex>: run the setup, then only the sections whose title matches (e.g. ONLY='score|names'). The rest show as skipped.
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY, 'i') : null;
const sec = t => { const on = !ONLY || ONLY.test(t); console.log(on ? '▶' : '·', t + (on ? '' : ' (skipped)')); return on; };
const rnd = (() => { let x = 7; return n => { x = (x * 1103515245 + 12345) % 2147483648; return x % n; }; })();

(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = []; p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|rate_limited/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', d => { errs.push('dialog opened: ' + d.message()); d.dismiss(); });
  await p.route('https://cdnjs.cloudflare.com/**', r => { const k = Object.keys(map).find(k => r.request().url().endsWith(k)); k ? r.fulfill({ path: L + map[k], contentType: 'text/javascript' }) : r.abort(); });
  await p.route('https://fonts.googleapis.com/**', r => r.abort());
  await p.addInitScript({ path: S + 'mock.js' });
  await p.goto((process.env.URL || 'http://127.0.0.1:8766/') + 'index.html');
  const W = ms => p.waitForTimeout(ms);
  const file = async (sel, url, name, type) => p.evaluate(async ([sel, url, name, type]) => { const b = await (await fetch(url)).blob(); const dt = new DataTransfer(); dt.items.add(new File([b], name, { type })); const i = document.querySelector(sel); i.files = dt.files; i.dispatchEvent(new Event('change')); }, [sel, url, name, type]);
  const errCheck = where => { while (errs.length) bad(where, errs.shift()); };

  step('set up an exam of 8 fake papers, graded with varied answers');
  await p.waitForSelector('text=עוד אין כאן מבחנים');
  await p.click('text=+ מבחן חדש'); await p.selectOption('#exUnits', '5');
  await file('input[type=file]', 'rubric.docx', 'מחוון.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  await p.click('text=Claude, תקרא את המחוון'); await p.waitForSelector('text=כך Claude הבין את המחוון', { timeout: 30000 });
  // the weighting of this exam, set by her: מתכונת of 4 questions (question 2 is worth 40), and an exam-only track of 3
  {
    const tr = '.tracks .tr';
    await p.fill(`${tr} >> nth=0 >> input >> nth=0`, 'מתכונת');
    await p.fill(`${tr} >> nth=0 >> input[type=number]`, '4'); await p.press(`${tr} >> nth=0 >> input[type=number]`, 'Tab');
    await p.click(`${tr} >> nth=0 >> text=ניקוד לפי שאלה`);
    const qin = `${tr} >> nth=0 >> .pts input`;
    const nq = await p.$$eval('.tracks .tr:first-child .pts input', x => x.length);
    for (let i = 0; i < nq; i++) await p.fill(`${qin} >> nth=${i}`, i === 0 ? '40' : '20');
    await p.click('text=+ עוד מסלול');
    await p.fill(`${tr} >> nth=1 >> input >> nth=0`, 'מבחן בלבד');
    if (process.env.SHOTS) await p.locator('.tracks').screenshot({ path: process.env.SHOTS + 'tracks.png' });
  }
  await p.click('text=הכל נכון, אפשר להתחיל'); await p.waitForSelector('text=מבחנים סרוקים');
  {
    const sc = await p.evaluate(() => { const k = [...window.__store.keys()].find(k => /\/exams\/[^/]+$/.test(k)); return JSON.parse(JSON.stringify(window.__store.get(k).scheme || null)); });
    const t = sc?.tracks || [];
    if (!(t.length === 2 && t[0].name === 'מתכונת' && t[0].n === 4 && t[0].pts && +t[0].pts[2] === 40 && t[1].name === 'מבחן בלבד' && t[1].n === 3 && !t[1].pts && sc.def === t[0].id)) bad('setup', 'weighting not saved as set: ' + JSON.stringify(sc));
    else console.log('weighting saved:', JSON.stringify(sc));
  }
  await p.evaluate(async names => { const dt = new DataTransfer(); for (const n of names) { const b = await (await fetch('fake/' + n)).blob(); dt.items.add(new File([b], n, { type: 'application/pdf' })); } const i = document.querySelector('input[type=file]'); i.files = dt.files; i.dispatchEvent(new Event('change')); }, FAKE);
  await p.waitForSelector('text=/הועלו 8 מבחנים/', { timeout: 300000 });
  await p.evaluate(() => { window.__vary = true; });
  await p.click('text=בדיקת 2 מבחנים ראשונים'); await p.waitForFunction(() => !window.__R.running, null, { timeout: 120000 }); await W(400);
  await p.click('button:has-text("בדיקת כל השאר")'); await p.waitForFunction(() => !window.__R.running && !document.querySelector('.stu.s-new, .stu.s-run'), null, { timeout: 300000 }); await W(500);
  const ids = await p.evaluate(() => { const ks = [...window.__store.keys()].filter(k => /\/students\/[^/]+$/.test(k)); const eid = ks[0].split('/').at(-3); return { eid, sids: ks.map(k => k.split('/').at(-1)) }; });
  console.log('papers:', await p.$$eval('.stu', x => x.map(e => e.innerText.replace(/\s+/g, ' ')).join(' | ')));
  errCheck('setup');

  // ---------- helpers that read the truth: the saved paper and the screen
  const saved = sid => p.evaluate(([e, s]) => { const d = window.__store.get([...window.__store.keys()].find(k => k.endsWith(`/exams/${e}/students/${s}`))); return d && JSON.parse(JSON.stringify(d)); }, [ids.eid, sid]);
  const exDoc = () => p.evaluate(e => JSON.parse(JSON.stringify(window.__store.get([...window.__store.keys()].find(k => k.endsWith('/exams/' + e))))), ids.eid);
  async function check(where, sid) {
    await W(650);       // the page saves half a second after a change
    const st = await saved(sid), ex = await exDoc();
    const out = await p.evaluate(([st, ex]) => {
      const G = window.Grader, issues = [];
      const g = G.grade(st.results, st, ex);
      const shown = document.querySelector('.rvbar .gr strong')?.textContent;
      if (String(g.round ?? '?') !== shown) issues.push(`grade on screen ${shown}, saved data gives ${g.round}`);
      for (const r of Object.values(st.results || {})) {
        if (!r?.parts) continue;
        for (const pt of r.parts) for (const s of pt.steps) if (!(s.score >= 0 && s.score <= s.weight)) issues.push(`q${r.q} ${pt.part} step "${s.name}" score ${s.score} of ${s.weight}`);
        const chip = [...document.querySelectorAll('.rvbar .qchip')].find(c => c.textContent.includes('שאלה ' + r.q + ''))?.querySelector('b')?.textContent;
        if (chip && chip !== G.fmt(G.score(r).pct) + '%') issues.push(`q${r.q} chip shows ${chip}, data ${G.fmt(G.score(r).pct)}%`);
        for (const m of r.marks || []) {
          if (m.kind === 'deduct' && !(m.amount >= 0)) issues.push(`q${r.q} deduction with amount ${m.amount}`);
          if (Array.isArray(m.box) && (m.box[2] <= m.box[0] || m.box[3] <= m.box[1])) issues.push(`q${r.q} mark with an empty box ${m.box}`);
          if (Array.isArray(m.box) && (m.box[0] < -40 || m.box[1] < -40 || m.box[2] > 1060 || m.box[3] > 1700)) issues.push(`q${r.q} mark box off the page ${m.box.map(Math.round)}`);
          if (!m.page) issues.push(`q${r.q} ${m.kind} mark with no page (it is not drawn anywhere)`);
        }
      }
      // every mark has a line in the panel beside its page
      document.querySelectorAll('.prow').forEach((row, i) => {
        const want = Object.values(st.results || {}).flatMap(r => (r?.marks || []).filter(m => m.page === i + 1)).length;
        const got = row.querySelectorAll('.ppanel .card:not(.pnote)').length;
        if (want !== got) issues.push(`page ${i + 1}: ${want} marks saved, ${got} in the panel`);
        const notes = Object.values(st.results || {}).flatMap(r => (r?.pageNotes || []).filter(x => x.page === i + 1)).length;
        const ncards = row.querySelectorAll('.ppanel .card.pnote').length;
        if (notes !== ncards) issues.push(`page ${i + 1}: ${notes} margin notes saved, ${ncards} in the panel`);
      });
      if (document.documentElement.scrollWidth > innerWidth + 2) issues.push(`page wider than the window (${document.documentElement.scrollWidth} > ${innerWidth})`);
      return { issues, grade: g.round };
    }, [st, ex]);
    out.issues.forEach(i => bad(where, i));
    errCheck(where);
    return { st, grade: out.grade };
  }
  // a handle keeps its element, and with it the whole screen it was on, alive: let go of them all before the next paper
  const held = [];
  for (const k of ['$', 'waitForSelector']) { const f = p[k].bind(p); p[k] = async (...a) => { const el = await f(...a); if (el) held.push(el); return el; }; }
  const letGo = async () => { for (const el of held.splice(0)) await el.dispose().catch(() => {}); };
  const open = async sid => { await letGo(); await p.evaluate(h => { location.hash = h; }, `paper-${ids.eid}-${sid}`); await p.waitForSelector('.rvbar', { timeout: 20000 }); await W(500); };
  const keys = kind => p.$$eval('.pg .hit', (bs, kind) => bs.filter(b => !kind || (b.getAttribute('aria-label') || '').startsWith(kind)).map(b => b.dataset.key), kind);
  const sel = async key => { await p.$eval(`.hit[data-key="${key}"]`, e => e.scrollIntoView({ block: 'center' })); await p.click(`.hit[data-key="${key}"]`, { force: true }); await p.waitForSelector('.card.on .ed', { timeout: 3000 }).catch(() => {}); };
  const undoBtn = '.tools button:has-text("↶")';
  const undoAll = async () => { for (let k = 0; k < 80 && await p.$eval(undoBtn, b => !b.disabled).catch(() => false); k++) { await p.click(undoBtn); await W(60); } };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const drag = async (sel_, dx, dy) => { const bb = await (await p.$(sel_)).boundingBox(); await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + bb.width / 2 + dx, bb.y + bb.height / 2 + dy, { steps: 8 }); await p.mouse.up(); await W(250); };

  if (sec('every paper: edits, undo, decisions')) for (const [k, sid] of ids.sids.entries()) {
    const name = (await saved(sid)).name, tag = `${name}`;
    const stu0 = await saved(sid);
    if (stu0.status !== 'review') { step(`${name}: status ${stu0.status}, skipping the edits`); continue; }
    step(`paper ${k + 1}/${ids.sids.length}: ${name} (${stu0.pages.length} pages)`);
    await open(sid); await p.screenshot({ path: OUT + `p${k + 1}-open.png` });
    const { st: start } = await check(tag + ' · open', sid);

    // 1. deductions: every amount, then none, then undo back
    for (const key of (await keys('הורדה')).slice(0, 2)) {
      await sel(key);
      if (!await p.$('.card.on .chip')) { bad(tag, `clicking deduction ${key} did not open its editor`); continue; }
      const n = await p.$$eval('.card.on .chip', c => c.length);
      for (const j of [rnd(n), rnd(n), n - 1, 0]) { await p.click(`.card.on .chip >> nth=${j}`); await W(80); }
      await check(tag + ' · amounts', sid);
      // what the teacher sees: the mark says −X%; does the step really lose X%?
      const x = await p.evaluate(k => { const b = document.querySelector('.card.on .chip.on'); return b?.textContent; }, key);
      // other step
      const opts = await p.$$eval('.card.on select option', o => o.map(x => x.value));
      if (opts.length > 1) { await p.selectOption('.card.on select', opts[rnd(opts.length)]); await check(tag + ' · other step', sid); }
    }
    await undoAll(); { const { st } = await check(tag + ' · undo all', sid); if (!same(st.results, start.results)) bad(tag, 'after undoing everything the paper is not as it was'); }

    // 2. the deduction you see on the page matches the points lost
    {
      const st = await saved(sid);
      for (const r of Object.values(st.results)) for (const pt of r.parts || []) pt.steps.forEach((s, j) => {
        const ded = (r.marks || []).filter(m => m.kind === 'deduct' && m.part === pt.part && (m.step ?? 0) === j).reduce((a, m) => a + (+m.amount || 0), 0);
        if (ded > s.weight + 0.01) bad(tag, `q${r.q} ${pt.part}: deductions on step "${s.name}" add up to ${ded}%, more than it is worth (${s.weight}%)`);
      });
      for (const r of Object.values(st.results)) for (const m of r.marks || []) {
        if (m.kind === 'deduct' && !r.parts.some(pt => pt.part === m.part)) bad(tag, `q${r.q}: a −${m.amount}% mark on part "${m.part}", which the question does not have`);
        if (m.kind === 'deduct' && r.parts.some(pt => pt.part === m.part) && !r.parts.find(pt => pt.part === m.part).steps[m.step ?? 0]) bad(tag, `q${r.q}: a −${m.amount}% mark on step ${m.step} of ${m.part}, which does not exist`);
      }
    }

    // 3. the text beside the mark and the explanation: plain, Hebrew, empty, long, markup
    const any = (await keys())[0];
    for (const key of [(await keys('הורדה'))[0] || any, (await keys('הערה'))[0]].filter(Boolean)) {
      await sel(key);
      const I = '.card.on .ed > input';
      if (!await p.$(I)) continue;
      for (const t of ['x = 3', 'חסר נימוק', '', '<img src=x onerror=alert(1)>', 'a'.repeat(260), '  ']) { await p.fill(I, t); await p.press(I, 'Tab'); await W(60); }
      await p.fill(I, 'x = −2'); await p.press(I, 'Tab'); await W(100);
      const foc = await p.evaluate(() => document.activeElement?.tagName + (document.activeElement?.closest('.card.on') ? ' in the card' : ''));
      if (foc !== 'TEXTAREA in the card') bad(tag, `after typing the text beside the mark and pressing Tab, the focus went to ${foc}, not to the explanation box`);
      const why = await p.$('.card.on .ed > textarea');
      if (why) { await why.fill('ההסבר החדש לתלמיד'); await why.press('Tab'); }
      // Backspace and Delete while typing must not delete the mark
      const before = (await keys()).length;
      await W(100); if (await p.$(I)) { await p.click(I); await p.keyboard.press('Backspace'); await p.keyboard.press('Delete'); }
      await W(200); if ((await keys()).length !== before) bad(tag, 'Backspace while typing in the text box deleted the mark');
      await check(tag + ' · texts', sid);
      const sv = await saved(sid); const [q, i] = key.split(':');
      // the text is saved as she types, so the Backspace above took the 2 off
      if (sv.results[q]?.marks?.[i]?.fix !== 'x = −' && sv.results[q]?.marks?.[i]?.kind !== 'ok') bad(tag, `the text beside the mark was not saved (got "${sv.results[q]?.marks?.[i]?.fix}")`);
    }

    // 4. move: drag the mark, drag the box, every corner, then far off the page
    const mk = (await keys('הורדה'))[0] || (await keys('הערה'))[0];
    if (mk) {
      await sel(mk); const [q, i] = mk.split(':');
      const box = async () => (await saved(sid)).results[q].marks[i].box;
      const b0 = await box();
      if (await p.$('.bx')) {
        await drag('.bx', 40, 25); const b1 = await box(); await W(500);
        if (same(b0, await box())) bad(tag, 'dragging the selected box did not move it');
        for (const c of ['nw', 'ne', 'sw', 'se']) if (await p.$('.bx .hd.' + c)) await drag('.bx .hd.' + c, c.includes('e') ? 30 : -30, c.includes('s') ? 20 : -20);
        if (await p.$('.bx .hd.se')) await drag('.bx .hd.se', -900, -900);    // shrink past nothing
        await check(tag + ' · resize', sid);
        if (await p.$('.bx')) await drag('.bx', -3000, -3000);                 // off the page
        await check(tag + ' · move off the page', sid);
      } else bad(tag, `selected mark ${mk} has no box to move`);
      await undoAll(); const { st } = await check(tag + ' · undo moves', sid); if (!same(st.results, start.results)) bad(tag, 'after undoing the moves the paper is not as it was');
    }

    // 5. delete: button, Delete key, Backspace key; undo each
    for (const how of ['button', 'Delete', 'Backspace']) {
      const ks = await keys(); if (!ks.length) break;
      const key = ks[rnd(ks.length)]; await sel(key); const n0 = ks.length;
      if (how === 'button') await p.click('.card.on >> text=מחיקת הסימון'); else { await p.$eval('.card.on .chead', e => e.focus()); await p.keyboard.press(how); }
      await W(200); const n1 = (await keys()).length;
      if (n1 !== n0 - 1) bad(tag, `deleting with ${how}: ${n0} marks → ${n1}`);
      await check(tag + ' · delete ' + how, sid);
      await p.click(undoBtn); await W(200); if ((await keys()).length !== n0) bad(tag, `undo after delete with ${how} did not bring the mark back`);
    }
    await check(tag + ' · after deletes', sid);

    // 6. add a deduction: margin, on the page, set the amount, on a page that has no question, Esc
    {
      const pgs = await p.$$('.pg');
      await p.click('.tools >> text=+ הוספת הורדה'); await p.keyboard.press('Escape'); await W(100);
      if (await p.$('.pg.adding')) bad(tag, 'Esc did not leave add mode');
      for (const [n, fx, fy, what] of [[0, 0.03, 0.5, 'margin'], [0, 0.5, 0.4, 'page'], [pgs.length - 1, 0.6, 0.8, 'last page']]) {
        const pg = pgs[n]; await pg.scrollIntoViewIfNeeded(); const bb = await pg.boundingBox();
        const before = (await keys()).length;
        await p.click('.tools >> text=+ הוספת הורדה'); await p.mouse.click(bb.x + bb.width * fx, bb.y + Math.min(bb.height * fy, 900)); await W(250);
        const after = (await keys()).length;
        if (what === 'margin' && after !== before) bad(tag, 'a click on the margin added a mark');
        if (what !== 'margin' && after !== before + 1) bad(tag, `add on the ${what}: marks ${before} → ${after}`);
        if (what === 'page' && after === before + 1) {
          const g0 = (await check(tag + ' · added', sid)).grade;
          if (!await p.$('.card.on .chip')) { bad(tag, 'after adding, the new mark is not open for choosing the amount'); continue; }
          await p.click('.card.on .chip >> text=−5%').catch(() => p.click('.card.on .chip >> nth=2')); const g1 = (await check(tag + ' · added −5', sid)).grade;
          if (g0 != null && g1 === g0) bad(tag, 'added a −5% deduction and the grade did not change (the step was already at 0?) — nothing tells the teacher');
        }
        if (await p.$('.pg.adding')) await p.keyboard.press('Escape');
      }
      await undoAll(); await check(tag + ' · undo adds', sid);
    }

    // 7. decisions: choose, change the choice, approve only when all are decided
    {
      const pend = await p.$$('.pend:not(.find)');
      const approve = () => p.$eval('.rvbar .btn:not(.sec)', b => ({ dis: b.disabled, t: b.textContent })).catch(() => null);
      if (pend.length) {
        const a0 = await approve();
        if (a0 && !/^עוד /.test(a0.t)) bad(tag, `with a decision open the button says "${a0.t}"`);
        if (a0 && !a0.dis) {   // it leads to the next decision, and does not approve
          await p.click('.rvbar .btn:not(.sec)'); await W(900);
          if (await p.$('.rvbar .ok')) bad(tag, 'the paper was approved with a decision open');
          if (!(await p.$('.pend.blink'))) bad(tag, 'the button did not lead to the open decision');
        }
        for (let j = 0; j < 8 && await p.$('.pend:not(.find):not(.done) .opts .opt'); j++) { await p.click('.pend:not(.find):not(.done) .opts .opt >> nth=0'); await W(150); }
        await check(tag + ' · decided', sid);
        if (await p.$('.donerow .lnk')) { await p.click('.donerow .lnk >> nth=0'); await W(100); if ((await p.$$('.pend:not(.find) .opts .opt')).length > 1) { await p.click('.pend:not(.find) .opts .opt >> nth=1'); await W(150); } }
        await check(tag + ' · changed a decision', sid);
        const a1 = await approve(); if (a1?.dis) bad(tag, `all decisions made and approve is still disabled ("${a1.t}")`);
      }
    }

    // 8. how the paper counts: every track of the exam, an accommodation (also 2 questions), then back
    {
      if (await p.$('.rvbar .trkmini')) { await p.click('.rvbar .trkmini'); await W(150); }   // folded into one link unless she must choose
      const n = await p.$$eval('.rvbar .trk button.opt', b => b.length);
      for (let o = 0; o < n; o++) { if (await p.$(".rvbar .trkmini")) { await p.click(".rvbar .trkmini"); await W(150); } await p.click(`.rvbar .trk button.opt >> nth=${o}`); await W(100); await check(tag + ' · track ' + o, sid); }
      if (await p.$('.rvbar .trk input[type=number]')) {
        await p.fill('.rvbar .trk input[type=number]', '2'); await p.press('.rvbar .trk input[type=number]', 'Tab'); await W(100);
        const st = await saved(sid); await W(600); const st2 = await saved(sid);
        if (!(st2.track === 'acc' && st2.acc?.n === 2)) bad(tag, `accommodation of 2 not saved: ${JSON.stringify({ track: st2.track, acc: st2.acc })}`);
        await check(tag + ' · accommodation', sid);
        if (process.env.SHOTS && sid === ids.sids[0]) await p.locator('.rvbar').screenshot({ path: process.env.SHOTS + 'bar-acc.png' });
        await p.click('.rvbar .trk .linkbtn'); await W(100);
        if ((await saved(sid)).track === 'acc') { await W(600); if ((await saved(sid)).track === 'acc') bad(tag, 'accommodation not cancelled'); }
      } else bad(tag, 'no accommodation field after choosing הקלה');
      await check(tag + ' · tracks', sid);
    }

    // 9. a burst of random actions, then undo everything
    {
      const acts = ['chip', 'select', 'delete', 'undo', 'drag', 'fix', 'pick', 'track'];
      for (let j = 0; j < 40; j++) {
        const a = acts[rnd(acts.length)], ks = await keys();
        try {
          if (a === 'pick' && ks.length) await sel(ks[rnd(ks.length)]);
          else if (a === 'chip' && await p.$('.card.on .chip')) await p.click(`.card.on .chip >> nth=${rnd(await p.$$eval('.card.on .chip', c => c.length))}`);
          else if (a === 'select' && await p.$('.card.on select')) { const o = await p.$$eval('.card.on select option', o => o.map(x => x.value)); await p.selectOption('.card.on select', o[rnd(o.length)]); }
          else if (a === 'delete' && await p.$('.card.on')) await p.click('.card.on >> text=מחיקת הסימון');
          else if (a === 'undo' && await p.$eval(undoBtn, b => !b.disabled)) await p.click(undoBtn);
          else if (a === 'drag' && await p.$('.bx')) await drag('.bx', rnd(80) - 40, rnd(80) - 40);
          else if (a === 'fix' && await p.$('.card.on .ed > input')) { await p.fill('.card.on .ed > input', 'y = ' + j); await p.press('.card.on .ed > input', 'Tab'); }
          else if (a === 'track' && await p.$('.rvbar .trkmini')) await p.click('.rvbar .trkmini');
          else if (a === 'track') await p.click(`.rvbar .trk button >> nth=${rnd(await p.$$eval('.rvbar .trk button', b => b.length))}`);
        } catch (e) { bad(tag, `random action ${a} failed: ${e.message.split('\n')[0]}`); }
        await W(40);
        if (j % 10 === 9) await check(tag + ' · random ' + (j + 1), sid);
      }
      const mid = await check(tag + ' · random done', sid);
      // leave and come back: what is on screen must be what was saved
      await p.evaluate(h => { location.hash = h; }, 'exam-' + ids.eid); await W(400); await open(sid);
      const back = await check(tag + ' · reopened', sid);
      if (back.grade !== mid.grade) bad(tag, `grade ${mid.grade} before leaving, ${back.grade} after coming back`);
    }

    // 10. a change, then leaving at once (before the half-second save)
    {
      const ks = await keys('הורדה');
      if (ks.length) {
        await sel(ks[0]); await p.click('.card.on .chip >> nth=0');
        await p.evaluate(h => { location.hash = h; }, 'exam-' + ids.eid); await W(800);
        const sv = await saved(sid), [q, i] = ks[0].split(':');
        if (+sv.results[q].marks[i]?.amount !== 1) bad(tag, `a change made just before leaving the page was lost (amount ${sv.results[q].marks[i]?.amount})`);
        await open(sid);
      }
    }
    await p.screenshot({ path: OUT + `p${k + 1}-after.png` });
    if (k === 2) break;   // the long per-paper run covers the first 3 papers; the rest only open and check
  }

  if (sec('every paper opens, with every mark in its panel')) for (const [k, sid] of ids.sids.entries()) { const st = await saved(sid); if (st.status !== 'review' && st.status !== 'approved') { bad(st.name, `status ${st.status}: ${st.error || ''}`); continue; } await open(sid); await check(st.name + ' · open', sid); await p.screenshot({ path: OUT + `all-${k + 1}.png` }); }

  step('the new tools: points of a step by hand, unclear handwriting, putting back what Claude changed, a decision in her own words');
  const done_ = new Set();
  for (const sid of ids.sids) {
    const st0 = await saved(sid); if (st0.status !== 'review') continue;
    await open(sid); const tag = st0.name;
    // points of a step, typed in
    if (!done_.has('steps') && await p.$('details.steps')) {
      await p.click('details.steps >> nth=0 >> summary'); await W(150);
      const I = 'details.steps[open] .snum input';
      if (await p.$(I)) {
        const g0 = (await check(tag + ' · steps open', sid)).grade;
        await (await p.$('details.steps[open]')).screenshot({ path: OUT + 'tool-steps.png' });
        await p.fill(I, '0'); await p.press(I, 'Tab'); const g1 = (await check(tag + ' · step to 0', sid)).grade;
        await p.fill(I, '999'); await p.press(I, 'Tab'); const g2 = (await check(tag + ' · step to 999', sid)).grade;
        const v = await p.inputValue(I).catch(() => '?');
        console.log(`  step points: grade ${g0} → 0 gives ${g1} → 999 gives ${g2} (box shows ${v})`);
        if (+v > 100) bad(tag, `typing 999 in a step left ${v} in the box`);
        if (!await p.$('details.steps[open]')) bad(tag, 'the step points list closed after a change');
        await undoAll(); const { st } = await check(tag + ' · undo steps', sid); if (!same(st.results, st0.results)) bad(tag, 'undo after changing step points did not bring the paper back');
        done_.add('steps');
      }
    }
    // the student's way through each part, for a paper graded before it existed
    if (!done_.has('path') && await p.$('details.spath')) {
      await p.click('details.spath >> nth=0 >> summary'); await W(150);
      const B = 'details.spath[open] button:has-text("לתאר את דרך הפתרון")';
      if (await p.$(B)) {
        const g0 = (await check(tag + ' · path open', sid)).grade;
        await p.click(B); await p.waitForSelector('details.spath[open] .spart', { timeout: 15000 }).catch(() => {});
        await W(800);
        const n = await p.$$eval('details.spath[open] .spart', els => els.length);
        const { st, grade } = await check(tag + ' · path described', sid);
        const got = Object.values(st.results || {}).flatMap(r => (r?.parts || []).filter(x => x.path)).length;
        console.log(`  solution path: ${n} parts shown, ${got} saved`);
        if (!n || !got) bad(tag, `the solution path was not shown (${n}) or not saved (${got})`);
        if (grade !== g0) bad(tag, `describing the solution path changed the grade ${g0} → ${grade}`);
        await (await p.$('details.spath[open]')).screenshot({ path: OUT + 'tool-path.png' });
        done_.add('path');
      }
    }
    // unclear handwriting that Claude read right
    const uk = await keys('כתב לא ברור');
    if (!done_.has('unclear') && uk.length) {
      await sel(uk[0]); const g0 = (await check(tag + ' · unclear open', sid)).grade, n0 = (await keys()).length;
      const b_ = '.card.on button:has-text("קרא נכון"), .card.on button:has-text("להסיר את הסימון")';
      await (await p.$('.card.on')).screenshot({ path: OUT + 'tool-unclear.png' }).catch(() => {});
      if (!await p.$(b_)) bad(tag, 'an unclear mark has no button for "Claude read it right"');
      else { await p.click(b_); const g1 = (await check(tag + ' · unclear removed', sid)).grade; if ((await keys()).length !== n0 - 1) bad(tag, 'the unclear mark was not removed'); if (g1 !== g0) bad(tag, `removing an unclear mark changed the grade ${g0} → ${g1}`); }
      await undoAll(); done_.add('unclear');
    }
    // a comment on a whole question, then "put it back"
    if (!done_.has('putback') && await p.$('details.qfb')) {
      await p.click('details.qfb >> nth=0 >> summary'); await p.fill('details.qfb[open] textarea', 'בסעיף א לא נותנים ניקוד');
      await W(700); const before = (await saved(sid)).results;
      await p.click('details.qfb[open] button:has-text("שליחה ל־Claude")'); await p.waitForSelector('.answer', { timeout: 15000 }).catch(() => bad(tag, 'no answer from Claude shown'));
      const g1 = (await check(tag + ' · after Claude', sid)).grade;
      console.log('  answer box:', (await p.textContent('.answer').catch(() => '')).replace(/\s+/g, ' ').slice(0, 160));
      await (await p.$('.answer')).screenshot({ path: OUT + 'tool-answer.png' }).catch(() => {});
      if (!await p.$('.answer button:has-text("להחזיר כמו שהיה")')) bad(tag, 'no way to put back what Claude changed');
      else { await p.click('.answer button:has-text("להחזיר כמו שהיה")'); const after = (await check(tag + ' · put back', sid)).st.results; if (!same(after, before)) { const d = []; const walk = (a, b, k) => { if (JSON.stringify(a) === JSON.stringify(b)) return; if (a && b && typeof a === 'object' && typeof b === 'object') { for (const x of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[x], b[x], k + '.' + x); } else d.push(`${k}: ${JSON.stringify(b)} → ${JSON.stringify(a)}`); }; walk(after, before, 'results'); bad(tag, 'after "put it back" the paper is not as it was before the comment: ' + d.slice(0, 4).join('; ')); } }
      done_.add('putback');
    }
    // a decision answered in her own words closes
    if (!done_.has('other') && await p.$('.pend:not(.find):not(.done) details.other')) {
      const n0 = (await p.$$('.pend:not(.find):not(.done)')).length;
      await p.click('.pend:not(.find):not(.done) details.other >> nth=0 >> summary'); await p.fill('.pend:not(.find):not(.done) details.other[open] textarea', 'הנימוק מלא, לא מורידים');
      await p.click('.pend:not(.find):not(.done) details.other[open] button:has-text("שליחה ל־Claude")'); await p.waitForSelector('.answer', { timeout: 15000 }).catch(() => {}); await W(400);
      const n1 = (await p.$$('.pend:not(.find):not(.done)')).length;
      if (n1 !== n0 - 1) bad(tag, `a decision answered in her own words is still waiting (${n0} open → ${n1})`);
      await check(tag + ' · decision in her words', sid); done_.add('other');
    }
  }
  for (const x of ['steps', 'path', 'unclear', 'putback', 'other']) if (!done_.has(x)) bad('new tools', `no paper to try "${x}" on`);

  if (sec('approve, next, cancel approval')) {
    const sid = ids.sids[3]; await open(sid);
    for (let j = 0; j < 8 && await p.$('.pend:not(.find):not(.done) .opts .opt'); j++) { await p.click('.pend:not(.find):not(.done) .opts .opt >> nth=0'); await W(120); }
    const A_ = '.rvbar .btn:not(.sec)'; const t = await p.textContent(A_);
    if (await p.isDisabled(A_)) bad('approve', `approve disabled: "${t}"`); else {
      await p.click(A_); await W(900); const h = await p.evaluate(() => location.hash);
      console.log('after approve went to', h);
      await open(sid); if (!await p.$('text=✓ אושר')) bad('approve', 'paper not shown as approved');
      await p.click('text=ביטול האישור'); await W(500); if ((await saved(sid)).status !== 'review') bad('approve', 'cancelling the approval did not save');
    }
  }

  if (sec('a problem report: her words, a picture of the screen, where she was')) {
    const tag = 'report';
    const before = await p.evaluate(() => [...window.__store.keys()].filter(k => k.startsWith('reports/')).length);
    await p.click('#bugBtn');
    await p.waitForSelector('dialog.repdlg[open]', { timeout: 40000 }).catch(() => bad(tag, 'the report window did not open'));
    if (await p.$('dialog.repdlg[open]')) {
      await p.waitForFunction(() => { const i = document.querySelector('.repshot img'); return i && i.complete && i.naturalWidth > 100; }, null, { timeout: 15000 }).catch(() => bad(tag, 'no screenshot shown in the report window'));
      if (process.env.SHOTS) await p.locator('dialog.repdlg').screenshot({ path: process.env.SHOTS + 'report.png' });
      if (await p.evaluate(() => document.activeElement?.id) !== 'repText') bad(tag, 'the text box does not have the focus');
      await p.click('dialog.repdlg button:has-text("שליחה")'); await W(200);
      if (!/כתבי/.test(await p.textContent('dialog.repdlg .msg'))) bad(tag, 'an empty report was not stopped with a message');
      await p.fill('#repText', 'בדיקה: הכפתור לא הגיב');
      await p.click('dialog.repdlg button:has-text("שליחה")');
      await p.waitForSelector('dialog.repdlg', { state: 'detached', timeout: 15000 }).catch(() => bad(tag, 'the window did not close after sending'));
      const r = await p.evaluate(() => { const k = [...window.__store.keys()].filter(k => k.startsWith('reports/')).pop(); const d = k && window.__store.get(k); return d && { ...d, blob: d.shot ? (window.__blobs.get(d.shot) || {}).size || 0 : 0, n: [...window.__store.keys()].filter(k => k.startsWith('reports/')).length }; });
      if (!r || r.n !== before + 1) bad(tag, 'no report saved');
      else {
        if (r.text !== 'בדיקה: הכפתור לא הגיב') bad(tag, 'the text was not saved as written: ' + r.text);
        if (!(r.blob > 5000)) bad(tag, 'the screenshot was not saved (' + r.blob + ' bytes)');
        if (!/^#paper-/.test(r.where)) bad(tag, 'the screen she was on is not recorded: ' + r.where);
        if (!Array.isArray(r.errors)) bad(tag, 'no error list');
        console.log('  report saved:', JSON.stringify({ where: r.where, shot: r.blob, errors: r.errors.length, screen: r.screen }));
      }
      // without the picture
      await p.click('#bugBtn'); await p.waitForSelector('dialog.repdlg[open]', { timeout: 40000 });
      await p.waitForSelector('#repShot', { timeout: 15000 }).catch(() => {});
      if (await p.$('#repShot')) await p.uncheck('#repShot');
      await p.fill('#repText', 'בלי צילום'); await p.click('dialog.repdlg button:has-text("שליחה")');
      await p.waitForSelector('dialog.repdlg', { state: 'detached', timeout: 15000 }).catch(() => bad(tag, 'the second window did not close'));
      const r2 = await p.evaluate(() => { const k = [...window.__store.keys()].filter(k => k.startsWith('reports/')).sort().pop(); return window.__store.get(k); });
      if (!r2 || r2.text !== 'בלי צילום' || r2.shot) bad(tag, 'a report without the picture still saved one: ' + JSON.stringify(r2 && { text: r2.text, shot: r2.shot }));
      // Esc closes without saving
      const n0 = await p.evaluate(() => [...window.__store.keys()].filter(k => k.startsWith('reports/')).length);
      await p.click('#bugBtn'); await p.waitForSelector('dialog.repdlg[open]', { timeout: 40000 }); await p.keyboard.press('Escape');
      await p.waitForSelector('dialog.repdlg', { state: 'detached', timeout: 5000 }).catch(() => bad(tag, 'Esc did not close the window'));
      if (await p.evaluate(() => [...window.__store.keys()].filter(k => k.startsWith('reports/')).length) !== n0) bad(tag, 'Esc saved a report');
    }
    errCheck(tag);
  }

  if (sec('her first reports: the top menu stays, her margin text follows her typing, also with no deduction')) {
    const tag = 'reports';
    await open(ids.sids[0]); await p.evaluate(() => window.scrollTo(0, 1600)); await W(300);
    const pos = await p.evaluate(() => ({ hd: document.querySelector('header').getBoundingClientRect(), bar: document.querySelector('.rvbar').getBoundingClientRect() }));
    if (Math.abs(pos.hd.top) > 1) bad(tag, 'the top menu scrolled away: top ' + pos.hd.top);
    if (Math.abs(pos.bar.top - pos.hd.bottom) > 2) bad(tag, `the paper's bar is not right under the menu: ${pos.bar.top} vs ${pos.hd.bottom}`);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + 'sticky.png' });
    const k = (await keys('הורדה'))[0];
    if (!k) bad(tag, 'no deduction mark to edit');
    else {
      await sel(k);
      const [q, i] = k.split(':').map(Number);
      await p.evaluate(() => document.querySelectorAll('.pg canvas').forEach(c => { c.dataset.old = 1; }));   // a redraw replaces the canvas
      await p.focus('.card.on textarea[data-f="why"]'); await p.keyboard.press('End'); await p.keyboard.type(' בדיקה חיה');
      await W(700);
      if (!await p.evaluate(() => document.activeElement?.dataset?.f === 'why')) bad(tag, 'typing lost the focus (the editor was rebuilt)');
      if (!await p.evaluate(() => [...document.querySelectorAll('.pg canvas')].some(c => !c.dataset.old))) bad(tag, 'the page did not redraw while she typed');
      await p.click('.card.on .chip:has-text("בלי הורדה")'); await W(800);
      const st = await saved(ids.sids[0]);
      const r = st.results[q], m = r.marks[i];
      const part = r.parts.find(x => x.part === m.part);
      const lines = await p.evaluate(([r, part]) => window.Grader.marginLines(r, part), [r, part]);
      if (!lines.some(l => l.endsWith('בדיקה חיה'))) bad(tag, 'with no deduction her text is not in the margin: ' + JSON.stringify(lines));
      // the text beside the mark: a formula, with the √ button
      await p.fill('.card.on input[data-f="fix"]', 'x = (1+5)/2'); await p.click('.card.on input[data-f="fix"]');
      await p.evaluate(() => { const i = document.querySelector('.card.on input[data-f="fix"]'); i.setSelectionRange(7, 7); });
      await p.click('.card.on .mathkeys button[aria-label="שורש"]'); await p.keyboard.type('5'); await p.keyboard.press('Tab'); await W(800);
      const fix = (await saved(ids.sids[0])).results[q].marks[i].fix;
      if (fix !== 'x = (1+√(5)5)/2') bad(tag, 'the √ button did not put √( ) at the cursor: ' + fix);
      if (process.env.SHOTS) { const pg = await p.$('.pg.on, .pg canvas'); await p.$eval(`.hit[data-key="${k}"]`, e => e.scrollIntoView({ block: 'center' })); await W(300); await p.screenshot({ path: process.env.SHOTS + 'mathfix.png' }); }
      for (let u = 0; u < 3; u++) { const ub = await p.$('button:has-text("↶ ביטול"):not([disabled])'); if (!ub) break; await ub.click(); await W(300); }
    }
    errCheck(tag);
  }

  if (sec('update notices: before an update and after it')) {
    const tag = 'update notice';
    await p.evaluate(() => window.__dbSet('notices/update', { state: 'soon', at: Date.now(), text: '' })); await W(300);
    const soon = await p.evaluate(() => { const b = document.querySelector('header .upnote'); return b && !b.hidden ? b.textContent : ''; });
    if (!/עדכון לבודקת בעוד כמה דקות/.test(soon)) bad(tag, 'the notice before an update did not show: ' + soon);
    const pos = await p.evaluate(() => ({ hd: document.querySelector('header').getBoundingClientRect().bottom, bar: document.querySelector('.rvbar')?.getBoundingClientRect().top }));
    if (pos.bar != null && pos.bar < pos.hd - 2) bad(tag, 'the notice pushes the menu over the paper bar');
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + 'update-soon.png', clip: { x: 0, y: 0, width: 1400, height: 220 } });
    await p.evaluate(() => window.__dbSet('notices/update', { state: 'done', at: Date.now(), text: 'נוסחאות ליד הסימון מוצגות כמו בוורד.' })); await W(300);
    const done = await p.evaluate(() => { const b = document.querySelector('header .upnote'); return b && !b.hidden ? b.textContent : ''; });
    if (!/בודקת עודכנה.*כמו בוורד/.test(done)) bad(tag, 'the notice after an update did not show: ' + done);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + 'update-done.png', clip: { x: 0, y: 0, width: 1400, height: 220 } });
    await p.click('header .upnote .lnk'); await W(200);
    if (await p.evaluate(() => !document.querySelector('header .upnote').hidden)) bad(tag, 'closing the notice did not hide it');
    await p.evaluate(() => window.__dbSet('notices/update', { state: 'done', at: Date.now() - 13 * 3600e3, text: 'ישן' })); await W(200);
    if (await p.evaluate(() => !document.querySelector('header .upnote').hidden)) bad(tag, 'an old notice still shows');
    errCheck(tag);
  }

  if (sec('students: a corrected name goes to the right student, two profiles of one student join, a new scan replaces the old')) {
    const tag = 'students';
    const people = () => p.evaluate(() => [...window.__store.entries()].filter(([k]) => /\/people\/[^/]+$/.test(k)).map(([, v]) => JSON.parse(JSON.stringify(v))));
    const [sa, sb, sc] = [ids.sids[5], ids.sids[6], ids.sids[1]];
    const b0 = await saved(sb), c0 = await saved(sc);
    const rename = async (sid, n) => { await open(sid); await p.fill('input.namein', n); await p.press('input.namein', 'Tab'); await W(900); return saved(sid); };
    // 1. the name of a student who is already in the list: the paper goes to that student
    let a1 = await rename(sa, b0.name);
    if (a1.pid !== b0.pid) bad(tag, `a paper renamed to "${b0.name}" did not go to that student (${a1.pid} vs ${b0.pid})`);
    if (!/כבר יש מבחן/.test(await p.textContent('#toast').catch(() => ''))) bad(tag, 'no warning that this student already has a paper in this exam');
    // 2. a name nobody has: a new student, and the other student keeps the name
    const a2 = await rename(sa, 'תלמיד בדיקה');
    const ps2 = await people();
    if (a2.pid === b0.pid || !ps2.some(x => x.id === a2.pid && x.name === 'תלמיד בדיקה')) bad(tag, 'a new name did not open a new student');
    if (ps2.find(x => x.id === b0.pid)?.name !== b0.name) bad(tag, 'renaming one paper renamed another student');
    // 3. a typo in a student with only this paper: the student is renamed, no new profile
    const a3 = await rename(sa, 'תלמיד בדיקה ב');
    const ps3 = await people();
    if (a3.pid !== a2.pid || ps3.find(x => x.id === a3.pid)?.name !== 'תלמיד בדיקה ב' || ps3.length !== ps2.length) bad(tag, 'fixing a typo did not just rename the student');
    // 4. on the profile: the name of another student → join them
    await p.evaluate(h => { location.hash = h; }, 'student-' + a3.pid); await W(900);
    await p.fill('input.namein', c0.name); await p.press('input.namein', 'Tab'); await W(700);
    if (!await p.$('button:has-text("לאחד לתלמיד אחד")')) bad(tag, 'renaming a profile to an existing name did not offer to join them');
    else {
      if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + 'join.png' });
      await p.click('button:has-text("לאחד לתלמיד אחד")'); await W(1200);
      const a4 = await saved(sa), ps4 = await people();
      if (a4.pid !== c0.pid || a4.name !== c0.name) bad(tag, 'after joining, the paper is not on the other profile');
      if (ps4.some(x => x.id === a3.pid)) bad(tag, 'after joining, the empty profile is still in the list');
      if (!(await p.evaluate(() => location.hash)).endsWith(c0.pid)) bad(tag, 'after joining, the screen is not the joined profile');
    }
    // 5. a new scan from the paper's own screen
    const b1 = await saved(sb);
    await open(sb);
    await p.click('details.more summary'); await W(200);
    const R_ = p.locator('details.more button.sec').first();   // its text changes to "בטוח? לחצי שוב" after the first click
    if (!/החלפת הסריקה/.test(await R_.textContent())) bad(tag, 'no button for a new scan');
    await R_.click(); await W(150);
    const [fc] = await Promise.all([p.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), R_.click()]);
    if (!fc) bad(tag, 'the new scan button did not open a file choice: ' + JSON.stringify(await p.$$eval('details.more button', bs => bs.map(b => [b.textContent, b.disabled, b.className]))) + ' open:' + await p.$$eval('details.more', d => d.map(x => x.open)));
    else {
      const file = OUT + 'rescan.pdf';   // Playwright here cannot hand over a file with Hebrew in its path
      fs.copyFileSync(require('path').join(__dirname, '../../private/fake/', FAKE[0]), file);
      await fc.setFiles(file);
      await p.waitForFunction(e => location.hash === '#exam-' + e, ids.eid, { timeout: 30000 }).catch(async () => bad(tag, 'a new scan did not finish: ' + await p.$$eval('details.more .small, details.more .msg', d => d.map(x => x.textContent).join(' | '))));
      await W(500);
      const b2 = await saved(sb);
      if (b2.id !== b1.id || b2.pid !== b1.pid || b2.name !== b1.name) bad(tag, 'a new scan changed the paper\'s student');
      if (b2.pages?.[0]?.asset === b1.pages?.[0]?.asset) bad(tag, 'a new scan did not change the pages');
      if (!b2.replaced) bad(tag, 'a new scan is not marked as replaced');
    }
    // 6. uploading a student who already has a paper: offer to replace it, and no second paper
    await p.evaluate(h => { location.hash = h; }, 'exam-' + ids.eid); await W(1200);
    const n0 = (await p.evaluate(e => [...window.__store.keys()].filter(k => k.includes(`/exams/${e}/students/`)).length, ids.eid));
    const c1 = await saved(sc);
    await p.evaluate(async n => { const dt = new DataTransfer(); const b = await (await fetch('fake/' + n)).blob(); dt.items.add(new File([b], n, { type: 'application/pdf' })); const i = document.querySelector('input[type=file]'); i.files = dt.files; i.dispatchEvent(new Event('change')); }, FAKE[1]);
    await W(1500);
    const rp = '.mrow .rpl input';
    if (!await p.$(rp) || !await p.isVisible(rp)) bad(tag, 'uploading a student who already has a paper did not offer to replace it');
    else {
      await p.check(rp);
      if (process.env.SHOTS) await p.locator('.match').screenshot({ path: process.env.SHOTS + 'replace.png' });
      await p.click('.match button:has-text("להעלות")'); await W(5000);
      const n1 = (await p.evaluate(e => [...window.__store.keys()].filter(k => k.includes(`/exams/${e}/students/`)).length, ids.eid));
      const c2 = await saved(sc);
      if (n1 !== n0) bad(tag, `replacing a scan made ${n1 - n0} more papers`);
      if (c2.pages?.[0]?.asset === c1.pages?.[0]?.asset || c2.pid !== c1.pid) bad(tag, 'the upload did not replace the old scan of the same student');
    }
    errCheck(tag);
  }

  if (sec('keyboard only: Tab to a mark, Enter opens it, Esc closes')) {
    await open(ids.sids[0]); await p.$eval('.pg .hit', e => e.focus()); await p.keyboard.press('Enter'); await W(200);
    if (!await p.$('.card.on .ed')) bad('keyboard', 'Enter on a focused mark did not open it');
    await p.keyboard.press('Escape'); await W(150); if (await p.$('.card.on .ed')) bad('keyboard', 'Esc did not close the open mark');
    const order = await p.evaluate(() => { const f = []; let e = document.querySelector('.pg .hit'); return document.querySelectorAll('.pg .hit').length; });
  }

  step('accessibility scan (axe-core) of the review screen, with a mark open, in both themes');
  if (fs.existsSync(L + 'axe-core/axe.min.js')) {
    for (const th of ['light', 'dark']) {
      await p.evaluate(t => { document.documentElement.dataset.mytheme = t; }, th);
      await open(ids.sids[0]); const ks = await keys('הורדה'); if (ks[0]) await sel(ks[0]);
      await p.addScriptTag({ path: L + 'axe-core/axe.min.js' });
      const r = await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => ({ id: v.id, n: v.nodes.length, help: v.help, ex: v.nodes.slice(0, 3).map(x => x.target.join(' ') + ' ' + (x.any[0]?.message || '')).join(' | ') })));
      r.forEach(v => bad('a11y ' + th, `${v.id} (${v.n}): ${v.help} — ${v.ex}`));
    }
  } else console.log('  (axe-core not installed: skipped)');

  if (sec('old rules on writing formulas: offered once on the home screen, turned off in one click')) {
    const tag = 'old math rules';
    await p.evaluate(() => { const r = window.__A.root;
      window.__dbSet(r + '/rules/zm1', { id: 'zm1', text: 'נוסחה ארוכה כותבים בשורה נפרדת בהערה, עם שבר כמו בוורד', on: true, created: 1 });
      window.__dbSet(r + '/rules/zm2', { id: 'zm2', text: 'בכתיב של אינטגרל לשים את הגבולות מעל ומתחת לסימן', on: true, created: 2 });
      window.__dbSet(r + '/rules/zm3', { id: 'zm3', text: 'על כתיבה לא נכונה של שבר בפתרון מורידים 5%', on: true, created: 3 });
      localStorage.removeItem('bodeket-mathrules2'); });
    await p.evaluate(() => { location.hash = 'exams'; }); await W(1200);
    const B = 'button:has-text("לכבות אותם")';
    if (!await p.$(B)) bad(tag, 'no offer to turn off the old formula rules');
    else {
      const shown = await p.$$eval('.box details label', ls => ls.length);
      if (shown !== 2) bad(tag, `the offer lists ${shown} rules, not the 2 on writing formulas`);
      if (process.env.SHOTS) await p.locator('.box:has(button:has-text("לכבות אותם"))').screenshot({ path: process.env.SHOTS + 'oldmath.png' });
      await p.click(B); await W(800);
      const on = await p.evaluate(() => ['zm1', 'zm2', 'zm3'].map(k => window.__store.get(window.__A.root + '/rules/' + k)?.on));
      if (JSON.stringify(on) !== '[false,false,true]') bad(tag, 'after the click the rules are ' + JSON.stringify(on) + ' (the deduction rule must stay on)');
      await p.evaluate(() => { location.hash = 'new'; }); await W(400); await p.evaluate(() => { location.hash = 'exams'; }); await W(1000);
      if (await p.$(B)) bad(tag, 'the offer came back after it was done');
    }
    errCheck(tag);
  }

  if (sec('her reports of 19.12: findings on an approved paper, a paper that is not his, a slow screen drawing over another')) {
    const tag = 'reports 19.12';
    // 1. a second look leaves a finding on a paper she already approved: the bar shows it and leads to it
    const sid = ids.sids[0]; const st0 = await saved(sid); const q = Object.keys(st0.results || {})[0];
    await p.evaluate(([e, s, q]) => { const k = [...window.__store.keys()].find(k => k.endsWith(`/exams/${e}/students/${s}`)); const d = structuredClone(window.__store.get(k));
      d.status = 'approved'; d.findings = [...(d.findings || []).filter(f => f.state !== 'open'), { id: 'zf1', source: 'reread', state: 'open', at: Date.now(), q: +q, part: d.results[q].parts[0].part, kind: 'check', what: 'בדיקה של ממצא אחרי אישור', why: '', sure: 'medium', change: null }];
      window.__dbSet(k, d); }, [ids.eid, sid, q]);
    await open(sid);
    const FB = '.rvbar button:has-text("Claude מצא")';
    if (!await p.$(FB)) bad(tag, 'an approved paper with an open finding shows nothing in the bar');
    else {
      if (process.env.SHOTS) await p.locator('.rvbar').screenshot({ path: process.env.SHOTS + 'found-approved.png' });
      await p.click(FB); await W(900);
      if (!await p.$('.pend:not(.done)')) bad(tag, 'the button did not lead to the finding');
      const keep = '.pend:not(.done) button:has-text("להשאיר"), .pend:not(.done) button:has-text("ראיתי, בסדר")';
      if (await p.$(keep)) { await p.click(keep + ' >> nth=0'); await W(700);
        if (await p.$(FB)) bad(tag, 'the bar still shows the finding after she decided it');
        if ((await saved(sid)).status !== 'approved') bad(tag, 'deciding a finding cancelled the approval'); }
      else bad(tag, 'no "leave as it was" button on the finding');
    }
    // 2. a quick switch from a slow screen: the screen she chose stays
    await p.evaluate(() => { location.hash = 'students'; }); await W(5); await p.evaluate(() => { location.hash = 'rules'; }); await W(2500);
    const h1 = await p.textContent('main h1').catch(() => '');
    if (!/הכללים שלי/.test(h1)) bad(tag, 'after going students → rules quickly the screen shows: ' + h1);
    // 3. on the profile: move a paper to another student, and delete one
    const sm = await saved(ids.sids[2]), other = await saved(ids.sids[3]);
    await p.evaluate(h => { location.hash = h; }, 'student-' + sm.pid); await W(1500);
    await p.click('details.more summary:has-text("זה לא המבחן שלו?") >> nth=0'); await W(200);
    await p.click('button:has-text("להעביר לתלמיד אחר") >> nth=0'); await W(500);
    await p.selectOption('.pfix select', other.pid); await p.click('.pfix button:has-text("להעביר")'); await W(1200);
    const mv = await saved(ids.sids[2]);
    if (mv.pid !== other.pid || mv.name !== other.name) bad(tag, 'moving a paper to another student did not move it');
    await p.evaluate(h => { location.hash = h; }, 'student-' + other.pid); await W(1500);
    const before = await p.evaluate(e => [...window.__store.keys()].filter(k => k.includes(`/exams/${e}/students/`)).length, ids.eid);
    await p.click('details.more summary:has-text("זה לא המבחן שלו?") >> nth=0'); await W(200);
    const D = p.locator('.pfix button.sec.mini').filter({ hasText: /מחיקת המבחן|בטוח/ }).first();
    await D.click(); await W(150); await D.click(); await W(1500);
    const after = await p.evaluate(e => [...window.__store.keys()].filter(k => k.includes(`/exams/${e}/students/`)).length, ids.eid);
    if (after !== before - 1) bad(tag, `deleting a paper from the profile left ${after} papers (was ${before})`);
    errCheck(tag);
  }

  if (sec('score changes and saving: a mark for every change, the history, points lost with no mark, changed after approval, findings kept, a cut-off call')) {
    const tag = 'score changes';
    const key = sid => p.evaluate(([e, s]) => [...window.__store.keys()].find(k => k.endsWith(`/exams/${e}/students/${s}`)), [ids.eid, sid]);
    const edit = (sid, f) => key(sid).then(k => p.evaluate(([k, f]) => { const d = structuredClone(window.__store.get(k)); (0, eval)('(' + f + ')')(d); window.__dbSet(k, d); }, [k, f.toString()]));
    const reopen = async sid => { await letGo(); await p.evaluate(() => { location.hash = 'exams'; }); await W(1500); await open(sid); };
    // a graded paper with a step worth at least 3 points (earlier sections changed some papers)
    let sid = null, pick = null;
    for (const id of ids.sids) {
      const s1 = await saved(id); if (s1?.status !== 'review' && s1?.status !== 'approved') continue;
      for (const [q, r] of Object.entries(s1.results || {})) for (const pt of r.parts || []) for (const [j, st] of pt.steps.entries()) if (!pick && +st.score >= 3) pick = { q: +q, part: pt.part, step: j, score: +st.score };
      if (pick) { sid = id; break; }
    }
    if (!pick) bad(tag, 'no step with points to test on');
    else {
      // 1. a second look that sets a step's score: fixing it leaves a mark with its reason, and the history says so
      if (process.env.DBG) console.log('DBG 4', Date.now() % 100000);
      await edit(sid, new Function('d', `d.status = 'review'; d.findings = [{ id: 'zs1', source: 'compare', state: 'open', at: Date.now(), q: ${pick.q}, part: ${JSON.stringify(pick.part)}, kind: 'consistency', what: 'הורדה כמו אצל כולם', why: 'סיבה לבדיקה', change: { type: 'score', step: ${pick.step}, score: ${pick.score - 3}, from: ${pick.score} } }];`));
      await reopen(sid);
      const FIX = '.pend.find:not(.lost) button:has-text("לתקן")';
      if (!await p.$(FIX)) bad(tag, 'the finding has no fix button');
      else {
        await p.click(FIX + ' >> nth=0'); await W(1400);
        const a = await saved(sid), r = a.results[pick.q];
        const m = (r.marks || []).find(m => m.fromCheck && m.part === pick.part && m.kind === 'deduct');
        if (!m || m.amount !== 3 || !Array.isArray(m.box) || !m.page) bad(tag, 'a score from the second look left no −3% mark on the page: ' + JSON.stringify(m));
        if (r.parts.find(x => x.part === pick.part).steps[pick.step].why !== 'סיבה לבדיקה') bad(tag, 'the reason did not reach the margin');
        if (!(a.log || []).some(e => /בדיקה חוזרת/.test(e.src) && e.parts.some(x => x.q === pick.q))) bad(tag, 'the history does not have the change: ' + JSON.stringify(a.log));
        await p.click('.hist summary'); await W(300);
        if (!/בדיקה חוזרת/.test(await p.textContent('.hist').catch(() => ''))) bad(tag, '"what changed" does not show the second look');
        if (await p.$('.pend.lost')) bad(tag, 'a fixed finding still shows as points with no mark');
      }
      // 2. points lost with no mark (as in her −7): found, shown, and a mark can be added
      if (process.env.DBG) console.log('DBG 5', Date.now() % 100000);
      // as the old app did it: a second look set the score, and no mark was added
      if (process.env.DBG) console.log('DBG 6', Date.now() % 100000);
      await edit(sid, new Function('d', `const st = d.results[${pick.q}].parts.find(x => x.part === ${JSON.stringify(pick.part)}).steps[${pick.step}]; st.score = Math.max(0, st.score - 2);
        d.findings = [...d.findings, { id: 'zs2', source: 'compare', state: 'fixed', at: Date.now(), q: ${pick.q}, part: ${JSON.stringify(pick.part)}, what: 'ישן', change: { type: 'score', step: ${pick.step}, score: 0, from: 2 } }];`));
      await reopen(sid);
      // now: the lost points get a mark by themselves (dashed, "added by itself"), with a reason, and the grade stays
      await W(800);
      { const r = (await saved(sid)).results[pick.q];
        const am = (r.marks || []).filter(m => m.auto && m.kind === 'deduct' && m.part === pick.part);
        if (!am.some(m => m.amount >= 2)) bad(tag, 'points lost with no mark got no mark by themselves: ' + JSON.stringify(am));
        if (!await p.$('.card.auto')) bad(tag, 'the added mark is not shown as added by itself');
        if (await p.$('.rvbar button:has-text("בלי הסבר")')) bad(tag, 'the added mark has no reason'); }
      // 3. the table and the bar show a paper changed after approval
      if (process.env.DBG) console.log('DBG 7', Date.now() % 100000);
      const g = await p.evaluate(() => +document.querySelector('.rvbar .gr strong').textContent);
      if (!(g >= 0)) bad(tag, 'the bar shows no grade: ' + await p.textContent('.rvbar .gr'));
      await edit(sid, new Function('d', `d.status = 'approved'; d.approvedGrade = ${g + 4};`));
      await reopen(sid);
      if (!/שונה אחרי האישור \(היה/.test(await p.textContent('.rvbar'))) bad(tag, 'the bar does not say the grade changed after approval');
      await p.evaluate(h => { location.hash = h; }, 'table-' + ids.eid); await W(1500);
      if (!/שונה אחרי האישור/.test(await p.textContent('.gtab').catch(() => ''))) bad(tag, 'the table does not say the grade changed after approval');
      // 4. a finding a background check adds while the paper is open stays when she decides another one
      if (process.env.DBG) console.log('DBG 8', Date.now() % 100000);
      await edit(sid, new Function('d', `d.status = 'review'; d.findings = [{ id: 'zk1', source: 'compare', state: 'open', at: 1, q: ${pick.q}, part: ${JSON.stringify(pick.part)}, kind: 'x', what: 'ראשון', why: '', change: null }];`));
      await reopen(sid);
      await edit(sid, new Function('d', `d.findings = [...d.findings, { id: 'zk2', source: 'reread', state: 'open', at: 2, q: ${pick.q}, part: ${JSON.stringify(pick.part)}, kind: 'x', what: 'שני', why: '', change: null }];`));
      await p.click('.pend.find:has-text("ראשון") button:has-text("ראיתי, בסדר")'); await W(1500);
      const fs_ = (await saved(sid)).findings.map(f => f.id + ':' + f.state).join(',');
      if (fs_ !== 'zk1:kept,zk2:open') bad(tag, 'findings after deciding one while another was added: ' + fs_);
    }
    // 5. the exam page in steps, with one list of what waits
    if (process.env.DBG) console.log('DBG 1', Date.now() % 100000);
    await p.evaluate(h => { location.hash = h; }, 'exam-' + ids.eid); await W(1500);
    if ((await p.$$eval('.xsteps li', l => l.length)) !== 5) bad(tag, 'the exam page has no 5 steps');
    if (!await p.$('.xsteps li.now')) bad(tag, 'no step is marked as now');
    if (await p.$eval('details.upfold', d => d.open)) bad(tag, 'the upload box is still open after the papers are in');
    if (!await p.$('.sgroup.g-mine')) bad(tag, 'no "waiting for you" group in the student list');
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + 'exam-steps.png' });
    // 6. a cut-off call to Claude during the second look: a pause that keeps what was done, not a failure
    if (process.env.DBG) console.log('DBG 2', Date.now() % 100000);
    await p.waitForFunction(() => !window.__R.running, null, { timeout: 120000 });   // rolling grading may be on its way
    const MORE = 'button:has-text("בדיקת כל השאר")';      // a paper scanned again in an earlier section waits to be graded
    if (await p.$(MORE)) { await p.click(MORE); await p.waitForFunction(() => !window.__R.running, null, { timeout: 120000 }); await W(800); }
    await p.evaluate(() => { window.__cut = window.__calls.length + 1; });
    const CMP = 'button:has-text("להשוות בין המבחנים")';
    await p.evaluate(() => document.querySelectorAll('details.recheck').forEach(d => { d.open = true; }));
    if (await p.$(CMP)) {
      await p.click(CMP); await p.waitForFunction(() => !window.__R.running, null, { timeout: 60000 }); await W(500);
      const t = await p.textContent('main');
      if (/לא הצליחה/.test(t)) bad(tag, 'a cut-off call shows as a failure');
      if (!/נקטע/.test(t)) bad(tag, 'a cut-off call is not explained');
      await p.waitForFunction(() => window.__R.running || !window.__R.timer, null, { timeout: 40000 }).catch(() => bad(tag, 'no retry after a cut-off call'));
      await p.waitForFunction(() => !window.__R.running, null, { timeout: 120000 }); await W(500);
      await p.evaluate(() => { window.__cut = 0; });
    } else bad(tag, 'no compare button on the exam page');
    // 7. a rule kept for one exam shows on the rules page
    if (process.env.DBG) console.log('DBG 3', Date.now() % 100000);
    await p.evaluate(e => { const k = [...window.__store.keys()].find(k => k.endsWith(`/exams/${e}`)); const d = structuredClone(window.__store.get(k)); d.notes = [...(d.notes || []), 'כלל בדיקה למבחן אחד']; window.__dbSet(k, d); }, ids.eid);
    await p.evaluate(() => { location.hash = 'rules'; }); await W(1800);
    if (!/כללים למבחן אחד[\s\S]*כלל בדיקה למבחן אחד/.test(await p.textContent('main'))) bad(tag, 'the rules page does not list rules for one exam');
    errCheck(tag);
  }

  if (sec('names: papers renamed before renaming moved them')) {
    const tag = 'old renames';
    const a = await saved(ids.sids[4]), b = await saved(ids.sids[5]);
    const people = () => p.evaluate(() => [...window.__store.entries()].filter(([k]) => /\/people\/[^/]+$/.test(k)).map(([, v]) => v));
    const ppl = await people(), pb = ppl.find(x => x.id === b.pid);
    // the old way: the paper got another student's name and stayed in its old profile
    await p.evaluate(([e, s, n]) => { const k = [...window.__store.keys()].find(k => k.endsWith(`/exams/${e}/students/${s}`)); const d = structuredClone(window.__store.get(k)); d.name = n; window.__dbSet(k, d); }, [ids.eid, a.sid || ids.sids[4], pb.name]);
    await p.evaluate(() => { location.hash = 'exams'; }); await W(300); await p.evaluate(() => { location.hash = 'students'; }); await W(2500);
    const a2 = await saved(ids.sids[4]);
    if (a2.pid !== b.pid) bad(tag, 'a paper renamed to another student did not move to that student');
    // a paper renamed to a new name, alone in its profile: the profile takes the name
    const c = await saved(ids.sids[6]);
    await p.evaluate(([e, s]) => { const k = [...window.__store.keys()].find(k => k.endsWith(`/exams/${e}/students/${s}`)); const d = structuredClone(window.__store.get(k)); d.name = 'שם מתוקן בבדיקה'; window.__dbSet(k, d); }, [ids.eid, ids.sids[6]]);
    await p.evaluate(() => { location.hash = 'exams'; }); await W(300); await p.evaluate(() => { location.hash = 'students'; }); await W(2500);
    const pc = (await people()).find(x => x.id === c.pid);
    if (pc?.name !== 'שם מתוקן בבדיקה') bad(tag, 'a profile with one paper did not take the paper\'s corrected name: ' + pc?.name);
    errCheck(tag);
  }

  if (sec('the bin: a deleted paper and exam come back; a paper moves to another exam; two windows')) {
    const tag = 'bin';
    const root = await p.evaluate(() => window.__A.root);
    const sid = ids.sids[ids.sids.length - 1], before = await saved(sid);
    const twice = async t => { const b = p.locator(`button:has-text("${t}")`).first(); await b.click(); await W(150); await p.locator('button:has-text("בטוח? לחצי שוב")').first().click(); };
    await open(sid); await p.click('summary:has-text("עוד אפשרויות")'); await twice('מחיקת המבחן הזה');
    await p.waitForSelector('.students', { timeout: 15000 }); await W(1500);
    if (await p.evaluate(([r, e, s]) => window.__store.has(`${r}/exams/${e}/students/${s}`), [root, ids.eid, sid])) bad(tag, 'the deleted paper is still in the exam');
    if (!await p.$('summary:has-text("שנמחקו")')) bad(tag, 'no bin on the exam page after deleting a paper');
    else {
      await p.click('summary:has-text("שנמחקו")'); await p.click('.binrow button:has-text("להחזיר")'); await W(1500);
      const back = await saved(sid);
      if (!back || back.status !== before.status || JSON.stringify(back.results) !== JSON.stringify(before.results)) bad(tag, 'the restored paper is not as it was');
      if (back?.trashedAt) bad(tag, 'the restored paper still has its trash date');
    }
    // another exam to move to
    const ex = await p.evaluate(([r, e]) => window.__store.get(`${r}/exams/${e}`), [root, ids.eid]);
    await p.evaluate(([r, d]) => window.__dbSet(`${r}/exams/ex2`, d), [root, { ...ex, id: 'ex2', title: 'מבחן שני', created: Date.now() }]);
    await p.evaluate(([r, t]) => window.__dbSet(`${r}/exams/ex2/files/rubric`, { text: t }), [root, 'מחוון']);
    const msid = ids.sids[ids.sids.length - 2], m0 = await saved(msid);
    await p.evaluate(() => { if (window.__R) window.__R.running = false; });
    await open(msid); await p.click('summary:has-text("עוד אפשרויות")'); await p.click('button:has-text("זה מבחן אחר? להעביר")'); await W(400);
    await p.selectOption('.more select', 'ex2'); await p.click('.more button:has-text("להעביר")'); await W(2000);
    const moved = await p.evaluate(([r, s]) => window.__store.get(`${r}/exams/ex2/students/${s}`), [root, msid]);
    if (!moved) bad(tag, 'the paper did not reach the other exam');
    else { if (moved.status !== 'new' && moved.status !== 'running' && moved.status !== 'review') bad(tag, 'the moved paper is not checked again: ' + moved.status); if (moved.pid !== m0.pid || moved.name !== m0.name) bad(tag, 'the moved paper lost its student'); if ((moved.pages || []).length !== (m0.pages || []).length) bad(tag, 'the moved paper lost pages'); }
    if (await p.evaluate(([r, e, s]) => window.__store.has(`${r}/exams/${e}/students/${s}`), [root, ids.eid, msid])) bad(tag, 'the moved paper is still in the old exam');
    // the other exam deleted, then back from the home screen
    await p.evaluate(() => { location.hash = 'exam-ex2'; }); await p.waitForSelector('.students', { timeout: 15000 }); await W(800);
    await twice('מחיקת המבחן כולו'); await p.waitForSelector('.cards', { timeout: 15000 }); await W(800);
    if (await p.$('.exam h3:has-text("מבחן שני")')) bad(tag, 'a deleted exam is still on the home screen');
    if (!await p.$('summary:has-text("מבחנים שנמחקו")')) bad(tag, 'no bin on the home screen after deleting an exam');
    else { await p.click('summary:has-text("מבחנים שנמחקו")'); await p.click('.binrow button:has-text("להחזיר")'); await W(1500); if (!await p.$('.exam h3:has-text("מבחן שני")')) bad(tag, 'the restored exam is not back'); }
    // the second exam gets deleted again so the rest of the test sees one exam
    await p.evaluate(([r]) => { for (const k of [...window.__store.keys()]) if (k.startsWith(`${r}/exams/ex2`)) window.__store.delete(k); }, [root]);
    // two windows
    // another window of the app says hello on the same channel (a second window of this test would have no mock)
    await p.evaluate(() => { const c = new BroadcastChannel('bodeket'); c.postMessage('hi'); setTimeout(() => c.close(), 500); }); await W(800);
    if (!await p.$('#twowin')) bad(tag, 'no warning with the app open in two windows');
    await p.screenshot({ path: OUT + 'bin.png' });
    errCheck(tag);
  }

  step('a phone-sized window');
  await p.setViewportSize({ width: 390, height: 844 }); await open(ids.sids[0]); await check('phone · open', ids.sids[0]);
  await p.screenshot({ path: OUT + 'phone-top.png' });
  { await p.click('.pg .zm >> nth=0'); await W(500);
    const z = await p.$eval('.zoomdlg img', i => ({ w: i.getBoundingClientRect().width, vw: innerWidth })).catch(() => null);
    if (!z) bad('phone', 'the zoom button opened no large page'); else if (z.w < z.vw * 1.5) bad('phone', `the large page is not larger (${z.w} in ${z.vw})`);
    await p.screenshot({ path: OUT + 'phone-zoom.png' }); await p.click('.zoomdlg button:has-text("סגירה")'); await W(200);
    if (await p.$('.zoomdlg')) bad('phone', 'the large page did not close'); }
  { const ks = await keys('הורדה'); if (ks.length) { await sel(ks[0]); await p.screenshot({ path: OUT + 'phone-edit.png' }); const vis = await p.$eval('.card.on .ed', e => { const r = e.getBoundingClientRect(); return r.width > 150 && r.height > 50; }).catch(() => false); if (!vis) bad('phone', 'the open mark editor is not visible'); } }
  await p.setViewportSize({ width: 1400, height: 1000 });

  console.log('\n' + (problems.length ? `${problems.length} problems:\n` + problems.map((x, i) => `${i + 1}. ${x}`).join('\n') : 'no problems found'));
  fs.writeFileSync(OUT + 'problems.txt', problems.join('\n'));
  await b.close();
})().catch(e => { console.error('FAILED', e.message); console.log(problems.join('\n')); process.exit(1); });
