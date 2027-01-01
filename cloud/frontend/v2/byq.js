import { logo, menuButton, reportButton } from './chrome.js';
// בודקת, the new screens (B7): by question, as the owner approved it (cloud/design/concepts/byq2.html, DESIGN.md).
// One reading order on every screen: where am I → what this is → the evidence (the student's own lines) → the decision.
// Plain modules, no build step (B6). Text always goes in as text, never as markup. The data: GET …/questions/{q}/flow.
import { api, auth, ApiError } from './api.js';   // /v2/api.js is cloud/frontend/api.js (server.js)

import { h, pc, toast, errText, pageBitmap, count, dialog } from './dom.js';
import { partCards, statementLines } from './rubricview.js';
import { richText } from './mathtext.js';
import { engineOnly } from './download.js';
import { recheck, cardMenu } from './tools.js';
import { moveEditor } from './editor.js';
import { zoomView } from './zoomview.js';
import { originalQuestion } from './original.js';
import { glanceCard, glanceSeen, markGlanced } from './glance.js';
import { byStudent, askReasons } from './bys.js';
import { policyPage, topNav } from './policy.js';
import { homePage } from './home.js';
import { settingsPage, applyLook, syncLook } from './settings.js';
import { groupsPage } from './groups.js';
import { signInPage, adminPage } from './admin.js';
import { understoodPage } from './understood.js';
import { legalPage, LEGAL } from './legal.js';
import { mapPage } from './map.js';
import { newExam, setupPage } from './setup.js';
import { uploadPage } from './upload.js';
import { gradesPage } from './grades.js';
import { usagePage } from './usage.js';
import { examPage } from './exam.js';
import { peoplePage } from './people.js';

const el = document.getElementById('root');
/* each route draws through its own view: a screen still loading when she has moved on (or a re-render it started then) never
 * covers the newer one. Every screen draws with root.replaceChildren only. */
let seq = 0;
let glanceNow = null;                 // the Q key: "השאלה במבט אחד" from anywhere in a question
addEventListener('keydown', e => { if (e.code !== 'KeyQ' || e.ctrlKey || e.metaKey || e.altKey || !glanceNow) return;
  if (e.target.closest?.('input,textarea,select,[contenteditable=""],[contenteditable="true"]')) return; e.preventDefault(); glanceNow(); });
const view = n => ({ replaceChildren: (...x) => { if (n === seq) el.replaceChildren(...x); } });
let root = el;
const TIER = { shared: 'טעויות שחוזרות', her: 'צריך את ההחלטה שלך', rubric: 'לפי המחוון' };
const REASON = { big: 'הורדה גדולה', auto: 'סימון שנוסף לבד', pending: 'החלטה צהובה', unclear: 'כתב לא ברור', out: 'הוצא/ה מטעות שחוזרת' };

/* ------------------------------------------------------------ the student's lines: a crop of the page, with the mark */
/** a canvas with the lines around box (page units: width 1000), the box drawn as pencil (a proposal) or ink (decided) */
function crop(eid, m, { ink = false, around = 70, width = 900 } = {}) {
  const c = h('canvas', { role: 'img', 'aria-label': `השורות של ${m.name}, דף ${m.page}` });
  if (!m.page || !m.box) return h('div', { class: 'wait' }, 'אין מיקום על הדף.');
  pageBitmap(eid, m.sid, m.page, m.rotate).then(bm => {
    const k = bm.width / 1000, [x0, y0, x1, y1] = m.box;
    const sx = Math.max(0, (x0 - 120) * k), sy = Math.max(0, (y0 - around) * k);
    const sw = Math.min(bm.width - sx, (x1 - x0 + 240) * k), sh = Math.min(bm.height - sy, (y1 - y0 + 2 * around) * k);
    const s = width / sw; c.width = width; c.height = Math.max(40, Math.round(sh * s));
    const g = c.getContext('2d'); g.fillStyle = '#fffefb'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bm, sx, sy, sw, sh, 0, 0, c.width, c.height);
    g.lineWidth = 3; g.strokeStyle = ink ? '#cf2328' : '#8a8a86'; if (!ink) g.setLineDash([9, 6]);
    g.strokeRect((x0 * k - sx) * s - 6, (y0 * k - sy) * s - 6, (x1 - x0) * k * s + 12, (y1 - y0) * k * s + 12);
  }).catch(() => c.replaceWith(h('div', { class: 'wait' }, 'הדף לא נטען.')));
  return c;
}

/* the student's work in its context (the owner, 28.12: "hard to understand the question and the mistake"): the whole width of
 * the page, a few lines above and below, at the size it was written; the mark outlined and the rest a little dimmed. "כל הדף"
 * opens the whole page with the mark. Under it: what was read there, and why points came off (when it is this student's own). */
const ANG = '#fffefb';
const LOOK = { pending: { stroke: '#c99700', fill: 'rgba(255,214,0,.16)', dash: [] }, unclear: { stroke: '#2f6fb0', fill: 'rgba(47,111,176,.08)', dash: [4, 4] } };
/** a text with math in it (a decision, a reason): the math set as math, so it never reads backwards inside the Hebrew */
const mt = text => { const v = h('span', { class: 'mtx' }, text || ''); if (text) engineOnly().then(G => v.replaceChildren(...richText(G, text))).catch(() => {}); return v; };
/** "מה נכתב": the student's line as it was read, the math set as math (mathtext.js) */
function readLine(text) {
  const v = h('span', { class: 'rv-v' }, text);
  engineOnly().then(G => v.replaceChildren(...richText(G, text))).catch(() => {});
  return h('p', { class: 'rv-read' }, h('b', {}, 'מה נכתב'), v);
}
/* the page as it will be returned (the owner, 31.12: "I don't understand what will be written in the margin, what will be marked"):
   drawn by the artifact's own G.render, the same as the PDF, with the margin and its notes; cropped around the place, and a click
   opens the whole page in the viewer (zoomview.js), where the mark can be moved or resized. One drawing per page per screen. */
