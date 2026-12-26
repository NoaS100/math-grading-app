/* Grading engine spike: everything that runs in the teacher's browser.
 *  - pages:   scanned PDF → page canvases (pdf.js)
 *  - views:   page → top/bottom parts sized exactly as Claude sees them; Claude answers in their pixels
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
/* page by page, so a 15-page scan never sits in memory all at once */
G.pdfEach = async function (file, onPage) {
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i), v1 = p.getViewport({ scale: 1 });
    const vp = p.getViewport({ scale: Math.min(4, 1700 / v1.width) });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    p.cleanup(); await onPage(c, i, pdf.numPages); c.width = c.height = 0;
  }
  await pdf.destroy();
};
/* a canvas as a JPEG blob, at most maxPx pixels in all */
G.jpeg = function (c, maxPx = 4e6, q = 0.75) {
  const s = Math.min(1, Math.sqrt(maxPx / (c.width * c.height)));
  let d = c;
  if (s < 1) { d = document.createElement('canvas'); d.width = Math.round(c.width * s); d.height = Math.round(c.height * s);
    const x = d.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, d.width, d.height); }
  return new Promise(r => d.toBlob(r, 'image/jpeg', q));
};
G.MP = MP;
/* a whole page as Claude will see it, for finding which question is on it */
G.claudeJpeg = function (c, q = 0.8) { const [w, h] = G.fitClaude(c.width, c.height); const d = document.createElement('canvas'); d.width = w; d.height = h;
  const x = d.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); return new Promise(r => d.toBlob(r, 'image/jpeg', q)); };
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
    const sw = W, sh = (y1 - y0) * u, [cw, ch] = G.fitClaude(sw, sh);
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.drawImage(page, 0, y0 * u, sw, sh, 0, 0, cw, ch);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    out.push({ blob, y0, y1, w: cw, h: ch, canvas: c });
  }
  return out;
};
/* The size Claude looks at: long side ≤ 1568 px and ⌈w/28⌉·⌈h/28⌉ ≤ 1568 visual tokens (Anthropic's
 * vision-coordinates guide). Sending exactly that size means the pixel coordinates Claude returns are ours. */
G.fitClaude = function (w, h, maxEdge = 1568, maxTok = 1500) {
  const ok = (a, b) => Math.max(a, b) <= maxEdge && Math.ceil(a / 28) * Math.ceil(b / 28) <= maxTok;
  if (ok(w, h)) return [Math.round(w), Math.round(h)];
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; ok(w * m, h * m) ? lo = m : hi = m; }
  return [Math.floor(w * lo), Math.floor(h * lo)];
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
  // a rubric built for Word wraps every formula in invisible direction marks (RLM, LRE … PDF): they mean nothing here
  return w(xml.documentElement).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[ \u00a0\u202f]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
};
/* Only the rules a question needs. Her rules are sent with every question of every paper, so sections that
 * belong to another topic are left out: calculus rules for a geometry question, proof rules for calculus.
 * Nothing is reworded; a section is either sent whole or not at all. Anything this cannot place is sent. */
