// SPDX-License-Identifier: MIT
//
// The colours of <void-avatar color="auto"> (src/tokens.css): their number and
// order are pinned, because the element picks one by number and a change gives
// everybody another colour, and no two look alike. Their contrast is checked by
// lint:contrast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { environment, readSource, resolve } from '../build/tokens.js';
import { hex } from '../build/css-eval.js';

const read = (file) => readFileSync(fileURLToPath(new URL(`../src/${file}.css`, import.meta.url)), 'utf8');
const source = readSource({ primitives: read('primitives'), knobs: read('knobs'), tokens: read('tokens') });
const colors = (scheme) => {
  const all = resolve(environment(source, { scheme }));
  return [...all].filter(([name]) => name.startsWith('--void-color-avatar-')).map(([name, v]) => [name.slice(20), hex(v.color)]);
};

test('eight colours in a fixed order, the same in dark and light', () => {
  const pinned = ['#aa1c1c', '#c2410c', '#a16207', '#15803d', '#0f766e', '#1d4ed8', '#7e22ce', '#db2777'].map((c, i) => [String(i + 1), c]);
  assert.deepEqual(colors('dark'), pinned);
  assert.deepEqual(colors('light'), pinned);
});

test('no two of them are close (distance in OKLab)', () => {
  const lab = (c) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const all = colors('dark').map(([name, c]) => [name, lab(c)]);
  for (const [i, [a, x]] of all.entries()) {
    for (const [b, y] of all.slice(i + 1)) assert.ok(Math.hypot(...x.map((v, k) => v - y[k])) >= 0.08, `${a} and ${b}`);
  }
});