const arts = new Map(), papersSeen = new Map();
const paperOf = (eid, sid) => { if (!papersSeen.has(sid)) papersSeen.set(sid, api.paper(eid, sid)); return papersSeen.get(sid); };
function artOf(eid, sid, n, rotate) {
  const key = `${sid}:${n}:${rotate || 0}`;
  if (!arts.has(key)) arts.set(key, (async () => {
    const [G, s, bm] = await Promise.all([engineOnly(), paperOf(eid, sid), pageBitmap(eid, sid, n, rotate)]);
    const src = document.createElement('canvas'); src.width = bm.width; src.height = bm.height; src.getContext('2d').drawImage(bm, 0, 0);
    const rs = Object.entries(s.results || {}).map(([q, r]) => ({ ...r, q: +q })).filter(r => r.parts && ((r.marks || []).some(x => x.page === n) || (r.parts || []).some(x => x.page === n) || r.total?.page === n || (r.pageNotes || []).some(x => x.page === n) || r.firstPage === n));
    const drafts = new Set((s.map?.pages || []).filter(x => x.draft).map(x => x.page));
    // the student's copy, exactly as it is returned (her copy marks a part with an open decision in yellow: not here, BYQ3.md §15)
    const out = G.render(src, n, rs, { review: false, draft: drafts.has(n) });
    return { canvas: out.canvas, U: bm.width / 1000, M: G.MARGIN };
  })().catch(e => { arts.delete(key); throw e; }));
  return arts.get(key);
}
/** a yellow decision or a hard-to-read place is not drawn on the returned paper: outline it here, for her only */
function outline(g, box, kind, ox, U, M, s) {
  const lk = LOOK[kind]; if (!lk || !box) return;
  const [x0, y0, x1, y1] = box, rx = (M + x0) * U * s - 8, ry = (y0 * U - ox) * s - 8, rw = (x1 - x0) * U * s + 16, rh = (y1 - y0) * U * s + 16;
  if (lk.fill) { g.fillStyle = lk.fill; g.fillRect(rx, ry, rw, rh); }
  g.lineWidth = 3; g.strokeStyle = lk.stroke; g.setLineDash(lk.dash); g.strokeRect(rx, ry, rw, rh); g.setLineDash([]);
}
/** the whole page, big, in the viewer: on the place, and "להזיז או לשנות את הסימון" when there is a mark of hers to move */
async function bigPage(eid, q, m, item, page, rotate, box) {
  try {
    const a = await artOf(eid, m.sid, page, rotate), pic = document.createElement('canvas');
    pic.width = a.canvas.width; pic.height = a.canvas.height; const g = pic.getContext('2d'); g.drawImage(a.canvas, 0, 0);
    outline(g, box, item.kind, 0, a.U, a.M, 1);
    const f = box ? [(a.M + box[0]) * a.U, box[1] * a.U, (a.M + box[2]) * a.U, box[3] * a.U] : null;
    const extra = item.kind === 'deduct' && m.k != null && box ? [h('button', { type: 'button', class: 'zv-t', onclick: () => { document.querySelector('dialog.dlg[open]')?.close(); document.querySelector('dialog.dlg')?.remove(); moveEditor({ eid, q, item, sel: m, refresh: route }); } }, '✥ להזיז או לשנות את הסימון')] : [];
    dialog(`${m.name} · דף ${page}`, zoomView(pic, f, `${m.name}, דף ${page}, אפשר להגדיל ולהזיז`, { here: 'למקום הטעות', all: 'כל הדף', extra }));
  } catch { toast('הדף לא נטען.'); }
}
function context(eid, m, item, q) {
  const page = m.page || m.qpage, rotate = m.page ? m.rotate : m.qrotate, box = m.page && m.box ? m.box : null;
  if (!page) return h('div', { class: 'wait' }, 'אין לזה דף במבחן.');
  const c = h('canvas', { role: 'button', tabindex: '0', class: 'asret', 'aria-label': `הדף של ${m.name}, דף ${page}, כמו שיוחזר. לחיצה: הגדלה`, title: 'לחיצה: הגדלה' });
  artOf(eid, m.sid, page, rotate).then(a => {
    // the margin and the page up to a little past the place: the notes stay readable (the margin is wide: G.MARGIN units)
    const xw = box ? Math.min(a.canvas.width, (a.M + Math.min(1000, box[2] + 160)) * a.U) : a.canvas.width;
    const W = 1100, s = W / xw, pageH = a.canvas.height / a.U;
    const pad = box && box[3] - box[1] > 300 ? 50 : 150;                    // a tall mark (a sketch): a little around it
    const y0 = box ? Math.max(0, box[1] - pad) : 0, y1 = box ? Math.min(pageH, box[3] + pad) : Math.min(pageH, 700);
    c.width = W; c.height = Math.max(60, Math.round((y1 - y0) * a.U * s));
    const g = c.getContext('2d'); g.fillStyle = ANG; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(a.canvas, 0, y0 * a.U, xw, (y1 - y0) * a.U, 0, 0, c.width, c.height);
    outline(g, box, item.kind, y0 * a.U, a.U, a.M, s);
  }).catch(() => c.replaceWith(h('div', { class: 'wait' }, 'הדף לא נטען.')));
  const open = () => { bigPage(eid, q, m, item, page, rotate, box); };
  c.addEventListener('click', open); c.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(ev); } });
  // what the margin of this paper says now for this mark, with the number it has on the page and in the margin (① …)
  const now = h('p', { class: 'own' });
  if (item.kind === 'deduct' && m.k != null) Promise.all([engineOnly(), paperOf(eid, m.sid)]).then(([G, s]) => {
    const r = s.results?.[q], mk = r?.marks?.[m.k], n = r ? G.deductNums(r).get(m.k) : null;
    if (!mk) return; now.replaceChildren(h('b', {}, `בשוליים עכשיו${n ? ' ' + G.circled(n) : ''}: `), mt(G.markLine(r, mk) || '—'));
  }).catch(() => {});
  return h('div', { class: 'ctx' }, h('div', { class: 'ctxview' }, c),
    box && !m.approx ? null : h('p', { class: 'nobox' }, !box ? `אין סימון מדויק: זה הדף של השאלה (דף ${page}).` : m.approx === 'mark' ? 'המקום בקירוב: הסימון של אותו שלב.' : m.approx === 'part' ? `המקום בקירוב: איפה שסעיף ${item.part} מתחיל.` : 'המקום בקירוב: תחילת השאלה בדף.'),
    h('div', { class: 'ctxbar' },
      h('button', { class: 'linkish', type: 'button', onclick: ev => { ev.stopPropagation(); open(); } }, '🔍 הגדלה'),
      m.read ? readLine(m.read) : null,
      now,
      cardMenu({ eid, q, item, sel: m, refresh: route })));
}
/** "השאלה והמחוון לסעיף": the question as given and the rubric's part this is about, folded, loaded when opened */
function contextOf(eid, q, part) {
  const body = h('div', { class: 'qctx-body' }, h('p', { class: 'wait' }, 'נטען…'));
  const d = h('details', { class: 'qctx' }, h('summary', {}, part ? `השאלה והמחוון לסעיף ${part}` : 'השאלה והמחוון'), body);
  let done = false;
  const load = async () => {
    if (!d.open || done) return; done = true;
    try {
      const [ex, r, G, o] = await Promise.all([api.exam(eid), api.rubric(eid).catch(() => ({})), engineOnly().catch(() => null), api.original(eid, q).catch(() => ({}))]);
      const uq = (ex.understanding?.questions || []).find(x => +x.q === +q) || { q, parts: [] };
      const sec = (G?.rubricSection ? G.rubricSection(r.text || '', +q).section : '').split(/\n(?=שאלה \d+\s*[–-])/)[0];
      const st = o?.statement || uq.statement || '';
      body.replaceChildren(h('div', { class: 'qctx-q' }, h('span', { class: 'src' }, 'השאלה'), h('div', { class: 'qtext' }, ...statementLines(G, st))),
        h('div', { class: 'pcs' }, ...partCards({ G, q: uq, sec, only: part })));
    } catch { body.replaceChildren(h('p', { class: 'wait' }, 'לא נטען. אפשר לנסות שוב.')); done = false; }
  };
  d.addEventListener('toggle', load); queueMicrotask(load);   // open from the start (beside one student's work): loads at once
  return d;
}

