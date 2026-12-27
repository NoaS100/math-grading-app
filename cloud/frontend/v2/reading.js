// "בכתב ברור" (C10, cloud/design/concepts/reading.html) on the student's page: a three-way switch, הסריקה · שניהם ·
// בכתב ברור. The scan is the default, and again on every paper. The reading is a reading, not what the student wrote: it
// is always on a light blue band, never in ink. A word the reading is not sure of has a dotted underline and opens a choice.
// It is for her only: never in the corrected paper, and grading goes by the scan. The page is read only when she asks
// (the server keeps it). A different reading changes no grade; checking the question again is her press (feedback).
import { api } from './api.js';
import { h, toast, errText, dialog } from './dom.js';

const MODES = [['scan', 'הסריקה'], ['both', 'שניהם'], ['clear', 'בכתב ברור']];
let cur = { sid: null, mode: 'scan' };
/** the view for this paper: the scan, unless she chose otherwise on this same paper */
export const modeOf = sid => cur.sid === sid ? cur.mode : 'scan';
const kept = new Map();
/** the reading of a page: kept, or made now (only when she chose a view that needs it) */
export function readingFor(eid, sid, n) {
  const k = `${sid}/${n}`;
  if (!kept.has(k)) kept.set(k, (async () => (await api.reading(eid, sid, n)).reading || (await api.read(eid, sid, n)).reading)()
    .catch(e => { kept.delete(k); throw e; }));
  return kept.get(k);
}
const keep = (sid, n, r) => kept.set(`${sid}/${n}`, Promise.resolve(r));

export function switcher(sid, mode, redraw) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': 'איך להציג' }, MODES.map(([k, label]) =>
    h('button', { class: k === mode ? 'on' : null, 'aria-pressed': String(k === mode), onclick: () => { if (k === mode) return; cur = { sid, mode: k }; redraw(); } }, label)));
}

/** the words of a line, with the unsure ones as buttons */
function words(line, i, onWord) {
  const out = []; let rest = line.text, at = 0;
  const marks = (line.unsure || []).map((u, j) => ({ ...u, j, pos: line.text.indexOf(u.text) })).filter(u => u.pos >= 0).sort((a, b) => a.pos - b.pos);
  for (const u of marks) {
    if (u.pos < at) continue;
    out.push(line.text.slice(at, u.pos));
    out.push(u.chosen ? h('span', { class: 'chosen', title: 'בחרת' }, u.text)
      : h('u', { class: 'unc', role: 'button', tabindex: '0', 'aria-label': `${u.text}: הקריאה לא בטוחה. לבחור מה כתוב`,
        onclick: () => onWord(i, u.j), onkeydown: ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onWord(i, u.j); } } }, u.text));
    at = u.pos + u.text.length;
  }
  rest = line.text.slice(at); if (rest) out.push(rest);
  return out;
}
const ink = { deduct: '#cf2328', ok: '#11703d' };
const hits = (box, marks) => marks.filter(m => m.box && m.box[1] < box[3] && m.box[3] > box[1]);

