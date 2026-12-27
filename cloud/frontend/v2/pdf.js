// A scanned PDF becomes page images in the browser, as the artifact does (G.pdfEach, G.jpeg in app/engine.js): the PDF itself
// never leaves her computer, only the pages, one at a time. pdf.js is the artifact's version, from the same CDN, loaded only
// when she picks a PDF; its worker runs in the page (workerSrc '', as app/core.js does).
const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
let loading = null;
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('pdf.js did not load')); document.head.append(s); });
function pdfjs() {
  if (!loading) loading = (async () => { await script(CDN + 'pdf.min.js'); await script(CDN + 'pdf.worker.min.js'); globalThis.pdfjsLib.GlobalWorkerOptions.workerSrc = ''; return globalThis.pdfjsLib; })()
    .catch(e => { loading = null; throw e; });
  return loading;
}
/** a canvas as a JPEG, at most maxPx pixels (G.jpeg) */
function jpeg(c, maxPx = 4e6, q = 0.75) {
  const s = Math.min(1, Math.sqrt(maxPx / (c.width * c.height)));
  let d = c;
  if (s < 1) { d = document.createElement('canvas'); d.width = Math.round(c.width * s); d.height = Math.round(c.height * s); const x = d.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, d.width, d.height); }
  return new Promise(r => d.toBlob(r, 'image/jpeg', q));
}
/** each file as its pages: an image stays as it is; a PDF is drawn page by page (~1700 px wide, G.pdfEach).
 * onPage(blob, i, n) is awaited for each page, in order; onProgress(i, n) before each PDF page is drawn. */
export async function eachPage(files, onPage, onProgress) {
  const all = [...files];
  let i = 0, n = 0;
  const pdfs = new Map();
  for (const f of all) if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) { const lib = await pdfjs(); const doc = await lib.getDocument({ data: await f.arrayBuffer() }).promise; pdfs.set(f, doc); n += doc.numPages; } else n++;
  for (const f of all) {
    const doc = pdfs.get(f);
    if (!doc) { await onPage(f, ++i, n); continue; }
    for (let k = 1; k <= doc.numPages; k++) {
      onProgress?.(i + 1, n);
      const p = await doc.getPage(k), v1 = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: Math.min(4, 1700 / v1.width) });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      p.cleanup(); const b = await jpeg(c); c.width = c.height = 0;
      await onPage(b, ++i, n);
    }
    await doc.destroy();
  }
  return n;
}
export const ACCEPT = 'application/pdf,image/jpeg,image/png';