/* ------------------------------------------------------------ routing */
async function route() {
  glanceNow = null;
  const v = root = view(++seq);
  const [first, eid, kind, q, item, n] = (location.hash.replace(/^#\/?/, '').split('#')[0] || '').split('/').map(decodeURIComponent);
  if (LEGAL[first]) return legalPage(v, first);          // open before sign-in too
  if (!auth.get()) { const me = await api.session(); if (me) auth.cookie(true); else return signIn(); }
  try {
    if (first === 'students') return await peoplePage(v, eid || null);
    if (first === 'usage') return await usagePage(v, eid || null);
    if (first === 'rules') return await policyPage(v, eid || null, kind || null);
    if (first === 'new') return newExam(v);
    if (first === 'settings') return await settingsPage(v);
    if (first === 'groups') return await groupsPage(v, eid || null);
    if (first === 'admin') return await adminPage(v);
    if (first === 'exams') return await homePage(v);
    if (first === 'map') { location.replace('#/'); return; }
    if (!eid) return await mapPage(v);                         // דף הבית: where she lands
    if (kind === 'setup') return await setupPage(v, eid, q || null);
    if (kind === 'grades') return await gradesPage(v, eid);
    if (kind === 'understood') return await understoodPage(v, eid);
    if (kind === 'upload') return await uploadPage(v, eid, q === 'more');
    if (kind === 's') return await byStudent(v, eid, q || null, item || null, n || null);
    if (q == null || q === '') return await examPage(v, eid);
    return await byQuestion(eid, +q, item || null, v);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) { auth.clear(); return signIn(); }
    if (!(e instanceof ApiError)) console.error(e);
    v.replaceChildren(h('p', { class: 'err', style: 'padding:40px' }, errText(e)));
  }
}
applyLook();
addEventListener('hashchange', route);
route();
if (auth.get()) syncLook();

function signIn() { signInPage(root, () => { if (location.hash.startsWith('#/settings')) location.hash = '#/'; route(); syncLook(); }); }
const bar = (crumb, qs) => h('header', { class: 'bar' }, logo(), h('span', { class: 'crumb' }, crumb), qs || null, menuButton('exams'), reportButton());

/** a list item that opens like a link: reachable and pressed from the keyboard too */
const keyGo = fn => ({ tabindex: 0, onkeydown: ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fn(); } } });

