/* Grading engine spike: everything that runs in the teacher's browser.
 *  - pages:   scanned PDF → page canvases (pdf.js)
 *  - views:   page → bands of ≤1.2 MP JPEGs with a labelled grid, the images Claude sees
 *  - docx:    rubric .docx → plain text, equations kept as linear text
 *  - prompt:  instructions + rules + rubric + the JSON shape Claude must return
 *  - render:  page + result → annotated page (margin notes, marks, totals)
 *  - summary: result → feedback page(s)
 *  - pdf:     canvases → PDF bytes (pdf-lib)
 * Coordinates are PAGE UNITS: x 0..1000 across the page width, y in the same unit down.
 */
(function () {
const G = {};
const MP = 1150000;            // the platform downsizes each image to about 1.2 MP
const MARGIN = 470;            // margin width added on the left, in page units
const FONT = '"Assistant","DejaVu Sans",Arial,sans-serif';
const RED = '#d0021b', GREEN = '#0a8a3a', BLUE = '#1450c8', ORANGE = '#e67e00';

/* ------------------------------------------------------------ pages */
G.pdfPages = async function (file, onProgress) {
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const out = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i);
    const v1 = p.getViewport({ scale: 1 });
    const scale = Math.min(4, 1900 / v1.width);          // ~1900 px wide is plenty
    const vp = p.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    out.push(c); onProgress?.(i, pdf.numPages);
  }
  return out;
};
G.imagePage = async function (file) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  c.getContext('2d').drawImage(bmp, 0, 0); return c;
};
G.rotate = function (c, deg) {
  const r = document.createElement('canvas'), q = ((deg % 360) + 360) % 360;
  r.width = q % 180 ? c.height : c.width; r.height = q % 180 ? c.width : c.height;
  const x = r.getContext('2d'); x.translate(r.width / 2, r.height / 2); x.rotate(q * Math.PI / 180);
  x.drawImage(c, -c.width / 2, -c.height / 2); return r;
};

/* ------------------------------------------------------------ views */
G.views = async function (page, bands = 2, overlap = 0.06) {
  const W = page.width, H = page.height, u = W / 1000, Hu = H / u, step = Hu / bands, out = [];
  for (let b = 0; b < bands; b++) {
    const y0 = Math.max(0, b * step - overlap * Hu / 2), y1 = Math.min(Hu, (b + 1) * step + overlap * Hu / 2);
    const sw = W, sh = (y1 - y0) * u, s = Math.min(1, Math.sqrt(MP / (sw * sh)));
    const c = document.createElement('canvas'); c.width = Math.round(sw * s); c.height = Math.round(sh * s);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.drawImage(page, 0, y0 * u, sw, sh, 0, 0, c.width, c.height);
    const k = c.width / 1000;
    x.font = `${Math.round(13 * k / 1.2)}px ${FONT}`; x.textBaseline = 'top';
    for (let gx = 0; gx <= 1000; gx += 50) {
      x.strokeStyle = gx % 100 ? 'rgba(255,0,160,.25)' : 'rgba(255,0,160,.45)';
      x.beginPath(); x.moveTo(gx * k, 0); x.lineTo(gx * k, c.height); x.stroke();
      if (gx % 100 === 0) { x.fillStyle = '#c00078'; x.fillText(gx, gx * k + 2, 2); x.fillText(gx, gx * k + 2, c.height - 18); }
    }
    for (let gy = Math.ceil(y0 / 50) * 50; gy <= y1; gy += 50) {
      const py = (gy - y0) * k;
      x.strokeStyle = gy % 100 ? 'rgba(255,0,160,.25)' : 'rgba(255,0,160,.45)';
      x.beginPath(); x.moveTo(0, py); x.lineTo(c.width, py); x.stroke();
      if (gy % 100 === 0) { x.fillStyle = '#c00078'; x.fillText(gy, 2, py + 1); x.fillText(gy, c.width - 44, py + 1); }
    }
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    out.push({ blob, y0: Math.round(y0), y1: Math.round(y1), canvas: c });
  }
  return out;
};

