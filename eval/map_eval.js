#!/usr/bin/env node
/* Accuracy test for sorting pages into questions (the app's "map" step).
 *
 * Runs labeled test papers through several versions of the page-sorting prompt, a few times each, and reports
 * how often each version gets every page right, which pages it gets wrong, and what Claude said about them.
 *
 * The pictures are made the way the app makes them (app/engine.js in a real browser): a PDF page at 1700 px wide,
 * stored as JPEG (4.2 MP, quality 0.72), then sent at the size Claude reads (G.claudeJpeg). The prompt of each
 * version is taken from git, so a version is a commit; "WORK" is the working tree, "file:path.js" a candidate.
 *
 *   node eval/map_eval.js --dry                       pictures and prompts only, no calls
 *   node eval/map_eval.js                             all cases, the default versions, 3 runs each
 *   node eval/map_eval.js --versions 3c4d4aa,WORK+rules --models claude-opus-5-6,claude-sonnet-5-6 --runs 5
 *
 * Cases: private/eval/cases/<name>/ with scan.pdf (or page pictures 01.jpg, 02.png, ... in order) and labels.json
 * (see eval/README.md). private/ is git-ignored: student papers never go in the repo.
 * Needs ANTHROPIC_API_KEY (any value where a proxy adds the key) and require('playwright') with Chromium.
 */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const CASES = path.resolve(ROOT, arg('cases', 'private/eval/cases'));
const OUT = path.resolve(ROOT, arg('out', 'private/eval/results'));
const CACHE = path.resolve(ROOT, 'private/eval/cache');
// the versions that were live: d0bc027 until 21.12 22:36, 3c4d4aa (+ the score box) until 23.12 22:05, 337500a (+ crossed-out rule) since
const VERSIONS = String(arg('versions', 'd0bc027,3c4d4aa,337500a')).split(',').filter(Boolean);
const MODELS = String(arg('models', process.env.EVAL_MODEL || 'claude-opus-5-6')).split(',').filter(Boolean);
const RUNS = +arg('runs', 3), PAR = +arg('parallel', 3), DRY = !!arg('dry', false), ONLY = arg('case', null);
const RULES = arg('rules', 'private/eval/rules.md');

/* ------------------------------------------------------------ the prompt of a version */
function engineAt(ver) {
  if (ver === 'WORK') return fs.readFileSync(path.join(ROOT, 'app/engine.js'), 'utf8');
  return execFileSync('git', ['-C', ROOT, 'show', `${ver}:app/engine.js`], { encoding: 'utf8', maxBuffer: 64 << 20 });
}
function promptFn(spec) {
  const [ver, ...mods] = spec.split('+');
  let fn;
  if (ver.startsWith('file:')) fn = require(path.resolve(ROOT, ver.slice(5)));
  else {
    const src = engineAt(ver), i = src.indexOf('G.mapPrompt = function');
    if (i < 0) throw new Error(`no G.mapPrompt in ${ver}`);
    const j = src.indexOf('\n};', i);
    fn = new Function('G', src.slice(i, j + 3) + '\nreturn G.mapPrompt;')({});
  }
  return o => {
    let p = fn(o);
    if (mods.includes('rules')) {
      const f = path.resolve(ROOT, RULES);
      if (!fs.existsSync(f)) throw new Error(`+rules needs the teacher's rules in ${RULES}`);
      p += `\n\nTHE TEACHER'S RULES (they apply to her students' papers):\n${fs.readFileSync(f, 'utf8').trim()}`;
    }
    return p;
  };
}