/* ------------------------------------------------------------ by question */
const selected = new Map();          // item → the student she clicked (the tools act on that student's paper)
let onSelect = () => {};
const openFold = {};                 // the queue: which tier shows what she already went over
async function byQuestion(eid, q, itemId, root) {
  arts.clear(); papersSeen.clear();
  const [ex, qs, f, sv] = await Promise.all([api.exam(eid), api.questions(eid), api.flow(eid, q), api.surveyState(eid, q).catch(() => null)]);
  const before = (sv?.card?.main || []).filter(i => i.q === q);       // "לפני שמתחילים": the class survey's open questions here
  const topic = qs.find(x => x.q === q)?.topic;
  const open = f.items.filter(i => !i.done), rubric = f.items.filter(i => i.tier === 'rubric');
  // what to show: the item asked for, else the first that waits (shared, then her), then the rubric list, then the end
  const answered = qs.find(x => x.q === q)?.answered ?? null;
  // "השאלה במבט אחד" first, the first time she opens the question with something in it (BYQ3.md §9, step 0)
  let cur = itemId === 'glance' || (itemId == null && (open.length || before.length) && !glanceSeen(eid, q)) ? 'glance' : (itemId == null || itemId === 'before') && before.length && !skipped.has(`${eid}/${q}`) ? 'before' : itemId === 'rubric' ? 'rubric' : itemId === 'end' ? 'end' : f.items.find(i => i.id === itemId)
    || open.find(i => i.tier !== 'rubric') || (rubric.some(i => !i.done) ? 'rubric' : 'end');
  if (!f.items.length && !before.length && itemId == null) {  // nothing at all in this question: on to the next that needs her
    const nq = await nextWithWork(eid, qs, q);
    location.replace(nq != null ? `#/e/${encodeURIComponent(eid)}/q/${nq}` : `#/e/${encodeURIComponent(eid)}/s`); return;
  }
  const go = id => { location.hash = `#/e/${encodeURIComponent(eid)}/q/${q}${id ? '/' + id : ''}`; };
  const next = () => { const t = `#/e/${encodeURIComponent(eid)}/q/${q}`; if (location.hash === t) route(); else location.hash = t; };
  const phaseOf = c => c === 'glance' ? 'glance' : c === 'before' ? 'before' : c === 'rubric' ? 'rubric' : c === 'end' ? 'end' : c.tier;
  const ph = phaseOf(cur);
  const n = t => f.items.filter(i => i.tier === t), left = t => n(t).filter(i => !i.done).length;
  const phase = (t, label) => {
    const all = n(t).length, d = all - left(t);
    const on = ph === t, dn = !on && all > 0 && !left(t);
    return h('span', { class: on ? 'on' : dn ? 'dn' : null }, dn ? '✓ ' : '', label, all ? ` · ${on && t !== 'rubric' ? `${Math.min(d + 1, all)} מתוך ${all}` : all}` : ' · אין');
  };
  const answeredHere = sv?.card?.questions?.includes(q) ? (sv.card.answered || 0) : 0;
  const where = h('div', { class: 'where' }, h('span', { class: 'phase' }, h('span', { class: ph === 'glance' ? 'on' : 'dn' }, ph === 'glance' ? 'במבט אחד' : '✓ במבט אחד'), before.length || answeredHere ? h('span', { class: ph === 'before' ? 'on' : ph === 'glance' ? null : 'dn' }, ph === 'before' || ph === 'glance' ? `לפני שמתחילים · ${before.length}` : '✓ לפני שמתחילים') : null, phase('shared', TIER.shared), phase('her', 'צריך אותך'), phase('rubric', TIER.rubric),
    h('span', { class: ph === 'end' ? 'on' : null }, 'סוף השאלה')),
    typeof cur === 'object' ? h('span', {}, cur.tier === 'shared' ? `סעיף ${cur.part}` : `${cur.members[0].name} · סעיף ${cur.part}`) : null);

  const main = h('main', {}, where, cur === 'glance' ? null : h('div', { class: 'orig-phone' }, originalQuestion(eid, q)));   // the glance has the question itself   // on the phone the narrow column is hidden
  if (cur === 'glance') { const g = glanceCard(eid, q, { f, before: before.length, answered, start: () => { markGlanced(eid, q); next(); } });
    main.append(g.card, h('div', { class: 'decide gl-dec' }, g.what)); }
  else if (cur === 'before') main.append(...beforeView(eid, q, before, sv.card, next));
  else if (typeof cur === 'object') main.append(...itemView(eid, q, cur, f, next));
  else if (cur === 'rubric') main.append(...rubricView(eid, q, rubric, next));
  else main.append(...endView(eid, q, f, qs, go, await nextWithWork(eid, qs, q)).filter(Boolean));   // the next question with something open

  // the question's map, in the order of the solution, in the three tiers
  const map = h('ol', { class: 'map' });
  map.append(h('li', { class: `ind gl${cur === 'glance' ? ' now' : glanceSeen(eid, q) ? ' dn' : ''}`, onclick: () => go('glance'), ...keyGo(() => go('glance')), 'aria-current': cur === 'glance' ? 'step' : null },
    h('span', { class: 'd', 'aria-hidden': 'true' }, cur !== 'glance' && glanceSeen(eid, q) ? '✓' : ''), h('b', {}, 'השאלה במבט אחד'), h('small', {}, 'מה נשאל, הפתרון, כמה כל סעיף שווה')));
  for (const t of ['shared', 'her', 'rubric']) {
    const its = n(t); map.append(h('li', { class: 'pt' }, TIER[t]));
    if (!its.length) { map.append(h('li', { class: 'ind' }, h('span', { class: 'd' }), h('b', {}, 'אין'), h('small', {}, t === 'shared' ? 'אף טעות לא חזרה אצל שני תלמידים' : 'אין כאן כלום'))); continue; }
    if (t === 'rubric') { map.append(h('li', { class: `ind${ph === 'rubric' ? ' now' : !left('rubric') ? ' dn' : ''}`, onclick: () => go('rubric'), ...keyGo(() => go('rubric')) },
      h('span', { class: 'd' }), h('b', {}, `${its.length} הורדות קטנות`), h('small', {}, 'עוברים עליהן ברשימה אחת'))); continue; }
    // what she went over folds into one line (her first real try: "אפשר לקפל את מה שעברנו עליו"); the item open now always shows
    const past = its.filter(i => i.done && i !== cur);
    if (past.length) { const fold = h('li', { class: 'fold', role: 'button', tabindex: '0', 'aria-expanded': String(!!openFold[t]) }, h('span', { class: 'd', 'aria-hidden': 'true' }, '✓'),
      h('b', {}, `עברת על ${past.length}`), h('small', {}, openFold[t] ? 'לקפל' : 'להציג'));
      const flip = () => { openFold[t] = !openFold[t]; fold.setAttribute('aria-expanded', String(openFold[t])); fold.lastChild.textContent = openFold[t] ? 'לקפל' : 'להציג'; map.querySelectorAll(`li[data-fold="${t}"]`).forEach(x => { x.hidden = !openFold[t]; }); };
      fold.onclick = flip; fold.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } }; map.append(fold); }
    for (const i of its) map.append(h('li', { 'data-fold': i.done && i !== cur ? t : null, hidden: i.done && i !== cur && !openFold[t] ? '' : null, class: `${t === 'her' ? 'ind' : ''}${i === cur ? ' now' : i.done ? ' dn' : ''}`, onclick: () => go(i.id), ...keyGo(() => go(i.id)), 'aria-current': i === cur ? 'step' : null },
      h('span', { class: 'd', 'aria-hidden': 'true' }, i.done && i !== cur ? '✓' : ''), h('b', {}, t === 'shared' ? mt(i.why || i.stepName || `סעיף ${i.part}`) : `${i.members[0].name} · סעיף ${i.part}`),
      h('small', {}, h('em', { class: 'stt' }, i === cur ? 'עכשיו' : i.done ? 'עברת' : 'מחכה'), ' · ', t === 'shared' ? `סעיף ${i.part} · ${i.members.length} תלמידים` : REASON[i.reason] || i.why)));
  }
  const side = h('aside', { class: 'side' }, originalQuestion(eid, q), h('h2', {}, `בשאלה ${q}, לפי סדר הפתרון`), (() => { const all = f.items.length, d = f.items.filter(i => i.done).length;
    return h('div', { class: 'qprog' }, h('span', {}, all ? `עברת על ${d} מתוך ${all}` : 'אין כאן מה לעבור'), h('span', { class: 'bar2' }, h('i', { style: `width:${all ? Math.round(d / all * 100) : 100}%` })), h('span', { class: 'leg' }, h('i', { class: 'k now' }), 'עכשיו', h('i', { class: 'k' }), 'מחכה', h('i', { class: 'k dn' }), 'עברת')); })(), map,
    h('p', { style: 'margin:0;font-size:14px;color:var(--ink-3)' }, 'טעות שחוזרת: אצל שני תלמידים או יותר. צריך אותך: הורדה גדולה, סימון שנוסף לבד, החלטה צהובה או כתב לא ברור. לפי המחוון: הורדה קטנה, עד 10%.'));
  const item = typeof cur === 'object' ? cur : null;
  onSelect = sid => { if (!item) return; selected.set(item.id, sid); main.querySelectorAll('.crop').forEach(c => c.classList.toggle('sel', c.dataset.sid === sid)); };
  const qsNav = h('nav', { class: 'qs', 'aria-label': 'שאלות' }, qs.map(x => h('a', { href: `#/e/${encodeURIComponent(eid)}/q/${x.q}`, class: x.q === q ? 'on' : x.approved && x.approved === x.answered ? 'dn' : null }, String(x.q))));
  // the decision in its own column, beside the pages and never over them (BYQ3.md §4); the rubric's part on top of it
  const dec = h('aside', { class: 'dec', 'aria-label': 'ההחלטה' });
  const beside = main.querySelector('.qctx.beside'); if (beside) dec.append(beside);
  const d = main.querySelector(':scope > .decide'); if (d) dec.append(d);
  const gBtn = h('button', { class: 'glb', 'aria-keyshortcuts': 'Q', onclick: () => showGlance() }, 'השאלה במבט אחד');
  const showGlance = () => { if (cur === 'glance' || document.querySelector('dialog.dlg[open]')) return; const g = glanceCard(eid, q, { f, before: before.length, answered, heading: false });
    dialog(`שאלה ${q} במבט אחד`, h('div', { class: 'glance in-dlg' }, g.card, g.what)).classList.add('gl-dlg'); };
  glanceNow = showGlance;
  const app = h('div', { class: 'app byq3' }, bar([h('a', { href: `#/e/${encodeURIComponent(eid)}` }, `${ex.title} · ${ex.cls || ''}`), ' › ', h('b', {}, `שאלה ${q}${topic ? ' · ' + topic : ''}`)], [qsNav, gBtn]), side, main, dec);
  colGrips(app);
  root.replaceChildren(app);
}

