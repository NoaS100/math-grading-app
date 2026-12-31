// The browser's libraries (pdf.js, pdf-lib, JSZip, KaTeX), served from this site at /lib/<the cdnjs path> (the owner's security video,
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
  // KaTeX (MIT, its fonts OFL): the math on the screens, set as TeX sets it (the owner, 31.12: the formulas did not look professional)
  'katex/0.19.6/katex.min.js': '44911655bc66ff7c0e5c0b9b60b6cc9a8f53aafee64c7e3398da672d306c5cf8',
  'katex/0.19.6/katex.min.css': 'f9ea30ee38c955057cbcddcf71e210cf1e257230751dbe4a106eb7944528594c',
  'katex/0.19.6/fonts/KaTeX_AMS-Regular.woff2': '0cdd387c9590a1a9f9794560022dbb59654a7d86f187aa0c81495ad42d3a7308',
  'katex/0.19.6/fonts/KaTeX_Caligraphic-Bold.woff2': 'de7701e42cf1f4cf0b766c03fb27977207eee2f4fd5d76fa82188406da43ea4c',
  'katex/0.19.6/fonts/KaTeX_Caligraphic-Regular.woff2': '5d53e70ad607c2352162dec9e0923fb54ecdafaccbf604cd8dcf7d00facb989b',
  'katex/0.19.6/fonts/KaTeX_Fraktur-Bold.woff2': '74444efd593c005e3f4573b44524704c0af0a937fe911cca9e94068d0d140d3f',
  'katex/0.19.6/fonts/KaTeX_Fraktur-Regular.woff2': '51814d270d06ff0255dba0799994fa4d8c84d11f09951d47595f4abb1f3602dc',
  'katex/0.19.6/fonts/KaTeX_Main-Bold.woff2': '0f60d1b897938ec918c8ce073092411baf9438f6739465693ff18b0f9d20b021',
  'katex/0.19.6/fonts/KaTeX_Main-BoldItalic.woff2': '99cd42a3c072d918f2f44984a807cf7aa16e13545fd0875fc07c6c65f99e715b',
  'katex/0.19.6/fonts/KaTeX_Main-Italic.woff2': '97479ca6cce906abc961ecac96faa5f9ca2e61b8e7670d475826bcdee9a7c267',
  'katex/0.19.6/fonts/KaTeX_Main-Regular.woff2': 'c2342cd8b869e01752a9321dc17213fc40d4d04c79688c1d43f2cf316abd7866',
  'katex/0.19.6/fonts/KaTeX_Math-BoldItalic.woff2': 'dc47344dbb6cb5b655c8460d561f4df5f501b90c804ad3c6cec65fe322351ab1',
  'katex/0.19.6/fonts/KaTeX_Math-Italic.woff2': '7af58c5ec8f132a2ddde9027c6d7814decce4d3b822a11192a42a20e2e973264',
  'katex/0.19.6/fonts/KaTeX_SansSerif-Bold.woff2': 'e99ae51144bf1232efcc1bfe5add36262c6866b0faab24fa75740e1b98577a62',
  'katex/0.19.6/fonts/KaTeX_SansSerif-Italic.woff2': '00b26ac825e2095056396e0553b8ac26d3f8ad158c3826e28b4c45b385c4714a',
  'katex/0.19.6/fonts/KaTeX_SansSerif-Regular.woff2': '68e8c73ef42afd3ccec58bf0fba302cce448938e7fc020a5e31f8a952eee1342',
  'katex/0.19.6/fonts/KaTeX_Script-Regular.woff2': '036d4e95149b69ff9bcc0cd55771efeb25ffa3947293e69acd78d5ac328c684b',
  'katex/0.19.6/fonts/KaTeX_Size1-Regular.woff2': '6b47c40166b6dbe21a5dfca7718413f2147fd2399be1ba605d8ad39cedf25dfe',
  'katex/0.19.6/fonts/KaTeX_Size2-Regular.woff2': 'd04c54219f9eaec6d4d4fd42dfb28785975a4794d6b2fc71e566b9cd6db842dd',
  'katex/0.19.6/fonts/KaTeX_Size3-Regular.woff2': '73d591271b1604960cb10bb90fee021670af7297017e0e98480b332d11f51995',
  'katex/0.19.6/fonts/KaTeX_Size4-Regular.woff2': 'a4af7d414440a1c1790825cfb700cf9cf43b0f2c4b04f0ebc523011ad9853ec0',
  'katex/0.19.6/fonts/KaTeX_Typewriter-Regular.woff2': '71d517d67827787cfabdf186914cc3358eda539e37931941f2b2fd4a21f68c0b',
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
