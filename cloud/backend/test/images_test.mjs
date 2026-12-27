// The page images Claude sees (images.js): turned as she turned the page, the band cut out, at the size the prompt says.
// Needs sharp (npm install in cloud/backend, or LIBS=<node_modules with sharp>); skipped without it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SharpImages, loadSharp, bands, imageSize } from '../src/images.js';
import { G } from '../src/grading.js';
import { png } from './fixtures.mjs';

const sharp = await loadSharp();
test('a turned page: bands cut from the turned page, at the size in the prompt', { skip: !sharp && 'sharp is not installed' }, async () => {
  const buf = png(850, 1100), size = imageSize(buf), im = new SharpImages(sharp);
  const pg = { buf, ...size, rotate: 90, width: size.height, height: size.width };       // as sp.page gives it: the turned size
  const vs = bands(pg, G.fitClaude, 2);
  for (const v of vs) {
    const out = await im.render(pg, v), m = await sharp(out.data).metadata();
    assert.equal(out.type, 'image/jpeg'); assert.deepEqual([m.width, m.height], [v.w, v.h]);
  }
  const whole = await im.render({ buf, ...size }, { y0: 0, y1: 1000 * size.height / size.width, ...Object.fromEntries(G.fitClaude(size.width, size.height).map((x, i) => [i ? 'h' : 'w', x])) });
  assert.ok(whole.data.length > 0);
});
