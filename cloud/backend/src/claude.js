// Claude, called from the backend. One function the grading code uses: json({ job, prompt, images, signal }).
//
// Which model does which job starts from the artifact's TIER (app/core.js): what reads the students' work or
// decides points goes on the strongest model ('complex'); summaries and suggestions on the everyday one ('default').
// modelsFrom() maps a tier to a model id and an effort, from the host's settings; perJob overrides one job.
//
// Two clients: FakeClaude (local runs and tests; no network) and AnthropicClaude (the real API; needs the
// @anthropic-ai/sdk package and a key, neither of which is in this skeleton). The real one is never created
// unless BODEKET_CLAUDE=anthropic.

export const TIER = { grade: 'complex', map: 'complex', cross: 'complex', fix: 'complex', compare: 'complex', reread: 'complex', feedback: 'complex',
  understand: 'complex', skill: 'complex', scorebox: 'default', transcribe: 'complex', why: 'default',
  path: 'default', rules: 'default', summary: 'default', student: 'default',                                  // = app/core.js
  filter: 'default', refix: 'complex',   // cloud only: rolling rubric corrections (filter: text only; refix: with the pages)
  analyze: 'complex',                     // cloud only: the class survey of one question, text only
  locate: 'default',                      // cloud only: where each question is printed on the questionnaire (its pages)
  rulephrase: 'default',                  // cloud only: her rule in her words → one clear rule and its topic (text only)
  read: 'default' };                      // cloud only: "בכתב ברור", a page's handwriting as typed lines (C10), only when she asks
/* a prompt is a string, or { fixed, rest }: the fixed part (same for many papers) first, so it can be cached */
export const promptText = p => typeof p === 'string' ? p : p.fixed + p.rest;
/** a grading prompt (G.prompt, a single string from app/engine.js) → { fixed, rest }, so the part every paper of a question
 * shares is cached: the opening, her rules, the rubric and the question go first; the list of this paper's images and
 * the task (with her areas on this paper) go after the images. The same text, its paragraphs moved, nothing changed.
 * A prompt without the markers stays a string (no cache, the order as before). */
export function gradeSplit(p) {
  if (typeof p !== 'string') return p;
  const at = m => p.indexOf(m), img = at('\nTHE IMAGES are '), rules = at('\nTHE TEACHER\'S RULES'), task = at('\nTASK: grade question ');
  if (!(img > 0 && rules > img && task > rules)) return p;
  return { fixed: p.slice(0, img) + p.slice(rules, task), rest: '\n' + p.slice(img, rules).trimStart() + p.slice(task) };
}
// The model ids are configuration, not code: BODEKET_MODEL_COMPLEX and BODEKET_MODEL_DEFAULT (set on the host, chosen by
// the owner from Anthropic's current model list). Effort per tier can be set the same way.
export function modelsFrom(env = process.env) {
  return {
    complex: { model: env.BODEKET_MODEL_COMPLEX || '', effort: env.BODEKET_EFFORT_COMPLEX || 'high' },
    default: { model: env.BODEKET_MODEL_DEFAULT || '', effort: env.BODEKET_EFFORT_DEFAULT || 'medium' },
  };
}
/** USD per million tokens, per tier, to show what a run cost: the list prices of the models chosen at the end of 2026
 * (strongest: 4 in / 20 out / 0.20 cache read; everyday: 2 / 10 / 0.10). Override with BODEKET_PRICES (same JSON shape). */
export function pricesFrom(env = process.env) {
  const base = { complex: { in: 4, out: 20, cacheRead: 0.2 }, default: { in: 2, out: 10, cacheRead: 0.1 }, fake: { in: 0, out: 0, cacheRead: 0 } };
  try { return { ...base, ...(env.BODEKET_PRICES ? JSON.parse(env.BODEKET_PRICES) : {}) }; } catch { return base; }
}
export const PRICES = pricesFrom();
export const pick = (job, models, over = {}) => ({ ...models[TIER[job] || 'complex'], ...(over[job] || {}), tier: TIER[job] || 'complex' });

/** errors the grading loop understands; the same codes the artifact uses (app/core.js ERR) */
export class ClaudeError extends Error {
  constructor(code, message, extra = {}) { super(message || code); this.code = code; Object.assign(this, extra); }
}

