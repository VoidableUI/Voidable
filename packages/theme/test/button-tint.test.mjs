// SPDX-License-Identifier: MIT
//
// A default button (outline or ghost, no `color`) hovers and presses with a
// neutral tint, never the accent: owner decision, #sharkfin#3384 and
// #sharkfin#3389. A button with a status `color` keeps its tone. Evaluated from
// the source CSS with a chromatic accent; what a browser paints is checked by
// tests/browser/specs/ghost-button.spec.ts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { color, substitute } from '../build/css-eval.js';
import { environment, readSource } from '../build/tokens.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const read = (f) => readFileSync(join(SRC, f), 'utf8');
const source = readSource({ primitives: read('primitives.css'), knobs: read('knobs.css'), tokens: read('tokens.css') });
const root = postcss.parse(read('components/button.css'));

const ICON_ONLY = ':where([icon-only], [symbol-only], [aria-label]:not(:defined):has(> :is(svg, i):only-child))';

/** The specificity of a `void-button[…]:not([…])` selector that matches `attrs`, or -1. Others are not about the tone. */
function match(selector, attrs) {
  // The condition for a button that shows an icon or a symbol: no specificity.
  if (selector.includes(ICON_ONLY)) return 'icon-only' in attrs || 'symbol-only' in attrs ? match(selector.replace(ICON_ONLY, ''), attrs) : -1;
  if (!/^void-button(\[[^\]]+\]|:not\(\[[^\]]+\]\))*$/.test(selector)) return -1;
  let count = 0;
  for (const [, not, name, value] of selector.matchAll(/(:not\()?\[([\w-]+)(?:="([^"]*)")?\]/g)) {
    const has = name in attrs && (value === undefined || attrs[name] === value);
    if (has === Boolean(not)) return -1;
    count++;
  }
  return count;
}

/** The private properties a button with these attributes ends up with. */
function privates(attrs) {
  const won = {};
  root.each((rule) => {
    if (rule.type !== 'rule') return;
    const spec = Math.max(...rule.selectors.map((s) => match(s, attrs)));
    if (spec < 0) return;
    rule.walkDecls(/^--_void-tone/, (d) => {
      if (spec >= (won[d.prop]?.spec ?? 0)) won[d.prop] = { spec, value: d.value };
    });
  });
  return Object.fromEntries(Object.entries(won).map(([k, v]) => [k, v.value]));
}

const KNOBS = { '--void-accent-hue': '150', '--void-accent-chroma': '0.15', '--void-neutral-chroma': '0' };
const fill = (attrs, state, scheme) => {
  const env = { ...environment(source, { scheme, knobs: KNOBS }), ...privates(attrs) };
  return color(substitute(`var(--_void-tone-${state})`, env));
};
const spread = (c) => Math.max(...c.rgb) - Math.min(...c.rgb);

for (const scheme of ['dark', 'light']) {
  test(`the accent under test has a colour (${scheme})`, () => {
    const env = environment(source, { scheme, knobs: KNOBS });
    assert.ok(spread(color(substitute('var(--void-color-accent)', env))) > 0.2);
  });

  for (const [name, base, pressed] of [['outline', {}, 0.13], ['outline', { variant: 'outline' }, 0.13], ['ghost, with a word', { variant: 'ghost' }, 0.13], ['ghost, icon only', { variant: 'ghost', 'icon-only': '' }, 0.11], ['ghost, symbol only', { variant: 'ghost', 'symbol-only': '' }, 0.11]]) {
    for (const attrs of [base, { ...base, color: 'default' }]) {
      test(`a default ${name} button hovers and presses neutral: ${JSON.stringify(attrs)} (${scheme})`, () => {
        for (const [state, alpha] of [['hover', 0.08], ['active', pressed]]) {
          const c = fill(attrs, state, scheme);
          assert.ok(spread(c) < 1e-3, `${state}: ${c.rgb}`);
          assert.ok(Math.abs(c.alpha - alpha) < 1e-6, `${state}: alpha ${c.alpha}`);
        }
      });
    }
    test(`an error ${name} button keeps its tone: ${JSON.stringify(base)} (${scheme})`, () => {
      for (const state of ['hover', 'active']) {
        const c = fill({ ...base, color: 'error' }, state, scheme);
        assert.ok(c.rgb[0] - Math.max(c.rgb[1], c.rgb[2]) > 0.2, `${state}: ${c.rgb}`);
      }
    });
  }
}
