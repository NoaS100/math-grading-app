// The browser's libraries (pdf.js, pdf-lib, JSZip), served from this site at /lib/<the cdnjs path> (the owner's security video,
// 28.12, cloud/docs/SECURITY.md): no other server sees the teacher's address, and the code she runs is exactly the file that
// was tested: each one is checked against its sha256 here before it is served (what SRI does in the browser). The files are in
// cloud/frontend/vendor, with their licences, the same versions the artifact loads from cdnjs. Kept in the repo rather than
// installed: pdfjs-dist's npm package brings `canvas` and an old `tar` with known holes, for nothing the browser needs.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const LIBS = {
  'pdf.js/3.11.174/pdf.min.js': '5b5799e6f8c680663207ac5b42ee14eed2a406fa7af48f50c154f0c0b1566946',
  'pdf.js/3.11.174/pdf.worker.min.js': 'feabdf309770ed24bba31a5467836cdc8cf639c705af27d52b585b041bb8527b',
  'pdf-lib/1.17.1/pdf-lib.min.js': '0f9a5cad07941f0826586c94e089d89b918c46e5c17cf2d5a3c6f666e3bc694f',
  'jszip/3.10.1/jszip.min.js': 'acc7e41455a80765b5fd9c7ee1b8078a6d160bbbca455aeae854de65c947d59e',
};

/** dir: the vendor folder. get(rel) → the file, or null (not one of these, missing, or not the file that was tested) */
export function libs(dir) {
  const cache = new Map();
  async function get(rel) {
    if (!Object.hasOwn(LIBS, rel)) return null;
    if (cache.has(rel)) return cache.get(rel);
    const sha = b => crypto.createHash('sha256').update(b).digest('hex');
    let buf = await fs.readFile(path.join(dir, rel)).catch(() => null);
    if (buf && sha(buf) !== LIBS[rel]) {                         // git on Windows may have turned its line ends into CRLF: the same file
      const lf = Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
      buf = sha(lf) === LIBS[rel] ? lf : null;
    }
    cache.set(rel, buf); return buf;
  }
  /** all of them here: then the app's own page points at /lib/ too */
  async function all() { for (const k of Object.keys(LIBS)) if (!await get(k)) return false; return true; }
  return { get, all };
}
