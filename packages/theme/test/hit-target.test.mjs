// SPDX-License-Identifier: MIT
//
// The touch-target growth follows `any-pointer: coarse` (#106), never `pointer: coarse`: a touch laptop or a
// tablet with a mouse reports a fine primary pointer and still has a finger. Playwright cannot emulate
// `any-pointer` apart from `pointer` in every engine, so the browser spec checks both match under emulated touch and this
// test keeps the primary-pointer query out of the sources.
//
// Two exceptions. The splitter's separator: other controls lie on both sides of it, so its area grows only where
// the main pointer is a finger, and to 24px at most. And the checkbox that holds an avatar, which is no area but a look:
// it turns into a check circle where the controls are drawn for a finger.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { DIRS, GATE, touchRules } from '../scripts/touch.mjs';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.css') ? [join(dir, e.name)] : []));

test('no theme rule but the splitter separator and the check circle is gated on the primary pointer', () => {
  const gated = files(SRC).filter((f) => /@media[^{]*[( ]pointer:\s*coarse/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(gated, [join(SRC, 'components', 'checkbox.css'), join(SRC, 'components', 'splitter.css')]);
});

test('the splitter separator does not grow for a touch screen beside a fine main pointer', () => {
  const css = readFileSync(join(SRC, 'components', 'splitter.css'), 'utf8');
  assert.doesNotMatch(css, /any-pointer:/);
  assert.match(css, /@media \(pointer: coarse\) \{\s*void-splitter-separator::before \{/);
});

test('the hit-target knob is set under any-pointer: coarse and off with data-hit-target="off"', () => {
  const css = readFileSync(join(SRC, 'primitives.css'), 'utf8');
  assert.match(css, /@media \(any-pointer: coarse\) \{\s*:root \{ --void-hit-target: max\(2\.75rem, 44px\); \}/);
  assert.match(css, /:root\[data-hit-target="off"\] \{ --void-hit-target: 0px; \}/);
});

test('data-void-touch switches the sizes on and off, data-hit-target="off" comes after it, and nothing else sets the height', () => {
  const css = readFileSync(join(SRC, 'primitives.css'), 'utf8');
  assert.match(css, /@media \(any-pointer: coarse\) and \(pointer: fine\) \{\s*:root \{ --void-touch-height: 0px; \}/);
  const on = css.indexOf(':root[data-void-touch="on"] { --void-hit-target: max(2.75rem, 44px); --void-touch-height: initial; }');
  const off = css.indexOf(':root[data-void-touch="off"] { --void-touch-height: 0px; }');
  assert.ok(on > css.indexOf('(pointer: fine)') && off > on);
  // The same specificity: the later one wins.
  assert.ok(css.indexOf(':root[data-hit-target="off"] {') > off);
  const setters = files(SRC).filter((f) => /--void-touch-height\s*:/.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')));
  assert.deepEqual(setters, [join(SRC, 'primitives.css')]);
});

test('what a length cannot switch follows the same states: drawn bigger or not', () => {
  const css = readFileSync(join(SRC, 'primitives.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const states = [...css.matchAll(/(:root[^{}]*)\{ --_void-touch-drawn:([^;]*); \}/g)].map(([, selector, value]) => [selector.trim(), value.trim()]);
  // Empty is on. In the order of the lengths: a finger, a mouse beside it, the person, and off for the whole page.
  assert.deepEqual(states, [[':root', ''], [':root', 'initial'], [':root[data-void-touch="on"]', ''], [':root[data-void-touch="off"]', 'initial'], [':root[data-hit-target="off"]', 'initial']]);
});

test('every control-height step, in a skin too, has the least height of a touch screen in it', () => {
  for (const file of files(SRC)) {
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, size = '', value] of css.matchAll(/--void-control-height(-sm|-lg)?\s*:([^;]+);/g)) {
      assert.ok(value.includes(`var(--void-control-least)`), `${file}: --void-control-height${size}:${value}`);
    }
  }
});

test('the tap areas of a touch screen are repeated for data-void-touch="on", once each and never for a mouse', () => {
  const rules = (css) => {
    const out = [];
    postcss.parse(css).walkRules((r) => out.push(...r.selectors.map((s) => [s.replace(/\s+/g, ' '), r.nodes.filter((n) => n.type === 'decl').map(String).join(';')])));
    return out;
  };
  for (const dir of DIRS) {
    const css = readFileSync(join(SRC, 'touch', `${dir}.css`), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(css, /pointer:/);
    const wanted = readdirSync(join(SRC, dir)).filter((f) => f.endsWith('.css')).flatMap((f) => {
      const inside = [];
      postcss.parse(readFileSync(join(SRC, dir, f), 'utf8')).walkAtRules('media', (m) => { if (m.params.includes('any-pointer')) inside.push(m.nodes.map(String).join('\n')); });
      return rules(inside.join('\n'));
    });
    assert.ok(wanted.length > 0);
    assert.deepEqual(rules(css).map(([s, d]) => [s.replace(`${GATE} `, ''), d]).sort(), wanted.sort());
    for (const [s] of rules(css)) assert.ok(s.startsWith(GATE), s);
  }
  assert.throws(() => touchRules('@media (any-pointer: coarse), (hover: none) { a { color: red } }', 'x.css'));
});
