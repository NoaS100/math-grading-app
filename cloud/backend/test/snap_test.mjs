// Snapping a mark onto its line of ink (snap.js, task C4): the artifact's rule. A box a little off moves onto the one line
// it overlaps; two lines inside it, or nothing near, leave it; the page as she turned it (needs sharp for that part).
import test from 'node:test';
import assert from 'node:assert/strict';
import { snapBox, inkOf, snapMarks } from '../src/snap.js';
import { loadSharp } from '../src/images.js';

const W = 500, H = 700;
const page = lines => { const S = new Uint8Array(W * H); for (const [y0, y1] of lines) for (let y = y0; y <= y1; y++) for (let x = 100; x < 400; x++) S[y * W + x] = 1; return S; };

test('a box a little off moves onto its line; two lines or nothing near: left as it is', () => {
  const S = page([[200, 215]]);                                   // a line of ink at y 400–430 in page units
  const b = snapBox(S, W, H, [250, 415, 700, 455]);
  assert.ok(b[1] >= 390 && b[1] <= 400 && b[3] >= 430 && b[3] <= 440, JSON.stringify(b));
  assert.deepEqual(snapBox(page([[200, 212], [222, 234]]), W, H, [250, 395, 700, 475]), [250, 395, 700, 475], 'two lines inside: kept');
  assert.deepEqual(snapBox(page([[500, 512]]), W, H, [250, 100, 700, 140]), [250, 100, 700, 140], 'nothing near: kept');
});

const sharp = await loadSharp();
test('on the server: the page turned as she turned it, and a mark she moved stays', { skip: !sharp && 'sharp is not installed' }, async () => {
  const raw = Buffer.alloc(1000 * 1400 * 3, 255);                 // a white page 1000×1400 with one dark line at y 800–830
  for (let y = 800; y <= 830; y++) for (let x = 200; x < 800; x++) raw.fill(20, (y * 1000 + x) * 3, (y * 1000 + x) * 3 + 3);
  const buf = await sharp(raw, { raw: { width: 1000, height: 1400, channels: 3 } }).png().toBuffer();
  const pg = { blob: 'b1', buf, width: 1000, height: 1400, rotate: 0 };
  const ink = await inkOf(sharp, pg); assert.equal(ink.w, 500);
  const sp = { images: { sharp }, page: async () => pg };
  const res = { marks: [{ page: 1, box: [250, 812, 700, 860] }, { page: 1, box: [250, 812, 700, 860], moved: true }] };
  await snapMarks(sp, {}, res);
  assert.ok(res.marks[0].box0 && res.marks[0].box[3] <= 840, JSON.stringify(res.marks[0]));
  assert.deepEqual(res.marks[1].box, [250, 812, 700, 860], 'moved by her: left where she put it');
});
