// SPDX-License-Identifier: MIT
//
// The colours of <void-tag color="auto"> (src/tokens.css): their number and
// order are pinned, because the element picks one by number and a change gives
// every tag another colour, and no two look alike. Their contrast is checked by
// lint:contrast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { environment, readSource, resolve } from '../build/tokens.js';
import { hex } from '../build/css-eval.js';

const read = (file) => readFileSync(fileURLToPath(new URL(`../src/${file}.css`, import.meta.url)), 'utf8');
const source = readSource({ primitives: read('primitives'), knobs: read('knobs'), tokens: read('tokens') });
const colors = (scheme) =>
  [...resolve(environment(source, { scheme }))].filter(([name]) => name.startsWith('--void-color-tag-')).map(([name, v]) => [name.slice(17), hex(v.color)]);

const PINNED = {
  dark: ['#f9a8d4', '#bef264', '#93c5fd', '#d8b4fe', '#5eead4'],
  light: ['#9d174d', '#3f6212', '#1e40af', '#7e22ce', '#115e59'],
};

const hue = (c) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  return (60 * (max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) + 360) % 360;
};

for (const scheme of ['dark', 'light']) {
  test(`five colours in a fixed order: pink, green, blue, purple, teal (${scheme})`, () => {
    assert.deepEqual(colors(scheme), PINNED[scheme].map((c, i) => [String(i + 1), c]));
  });

  test(`no two of them are close, and none is red, orange or yellow (${scheme})`, () => {
    const hues = colors(scheme).map(([, c]) => hue(c));
    for (const [i, a] of hues.entries()) {
      assert.ok(a > 70 && a < 345, `colour ${i + 1} has the hue ${a}`);
      for (const b of hues.slice(i + 1)) assert.ok(Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) >= 25, `${a} and ${b}`);
    }
  });
}