/** "שניהם": each line of the scan, cut out, and under it the same line in clear type */
export function pairs(bm, reading, marks, onWord) {
  const k = bm.width / 1000, list = h('div', { class: 'pairs', role: 'list', 'aria-label': 'הדף בכתב ברור, שורה אחרי שורה' });
  if (!reading.lines.length) list.append(h('p', { class: 'empty' }, 'לא נמצא בדף הזה כתב יד.'));
  reading.lines.forEach((l, i) => {
    const [x0, y0, x1, y1] = l.box, pad = 10, sx = Math.max(0, (x0 - pad) * k), sy = Math.max(0, (y0 - pad) * k);
    const sw = Math.min(bm.width - sx, (x1 - x0 + 2 * pad) * k), sh = Math.min(bm.height - sy, (y1 - y0 + 2 * pad) * k);
    const c = h('canvas', { role: 'img', 'aria-label': `שורה ${i + 1} מהסריקה` });
    if (sw > 0 && sh > 0) { c.width = Math.round(sw); c.height = Math.round(sh); c.getContext('2d').drawImage(bm, sx, sy, sw, sh, 0, 0, c.width, c.height); }
    const ded = hits(l.box, marks).filter(m => m.kind === 'deduct');
    list.append(h('div', { class: `pair${ded.length ? ' wrong' : ''}${l.crossed ? ' crossed' : ''}`, role: 'listitem' },
      h('div', { class: 'ln' }, c),
      h('div', { class: `rd ${l.dir}`, dir: l.dir }, ded.map(m => h('span', { class: 'mk', dir: 'ltr' }, `−${m.amount}%`)), words(l, i, onWord),
        l.crossed ? h('small', { class: 'cr' }, ' (מחוק)') : null)));
  });
  return list;
}

/** "בכתב ברור": the page with each line in clear type in its place, the marks still on. A tap on a line shows the scan */
export function drawClear(g, bm, reading, marks, peek) {
  const k = bm.width / 1000;
  g.drawImage(bm, 0, 0);
  reading.lines.forEach((l, i) => {
    if (peek.has(i)) return;
    const [x0, y0, x1, y1] = l.box.map(v => v * k), w = x1 - x0, hh = y1 - y0, p = 4 * k;
    g.fillStyle = '#eef1fb'; g.strokeStyle = '#c9d2ee'; g.lineWidth = 1.5 * k;
    g.beginPath(); g.roundRect(x0 - p, y0 - p, w + 2 * p, hh + 2 * p, 4 * k); g.fill(); g.stroke();
    let size = Math.max(10 * k, hh * 0.72); g.direction = l.dir; g.textBaseline = 'middle';
    const font = s => `600 ${Math.round(s)}px Assistant, system-ui, sans-serif`;
    g.font = font(size); const tw = g.measureText(l.text).width; if (tw > w) { size *= w / tw; g.font = font(size); }
    g.fillStyle = '#1d1d1b'; g.textAlign = l.dir === 'rtl' ? 'right' : 'left';
    g.fillText(l.text, l.dir === 'rtl' ? x1 : x0, y0 + hh / 2);
    if ((l.unsure || []).some(u => !u.chosen)) { g.setLineDash([3 * k, 3 * k]); g.strokeStyle = '#8a4b00'; g.lineWidth = 2 * k;
      g.beginPath(); g.moveTo(x0, y1 + p / 2); g.lineTo(x1, y1 + p / 2); g.stroke(); g.setLineDash([]); }
  });
  for (const m of marks) { if (!m.box) continue; const [x0, y0, x1, y1] = m.box;
    g.lineWidth = 4; g.strokeStyle = ink[m.kind] || '#55554f'; g.strokeRect(x0 * k - 6, y0 * k - 6, (x1 - x0) * k + 12, (y1 - y0) * k + 12); }
  g.direction = 'ltr';
}
/** which line a click on the canvas (shown with object-fit: contain) is on */
export function lineAt(ev, c, reading) {
  const r = c.getBoundingClientRect(), s = Math.min(r.width / c.width, r.height / c.height);
  const ox = (r.width - c.width * s) / 2, oy = (r.height - c.height * s) / 2, k = c.width / 1000;
  const x = (ev.clientX - r.left - ox) / s / k, y = (ev.clientY - r.top - oy) / s / k;
  return reading.lines.findIndex(l => x >= l.box[0] - 8 && x <= l.box[2] + 8 && y >= l.box[1] - 8 && y <= l.box[3] + 8);
}

