// SPDX-License-Identifier: MIT
//
// parseKnobs / applyKnobs (`@voidable/theme/knobs.js`): untrusted theme
// configuration in, only canonical knob values out. Tested on the module as
// it is published, written by scripts/export-tokens.mjs into a temporary
// directory. The page re-coloured in real browsers is
// tests/browser/specs/theme-knobs.spec.ts.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { builderUrl, knobs } from '../build/knobs.js';
import { knobsModule, load } from '../scripts/export-tokens.mjs';

const { source, themes, skinTokens } = load();
const defaults = source.knobs;
const dir = mkdtempSync(join(tmpdir(), 'void-knobs-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const text = knobsModule(Object.keys(themes), Object.keys(skinTokens));
writeFileSync(join(dir, 'knobs.js'), text);
const mod = await import(pathToFileURL(join(dir, 'knobs.js')).href);
const { parseKnobs, applyKnobs, themeNames, skinNames } = mod;

const reasons = (r) => Object.fromEntries(r.rejected.map((x) => [x.key, x.reason]));

test('the published module imports nothing and keeps no mutable module state', () => {
  assert.doesNotMatch(text, /^\s*import\s/m);
  assert.doesNotMatch(text, /^(let|var)\s/m);
  assert.deepEqual([...themeNames], Object.keys(themes));
  assert.deepEqual([...skinNames], Object.keys(skinTokens));
  assert.ok(Object.isFrozen(themeNames) && Object.isFrozen(skinNames));
  // the same knob list as knobs.json
  assert.deepEqual(mod.knobs.map((k) => k.name), knobs.map((k) => k.name));
});

test('numbers and lengths are clamped to the range and snapped to the step, with the unit', () => {
  const r = parseKnobs({ knobs: { 'accent-hue': 400, 'accent-chroma': -1, density: '0.873', radius: '7.4', 'font-size': '20px', 'anim-scale': '0.55', rhythm: 0.6 } });
  assert.deepEqual(r.knobs, {
    '--void-accent-hue': '360',
    '--void-accent-chroma': '0',
    '--void-density': '0.87',
    '--void-radius': '7px',
    '--void-font-size': '1.0625rem',
    '--void-anim-scale': '0.6',
    '--void-rhythm': '0.6',
  });
  assert.deepEqual(r.rejected, []);
  // px for a rem knob is converted, then snapped
  assert.equal(parseKnobs('font-size=14px').knobs['--void-font-size'], '0.875rem');
  assert.equal(parseKnobs('font-size=0.8').knobs['--void-font-size'], '0.8125rem');
});

test('a radius of 100 or more is the pill, not 20px', () => {
  assert.equal(parseKnobs('radius=999').knobs['--void-radius'], '999px');
  assert.equal(parseKnobs('radius=150px').knobs['--void-radius'], '999px');
  assert.equal(parseKnobs('radius=60').knobs['--void-radius'], '20px');
  assert.equal(parseKnobs('radius=-3').knobs['--void-radius'], '0px');
});

test('every value is in its range and parses back to itself', () => {
  for (const k of knobs) {
    if (k.type === 'fontFamily') continue;
    for (const raw of [k.min, k.max, (k.min + k.max) / 2, k.min - 1, k.max + 1, k.min + k.step / 3]) {
      const v = parseKnobs({ knobs: { [k.param]: raw } }).knobs[k.name];
      const n = parseFloat(v);
      if (!(k.pill && n === k.pill.value)) assert.ok(n >= k.min && n <= k.max, `${k.param}=${raw} gave ${v}`);
      assert.deepEqual(parseKnobs({ knobs: { [k.param]: v } }).knobs, { [k.name]: v }, `${k.param}=${v} is stable`);
    }
  }
});

test('unknown keys are rejected with a reason, never applied', () => {
  const r = parseKnobs('?colour=red&accent-hue=10&--void-color-bg=red&color-bg=%23fff');
  assert.deepEqual(r.knobs, { '--void-accent-hue': '10' });
  assert.deepEqual(reasons(r), { colour: 'not a knob', '--void-color-bg': 'not a knob', 'color-bg': 'not a knob' });
  const o = parseKnobs({ theme: 'dune', palette: 'x', knobs: { 'color-bg': '#fff', '--void-radius': 3, theme: 'console' } });
  assert.equal(o.theme, 'dune');
  assert.deepEqual(o.knobs, { '--void-radius': '3px' });
  assert.deepEqual(reasons(o), { palette: 'not theme, skin or knobs', 'color-bg': 'not a knob', theme: 'not a knob' });
});

test('values that are not values of the knob are rejected', () => {
  const r = parseKnobs({ knobs: { 'accent-hue': 'red', radius: '1em', density: '1px', contrast: NaN, chrome: Infinity, 'page-tint': {}, rhythm: [1] } });
  assert.deepEqual(r.knobs, {});
  assert.deepEqual(Object.keys(reasons(r)).sort(), ['accent-hue', 'chrome', 'contrast', 'density', 'page-tint', 'radius', 'rhythm']);
  // the builder view parameters of a link are not theme configuration and not errors
  assert.deepEqual(parseKnobs('?name=acme&screen=table&scheme=light&device=phone').rejected, []);
});

test('injection attempts in fonts are rejected', () => {
  const attacks = [
    'Inter; --void-color-bg: red',
    'Inter } body { display: none',
    "url(https://example.com/x.woff2)",
    'Inter, --void-font-mono',
    'Inter /* */, serif',
    'Inter\\; color: red',
    'var(--void-font-mono)',
    'Inter, serif !important',
    '<script>',
    'Inter\n; x',
    'x'.repeat(301),
  ];
  for (const a of attacks) {
    for (const r of [parseKnobs({ knobs: { 'font-sans': a } }), parseKnobs(`font-sans=${encodeURIComponent(a)}`)]) {
      assert.deepEqual(r.knobs, {}, a);
      assert.equal(r.rejected[0]?.key, 'font-sans', a);
    }
  }
  // a plain list and a key pass
  assert.equal(parseKnobs({ knobs: { 'font-sans': '"Source Serif 4", Georgia,serif' } }).knobs['--void-font-sans'], "'Source Serif 4', Georgia, serif");
  assert.match(parseKnobs('font-mono=jetbrains').knobs['--void-font-mono'], /^'JetBrains Mono'/);
});

test('no output value carries anything but a number, a unit or a safe font list', () => {
  const nasty = ['1;}', '1)', '1e3', '0x10', ' 5 ', '5\n', '"5"', '-0', '.5', '5.', '1/2', 'calc(1)', '1 !important'];
  for (const k of knobs) {
    for (const v of nasty) {
      const out = parseKnobs({ knobs: { [k.param]: v } }).knobs[k.name];
      if (out !== undefined) assert.match(out, k.type === 'fontFamily' ? /^[\w\s,'-]+$/ : /^-?[\d.]+(px|rem)?$/, `${k.param}=${JSON.stringify(v)} gave ${out}`);
    }
  }
});

test('theme and skin names must ship', () => {
  assert.deepEqual(parseKnobs('?theme=dune&skin=loft'), { theme: 'dune', skin: 'loft', knobs: {}, rejected: [] });
  for (const name of ['Dune', 'dune ', 'mine', '__proto__', 'constructor', 'dune"]{', '']) {
    const r = parseKnobs({ theme: name, skin: name });
    assert.equal(r.theme, undefined, name);
    assert.equal(r.skin, undefined, name);
    if (name) assert.deepEqual(Object.keys(reasons(r)).sort(), ['skin', 'theme'], name);
  }
  assert.match(reasons(parseKnobs('theme=mine')).theme, /dune/);
});

test('a builder link round-trips', () => {
  const values = { ...defaults, '--void-accent-hue': '162', '--void-accent-chroma': '0.185', '--void-radius': '999px', '--void-density': '0.83', '--void-font-size': '0.9375rem', '--void-font-sans': "'Iowan Old Style', 'Palatino Linotype', 'URW Palladio L', P052, serif" };
  const url = builderUrl(values, defaults, { skin: 'slab', name: 'acme', view: { screen: 'table' } });
  for (const input of [url, new URL(url), new URL(url).searchParams, new URL(url).search]) {
    const r = parseKnobs(input);
    assert.equal(r.skin, 'slab');
    assert.deepEqual(r.rejected, []);
    assert.deepEqual({ ...defaults, ...r.knobs }, values);
  }
  // with a theme: the theme is a name, the knobs only what the link overrides
  const r = parseKnobs('https://voidable.dev/theme/?theme=console&radius=6#top');
  assert.deepEqual(r, { theme: 'console', skin: undefined, knobs: { '--void-radius': '6px' }, rejected: [] });
  // a parsed result is itself valid input
  assert.deepEqual(parseKnobs(parseKnobs(url)), parseKnobs(url));
});

test('it never throws, whatever it is given', () => {
  const hostile = { get knobs() { throw new Error('boom'); } };
  const inputs = [undefined, null, 0, 42, true, Symbol('x'), () => 1, [], [['radius', 1]], {}, '', '?', '%', '?a=%zz', 'https://', hostile, { knobs: null }, { knobs: 'radius=1' }, { theme: 5 }, Object.create(null), new Map([['radius', 1]])];
  for (const input of inputs) {
    const r = parseKnobs(input);
    assert.deepEqual(Object.keys(r), ['theme', 'skin', 'knobs', 'rejected']);
    assert.deepEqual(r.knobs, {});
  }
  assert.equal(parseKnobs(hostile).rejected[0].key, '(input)');
});

test('the first of a repeated parameter is used and the others are reported', () => {
  const r = parseKnobs('radius=2&radius=8');
  assert.deepEqual(r.knobs, { '--void-radius': '2px' });
  assert.deepEqual(reasons(r), { radius: 'given more than once; the first is used' });
});

/** Just enough of an element for applyKnobs. */
function fakeElement(style = {}) {
  const props = new Map(Object.entries(style));
  const attrs = new Map();
  const el = {
    style: {
      setProperty: (n, v) => props.set(n, v),
      removeProperty: (n) => props.delete(n),
    },
    getAttribute: (n) => (n === 'style' ? [...props].map(([k, v]) => `${k}: ${v};`).join(' ') : (attrs.get(n) ?? null)),
    setAttribute: (n, v) => attrs.set(n, String(v)),
    removeAttribute: (n) => (n === 'style' ? props.clear() : attrs.delete(n)),
    props,
    attrs,
  };
  return el;
}

test('applyKnobs sets the knobs and the attributes, replaces on reapply, and clears', () => {
  const el = fakeElement({ color: 'red' });
  applyKnobs(el, parseKnobs('?theme=dune&skin=loft&radius=0&accent-hue=30'));
  assert.deepEqual(Object.fromEntries(el.props), { color: 'red', '--void-radius': '0px', '--void-accent-hue': '30' });
  assert.deepEqual(Object.fromEntries(el.attrs), { 'data-void-skin': 'loft', 'data-void-theme': 'dune' });
  // the same again changes nothing
  applyKnobs(el, parseKnobs('?theme=dune&skin=loft&radius=0&accent-hue=30'));
  assert.deepEqual(Object.fromEntries(el.props), { color: 'red', '--void-radius': '0px', '--void-accent-hue': '30' });
  // a new set replaces the old one; no theme still marks the element for recomputing
  applyKnobs(el, { knobs: { density: 0.8 } });
  assert.deepEqual(Object.fromEntries(el.props), { color: 'red', '--void-density': '0.8' });
  assert.deepEqual(Object.fromEntries(el.attrs), { 'data-void-theme': '' });
  // empty clears what it set and leaves the rest
  applyKnobs(el, {});
  assert.deepEqual(Object.fromEntries(el.props), { color: 'red' });
  assert.deepEqual(Object.fromEntries(el.attrs), {});
});

test('applyKnobs validates again, so a hand-made object cannot smuggle CSS', () => {
  const el = fakeElement();
  applyKnobs(el, { theme: 'x', knobs: { '--void-radius': '1px; color: red', '--void-color-bg': 'red', '--void-font-sans': 'a} b{' } });
  assert.deepEqual(Object.fromEntries(el.props), {});
  assert.deepEqual(Object.fromEntries(el.attrs), {});
});
