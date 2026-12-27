// Page images on the server.
//
// The browser turns each scanned PDF into page images (pdf.js, as the artifact does today) and uploads only those:
// the PDF itself is never stored. For each question the backend cuts every page into a top and a bottom band, at
// exactly the size Claude looks at (G.fitClaude), so the pixel positions Claude answers in map back onto the page.
//
// SharpImages does it (sharp/libvips: turn → extract → resize → jpeg) when sharp is installed; PassThroughImages hands
// over the whole page unchanged, for tests with the fake Claude only: the server refuses the real Claude without sharp.
// Still to port: the box-snapping to the ink (G.snap).

/** the bands of one page, in page units (x 0..1000, y the same unit down) plus the pixel size Claude sees */
export function bands(pg, fitClaude, n = 2, overlap = 0.06) {
  const W = pg.width, H = pg.height, u = W / 1000, Hu = H / u, step = Hu / n, out = [];
  for (let b = 0; b < n; b++) {
    const y0 = Math.max(0, b * step - overlap * Hu / 2), y1 = Math.min(Hu, (b + 1) * step + overlap * Hu / 2);
    const [w, h] = fitClaude(W, (y1 - y0) * u);
    out.push({ y0, y1, w, h });
  }
  return out;
}
export const wholePage = (pg, fitClaude) => { const [w, h] = fitClaude(pg.width, pg.height); return { y0: 0, y1: 1000 * pg.height / pg.width, w, h }; };

/** sharp (libvips), when it is installed (npm install sharp in cloud/backend); LIBS: another node_modules (tests) */
export async function loadSharp(env = process.env) {
  try { return (await import('sharp')).default; } catch {}
  if (env.LIBS) { try { const { createRequire } = await import('node:module'); return createRequire(env.LIBS.replace(/[\\/]?$/, '/'))('sharp'); } catch {} }
  return null;
}
/** the page as Claude sees it: turned as she turned it, the band cut out, resized to view.w × view.h, JPEG */
export class SharpImages {
  constructor(sharp) { this.sharp = sharp; }
  async render(pg, view) {
    const turned = await this.sharp(pg.buf).rotate(((pg.rotate || 0) % 360 + 360) % 360).toBuffer({ resolveWithObject: true });
    const W = turned.info.width, H = turned.info.height, u = W / 1000;
    const top = Math.max(0, Math.min(H - 1, Math.round((view.y0 || 0) * u))), height = Math.max(1, Math.min(H - top, Math.round(((view.y1 ?? H / u) - (view.y0 || 0)) * u)));
    const data = await this.sharp(turned.data).extract({ left: 0, top, width: W, height }).resize(view.w, view.h, { fit: 'fill' }).jpeg({ quality: 85 }).toBuffer();
    return { type: 'image/jpeg', data };
  }
}

export class PassThroughImages {
  /** an image for Claude: the part of the page in view, at view.w × view.h. Here: the page as it is (see above). */
  async render(pg, view) { void view; return { type: pg.type, data: pg.buf }; }
}

/** width and height of a PNG or JPEG, from its header */
export function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { type: 'image/png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { type: 'image/jpeg', height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      i += 2 + len;
    }
  }
  return null;
}