/* ------------------------------------------------------------ the pictures, as the app makes them */
async function pictures(cases) {
  const need = cases.filter(c => !fs.existsSync(path.join(CACHE, c.name, 'sizes.json')));
  if (!need.length) return;
  const { chromium } = require('playwright');
  const b = await chromium.launch(), p = await b.newPage();
  p.on('pageerror', e => console.error('page error:', e.message));
  // pdf.js as the app loads it; offline, LIBS can point at a node_modules with pdfjs-dist@3.11.174
  if (process.env.LIBS) {
    const map = { 'pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js' };
    await p.route('https://cdnjs.cloudflare.com/**', r => { const k = Object.keys(map).find(k => r.request().url().endsWith(k)); k ? r.fulfill({ path: path.join(process.env.LIBS, map[k]), contentType: 'text/javascript' }) : r.abort(); });
  }
  await p.setContent('<html><body></body></html>');
  for (const s of ['pdf.min.js', 'pdf.worker.min.js']) await p.addScriptTag({ url: `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/${s}` });
  await p.addScriptTag({ content: fs.readFileSync(path.join(ROOT, 'app/engine.js'), 'utf8') });
  await p.addScriptTag({ content: 'window.G = window.Grader;' });   // engine.js exports itself as Grader
  await p.evaluate(() => { if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = ''; });
  for (const c of need) {
    const dir = path.join(CACHE, c.name); fs.mkdirSync(dir, { recursive: true });
    const files = c.files.map(f => ({ name: path.basename(f), type: /\.pdf$/i.test(f) ? 'application/pdf' : /\.png$/i.test(f) ? 'image/png' : 'image/jpeg', b64: fs.readFileSync(f).toString('base64') }));
    const pages = await p.evaluate(async files => {
      const G = window.G, out = [];
      const b64 = blob => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(blob); });
      const keep = async c => {                                   // stored as the app stores a scan, then read back
        const stored = await G.jpeg(c, 4.2e6, 0.72), img = new Image(); img.src = URL.createObjectURL(stored); await img.decode();
        const d = document.createElement('canvas'); d.width = img.naturalWidth; d.height = img.naturalHeight; d.getContext('2d').drawImage(img, 0, 0);
        const send = await G.claudeJpeg(d);
        out.push({ b64: await b64(send), size: G.fitClaude(d.width, d.height) });
      };
      for (const f of files) {
        const file = new File([Uint8Array.from(atob(f.b64), ch => ch.charCodeAt(0))], f.name, { type: f.type });
        if (f.type === 'application/pdf') await G.pdfEach(file, keep); else await keep(await G.imagePage(file));
      }
      return out;
    }, files);
    pages.forEach((pg, i) => fs.writeFileSync(path.join(dir, `p${i + 1}.jpg`), Buffer.from(pg.b64, 'base64')));
    fs.writeFileSync(path.join(dir, 'sizes.json'), JSON.stringify(pages.map(pg => pg.size)));
    console.log(`${c.name}: ${pages.length} pages prepared`);
  }
  await b.close();
}

/* ------------------------------------------------------------ asking Claude */
async function ask(model, prompt, imgs) {
  const body = { model, max_tokens: 8000, messages: [{ role: 'user', content: [
    ...imgs.map(b => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b } })),
    { type: 'text', text: prompt }] }] };
  for (let t = 0; ; t++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': process.env.ANTHROPIC_API_KEY || 'set-by-proxy' } });
    if (r.ok) { const j = await r.json(); return { text: j.content.filter(c => c.type === 'text').map(c => c.text).join(''), usage: j.usage }; }
    const e = await r.text();
    if (t < 4 && (r.status === 429 || r.status >= 500)) { await new Promise(s => setTimeout(s, 4000 * 2 ** t)); continue; }
    throw new Error(`${model}: HTTP ${r.status} ${e.slice(0, 300)}`);
  }
}
const parse = t => { const i = t.indexOf('{'), j = t.lastIndexOf('}'); try { return JSON.parse(t.slice(i, j + 1)); } catch { return null; } };