/* the two side columns can be made wider or narrower (the owner, 31.12): drag the line between them, or the arrows on it;
   a double click puts it back. Kept on this computer. */
const COLS = 'bodeket.byq.cols';
function colGrips(app) {
  let w = { qw: 300, dw: 440 };
  try { w = { ...w, ...JSON.parse(localStorage.getItem(COLS) || '{}') }; } catch {}
  const lim = { qw: [220, 560], dw: [320, 720] };
  const set = (k, v, keep = true) => { const [a, b] = lim[k], room = app.clientWidth - (k === 'qw' ? w.dw : w.qw) - 480;   // the pages keep 480px at least
    w[k] = Math.round(Math.max(a, Math.min(b, room, v))); app.style.setProperty(`--${k}`, `${w[k]}px`);
    grips[k].setAttribute('aria-valuenow', String(w[k])); if (keep) try { localStorage.setItem(COLS, JSON.stringify(w)); } catch {} };
  const grip = (k, label) => {
    const g = h('div', { class: `colgrip g-${k}`, role: 'separator', 'aria-orientation': 'vertical', tabindex: '0', 'aria-label': label, 'aria-valuemin': String(lim[k][0]), 'aria-valuemax': String(lim[k][1]), title: 'לגרור כדי לשנות את הרוחב · לחיצה כפולה: כמו בהתחלה' });
    g.addEventListener('pointerdown', e => { g.setPointerCapture(e.pointerId); g.classList.add('on'); e.preventDefault(); });
    g.addEventListener('pointermove', e => { if (!g.hasPointerCapture(e.pointerId)) return; const r = app.getBoundingClientRect(); set(k, k === 'qw' ? r.right - e.clientX : e.clientX - r.left); });
    g.addEventListener('pointerup', e => { g.releasePointerCapture(e.pointerId); g.classList.remove('on'); });
    g.addEventListener('dblclick', () => set(k, k === 'qw' ? 300 : 440));
    g.addEventListener('keydown', e => { const d = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0; if (!d) return; e.preventDefault();
      set(k, w[k] + (k === 'qw' ? d : -d) * 24); });
    return g;
  };
  const grips = { qw: grip('qw', 'רוחב הרשימה של השאלה'), dw: grip('dw', 'רוחב ההחלטה') };
  app.append(grips.qw, grips.dw);
  requestAnimationFrame(() => { set('qw', w.qw, false); set('dw', w.dw, false); });
}

/* "לפני שמתחילים" (B11, PLAN.md §10): before the question is gone over, one question about the whole class at a time, with
   the students' own lines as examples; her answer goes into the rubric (a correction: what she already approved gets a
   proposal). "לא יודעת עכשיו" asks her on each paper it concerns; "לדלג" leaves the card for now. */
const skipped = new Set();
function beforeView(eid, q, items, card, next) {
  const it = items[0], ask = h('div', { class: 'choice before-opts', role: 'radiogroup', 'aria-label': 'מה להחליט' });
  let pick = 0;
  const opts = it.options.map((o, i) => h('div', { class: 'opt' + (i === 0 ? ' on' : ''), role: 'radio', tabindex: 0, 'aria-checked': String(i === 0), 'data-i': i },
    h('b', {}, o.label), i === 0 ? h('span', {}, 'ההמלצה') : null));
  opts.forEach(o => { const sel = () => { pick = +o.dataset.i; opts.forEach(x => { x.classList.toggle('on', x === o); x.setAttribute('aria-checked', String(x === o)); }); };
    o.addEventListener('click', sel); o.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); sel(); } }); });
  ask.append(...opts);
  const ex = h('div', { class: 'evid before-ex' });
  (it.examples || []).slice(0, 3).forEach((_, n) => { const c = h('canvas', { class: 'bx', role: 'img', 'aria-label': `דוגמה ${n + 1} מהכיתה` }); ex.append(h('div', { class: 'crop' }, c));
    api.example(eid, it.id, n).then(async e => { const bm = await pageBitmap(eid, e.sid, e.page, 0), k = bm.width / 1000, [x0, y0, x1, y1] = e.crop;
      c.width = Math.round((x1 - x0) * k); c.height = Math.round((y1 - y0) * k); c.getContext('2d').drawImage(bm, x0 * k, y0 * k, c.width, c.height, 0, 0, c.width, c.height); }).catch(() => c.parentElement.remove()); });
  const send = async b => { try { const out = await api.answerItem(eid, it.id, b); toast(b.later ? 'נשמר: בכל מבחן שזה נוגע לו, זה יחכה לך.' : out.correction ? 'נשמר במחוון. מה שכבר אישרת יקבל הצעה.' : 'נשמר.'); next(); } catch (e) { toast(errText(e)); } };
  return [h('span', { class: 'kind' }, `לפני שמתחילים · ${items.length === 1 ? 'שאלה אחת על כל הכיתה' : `${items.length} שאלות על כל הכיתה`}`),
    h('div', { class: 'what' }, h('h1', {}, it.question), h('p', { class: 'sub' }, it.text, it.count ? ` ${it.count === 1 ? 'תלמיד/ה אחד/ת' : `${it.count} תלמידים`} בשאלה ${q}.` : '')),
    ex.children.length ? ex : null,
    h('div', { class: 'decide' }, h('span', { class: 'q' }, 'מה להחליט, לכל הכיתה?'), ask,
      h('div', { class: 'go' }, h('button', { class: 'ink', onclick: () => send({ option: pick }) }, 'להחליט כך'),
        h('button', { class: 'ghost keep', onclick: () => send({ later: true }) }, 'לא יודעת עכשיו'),
        h('button', { class: 'linkish', onclick: () => { skipped.add(`${eid}/${q}`); next(); } }, 'לדלג בינתיים')),
      h('span', { class: 'note' }, 'ההחלטה נכנסת למחוון לפני הבדיקה. מבחן שכבר אישרת לא משתנה לבד: הוא מקבל הצעה.'))];
}

