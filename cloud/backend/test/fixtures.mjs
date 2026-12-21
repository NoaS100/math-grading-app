// Test fixtures shared by the backend and frontend tests: a blank scanned page, a rubric, invented names.
import zlib from 'node:zlib';

/** a blank page as a PNG, w × h pixels */
export function png(w, h) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.alloc(1 + w * 3, 255); row[0] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}
export const RUBRIC = `מחוון לדוגמה
שאלה 2 – סדרות
א. 40% ב. 60%
שאלה 4 – גאומטריה
א. 40% ב. 60%
שאלה 6 – חדו"א
א. 40% ב. 60%`;
// invented names only (app/test/make_fake_exams.py)
export const NAMES = ['נועה ברק', 'איתי לוי', 'מאיה כהן-שלום', 'יונתן אבוטבול'];