/* ------------------------------------------------------------ scoring against her labels */
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const setOf = a => [...new Set((a || []).map(Number))].sort((x, y) => x - y);
function score(c, m) {
  const L = c.labels, got = new Map((m?.pages || []).map(p => [+p.page, p]));
  const pages = L.pages.map(lp => {
    const g = got.get(+lp.page) || {}, wantD = !!lp.draft, gotD = !!g.draft;
    const wantQ = wantD ? [] : setOf(lp.questions), gotQ = gotD ? [] : setOf(g.questions);
    const ok = wantD === gotD && same(wantQ, gotQ);
    return { page: lp.page, ok, wantD, gotD, wantQ, gotQ, note: g.note || '', rotate: g.rotate || 0 };
  });
  const gq = new Map((m?.questions || []).map(q => [+q.q, (q.pages || []).map(Number)]));
  const wantQs = {};
  for (const lp of L.pages) if (!lp.draft) for (const q of lp.questions || []) (wantQs[q] = wantQs[q] || []).push(+lp.page);
  const questions = Object.entries(wantQs).map(([q, pgs]) => {
    const want = L.order?.[q] ? L.order[q].map(Number) : pgs, g = gq.get(+q) || [];
    const ok = L.order?.[q] ? same(want, g) : same(setOf(want), setOf(g));
    return { q: +q, ok, want, got: g };
  });
  return {
    parsed: !!m, pages, questions,
    pageAcc: pages.filter(p => p.ok).length / pages.length,
    wrongSkip: pages.filter(p => !p.wantD && p.gotD).length,     // a page with work on it, sorted as a draft
    missedDraft: pages.filter(p => p.wantD && !p.gotD).length,   // a draft, sorted as work
    qAcc: questions.length ? questions.filter(q => q.ok).length / questions.length : 1,
    notes: m?.notes || '',
  };
}

/* ------------------------------------------------------------ the run */
function loadCases() {
  if (!fs.existsSync(CASES)) { console.error(`No cases in ${CASES}. See eval/README.md.`); process.exit(1); }
  return fs.readdirSync(CASES).filter(n => fs.statSync(path.join(CASES, n)).isDirectory() && (!ONLY || n === ONLY)).map(name => {
    const dir = path.join(CASES, name), all = fs.readdirSync(dir).sort();
    const pdf = all.filter(f => /\.pdf$/i.test(f)), imgs = all.filter(f => /\.(jpe?g|png)$/i.test(f));
    const labels = JSON.parse(fs.readFileSync(path.join(dir, 'labels.json'), 'utf8'));
    return { name, dir, labels, files: (pdf.length ? pdf : imgs).map(f => path.join(dir, f)) };
  }).filter(c => c.files.length);
}
async function pool(jobs, n) { const out = []; let k = 0; await Promise.all(Array.from({ length: n }, async () => { while (k < jobs.length) { const i = k++; out[i] = await jobs[i](); } })); return out; }
const pct = x => (100 * x).toFixed(0) + '%';

