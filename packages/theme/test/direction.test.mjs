// SPDX-License-Identifier: MIT
//
// The built theme asks for the direction in a form the CSS step of an application's build leaves alone (run the
// build first). Lightning CSS, which Vite 8 runs, rewrites a bare `:dir(rtl)` as `:lang(ar, he, ...)` for
// browsers older than Chrome 120, and Vite's default targets are older.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transform } from 'lightningcss';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const version = (major, minor = 0) => (major << 16) | (minor << 8);
/** `baseline-widely-available`, the default `build.target` of Vite 8. */
const targets = { chrome: version(111), edge: version(111), firefox: version(114), safari: version(16, 4), ios_saf: version(16, 4) };
const lower = (css) => transform({ filename: 'x.css', code: Buffer.from(css), targets, minify: true }).code.toString();
const directions = (css) => (css.match(/:dir\((?:rtl|ltr)\)/g) ?? []).length;

test('a bare :dir() is what gets rewritten', () => {
  assert.match(lower('a:dir(rtl){color:red}'), /:lang\(/);
});

test('every built stylesheet keeps its :dir() in a build for older browsers', () => {
  const files = readdirSync(DIST, { recursive: true }).filter((f) => f.endsWith('.css'));
  let seen = 0;
  for (const file of files) {
    const css = readFileSync(join(DIST, file), 'utf8');
    const count = directions(css);
    if (!count) continue;
    seen += count;
    const out = lower(css);
    assert.ok(directions(out) >= count, `${file}: ${count} :dir() before, ${directions(out)} after`);
    assert.doesNotMatch(out, /:lang\(/, file);
  }
  assert.ok(directions(readFileSync(join(DIST, 'void.css'), 'utf8')) > 40);
  assert.ok(seen > 100);
});