/* ------------------------------------------------------------ docx → text (keeps equations) */
G.docxText = async function (file) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
  const kids = n => [...n.childNodes].filter(c => c.nodeType === 1);
  const ln = n => n.localName, ns = n => n.namespaceURI || '';
  const isM = n => ns(n).includes('/math');
  const one = (n, name) => kids(n).find(c => ln(c) === name);
  function m(n) {                       // OMML → linear text
    if (!n) return '';
    if (n.nodeType === 3) return '';
    switch (ln(n)) {
      case 't': return n.textContent;
      case 'f': return `(${m(one(n, 'num'))})/(${m(one(n, 'den'))})`;
      case 'sSup': return `${m(one(n, 'e'))}^(${m(one(n, 'sup'))})`;
      case 'sSub': return `${m(one(n, 'e'))}_${m(one(n, 'sub'))}`;
      case 'sSubSup': return `${m(one(n, 'e'))}_${m(one(n, 'sub'))}^(${m(one(n, 'sup'))})`;
      case 'rad': { const d = m(one(n, 'deg')); return `${d ? d : ''}√(${m(one(n, 'e'))})`; }
      case 'd': { const pr = one(n, 'dPr'), b = pr && one(pr, 'begChr'), e = pr && one(pr, 'endChr');
        const bc = b ? b.getAttribute('m:val') ?? '' : '(', ec = e ? e.getAttribute('m:val') ?? '' : ')';
        return bc + kids(n).filter(c => ln(c) === 'e').map(m).join(', ') + ec; }
      case 'nary': { const pr = one(n, 'naryPr'), ch = pr && one(pr, 'chr'); const c = ch ? ch.getAttribute('m:val') : '∫';
        const lo = m(one(n, 'sub')), hi = m(one(n, 'sup'));
        return `${c}${lo ? `_(${lo})` : ''}${hi ? `^(${hi})` : ''} ${m(one(n, 'e'))}`; }
      case 'func': return `${m(one(n, 'fName'))}${m(one(n, 'e'))}`;
      case 'limLow': return `${m(one(n, 'e'))}_(${m(one(n, 'lim'))})`;
      case 'bar': return `${m(one(n, 'e'))}̄`;
      default: return kids(n).filter(c => !/Pr$/.test(ln(c))).map(m).join('');
    }
  }
  function w(n) {                       // WordprocessingML → text
    if (isM(n) && (ln(n) === 'oMath' || ln(n) === 'oMathPara')) return ' ' + m(n) + ' ';
    switch (ln(n)) {
      case 't': return n.textContent;
      case 'tab': return '\t';
      case 'br': return '\n';
      case 'p': return kids(n).map(w).join('') + '\n';
      case 'tc': return kids(n).map(w).join('').replace(/\n+$/, '').replace(/\n/g, ' ') + ' | ';
      case 'tr': return '| ' + kids(n).map(w).join('') + '\n';
      case 'tbl': return '\n' + kids(n).map(w).join('') + '\n';
      default: return kids(n).filter(c => !/Pr$/.test(ln(c))).map(w).join('');
    }
  }
  return w(xml.documentElement).replace(/[ \u00a0]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
};
G.rubricSection = function (text, q) {           // the general rules + one question's section
  const head = text.split(/\n(?=שאלה 1\s*[–-])/)[0];
  const re = new RegExp(`(^|\\n)שאלה ${q}\\s*[–-][\\s\\S]*?(?=\\nשאלה ${q + 1}\\s*[–-]|\\nיומן החלטות|$)`);
  const sec = (text.match(re) || [''])[0].trim();
  const log = (text.split(/\nיומן החלטות/)[1] || '');
  return { head: head.trim(), section: sec, log: log.trim() };
};