/** the choice for an unsure word, in the card: what was read, the other readings, something else */
export function wordChoice({ eid, sid, n, q, name }, reading, i, j, done) {
  const l = reading.lines[i], u = l.unsure[j], read = u.read || u.text;
  let pick = u.text;
  const other = h('input', { type: 'text', maxlength: 80, dir: 'ltr', 'aria-label': 'מה כתוב', hidden: true, oninput: () => { pick = other.value.trim(); sync(); } });
  const opts = [read, ...u.alt.filter(a => a !== read)];
  const btns = opts.map(t => h('button', { dir: 'ltr', onclick: () => { pick = t; other.hidden = true; sync(); } }, t, t === read ? h('small', {}, 'כך נקרא') : null));
  const more = h('button', { onclick: () => { other.hidden = false; other.focus(); pick = other.value.trim(); sync(); } }, 'משהו אחר');
  const save = h('button', { class: 'ink' }), again = h('button', { class: 'ghost keep', hidden: true }, q ? `לשמור ולבדוק את שאלה ${q} שוב` : '');
  const sync = () => { btns.forEach((b, k) => b.classList.toggle('on', other.hidden && opts[k] === pick)); more.classList.toggle('on', !other.hidden);
    save.textContent = pick ? `כן, כתוב ${pick}` : 'לכתוב מה כתוב'; save.disabled = !pick; again.hidden = !q || !pick || pick === read; };
  const keepIt = async check => {
    const r = (await api.chooseWord(eid, sid, n, { line: i, word: j, text: pick })).reading; keep(sid, n, r);
    if (check) { await api.feedback(eid, sid, q, { comment: `תיקון קריאה בדף ${n}: בשורה „${l.text}” כתוב ${pick}, לא ${read}. לבדוק את השאלה לפי זה.` });
      toast(`נשמר. שאלה ${q} נבדקת שוב אצל ${name}, ואפשר להמשיך בינתיים.`); } else toast('נשמר.');
    done();
  };
  save.onclick = () => keepIt(false).catch(e => toast(errText(e)));
  again.onclick = () => keepIt(true).catch(e => toast(errText(e)));
  sync();
  return h('div', { class: 'pop', role: 'dialog', 'aria-label': 'מה כתוב כאן' }, h('b', {}, 'מה כתוב כאן?'),
    h('p', {}, 'נקרא ', h('bdi', { dir: 'ltr' }, read), opts.length > 1 ? [', אבל לא בטוח: אולי ', h('bdi', { dir: 'ltr' }, opts.slice(1).join(' או ')), '.'] : ', אבל לא בטוח.'),
    h('div', { class: 'amount', role: 'group', 'aria-label': 'מה כתוב' }, btns, more), other,
    h('p', {}, q ? `הבדיקה הייתה לפי ${read}. מה שתבחרי נשמר בקריאה, והציון לא משתנה. אם זה משנה משהו בבדיקה: „לשמור ולבדוק את שאלה ${q} שוב”.` : 'מה שתבחרי נשמר בקריאה. הציון לא משתנה.'),
    h('div', { class: 'go' }, save, again, h('button', { class: 'ghost keep', onclick: done }, 'ביטול')));
}

/** "הקריאה לא נכונה": what is written, in her words; the question is checked again by it */
export function wrongReading({ eid, sid, n, q, name }) {
  if (!q) return toast('בדף הזה אין שאלה שנבדקה.');
  const ta = h('textarea', { rows: 3, maxlength: 2000, 'aria-label': 'מה כתוב' });
  dialog('הקריאה לא נכונה', [h('p', {}, `מה כתוב, ובאיזו שורה? שאלה ${q} תיבדק שוב אצל ${name} לפי זה.`), ta], [
    { label: 'לשלוח', primary: true, run: async () => {
      if (!ta.value.trim()) { toast('צריך לכתוב מה כתוב.'); return false; }
      await api.feedback(eid, sid, q, { comment: `תיקון קריאה בדף ${n}: ${ta.value.trim()}` });
      toast('נשלח. השאלה נבדקת שוב, ואפשר להמשיך בינתיים.');
    } }, { label: 'ביטול' }]);
}
