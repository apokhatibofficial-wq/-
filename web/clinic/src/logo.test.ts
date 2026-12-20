import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whitenPixels } from './logo.ts';

// A w×h image where `ink(x, y)` gives the opaque pixels' colour, everything else fully transparent.
function image(w: number, h: number, ink: (x: number, y: number) => [number, number, number] | null, bg?: [number, number, number]) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = ink(x, y) ?? bg ?? null;
    const i = (y * w + x) * 4;
    if (c) { px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; }
  }
  return px;
}

test('a coloured logo on a transparent background turns white, keeps its shape and is trimmed to it', () => {
  const px = image(10, 10, (x, y) => (x >= 3 && x <= 6 && y >= 2 && y <= 4 ? [200, 30, 40] : null));
  const box = whitenPixels(px, 10, 10);
  assert.deepEqual(box, { x: 3, y: 2, w: 4, h: 3 });
  const at = (x: number, y: number) => Array.from(px.slice((y * 10 + x) * 4, (y * 10 + x) * 4 + 4));
  assert.deepEqual(at(4, 3), [255, 255, 255, 255]); // the ink is white now
  assert.equal(at(0, 0)[3], 0);                      // the background stays transparent
});

test('an image with a solid background is refused; an empty one too', () => {
  assert.equal(whitenPixels(image(10, 10, () => null, [255, 255, 255]), 10, 10), null);
  assert.equal(whitenPixels(image(10, 10, () => null), 10, 10), 'empty');
});
