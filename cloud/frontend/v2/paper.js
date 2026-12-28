// One student's paper, on one screen, the way the artifact has it (app/screen-paper.js; CROSSREF א1): every page as the
// student gets it (G.render, the same as the PDF), and beside each page what waits on it: a yellow decision, a hard-to-read
// place, a deduction with no reason, a mark added by itself. What she decided stays as a ticked line she can open again.
// Above: the grade, how it is counted, what changed, ↶ ביטול, approving. Approving waits for what the server says is open
// (open.js), the same list these panels show. Keys: Ctrl+Z (⌘Z) undoes, Esc closes.
import { api } from './api.js';
import { h, toast, errText, pageBitmap, count, dialog } from './dom.js';
import { engineOnly, downloadPaper } from './download.js';
import { richText } from './mathtext.js';
import { cheer } from './cheer.js';
import { moveEditor } from './editor.js';

const enc = encodeURIComponent;
const mt = text => { const v = h('span', { class: 'mtx' }, text || ''); if (text) engineOnly().then(G => v.replaceChildren(...richText(G, text))).catch(() => {}); return v; };
const hidden = new Set();          // update notices she closed ("בסדר"), this visit
let onKey = null;

/** the screen. ctx: { eid, st (the students list row), s (the paper), list, nextSt, countCard, editMark, again, go, page } */
export async function paperView(ctx) {
  const { eid, st, s, nextSt, again } = ctx;
  const G = await engineOnly().catch(() => null);
  const results = s.results || {};
  const at = `#/e/${enc(eid)}`;
  const save = async (fn, msg) => { try { const r = await fn(); if (msg) toast(typeof msg === 'function' ? msg(r) : msg); again(); return r; } catch (e) { toast(errText(e)); } };

  // ---- the top: the name, the grade, what waits, ↶, approve
  const name = h('h1', { class: 'pp-name' }, st.name, ': ', h('span', { class: 'pp-g' }, s.grade?.round ?? '—'));
  const rename = h('button', { class: 'linkish', type: 'button', onclick: () => {
    const inp = h('input', { value: st.name, maxlength: 80, 'aria-label': 'השם' });
    dialog('השם במבחן הזה', [inp], [{ label: 'שמירה', primary: true, run: () => save(() => api.renamePaper(eid, s.id, inp.value, s.version), 'השם נשמר.') }, { label: 'ביטול' }]);
    setTimeout(() => inp.select(), 0); } }, 'לשנות את השם');
  const o = s.open || { items: [], total: 0 };
  const undo = async () => { if (!s.canUndo) return toast('אין מה לבטל.'); await save(() => api.undo(eid, s.id, s.version), 'בוטל: המבחן חזר למה שהיה לפני השינוי האחרון.'); };
  const undoB = h('button', { class: 'ghost keep', disabled: s.canUndo ? null : '', title: 'מבטל את השינוי האחרון (Ctrl+Z)', onclick: undo }, '↶ ביטול');
  const approve = async () => {
    try {
      await api.approve(eid, s.id);
      const e = (await api.home().catch(() => null))?.exams?.find(x => x.eid === eid);
      if (e && e.papers && e.approved >= e.papers) { cheer('class', e.papers === 1 ? 'המבחן אושר. עבודה יפה!' : `כל ${e.papers} המבחנים של הכיתה אושרו. עבודה יפה!`); location.hash = at; return; }
      cheer('paper', `${st.name} אושר/ה עם ${s.grade?.round}.`);
      ctx.go(eid, nextSt && nextSt.sid !== s.id ? nextSt.sid : undefined);
    } catch (e) { toast(e?.code ? 'לפני האישור: מה שמסומן כאן, ליד הדפים.' : errText(e)); }
  };
  const left = o.total;
  const status = s.status === 'approved' ? h('span', { class: 'pp-ok' }, `✓ אושר עם ${s.approvedGrade}`)
    : left ? h('span', { class: 'pp-wait' }, `לפני האישור: ${sayOpen(o)}`) : h('span', { class: 'pp-ok' }, 'אין שום דבר פתוח');
  const top = h('div', { class: 'what pp-top' }, h('div', { class: 'pp-title' }, name, rename), status,
    h('p', { class: 'calc' }, s.grade?.want ? `נספרות ${s.grade.want === 1 ? 'שאלה אחת' : `${s.grade.want} שאלות`}, ונענו ${s.grade.n}.${s.grade.n < s.grade.want ? ' שאלה שלא נענתה: 0.' : ''}` : ''));

  // a correction reached this paper before she opened it: say so, and let her put it back (the artifact's updBox)
  const ups = (s.updates || []).filter(u => !u.back && !hidden.has(u.key));
  const upd = ups.length ? h('div', { class: 'pp-upd' }, ups.map(u => h('p', {}, '✓ ', mt(u.text || 'המבחן עודכן לפי התיקון במחוון'), u.q ? ` (שאלה ${u.q})` : '', ' ',
    h('button', { class: 'linkish', onclick: () => save(() => api.revert(eid, s.id, u.key), 'הוחזר כמו שהיה.') }, 'להחזיר כמו שהיה'), ' · ',
    h('button', { class: 'linkish', onclick: ev => { hidden.add(u.key); ev.target.closest('p').remove(); } }, 'בסדר')))) : null;

  // decisions for the whole class that touch this paper: they are decided by question
  const cls = (st.open || []).filter(x => x.tier === 'shared');
  const shared = cls.length ? h('div', { class: 'pp-cls' }, h('b', {}, count(cls.length, 'החלטה אחת לכל הכיתה', 'החלטות לכל הכיתה'), ' נוגעות גם במבחן הזה: '),
    cls.map((x, i) => [i ? ' · ' : '', h('a', { href: `${at}/q/${x.q}/${x.id}` }, `שאלה ${x.q}, סעיף ${x.part}`)])) : null;

  // questions out of the grading, and back (the artifact's dropQuestion / undrop)
  const drops = (s.dropped || []).map(d => h('p', { class: 'pp-drop' }, `שאלה ${d.q} לא נבדקת ולא נספרת בציון${d.why ? `: ${d.why}` : ''}. `,
    h('button', { class: 'linkish', onclick: () => save(() => api.undropQ(eid, s.id, d.q), `שאלה ${d.q} חזרה לבדיקה.`) }, 'להחזיר אותה לבדיקה')));

  // ---- the pages, each with its panel
  const partPage = (r, part) => (r.parts || []).find(p => p.part === part)?.page || r.firstPage || null;
  const onPage = n => Object.entries(results).flatMap(([q, r]) => (r.marks || []).map((m, k) => ({ ...m, q: +q, k }))).filter(m => m.page === n);
  const rows = s.pages.map((pg, i) => pageRow(i + 1));
  function pageRow(n) {
    const qsHere = Object.values(results).filter(r => r?.parts && ((r.parts || []).some(p => p.page === n) || (r.marks || []).some(m => m.page === n))).map(r => r.q);
    const c = h('canvas', { class: 'sheet pp-sheet', role: 'img', 'aria-label': `${st.name}, דף ${n}` });
    const holder = h('div', { class: 'pp-page' }, h('p', { class: 'wait' }, `דף ${n}…`));
    let art = null, drawn = false;
    const draw = async () => {
      if (drawn) return; drawn = true;
      try {
        const bm = await pageBitmap(eid, s.id, n, pg(n).rotate || 0), src = document.createElement('canvas'); src.width = bm.width; src.height = bm.height; src.getContext('2d').drawImage(bm, 0, 0);
        const rs = Object.values(results).filter(r => r?.parts && ((r.marks || []).some(m => m.page === n) || (r.parts || []).some(p => p.page === n) || r.total?.page === n || (r.pageNotes || []).some(x => x.page === n) || r.firstPage === n));
        const drafts = new Set((s.map?.pages || []).filter(p => p.draft).map(p => p.page));
        art = G ? G.render(src, n, rs, { review: true, draft: drafts.has(n), skip: (s.skip || []).filter(a => a.page === n) }) : null;
        const cv = art?.canvas || src; c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0);
        holder.replaceChildren(c);
        c.onclick = ev => { const m = markAt(ev, c, onPage(n), art, G?.MARGIN || 0); if (m) ctx.editMark(eid, s, m, again); };
      } catch { holder.replaceChildren(h('p', { class: 'err' }, 'הדף לא נטען.')); }
    };
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); draw(); } }, { rootMargin: '600px' });
    io.observe(holder);
    return h('section', { class: 'pp-row', id: `page-${n}`, 'data-page': n },
      h('div', { class: 'pp-left' }, holder), panel(n, qsHere));
  }
  function pg(n) { return s.pages[n - 1] || {}; }

  function panel(n, qsHere) {
    const kids = [h('div', { class: 'pp-ph' }, h('b', {}, `דף ${n}`), qsHere.length ? ` · ${qsHere.map(q => `שאלה ${q}`).join(', ')}` : ' · אין כאן שאלה שנבדקה',
      h('a', { class: 'linkish pp-read', href: `${at}/s/${enc(s.id)}/read/${n}` }, 'בכתב ברור'))];
    for (const [q0, r] of Object.entries(results)) {
      if (!r?.parts) continue; const q = +q0;
      (r.pending || []).forEach((d, i) => { if (partPage(r, d.part) !== n) return; kids.push(decisionBox(q, r, d, i)); });
    }
    for (const x of o.items) {
      if (x.kind === 'unclear' && pageOfUnclear(x) === n) kids.push(unclearBox(x));
      if (x.kind === 'reason' && x.page === n) kids.push(reasonBox(x));
    }
    for (const m of onPage(n).filter(m => m.kind === 'deduct' && m.auto)) kids.push(autoBox(m));
    if (kids.length === 1) kids.push(h('p', { class: 'pp-none' }, 'אין כאן מה להחליט. לחיצה על סימון בדף פותחת אותו לעריכה.'));
    return h('aside', { class: 'pp-panel', 'aria-label': `מה מחכה בדף ${n}` }, kids);
  }
  function pageOfUnclear(x) { if (x.page) return x.page; const r = results[x.q]; return x.i != null ? r?.unclear?.[x.i]?.page : r?.marks?.[x.k]?.page; }

  function decisionBox(q, r, d, i) {
    const st0 = (r.parts || []).find(p => p.part === d.part)?.steps?.[d.step ?? 0], w = +st0?.weight || 0;
    if (d.chosen != null) {                 // decided: one ticked line, like a done task, and "לפתוח שוב"
      return h('div', { class: 'pp-item pp-done' }, h('span', {}, '✓ ', h('b', {}, `שאלה ${q}, סעיף ${d.part}: `), 'החלטת: ', mt(d.options?.[d.chosen]?.label || '')),
        h('button', { class: 'linkish', onclick: () => save(() => api.decide(eid, s.id, q, i, null, s.version), 'נפתח שוב.') }, 'לפתוח שוב'));
    }
    // what the paper's grade would be with each option (the Chrome pass: the cards did not say), by the artifact's own G.grade
    const gradeWith = j => { try { const rs = structuredClone(results), d2 = rs[q].pending[i]; d2.chosen = j; G.applyDecision(rs[q], d2); return G.grade(rs, s, ctx.ex || {}).round; } catch { return null; } };
    const own = h('input', { type: 'number', class: 'own-score', min: 0, max: w || undefined, step: 0.5, inputmode: 'decimal', 'aria-label': `ניקוד משלך${w ? `, מ־0 עד ${w}` : ''}` });
    return h('div', { class: 'pp-item pp-pend' }, h('span', { class: 'pp-k' }, 'החלטה צהובה'), h('p', {}, h('b', {}, `שאלה ${q}, סעיף ${d.part}: `), mt(d.text || '')),
      h('div', { class: 'pp-opts' }, (d.options || []).filter(x => !x.mine).map(op => h('button', { class: 'ghost keep', onclick: () => save(() => api.decide(eid, s.id, q, i, d.options.indexOf(op), s.version), `נשמר: ${op.label}.`) },
        mt(op.label), w ? h('small', {}, ` · ${op.score} מתוך ${w}`) : null, G && gradeWith(d.options.indexOf(op)) != null ? h('small', { class: 'pp-gw' }, ` · ציון ${gradeWith(d.options.indexOf(op))}`) : null))),
      w ? h('div', { class: 'pp-own' }, h('span', {}, 'ניקוד אחר:'), own, h('button', { class: 'ghost keep', onclick: () => { const v = Math.round(parseFloat(own.value) * 2) / 2;
        if (!Number.isFinite(v) || v < 0 || v > w) return toast(`אפשר מ־0 עד ${w}.`); save(() => api.decideScore(eid, s.id, q, i, v, s.version), `נשמר: ${v} מתוך ${w}.`); } }, 'לשמור')) : null);
  }
  function unclearBox(x) {
    const r = results[x.q], u = x.i != null ? r?.unclear?.[x.i] : null, m = x.k != null ? r?.marks?.[x.k] : null;
    const read = u?.read || String(m?.fix || '').replace(/^\?\s*פוענח כ:\s*/, '');
    const box = u?.box || m?.box, page = u?.page || m?.page;
    return h('div', { class: 'pp-item pp-unc' }, h('span', { class: 'pp-k' }, 'הכתב לא ברור'), box && page ? zoomCrop(page, box) : null, h('p', {}, h('b', {}, `שאלה ${x.q}${x.part ? `, סעיף ${x.part}` : ''}: `), 'נקרא כ: ', mt(read || '—')),
      u?.ifOther ? h('p', { class: 'ifo' }, 'אם כתוב משהו אחר: ', mt(u.ifOther)) : null,
      h('div', { class: 'pp-opts' }, h('button', { class: 'ghost keep', onclick: () => save(() => api.unclearOk(eid, s.id, x.q, x.i != null ? { i: x.i } : { k: x.k }, s.version), 'נשמר: נקרא נכון.') }, 'כן, נקרא נכון'),
        h('a', { class: 'linkish', href: `${at}/q/${x.q}` }, 'לא? לכתוב מה כתוב, בשאלה')));
  }
  /* the hard-to-read place itself, cut from the scan and made big (her wish: "I cannot read it"); a click: bigger, with + and − */
  function zoomCrop(n, box) {
    const c = h('canvas', { class: 'pp-crop', role: 'img', 'aria-label': `הקטע בדף ${n}, בהגדלה. לחיצה: עוד יותר גדול`, title: 'לחיצה: עוד יותר גדול' });
    let bm = null;
    const cut = (cv, padX, padY) => { const k = bm.width / 1000, [x0, y0, x1, y1] = box;
      const sx = Math.max(0, (x0 - padX) * k), sy = Math.max(0, (y0 - padY) * k), sw = Math.min(bm.width - sx, (x1 - x0 + 2 * padX) * k), sh = Math.min(bm.height - sy, (y1 - y0 + 2 * padY) * k);
      cv.width = Math.round(sw); cv.height = Math.round(sh); const g = cv.getContext('2d'); g.drawImage(bm, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
      g.strokeStyle = '#2f6fb0'; g.lineWidth = Math.max(2, 3 * k); g.setLineDash([8, 6]); g.strokeRect((x0 * k) - sx, (y0 * k) - sy, (x1 - x0) * k, (y1 - y0) * k); };
    pageBitmap(eid, s.id, n, pg(n).rotate || 0).then(b => { bm = b; cut(c, 60, 40); }).catch(() => c.replaceWith(h('p', { class: 'err' }, 'הקטע לא נטען.')));
    c.onclick = () => { if (!bm) return;
      const big = h('canvas', { class: 'pp-crop-big', role: 'img', 'aria-label': `הקטע בדף ${n}, בהגדלה גדולה` }); cut(big, 160, 110);
      let z = 1; const wrap = h('div', { class: 'pp-zoomwrap' }, big), set = v => { z = Math.max(1, Math.min(4, v)); big.style.width = `${z * 100}%`; };
      dialog(`דף ${n}: הקטע שהכתב בו לא ברור`, [h('div', { class: 'pp-zbar' }, h('button', { class: 'ghost keep', 'aria-label': 'להקטין', onclick: () => set(z - 0.5) }, '−'),
        h('button', { class: 'ghost keep', 'aria-label': 'להגדיל', onclick: () => set(z + 0.5) }, '+')), wrap]);
    };
    return c;
  }
  function reasonBox(x) {
    const inp = h('input', { type: 'text', maxlength: 300, placeholder: 'מה היה חסר, ואיך עושים נכון', 'aria-label': `נימוק לשאלה ${x.q}, סעיף ${x.part}` });
    const go = () => { if (!inp.value.trim()) return inp.focus(); save(() => api.patchMark(eid, s.id, x.q, x.k, { why: inp.value }, s.version), 'הנימוק נשמר.'); };
    inp.onkeydown = e => { if (e.key === 'Enter') go(); };
    return h('div', { class: 'pp-item pp-why' }, h('span', { class: 'pp-k' }, 'חסר נימוק'), h('p', {}, h('b', {}, `שאלה ${x.q}, סעיף ${x.part}: −${x.amount}%`)), inp, h('button', { class: 'ghost keep', onclick: go }, 'שמירה'));
  }
  function autoBox(m) {
    return h('div', { class: 'pp-item pp-auto' }, h('span', { class: 'pp-k' }, 'סימון שנוסף לבד'), h('p', {}, `שאלה ${m.q}, סעיף ${m.part}: −${m.amount}%. ירדו כאן נקודות בלי סימון, אז נוסף סימון. במקום?`),
      h('div', { class: 'pp-opts' }, h('button', { class: 'ghost keep', onclick: () => save(() => api.patchMark(eid, s.id, m.q, m.k, { placed: true }, s.version), 'נשמר: הסימון במקום.') }, 'הוא במקום הנכון'),
        h('button', { class: 'ghost keep', onclick: () => moveEditor({ eid, q: m.q, sel: { sid: s.id, name: st.name, k: m.k, page: m.page }, refresh: again }) }, 'להזיז')));
  }

  // ---- the bottom: approve, the corrected paper, ↶, delete
  const stop = !!left && s.status !== 'approved';
  const dl = h('button', { class: 'ghost keep', onclick: async ev => { const b = ev.currentTarget; b.disabled = true; toast('מכין את ה־PDF…');
    try { toast(`הורד: ${await downloadPaper(eid, s.id)}`); } catch { toast('לא הצלחתי להכין את ה־PDF. אפשר לנסות שוב.'); } finally { b.disabled = false; } } }, '⬇ המבחן המתוקן');
  const bottom = h('div', { class: 'decide pp-decide' }, h('div', { class: 'go' },
    s.status === 'approved' ? h('span', { class: 'q' }, `✓ אושר עם ${s.approvedGrade}`)
      : h('button', { class: 'ink', disabled: stop ? '' : null, title: stop ? 'קודם מה שמסומן ליד הדפים' : null, onclick: approve }, `✓ אישור המבחן${nextSt && nextSt.sid !== s.id ? ', ולתלמיד הבא' : ''}`),
    dl, undoB,
    h('span', { class: 'note' }, stop ? `קודם: ${sayOpen(o)}. כל אחד מחכה ליד הדף שלו.` : `האישור לא משנה את הציון.${nextSt && nextSt.sid !== s.id ? ` הבא: ${nextSt.name}.` : ''}`)));
  const danger = h('p', { class: 'pp-danger' }, h('button', { class: 'linkish', onclick: () => dialog('למחוק את המבחן של ' + st.name + '?', h('p', {}, 'הוא יעבור לסל של המבחן. אפשר להחזיר אותו עד 30 יום.'),
    [{ label: 'כן, למחוק', primary: true, run: () => save(() => api.delPaper(eid, s.id), 'המבחן עבר לסל.').then(() => ctx.go(eid)) }, { label: 'ביטול' }]) }, 'למחוק את המבחן הזה'),
    ' · ', h('span', {}, 'קיצורים: Ctrl+Z מבטל, Esc סוגר.'));

  // the keys (the artifact's onKey): only here, and never while she types
  if (onKey) document.removeEventListener('keydown', onKey);
  onKey = e => { if (!document.querySelector('.pp-top')) { document.removeEventListener('keydown', onKey); onKey = null; return; }
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.querySelector('dialog[open]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); } };
  document.addEventListener('keydown', onKey);

  if (ctx.page) setTimeout(() => document.getElementById(`page-${ctx.page}`)?.scrollIntoView({ block: 'start' }), 50);
  return [top, upd, shared, ...drops, ctx.countCard, h('div', { class: 'pp-rows' }, rows), danger, bottom];
}

/** what approving waits for, in words */
export function sayOpen(o) {
  const n = k => o.items.filter(x => x.kind === k).length;
  return [n('decide') ? count(n('decide'), 'החלטה צהובה אחת', 'החלטות צהובות') : '', n('unclear') ? count(n('unclear'), 'כתב לא ברור אחד', 'מקומות עם כתב לא ברור') : '',
    n('reason') ? count(n('reason'), 'הורדה אחת בלי נימוק', 'הורדות בלי נימוק') : '', n('count') ? 'לבחור איך לחשב את הציון' : ''].filter(Boolean).join(', ');
}

/** a tap on the page: the mark there (its pill or number in the margin counts as the mark) */
function markAt(ev, c, marks, art, M) {
  const r = c.getBoundingClientRect(), sc = Math.min(r.width / c.width, r.height / c.height), k = art ? c.width / art.units.W : c.width / 1000;
  const x = (ev.clientX - r.left - (r.width - c.width * sc) / 2) / sc / k - (art ? M : 0), y = (ev.clientY - r.top - (r.height - c.height * sc) / 2) / sc / k;
  const inside = (b, p = 14) => x >= b[0] - p && x <= b[2] + p && y >= b[1] - p && y <= b[3] + p;
  const hit = new Set((art?.layout || []).filter(L => inside(L.rect, 8)).map(L => L.key));
  const near = marks.filter(m => hit.has(`${m.q}:${m.k}`) || (m.box && inside(m.box)));
  return near.find(m => m.kind === 'deduct') || near[0] || null;
}