/* one item: a shared mistake, or one student's */
function itemView(eid, q, it, f, next) {
  const many = it.members.length, approved = it.members.filter(m => m.state === 'approved');
  const title = it.kind === 'pending' ? 'החלטה צהובה' : it.kind === 'unclear' ? 'הכתב לא ברור' : mt(it.why || it.stepName || 'הורדה');
  const sub = it.kind !== 'deduct' ? mt(it.why || '')
    : many > 1 ? [`${many} תלמידים איבדו נקודות באותו מקום בסעיף ${it.part}${it.stepName ? ' (' + it.stepName + ')' : ''}. ירדו `, pc(it.amount), ' לרובם.']
    : [`ירדו `, pc(it.amount), ` בסעיף ${it.part}.`, it.reason ? ` ${REASON[it.reason]}: לכן זה מחכה לך.` : ''];
  const what = h('div', { class: 'what' }, h('h1', {}, title), h('p', { class: 'sub' }, sub), it.done ? h('span', { class: 'rule' }, 'כבר החלטת: ', it.done.amount != null ? pc(it.done.amount) : 'כמו שנבדק') : null, many > 1 ? contextOf(eid, q, it.part) : null);
  const selSid = selected.get(it.id) || it.members[0].sid;
  const evid = h('div', { class: 'evid' }, it.members.map(m => h('div', { class: `crop${m.sid === selSid ? ' sel' : ''}`, 'data-sid': m.sid, tabindex: '0', 'aria-label': `לבחור את ${m.name} (הכלים יפעלו על המבחן הזה)`, onclick: () => onSelect(m.sid), onkeydown: ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onSelect(m.sid); } } },
    h('div', { class: 'ch' }, h('b', {}, m.name), h('span', {}, m.page ? `דף ${m.page}` : ''), m.amount != null && it.kind === 'deduct' ? h('span', { class: 'tag-p' }, `−${m.amount}% ?`) : null,
      many > 1 && it.kind === 'deduct' ? h('label', { class: 'inc', onclick: ev => ev.stopPropagation() }, h('input', { type: 'checkbox', checked: true, 'data-sid': m.sid, onchange: ev => onIncl(m.sid, ev.target.checked) }), ' בהחלטה הזו') : null),
    context(eid, m, it, q), m.state === 'approved' ? h('span', { class: 'was' }, 'המבחן הזה כבר אושר: שינוי יחכה לך כהצעה') : null,
    m.pagesChanged ? h('span', { class: 'was changed' }, 'הדפים של המבחן השתנו. ', h('button', { class: 'linkish', onclick: ev => { ev.stopPropagation(); recheck(eid, m, route, true); } }, 'לבדוק מחדש')) : null)));
  if (many === 1) evid.style.gridTemplateColumns = 'minmax(0,1fr)';
  const decide = h('div', { class: 'decide' });
  let onIncl = () => {};
  const send = async (body, msg) => {
    try { const r = await api.flowDecide(eid, q, it.id, body); toast(msg(r)); next(); }
    catch (e) { toast(errText(e)); }
  };
  if (it.kind === 'deduct') {
    let pick = it.done?.amount ?? it.amount;
    const top = +it.weight || 100, half = v => Math.round(v * 2) / 2;   // never more than the step is worth (the Chrome pass: 15% offered on a 12% step)
    const opts = [...new Set([0, half(top / 4), half(top / 2), top, it.amount].map(Number).filter(v => Number.isFinite(v) && v >= 0 && v <= top))].sort((a, b) => a - b);
    const row = h('div', { class: 'amount', role: 'group', 'aria-label': 'כמה להוריד' });
    const primary = h('button', { class: 'ink' });
    // who is in this decision (a shared mistake): she can take a student out, whose deduction then waits for her alone (BYQ3.md §5)
    const incl = new Set(it.members.map(m => m.sid));
    const n = () => incl.size, all = () => many > 1 ? (n() === 1 ? ' לתלמיד/ה אחד/ת' : ` לכל ה־${n()}`) : '';
    const label = () => { primary.textContent = pick ? `לשמור: להוריד ${pick}%${all()}` : `לשמור: בלי הורדה${all()}`; primary.disabled = !n(); };
    // what will be written in the margin: hers to change; it goes to everyone in the decision
    // the margin stays as it was unless she chooses to write one line for all (her first real try: "למה להחליף?"): opened by a button, or at once when a reason is missing
    const lacks = it.members.some(m => !String(m.why || '').trim());
    const note = h('textarea', { class: 'mnote', rows: 3, maxlength: 300, 'aria-label': 'מה ייכתב בשוליים', hidden: !lacks }); note.value = it.why || '';
    let base = note.value, typed = false; note.addEventListener('input', () => { typed = true; });
    // it starts from the line that is printed now (G.markLine: what the margin says), on the first student's paper
    const m0 = it.members[0]; if (m0?.k != null) Promise.all([engineOnly(), paperOf(eid, m0.sid)]).then(([G, s]) => { const r = s.results?.[q], mk = r?.marks?.[m0.k];
      if (mk && !typed) { note.value = base = G.markLine(r, mk); } }).catch(() => {});
    // what happens: each student's grade in the question and the exam, now and with this amount
    const who = h('div', { class: 'who', 'aria-live': 'polite' });
    let pv = 0;
    const preview = async () => { const my = ++pv;
      try { const r = await api.flowPreview(eid, q, it.id, { amount: pick }); if (my !== pv) return;
        who.replaceChildren(...r.members.map(x => { const inn = incl.has(x.sid);
          return h('div', { class: `r${inn ? '' : ' out'}` }, h('span', {}, x.name),
            h('span', { class: 'st' }, !inn ? 'הוצא/ה מההחלטה: יחכה לך לבד' : x.approved ? 'כבר אושר: יחכה כהצעה' : Math.round(x.q.from) === Math.round(x.q.to) ? `ציון השאלה ${Math.round(x.q.from)}` : `ציון השאלה ${Math.round(x.q.from)} ← ${Math.round(x.q.to)}`),
            h('span', { class: 'g' }, inn && x.exam.from !== x.exam.to ? [h('s', {}, String(x.exam.from)), ' ', String(x.exam.to)] : String(x.exam.from))); })); } catch { /* the panel stays as it was */ } };
    const changed = () => { label(); preview(); };
    onIncl = (sid, on) => { if (on) incl.add(sid); else incl.delete(sid); evid.querySelector(`.crop[data-sid="${CSS.escape(sid)}"]`)?.classList.toggle('out', !on); changed(); };
    const other = h('input', { type: 'number', class: 'own-score', min: 0, max: top, step: 0.5, inputmode: 'decimal', hidden: true, 'aria-label': `כמה להוריד, מ־0 עד ${top}%` });
    const warn = h('small', { class: 'own-warn', role: 'status' });
    other.addEventListener('input', () => { const v = parseFloat(other.value); warn.textContent = Number.isFinite(v) && (v < 0 || v > top) ? `אפשר מ־0 עד ${top}%: זה כל מה שהשלב שווה.` : ''; });   // said at once, as she types (the Chrome pass: 20 said nothing)
    other.addEventListener('change', () => { const v = half(parseFloat(other.value)); if (!Number.isFinite(v) || v < 0 || v > top) { warn.textContent = `אפשר מ־0 עד ${top}%: זה כל מה שהשלב שווה.`; return; }
      if (!opts.includes(v)) opts.push(v); opts.sort((a, b) => a - b); pick = v; draw(); changed(); });
    const draw = () => row.replaceChildren(...opts.map(a => h('button', { class: `${a === pick ? 'on' : ''}${a === it.amount ? ' claude' : ''}`, 'aria-pressed': String(a === pick), onclick: () => { pick = a; draw(); changed(); } },
      h('bdi', { dir: 'ltr' }, `${a}%`), a === it.amount ? h('small', {}, 'הוצע') : null)),
      h('button', { onclick: () => { other.hidden = false; other.value = String(pick); other.focus(); other.select(); } }, 'אחר'), other, warn);
    draw(); changed();
    primary.onclick = () => {
      const b = {}, text = note.hidden ? '' : note.value.trim();
      if (pick !== it.amount) b.amount = pick;
      if (text && text !== base.trim()) b.why = text;
      if (pick > 0 && !text && it.members.some(m => incl.has(m.sid) && !String(m.why || '').trim())) { note.focus(); return toast('לכל הורדה צריך נימוק: מה חסר, ואיך עושים נכון.'); }
      if (n() < many) b.sids = [...incl];
      const same = b.amount == null && b.why == null;
      send(b, r => same ? 'נשמר, כמו שנבדק.' : `נשמר. ${count(r.changed, 'מבחן אחד עודכן', 'מבחנים עודכנו')}${r.proposals.length ? `, ו${count(r.proposals.length, 'אחד מחכה', 'מחכים')} לך כהצעה` : ''}.`);
    };
    decide.append(h('span', { class: 'q' }, many > 1 ? `כמה להוריד לכל אחד/ת?` : 'כמה להוריד?', it.weight ? h('small', { class: 'stepw' }, ` · השלב שווה ${top}%`) : null), row,
      (() => { let show; const hint = h('small', { class: 'nhint' }), keep = h('p', { class: 'keepnote' }), btn = h('button', { class: 'ghost keep wr' }), back = h('button', { class: 'linkb' }, 'בלי: להשאיר כמו שכתוב');
        show = () => { const on = !note.hidden; keep.hidden = on; btn.hidden = on; back.hidden = !on || lacks; hint.hidden = !on;
          keep.textContent = many > 1 ? 'בכל דף נשאר המשפט שכבר כתוב שם ("בשוליים עכשיו" מתחת לכל דף). ההורדה עצמה כבר מסומנת: כאן רק מאשרים כמה.' : 'המשפט שכבר כתוב בשוליים נשאר ("בשוליים עכשיו" מתחת לדף).';
          btn.textContent = many > 1 ? 'לכתוב משפט אחד לכולם' : 'לשנות את המשפט';
          hint.textContent = lacks ? 'אצל חלק מהתלמידים אין עדיין נימוק: המשפט הזה ייכתב אצלם, במקום המשפט עם המספר של הסימון.' : many > 1 ? 'המשפט הזה יחליף בכל דף את המשפט עם המספר של הסימון, כדי שכולם יקבלו אותו הסבר.' : 'המשפט הזה יחליף את המשפט עם המספר של הסימון.'; };
        const mpv = h('p', { class: 'mpv', 'aria-hidden': 'true' }), upd = () => { const v = note.value.trim(); mpv.hidden = note.hidden || !/[\^_\/=]|\d/.test(v); mpv.replaceChildren(h('small', {}, 'כך זה יודפס: '), mt(v)); };   // x^2 as it will look
        note.addEventListener('input', upd); const show0 = show; show = () => { show0(); upd(); };
        btn.onclick = () => { note.hidden = false; show(); note.focus(); }; back.onclick = () => { note.hidden = true; show(); };
        show();
        return h('div', { class: 'dsec' }, h('span', { class: 'q' }, 'מה ייכתב בשוליים'), keep, btn, note, mpv, hint, back); })(),
      h('div', { class: 'dsec' }, h('span', { class: 'q' }, 'מה יקרה'), who),
      h('div', { class: 'go' }, primary, h('span', { class: 'note' }, nextNote(f, it))));
  } else if (it.kind === 'pending') {
    const m = it.members[0];
    const w = +it.weight || 0, opts = (it.options || []).filter(o => !o.mine);
    const pts = o => w ? h('small', {}, `${o.score} מתוך ${w}`) : null;
    const save = async (fn, msg) => { try { const s = await api.paper(eid, m.sid); const after = await fn(s.version); toast(msg); await askReasons(eid, after, q); next(); } catch (e) { toast(errText(e)); } };   // on the paper: it leaves the flow by itself
    const own = h('input', { type: 'number', class: 'own-score', min: 0, max: w || undefined, step: 0.5, inputmode: 'decimal', 'aria-label': `כמה נקודות${w ? ` מתוך ${w}` : ''}`, hidden: true });
    const ownGo = h('button', { class: 'ink', hidden: true, onclick: () => { const v = +own.value; if (own.value === '' || !(v >= 0) || (w && v > w)) { own.focus(); return toast(w ? `מספר מ־0 עד ${w}.` : 'צריך מספר.'); }
      save(ver => api.decideScore(eid, m.sid, q, m.i, v, ver), `נשמר: ${v}${w ? ` מתוך ${w}` : ''}.`); } }, 'לשמור');
    const other = h('button', { class: 'ghost keep', onclick: () => { own.hidden = false; ownGo.hidden = false; other.hidden = true; own.focus(); } }, 'ניקוד אחר');
    decide.append(h('span', { class: 'q' }, mt(it.why || 'מה מחליטים?'), w ? h('small', { class: 'stepw' }, ` · ${it.stepName ? `${it.stepName}, ` : ''}עד ${w} נקודות בשלב`) : null),
      h('div', { class: 'go' }, opts.map((o, k) => h('button', { class: k ? 'ghost keep' : 'ink', onclick: () => save(ver => api.decide(eid, m.sid, q, m.i, (it.options || []).indexOf(o), ver), `נשמר: ${o.label}.`) }, mt(o.label), pts(o))),
        other, own, ownGo));
  } else {                                                // hard to read: how it was read, and her reading if it is not that
    const m = it.members[0];
    const box = h('div', { class: 'readas' }, h('b', {}, 'נקרא כ: '), h('bdi', { class: 'rd' }, it.read || '—'),
      it.ifOther ? h('p', { class: 'ifo' }, h('b', {}, 'אם כתוב משהו אחר: '), mt(it.ifOther)) : null);
    engineOnly().then(G => { const rd = box.querySelector('.rd'); if (rd && it.read) rd.replaceChildren(...richText(G, it.read)); }).catch(() => {});
    const inp = h('input', { class: 'other', placeholder: 'מה כתוב שם, כמו שהתלמיד/ה כתב/ה', hidden: true, 'aria-label': 'מה כתוב שם' });
    const no = h('button', { class: 'ghost keep', onclick: async () => {
      if (inp.hidden) { inp.hidden = false; inp.focus(); no.textContent = 'לבדוק לפי זה'; return; }
      const v = inp.value.trim(); if (!v) { inp.focus(); return; }
      try {
        await api.flowDecide(eid, q, it.id, {});        // first the place is gone over (its frame leaves the paper), then the re-check reads the paper as it is now
        await api.feedback(eid, m.sid, q, { comment: `בקטע המסומן בסעיף ${it.part}${m.page ? `, דף ${m.page}` : ''} כתוב: "${v}"${it.read ? ` (לא "${it.read}")` : ''}. לבדוק את הסעיף לפי מה שכתוב.` });
        toast('נשלח לבדיקה חוזרת לפי מה שכתבת.'); next();
      } catch (e) { toast(errText(e)); }
    } }, 'לא, כתוב…');
    decide.append(h('span', { class: 'q' }, 'נקרא נכון?'), box, inp, h('div', { class: 'go' }, h('button', { class: 'ink', onclick: () => send({}, () => 'נשמר.') }, 'כן, נקרא נכון'), no,
      h('a', { class: 'ghost', style: 'display:inline-grid;place-items:center;text-decoration:none', href: `#/e/${encodeURIComponent(eid)}/s/${encodeURIComponent(m.sid)}/pages` }, 'לפתוח את המבחן')));
  }
  if (many === 1) {                                       // one student: the work wide, the question and the rubric beside it, both in view
    const side = contextOf(eid, q, it.part); side.open = true; side.classList.add('beside');
    return [what, h('div', { class: 'ib' }, evid, side), decide];
  }
  return [what, evid, decide];
}
const nextNote = (f, it) => { const i = f.items.filter(x => !x.done && x !== it && x.tier !== 'rubric')[0]; return i ? `אחר כך: ${i.tier === 'shared' ? 'טעות שחוזרת' : i.members[0].name}, סעיף ${i.part}.` : 'אחר כך: ההורדות הקטנות, ברשימה אחת.'; };

