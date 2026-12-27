// Snap a mark's box to the line of writing it is about (task C4), on the server: the artifact's G.snap (app/engine.js),
// the same rule on the same 500-pixel-wide picture of the page, with sharp in place of the canvas. Claude's boxes are often
// a little off in y; a box moves only when one clear line of ink overlaps it, and the original stays in box0.
const W = 500;

/** ink: dark, blue or red pen (the artifact's test), one byte per pixel of a page 500 pixels wide */
export function maskOf(rgb, w, h) {
  const S = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    S[i] = (Math.min(r, g, b) < 120) || (b - r > 70 && r < 140) || (r - g > 90 && g < 120) ? 1 : 0; }
  return S;
}

/** G.snap's rule: box in page units (width 1000) → the box on its line, or the same box */
export function snapBox(S, w, h, box) {
  if (!Array.isArray(box)) return box;
  const k = w / 1000;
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
  if (scored.filter(b => b.ov >= Math.max(6, (b.t1 - b.t0) * 0.5)).length > 1) return box;   // two lines inside: keep Claude's
  scored.sort((a, b) => b.ov - a.ov || a.d - b.d);
  const best = scored[0];
  if (!best.ov && best.d > bh) return box;
  const nh = best.t1 - best.t0;
  if (nh < bh * 0.35 || nh > Math.max(bh * 1.6, bh + 14)) return box;
  return [x0, Math.round(best.t0 - 4), x1, Math.round(best.t1 + 4)];
}

/** the ink of a page as she turned it (sharp), kept for the few pages last used */
const kept = new Map();
export async function inkOf(sharp, pg) {
  const key = `${pg.blob}:${pg.rotate || 0}`;
  if (kept.has(key)) return kept.get(key);
  const { data, info } = await sharp(pg.buf).rotate(((pg.rotate || 0) % 360 + 360) % 360).resize({ width: W }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const m = { S: maskOf(data, info.width, info.height), w: info.width, h: info.height };
  kept.set(key, m); if (kept.size > 24) kept.delete(kept.keys().next().value);
  return m;
}

/** every mark with a box, on its line (marks she moved herself are left where she put them) */
export async function snapMarks(sp, stu, res) {
  const sharp = sp.images?.sharp; if (!sharp) return res;                 // no image library (tests with the fake): as it was
  for (const m of res.marks || []) {
    if (!m.box || m.moved) continue;
    const pg = await sp.page(stu, m.page); if (!pg) continue;
    const { S, w, h } = await inkOf(sharp, pg);
    const b = snapBox(S, w, h, m.box); if (b !== m.box) { m.box0 = m.box; m.box = b; }
  }
  return res;
}