/* ------------------------------------------------------------ prompt */
G.prompt = function ({ q, points, rules, rubric, views, studentLabel }) {
  const imgs = views.map((v, i) => `image ${i + 1}: page ${v.page}, page units y ${v.y0}–${v.y1}`).join('\n');
  return `You grade one question of a scanned Hebrew high school math exam for a teacher in Israel.
Grade exactly as the teacher's rules and the rubric say. Write every text for the student in Hebrew,
gender-neutral, short, at eye level.

THE IMAGES are bands of the student's scanned pages, in order:
${imgs}
Each band has a magenta grid in PAGE UNITS: x runs 0..1000 across the page width, y in the same unit
down the page (the labels on the edges). Give every position in page units, read from the grid labels.
Bands overlap a little; the same writing may appear twice: use one of them.

THE TEACHER'S RULES (general, from her grading skill; Part A applies, the drawing scripts do not):
<rules>
${rules}
</rules>

THE RUBRIC (מחוון) FOR THIS EXAM: the general rules of this exam, question ${q}, and the teacher's decision log.
The rubric's numbers in "שגיאות צפויות והורדות" are DEDUCTIONS from the step's weight.
<rubric>
${rubric.head}

${rubric.section}

${rubric.log ? 'יומן החלטות:\n' + rubric.log : ''}
</rubric>

TASK: grade question ${q} of this paper (${studentLabel}). The question is worth ${points} points of the exam;
all scores are percent OF THIS QUESTION (its rubric weights add up to 100).
1. Find the question's work on the pages. Work crossed out or on a page marked "לא להגשה" is not graded.
   Follow arrows and "המשך" notes to work that continues elsewhere.
2. Read every line. For each rubric step: full weight, a deduction from the rubric or the rules, or 0.
   A carried error (טעות נגררת) costs only where it started.
3. Never present a guess as a reading: a word or number you cannot read with certainty that matters for
   the grade goes into "unclear" and is marked on the page (kind "unclear").
4. A borderline case that no rule decides: choose the closest rule, and add it to "pending" with the score
   under each option, so the teacher decides.

REPLY WITH ONLY ONE JSON OBJECT, exactly this shape:
{
 "q": ${q},
 "found": "short Hebrew: where the question's work is (pages, columns), what was skipped and why",
 "parts": [ {"part":"א(1)", "page":1, "y":300,
    "steps":[{"name":"short Hebrew name of the rubric step","weight":6,"score":6,
              "read":"what the student wrote for this step, as you read it (math in plain text)",
              "why":"Hebrew, for the student: the verdict and why; the correct answer if wrong"}]} ],
 "marks": [
   {"kind":"ok","page":1,"part":"א(1)","pct":15,"box":[x0,y0,x1,y1]},
   {"kind":"deduct","page":2,"part":"ג","amount":6,"box":[x0,y0,x1,y1],"fix":"the correct form","fixDir":"ltr"},
   {"kind":"note","page":2,"part":"ד","box":[x0,y0,x1,y1],"fix":"short Hebrew note","fixDir":"rtl"},
   {"kind":"unclear","page":1,"part":"ב","box":[x0,y0,x1,y1],"fix":"? פוענח כ: …","fixDir":"rtl"} ],
 "pageNotes": [ {"page":1,"y":880,"text":"Hebrew note for the margin that belongs to no step"} ],
 "total": {"page":2,"box":[x0,y0,x1,y1]},
 "pending": [ {"text":"Hebrew: the decision the teacher must make","part":"ג","step":0,
               "options":[{"label":"Hebrew","score":4},{"label":"Hebrew","score":0}]} ],
 "unclear": [ {"page":1,"box":[x0,y0,x1,y1],"read":"your best reading","sure":"low|medium","ifOther":"score change"} ],
 "tips": ["שאלה ${q}, סעיף …: a point to strengthen, with a short example from this paper"]
}
Rules for the JSON:
- "parts": one entry per part, in rubric order, with ALL rubric steps of that part (weights exactly as in
  the rubric). "page" and "y" = where that part's work starts.
- "box": tight around the written expression the mark refers to (not its neighbours).
- "ok": one per part that earns marks, box = the line that earns them (its final answer); "pct" = what the
  part earned.
- "deduct": one per deduction, box = the wrong expression; "amount" = percent deducted; "fix" = the correct
  form, short (math in plain text, use − × · ² ³ ⁿ √ ∫ ₁ ₂ and fractions like 1/27); "fixDir" "ltr" for math,
  "rtl" for Hebrew.
- "note": an error that costs nothing (notation, carried error, a check that contradicts a given:
  "בקרה: סותר את …").
- "pending" "step" is the index of the step inside its part; "score" is that step's score under the option.
- "total": box = the last line of the question's solution.
- Do not write a negative percentage inside parentheses in Hebrew text; write the deduction in words.`;
};