/* the small ones, by the rubric: one list, one press */
function rubricView(eid, q, items, next) {
  const open = items.filter(i => !i.done);
  const what = h('div', { class: 'what' }, h('h1', {}, `${items.length} הורדות קטנות${items.length - open.length ? ` · עברת על ${items.length - open.length}` : ''}`),
    h('p', { class: 'sub' }, 'כל אחת אצל תלמיד אחד, עד 10% מהשאלה, והבדיקה בטוחה. מה שצריך לבדוק: שהטעות באמת שם. הורדה גדולה לא מגיעה לכאן.'));
  const list = h('div', { class: 'list' }, items.map(i => { const m = i.members[0];
    const at = `#/e/${encodeURIComponent(eid)}/q/${q}/${i.id}`, amt = i.done ? (i.done.amount != null ? i.done.amount : i.amount) : i.amount;
    return h('div', { class: 'lrow' + (i.done ? ' dn' : '') }, crop(eid, m, { width: 360, around: 40 }), h('div', {}, h('b', {}, m.name), h('div', { class: 'meta' }, `סעיף ${i.part} · ${i.why}`)),
      h('span', { class: 'amt' }, amt ? `−${amt}%` : '0%'),
      i.done ? h('span', { class: 'okd' }, h('b', {}, '✓ עברת'), h('a', { href: at }, 'לפתוח שוב'))   // she went over it: no need to look again
        : h('a', { class: 'ghost', style: 'display:inline-grid;place-items:center;text-decoration:none;min-height:44px', href: at }, 'לפתוח')); }));
  const primary = h('button', { class: 'ink', disabled: !open.length, onclick: async () => {
    primary.disabled = true;
    try { for (const i of open) await api.flowDecide(eid, q, i.id, {}); toast(`נשמרו ${open.length}, כמו במחוון.`); next(); }
    catch (e) { primary.disabled = false; toast(errText(e)); }
  } }, open.length ? `לאשר את כל ה־${open.length}, כמו שנבדק` : '✓ כבר עברת עליהן');
  return [what, list, h('div', { class: 'decide' }, h('div', { class: 'go' }, primary, h('span', { class: 'note' }, 'אחת לא נכונה? „לפתוח”, ומשם לשנות.')))];
}