(async () => {
  const cases = loadCases();
  await pictures(cases);
  for (const c of cases) {
    const dir = path.join(CACHE, c.name);
    c.sizes = JSON.parse(fs.readFileSync(path.join(dir, 'sizes.json'), 'utf8'));
    c.imgs = c.sizes.map((_, i) => fs.readFileSync(path.join(dir, `p${i + 1}.jpg`)).toString('base64'));
    if (c.imgs.length !== c.labels.pages.length) console.warn(`⚠ ${c.name}: ${c.imgs.length} pages in the scan, ${c.labels.pages.length} in labels.json`);
  }
  const fns = Object.fromEntries(VERSIONS.map(v => [v, promptFn(v)]));
  const promptFor = (v, c) => fns[v]({ pages: c.imgs.map((_, i) => i + 1), questions: c.labels.questions || [], sizes: c.sizes });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19), out = path.join(OUT, stamp);
  fs.mkdirSync(out, { recursive: true });
  for (const v of VERSIONS) fs.writeFileSync(path.join(out, `prompt-${v.replace(/[^\w.+-]/g, '_')}.txt`), promptFor(v, cases[0]));
  if (DRY) { console.log(`${cases.length} cases, ${VERSIONS.length} versions; prompts written to ${out}`); return; }

  const jobs = [];
  for (const c of cases) for (const v of VERSIONS) for (const model of MODELS) for (let r = 1; r <= RUNS; r++) jobs.push(async () => {
    const t0 = Date.now();
    try {
      const a = await ask(model, promptFor(v, c), c.imgs), m = parse(a.text), s = score(c, m);
      process.stdout.write(`${c.name} ${v} ${model} #${r}: pages ${pct(s.pageAcc)}${s.wrongSkip ? `, ${s.wrongSkip} skipped` : ''}${s.missedDraft ? `, ${s.missedDraft} drafts missed` : ''} (${((Date.now() - t0) / 1000).toFixed(0)} s)\n`);
      return { case: c.name, v, model, r, s, raw: a.text, usage: a.usage };
    } catch (e) { console.error(`${c.name} ${v} ${model} #${r}: ${e.message}`); return { case: c.name, v, model, r, error: e.message }; }
  });
  const res = (await pool(jobs, PAR)).filter(Boolean);
  fs.writeFileSync(path.join(out, 'runs.json'), JSON.stringify(res, null, 1));

  // the report: per version and model, then every page that went wrong, with what Claude said
  const ok = res.filter(x => x.s), rows = [];
  const lines = [`# Page sorting accuracy, ${stamp}`, '', `${cases.length} case(s): ${cases.map(c => `${c.name} (${c.imgs.length} pages)`).join(', ')}. ${RUNS} run(s) each.`, '',
    '| version | model | pages right | runs all right | page with work sorted as draft | draft missed | question pages right |', '|---|---|---|---|---|---|---|'];
  for (const v of VERSIONS) for (const model of MODELS) {
    const xs = ok.filter(x => x.v === v && x.model === model); if (!xs.length) continue;
    const pages = xs.flatMap(x => x.s.pages), qs = xs.flatMap(x => x.s.questions);
    const row = { v, model, n: xs.length, pageAcc: pages.filter(p => p.ok).length / pages.length, perfect: xs.filter(x => x.s.pageAcc === 1).length,
      wrongSkip: xs.reduce((a, x) => a + x.s.wrongSkip, 0), missedDraft: xs.reduce((a, x) => a + x.s.missedDraft, 0), qAcc: qs.filter(q => q.ok).length / (qs.length || 1) };
    rows.push(row);
    lines.push(`| ${v} | ${model} | ${pct(row.pageAcc)} | ${row.perfect}/${row.n} | ${row.wrongSkip} | ${row.missedDraft} | ${pct(row.qAcc)} |`);
  }
  lines.push('', '## Pages sorted wrong', '');
  for (const c of cases) for (const v of VERSIONS) for (const model of MODELS) {
    const xs = ok.filter(x => x.case === c.name && x.v === v && x.model === model); if (!xs.length) continue;
    const bad = {};
    for (const x of xs) for (const p of x.s.pages) if (!p.ok) (bad[p.page] = bad[p.page] || []).push({ r: x.r, p });
    const qbad = xs.flatMap(x => x.s.questions.filter(q => !q.ok).map(q => `run ${x.r}: question ${q.q} pages [${q.got}] (want [${q.want}])`));
    if (!Object.keys(bad).length && !qbad.length) { lines.push(`- **${c.name} · ${v} · ${model}**: all right in ${xs.length} runs`); continue; }
    lines.push(`- **${c.name} · ${v} · ${model}**`);
    for (const [pg, list] of Object.entries(bad)) {
      const w = list[0].p, want = w.wantD ? 'draft' : `questions [${w.wantQ}]`;
      lines.push(`  - page ${pg}, wrong in ${list.length}/${xs.length} runs (want ${want}): ` + list.map(({ r, p }) => `run ${r}: ${p.gotD ? 'draft' : `[${p.gotQ}]`}${p.note ? ` — "${p.note}"` : ''}`).join('; '));
    }
    for (const q of qbad) lines.push(`  - ${q}`);
    const notes = [...new Set(xs.map(x => x.s.notes).filter(Boolean))];
    if (notes.length) lines.push(`  - Claude's notes: ${notes.map(n => `"${n}"`).join(' / ')}`);
  }
  const errs = res.filter(x => x.error); if (errs.length) lines.push('', `## Failed calls: ${errs.length}`, ...errs.slice(0, 5).map(e => `- ${e.case} ${e.v} ${e.model}: ${e.error}`));
  fs.writeFileSync(path.join(out, 'report.md'), lines.join('\n') + '\n');
  console.log('\n' + lines.slice(0, 6 + rows.length).join('\n') + `\n\nFull report: ${path.join(out, 'report.md')}`);
})().catch(e => { console.error(e); process.exit(1); });