/* ------------------------------------------------------------ scoring */
G.score = function (res, decisions = {}) {
  const parts = res.parts.map(p => ({ ...p, steps: p.steps.map(s => ({ ...s })) }));
  (res.pending || []).forEach((d, i) => {
    const o = d.options?.[decisions[i] ?? 0]; if (!o) return;
    const p = parts.find(x => x.part === d.part); if (p && p.steps[d.step]) p.steps[d.step].score = o.score;
  });
  let pct = 0; for (const p of parts) { p.got = p.steps.reduce((a, s) => a + s.score, 0); p.max = p.steps.reduce((a, s) => a + s.weight, 0); pct += p.got; }
  return { parts, pct };
};
const ISO = /[A-Za-z0-9√∫(−][A-Za-z0-9√∫=<>≤≥·½⅓()+\-−′.,/ ₀-₉ₙ₊⁰-⁹ⁿ²³%]*[A-Za-z0-9)½⅓₀-₉ₙ₊′⁰-⁹ⁿ²³%]|[A-Za-z0-9½⅓]/g;
G.iso = t => String(t).replace(ISO, m => '\u2066' + m + '\u2069');
const fmt = n => (Math.round(n * 100) / 100).toString().replace(/^-/, '−');

/* ------------------------------------------------------------ ink map, for placing labels */
function inkMap(page) {
  const w = 500, h = Math.round(page.height * w / page.width);          // 2 page units per cell
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(page, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, ink = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mn = Math.min(r, g, b);
    // pen: dark, or clearly blue/red; the printed grid is pale, so it does not count
    ink[i] = (mn < 150) || (b - r > 45 && r < 185) || (r - g > 70 && g < 170) ? 1 : 0;
  }
  return { w, h, k: w / 1000, ink, taken: [] };
}
function inkIn(M, x0, y0, x1, y1) {
  const a = Math.max(0, Math.floor(x0 * M.k)), b = Math.min(M.w - 1, Math.ceil(x1 * M.k));
  const c = Math.max(0, Math.floor(y0 * M.k)), d = Math.min(M.h - 1, Math.ceil(y1 * M.k));
  let n = 0; for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) n += M.ink[y * M.w + x];
  return n;
}
const hit = (r, s) => r[0] < s[2] && s[0] < r[2] && r[1] < s[3] && s[1] < r[3];
function place(M, w, h, prefs, avoid = []) {   // nearest free spot to the preferred points
  let best = null;
  for (const [px, py] of prefs) for (let rad = 0; rad <= 260; rad += 8) {
    for (let a = 0; a < (rad ? 16 : 1); a++) {
      const x = px + rad * Math.cos(a * Math.PI / 8), y = py + rad * Math.sin(a * Math.PI / 8);
      const r = [x, y, x + w, y + h];
      if (x < 5 || x + w > 995 || y < 5 || y + h > M.h / M.k - 5) continue;
      if (M.taken.some(t => hit(r, t)) || avoid.some(t => hit(r, t))) continue;
      const n = inkIn(M, r[0] - 3, r[1] - 3, r[2] + 3, r[3] + 3);
      const cost = n * 400 + rad;
      if (!best || cost < best.cost) best = { r, cost, n };
      if (n === 0) break;
    }
    if (best && best.n === 0 && best.cost <= rad) break;
  }
  if (!best) best = { r: [prefs[0][0], prefs[0][1], prefs[0][0] + w, prefs[0][1] + h] };
  M.taken.push(best.r); return best.r;
}