/** the next question after q that has something open for her (null: none left) */
async function nextWithWork(eid, qs, q) {
  for (const x of qs.slice(qs.findIndex(y => y.q === q) + 1)) { const f = await api.flow(eid, x.q).catch(() => null); if (f?.items?.some(i => !i.done)) return x.q; }
  return null;
}
/* the end of the question */
function endView(eid, q, f, qs, go, nextQ) {
  const nq = nextQ != null ? { q: nextQ } : null;
  const what = h('div', { class: 'what' }, h('h1', {}, `סיימת את שאלה ${q}`),
    h('p', { class: 'sub' }, f.items.length ? `${f.items.length === 1 ? 'פריט אחד, והוא קיבל החלטה' : `${f.items.length} פריטים, כולם קיבלו החלטה`}. אפשר לחזור לכל אחד מהמפה.` : `אין כאן מה להחליט: לא ירדו נקודות באף מבחן בשאלה ${q}.`));
  const tbl = f.items.length ? h('section', { class: 'endq' }, h('table', {}, f.items.map(i => h('tr', {},
    h('td', {}, i.tier === 'shared' ? [`טעות שחוזרת · סעיף ${i.part} · `, mt(i.why)] : [`${i.members[0].name} · סעיף ${i.part} · `, mt(i.why || REASON[i.reason] || '')]),
    h('td', {}, i.tier === 'shared' ? `${i.members.length} תלמידים` : '1'),
    h('td', { class: 'n' }, i.done?.amount != null ? `−${i.done.amount}%` : 'כמו שנבדק'))))) : null;
  return [what, tbl, h('div', { class: 'decide' }, h('div', { class: 'go' },
    nq ? h('a', { class: 'ink', style: 'display:inline-grid;place-items:center;text-decoration:none', href: `#/e/${encodeURIComponent(eid)}/q/${nq.q}` }, `לשאלה ${nq.q} ←`) : h('a', { class: 'ink', style: 'display:inline-grid;place-items:center;text-decoration:none', href: `#/e/${encodeURIComponent(eid)}` }, 'למבחן'),
    h('a', { class: 'ghost', style: 'display:inline-grid;place-items:center;text-decoration:none', href: `#/e/${encodeURIComponent(eid)}/s` }, 'לעבור לפי תלמיד')))];
}
