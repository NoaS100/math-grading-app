// "השאלה המקורית": the question as printed on the questionnaire, in the narrow column, above the question's map.
// With no questionnaire: the question as Claude read it from the rubric, and a way to add the questionnaire (one call of
// the everyday model per exam finds where each question is).
import { api } from './api.js';
import { h, toast } from './dom.js';
import { eachPage, ACCEPT } from './pdf.js';
import { engineOnly } from './download.js';
import { statementLines } from './rubricview.js';

const KEY = 'bodeket.orig';
const isOpen = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } };
const qnCache = new Map();
const qnPage = (eid, n) => { const k = `${eid}/${n}`; if (!qnCache.has(k)) qnCache.set(k, api.qnPage(eid, n).then(b => createImageBitmap(b)).catch(e => { qnCache.delete(k); throw e; })); return qnCache.get(k); };

/** the question cut from the questionnaire's page, with its drawing (a canvas, drawn when the page arrives) */
export function questionPic(eid, q, o) {
  const c = h('canvas', { class: 'orig-img', role: 'img', 'aria-label': `שאלה ${q} מתוך השאלון, עמוד ${o.page}` });
  c.ready = qnPage(eid, o.page).then(bm => {
    const k = bm.width / 1000, [x0, y0, x1, y1] = o.box, pad = 14;
    const sx = Math.max(0, (x0 - pad) * k), sy = Math.max(0, (y0 - pad) * k), sw = Math.min(bm.width - sx, (x1 - x0 + 2 * pad) * k), sh = Math.min(bm.height - sy, (y1 - y0 + 2 * pad) * k);
    c.width = Math.round(sw); c.height = Math.round(sh); c.getContext('2d').drawImage(bm, sx, sy, sw, sh, 0, 0, c.width, c.height);
  }).catch(() => c.replaceWith(h('p', {}, 'העמוד לא נטען.')));
  return c;
}

export function originalQuestion(eid, q, onChange) {
  const box = h('div', { class: 'origwrap' });
  const draw = async () => {
    const open = isOpen();
    const btn = h('button', { class: `origb${open ? ' on' : ''}`, 'aria-expanded': String(open), onclick: () => { try { sessionStorage.setItem(KEY, open ? '0' : '1'); } catch {} draw(); } },
      open ? 'השאלה המקורית ▴' : 'השאלה המקורית');
    if (!open) return box.replaceChildren(btn);
    box.replaceChildren(btn, h('div', { class: 'orig' }, 'טוען…'));
    const G = await engineOnly().catch(() => null);   // the question's math set as math (it read backwards inside the Hebrew)
    let o; try { o = await api.original(eid, q); } catch { return box.replaceChildren(btn, h('div', { class: 'orig' }, 'לא הצלחתי לטעון את השאלה.')); }
    const card = h('div', { class: 'orig' }, h('h2', { class: 'oh' }, `שאלה ${q}`));
    if (o.page) {
      const c = questionPic(eid, q, o);
      card.append(c, h('span', { class: 'src' }, `מתוך השאלון שהעלית, עמוד ${o.page}`));
    } else {
      if (o.statement) card.append(h('div', { class: 'stmt' }, ...(G ? statementLines(G, o.statement) : [o.statement])), h('span', { class: 'src' }, 'כך נקראה השאלה מהמחוון. זה לא השאלון עצמו.'));
      if (o.pages && !o.located) card.append(h('p', {}, 'עוד מחפשים את השאלה בשאלון.'));
      else if (o.pages) card.append(h('p', {}, 'השאלה הזו לא נמצאה בשאלון.'));
      else {
        const f = h('input', { type: 'file', accept: ACCEPT, multiple: true, 'aria-label': 'דפי השאלון', class: 'vh' });
        f.onchange = async () => {
          if (!f.files.length) return;
          try {
            await eachPage(f.files, async (b, i, n) => { toast(`שומר את השאלון: דף ${i} מתוך ${n}`); await api.qnAdd(eid, b); });
            const j = await api.qnLocate(eid); toast('השאלון נשמר. כל שאלה תימצא בו (פעם אחת למבחן).');
            for (let i = 0; i < 120; i++) { const x = await api.job(j.id); if (['done', 'failed', 'cancelled'].includes(x.status)) break; await new Promise(r => setTimeout(r, 1000)); }
            draw(); onChange?.();
          } catch { toast('לא הצלחתי לשמור את השאלון. אפשר לנסות שוב.'); }
        };
        card.append(h('label', { class: 'ghost upl' }, 'להעלות את השאלון', f), h('span', { class: 'src' }, 'קובץ PDF של השאלון, או תמונות של הדפים.'));
      }
    }
    box.replaceChildren(btn, card);
  };
  draw();
  return box;
}