/* Claude answers with one JSON object; take it out of the text (a code fence or words around it happen) */
export function parseJson(text) {
  const t = String(text || '').trim();
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
  throw new ClaudeError('invalid_json', 'Claude did not answer with JSON', { text: t.slice(0, 2000) });
}

/* ------------------------------------------------------------ the real API (not used in this skeleton) */
export class AnthropicClaude {
  constructor({ apiKey, models = modelsFrom(), perJob = {} } = {}) {
    for (const [tier, m] of Object.entries(models)) if (!m.model) throw new Error(`set BODEKET_MODEL_${tier.toUpperCase()} to a model id`);
    Object.assign(this, { apiKey, models, perJob, client: null });
  }
  async sdk() {
    if (this.client) return this.client;
    const { default: Anthropic } = await import('@anthropic-ai/sdk');        // npm install @anthropic-ai/sdk when going live
    this.client = new Anthropic(this.apiKey ? { apiKey: this.apiKey } : {});  // else ANTHROPIC_API_KEY from the host's secrets
    return this.client;
  }
  /** the request for one job. grade: the fixed part (her rules, the rubric, the question) first and marked for the cache
   * for an hour (the same question of the next student comes minutes later, and in a batch hours may pass; a read costs a
   * tenth, a write twice), then the images and this paper's own part. cross: its two readings send the very same request,
   * so the second reads all of it, pages included, from the cache (5 minutes: it starts as soon as the first ends). */
  request({ job, prompt, images = [], tier: askedTier }) {
    const { model, effort, tier } = askedTier ? { ...this.models[askedTier], tier: askedTier } : pick(job, this.models, this.perJob);
    const img = images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type || 'image/jpeg', data: i.data.toString('base64') } }));
    if (job === 'grade') prompt = gradeSplit(prompt);                         // from the server and from the app (compat.js) alike
    const content = typeof prompt !== 'string' ? [{ type: 'text', text: prompt.fixed, cache_control: { type: 'ephemeral', ttl: '1h' } }, ...img, { type: 'text', text: prompt.rest }]
      : job === 'cross' ? [...img, { type: 'text', text: prompt, cache_control: { type: 'ephemeral' } }]
      : [...img, { type: 'text', text: prompt }];
    return { model, tier, params: { model, max_tokens: 32000, thinking: { type: 'adaptive' }, output_config: { effort }, messages: [{ role: 'user', content }] } };
  }
  async json({ job, prompt, images = [], signal, tier: askedTier }) {
    const { model, tier, params } = this.request({ job, prompt, images, tier: askedTier });
    const client = await this.sdk();
    let msg;
    try {
      // streaming: a grading call reads many images and can run for minutes
      msg = await client.messages.stream(params, { signal }).finalMessage();
    } catch (e) { throw this.error(client, e); }
    return fromMessage(msg, model, tier);
  }
  error(client, e) {
    const Anthropic = client.constructor;
    if (e instanceof Anthropic.RateLimitError) return new ClaudeError('rate_limited', e.message, { retryAfter: +e.headers?.['retry-after'] || 60 });
    if (e instanceof Anthropic.APIUserAbortError) return new ClaudeError('cancelled', e.message);
    if (e instanceof Anthropic.BadRequestError) return new ClaudeError('bad_request', e.message);
    if (e instanceof Anthropic.APIError) return new ClaudeError('api_error', e.message, { status: e.status });
    return new ClaudeError('network', e.message);
  }

  /* ---------------------------------------- the Message Batches API: half the price, answers within 24 hours (most in
   * under one). For work she is not waiting for (cloud/docs/MODELS.md). One batch: at most BATCH_MAX requests and bytes. */
  /** reqs: [{ id, job, prompt, images, tier }] → the batch id. id: letters, digits, _ and -, at most 64 */
  async submitBatch(reqs) {
    const client = await this.sdk();
    try {
      const b = await client.messages.batches.create({ requests: reqs.map(r => ({ custom_id: r.id, params: this.request(r).params })) });
      return b.id;
    } catch (e) { throw this.error(client, e); }
  }
  /** null while the batch runs; when it ended: { [id]: { value, usage } | { error } } (every id that was sent) */
  async pollBatch(batchId, reqs) {
    const client = await this.sdk();
    try {
      const b = await client.messages.batches.retrieve(batchId);
      if (b.processing_status !== 'ended') return null;
      const out = {}, byId = Object.fromEntries(reqs.map(r => [r.id, r]));
      for await (const r of await client.messages.batches.results(batchId)) {   // in any order: by custom_id, never by place
        const want = byId[r.custom_id]; if (!want) continue;
        const { model, tier } = want.tier ? { ...this.models[want.tier], tier: want.tier } : pick(want.job, this.models, this.perJob);
        try {
          if (r.result.type === 'succeeded') { const v = fromMessage(r.result.message, model, tier); v.usage.batch = true; out[r.custom_id] = v; }
          else out[r.custom_id] = { error: new ClaudeError(r.result.type === 'errored' && r.result.error?.error?.type === 'invalid_request_error' ? 'bad_request' : 'batch_' + r.result.type, r.result.type) };
        } catch (e) { out[r.custom_id] = { error: e }; }
      }
      for (const r of reqs) out[r.id] ||= { error: new ClaudeError('batch_missing', 'no answer in the batch') };
      return out;
    } catch (e) { throw this.error(client, e); }
  }
  async cancelBatch(batchId) { const client = await this.sdk(); await client.messages.batches.cancel(batchId).catch(() => {}); }
}
/** one answer: the JSON and what it used */
function fromMessage(msg, model, tier) {
  if (msg.stop_reason === 'refusal') throw new ClaudeError('refused', msg.stop_details?.explanation || 'refused');
  if (msg.stop_reason === 'max_tokens') throw new ClaudeError('too_long', 'the answer was cut off');
  const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const u = msg.usage || {};
  return { value: parseJson(text), usage: { model, tier, priceKey: tier, inTok: u.input_tokens || 0, outTok: u.output_tokens || 0,
    cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0,
    cacheWrite1h: u.cache_creation?.ephemeral_1h_input_tokens || 0, measured: true } };
}
/** the most one batch takes: the API allows 100,000 requests and 256 MB; we stay well under */
export const BATCH_MAX = { requests: 5000, bytes: 150e6 };