/* ------------------------------------------------------------ render one page */
G.render = function (page, pageNo, res, opts = {}) {
  const sc = G.score(res, opts.decisions), U = page.width / 1000;   // px per page unit
  const Hu = page.height / U, Wm = 1000 + MARGIN;
  const c = document.createElement('canvas'); c.width = Math.round(Wm * U); c.height = page.height;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(page, MARGIN * U, 0);
  x.strokeStyle = RED; x.lineWidth = 2 * U; x.beginPath(); x.moveTo((MARGIN - 8) * U, 20 * U); x.lineTo((MARGIN - 8) * U, (Hu - 20) * U); x.stroke();
  const M = inkMap(page);
  const P = (ux, uy) => [(MARGIN + ux) * U, uy * U];            // page unit → canvas px (inside page)
  const font = (s, b) => `${b ? 700 : 500} ${s * U}px ${FONT}`;
  const tw = (t, s, b) => { x.font = font(s, b); return x.measureText(t).width / U; };
  const marks = (res.marks || []).filter(m => m.page === pageNo);
  const boxes = marks.filter(m => m.kind !== 'ok').map(m => m.box);

  function rect(b, col) {                                       // thin rounded rectangle, a free margin around the writing
    const [x0, y0] = P(b[0] - 7, b[1] - 7), [x1, y1] = P(b[2] + 7, b[3] + 7);
    x.strokeStyle = col; x.lineWidth = 2.2 * U; x.beginPath(); x.roundRect(x0, y0, x1 - x0, y1 - y0, 10 * U); x.stroke();
  }
  function label(text, size, col, near, opt = {}) {             // text in a free spot next to `near`
    const w = tw(text, size, opt.bold) + 10, h = size * 1.35;
    const [a, b, cc, d] = near, cy = (b + d) / 2 - h / 2;
    const prefs = opt.prefs || [[cc + 14, cy], [a - w - 14, cy], [a, d + 10], [a, b - h - 10]];
    const r = place(M, w, h, prefs, opt.avoid || boxes);
    if (opt.bg !== false) { const [p0, p1] = P(r[0], r[1]); x.fillStyle = 'rgba(255,255,255,.88)'; x.fillRect(p0, p1, (r[2] - r[0]) * U, (r[3] - r[1]) * U); }
    x.font = font(size, opt.bold); x.fillStyle = col; x.textBaseline = 'middle';
    x.direction = opt.dir === 'rtl' ? 'rtl' : 'ltr'; x.textAlign = opt.dir === 'rtl' ? 'right' : 'left';
    const [tx, ty] = P(opt.dir === 'rtl' ? r[2] - 5 : r[0] + 5, (r[1] + r[3]) / 2);
    x.fillText(opt.dir === 'rtl' ? G.iso(text) : text, tx, ty);
    if (opt.ring) { const [q0, q1] = P(r[0] - 2, r[1] - 2); x.strokeStyle = col; x.lineWidth = 2.4 * U; x.beginPath(); x.ellipse(q0 + (r[2] - r[0] + 4) * U / 2, q1 + (r[3] - r[1] + 4) * U / 2, (r[2] - r[0] + 14) * U / 2, (r[3] - r[1] + 6) * U / 2, 0, 0, 7); x.stroke(); }
    return r;
  }

  for (const m of marks) {
    if (m.kind === 'ok') { label(`✓ ${fmt(m.pct)}%`, 30, GREEN, m.box, { bold: 1, bg: false }); continue; }
    const col = m.kind === 'unclear' ? ORANGE : RED;
    rect(m.box, col);
    let fr = null;
    if (m.fix) fr = label(m.fix, m.fixDir === 'rtl' ? 21 : 25, col, m.box, { dir: m.fixDir, bold: m.fixDir === 'rtl' });
    if (m.kind === 'deduct') label(`−${fmt(m.amount)}%`, 27, RED, fr ? [Math.min(m.box[0], fr[0]), Math.min(m.box[1], fr[1]), Math.max(m.box[2], fr[2]), Math.max(m.box[3], fr[3])] : m.box,
      { bold: 1, bg: false, ring: 1 });
  }
  if (res.total?.page === pageNo) {
    const b = res.total.box, t = `${fmt(sc.pct)}%`, w = tw(t, 34, 1) + 30;
    const r = place(M, w, 58, [[b[0] + 40, b[3] + 20], [b[2] + 20, b[1]], [b[0], b[3] + 60]]);
    const [p0, p1] = P(r[0], r[1]); x.strokeStyle = BLUE; x.lineWidth = 3 * U;
    x.beginPath(); x.ellipse(p0 + w * U / 2, p1 + 29 * U, w * U / 2, 29 * U, 0, 0, 7); x.stroke();
    x.font = font(34, 1); x.fillStyle = BLUE; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'ltr';
    x.fillText(t, p0 + w * U / 2, p1 + 30 * U);
  }

  /* margin notes, right-aligned Hebrew, stacked in page order */
  const notes = [];
  if (pageNo === res.firstPage) notes.push({ y: 20, title: `שאלה ${res.q}: ${fmt(sc.pct)}%`, big: 1, lines: [] });
  for (const p of sc.parts.filter(p => p.page === pageNo)) {
    const pend = (res.pending || []).some(d => d.part === p.part);
    notes.push({ y: p.y, hl: pend && opts.review, title: `סעיף ${p.part}: ${fmt(p.got)}% מתוך ${fmt(p.max)}%`,
      lines: p.got === p.max && p.steps.every(s => !s.why || /^נכון/.test(s.why)) ? [p.steps.map(s => s.why).filter(Boolean)[0] || 'נכון.'] : p.steps.filter(s => s.score < s.weight || !/^נכון/.test(s.why || '')).map(s => s.why).filter(Boolean) });
  }
  for (const n of (res.pageNotes || []).filter(n => n.page === pageNo)) notes.push({ y: n.y, title: '', lines: [n.text] });
  notes.sort((a, b) => a.y - b.y);
  const L = 22, Wn = MARGIN - 40;
  const wrap = (t, s, b) => { x.font = font(s, b); const out = []; let cur = '';
    for (const word of t.split(/\s+/)) { const tst = cur ? cur + ' ' + word : word; if (x.measureText(tst).width / U > Wn && cur) { out.push(cur); cur = word; } else cur = tst; }
    if (cur) out.push(cur); return out; };
  let yNext = 0;
  for (const n of notes) {
    let y = Math.max(n.y, yNext);
    const tl = n.title ? wrap(n.title, n.big ? 34 : 22, 1) : [], bl = n.lines.flatMap(t => wrap(t, 19, 0));
    const h = tl.length * (n.big ? 44 : 30) + bl.length * 26 + 10;
    if (n.hl) { x.fillStyle = '#fff3a0'; x.fillRect(12 * U, (y - 4) * U, (Wn + 16) * U, (h + 4) * U); }
    x.direction = 'rtl'; x.textAlign = 'right'; x.textBaseline = 'top'; x.fillStyle = RED;
    for (const t of tl) { x.font = font(n.big ? 34 : 22, 1); x.fillText(G.iso(t), (MARGIN - 22) * U, y * U); y += n.big ? 44 : 30; }
    for (const t of bl) { x.font = font(19, 0); x.fillText(G.iso(t), (MARGIN - 22) * U, y * U); y += 26; }
    yNext = y + 22;
  }
  return c;
};