const CALC = /calculus|sketch|domain|extrem|integral|interval|concavit|derivative|transformation|asymptot|tangent|חדו|סקיצ|תחום הגדרה|קיצון|אינטגר|קעור|נגזר|משיק|אסימפט/i;
const GEO = /geometr|proofs?\b|גאומ|גיאומ|הוכח/i;
G.topicKinds = function (topic) {                   // the question's topic → which topic rules it needs
  const t = String(topic || '');
  if (!t.trim()) return null;                        // unknown: send everything
  const k = {
    calc: /חדו|פונקצי|נגזר|אינטגר|חקיר|קיצון|משיק|אסימפט|גרף|calcul|function|integral|derivative/i.test(t),
    geo: /גאומ|גיאומ|הוכח|משולש|מרובע|מעגל|טריג|זווית|geometr|trig|triangle|circle|proof/i.test(t),
  };
  return k;
};
G.rulesFor = function (rules, topic) {
  const k = G.topicKinds(topic);
  if (!k || !rules || !/^## /m.test(rules)) return rules;
  const lines = rules.split('\n'), out = [];
  let h2 = 'general', cur = 'general', drop = false, dropped = 0;
  const skip = kind => kind === 'contents' || kind === 'chat' || (kind === 'calc' && !k.calc) || (kind === 'geo' && !k.geo);
  for (const line of lines) {
    let m;
    if ((m = line.match(/^## (.*)/))) {
      const t = m[1];
      h2 = /^contents\b|^תוכן/i.test(t) ? 'contents'
        : /reporting to the teacher in chat/i.test(t) ? 'chat'
        : GEO.test(t) ? 'geo'
        : /functions|sketch|פונקצי/i.test(t) && !/deduction|הורד/i.test(t) ? 'calc' : 'general';
      cur = h2; drop = skip(cur);
      if (drop && h2 === 'chat') { out.push(line); drop = true; cur = 'chat'; continue; }   // keep the heading: the decisions under it stay
    } else if ((m = line.match(/^### (.*)/))) {
      const t = m[1];
      cur = h2 === 'chat' ? (CALC.test(t) ? 'calc' : 'general')
        : h2 === 'general' ? (GEO.test(t) ? 'geo' : CALC.test(t) ? 'calc' : 'general') : h2;
      if (h2 === 'contents') cur = 'contents';
      drop = skip(cur);
    }
    if (drop) { dropped += line.length + 1; continue; }
    out.push(line);
  }
  const text = out.join('\n');
  return dropped ? text + `\n\n(Rules for other topics were left out: this question is about "${topic}".)` : text;
};

G.rubricSection = function (text, q) {           // the general rules + one question's section
  const head = text.split(/\n(?=שאלה 1\s*[–-])/)[0];
  const re = new RegExp(`(^|\\n)שאלה ${q}\\s*[–-][\\s\\S]*?(?=\\nשאלה ${q + 1}\\s*[–-]|\\nיומן החלטות|$)`);
  const sec = (text.match(re) || [''])[0].trim();
  const log = (text.split(/\nיומן החלטות/)[1] || '');
  return { head: head.trim(), section: sec, log: log.trim() };
};

/* ------------------------------------------------------------ text helpers and prompts */
const ISO = /[A-Za-z0-9√∫∑(\[{|−π∠△α-ωΑ-Ω][A-Za-z0-9√∫∑=<>≤≥≠≈·½⅓¼¾()\[\]{}|+\-−×÷±∞^*_′″'.,/:→∈≅∥⊥∠△π° ₀-₉ₙₘ₊⁰-⁹ⁿ²³%α-ωΑ-Ω]*[A-Za-z0-9)\]}|½⅓¼¾₀-₉ₙₘ₊′″⁰-⁹ⁿ²³%°πα-ωΑ-Ω∞]|[A-Za-z0-9½⅓πα-ωΑ-Ω]/g;
// a label colon (": " as in "שאלה 1: 96%") ends a run: each side is its own piece, so the Hebrew order holds
G.iso = t => String(t).split(/(:\s+)/).map((s, i) => i % 2 ? s : s.replace(ISO, m => '\u2066' + m + '\u2069')).join('');
const HEB = /[\u0590-\u05FF]/;
const fmt = n => (Math.round(n * 100) / 100).toString().replace(/^-/, '−');
const extra = ({ sessionRules, examNotes }) => `${sessionRules?.length ? `
THE TEACHER'S NEWEST RULES (they win over everything above when they conflict):
${sessionRules.map((r, i) => `${i + 1}. ${r}`).join('\n')}
(How formulas are written in notes, tips and margins is set by her rule on math in notes, not by these.)
` : ''}${examNotes?.length ? `
THE TEACHER'S DECISIONS FOR THIS EXAM:
${examNotes.map(r => `- ${r}`).join('\n')}
` : ''}`;

/* 1. Read the rubric once, before any paper: what Claude understood, what it asks the teacher. */
const NOTE_STYLE = `- Math in "why", notes and tips (the teacher's rule): a student who reads Hebrew must recognize every
  expression at once and read it right, as in a Word equation. Write math in this linear form, also in the middle
  of a Hebrew sentence, and the app sets it as in Word: fractions a/b and (x+1)/(x−1), powers q^4 and e^(x+1),
  indices a_1 and a_(n+1), roots √x and √(x+1), integrals ∫_(0)^(3) f(x)dx; use − × · ± ≤ ≥ ≈. Keep each
  expression whole, with no Hebrew inside it, and go on with the Hebrew right after it ("לכן e^x = 1 ומכאן x = 0").
  No special line breaks are needed: the app moves a formula to the next line when it does not fit.
  This rule replaces every other instruction on how formulas are written in notes (own lines, line breaks,
  spacing, notation), in her general rules and in her newest rules alike: where they differ, follow this one.
- Never cite a rule by its number or label (R10d, A2, כלל 3) in any text, for the teacher or the student: say in a
  few plain words what the rule says ("לפי הכלל על נגזרת שגויה" is also not enough: "נגזרת שגויה, ולכן השלבים
  שנשענים עליה לא מקבלים ניקוד").`;
G.understandPrompt = function ({ rubricText, rules, examText, examImages = 0 }) {
  return `You help a high school math teacher in Israel grade exams. Before any paper is graded, read her rubric
(מחוון) for this exam and tell her, in Hebrew, how you understood it, so she can confirm.

HER GENERAL GRADING RULES (for context):
<rules>
${rules.slice(0, 20000)}
</rules>
NOTE ON THESE RULES: they were written while grading other exams, in chat. Names of students in them belong to
those exams: never mention any student by name, and never say that something is waiting "for" a student
of another exam. Ignore instructions about chat, sessions, files or listing judgment calls to the teacher:
in this app, open questions go only into "pending" of the paper you grade.

THE RUBRIC (Word document as text; equations as linear text, a fraction is (a)/(b), a power x^(2)):
<rubric>
${rubricText}
</rubric>
${examText ? `
THE EXAM ITSELF (שאלון), as text:
<exam>
${examText.slice(0, 60000)}
</exam>
` : ''}${examImages ? `
THE EXAM ITSELF (שאלון): the ${examImages} attached images are its pages, in order.
` : ''}
Do this:
1. List every question: number, topic, the final answers, and the parts with their weights (percent of the
   question). Check that each question's weights add up to 100. Check the final answers where you can
   (substitute, recompute): a slip in the rubric would spread to every paper.
2. For each question write "statement": the question as given, short, in Hebrew with math in plain text
   (the givens, and what each part asks)${examText || examImages ? ', taken from the exam' : ', as far as the rubric shows it'}.
3. Note what is missing or unclear (a question without weights, a proof without an internal split, an
   answer you could not verify${examText || examImages ? ', a difference between the exam and the rubric' : ''}).
4. Ask the teacher at most 4 short questions that change how papers are graded, each with 2-3 options and
   your recommendation first. Skip anything the rubric or her rules already decide.
5. The weighting structure, as far as the exam or the rubric shows it: the tracks a student may take (e.g. a full
   מתכונת and an exam-only option), how many questions each track counts, and how many points each question is
   worth when they are not equal. Do not assume it from earlier exams: if it is not written, give your best guess and
   add an ask about it. The teacher confirms it on the next screen.

REPLY WITH ONLY ONE JSON OBJECT:
{"title":"short Hebrew name of the exam, with no date",
 "questions":[{"q":2,"topic":"סדרות","statement":"נתונה סדרה הנדסית … א(1) הוכיחו … ב. מצאו …","answers":"m = ±√12 ; a₁ = 1/27 ; …","parts":[{"part":"א(1)","weight":15}],"sum":100,"ok":true,"note":""}],
 "checks":["Hebrew: one line per thing you checked or found"],
 "asks":[{"text":"Hebrew question","options":["ההצעה שלי: …","…"]}],
 "tracks":[{"name":"מתכונת","questions":5,"points":null},{"name":"מבחן בלבד","questions":3,"points":null}]}
("points": null when every counted question is worth the same, else {"1":40,"2":20,…} per question.)`;
};

/* 2. Map one paper: which question is on which page. */
/* the "ציון" box Claude found, from pixels of the picture it saw (sized [w, h]) to page units (the page is 1000 wide).
 * null: page 1 has none. A page that had to be turned is left for later (undefined: ask again on the upright page). */
G.scoreBoxUnits = function (sb, size, rotate) {
  if (+rotate) return undefined;
  const b = sb && Array.isArray(sb.box) ? sb.box.map(Number) : null;
  if (!b || b.length !== 4 || b.some(v => !isFinite(v)) || !(+sb.img === 1 || sb.img == null)) return null;
  const k = 1000 / size[0], r = [b[0] * k, b[1] * k, b[2] * k, b[3] * k].map(v => Math.round(v * 10) / 10);
  return r[2] - r[0] > 8 && r[3] - r[1] > 8 && r[2] - r[0] < 500 && r[3] - r[1] < 300 ? r : null;
};
G.scoreBoxPrompt = function (w, h) {
  return `This is page 1 of a student's scanned exam (${w}×${h} px). Find the printed empty frame where the teacher writes
the grade, labeled "ציון" (often at the top of the page). Reply with only JSON: {"scorebox":{"img":1,"box":[x1,y1,x2,y2]}},
pixel coordinates tight around the frame itself (not its label), or {"scorebox":null} if there is none.`;
};
G.mapPrompt = function ({ pages, questions, sizes, notDraft }) {
  return `These are ${pages.length} scanned pages of ONE student's handwritten math exam (Hebrew), image i = page ${pages[0]}+i−1:
${pages.map((p, i) => `image ${i + 1} = page ${p}${sizes?.[i] ? ` (${sizes[i][0]}×${sizes[i][1]} px)` : ''}`).join(', ')}.
The exam's questions (match the work on a page to what each question and its sections ask):
${questions.map(q => `${q.q}. ${q.topic || ''}${q.statement ? ': ' + String(q.statement).slice(0, 400) : ''}`).join('\n')}
Students write the question number at the top ("2. סדרות", "שאלה 4"); a page may hold two questions in
columns; a question may continue on another page (an arrow or "המשך"); pages may be scanned out of order.
EVERY STUDENT MARKS THEIR WORK DIFFERENTLY. Before you sort, work out how THIS student marks questions, sections
and pages, from all the pages you see (and the pages sorted before these): which marks open a new question and
which mark only a section, an item or a page number of their own. Do not assume a fixed meaning for any mark.
Then sort by what the work is: its content against the topics of the exam's questions, and its flow from page to
page (the same function, figure or letters of sections going on). When a number you read does not fit the content
and the flow, follow the content and the flow, and say so in that page's note.
A page marked "לא להגשה", a page headed "טיוטה", or a page crossed out as a whole is a draft.
WHAT COUNTS AS CROSSED OUT (her rule, 23.12): only work that is clearly struck out: scribbled over, an X across it,
lines drawn through the writing itself, or a note on it such as "לא לבדיקה", "טיוטה", "לא להגשה". A single line or
curve between two columns, or beside the writing, that does not run through the text only separates parts of the
page: that work IS graded. When in doubt, grade it.${notDraft?.length ? `
THE TEACHER LOOKED AT PAGE${notDraft.length > 1 ? 'S' : ''} ${notDraft.join(', ')} HERSELF: ${notDraft.length > 1 ? 'they are' : 'it is'} NOT a draft. Say which questions are on ${notDraft.length > 1 ? 'them' : 'it'}.` : ''}

REPLY WITH ONLY ONE JSON OBJECT:
{"pages":[{"page":1,"questions":[2],"draft":false,"rotate":0,"note":""}],
 "questions":[{"q":2,"pages":[1,2]}],
 "notes":"Hebrew, one line: anything the teacher should know (pages out of order, a missing question, two students in one file)",
 "marking":"Hebrew, one line: how THIS student marks a new question, a section and a page (for the next pages)",
 "scorebox":{"img":1,"box":[x1,y1,x2,y2]}}
"scorebox" = on page 1 only: the printed empty frame where the teacher writes the grade, labeled "ציון" (often at the
top). Pixel coordinates in that image, tight around the frame itself, not its label. null if page 1 has none or you do
not see page 1.
"page" (in "pages" and in "questions") is the PAGE number listed above (page ${pages[0]}, ...), never the image number.
"rotate" = degrees clockwise needed to make the page upright (0, 90, 180, 270).
In "questions", list each answered question's pages in READING order (follow "המשך" arrows). Drafts are not listed there.`;
};

/* The pages go to Claude in batches of at most n (the platform's image limit). Even sizes, so no page goes alone:
   17 pages, 4 a call -> 4,4,3,3,3. */
G.mapSplit = function (total, n) {
  const k = Math.ceil(total / n), out = []; let s = 0;
  for (let i = 0; i < k; i++) { const size = Math.floor(total / k) + (i < total % k ? 1 : 0); out.push(Array.from({ length: size }, (_, j) => s + j + 1)); s += size; }
  return out;
};
/* Claude sometimes numbers the pages of a call 1, 2, 3 instead of by the paper (13, 14, 15). Then every page it names
   is outside this call: map them to the call's pages in their order. */
G.mapPages = function (m, nums) {
  const ps = m?.pages || []; if (!ps.length || ps.every(p => nums.includes(+p.page))) return m;
  const out = ps.every(p => +p.page >= 1 && +p.page <= nums.length) ? p => nums[+p - 1] : null;
  if (!out) return m;
  return { ...m, pages: ps.map(p => ({ ...p, page: out(p.page) })), questions: (m.questions || []).map(q => ({ ...q, pages: (q.pages || []).map(p => +p >= 1 && +p <= nums.length && !nums.includes(+p) ? out(p) : +p) })),
    scorebox: m.scorebox };
};
/* What the earlier calls found, for the next call: a question that goes on into these pages keeps its number. */
G.mapCarry = function (done) {
  if (!done?.pages?.length) return '';
  const last = done.pages.slice().sort((a, b) => a.page - b.page).slice(-4);
  const said = p => p.draft ? 'a draft' : (p.questions || []).length ? 'question ' + p.questions.join(' and ') : 'no question found';
  const seen = (done.questions || []).filter(q => q.pages?.length).map(q => `question ${q.q} on pages ${q.pages.join(',')}`).join('; ');
  return `\nTHE PAGES BEFORE THESE were sorted in an earlier call (you do not see them now):
${last.map(p => `page ${p.page}: ${said(p)}${p.note ? ` (${String(p.note).slice(0, 140)})` : ''}`).join('\n')}${seen ? `
So far: ${seen}. A question may go on here, or come back later ("המשך שאלה ...").` : ''}${done.marking ? `
How this student marks questions, sections and pages, as read on the earlier pages: ${String(done.marking).slice(0, 300)}` : ''}
A page here with no question heading that goes on with that work belongs to the same question (most often the
question of page ${last.at(-1).page}).`;
};

/* What the student crossed out, found BEFORE grading, in two separate readings (her wish, 26.12: Claude skipped a first
 * attempt that was not crossed out at all, because it was solved again on the next page). Only what both readings
 * find counts; grading then grades everything else. */
G.crossPrompt = function ({ pages, sizes }) {
  return `These are ${pages.length} scanned pages of ONE student's handwritten math exam (Hebrew), image i = page ${pages[0]}+i−1:
${pages.map((p, i) => `image ${i + 1} = page ${p} (${sizes[i][0]}×${sizes[i][1]} px)`).join(', ')}.
TASK: find only the work the STUDENT CROSSED OUT, so that it is not graded. Nothing else.
CROSSED OUT (the teacher's rule): writing the student clearly struck out: scribbled over, an X across it, lines drawn
through the writing itself, or a note on it such as "לא לבדיקה", "טיוטה", "לא להגשה".
NOT CROSSED OUT, even if it looks unneeded: work the student solved again elsewhere (on this page or another) without
striking it out; a wrong, messy or unfinished solution; a frame, a box, an arrow or a circle around writing; a line or
a curve between columns or beside the writing that does not run through it; the printed form and the page header.
When in doubt, it is NOT crossed out (it is graded).
One box for each separate crossed-out block, tight around the struck-out writing only: never take in clean lines above,
below or beside it. A page crossed out as a whole (one big X, or lines across all of it): one box over all its writing.
"page" is the PAGE number listed above, never the image number. Pixel coordinates in that image, [x1,y1,x2,y2] =
top-left and bottom-right corners. Leave out pages with nothing crossed out.
REPLY WITH ONLY ONE JSON OBJECT:
{"pages":[{"page":${pages[0]},"areas":[{"box":[x1,y1,x2,y2],"how":"short Hebrew: קשקוש / X על הכתב / קווים על הכתב / כתוב לא לבדיקה"}]}]}`;
};
/* one reading → areas in page units (the width is 1000); a page number counted inside the call is mapped back */
G.crossAreas = function (m, nums, sizes) {
  const out = [];
  const ps = (m?.pages || []).filter(p => p && Array.isArray(p.areas));
  const inside = ps.every(p => nums.includes(+p.page)), counted = !inside && ps.every(p => +p.page >= 1 && +p.page <= nums.length);
  for (const p of ps) {
    const page = inside ? +p.page : counted ? nums[+p.page - 1] : null, i = nums.indexOf(page);
    if (i < 0) continue;
    const k = 1000 / sizes[i][0];
    for (const a of p.areas) {
      if (!Array.isArray(a?.box) || a.box.length !== 4 || a.box.some(v => !isFinite(+v))) continue;
      const [x1, y1, x2, y2] = a.box.map(Number);
      const b = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)].map(v => Math.round(v * k));
      if (b[2] - b[0] < 8 || b[3] - b[1] < 8) continue;
      out.push({ page, box: b, why: String(a.how || 'מחוק').slice(0, 40) });
    }
  }
  return out;
};
/* the areas both readings found: a pair that overlaps by at least half of the smaller one; the two boxes together */
G.agreeAreas = function (a, b) {
  const area = r => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
  const out = [], used = new Set();
  for (const x of a) {
    let best = -1, bestOv = 0;
    b.forEach((y, j) => {
      if (used.has(j) || y.page !== x.page) return;
      const inter = area([Math.max(x.box[0], y.box[0]), Math.max(x.box[1], y.box[1]), Math.min(x.box[2], y.box[2]), Math.min(x.box[3], y.box[3])]);
      const ov = inter / Math.max(1, Math.min(area(x.box), area(y.box)));
      if (ov > bestOv) { bestOv = ov; best = j; }
    });
    if (best < 0 || bestOv < 0.5) continue;
    used.add(best); const y = b[best];
    out.push({ page: x.page, box: [Math.min(x.box[0], y.box[0]), Math.min(x.box[1], y.box[1]), Math.max(x.box[2], y.box[2]), Math.max(x.box[3], y.box[3])], why: x.why });
  }
  return out;
};
/* A question whose work is on more pages than one call can take is graded over several calls (her report,
 * 26.12: pages 5, 6, 11 and 16 were never sent, so "k was not found" while k was on page 5).
 * Each call sees some of the pages; later calls get the result so far and update it. */
G.gradeGroups = function (pages, n) {
  if (pages.length * 2 <= n) return [{ pages: [...pages], bands: 2 }];
  return G.mapSplit(pages.length, n).map(ix => ({ pages: ix.map(i => pages[i - 1]), bands: 1 }));
};
G.gradeMore = function (more) {
  if (more?.hidden?.length) return `
THIS QUESTION'S WORK ALSO GOES ON PAGE${more.hidden.length > 1 ? 'S' : ''} ${more.hidden.join(', ')}, which you do not see in this call. The marks there stay
as they are; keep the scores of the steps whose work is there, unless her comment is about them.`;
  if (!more || !more.of || more.of < 2) return '';
  const all = more.all.join(', '), seen = more.seen.join(', ');
  if (!more.before) return `
THIS QUESTION'S WORK IS ON PAGES ${all}. You see pages ${seen} now; the other pages come in the next call, together with
your result so far. Grade what you see. A step whose work is not on these pages: score 0 with "why": "בהמשך" (the next
call fills it in), and no mark, no "not found", no part note about missing work for it.`;
  const b = more.before, brief = {
    parts: (b.parts || []).map(p => ({ part: p.part, note: p.note, steps: (p.steps || []).map(s => ({ step: s.step, weight: s.weight, score: s.score, why: s.why })) })),
    marks: (b.marks || []).map((m, i) => ({ n: i, page: m.page, kind: m.kind, part: m.part, step: m.step, amount: m.amount, why: m.why, fix: m.fix })),
    pending: b.pending || [], found: b.found || '' };
  return `
THIS QUESTION'S WORK IS ON PAGES ${all}. An earlier call graded pages ${more.done.join(', ')} (you do not see them now).
Its result so far:
<so_far>
${JSON.stringify(brief)}
</so_far>
You see pages ${seen} now. Reply with the result for the WHOLE question, in the same shape as below:
- "parts": every part and step scored from ALL the work, the earlier pages and these (a step scored 0 as "בהמשך" or as
  missing whose work is here gets its real score now);
- "marks": ONLY marks on the images of this call (the earlier marks stay where they are);
- "keep": the numbers "n" of the earlier marks that still hold. Leave out an earlier mark that these pages show to be
  wrong (work "not found" that is here, a crossed-out attempt the student solved again here);
- "pending", "unclear", "tips", "skipped": only new ones from these pages;
- "total": on the last page of the work if you see it, else null.`;
};
/* For one call on a question already graded (her comment, a second look, the solution path): which pages to send.
 * All of them when they fit; else the pages around the spot she means (a mark), or the pages with the most marks. */
G.pickPages = function (pgs, n, res, focus) {
  if (pgs.length * 2 <= n) return { pages: [...pgs], bands: 2, hidden: [] };
  if (pgs.length <= n) return { pages: [...pgs], bands: 1, hidden: [] };
  const count = p => (res?.marks || []).filter(m => m.page === p).length;
  let best = 0, bestScore = -1;
  for (let i = 0; i + n <= pgs.length; i++) {
    const win = pgs.slice(i, i + n), sc = (focus != null && win.includes(focus) ? 1000 : 0) + win.reduce((a, p) => a + count(p), 0);
    if (sc > bestScore) { bestScore = sc; best = i; }
  }
  const pages = pgs.slice(best, best + n);
  return { pages, bands: 1, hidden: pgs.filter(p => !pages.includes(p)) };
};
/* The result as Claude may see it in such a call: nothing on the pages it does not get (a mark there would be put
 * on a page it does get). G.keepHidden puts those back into its answer. */
G.onlySent = function (res, sent) {
  const out = JSON.parse(JSON.stringify(res)), on = o => o && sent.includes(o.page);
  out.marks = (out.marks || []).filter(on); out.pageNotes = (out.pageNotes || []).filter(on); out.unclear = (out.unclear || []).filter(on);
  for (const p of out.parts || []) if (p.page != null && !sent.includes(p.page)) { delete p.page; delete p.y; }
  if (out.total && !on(out.total)) delete out.total;
  return out;
};
G.keepHidden = function (nr, old, sent) {
  const off = o => o && o.page != null && !sent.includes(o.page);
  nr.marks = [...(nr.marks || []), ...(old.marks || []).filter(off)];
  nr.pageNotes = [...(nr.pageNotes || []), ...(old.pageNotes || []).filter(off)];
  nr.unclear = [...(nr.unclear || []), ...(old.unclear || []).filter(off)];
  for (const p of nr.parts || []) { const o = (old.parts || []).find(x => x.part === p.part); if (o && off(o)) { p.page = o.page; p.y = o.y; } }
  if (off(old.total)) nr.total = old.total;
  return nr;
};
G.mergeGrade = function (before, res) {
  if (!before) return res;
  const keep = Array.isArray(res.keep) ? new Set(res.keep.map(Number)) : null;
  const out = { ...res };
  out.parts = Array.isArray(res.parts) && res.parts.length ? res.parts : before.parts;
  out.marks = [...(before.marks || []).filter((m, i) => !keep || keep.has(i)), ...(res.marks || [])];
  const byText = a => [...new Map(a.filter(Boolean).map(x => [JSON.stringify(x.text ?? x), x])).values()];
  out.pending = byText([...(before.pending || []), ...(res.pending || [])]);
  out.unclear = [...(before.unclear || []), ...(res.unclear || [])];
  out.pageNotes = [...(before.pageNotes || []), ...(res.pageNotes || [])];
  out.skipped = [...(before.skipped || []), ...(res.skipped || [])];
  out.tips = [...new Set([...(before.tips || []), ...(res.tips || [])])];
  out.total = res.total || before.total;
  out.found = [before.found, res.found].filter(Boolean).join(' ');
  delete out.keep;
  return out;
};

/* 3. Grade one question. */
G.prompt = function ({ q, points, rules, rubric, views, studentLabel, sessionRules, examNotes, statement, herWay, areas, fixed, more, decided }) {
  const imgs = views.map((v, i) => `image ${i + 1}: ${v.w}×${v.h} px, page ${v.page}, ${v.whole ? 'the whole page' : (v.y0 < 1 ? 'top' : 'bottom') + ' part of the page'}`).join('\n') + G.gradeMore(more);
  return `You grade one question of a scanned Hebrew high school math exam for a teacher in Israel.
Grade exactly as the teacher's rules and the rubric say. Write every text for the student in Hebrew,
gender-neutral, short, at eye level.
Never write the student's name, even if it appears on the paper: texts for the student speak to the student
("you"), and texts for the teacher (decisions, unclear readings) say "התלמיד/ה" or nothing.

THE IMAGES are the student's scanned pages, in order (a page may be split into a top and a bottom part that
overlap a little, so the same line may appear twice: use one of them):
${imgs}
POSITIONS: every position you give names an image by its number ("img") and gives PIXEL coordinates in
that image: x from its left edge, y from its top edge, in pixels of the image as listed above. A box is
[x1, y1, x2, y2] = top-left and bottom-right corners, tight around the written expression it is about.
Never give page numbers and never use any other unit; the app works out the page from "img".

THE TEACHER'S RULES (general, from her grading skill; Part A applies, the drawing scripts do not):
<rules>
${rules}
</rules>
NOTE ON THESE RULES: they were written while grading other exams, in chat. Names of students in them belong to
those exams: never mention any student by name, and never say that something is waiting "for" a student
of another exam. Ignore instructions about chat, sessions, files or listing judgment calls to the teacher:
in this app, open questions go only into "pending" of the paper you grade.
${extra({ sessionRules, examNotes })}
THE RUBRIC (מחוון) FOR THIS EXAM: the general rules of this exam, question ${q}, and the teacher's decision log.
The rubric's numbers in "שגיאות צפויות והורדות" are DEDUCTIONS from the step's weight.
<rubric>
${rubric.head}

${rubric.section}

${rubric.log ? 'יומן החלטות:\n' + rubric.log : ''}
</rubric>
${statement ? `
QUESTION ${q} AS GIVEN IN THE EXAM:
${statement}
` : ''}${herWay ? `
HOW THE TEACHER CORRECTED QUESTION ${q} ON PAPERS OF THIS EXAM SHE ALREADY WENT OVER (her own changes to the
grading; the same mistake gets the same treatment here: the same deduction, the same decision, the same kind of
explanation. Her explicit rules above come first; this comes before your own judgment):
<her_corrections>
${herWay}
</her_corrections>
` : ''}
TASK: grade question ${q} of this paper (${studentLabel}). The question is worth ${fmt(points)} points of the exam;
all scores are percent OF THIS QUESTION (its rubric weights add up to 100).
1. Find the question's work in the images. Work crossed out, or on a page marked "לא להגשה" or headed "טיוטה", is not graded.
WHAT COUNTS AS CROSSED OUT (her rule, 23.12): only work that is clearly struck out: scribbled over, an X across it,
   lines drawn through the writing itself, or a note on it such as "לא לבדיקה", "טיוטה", "לא להגשה". A single line or
   curve between two columns, or beside the writing, that does not run through the text only separates parts of the
   page: that work IS graded. When in doubt, grade it.${areas?.length ? `
   AREAS${fixed ? ' THE TEACHER SET' : ''}, in the pixels of each image:
   ${areas.map(a => a.kind === 'none' ? `image ${a.img}: grade NOTHING in it` : a.kind === 'only' ? `image ${a.img}: grade ONLY the work inside [${a.box.join(', ')}], nothing outside it` : `image ${a.img}: do not grade the work inside [${a.box.join(', ')}]${a.why ? ` (${a.why})` : ''}`).join(';\n   ')}.
   Work you do not grade gets no grade and no mark.` : ''}${fixed ? `
   The teacher checked ${fixed.length > 1 ? 'pages' : 'page'} ${fixed.join(', ')} herself: there, the areas above are the ONLY parts not graded.
   Grade all other work of question ${q} on ${fixed.length > 1 ? 'these pages' : 'this page'}, even what looks crossed out or like a draft to you.` : ''}${decided?.length ? `
   WHAT THE STUDENT CROSSED OUT ON ${decided.length > 1 ? 'PAGES' : 'PAGE'} ${decided.join(', ')} WAS FOUND BEFORE GRADING, in two separate readings that agree${areas?.length ? ': the areas above are the ONLY parts there that are not graded' : ': nothing there is crossed out'}.
   Grade all other work of question ${q} on ${decided.length > 1 ? 'these pages' : 'this page'}, also work that you think was redone elsewhere, and list
   nothing of ${decided.length > 1 ? 'them' : 'it'} in "skipped". A question solved twice with neither attempt crossed out: grade the first attempt and add
   a pending decision (she may choose the other).` : ''}
   If ALL of question ${q}'s work is crossed out or is on such pages, the question is not graded and does not count
   at all (her rule): reply with only {"q": ${q}, "dropped": true, "why": "short Hebrew: why, e.g. כל העבודה מחוקה"}.
   A question solved more than
   once with no attempt crossed out: grade the first attempt and add a pending decision (she may choose another).
   Other questions may share these pages: mark only question ${q}.
2. Read every line. For each rubric step: full weight, a deduction from the rubric or the rules, or 0.
   A carried error (טעות נגררת) costs only where it started.
3. Never present a guess as a reading: a word or number you cannot read with certainty that matters for
   the grade goes into "unclear" and is marked (kind "unclear").
4. A borderline case that no rule decides: choose the closest rule, and add it to "pending" with the score
   under each option (the option you applied first), so the teacher decides.

REPLY WITH ONLY ONE JSON OBJECT, exactly this shape:
{
 "q": ${q},
 "found": "short Hebrew: where the question's work is, what was skipped and why",
 "parts": [ {"part":"א(1)", "img":1, "y":310, "missing":false, "note":"Hebrew, for the student: the part in one sentence, or empty (see HOW THE STUDENT READS THE PAPER)",
    "path":"Hebrew, for the teacher: how the student went about this part, in plain words",
    "steps":[{"name":"short Hebrew name of the rubric step","weight":6,"score":6,
              "read":"what the student wrote for this step, as you read it (math in plain text)",
              "why":"Hebrew, for the student, 1-2 short sentences: what went wrong and how to get it right"}]} ],
 "marks": [
   {"kind":"ok","img":1,"part":"א(1)","pct":15,"box":[x1,y1,x2,y2]},
   {"kind":"deduct","img":2,"part":"ג","step":0,"amount":6,"box":[x1,y1,x2,y2],"fix":"the correct math written beside the frame, or empty","fixDir":"ltr","why":"Hebrew, the margin line for this mark's number"},
   {"kind":"note","img":2,"part":"ד","box":[x1,y1,x2,y2],"fix":"the correct math, or empty","fixDir":"ltr","why":"Hebrew, the margin line for this mark's number"},
   {"kind":"unclear","img":1,"part":"ב","box":[x1,y1,x2,y2],"fix":"? פוענח כ: …","fixDir":"rtl"} ],
 "pageNotes": [ {"img":1,"y":640,"text":"Hebrew note for the margin that belongs to no step"} ],
 "total": {"img":2,"box":[x1,y1,x2,y2]},
 "pending": [ {"text":"Hebrew: the decision the teacher must make","part":"ג","step":0,
               "options":[{"label":"Hebrew","score":4},{"label":"Hebrew","score":0}]} ],
 "unclear": [ {"img":1,"box":[x1,y1,x2,y2],"read":"your best reading","sure":"low|medium","ifOther":"Hebrew: the score change"} ],
 "tips": ["שאלה ${q}, סעיף …: a point to strengthen, with a short example from this paper"],
 "skipped": [ {"img":1,"box":[x1,y1,x2,y2],"why":"short Hebrew: why it was not graded, e.g. מחוק, טיוטה"} ]
}
"skipped": every area of question ${q}'s work that you did NOT grade because it is crossed out or a draft, so the
teacher sees it and can change it. [] if there is none. Never list an area the teacher already set.
An area is either graded or skipped, never both: no mark of any kind inside an area you list in "skipped". When the
student crossed out an attempt and solved it again, grade the new attempt (it may be on another page), not the crossed-out one.
Rules for the JSON:
- "parts": one entry per part, in rubric order, with ALL rubric steps of that part (weights exactly as in
  the rubric). "img" and "y" = where that part's work starts (pixels).
HOW THE STUDENT READS THE PAPER (the teacher's wish): from the paper alone the student understands what was right,
what went wrong and how to do it next time, and the page stays clean and readable, with little for the teacher to
remove. The app draws it like this:
  * ON THE PAGE: a thin red frame around each error, with a circled number (the app numbers them) and, for a
    deduction, the amount. Beside the frame only a short correction in math, the "fix": the right value, the
    right formula, g(x) where the student wrote f(x), the missing dx. NO Hebrew sentences on the page.
  * IN THE MARGIN, beside each part: its score, then the part's "note", then one line per number, taken from
    that mark's "why" ("① −5%: …", "② …").
  So each "deduct" and each "note" mark has a "why": 1-2 short sentences (up to 20 words), addressed to the
  student, what is wrong at this spot and what is right ("טעות בהצבה: היה צריך לצאת x = 4."). When the way
  was right up to the mistake, say so in the same line ("עד כאן הדרך נכונה; טעות חישוב בגזירה, הנגזרת
  היא 2x − 3."). Later lines that follow correctly from the mistake get NO mark of their own: the same line
  adds "מכאן טעות נגררת, והמשך הדרך נכון." One error, one mark; the "why" of two marks never repeat each other.
  A "note" mark (no deduction) is for what the student should not do again: a renamed function, a wrong
  formula with no cost, missing parentheses ("fix": "חובה סוגריים!"), a contradiction ("בקרה: סותר את …"),
  writing that an examiner may not accept. Not for things that are simply right, and not for small style.
  A part's "note" is the overview in one sentence, in the margin right under the part's score. With lost points:
  the main story in a few words ("חסר נימוק לשוויון הזוויות; שאר ההוכחה מלאה."), not a copy of the numbered lines.
  Full marks: usually empty (""). Praise only where it is earned, a part done fully and especially clearly or a
  nice way ("כל הכבוד, עבודה מסודרת ויפה.", "דרך יפה."), a few times a paper at most. Never "נכון." alone.
  A part not answered at all: "הסעיף לא נפתר."
  Gender-neutral Hebrew (the teacher's rule): past tense or impersonal ("כתבת", "חסר", "יש לבדוק", "כדאי להקפיד"),
  never "שים לב" or "שימי לב".
- a step's "why" is for the teacher's screen: 1-2 short sentences, what exactly went wrong and how to get it
  right. A full step: "נכון." Say each thing once.
- Write for a student of this level (4-5 units): never explain basic arithmetic or algebra (4 − 1 = 3), only
  the mathematical point that cost the points.
- "path": 1-3 short plain Hebrew sentences on the way the student solved the part, in the order they did it
  ("מצא את המכנה המשותף, ואז הציב x = 2 ופתר משוואה"), whether right or wrong, without grading words or scores.
  Math only in short plain forms (x², a₁), never ^ or _. "לא ענה" when the part is empty.
- "ok": one per part that earns marks, box = the line that earns them (its final answer); "pct" = what the
  part earned.
- "deduct": one per deduction; "step" = index of the step inside its part; "amount" = percent deducted (the
  step's score already reflects it);
  "why" = the margin line for this mark (see HOW THE STUDENT READS THE PAPER). "fix" = math only, short, or empty;
  "fixDir" "ltr" (only "חובה סוגריים!" may be Hebrew, "rtl"). EVERY point a step lost has a "deduct" mark with its "why" (the teacher's rule: no
  deduction without a mark and a reason). A part not answered at all is the exception: give it "missing": true
  (all its steps score 0) and NO mark of any kind: there is nothing on the page to mark (her report: empty boxes).
  Write math in "fix" in this linear form; the app sets it as in Word: a fraction a/b, with parentheses around
  a longer numerator or denominator (x+1)/(x−1); powers x^2, e^(x+1); indices a_n, a_(n+1); roots √x, √(x+1);
  integrals ∫_(0)^(2) f(x)dx. Use − × · ± ≈ ≤ ≥. No Hebrew inside a formula.
- "pageNotes": only for something that belongs to no part (a note on the whole page). The margin already shows
  every part's "why": never put a part's explanation, score or "סעיף …:" text in "pageNotes" too.
- "note": something that costs nothing but the student must know (see above): its "why" is the margin line,
  its "fix" the math correction on the page, or empty.
- "pending" "step" is the index of the step inside its part; "score" is that step's score under the option.
- Where her rules or the rubric say to ask the teacher (ASK, "לשאול את המורה", or an item still waiting for her
  decision), do not decide: grade by the option the rules lean to, and add a "pending" item with every option.
- "total": box = the last line of the question's solution.
- Do not write a negative percentage inside parentheses in Hebrew text; write the deduction in words.
${NOTE_STYLE}`;
};

/* a deduction with no reason that she must explain to the student (her report): Claude says why, from the grading */
G.whyPrompt = function ({ q, part, step, amount, res, rubric }) {
  return `A math teacher in Israel is going over a graded exam. In question ${q}, part ${part}, the student lost ${fmt(amount)}%
of the question${step?.name ? ` in the rubric step "${step.name}" (worth ${fmt(+step.weight || 0)}%)` : ''}, and the teacher does not see why.
THE RUBRIC OF THE QUESTION:
<rubric>
${rubric.head}

${rubric.section}
</rubric>
THE GRADING OF THE QUESTION (what was read on the paper, the steps and their scores):
<grading>
${JSON.stringify(res)}
</grading>
Say, for the student, in Hebrew, in ONE short sentence (up to 20 words), what these points were taken for: what is
wrong or missing in this step, by the rubric. Not "לפי המחוון" alone, and never a rule's number or label.
If the grading does not show a reason, say what the step asks for that is not on the paper.
Reply with only JSON: {"why": "..."}`;
};

/* 4. The teacher's comment on one graded question: apply it, and say whether it is a general rule. */
G.feedbackPrompt = function (args) {
  const base = G.prompt(args);
  return `${base}

THIS QUESTION WAS ALREADY GRADED. Your earlier result (positions in the same img + pixel form):
<result>
${JSON.stringify(args.previous)}
</result>
${args.mark ? `
HER COMMENT IS ABOUT THIS MARK of the earlier result (marks[${args.mark.index}]):
${JSON.stringify(args.mark.mark)}
` : ''}${args.decision ? `
HER COMMENT ANSWERS THIS OPEN DECISION of the earlier result (pending[${args.decision.index}]):
${JSON.stringify(args.decision.decision)}
None of the options you offered was right. Decide it the way she says: set the scores and marks of that part
accordingly, and REMOVE this item from "pending" (do not ask it again). Keep the other pending items.
` : ''}
THE TEACHER'S COMMENT (she is the authority; apply it):
<comment>
${args.comment}
</comment>

If her comment says this question should not be graded or counted at all (its work is crossed out, the page is
"לא להגשה", "למחוק את הבדיקה", "לא לבדוק את השאלה"), do not grade it: reply with only
{"dropped": true, "answer": "short Hebrew for her: what you did"}. The app takes it out of the grade.

Apply the comment to this paper and grade the question again. Keep everything she did not ask to change,
including the positions of marks she did not mention. Marks with "byTeacher": true are hers: return every one of them
(same kind, part, step, amount, fix, img and box) unless her comment asks to change or remove that mark.
Pending items that have "chosen" are decisions SHE made: they are final. Keep them exactly (same part, step, options,
"chosen"), and do not change that step's score yourself. Never set "chosen" on any other item.
In "answer" do not give the question's total percent (the app shows it); say what changed, part by part.
EVERY mark you return needs "img" and "box" (pixels). A mark you change (for example an "unclear" mark that
becomes a "note" or a "deduct") keeps the "img" and "box" of the mark it replaces. When her comment resolves a
reading, write what changed for the student on the paper: a "note" or "deduct" mark at that place, with "fix".
If she asks a question rather than asking for a change, answer it in "answer" and return the result unchanged.
REPLY WITH ONLY ONE JSON OBJECT:
{"result": { …the full result, same shape and same img + pixel positions as above… },
 "answer": "Hebrew, 1-3 sentences: what you changed (before → after), or the answer to her question",
 "rule": {"text":"Hebrew: her comment as a general grading rule, with the deduction and how it is shown", "general": true}}
"general" is false when the comment is about this paper only (a reading, a position, this student's work).`;
};

/* For papers graded before "path" existed: describe the student's way through each part, nothing else. */
G.pathPrompt = function ({ q, statement, parts, views }) {
  return `You are helping a high school math teacher in Israel. The images show a student's handwritten answer to
question ${q} of a Hebrew math exam (${views.length} image${views.length > 1 ? 's' : ''}, in order).
${statement ? `The question:\n<statement>\n${statement}\n</statement>\n` : ''}What was read for each part when it was graded:
<parts>
${JSON.stringify(parts)}
</parts>
For each part, describe in 1-3 short plain Hebrew sentences the way the student solved it, in the order they did it
("מצא את המכנה המשותף, ואז הציב x = 2 ופתר משוואה"), whether right or wrong, without grading words or scores.
Math only in short plain forms (x², a₁), never ^ or _. Write "לא ענה" for a part with no work.
REPLY WITH ONLY ONE JSON OBJECT: {"paths":[{"part":"א(1)","path":"Hebrew"}]}`;
};

/* ------------------------------------------------------------ the second look, after the whole class is graded
 * 1. compare: how one question was graded across the class (text only, cheap): inconsistencies, decisions
 *    not applied to everyone, rules not used.  2. reread: one paper again, knowing how the class was graded.
 * Both answer with "findings": things for the teacher to look at, each with a concrete change she can accept. */
G.compact = function (res) {
  return {
    found: res.found || '',
    parts: (res.parts || []).map(p => ({ part: p.part, steps: (p.steps || []).map(s => ({ name: s.name, weight: s.weight, score: s.score, read: s.read, why: s.why })) })),
    marks: (res.marks || []).map((m, i) => ({ i, kind: m.kind, part: m.part, step: m.step ?? 0, ...(m.kind === 'deduct' ? { amount: m.amount } : {}), ...(m.fix ? { fix: m.fix } : {}), ...(m.edited ? { byTeacher: true } : {}) })),
    pending: (res.pending || []).map(d => ({ part: d.part, text: d.text, decided: d.chosen == null ? 'open' : d.options?.[d.chosen]?.label })),
  };
};
const FINDINGS = (where) => `REPLY WITH ONLY ONE JSON OBJECT:
{"findings": [
  {${where}"q": 2, "part": "ג", "kind": "inconsistent|missed|misread|wrong_credit|rule",
   "what": "Hebrew, one sentence, for the teacher: what looks wrong on this paper",
   "why": "Hebrew, one sentence: compared to what (other papers, her decision, which rule)",
   "change": {"type":"amount","mark":3,"amount":5} | {"type":"remove","mark":3} |
             {"type":"add","step":0,"amount":5,"fix":"the correct form"${where ? '' : ',"img":1,"box":[x1,y1,x2,y2]'}} |
             {"type":"score","step":1,"score":4} | null,
   "sure": "high|medium"} ]}
- "mark" is the index "i" of a mark in that paper's result. "amount" for type amount is the NEW deduction.
- "score" sets a step's score directly (credit given that is not deserved, or denied that is).
- change null = only worth a look, you do not suggest a change.
- No findings: {"findings": []}. Report only what would change the grade or what the teacher must see;
  do not report style, and do not repeat what she already decided.`;
/* 5. A correction to the rubric, applied to a paper that was already graded. No images: only how it was graded. */
G.fixPrompt = function ({ q, rules, rubric, sessionRules, examNotes, statement, previous, correction }) {
  return `You help a math teacher in Israel. Question ${q} of this student's paper was already graded (by you, and
reviewed by her). She has now corrected or clarified the rubric (מחוון) of this exam. Apply her correction to this
paper. You see no images: only how the paper was graded.

THE TEACHER'S RULES:
<rules>
${rules}
</rules>
NOTE ON THESE RULES: they were written while grading other exams, in chat. Names of students in them belong to
those exams: never mention any student by name, and never say that something is waiting "for" a student
of another exam. Ignore instructions about chat, sessions, files or listing judgment calls to the teacher:
in this app, open questions go only into "pending" of the paper you grade.
${extra({ sessionRules, examNotes })}
THE RUBRIC FOR QUESTION ${q}:
<rubric>
${rubric.head}

${rubric.section}
</rubric>
${statement ? `
QUESTION ${q} AS GIVEN IN THE EXAM:
${statement}
` : ''}
HER CORRECTION TO THE RUBRIC (she is the authority; it wins over the rubric above):
<correction>
${correction}
</correction>

HOW THE PAPER WAS GRADED (positions are "page" + "box" in page units; keep them exactly):
<result>
${JSON.stringify(previous)}
</result>

TASK:
- If the correction does not concern this paper (another question, another part, a case this student does not
  have), return the result unchanged and "changed": false.
- Otherwise change only what the correction requires: step weights, step scores, deduction amounts, the texts for
  the student ("fix", "why", margin notes, tips). Everything else stays exactly as it is, including every mark's
  "page" and "box". A deduction that no longer applies: remove its mark. A new deduction: copy "page" and "box"
  from the closest existing mark of the same part.
- If you would need to see the paper to apply it (what the student actually wrote is not in the result), return
  the result unchanged with "look": true.
- Texts for the student stay in Hebrew, gender-neutral, short. When a deduction changes, its text changes with it.
${NOTE_STYLE}
- When a step's weight changes, its deductions change in the same proportion unless the correction says otherwise.
  A step's score and its marks must agree: weight − score = the sum of its deductions.
- In "answer" do not give the question's total percent (the app shows it): say what changed, part by part.
REPLY WITH ONLY ONE JSON OBJECT:
{"result": { …the full result, same shape as above… }, "changed": true, "look": false,
 "answer": "Hebrew, one short sentence: what changed on this paper (before → after), or why nothing changed"}`;
};

G.comparePrompt = function ({ q, rules, rubric, sessionRules, examNotes, statement, students, teacher }) {
  return `You help a math teacher in Israel do a final consistency check on one question of an exam, after the
whole class was graded (by you, and reviewed by her). You see no images: only how each paper was graded.

THE TEACHER'S RULES:
<rules>
${rules}
</rules>
NOTE ON THESE RULES: they were written while grading other exams, in chat. Names of students in them belong to
those exams: never mention any student by name, and never say that something is waiting "for" a student
of another exam. Ignore instructions about chat, sessions, files or listing judgment calls to the teacher:
in this app, open questions go only into "pending" of the paper you grade.
${extra({ sessionRules, examNotes })}
THE RUBRIC FOR QUESTION ${q}:
<rubric>
${rubric.head}

${rubric.section}

${rubric.log ? 'יומן החלטות:\n' + rubric.log : ''}
</rubric>
${statement ? `QUESTION ${q}:\n${statement}\n` : ''}
${teacher?.length ? `WHAT THE TEACHER SAID WHILE REVIEWING (her word is final):\n${teacher.map(t => '- ' + t).join('\n')}\n` : ''}
HOW QUESTION ${q} WAS GRADED ON EACH PAPER ("byTeacher": a mark the teacher set herself: it is right by
definition and sets the standard; "decided": her answer to a decision):
<papers>
${students.map(s => `${s.label}${s.approved ? ' (approved by the teacher)' : ''}: ${JSON.stringify(s.result)}`).join('\n')}
</papers>

TASK: find papers where question ${q} was graded differently from the others or from the rules:
- the same error (same "read", same step) with a different deduction, or a deduction on one paper and none on another;
- a decision the teacher made on one paper that was not applied to a similar case on another;
- a rule from her rules or the rubric that fits a case but was not applied;
- a step's "read" that does not support its score (full credit for a wrong answer, or 0 for a right one).
Prefer the teacher's own marks and decisions as the standard. Name the paper by its label.

${FINDINGS('"paper":"S3", ')}`;
};
G.rereadPrompt = function (args) {
  const base = G.prompt(args);
  return `${base}

THIS IS A SECOND LOOK. The question was already graded (and maybe reviewed by the teacher). The result so far,
in the same img + pixel form ("edited": a mark the teacher set herself, which is right by definition):
<result>
${JSON.stringify(args.previous)}
</result>
HOW THE REST OF THE CLASS WAS GRADED ON THIS QUESTION (the standard to be consistent with):
<class>
${args.classNotes || '(no other papers)'}
</class>

TASK NOW: do NOT grade again from scratch. Read the work again, line by line, and look only for what the first
grading missed: an error with no deduction, handwriting read wrongly, a deduction that does not match the work
or is inconsistent with the class, credit for a wrong step or no credit for a right one.
Ignore the JSON shape asked above, and

${FINDINGS('')}
For type "add", "img" and "box" (pixels) mark the error in the images.`;
};

/* ------------------------------------------------------------ positions: Claude's pixels ⇄ page units
 * Claude answers in pixels of each image it saw ("img"); the app keeps page numbers and page units
 * (x 0..1000 across the page, y the same unit down). views[i] = {page, y0, y1, w, h}. */
G.toPage = function (res, views, pagesAllowed) {
  const V = i => views[Math.max(0, Math.min(views.length - 1, (+i || 1) - 1))];
  const pt = (v, x, y) => [x / v.w * 1000, v.y0 + y / v.h * (v.y1 - v.y0)];
  const box = (v, b) => { if (!Array.isArray(b) || b.length < 4) return null;
    const [a0, a1] = pt(v, Math.min(b[0], b[2]), Math.min(b[1], b[3])), [c0, c1] = pt(v, Math.max(b[0], b[2]), Math.max(b[1], b[3]));
    return [a0, a1, c0, c1].map(n => Math.round(Math.max(0, n))); };
  const fix = o => {
    if (!o || typeof o !== 'object') return;
    if (o.img != null) {                         // the pixel form
      const v = V(o.img); o.page = v.page;
      if (o.box) o.box = box(v, o.box);
      if (o.y != null) o.y = Math.round(pt(v, 0, +o.y)[1]);
      delete o.img;
    } else if (pagesAllowed?.length && !pagesAllowed.includes(o.page)) {
      // a page number Claude counted from 1 inside this question → the real page
      o.page = pagesAllowed[Math.min(pagesAllowed.length, Math.max(1, +o.page || 1)) - 1];
    }
  };
  [...(res.parts || []), ...(res.marks || []), ...(res.pageNotes || []), ...(res.unclear || []), ...(res.skipped || []), res.total].forEach(fix);
  return res;
};
/* the areas not graded (page units, a null box = the whole page) in the pixels of the views Claude sees */
G.areasFor = function (skip, views) {
  const out = [];
  views.forEach((v, i) => {
    const only = (skip || []).filter(a => a.page === v.page && a.kind === 'only');
    if (only.length && !only.some(a => Array.isArray(a.box) && Math.min(a.box[3], v.y1) - Math.max(a.box[1], v.y0) >= 4)) out.push({ img: i + 1, kind: 'none' });
    for (const a of skip || []) {
      if (a.page !== v.page || (only.length && a.kind !== 'only')) continue;
      const b = Array.isArray(a.box) ? a.box : [0, v.y0, 1000, v.y1];
      const y0 = Math.max(b[1], v.y0), y1 = Math.min(b[3], v.y1); if (y1 - y0 < 4) continue;
      const px = (x, y) => [Math.round(x / 1000 * v.w), Math.round((y - v.y0) / (v.y1 - v.y0) * v.h)];
      const [a0, a1] = px(b[0], y0), [c0, c1] = px(b[2], y1);
      out.push({ img: i + 1, box: [a0, a1, c0, c1], kind: a.kind === 'only' ? 'only' : 'skip', why: a.box ? (a.why || '') : (a.why || 'כל הדף') });
    }
  });
  return out;
};
G.toPixels = function (res, views) {
  const out = JSON.parse(JSON.stringify(res));
  const pick = (page, y) => { let best = 0, d = 1e9;
    views.forEach((v, i) => { if (v.page !== page) return; const c = (v.y0 + v.y1) / 2, dd = Math.abs(c - y); if (dd < d) { d = dd; best = i; } });
    return best; };
  const px = (v, x, y) => [Math.round(x / 1000 * v.w), Math.round((y - v.y0) / (v.y1 - v.y0) * v.h)];
  const fix = o => {
    if (!o || typeof o !== 'object' || o.page == null) return;
    const y = o.box ? (o.box[1] + o.box[3]) / 2 : (+o.y || 0), i = pick(o.page, y), v = views[i];
    if (o.box) { const [a, b] = px(v, o.box[0], o.box[1]), [c, d] = px(v, o.box[2], o.box[3]); o.box = [a, b, c, d]; }
    if (o.y != null) o.y = px(v, 0, +o.y)[1];
    o.img = i + 1; delete o.page; delete o.box0;
  };
  [...(out.parts || []), ...(out.marks || []), ...(out.pageNotes || []), ...(out.unclear || []), out.total].forEach(fix);
  delete out.firstPage;
  return out;
};
/* Snap a box to the line of writing it is about: Claude's boxes are often a little off in y. Only moves
 * the box when a clear line of ink overlaps it; keeps the original in box0. */
G.snap = function (page, box) {
  if (!Array.isArray(box)) return box;
  const k = 500 / 1000, w = 500, h = Math.round(page.height * w / page.width);
  let S = STRICT.get(page);
  if (!S) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(page, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data; S = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      S[i] = (Math.min(r, g, b) < 120) || (b - r > 70 && r < 140) || (r - g > 90 && g < 120) ? 1 : 0; }
    STRICT.set(page, S);
  }
  const [x0, y0, x1, y1] = box, bh = y1 - y0;
  const cx0 = Math.max(0, Math.floor((x0 - 20) * k)), cx1 = Math.min(w - 1, Math.ceil((x1 + 20) * k));
  const ry0 = Math.max(0, Math.floor((y0 - bh - 30) * k)), ry1 = Math.min(h - 1, Math.ceil((y1 + bh + 30) * k));
  const row = [];
  for (let y = ry0; y <= ry1; y++) { let n = 0; for (let x = cx0; x <= cx1; x++) n += S[y * w + x]; row.push(n); }
  const th = Math.max(2, (cx1 - cx0) * 0.03), bands = [];
  let cur = null;
  row.forEach((n, i) => { if (n >= th) { if (cur && i - cur[1] <= 3) cur[1] = i; else { cur = [i, i]; bands.push(cur); } } });
  if (!bands.length) return box;
  const U = i => (ry0 + i) / k;
  const scored = bands.map(([a, b]) => { const t0 = U(a), t1 = U(b + 1); const ov = Math.max(0, Math.min(t1, y1) - Math.max(t0, y0));
    return { t0, t1, ov, d: Math.abs((t0 + t1) / 2 - (y0 + y1) / 2) }; });
  // two lines of writing inside the box (a formula under a line of text): no way to tell which one is meant,
  // so keep Claude's own box rather than move it onto the wrong line (her report: ① and ⑥ a line off)
  if (scored.filter(b => b.ov >= Math.max(6, (b.t1 - b.t0) * 0.5)).length > 1) return box;
  scored.sort((a, b) => b.ov - a.ov || a.d - b.d);
  const best = scored[0];
  if (!best.ov && best.d > bh) return box;               // nothing close: leave it
  const nh = best.t1 - best.t0;
  if (nh < bh * 0.35 || nh > Math.max(bh * 1.6, bh + 14)) return box;     // dense lines merge into one band: keep Claude's own box
  return [x0, Math.round(best.t0 - 4), x1, Math.round(best.t1 + 4)];
};
const STRICT = new WeakMap();
G.snapAll = function (res, pageOf) {
  for (const m of res.marks || []) { const pg = pageOf(m.page); if (pg && m.box) { m.box0 = m.box; m.box = G.snap(pg, m.box); } }
  return res;
};

/* Make one question's result safe to show and to edit, whatever shape Claude's answer came in:
 * - a deduction with no step (or a step that does not exist) gets the step that really lost those points,
 *   so changing its amount later changes the right step;
 * - a deduction on a part the question does not have goes to the part that lost that much, or becomes a note;
 * - a mark with no place is put beside its part; a box off the page comes back onto it.
 * heightOf(page) = the page's height in page units (the width is 1000). Returns true if anything changed. */
G.tidy = function (res, heightOf) {
  if (!res || !Array.isArray(res.parts)) return false;
  let changed = false;
  const loss = new Map();                      // "part|step" → points lost and not yet explained by a mark
  res.parts.forEach(p => (p.steps || []).forEach((s, j) => loss.set(p.part + '|' + j, Math.max(0, (+s.weight || 0) - (+s.score || 0)))));
  const marks = res.marks = (res.marks || []).filter(m => m && typeof m === 'object');
  const ok = m => { const p = res.parts.find(x => x.part === m.part); return p && p.steps?.[m.step ?? 0] ? p : null; };
  // first the deductions that already say where they belong
  for (const m of marks) if (m.kind === 'deduct' && m.step != null && ok(m)) { const k = m.part + '|' + m.step; loss.set(k, (loss.get(k) || 0) - (+m.amount || 0)); }
  const lost = marks.filter(m => m.kind === 'deduct' && (m.step == null || !ok(m))).sort((a, b) => (+b.amount || 0) - (+a.amount || 0));
  for (const m of lost) {
    const amt = +m.amount || 0;
    const inPart = [...loss].filter(([k]) => res.parts.some(p => p.part === m.part) ? k.startsWith(m.part + '|') : true);
    const pick = inPart.find(([, v]) => Math.abs(v - amt) < 0.01) || inPart.filter(([, v]) => v >= amt - 0.01).sort((a, b) => a[1] - b[1])[0]
      || (res.parts.some(p => p.part === m.part) ? inPart.sort((a, b) => b[1] - a[1])[0] : null);
    if (pick) {
      const [part, j] = pick[0].split('|'); m.part = part; m.step = +j; loss.set(pick[0], pick[1] - amt);
    } else { m.kind = 'note'; m.fix = m.fix || `−${amt}%`; delete m.amount; m.step = 0; }
    changed = true;
  }
  for (const m of marks) {
    if (m.kind !== 'deduct' && !res.parts.some(p => p.part === m.part)) { m.part = res.parts[0].part; changed = true; }
    if (m.kind !== 'deduct' && m.step != null && !ok(m)) { m.step = 0; changed = true; }
    const part = res.parts.find(p => p.part === m.part) || res.parts[0];
    if (!m.page) { m.page = part.page || res.firstPage || 1; changed = true; }
    if (!Array.isArray(m.box) || m.box.length < 4 || m.box.some(v => !isFinite(v))) {
      const y = +part.y || 200; m.box = [120, y, 420, y + 50]; changed = true;
    }
    const H = heightOf?.(m.page) || 1414;
    let [x0, y0, x1, y1] = m.box.map(Number);
    if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0];
    const w = Math.min(Math.max(x1 - x0, 12), 1000), hh = Math.min(Math.max(y1 - y0, 8), H);
    x0 = Math.max(0, Math.min(x0, 1000 - w)); y0 = Math.max(0, Math.min(y0, H - hh));
    const nb = [x0, y0, x0 + w, y0 + hh].map(Math.round);
    if (nb.some((v, i) => v !== m.box[i])) { m.box = nb; changed = true; }
  }
  if (G.normalize(res)) changed = true;     // every lost point shows on the page
  return changed;
};

/* A decision she made changes the step's score (G.score). The deduction marks on that step must say the same:
 * their amounts are set to what the chosen option deducts (proportionally, if there are several), a mark whose
 * deduction becomes 0 turns into a note, and with no mark at all a new one is added. Choosing again, or
 * undeciding, starts from the amounts Claude gave. */
/* points lost on a part with no deduction mark there to show it (a score set by hand, an old second look):
 * on the page she cannot see where they went. Per part: a part's marks often sit on its first step. */
G.unmarked = function (res) {
  const out = [];
  for (const p of res?.parts || []) {
    const lost = (p.steps || []).reduce((a, s) => a + Math.max(0, (+s.weight || 0) - (+s.score || 0)), 0);
    const marked = (res.marks || []).filter(m => m.part === p.part && m.kind === 'deduct').reduce((a, m) => a + (+m.amount || 0), 0);
    const ok = +(res.unmarkedOk || {})[p.part] || 0;      // she saw it and said it is fine
    const gap = Math.round((lost - marked) * 2) / 2;
    if (gap > 0.5 && Math.abs(gap - ok) > 0.01) out.push({ part: p.part, page: p.page || res.firstPage, y: +p.y || 300, lost, marked, gap,
      step: Math.max(0, (p.steps || []).findIndex(s => (+s.score || 0) < (+s.weight || 0))) });
  }
  return out;
};
/* a deduction mark for points that left a step with nothing on the page: beside the part's place in the margin side */
G.markFor = function (res, part, step, amount, why, extra) {
  const p = (res.parts || []).find(x => x.part === part); if (!p || !(amount > 0)) return null;
  const near = (res.marks || []).find(m => m.part === part && Array.isArray(m.box));
  const y = +p.y || 300;
  const m = { kind: 'deduct', page: near?.page || p.page || res.firstPage, part, step: step ?? 0, amount, fix: '', fixDir: 'rtl',
    box: near ? [near.box[0], near.box[3] + 8, near.box[2], near.box[3] + 52] : [520, y - 22, 760, y + 22], ...(extra || {}) };
  res.marks = res.marks || []; res.marks.push(m);
  const s = p.steps?.[step ?? 0]; if (s && why) s.why = why;
  return m;
};
/* ONE RULE for every result, applied on every save (her wish: never a deduction without a mark, never without a reason).
 * The scores are the truth (with her decisions); the deduction marks are made to show exactly what each part lost:
 * - a part lost more than its marks show → a mark for the rest, at the part's place (auto: she may move it)
 * - its marks show more than it lost → the marks shrink (the auto ones first); a mark at 0 becomes a note
 * Returns true if anything changed. */
G.normalize = function (res) {
  if (!res || !Array.isArray(res.parts)) return false;
  let changed = false;
  res.marks = (res.marks || []).filter(m => m && typeof m === 'object');
  const sc = G.score(res);
  for (const p of res.parts) {
    const eff = sc.parts.find(x => x.part === p.part); if (!eff) continue;
    if (G.isMissing(res, p)) {           // nothing on the page to mark: no box of its own (her report: empty boxes)
      const n0 = res.marks.length; res.marks = res.marks.filter(m => !(m.part === p.part && m.auto)); if (res.marks.length !== n0) changed = true;
      continue;
    }
    const lost = Math.max(0, eff.max - eff.got);
    const ds = res.marks.filter(m => m.part === p.part && m.kind === 'deduct');
    const gap = Math.round((lost - ds.reduce((a, m) => a + (+m.amount || 0), 0)) * 2) / 2;
    if (gap >= 0.5) {
      // the missing points go to the steps that lost them and have no mark for them; a step never shows more than it is worth
      let left = gap;
      eff.steps.forEach((st, k) => {
        if (left < 0.5) return;
        const need = Math.max(0, (+st.weight || 0) - (+st.score || 0) - ds.filter(m => (m.step ?? 0) === k).reduce((a, m) => a + (+m.amount || 0), 0));
        const t = Math.min(left, Math.round(need * 2) / 2); if (t < 0.5) return;
        const twin = ds.find(m => m.auto && (m.step ?? 0) === k);
        if (twin) twin.amount = (+twin.amount || 0) + t; else G.markFor(res, p.part, k, t, null, { auto: true });
        left -= t;
      });
      if (left >= 0.5) {      // the part's marks sit on other steps (a mark on the first step for the whole part): one more on the part
        const k = Math.max(0, eff.steps.findIndex(st => (+st.score || 0) < (+st.weight || 0)));
        const twin = ds.find(m => m.auto && (m.step ?? 0) === k);
        if (twin) twin.amount = (+twin.amount || 0) + left; else G.markFor(res, p.part, k, left, null, { auto: true });
      }
      changed = true;
    } else if (gap <= -0.5) {
      let over = -gap;
      const order = [...ds].sort((a, b) => (!!b.auto - !!a.auto) || (!!b.fromCheck - !!a.fromCheck));
      for (const m of order) {
        if (over <= 0) break;
        const t = Math.min(over, +m.amount || 0); if (!t) continue;
        m.amount = (+m.amount || 0) - t; over -= t;
        if (!m.amount) { if (m.auto) res.marks.splice(res.marks.indexOf(m), 1); else { m.kind = 'note'; delete m.amount; } }
      }
      changed = true;
    }
  }
  return changed;
};
const SAYS_RIGHT = /^\s*(נכון|תשובה נכונה)[.!]?\s*$/;
/* the reason a deduction shows in the margin: its own, else the explanation of the step that lost the points */
G.reasonOf = function (res, m) {
  if (m?.why && String(m.why).trim()) return String(m.why).trim();
  const p = (res.parts || []).find(x => x.part === m?.part); if (!p) return '';
  const lostSteps = (p.steps || []).map((st, k) => ({ st, k })).filter(x => (+x.st.score || 0) < (+x.st.weight || 0));
  const own = p.steps?.[m.step ?? 0];
  const cands = [...(lostSteps.some(x => x.k === (m.step ?? 0)) ? [own] : []), ...lostSteps.map(x => x.st)];
  for (const st of cands) if (st?.why && String(st.why).trim() && !SAYS_RIGHT.test(st.why) && !/^\s*נכון[,.]/.test(st.why)) return String(st.why).trim();
  if (m.fixDir === 'rtl' && m.fix && /[\u0590-\u05FF]/.test(m.fix)) return m.fix;
  return '';
};
/* deductions with no reason anywhere: she writes one before approving */
G.noReason = function (res) {
  return (res?.marks || []).map((m, i) => ({ m, i })).filter(x => x.m.kind === 'deduct' && +x.m.amount > 0 && !G.reasonOf(res, x.m));
};
/* the numbers of a question's deductions, in reading order (page, then top to bottom): ① on the page, ① in the margin */
/* the numbers on the page: every deduction and every note (her wish: a frame and a number, the margin says what
 * it is), in reading order. A part not answered has nothing on the page. */
G.deductNums = function (res) {
  const ds = (res?.marks || []).map((m, i) => ({ m, i })).filter(x => ((x.m.kind === 'deduct' && +x.m.amount > 0) || x.m.kind === 'note')
      && Array.isArray(x.m.box) && (x.m.edited || !G.isMissing(res, { part: x.m.part })))
    .sort((a, b) => (a.m.page || 0) - (b.m.page || 0) || (a.m.box?.[1] || 0) - (b.m.box?.[1] || 0));
  return new Map(ds.map((x, k) => [x.i, k + 1]));
};
/* texts written by Claude may still name a rule by its label ("לפי R10d"): she does not know those labels (her report) */
G.clean = function (t) {
  return String(t ?? '').replace(/\s*\(\s*(?:כלל\s*)?[A-Z]\d{1,2}[a-z]?\s*\)/g, '').replace(/(?:לפי|על פי|ע"פ)\s+(?:כלל\s+)?[A-Z]\d{1,2}[a-z]?\s*[,:]?\s*/g, '')
    .replace(/(^|\s)כלל\s+[A-Z]\d{1,2}[a-z]?/g, '$1הכלל').replace(/\s{2,}/g, ' ').trim();
};
/* a part the student did not answer at all: nothing on the page to mark, a line at the end of the question's notes */
const MISSING_RE = /לא נפתר|לא ענה|לא ענתה|לא נענה|לא הופיע|לא מופיע|חסר(?:ה)? (?:לגמרי|כולו|כולה)|הסעיף חסר|לא כתב(?:ה)? דבר/;
G.isMissing = function (res, p) {
  const rp = (res.parts || []).find(x => x.part === p.part) || p;
  if (rp.missing === true) return true;
  if (rp.missing === false) return false;
  const st = rp.steps || [];
  return st.length > 0 && st.every(s => !(+s.score > 0)) && st.some(s => +s.weight > 0) && st.filter(s => +s.weight > 0).every(s => MISSING_RE.test(String(s.why || '')));
};
/* the first sentence or two of a long explanation, for the margin */
G.short = function (t, max = 140) {
  const s = G.clean(t); if (s.length <= max) return s;
  let out = '';
  for (const part of s.split(/(?<=[.!?])\s+/)) { if ((out + ' ' + part).trim().length > max) break; out = (out + ' ' + part).trim(); }
  if (out) return out;
  const cut = s.slice(0, max).replace(/\s+\S*$/, ''); return cut + '…';
};
G.circled = n => n >= 1 && n <= 20 ? String.fromCharCode(0x245F + n) : `(${n})`;
G.applyDecision = function (res, d) {
  const p = (res.parts || []).find(x => x.part === d.part), st = p?.steps?.[d.step ?? 0];
  if (!st) return;
  const step = d.step ?? 0;
  res.marks = (res.marks || []).filter(m => !(m.fromDecision && m.part === d.part && (m.step ?? 0) === step));
  const ms = res.marks.filter(m => m.part === d.part && (m.step ?? 0) === step && (m.kind === 'deduct' || m.kind0 === 'deduct'));
  for (const m of ms) if (m.amount0 == null) { m.amount0 = m.kind === 'deduct' ? +m.amount || 0 : 0; m.kind0 = m.kind; }
  const o = d.chosen == null ? null : d.options?.[d.chosen];
  if (!o) { for (const m of ms) { m.kind = m.kind0; m.amount = m.amount0; } return; }
  const target = Math.max(0, Math.round(((+st.weight || 0) - (+o.score || 0)) * 2) / 2);
  if (!ms.length) {
    if (target > 0) G.markFor(res, d.part, step, target, null, { fromDecision: true });
    return;
  }
  const sum0 = ms.reduce((a, m) => a + m.amount0, 0);
  let left = target;
  ms.forEach((m, i) => {
    const a = i === ms.length - 1 ? left : Math.min(left, sum0 > 0 ? Math.round(m.amount0 * target / sum0 * 2) / 2 : (i === 0 ? target : 0));
    left -= a; const prev = +m.amount || 0; m.amount = Math.max(0, a); m.kind = m.amount > 0 ? 'deduct' : 'note';
    if (prev !== m.amount) G.renumber(st, prev, m.amount);
  });
};
/* After Claude answers again (her comment, a reread), her own decisions stay hers: Claude may not choose for her,
 * and what she chose is kept even if Claude dropped or rewrote that question. "except" = the one she just
 * answered in her own words, which Claude settles. */
/* After Claude answers her comment, a mark she placed or edited herself stays (her report: it vanished),
 * unless her comment was about that mark, Claude returned a mark in the same place, or Claude gave that step its points back.
 * Returns how many marks were put back. */
/* the text beside a part in the margin: the steps that lost points, and every step she put a mark on herself
 * (her text there must show, also with no deduction); nothing of that kind → the first explanation, or "נכון." */
/* Hebrew written beside a frame on the page: only a short one ("חובה סוגריים!"); a longer one is said in the margin */
G.heb = m => HEB.test(String(m?.fix || '')) && !m.edited && G.clean(m.fix).replace(/[^\u0590-\u05FF ]/g, '').trim().length > 16;
/* the margin line of one numbered mark: what the student reads beside its number */
G.markLine = function (res, m) {
  const t = G.markLine0(res, m);           // the amount is beside the number already: not again in words
  return t.replace(/[,;]?\s*ו?(?:על כך|לכן|ולכן)\s+(?:יורדים|ירדו|יורד|הורדו)\s+[\d.]+%\.?/g, '.').replace(/\.\s*\./g, '.').replace(/^\.\s*/, '').trim() || t;
};
G.markLine0 = function (res, m) {
  const p = (res.parts || []).find(x => x.part === m.part), st = p?.steps?.[m.step ?? 0];
  const w = String(m.why || '').trim();
  if (m.edited && w) return G.clean(w);                                                   // her words, whole
  const stepWhy = st && String(st.why || '').trim() && !SAYS_RIGHT.test(st.why) && !/^\s*נכון[,.]/.test(st.why) && (+st.score || 0) < (+st.weight || 0) ? st.why : '';
  if (m.kind === 'note') return G.short(w || (G.heb(m) ? G.clean(m.fix) : '') || stepWhy || 'הערה.', 160);
  const fresh = p && typeof p.note === 'string';                                           // graded since 23.12: the mark says it
  if (w && (fresh || w.length >= 30 || !stepWhy)) return G.short(w, 160);
  if (!stepWhy) return G.short(G.reasonOf(res, m) || 'חסר הסבר.', 160);
  return G.short(stepWhy, 160);                                                           // papers graded before: the step said it
};
G.marginLines = function (res, p, onPage) {
  /* onPage: the lines for that page only (her report, 26.12: the line of ⑤ stood on page 5 while ⑤ is on page 6).
   * On the part's own page: its note, its marks there and the steps with no mark; on a later page: its marks there. */
  /* her wish (23.12): beside each part its score (the title), one line on the part, then one short line per number
   * on the page: "① −5%: …" for a deduction, "② …" for a note. Nothing on what was simply right. */
  const rp = (res.parts || []).find(x => x.part === p.part) || p;
  const same = (a, b) => { const n = t => t.replace(/[\s.,:;!?"'״׳()−-]/g, ''); return n(a).includes(n(b)) || n(b).includes(n(a)); };
  if (G.isMissing(res, p) && !(res.marks || []).some(m => m.part === p.part && m.edited)) return ['הסעיף לא נפתר.'];
  const nums = G.deductNums(res);
  const home = onPage == null || onPage === p.page, there = m => onPage == null || (m.page != null && m.page !== p.page ? m.page === onPage : home);
  const ms = (res.marks || []).map((m, i) => ({ m, i })).filter(x => x.m.part === p.part && nums.has(x.i) && there(x.m)).sort((a, b) => nums.get(a.i) - nums.get(b.i));
  const rows = [];                                                                        // marks with the same line share it
  for (const { m, i } of ms) {
    const t = G.markLine(res, m), tag = `${G.circled(nums.get(i))}${m.kind === 'deduct' ? ` −${fmt(m.amount)}%` : ''}`;
    const r = rows.find(r => same(r.t, t)); if (r) r.tags.push(tag); else rows.push({ t, tags: [tag] });
  }
  const out = [];
  const note = String(rp.note || '').trim();
  if (home && note && !rows.some(r => same(r.t, note))) out.push(G.short(note, 160));
  for (const r of rows) out.push(`${r.tags.join(' ')}: ${r.t}`);
  if (!home) return out;
  // her own words on a mark with no number (a deduction she set to nothing), and a step that lost points with no mark
  const marked = new Set(ms.map(x => +(x.m.step ?? 0)));
  for (const m of res.marks || []) if (m.part === p.part && m.edited && m.kind !== 'ok' && !ms.some(x => x.m === m)) {
    const st = p.steps?.[m.step ?? 0], t = String(m.why || '').trim() || (st?.why && !SAYS_RIGHT.test(st.why) ? st.why : '');
    if (t && !out.some(u => same(u, t))) out.push(G.clean(t));
  }
  (p.steps || []).forEach((st, j) => { if ((+st.score || 0) < (+st.weight || 0) && !marked.has(j) && String(st.why || '').trim() && !out.some(u => same(u, st.why))) out.push(G.short(st.why, 160)); });
  return out;
};
G.keepHerMarks = function (before, after, except) {
  after.marks = after.marks || []; let n = 0;
  const near = (a, b) => a.page === b.page && Array.isArray(a.box) && Array.isArray(b.box)
    && Math.abs((a.box[0] + a.box[2]) - (b.box[0] + b.box[2])) / 2 < 60 && Math.abs((a.box[1] + a.box[3]) - (b.box[1] + b.box[3])) / 2 < 40;
  (before.marks || []).forEach((m, i) => {
    if (i === except || !m.edited || m.kind === 'ok' || !Array.isArray(m.box)) return;
    if (after.marks.some(x => near(x, m))) return;
    if (m.kind === 'deduct' && +m.amount > 0) {
      const st = after.parts?.find(p => p.part === m.part)?.steps?.[m.step ?? 0];
      if (!st || (+st.weight || 0) - (+st.score || 0) < +m.amount - 1e-9) return;
    }
    after.marks.push(JSON.parse(JSON.stringify(m))); n++;
  });
  return n;
};
G.keepHerDecisions = function (before, after, except) {
  const mine = (before.pending || []).filter(d => d.chosen != null && (d.by === 'her' || d.by == null));   // older papers have no "by": what was chosen there was hers
  after.pending = (after.pending || []).map(d => { const c = { ...d }; delete c.chosen; delete c.by; return c; });
  for (const d of mine) {
    if (except && d.part === except.part && d.text === except.text) continue;
    const same = after.pending.find(x => x.part === d.part && (x.step ?? 0) === (d.step ?? 0));
    if (same) Object.assign(same, { text: d.text, options: d.options, chosen: d.chosen, by: 'her', step: d.step });
    else after.pending.push({ ...d });
  }
  for (const d of after.pending) if (d.chosen != null) G.applyDecision(after, d);
  return after;
};
/* Each step's deduction marks add up to what the step lost (weight − score). Used after a rubric correction,
 * where weights change. Steps with her decision are left alone (applyDecision handles those). */
G.syncMarks = function (res) {
  const decided = new Set((res.pending || []).filter(d => d.chosen != null).map(d => d.part + '|' + (d.step ?? 0)));
  for (const p of res.parts || []) (p.steps || []).forEach((st, j) => {
    if (decided.has(p.part + '|' + j)) return;
    const ms = (res.marks || []).filter(m => m.kind === 'deduct' && m.part === p.part && (m.step ?? 0) === j);
    if (!ms.length) return;
    const target = Math.max(0, Math.round(((+st.weight || 0) - (+st.score || 0)) * 2) / 2), sum = ms.reduce((a, m) => a + (+m.amount || 0), 0);
    if (Math.abs(sum - target) < 0.25) return;
    let left = target;
    ms.forEach((m, i) => { const old = +m.amount || 0, a = i === ms.length - 1 ? left : Math.min(left, sum > 0 ? Math.round(old * target / sum * 2) / 2 : 0); left -= a;
      m.amount = Math.max(0, a); if (old && m.amount !== old) G.renumber(st, old, m.amount); if (!m.amount) m.kind = 'note'; });
  });
};
/* the explanation for the student names the old amount: put the new one in its place ("יורדים 4%" → "יורדים 2%") */
G.renumber = function (st, from, to) {
  if (!st?.why || from === to) return;
  const re = new RegExp('(^|[^0-9.])' + String(from).replace('.', '\\.') + '%', 'g');
  st.why = st.why.replace(re, (m, a) => a + fmt(to) + '%');
};
/* what a decision's option gives the whole part, to show beside the option */
G.partWith = function (res, d, j) {
  const sc = G.score({ ...res, pending: (res.pending || []).map(x => x === d ? { ...x, chosen: j } : x) });
  const p = sc.parts.find(x => x.part === d.part);
  return p ? { got: p.got, max: p.max } : null;
};

/* ------------------------------------------------------------ scoring */
G.score = function (res) {
  const parts = (res.parts || []).map(p => ({ ...p, steps: (p.steps || []).map(s => ({ ...s })) }));
  (res.pending || []).forEach(d => {
    if (d.chosen == null) return;
    const o = d.options?.[d.chosen]; const p = parts.find(x => x.part === d.part);
    if (o && p && p.steps[d.step]) p.steps[d.step].score = o.score;
  });
  let pct = 0;
  for (const p of parts) { p.got = p.steps.reduce((a, s) => a + (+s.score || 0), 0); p.max = p.steps.reduce((a, s) => a + (+s.weight || 0), 0); pct += p.got; }
  return { parts, pct: Math.max(0, Math.min(100, pct)) };
};
/* How an exam is graded is decided for every exam anew (her rule A1): the tracks a student may take,
 * how many questions each counts and how many points each question is worth.
 * ex.scheme = { tracks: [{ id, name, n, pts: { "<q>": points } | null }], def: id }.
 * Exams from before keep working: no scheme means מבחן (3 × ⅓) or מתכונת (5 × 20), ex.track the default. */
G.scheme = function (ex) {
  const sc = ex && ex.scheme;
  if (sc && Array.isArray(sc.tracks) && sc.tracks.length) {
    const tracks = sc.tracks.filter(t => t && +t.n > 0).map(t => ({ id: String(t.id), name: t.name || '', n: +t.n, pts: t.pts || null }));
    if (tracks.length) return { tracks, def: tracks.some(t => t.id === sc.def) ? sc.def : tracks[0].id };
  }
  return { tracks: [{ id: 'exam', name: 'מבחן', n: 3, pts: null }, { id: 'full', name: 'מתכונת', n: 5, pts: null }], def: (ex && ex.track) === 'full' ? 'full' : 'exam' };
};
/* what question q is worth in a track: her number for it, or an equal share of 100 */
G.qPoints = function (t, q) {
  const v = t && t.pts ? +t.pts[String(q)] : NaN;
  return v > 0 ? v : 100 / ((t && t.n) || 3);
};
/* a short Hebrew line for one track, e.g. "מתכונת: 5 שאלות, 20 נקודות לכל שאלה" */
G.trackText = function (t) {
  const vals = t.pts ? Object.values(t.pts).map(Number).filter(v => v > 0) : [];
  const same = !vals.length || vals.every(v => Math.abs(v - 100 / t.n) < 0.01);
  const each = same ? (Math.abs(100 / t.n - Math.round(100 / t.n)) < 0.01 ? `${Math.round(100 / t.n)} נקודות לכל שאלה` : `כל שאלה ${t.n === 3 ? '⅓' : fmt(100 / t.n) + ' נקודות'}`)
    : 'ניקוד שונה לכל שאלה: ' + Object.entries(t.pts).filter(([, v]) => +v > 0).map(([q, v]) => `שאלה ${q}: ${fmt(+v)}`).join(', ');
  return `${t.name ? t.name + ': ' : ''}${t.n === 1 ? 'שאלה אחת' : t.n + ' שאלות'}, ${each}`;
};
/* The paper's grade.
 * stu.track: the track chosen for this student ('acc' with stu.acc.n: an accommodation, fewer questions).
 * No choice: the only track whose count matches the questions answered; else the exam's default, and
 * "ask" tells the teacher to choose. More questions than the track counts: as in the בגרות, the first ones
 * in the order they were written count (the מפמ״ר circular), unless she chose the best ones (stu.extra);
 * until she chooses, "ask" is on. The rest were graded for learning only ("extra"). Fewer: missing ones are 0. */
G.grade = function (results, stu, ex) {
  if (typeof stu === 'string' || stu == null) stu = { track: stu || null };                 // older callers
  if (typeof ex === 'string' || ex == null) ex = { track: ex || null };
  const sc = G.scheme(ex);
  const qs = Object.values(results || {}).filter(r => r && r.parts);
  const n = qs.length;
  const acc = stu.track === 'acc' && +(stu.acc && stu.acc.n) > 0 ? { id: 'acc', name: 'הקלה', n: +stu.acc.n, pts: null } : null;
  const chosen = acc || sc.tracks.find(t => t.id === stu.track) || null;
  const fits = sc.tracks.filter(t => t.n === n);
  const t = chosen || (fits.length === 1 ? fits[0] : sc.tracks.find(x => x.id === sc.def));
  // the order of writing: by the page where a question starts, then by its height on that page
  const pos = r => [(+r.firstPage || 99), +(((r.parts || []).find(p => +p.page === +r.firstPage) || {}).y) || 0, +r.q || 0];
  const order = [...qs].sort((a, b) => { const x = pos(a), y = pos(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; }).map(r => r.q);
  const calc = (tr, how) => {
    const all = qs.map(r => { const pts = G.qPoints(tr, r.q); return { q: r.q, pct: G.score(r).pct, pts, got: G.score(r).pct * pts / 100 }; });
    const best = how === 'best' ? [...all].sort((a, b) => b.got - a.got || a.q - b.q).slice(0, tr.n)
      : order.slice(0, tr.n).map(q => all.find(x => x.q === q));
    const keep = new Set(best.map(x => x.q));
    const exact = best.reduce((a, x) => a + x.got, 0);
    return { exact, round: Math.min(100, Math.ceil(exact - 1e-9)), extra: all.filter(x => !keep.has(x.q)).map(x => x.q), pts: Object.fromEntries(all.map(x => [x.q, x.pts])) };
  };
  const how = stu.extra === 'best' ? 'best' : 'first';
  const over = n > t.n;
  const c = calc(t, how);
  const options = sc.tracks.map(tr => ({ id: tr.id, name: tr.name, n: tr.n, round: calc(tr, how).round }));
  if (acc) options.push({ id: 'acc', name: 'הקלה', n: acc.n, round: c.round });
  return { n, track: t.id, name: t.name, want: t.n, exact: c.exact, round: c.round, extra: c.extra, pts: c.pts,
    points: q => G.qPoints(t, q), ask: (!chosen && sc.tracks.length > 1 && fits.length !== 1) || (over && !stu.extra),
    off: n !== t.n, options, acc: acc ? acc.n : null,
    how, extraAsk: over && !stu.extra, byHow: over ? { first: calc(t, 'first').round, best: calc(t, 'best').round } : null };
};
G.fmt = n => fmt(n);
/* ------------------------------------------------------------ ink map, for placing labels */
const INK = new WeakMap();
const LAB = new Map();                  // where each label was put, so it stays there              // the ink of a page never changes: compute it once
function inkMap(page) {
  const hit = INK.get(page); if (hit) return { ...hit, taken: [] };
  const w = 500, h = Math.round(page.height * w / page.width);          // 2 page units per cell
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(page, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, ink = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mn = Math.min(r, g, b);
    // pen: dark, or clearly blue/red; the printed grid is pale, so it does not count
    ink[i] = (mn < 150) || (b - r > 45 && r < 185) || (r - g > 70 && g < 170) ? 1 : 0;
  }
  const M = { w, h, k: w / 1000, ink }; INK.set(page, M);
  return { ...M, taken: [] };
}
function inkIn(M, x0, y0, x1, y1) {
  const a = Math.max(0, Math.floor(x0 * M.k)), b = Math.min(M.w - 1, Math.ceil(x1 * M.k));
  const c = Math.max(0, Math.floor(y0 * M.k)), d = Math.min(M.h - 1, Math.ceil(y1 * M.k));
  let n = 0; for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) n += M.ink[y * M.w + x];
  return n;
}
const hit = (r, s) => r[0] < s[2] && s[0] < r[2] && r[1] < s[3] && s[1] < r[3];
function place(M, w, h, prefs, avoid = [], far = 260) {   // nearest free spot to the preferred points
  let best = null;
  for (const [px, py] of prefs) for (let rad = 0; rad <= far; rad += 8) {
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

/* ------------------------------------------------------------ math as in Word (her report)
 * A short formula beside a mark, typed in a linear form, is set the way Word's equation editor shows it:
 *   a/b and (x+1)/(x−1) → a stacked fraction · x^2, e^(x+1), a_n → raised and lowered
 *   √x, √(x+1) → a root with its bar · ∫_(0)^(2) f(x)dx, and the older ∫(0→2) → an integral with its limits
 * Letters are italic, numbers and function names upright. Text without any of / ^ _ √ ∫ is drawn as before. */
const MATHFONT = '"Cambria Math","STIX Two Math","STIX Two Text","Times New Roman",serif';
const FUNCS = /^(sin|cos|tan|cot|ln|log|lim|exp|max|min|arcsin|arccos|arctan)/;
const OPS = /^[=<>≤≥≠≈+−\-×·→±∓≅]$/;
const SCRIPTS = '′″\'²³⁰¹⁴⁵⁶⁷⁸⁹ⁿ⁺⁻₀₁₂₃₄₅₆₇₈₉ₙₘ₊₋';
G.isMath = t => /[\/^_√∫]/.test(String(t || '')) && !HEB.test(String(t || ''));
G.mathParse = function (src) {
  const s = String(src); let i = 0;
  const atom = () => {                                     // one number, letter, function name or sign
    let m = s.slice(i).match(/^\d+(?:[.,]\d+)?/); if (m) { i += m[0].length; return { t: 'tx', s: m[0] }; }
    m = s.slice(i).match(FUNCS); if (m) { i += m[0].length; return { t: 'tx', s: m[0] }; }
    let c = s[i++];
    if (/[A-Za-zα-ωΑ-Ω]/.test(c)) { while (i < s.length && SCRIPTS.includes(s[i])) c += s[i++]; return { t: 'tx', s: c, it: 1 }; }
    return { t: 'tx', s: c };
  };
  const arg = () => {                                      // what a ^ _ / or √ takes: a group without its parentheses, or one atom
    while (s[i] === ' ') i++;
    if (s[i] === '(') { i++; const r = row(')'); i++; return r; }
    if (s[i] === '-' || s[i] === '−') { i++; return [{ t: 'tx', s: '−' }, ...arg()]; }
    if (s[i] === '√' || s[i] === '∫') return [one()];
    return i < s.length ? [atom()] : [];
  };
  const unwrap = it => it.t === 'par' ? it.row : [it];
  function one(items) {
    const c = s[i];
    if (c === '(') { i++; const r = row(')'); if (s[i] === ')') i++; return { t: 'par', row: r }; }
    if (c === '√') { i++; return { t: 'sqrt', row: arg() }; }
    if (c === '∫') {
      i++; let lo = null, hi = null;
      const m = s.slice(i).match(/^\(([^()]*)→([^()]*)\)/);
      if (m) { i += m[0].length; lo = G.mathParse(m[1]); hi = G.mathParse(m[2]); }
      else for (let k = 0; k < 2; k++) { if (s[i] === '_') { i++; lo = arg(); } else if (s[i] === '^') { i++; hi = arg(); } }
      return { t: 'int', lo, hi };
    }
    return atom();
  }
  function row(stop) {
    const items = [];
    while (i < s.length && s[i] !== stop) {
      const c = s[i];
      if ((c === '^' || c === '_') && items.length) {
        i++; const a = arg(), base = items.pop();
        if (c === '^' && base.t === 'sub') items.push({ t: 'ss', base: base.base, sub: base.a, sup: a });
        else if (c === '_' && base.t === 'sup') items.push({ t: 'ss', base: base.base, sub: a, sup: base.a });
        else items.push({ t: c === '^' ? 'sup' : 'sub', base, a });
      } else if (c === '/' && items.length) {
        i++; while (items.length && items[items.length - 1].s === ' ') items.pop();
        const num = items.pop(); items.push({ t: 'frac', num: num ? unwrap(num) : [], den: arg() });
      } else {
        const it = one(items), last = items.filter(x => x.s !== ' ').pop();
        if (it.t === 'tx' && /^[-−+±]$/.test(it.s) && (!last || (last.t === 'tx' && OPS.test(last.s)))) it.un = 1;   // a sign, as in −b: no spaces
        items.push(it);
      }
    }
    return items;
  }
  return row(null);
};
/* measure and draw a parsed formula: px = the font size in canvas pixels; returns {w, asc, desc, draw(ctx, x, baseline)} */
G.mathBox = function (ctx, tree, px) {
  const setF = (sz, it) => { ctx.font = `${it ? 'italic ' : ''}500 ${sz}px ${MATHFONT}`; };
  const ROW = (items, sz) => {
    const bs = items.map(it => BOX(it, sz));
    const w = bs.reduce((a, b) => a + b.w, 0), asc = Math.max(sz * .72, ...bs.map(b => b.asc)), desc = Math.max(sz * .22, ...bs.map(b => b.desc));
    return { w, asc, desc, draw: (x, y) => { let cx = x; for (const b of bs) { b.draw(cx, y); cx += b.w; } } };
  };
  const BOX = (it, sz) => {
    if (it.t === 'tx') {
      const op = !it.un && OPS.test(it.s), str = op ? ` ${it.s === '-' ? '−' : it.s} ` : it.s;
      // an italic f leans past its own width and runs into what follows, as in f(e) (her report): give it room
      setF(sz, it.it); const w = ctx.measureText(str).width * (op ? .8 : 1) + (it.it && /[fj]$/.test(str) ? sz * .12 : 0);
      return { w, asc: sz * .72, desc: sz * .22, draw: (x, y) => { setF(sz, it.it); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(str, x + (op ? -ctx.measureText(str).width * .1 : 0), y); } };
    }
    if (it.t === 'sup' || it.t === 'sub' || it.t === 'ss') {
      const b = BOX(it.base, sz), sup = it.t === 'sub' ? null : ROW(it.t === 'ss' ? it.sup : it.a, sz * .68), sub = it.t === 'sup' ? null : ROW(it.t === 'ss' ? it.sub : it.a, sz * .68);
      const up = b.asc - sz * .3, dn = sz * .18;
      return { w: b.w + Math.max(sup?.w || 0, sub?.w || 0) + sz * .04,
        asc: Math.max(b.asc, sup ? up + sup.asc : 0), desc: Math.max(b.desc, sub ? dn + sub.desc : 0),
        draw: (x, y) => { b.draw(x, y); if (sup) sup.draw(x + b.w + sz * .03, y - up); if (sub) sub.draw(x + b.w + sz * .03, y + dn); } };
    }
    if (it.t === 'frac') {
      const n = ROW(it.num, sz * .82), d = ROW(it.den, sz * .82), ax = sz * .3, g = sz * .14, w = Math.max(n.w, d.w) + sz * .3;
      return { w: w + sz * .1, asc: ax + g + n.desc + n.asc, desc: g + d.asc + d.desc - ax,
        draw: (x, y) => {
          ctx.lineWidth = Math.max(1, sz * .06); ctx.beginPath(); ctx.moveTo(x + sz * .05, y - ax); ctx.lineTo(x + sz * .05 + w, y - ax); ctx.stroke();
          n.draw(x + sz * .05 + (w - n.w) / 2, y - ax - g - n.desc); d.draw(x + sz * .05 + (w - d.w) / 2, y - ax + g + d.asc);
        } };
    }
    if (it.t === 'sqrt') {
      const r = ROW(it.row, sz), lead = sz * .62, top = r.asc + sz * .14;
      return { w: lead + r.w + sz * .12, asc: top + sz * .06, desc: r.desc,
        draw: (x, y) => {
          ctx.lineWidth = Math.max(1, sz * .065); ctx.lineJoin = 'round'; ctx.beginPath();
          ctx.moveTo(x + sz * .04, y - sz * .3); ctx.lineTo(x + sz * .17, y - sz * .38); ctx.lineTo(x + sz * .34, y + r.desc * .8);
          ctx.lineTo(x + lead - sz * .08, y - top); ctx.lineTo(x + lead + r.w + sz * .06, y - top); ctx.stroke();
          r.draw(x + lead, y);
        } };
    }
    if (it.t === 'par') {
      const r = ROW(it.row, sz), tall = r.asc + r.desc > sz * 1.25, pw = sz * (tall ? .36 : .33);
      if (!tall) { const a = BOX({ t: 'tx', s: '(' }, sz), b = BOX({ t: 'tx', s: ')' }, sz);
        return { w: a.w + r.w + b.w, asc: r.asc, desc: r.desc, draw: (x, y) => { a.draw(x, y); r.draw(x + a.w, y); b.draw(x + a.w + r.w, y); } }; }
      const curve = (x, y, dir) => { ctx.lineWidth = Math.max(1, sz * .06); ctx.beginPath(); const x0 = x + (dir > 0 ? pw * .75 : pw * .25), x1 = x + (dir > 0 ? pw * .1 : pw * .9);
        ctx.moveTo(x0, y - r.asc); ctx.quadraticCurveTo(x1, y - r.asc + (r.asc + r.desc) / 2, x0, y + r.desc); ctx.stroke(); };
      return { w: r.w + 2 * pw, asc: r.asc + sz * .04, desc: r.desc + sz * .04, draw: (x, y) => { curve(x, y, 1); r.draw(x + pw, y); curve(x + pw + r.w, y, -1); } };
    }
    if (it.t === 'int') {
      const big = sz * 1.55, lo = it.lo && ROW(it.lo, sz * .62), hi = it.hi && ROW(it.hi, sz * .62);
      setF(big, 0); const iw = ctx.measureText('∫').width;
      const lim = Math.max(lo?.w || 0, hi?.w || 0);
      return { w: iw + lim + sz * .3, asc: big * .8 + (hi ? sz * .1 : 0), desc: big * .32 + (lo ? sz * .1 : 0),
        draw: (x, y) => {
          setF(big, 0); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText('∫', x, y + big * .22);
          if (hi) hi.draw(x + iw * 1.0, y - big * .6); if (lo) lo.draw(x + iw * .72, y + big * .36);
        } };
    }
    return BOX({ t: 'tx', s: '' }, sz);
  };
  return ROW(tree, px);
};

/* Hebrew with math inside it, as the teacher asked: the sentence runs right to left, each formula sits in it set as
 * in Word, and the Hebrew goes on right after it. A formula is never cut: if it does not fit, the whole formula
 * moves to the next line (only one wider than the whole line is broken, at its spaces).
 * o: { font, size (px), lineH (px), mathPx, width (px) }. Returns { lines, w, h }; draw with G.drawFlow. */
G.flow = function (ctx, text, o) {
  ctx.save(); ctx.font = o.font;
  const spW = ctx.measureText(' ').width, W = o.width ?? Infinity;
  const tAsc = Math.min(o.size * 0.95, o.lineH * 0.8), tDesc = o.lineH - tAsc;
  const lines = []; let cur = null;
  const newLine = () => { cur = { items: [], w: 0, asc: tAsc, desc: tDesc }; lines.push(cur); };
  const add = (it, force) => {
    const gap = cur.items.length && it.sp ? spW : 0;
    if (cur.items.length && (force || cur.w + gap + it.w > W)) { newLine(); return add({ ...it, sp: false }); }
    it.gap = cur.items.length ? gap : 0; cur.items.push(it); cur.w += it.gap + it.w;
    cur.asc = Math.max(cur.asc, it.asc ?? tAsc); cur.desc = Math.max(cur.desc, it.desc ?? tDesc);
  };
  const ltrText = (t, sp) => {                 // plain left-to-right text (x = 2, AC, 10%); broken at its spaces only if wider than the line
    const w = ctx.measureText(t).width;
    if (w <= W) return add({ kind: 'ltr', t, w, sp });
    let piece = '';
    for (const word of t.split(' ')) {
      const tryT = piece ? piece + ' ' + word : word;
      if (piece && ctx.measureText(tryT).width > W) { add({ kind: 'ltr', t: piece, w: ctx.measureText(piece).width, sp }, true); piece = word; sp = true; } else piece = tryT;
    }
    if (piece) add({ kind: 'ltr', t: piece, w: ctx.measureText(piece).width, sp }, true);
  };
  for (const raw of String(text ?? '').split(/\n+/)) {
    const line = raw.replace(/\s+/g, ' ').trim(); if (!line) continue;
    newLine();
    let last = 0, m; const re = new RegExp(ISO.source, 'g');
    const heb = (t, sp0) => { t.split(' ').forEach((wd, i) => { if (!wd) return; ctx.font = o.font; add({ kind: 'heb', t: wd, w: ctx.measureText(wd).width, sp: i ? true : sp0 }); }); };
    const runs = [];
    for (const part of line.split(/(:\s+)/)) {          // a label's colon ends a run, as in G.iso
      if (/^:\s+$/.test(part)) { runs.push({ heb: ':', after: true }); continue; }
      last = 0; re.lastIndex = 0;
      while ((m = re.exec(part))) { if (m.index > last) runs.push({ heb: part.slice(last, m.index) }); runs.push({ ltr: m[0] }); last = m.index + m[0].length; }
      if (last < part.length) runs.push({ heb: part.slice(last) });
    }
    let prevSp = false;
    runs.forEach((r, i) => {
      if (r.heb != null) {
        const t = r.heb; const sp0 = /^\s/.test(t) || (r.after === undefined && i > 0 && runs[i - 1].after);
        const trimmed = t.trim();
        if (trimmed) heb(trimmed, i > 0 && (sp0 || /^\s/.test(t)));
        prevSp = /\s$/.test(t) || !!r.after; return;
      }
      const sp = i > 0 && prevSp; prevSp = false;
      const t = r.ltr;
      const mb = (G.isMath(t) || /[A-Za-z]|[=<>≤≥≠≈+−×÷±]/.test(t)) && !HEB.test(t) ? (() => { const b = G.mathBox(ctx, G.mathParse(t), o.mathPx); ctx.font = o.font; return b; })() : null;
      if (mb && mb.w <= W) add({ kind: 'math', t, mb, w: mb.w, asc: mb.asc + 2, desc: mb.desc + 2, sp });
      else { ctx.font = o.font; ltrText(mb ? G.uniScripts(t) : t, sp); }
    });
  }
  ctx.restore();
  const h = lines.reduce((a, l) => a + l.asc + l.desc, 0), w = lines.reduce((a, l) => Math.max(a, l.w), 0);
  return { lines, w, h, font: o.font };
};
/* draws a flow with its right edge at `right` and its top at `top` (canvas px); returns the height */
G.drawFlow = function (ctx, f, right, top) {
  ctx.save(); ctx.font = f.font; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'right';
  let y = top;
  for (const l of f.lines) {
    const base = y + l.asc; let xr = right;
    for (const it of l.items) {
      xr -= it.gap;
      if (it.kind === 'math') { ctx.save(); ctx.direction = 'ltr'; ctx.strokeStyle = ctx.fillStyle; it.mb.draw(xr - it.w, base); ctx.restore(); ctx.font = f.font; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'right'; }
      else { ctx.direction = it.kind === 'heb' ? 'rtl' : 'ltr'; ctx.fillText(it.t, xr, base); }
      xr -= it.w;
    }
    y += l.asc + l.desc;
  }
  ctx.restore();
  return y - top;
};
/* inside a Hebrew sentence a short power or index becomes a raised or lowered character: q^4 → q⁴, a_1 → a₁, e^(−2) → e⁻² */
const SUPC = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', x: 'ˣ', k: 'ᵏ', m: 'ᵐ', t: 'ᵗ', a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ' };
const SUBC = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '−': '₋', '(': '₍', ')': '₎', n: 'ₙ', m: 'ₘ', k: 'ₖ', i: 'ᵢ', j: 'ⱼ', x: 'ₓ', a: 'ₐ', e: 'ₑ', t: 'ₜ' };
G.uniScripts = t => String(t ?? '').replace(/([\^_])(?:\(([^()]{1,8})\)|([−-]?[0-9]+|[a-z]))/g, (m, k, g, a) => {
  const src = g ?? a, map = k === '^' ? SUPC : SUBC;
  return [...src].every(c => map[c]) ? [...src].map(c => map[c]).join('') : m;
});

/* ------------------------------------------------------------ render one page */
/* ------------------------------------------------------------ render one page
 * ress: the graded questions (results) that have anything on this page.
 * Returns {canvas, layout}: layout[i] = {key:"q:index", rect:[x0,y0,x1,y1]} in page units, for clicking. */
G.MARGIN = MARGIN;
G.render = function (page, pageNo, ress, opts = {}) {
  const U = page.width / 1000, Hu = page.height / U, Wm = 1000 + MARGIN;
  const c = document.createElement('canvas'); c.width = Math.round(Wm * U); c.height = page.height;
  const x = c.getContext('2d'), layout = [];
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(page, MARGIN * U, 0);
  x.strokeStyle = RED; x.lineWidth = 2 * U; x.beginPath(); x.moveTo((MARGIN - 8) * U, 20 * U); x.lineTo((MARGIN - 8) * U, (Hu - 20) * U); x.stroke();
  const M = inkMap(page);
  const P = (ux, uy) => [(MARGIN + ux) * U, uy * U];
  /* areas not graded: on her copy only (her wish, 23.12), a gray hatched frame; a whole page is one frame on all of it */
  /* "grade only here" (her wish): everything outside the frames is gray, and each frame is green */
  const onlyA = opts.review ? (opts.skip || []).filter(a => a.kind === 'only' && Array.isArray(a.box)) : [];
  if (onlyA.length) {
    const [px0, py0] = P(0, 0), [px1, py1] = P(1000, Hu);
    x.save(); x.beginPath(); x.rect(px0, py0, px1 - px0, py1 - py0);
    for (const a of onlyA) { const [ax, ay] = P(a.box[0], a.box[1]), [bx, by] = P(a.box[2], a.box[3]); x.rect(ax, ay, bx - ax, by - ay); }
    x.fillStyle = 'rgba(90,90,90,.16)'; x.fill('evenodd'); x.restore();
    for (const a of onlyA) {
      const [ax, ay] = P(a.box[0], a.box[1]), [bx, by] = P(a.box[2], a.box[3]);
      x.strokeStyle = a.sel ? 'rgba(31,95,191,.9)' : 'rgba(17,112,61,.85)'; x.lineWidth = 3 * U; x.setLineDash([12 * U, 8 * U]); x.strokeRect(ax, ay, bx - ax, by - ay); x.setLineDash([]);
      const t = 'לבדוק רק כאן'; x.font = `700 ${18 * U}px ${FONT}`; const w = x.measureText(t).width + 16 * U;
      x.fillStyle = a.sel ? 'rgba(31,95,191,.95)' : 'rgba(17,112,61,.9)'; x.fillRect(ax, ay, w, 28 * U);
      x.fillStyle = '#fff'; x.textAlign = 'right'; x.textBaseline = 'middle'; x.direction = 'rtl'; x.fillText(t, ax + w - 8 * U, ay + 14 * U);
    }
  }
  if (opts.review) for (const a of (opts.skip || []).filter(a => a.kind !== 'only')) {
    const b = Array.isArray(a.box) ? a.box : [6, 6, 994, Hu - 6], [x0, y0] = P(b[0], b[1]), [x1, y1] = P(b[2], b[3]);
    x.save(); x.fillStyle = a.sel ? 'rgba(31,95,191,.10)' : 'rgba(90,90,90,.13)'; x.fillRect(x0, y0, x1 - x0, y1 - y0);
    x.beginPath(); x.rect(x0, y0, x1 - x0, y1 - y0); x.clip(); x.strokeStyle = 'rgba(90,90,90,.22)'; x.lineWidth = 2 * U;
    for (let d = -(y1 - y0); d < x1 - x0; d += 26 * U) { x.beginPath(); x.moveTo(x0 + d, y1); x.lineTo(x0 + d + (y1 - y0), y0); x.stroke(); }
    x.restore();
    x.strokeStyle = a.sel ? 'rgba(31,95,191,.9)' : 'rgba(70,70,70,.75)'; x.lineWidth = 3 * U; x.setLineDash([12 * U, 8 * U]); x.strokeRect(x0, y0, x1 - x0, y1 - y0); x.setLineDash([]);
    const t = `לא נבדק${a.box ? '' : ': כל הדף'}${a.why ? ' · ' + a.why : ''}`;
    x.font = `700 ${18 * U}px ${FONT}`; const w = x.measureText(t).width + 16 * U;
    x.fillStyle = a.sel ? 'rgba(31,95,191,.95)' : 'rgba(60,60,60,.85)'; x.fillRect(x0, y0, w, 28 * U);     // the left corner: the page number sits on the right
    x.fillStyle = '#fff'; x.textAlign = 'right'; x.textBaseline = 'middle'; x.direction = 'rtl'; x.fillText(t, x0 + w - 8 * U, y0 + 14 * U);
  }
  const font = (s, b) => `${b ? 700 : 500} ${s * U}px ${FONT}`;
  const tw = (t, s, b) => { x.font = font(s, b); return x.measureText(t).width / U; };
  const all = [];
  for (const res of ress) { const sc = G.score(res), nums = G.deductNums(res); (res.marks || []).forEach((m, i) => { if (m.page === pageNo && Array.isArray(m.box)) all.push({ m, key: `${res.q}:${i}`, got: sc.parts.find(p => p.part === m.part)?.got, num: nums.get(i), res }); }); }
  const boxes = all.filter(a => a.m.kind !== 'ok').map(a => a.m.box);
  const held = new Map();
  for (const { m, key } of all) for (const kind of ['fix', 'amt', 'ok']) {
    const ck = `${pageNo}|${key}|${kind}|${m.box.map(Math.round).join(',')}`, was = LAB.get(ck);
    if (was) { held.set(ck, was.r); M.taken.push(was.r); }
  }

  function rect(b, col) {
    const [x0, y0] = P(b[0] - 7, b[1] - 7), [x1, y1] = P(b[2] + 7, b[3] + 7);
    x.strokeStyle = col; x.lineWidth = 2.2 * U; x.beginPath(); x.roundRect(x0, y0, x1 - x0, y1 - y0, 10 * U); x.stroke();
  }
  function label(text, size, col, near, o = {}) {
    const mb = o.math ? G.mathBox(x, G.mathParse(text), size * 1.3 * U) : null;   // a formula set as in Word
    // Hebrew with a formula inside it: the formula is set as in Word, in its place in the sentence
    // a long Hebrew note goes on two lines or more rather than off the edge of the page (her report: only its end showed)
    const WRAP = 440, long = !mb && o.dir === 'rtl' && tw(text, size, o.bold) > WRAP;
    const fl = !mb && o.dir === 'rtl' && (long || (String(text).match(new RegExp(ISO.source, 'g')) || []).some(G.isMath))
      ? G.flow(x, text, { font: font(size, o.bold), size: size * U, lineH: size * 1.35 * U, mathPx: size * 1.15 * U, width: long ? WRAP * U : undefined }) : null;
    const w = mb ? mb.w / U + 12 : fl ? fl.w / U + 10 : tw(text, size, o.bold) + 10,
      h = mb ? Math.max(size * 1.35, (mb.asc + mb.desc) / U + 8) : fl ? Math.max(size * 1.35, fl.h / U + 4) : size * 1.35;
    const [a, b, cc, d] = near, cy = (b + d) / 2 - h / 2;
    const prefs = [[cc + 14, cy], [a - w - 14, cy], [a, d + 10], [a, b - h - 10]];
    // a label keeps its place while its mark stays where it is: editing another mark must not move it
    const ck = o.ck ? `${pageNo}|${o.ck}|${near.map(Math.round).join(',')}` : null, was = ck && LAB.get(ck), mine = ck && held.get(ck);
    let r;
    if (mine) M.taken.splice(M.taken.indexOf(mine), 1);          // its own held place is not in its way
    if (was && Math.abs(was.w - w) < 0.5 && was.h === h && !M.taken.some(t => t[0] < was.r[2] && was.r[0] < t[2] && t[1] < was.r[3] && was.r[1] < t[3])) { r = was.r; M.taken.push(r); }
    else { r = place(M, w, h, was ? [[was.r[0], was.r[1]], ...prefs] : prefs, boxes, o.near ? 120 : o.far ? 300 : 260); if (ck) LAB.set(ck, { r, w, h }); }
    if (o.bg !== false) { const [p0, p1] = P(r[0], r[1]); x.fillStyle = 'rgba(255,255,255,.88)'; x.fillRect(p0, p1, (r[2] - r[0]) * U, (r[3] - r[1]) * U); }
    x.fillStyle = col; x.strokeStyle = col;
    if (mb) { const [tx, ty] = P(r[0] + 6, r[1]); x.direction = 'ltr'; mb.draw(tx, ty + ((r[3] - r[1]) * U - mb.asc - mb.desc) / 2 + mb.asc); }
    else if (fl) { const [tx, ty] = P(r[2] - 5, r[1]); G.drawFlow(x, fl, tx, ty + ((r[3] - r[1]) * U - fl.h) / 2); }
    else {
      x.font = font(size, o.bold); x.textBaseline = 'middle';
      x.direction = o.dir === 'rtl' ? 'rtl' : 'ltr'; x.textAlign = o.dir === 'rtl' ? 'right' : 'left';
      const [tx, ty] = P(o.dir === 'rtl' ? r[2] - 5 : r[0] + 5, (r[1] + r[3]) / 2);
      x.fillText(o.dir === 'rtl' ? G.iso(text) : text, tx, ty);
    }
    if (o.arrow) arrowTo(r, near, col);
    if (o.ring) { const [q0, q1] = P(r[0] - 2, r[1] - 2); x.strokeStyle = col; x.lineWidth = 2.4 * U; x.beginPath(); x.ellipse(q0 + (r[2] - r[0] + 4) * U / 2, q1 + (r[3] - r[1] + 4) * U / 2, (r[2] - r[0] + 14) * U / 2, (r[3] - r[1] + 6) * U / 2, 0, 0, 7); x.stroke(); }
    return r;
  }
  /* a label that found room only away from its mark gets a thin arrow to it (her report: a crowded page) */
  function arrowTo(r, b, col) {
    const gapX = Math.max(b[0] - 7 - r[2], r[0] - b[2] - 7, 0), gapY = Math.max(b[1] - 7 - r[3], r[1] - b[3] - 7, 0);
    if (gapX < 22 && gapY < 22) return;
    const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const sx = cl(cx, r[0], r[2]), sy = cl(cy, r[1], r[3]);                 // from the label's edge nearest the mark
    const ex = cl(sx, b[0] - 7, b[2] + 7), ey = cl(sy, b[1] - 7, b[3] + 7);  // to the mark's box
    const [p0, p1] = P(sx, sy), [q0, q1] = P(ex, ey), a = Math.atan2(q1 - p1, q0 - p0), L = 9 * U;
    x.lineWidth = 1.6 * U; x.beginPath(); x.moveTo(p0, p1); x.lineTo(q0, q1); x.stroke();
    x.beginPath(); x.moveTo(q0, q1); x.lineTo(q0 - L * Math.cos(a - .45), q1 - L * Math.sin(a - .45)); x.lineTo(q0 - L * Math.cos(a + .45), q1 - L * Math.sin(a + .45)); x.closePath(); x.fill();
  }
  const join = rs => rs.filter(Boolean).reduce((a, r) => [Math.min(a[0], r[0]), Math.min(a[1], r[1]), Math.max(a[2], r[2]), Math.max(a[3], r[3])]);

  /* marks of one question on the same spot share one frame and one label: "⑥⑦ −9%" (the trial: two frames on one line) */
  const ov = (a, b) => { const ix = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), iy = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), I = ix * iy;
    return I / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - I || 1) > 0.6; };
  const numbered = all.filter(it => it.num && (it.m.kind === 'deduct' || it.m.kind === 'note'));
  numbered.forEach((it, j) => { const lead = numbered.slice(0, j).find(y => !y.under && y.res === it.res && ov(y.m.box, it.m.box)); if (lead) { it.under = lead; (lead.with ||= []).push(it); } });
  for (const it of all) {
    const { m, key, got, num: num0, res: mres } = it;
    if (mres && !m.edited && G.isMissing(mres, { part: m.part })) continue;      // nothing on the page to mark (her report)
    const num = num0;                                                           // the margin speaks by these numbers
    const grp = [it, ...(it.with || [])].sort((a, b) => a.num - b.num), tag = grp.map(g => G.circled(g.num)).join('');
    const amt = grp.reduce((a, g) => a + (g.m.kind === 'deduct' ? +g.m.amount || 0 : 0), 0);
    const rs = [];
    if (m.kind === 'ok') { if (got === 0) continue; rs.push(label(`✓ ${fmt(got ?? m.pct)}%`, 30, GREEN, m.box, { bold: 1, bg: false, ck: key + '|ok' })); }
    else {
      const col = m.kind === 'unclear' ? ORANGE : RED;
      if (!it.under) rect(m.box, col); rs.push(m.box);
      let fr = null;
      // a long Hebrew label is said in the margin already: on the page only short ones, near their mark (her report: not readable)
      const fixT = HEB.test(String(m.fix || '')) ? G.clean(m.fix) : m.fix, longHeb = G.heb(m), fdir = HEB.test(String(fixT || '')) ? 'rtl' : m.fixDir;
      if (fixT && !longHeb) { fr = label(fixT, fdir === 'rtl' ? 17 : 19, col, m.box, { dir: fdir, bold: fdir === 'rtl', math: fdir !== 'rtl' && G.isMath(fixT), arrow: 1, far: fdir !== 'rtl' ? 1 : 0, ck: key + '|fix' }); rs.push(fr); }
      if (it.under) {}                                                          // said by the first mark on this spot
      else if (num && !amt) rs.push(label(tag, 24, RED, m.box, { bold: 1, bg: false, near: 1, arrow: 1, ck: key + '|amt' }));
      else if (m.kind === 'deduct' && +m.amount > 0 || amt) rs.push(label(`${num ? tag + ' ' : ''}−${fmt(amt || m.amount)}%`, 24, RED, m.box, { bold: 1, bg: false, ring: 1, near: 1, arrow: 1, ck: key + '|amt' }));   // no circle until she chooses an amount
    }
    if (m.auto && opts.review) { const [p0, p1] = P(m.box[0] - 12, m.box[1] - 12); x.strokeStyle = ORANGE; x.lineWidth = 2 * U; x.setLineDash([6 * U, 5 * U]); x.strokeRect(p0, p1, (m.box[2] - m.box[0] + 24) * U, (m.box[3] - m.box[1] + 24) * U); x.setLineDash([]); }
    const r = join(rs); layout.push({ key, rect: r });
    if (opts.sel === key) { const [p0, p1] = P(r[0] - 12, r[1] - 12); x.strokeStyle = 'rgba(31,95,191,.85)'; x.lineWidth = 3 * U; x.setLineDash([8 * U, 6 * U]); x.strokeRect(p0, p1, (r[2] - r[0] + 24) * U, (r[3] - r[1] + 24) * U); x.setLineDash([]); }
  }
  for (const res of ress) if (res.total?.page === pageNo && Array.isArray(res.total.box)) {
    const b = res.total.box, t = `${fmt(G.score(res).pct)}%`, w = tw(t, 34, 1) + 30;
    const r = place(M, w, 58, [[b[0] + 40, b[3] + 20], [b[2] + 20, b[1]], [b[0], b[3] + 60]]);
    const [p0, p1] = P(r[0], r[1]); x.strokeStyle = BLUE; x.lineWidth = 3 * U;
    x.beginPath(); x.ellipse(p0 + w * U / 2, p1 + 29 * U, w * U / 2, 29 * U, 0, 0, 7); x.stroke();
    x.font = font(34, 1); x.fillStyle = BLUE; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'ltr';
    x.fillText(t, p0 + w * U / 2, p1 + 30 * U);
  }

  /* the grade, written in the printed "ציון" box of the form (page units) */
  if (opts.score && Array.isArray(opts.score.box)) {
    const [a, b, c2, d] = opts.score.box, bh = d - b, size = Math.max(18, Math.min(46, bh * 0.75));
    const [p0, p1] = P((a + c2) / 2, (b + d) / 2);
    x.font = font(size, 1); x.fillStyle = RED; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'ltr';
    x.fillText(opts.score.text, p0, p1);
  }
  /* margin notes */
  const notes = [];
  if (opts.header) notes.push({ y: 20, title: opts.header.title, big: 1, lines: opts.header.lines || [] });
  if (opts.draft && opts.review) notes.push({ y: 120, title: 'דף טיוטה, לא נבדק', lines: [] });     // on her copy only
  for (const res of ress) {
    const sc = G.score(res);
    if (pageNo === res.firstPage) notes.push({ y: Math.max(0, Math.min(...sc.parts.filter(p => p.page === pageNo).map(p => p.y), 400) - 60), title: `שאלה ${res.q}: ${fmt(sc.pct)}%`, big: 1, lines: [] });
    const here = sc.parts.filter(p => !G.isMissing(res, p)), lastPg = Math.max(res.firstPage || 1, ...here.map(p => +p.page || 0));
    const endY = Math.max(0, ...here.filter(p => +p.page === lastPg).map(p => +p.y || 0)) + 1;
    const placed = sc.parts.map(p => G.isMissing(res, p) ? { ...p, page: lastPg, y: endY + sc.parts.indexOf(p) } : p);   // not answered: at the end, in rubric order (her report)
    for (const p of placed.filter(p => p.page === pageNo)) {
      const pend = (res.pending || []).some(d => d.part === p.part && d.chosen == null);
      const lines = G.marginLines(res, p, pageNo);
      notes.push({ y: p.y, hl: pend && opts.review, title: `סעיף ${p.part}: ${fmt(p.got)}% מתוך ${fmt(p.max)}%`, lines });
    }
    // a part's numbered marks on a later page: their lines in the margin of that page, beside them
    const nums = G.deductNums(res);
    for (const p of sc.parts.filter(p => !G.isMissing(res, p) && p.page !== pageNo)) {
      const ms = (res.marks || []).filter((m, i) => m.part === p.part && m.page === pageNo && nums.has(i));
      if (!ms.length) continue;
      const lines = G.marginLines(res, p, pageNo);
      if (lines.length) notes.push({ y: Math.min(...ms.map(m => Array.isArray(m.box) ? m.box[1] : 0)), title: `סעיף ${p.part} (המשך)`, lines });
    }
    for (const n of (res.pageNotes || []).filter(n => n.page === pageNo)) notes.push({ y: n.y, title: '', lines: [G.short(n.text, 180)] });
  }
  notes.sort((a, b) => a.y - b.y);
  const Wn = MARGIN - 40;
  const wrap = (t, s, b) => { x.font = font(s, b); const out = []; let cur = '';
    for (const word of String(t).split(/\s+/)) { const tst = cur ? cur + ' ' + word : word; if (x.measureText(tst).width / U > Wn && cur) { out.push(cur); cur = word; } else cur = tst; }
    if (cur) out.push(cur); return out; };
  const PARA = 8, GAP = 34, BOTTOM = Hu - 16;   // space between paragraphs; between notes (she asked for it); the page's end
  /* Lay out the notes at a text size k: each starts beside its part, below the one before. When the last ends past
   * the page (her report: a long column cut off at the bottom), they move up into the room above them; only when
   * that is not enough does the text get smaller, down to 60%. */
  const lay = k => {
    const items = notes.map(n => {
      const tl = n.title ? wrap(n.title, (n.big ? 34 : 22) * k, 1) : [];
      const flows = n.lines.map(t => G.flow(x, t, { font: font(19 * k, 0), size: 19 * k * U, lineH: 26 * k * U, mathPx: 19 * k * 1.15 * U, width: Wn * U }));
      const ht = tl.length * (n.big ? 44 : 30) * k + flows.reduce((a, f) => a + f.h / U + PARA * k, 0) + 10;
      return { n, tl, flows, ht, y: 0 };
    });
    let yNext = 0;
    for (const it of items) { it.y = Math.max(it.n.y, yNext); yNext = it.y + it.ht + GAP * k; }
    let limit = BOTTOM;
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (it.y + it.ht > limit) it.y = limit - it.ht; limit = it.y - GAP * k; }
    return items;
  };
  let k = 1, items = lay(1);
  while (items.length && items[0].y < 0 && k > 0.71) { k = Math.round((k - 0.1) * 10) / 10; items = lay(k); }
  if (items.length && items[0].y < 0) { const d = -items[0].y; items.forEach(it => { it.y += d; }); }   // still too long: from the top, as before
  for (const { n, tl, flows, ht, y: y0 } of items) {
    let y = y0;
    if (n.hl) { x.fillStyle = '#fff3a0'; x.fillRect(12 * U, (y - 4) * U, (Wn + 16) * U, (ht + 4) * U); }
    x.textBaseline = 'top';
    for (const t of tl) { x.direction = 'rtl'; x.textAlign = 'right'; x.fillStyle = RED; x.font = font((n.big ? 34 : 22) * k, 1); x.fillText(G.iso(t), (MARGIN - 22) * U, y * U); y += (n.big ? 44 : 30) * k; }
    flows.forEach((f, i) => { if (i) y += PARA * k; x.fillStyle = RED; y += G.drawFlow(x, f, (MARGIN - 22) * U, y * U) / U; });
  }
  return { canvas: c, layout, units: { W: Wm, H: Hu } };
};

/* ------------------------------------------------------------ summary page(s) */
G.summary = function (results, info) {
  const W = 1240, H = 1754, pages = [];
  let c, x, y;
  const newPage = (cont) => { c = document.createElement('canvas'); c.width = W; c.height = H; x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.direction = 'rtl'; x.textAlign = 'right'; x.textBaseline = 'top'; x.fillStyle = '#111';
    x.font = `700 34px ${FONT}`; x.fillText(G.iso(`משוב: ${[info.student, info.cls, info.exam].filter(Boolean).join(', ')}${cont ? ' (המשך)' : ''}`), W - 80, 70); y = 130; pages.push(c); };
  newPage();
  x.font = `400 20px ${FONT}`; x.fillStyle = '#444'; x.fillText(G.iso(info.subtitle || 'אחוזים מתוך 100% לכל שאלה.'), W - 80, y); y += 50;
  const cols = [[W - 80, 'סעיף'], [W - 330, 'מלא'], [W - 430, 'התקבל'], [W - 560, 'הערה']];
  for (const res of results) {
    const sc = G.score(res);
    if (y > H - 300) newPage(1);
    x.fillStyle = '#fbe4e6'; x.fillRect(80, y, W - 160, 44); x.fillStyle = RED; x.font = `700 24px ${FONT}`; x.fillText(G.iso(`שאלה ${res.q}: ${fmt(sc.pct)}%`), W - 95, y + 9); y += 52;
    x.font = `700 18px ${FONT}`; x.fillStyle = '#555'; for (const [cx, t] of cols) x.fillText(t, cx, y); y += 32;
    for (const p of sc.parts) for (const s of p.steps) {
      if (y > H - 120) newPage(1);
      x.font = `400 18px ${FONT}`; x.fillStyle = s.score < s.weight ? RED : '#111';
      let ny = y; { let line = ''; for (const w of `${p.part}: ${s.name}`.split(' ')) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > 230 && line) { x.fillText(G.iso(line), cols[0][0], ny); ny += 24; line = w; } else line = t; } x.fillText(G.iso(line), cols[0][0], ny); }
      x.fillText(`${fmt(s.weight)}%`, cols[1][0], y); x.fillText(`${fmt(s.score)}%`, cols[2][0], y);
      const why = s.score < s.weight ? (s.why || '') : '';
      let yy = y;
      if (why) { const f = G.flow(x, why, { font: `400 18px ${FONT}`, size: 18, lineH: 24, mathPx: 18 * 1.15, width: 460 }); yy += G.drawFlow(x, f, cols[3][0], y - 2) - 24; x.textBaseline = 'top'; x.direction = 'rtl'; x.textAlign = 'right'; }
      y = Math.max(y + 30, yy + 30, ny + 30);
      x.strokeStyle = '#ddd'; x.lineWidth = 1; x.beginPath(); x.moveTo(80, y - 6); x.lineTo(W - 80, y - 6); x.stroke();
    }
    y += 20;
  }
  if (y > H - 260) newPage(1);
  x.font = `700 26px ${FONT}`; x.fillStyle = '#111';
  for (const l of [].concat(info.finalLine || [])) { x.fillText(G.iso(l), W - 80, y); y += 44; }
  y += 16;
  const tips = results.flatMap(r => r.tips || []);
  if (tips.length) { x.font = `700 22px ${FONT}`; x.fillText('נקודות לחיזוק:', W - 80, y); y += 40;
    x.font = `400 20px ${FONT}`;
    for (const t of tips) {
      const f = G.flow(x, t, { font: `400 20px ${FONT}`, size: 20, lineH: 32, mathPx: 20 * 1.15, width: W - 200 });
      if (y + f.h > H - 80) newPage(1);
      x.font = `400 20px ${FONT}`; x.fillStyle = '#111'; x.textBaseline = 'top'; x.direction = 'rtl'; x.textAlign = 'right'; x.fillText('•', W - 80, y + 2);
      y += G.drawFlow(x, f, W - 104, y - 4) + 12;
      x.textBaseline = 'top'; x.direction = 'rtl'; x.textAlign = 'right';
    } }
  return pages;
};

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