/* ------------------------------------------------------------ the stand-in: answers like Claude, by the prompt's markers
 * (the same markers app/test/mock.js uses), with no network. Deterministic, so tests can check grades. */
/** the questions of a rubric, as the fake reads them: "שאלה 2 – סדרות" and "סעיף א (30%)" */
function fakeRubric(text) {
  const heads = [...String(text).matchAll(/(?:^|\n)\s*(?:\|\s*)?שאלה (\d+)\s*[–-]\s*([^\n|]*)/g)];
  return heads.map((m, i) => {
    const sec = String(text).slice(m.index, heads[i + 1]?.index ?? undefined);
    const parts = [...sec.matchAll(/סעיף ([א-ת](?:\(\d\))?)\s*\((\d+(?:\.\d+)?)%\)/g)].map(x => ({ part: x[1], weight: +x[2] }));
    const seen = new Set(), uniq = parts.filter(p => !seen.has(p.part) && seen.add(p.part));
    const answers = [...sec.matchAll(/תשובה סופית:\s*([^\n|]+)/g)].map(x => x[1].trim()).join(' ; ');
    return { q: +m[1], topic: m[2].trim().split(/\s+\(/)[0], answers, parts: uniq.length ? uniq : [{ part: 'א', weight: 40 }, { part: 'ב', weight: 60 }] };
  }).filter((x, i, a) => a.findIndex(y => y.q === x.q) === i);
}

export class FakeClaude {
  constructor({ delayMs = 20, rateLimitAt = 0 } = {}) { this.calls = []; this.delayMs = delayMs; this.rateLimitAt = rateLimitAt; }
  async json({ job, prompt, images = [], signal }) {
    const text = promptText(prompt);
    this.calls.push({ job, tier: TIER[job] || 'complex', len: text.length, images: images.length, fixed: typeof prompt === 'string' ? null : prompt.fixed, text });
    await new Promise(r => setTimeout(r, this.delayMs));
    if (signal?.aborted) throw new ClaudeError('cancelled');
    if (this.rateLimitAt && this.calls.length === this.rateLimitAt) throw new ClaudeError('rate_limited', 'fake limit', { retryAfter: 1 });
    const value = this.answer(text);
    const est = { inTok: Math.ceil(text.length / 3) + images.length * 1600, outTok: Math.ceil(JSON.stringify(value).length / 2.5) };
    return { value, usage: { model: 'fake', priceKey: 'fake', tier: TIER[job] || 'complex', ...est, cacheRead: 0, cacheWrite: 0, measured: false } };
  }
  /* the same batch calls as the real client: answers come after `batchPolls` looks (default: at the second) */
  async submitBatch(reqs) {
    this.batches ||= new Map();
    const id = 'fakebatch_' + (this.batches.size + 1);
    this.batches.set(id, { reqs, polls: 0 });
    for (const r of reqs) { const text = promptText(r.prompt); this.calls.push({ job: r.job, tier: TIER[r.job] || 'complex', len: text.length, images: (r.images || []).length, fixed: typeof r.prompt === 'string' ? null : r.prompt.fixed, text, batch: id }); }
    return id;
  }
  async pollBatch(id) {
    const b = this.batches?.get(id); if (!b) throw new ClaudeError('not_found', 'no such batch');
    if (b.cancelled) return Object.fromEntries(b.reqs.map(r => [r.id, { error: new ClaudeError('batch_canceled', 'canceled') }]));
    if (++b.polls < (this.batchPolls ?? 2)) return null;
    const out = {};
    for (const r of b.reqs) {
      try {
        const text = promptText(r.prompt);
        if (this.batchFail?.(r)) throw new ClaudeError('batch_errored', 'fake error');
        const value = this.answer(text);
        out[r.id] = { value, usage: { model: 'fake', priceKey: 'fake', tier: TIER[r.job] || 'complex', inTok: Math.ceil(text.length / 3) + (r.images || []).length * 1600,
          outTok: Math.ceil(JSON.stringify(value).length / 2.5), cacheRead: 0, cacheWrite: 0, measured: false, batch: true } };
      } catch (e) { out[r.id] = { error: e }; }
    }
    return out;
  }
  async cancelBatch(id) { const b = this.batches?.get(id); if (b) b.cancelled = true; }
  answer(prompt) {
    if (/TASK: phrase the teacher's grading rule/.test(prompt)) {     // cloud only: her words, tidied; a question when she says "כל"
      const w = ((prompt.split('<her_words>\n')[1] || '').split('\n</her_words>')[0] || '').trim();
      const topics = ((prompt.match(/Topics of her exams: (.*)\./) || [])[1] || '').split(', ');
      const topic = topics.find(t => t && w.replace(/[״"]/g, '').includes(t.replace(/[״"]/g, ''))) || 'בכל השאלות';
      return { text: w.replace(/\s+/g, ' ').replace(/ מורידים (\d+)$/, ': מורידים $1%'), topic, question: /שלב/.test(w) ? 'על כל שלב כזה, או פעם אחת בסעיף?' : '', options: /שלב/.test(w) ? ['על כל שלב', 'פעם אחת בסעיף'] : [] };
    }
    if (/TASK: find each question in the printed exam paper/.test(prompt)) {   // cloud only: each question one band of page 1
      const qs = ((prompt.match(/The questions of this exam: (.*)/) || [])[1] || '').split(',').map(x => parseInt(x, 10)).filter(Number.isFinite);
      const im = prompt.match(/image 1 = page 1, (\d+)×(\d+) px/), W = im ? +im[1] : 1000, H = im ? +im[2] : 1400;
      return { questions: qs.map((q, i) => ({ q, img: 1, box: [Math.round(W * 0.06), Math.round(H * (0.08 + i * 0.28)), Math.round(W * 0.94), Math.round(H * (0.32 + i * 0.28))] })) };
    }
    if (/find only the work the STUDENT CROSSED OUT/.test(prompt)) {   // before "ONE student": this prompt says it too
      // one small crossed-out block at the top of the last page, when there is more than one (both readings find it)
      const pages = [...prompt.matchAll(/image \d+ = page (\d+)/g)].map(m => +m[1]);
      return { pages: pages.length > 1 ? [{ page: pages.at(-1), areas: [{ box: [80, 60, 420, 120], how: 'קווים על הכתב' }] }] : [] };
    }
    if (/copy every handwritten line on the page as clear typed text/.test(prompt)) {   // "בכתב ברור": three invented lines, one word unsure
      return { lines: [{ img: 1, box: [600, 60, 940, 110], text: 'שאלה 2', dir: 'rtl', unsure: [] },
        { img: 1, box: [120, 160, 900, 230], text: 'a₈ / a₇ = (6m² + 9) / (2m² + 3) = 3', dir: 'ltr', unsure: [] },
        { img: 1, box: [300, 260, 900, 330], text: 'S = 5/4', dir: 'ltr', unsure: [{ text: '5/4', alt: ['5/9'] }] }] };
    }
    if (/Copy ALL of it into plain text/.test(prompt)) {          // a PDF rubric's pages: a short invented rubric, the page count as questions
      const n = Math.max(1, Math.min(4, +(prompt.match(/These (\d+) images/) || [])[1] || 1));
      return { text: ['מחוון לדוגמה', ...Array.from({ length: n }, (_, i) => `שאלה ${i + 1} – סדרות\nא. 40% ב. 60%`)].join('\n') };
    }
    if (/Before any paper/.test(prompt)) {
      // the questions and part weights as the rubric writes them ("שאלה 2 – סדרות", "סעיף א (30%)"); else 2, 4, 6 with א 40 / ב 60
      const rub = (prompt.split('<rubric>')[1] || '').split('</rubric>')[0];
      const found0 = fakeRubric(rub), found = found0.length ? found0 : [2, 4, 6].map(q => ({ q, topic: { 2: 'סדרות', 4: 'גאומטריה', 6: 'חדו״א' }[q], parts: [{ part: 'א', weight: 40 }, { part: 'ב', weight: 60 }] }));
      const n = +(rub.match(/עונים על (\d+)/) || rub.match(/(\d+)\s*שאלות/) || [])[1] || found.length || 3;   // "answer 4 of 6" first
      return {
        title: 'מבחן לדוגמה',
        questions: found.map(x => ({ ...x, statement: `שאלה ${x.q} לדוגמה`, answers: x.answers || 'x = 3', sum: 100, ok: true, note: '' })),
        checks: ['סכום המשקלות בכל שאלה הוא 100.'],
        asks: [{ text: 'סקיצה בלי חישוב: לתת ניקוד חלקי?', options: ['ההצעה שלי: לא', 'כן, חצי מהניקוד'], q: 4, part: 'ב', why: 'המחוון נותן ניקוד לסקיצה, אבל לא אומר מה קורה כשאין לידה חישוב.', example: 'תלמיד/ה שירטט/ה את הגרף נכון, בלי לחשב את נקודות החיתוך: 0 או 10 מתוך 20?' }],
        tracks: [{ name: 'מבחן', questions: n, points: null }],
      };
    }
    if (/ONE student/.test(prompt)) {
      const pages = [...prompt.matchAll(/image \d+ = page (\d+)/g)].map(m => +m[1]);
      // the exam's questions: on one line ("1 (topic), 2 (…)"), or one per line under the heading ("1. topic: …"), as main writes it now
      const oneLine = [...((prompt.match(/The exam's questions: ([^\n]*)/) || [])[1] || '').matchAll(/(\d+) \(/g)].map(m => +m[1]);
      const block = ((prompt.split(/The exam's questions[^\n]*:\n/)[1] || '').match(/^(?:\d+\. [^\n]*\n?)+/) || [''])[0];
      const listed = oneLine.length ? oneLine : [...block.matchAll(/^(\d+)\. /gm)].map(m => +m[1]);
      const qs = listed.length ? listed : [2, 4, 6];
      const per = Math.max(1, Math.ceil(pages.length / qs.length));
      const questions = qs.map((q, i) => ({ q, pages: pages.slice(i * per, (i + 1) * per) })).filter(x => x.pages.length);
      // the survey's fingerprints, in the same reply: part א as the rubric says, part ב the value most of the class wrote
      const prints = /CLASS SURVEY FINGERPRINT/.test(prompt) ? questions.flatMap(x => ['א', 'ב'].map(part => ({ q: x.q, part, answer: part === 'א' ? 'x = 3' : 'x = 2',
        sure: 'high', method: part === 'א' ? 'פירוק לגורמים' : 'הצבה', flags: [], img: pages.indexOf(x.pages[0]) + 1, box: part === 'א' ? [300, 200, 600, 260] : [300, 600, 600, 660] }))) : undefined;
      return { pages: pages.map(p => ({ page: p, questions: questions.filter(x => x.pages.includes(p)).map(x => x.q), draft: false, rotate: 0, note: '' })),
        questions, notes: '', prints };
    }
    /* the class analysis of one question: three findings of different weight */
    if (/BEFORE she grades question (\d+)/.test(prompt)) {
      const q = +prompt.match(/BEFORE she grades question (\d+)/)[1];
      const labels = [...prompt.split('<class>')[1].matchAll(/^(S\d+):/gm)].map(m => m[1]);
      return { findings: [
        { kind: 'value', parts: ['ב'], text: `רוב הכיתה קיבלה x = 2 בסעיף ב, והמחוון אומר x = 3.`, question: `שאלה ${q} סעיף ב: לקבל גם x = 2?`, students: labels, pct: 60, general: false,
          options: [{ label: 'כן, גם x = 2 נכון', decision: { kind: 'answer', part: 'ב', answer: 'x = 2' } }, { label: 'לא, רק x = 3', decision: null }] },
        { kind: 'common_error', parts: ['א'], text: 'שכחו לבדוק את התשובה בהצבה.', question: `שאלה ${q}: כמה להוריד על בדיקה חסרה?`, students: labels.slice(0, 2), pct: 5, general: q === 2,
          options: [{ label: 'להוריד 5%', decision: { kind: 'deduction', part: 'א', error: 'בדיקה חסרה', amount: 5 } }, { label: 'להוריד 2%', decision: { kind: 'deduction', part: 'א', error: 'בדיקה חסרה', amount: 2 } }] },
        { kind: 'method', parts: ['א'], text: 'תלמיד אחד פתר בגרף.', question: `שאלה ${q} סעיף א: פתרון גרפי מקבל ניקוד מלא?`, students: labels.slice(0, 1), pct: 40, general: false,
          options: [{ label: 'כן, ניקוד מלא', decision: { kind: 'method', part: 'א', method: 'פתרון גרפי', credit: 100 } }, { label: 'חצי', decision: { kind: 'method', part: 'א', method: 'פתרון גרפי', credit: 50 } }] },
      ] };
    }
    /* rolling corrections. The fake's filter reads a tag in her correction: [לא] → no, [אולי] → maybe, else yes. */
    if (/could change its grade or its\s+texts/i.test(prompt)) {
      const c = prompt.split('<corrections>')[1].split('</corrections>')[0];
      return { touches: /\[לא\]/.test(c) ? 'no' : /\[אולי\]/.test(c) ? 'maybe' : 'yes', why: 'fake' };
    }
    /* the check with the pages: the first step that lost points gets them back, and its deductions go */
    if (/REFRESH WITH THE PAGES/.test(prompt)) {
      const r = JSON.parse(prompt.split('<result>\n').at(-1).split('\n</result>')[0]);
      for (const p of r.parts || []) {
        const j = (p.steps || []).findIndex(st => +st.score < +st.weight); if (j < 0) continue;
        const was = p.steps[j].score; p.steps[j].score = p.steps[j].weight;
        r.marks = (r.marks || []).filter(m => !(m.kind === 'deduct' && m.part === p.part && (m.step ?? 0) === j));
        return { result: r, changed: true, answer: `סעיף ${p.part}: ${was}% → ${p.steps[j].weight}% לפי התיקון.` };
      }
      return { result: r, changed: false, answer: 'לא הורד כאן כלום.' };
    }
    if (/ALREADY GRADED/.test(prompt)) {
      const prev = JSON.parse(prompt.split('<result>\n')[1].split('\n</result>')[0]);
      return { result: prev, answer: 'לא שיניתי דבר (תשובה לדוגמה).', rule: { text: '', general: false } };
    }
    const g = prompt.match(/TASK: grade question (\d+)/);
    if (g) {
      const q = +g[1];
      const img = [...prompt.matchAll(/image (\d+): (\d+)×(\d+) px/g)].map(m => ({ i: +m[1], w: +m[2], h: +m[3] }))[0] || { i: 1, w: 1000, h: 700 };
      const box = (y) => [Math.round(img.w * 0.3), Math.round(img.h * y), Math.round(img.w * 0.7), Math.round(img.h * (y + 0.06))];
      const rub = (prompt.split('<rubric>')[1] || '').split('</rubric>')[0];
      const parts = fakeRubric(rub).find(x => x.q === q)?.parts || [{ part: 'א', weight: 40 }, { part: 'ב', weight: 60 }];
      const last = parts.at(-1), lose = Math.min(last.weight, q === 4 ? 10 : 5);
      const step = 0.8 / parts.length;
      return {
        q, found: 'העבודה בדף הראשון.',
        parts: parts.map((p, k) => ({ part: p.part, img: img.i, y: Math.round(img.h * (0.1 + k * step)), path: 'פתר ובדק.',
          steps: [{ name: 'פתרון', weight: p.weight, score: p === last ? p.weight - lose : p.weight, read: p === last ? 'x = 2' : 'x = 3',
            why: p === last ? 'הדרך נכונה, אבל נפלה טעות חישוב בסוף. כדאי לבדוק בהצבה.' : 'נכון, יפה מאוד.' }] })),
        marks: [
          ...parts.filter(p => p !== last).map((p, k) => ({ kind: 'ok', img: img.i, part: p.part, pct: p.weight, box: box(0.12 + k * step) })),
          { kind: 'deduct', img: img.i, part: last.part, step: 0, amount: lose, box: box(0.12 + (parts.length - 1) * step), fix: 'x = 3', fixDir: 'ltr', why: 'טעות חישוב' },
        ],
        pageNotes: [], total: { img: img.i, box: box(0.85) }, pending: [], unclear: [], tips: [`שאלה ${q}: לבדוק את התשובה בהצבה.`],
      };
    }
    /* what the full app (app/) also asks: a rubric fix on a graded paper, the class comparison, the second look, summaries */
    /* added on main in December: the score box on page 1, a reason for a deduction, a rubric from a PDF, the skill update */
    if (/labeled "ציון"/.test(prompt)) return { scorebox: null };
    if (/Reply with only JSON: \{"why"/.test(prompt)) return { why: 'טעות חישוב (נימוק לדוגמה).' };
    if (/pages, in order, of a teacher's rubric/.test(prompt)) return { text: 'מחוון לדוגמה\nשאלה 1 – אלגברה\nסעיף א (50%)\nסעיף ב (50%)' };
    if (/You keep a math teacher's grading skill up to date/.test(prompt)) return { items: [] };
    if (/HER CORRECTION TO THE RUBRIC/.test(prompt)) {
      const r = JSON.parse(prompt.split('<result>\n')[1].split('\n</result>')[0]);
      return { result: r, changed: false, look: false, answer: 'לפי התיקון לא היה צריך לשנות כאן (תשובה לדוגמה).' };
    }
    if (/final consistency check/.test(prompt)) return { findings: [] };
    if (/THIS IS A SECOND LOOK/.test(prompt)) return { findings: [] };
    if (/EXAM SUMMARY DATA/.test(prompt)) return { common: [{ q: '', part: '', text: 'טעויות חישוב בסוף הפתרון (סיכום לדוגמה).', count: 2 }],
      lessons: ['כדאי לבדוק כל תשובה סופית בהצבה.'], next: ['לתרגל שוב בדיקת תשובות.'] };
    if (/keeps going wrong/.test(prompt)) return { lines: ['טעויות חישוב בסוף הפתרון (סיכום לדוגמה).'] };
    if (/SUGGEST RULES FROM HER CORRECTIONS/.test(prompt)) return { rules: [] };
    if (/\{"paths":/.test(prompt)) {
      const parts = (() => { try { return JSON.parse(prompt.split('<parts>\n')[1].split('\n</parts>')[0]); } catch { return []; } })();
      return { paths: parts.map(p => ({ part: p.part, path: 'פתר משוואה ובדק (לדוגמה).' })) };
    }
    throw new ClaudeError('invalid_json', 'the fake has no answer for this prompt');
  }
}

export function makeClaude(env = process.env) {
  if (env.BODEKET_CLAUDE === 'anthropic') return new AnthropicClaude({ models: modelsFrom(env) });
  return new FakeClaude({ rateLimitAt: +env.BODEKET_FAKE_RATE_LIMIT_AT || 0 });
}