/* ------------------------------------------------------------ summary page(s) */
G.summary = function (results, info, opts = {}) {
  const W = 1240, H = 1754, pages = [];
  let c, x, y;
  const newPage = (cont) => { c = document.createElement('canvas'); c.width = W; c.height = H; x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.direction = 'rtl'; x.textAlign = 'right'; x.textBaseline = 'top'; x.fillStyle = '#111';
    x.font = `700 34px ${FONT}`; x.fillText(G.iso(`משוב: ${[info.student, info.cls, info.exam].filter(Boolean).join(', ')}${cont ? ' (המשך)' : ''}`), W - 80, 70); y = 130; pages.push(c); };
  newPage();
  x.font = `400 20px ${FONT}`; x.fillStyle = '#444'; x.fillText(info.subtitle || 'אחוזים מתוך 100% לכל שאלה.', W - 80, y); y += 50;
  const cols = [[W - 80, 'סעיף'], [W - 330, 'מלא'], [W - 430, 'התקבל'], [W - 560, 'הערה']];
  let final = 0;
  for (const res of results) {
    const sc = G.score(res, opts.decisions);
    final += sc.pct * info.points / 100;
    if (y > H - 300) newPage(1);
    x.fillStyle = '#fbe4e6'; x.fillRect(80, y, W - 160, 44); x.fillStyle = RED; x.font = `700 24px ${FONT}`; x.fillText(`שאלה ${res.q}: ${fmt(sc.pct)}%`, W - 95, y + 9); y += 52;
    x.font = `700 18px ${FONT}`; x.fillStyle = '#555'; for (const [cx, t] of cols) x.fillText(t, cx, y); y += 32;
    for (const p of sc.parts) for (const s of p.steps) {
      if (y > H - 120) newPage(1);
      x.font = `400 18px ${FONT}`; x.fillStyle = s.score < s.weight ? RED : '#111';
      let ny = y; { let line = ''; for (const w of `${p.part}: ${s.name}`.split(' ')) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > 230 && line) { x.fillText(G.iso(line), cols[0][0], ny); ny += 24; line = w; } else line = t; } x.fillText(G.iso(line), cols[0][0], ny); }
      x.fillText(`${fmt(s.weight)}%`, cols[1][0], y); x.fillText(`${fmt(s.score)}%`, cols[2][0], y);
      const why = s.score < s.weight ? (s.why || '') : '';
      const words = why.split(' '); let line = '', yy = y;
      for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > 460) { x.fillText(G.iso(line), cols[3][0], yy); yy += 24; line = w; } else line = t; }
      if (line) x.fillText(G.iso(line), cols[3][0], yy);
      y = Math.max(y + 30, yy + 30, ny + 30);
      x.strokeStyle = '#ddd'; x.lineWidth = 1; x.beginPath(); x.moveTo(80, y - 6); x.lineTo(W - 80, y - 6); x.stroke();
    }
    y += 20;
  }
  if (y > H - 260) newPage(1);
  x.font = `700 26px ${FONT}`; x.fillStyle = '#111';
  x.fillText(info.finalLine || `ציון: ${fmt(final)} (מעוגל: ${Math.ceil(final - 1e-9)})`, W - 80, y); y += 60;
  const tips = results.flatMap(r => r.tips || []);
  if (tips.length) { x.font = `700 22px ${FONT}`; x.fillText('נקודות לחיזוק:', W - 80, y); y += 40;
    x.font = `400 20px ${FONT}`;
    for (const t of tips) { const words = ('• ' + t).split(' '); let line = '';
      for (const w of words) { const s = line ? line + ' ' + w : w; if (x.measureText(s).width > W - 180) { if (y > H - 80) newPage(1); x.fillText(G.iso(line), W - 80, y); y += 32; line = '   ' + w; } else line = s; }
      if (y > H - 80) newPage(1); x.fillText(G.iso(line), W - 80, y); y += 44; } }
  return pages;
};

/* ------------------------------------------------------------ PDF */
G.pdf = async function (canvases, title) {
  const doc = await PDFLib.PDFDocument.create();
  if (title) doc.setTitle(title);
  for (const c of canvases) {
    const jpg = await new Promise(r => c.toBlob(b => b.arrayBuffer().then(r), 'image/jpeg', 0.82));
    const img = await doc.embedJpg(jpg);
    const w = 595 * Math.max(1, c.width / c.height > 1 ? c.width / c.height * 0.72 : 1);
    const h = w * c.height / c.width;
    const pg = doc.addPage([w, h]); pg.drawImage(img, { x: 0, y: 0, width: w, height: h });
  }
  return await doc.save();
};

window.Grader = G;
})();
