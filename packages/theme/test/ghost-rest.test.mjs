// SPDX-License-Identifier: MIT
//
// An icon-only ghost button draws nothing at rest: owner decision. No fill, no
// border, no shadow, in any theme, skin, colour or place. The same goes for one
// that shows a symbol, a count or a wrapped icon (`symbol-only`). Every button with a
// word on it has a border, a ghost one too: it is drawn as the outline button
// (owner decision). If this test fails, the change is wrong, not the test.
//
// Reads the built CSS (run the build first) and needs no browser: for a ghost
// button of each colour and state it works out which declarations win (layer,
// importance, specificity, order) and requires a literal nothing. A value
// that goes through a public token fails too, because a skin, a theme or an
// application could give that token a colour. What a browser computes is
// checked by tests/browser/specs/ghost-button.spec.ts and word-button-border.spec.ts.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';
import { color, splitTop } from '../build/css-eval.js';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const read = (f) => readFileSync(join(DIST, f), 'utf8');
const sheets = (dir) => (existsSync(join(DIST, dir)) ? readdirSync(join(DIST, dir)).filter((f) => f.endsWith('.css') && !f.endsWith('.min.css')).map((f) => `${dir}/${f}`) : []);

// ── Matching: does a selector reach this button (or its pseudo-element) at rest? ──
// 0 = no, 1 = perhaps (it depends on where the button is or what is in it), 2 = yes.
const REST_FALSE = /^:(hover|active|focus|focus-visible|focus-within|target|disabled|checked)$/;
const and = (list) => list.reduce((a, b) => Math.min(a, b), 2);
const or = (list) => list.reduce((a, b) => Math.max(a, b), 0);

function matchNode(node, el) {
  if (node.type === 'universal' || node.type === 'comment' || node.type === 'nesting') return 2;
  if (node.type === 'tag') return node.value === 'void-button' ? 2 : 0;
  if (node.type === 'class' || node.type === 'id') return 0; // the theme writes neither on a button
  if (node.type === 'attribute') {
    if (!(node.attribute in el.attrs)) return el.known.has(node.attribute) ? 0 : 1;
    if (!node.operator) return 2;
    if (node.operator === '=') return el.attrs[node.attribute] === node.value ? 2 : 0;
    return 1;
  }
  if (node.type === 'pseudo') {
    const name = node.value;
    if (REST_FALSE.test(name)) return 0;
    if (name === ':is' || name === ':where') return or(node.nodes.map((s) => matchSelector(s, el, null)));
    if (name === ':not') return 2 - or(node.nodes.map((s) => matchSelector(s, el, null)));
    if (name === ':has' && /:(hover|active|focus)/.test(node.toString())) return 0;
    return 1; // :has(), :last-child, :defined, :dir() …
  }
  return 1;
}

/** `pseudo` is the pseudo-element the caller asks about: '::before', '::after' or null for the button itself. */
function matchSelector(sel, el, pseudo) {
  let last = [];
  let context = 2;
  for (const n of sel.nodes) {
    if (n.type === 'combinator') {
      last = [];
      context = 1; // an ancestor or sibling: some page has it
    } else last.push(n);
  }
  const isElement = (n) => n.type === 'pseudo' && (n.value.startsWith('::') || /^:(before|after)$/.test(n.value));
  const element = last.find(isElement);
  if ((element ? element.value.replace(/^::?/, '::') : null) !== pseudo) return 0;
  return Math.min(context, and(last.filter((n) => !isElement(n)).map((n) => matchNode(n, el))));
}

/**
 * Whether a rule is about buttons, or about anything at all in a place: its subject names void-button or the
 * variant, or is a plain `*`. `tr > :first-child` or `void-split > [sticky]` could only reach a button in markup
 * nobody writes; the places a button is put in are drawn in the browser spec.
 */
function aboutButtons(sel) {
  const at = sel.nodes.findLastIndex((n) => n.type === 'combinator');
  const subject = sel.nodes.slice(at + 1).filter((n) => !(n.type === 'pseudo' && /^::?(before|after)$/.test(n.value)));
  return /void-button|\[variant/.test(subject.join('')) || (subject.length > 0 && subject.every((n) => n.type === 'universal'));
}

function specificity(sel) {
  const s = [0, 0, 0];
  const add = (o) => o.forEach((v, i) => (s[i] += v));
  const most = (list) => list.map(specificity).sort(compare).at(-1) ?? [0, 0, 0];
  for (const n of sel.nodes) {
    if (n.type === 'id') s[0]++;
    else if (n.type === 'class' || n.type === 'attribute') s[1]++;
    else if (n.type === 'tag') s[2]++;
    else if (n.type === 'pseudo') {
      if (n.value === ':where') continue;
      if ([':is', ':not', ':has'].includes(n.value)) add(most(n.nodes));
      else if (n.value.startsWith('::')) s[2]++;
      else s[1]++;
    }
  }
  return s;
}
const compare = (a, b) => a.reduce((d, v, i) => d || v - b[i], 0);

// ── Declarations ──
const SIDES = ['top', 'right', 'bottom', 'left'];
const LOGICAL = { block: ['top', 'bottom'], inline: ['left', 'right'], 'block-start': ['top'], 'block-end': ['bottom'], 'inline-start': ['left'], 'inline-end': ['right'] };
const WIDTH_OR_STYLE = /^(none|0|hidden|solid|dashed|dotted|double|inset|outset|groove|ridge|thin|medium|thick)$/;

/** A declaration as [what it paints, its value]; nothing for one that paints nothing by itself. */
function paints(prop, value) {
  if (prop === 'background') return [['fill', value]];
  if (prop === 'background-color' || prop === 'background-image') return [[prop, value]];
  if (prop === 'box-shadow' || prop === 'outline-color') return [[prop, value]];
  if (prop === 'filter' || prop === 'backdrop-filter' || prop === 'border-image') return [[prop, value]];
  let sides = null;
  let m;
  if (prop === 'border' || prop === 'border-color') sides = SIDES;
  else if ((m = /^border-(top|right|bottom|left)(-color)?$/.exec(prop))) sides = [m[1]];
  else if ((m = /^border-((?:block|inline)(?:-start|-end)?)(-color)?$/.exec(prop))) sides = LOGICAL[m[1]];
  const inkOnly = prop.endsWith('-color');
  if (prop === 'outline' || sides) {
    // The colour of a shorthand; `none`, or no colour, is an edge that is not there or takes the text colour.
    const parts = splitTop(value, ' ');
    const ink = inkOnly ? value : parts.includes('none') || value === '0' ? 'none' : (parts.filter((p) => !WIDTH_OR_STYLE.test(p)).at(-1) ?? 'currentcolor');
    return (sides ?? ['outline']).map((s) => [sides ? `border-${s}` : 'outline-color', ink]);
  }
  return [];
}

function nothing(value) {
  const v = value.trim();
  if (v === 'none' || v === '0') return true;
  try {
    const c = color(v);
    if (c) return c.alpha === 0;
    return splitTop(v, ' ').every((p) => color(p)?.alpha === 0);
  } catch {
    return false;
  }
}

/** A value with its private properties filled in. One that reads a public token is returned as it is: not a literal nothing, even when the token's fallback is. */
function privateValue(value, env, depth = 0) {
  if (/var\(\s*--void-/.test(value) || depth > 10) return value;
  const next = value.replace(/var\(\s*(--_void-[\w-]+)\s*\)/g, (all, name) => env[name] ?? all);
  return next === value ? value : privateValue(next, env, depth + 1);
}

/** Every declaration in `files` that could reach a button at rest, outside forced colours. */
function collect(files) {
  const out = [];
  const layers = [];
  files.forEach((file, sheet) => {
    let order = 0;
    postcss.parse(read(file)).walk((node) => {
      if (node.type === 'atrule' && node.name === 'layer') {
        const names = node.params.split(',').map((s) => s.trim()).filter(Boolean);
        for (const n of names) if (!layers.includes(n)) layers.push(n);
        return;
      }
      if (node.type !== 'rule') return;
      let layer = null;
      for (let p = node.parent; p && p.type !== 'root'; p = p.parent) {
        if (p.type !== 'atrule') continue;
        if (/keyframes$/i.test(p.name)) return;
        if (p.name === 'media' && /forced-colors:\s*active/.test(p.params)) return;
        if (p.name === 'layer' && layer === null) layer = p.params.trim();
      }
      const at = (order += 1);
      // A selector list that can only be about other elements is not parsed: most of the sheet.
      if (!/void-button|\*|\[/.test(node.selector)) return;
      selectorParser((root) => {
        root.each((sel) => {
          if (!aboutButtons(sel)) return;
          const decls = node.nodes.filter((d) => d.type === 'decl' && (d.prop.startsWith('--') || paints(d.prop, d.value).length));
          if (decls.length) out.push({ sel, spec: specificity(sel), layer, order: [sheet, at], decls, where: `${file}:${node.source.start.line} ${sel.toString().trim().replace(/\s+/g, ' ')}` });
        });
      }).processSync(node.selector);
    });
  });
  return { rules: out, rank: (l) => (l === null ? Infinity : layers.indexOf(l)) };
}

/** What wins among `rules` for each painted thing, as a map to { value, where }. */
function cascade(rules, rank) {
  const all = rules.flatMap((r) => r.decls.flatMap((d) => (d.prop.startsWith('--') ? [[d.prop, d.value]] : paints(d.prop, d.value)).map(([what, value]) => ({ what, value, r, important: !!d.important }))));
  const layerOf = (x) => { const l = rank(x.r.layer); return x.important ? -l : l; };
  const cmp = (a, b) => {
    if (a.important !== b.important) return a.important ? 1 : -1;
    const [la, lb] = [layerOf(a), layerOf(b)];
    return (la === lb ? 0 : la - lb) || compare(a.r.spec, b.r.spec) || compare(a.r.order, b.r.order);
  };
  const won = {};
  for (const x of all) {
    // `background` sets the colour and the image: one entry each, so a later longhand replaces its half.
    for (const what of x.what === 'fill' ? ['background-color', 'background-image'] : [x.what]) {
      if (!won[what] || cmp(x, won[what]) >= 0) won[what] = x;
    }
  }
  return won;
}

const COLORS = ['default', 'error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight', 'accent'];
const KNOWN = new Set(['variant', 'color', 'size', 'disabled', 'aria-disabled', 'icon-only', 'symbol-only', 'hidden', 'data-theme', 'data-void-theme', 'data-void-skin', 'data-shape', 'data-void-surface', 'data-void-type']);
const STATES = [{}, { size: 'sm' }, { size: 'lg' }, { disabled: '' }, { 'aria-disabled': 'true' }];
const every = (attrs) => COLORS.flatMap((c) => STATES.map((state) => ({ attrs: { ...attrs, color: c, ...state }, known: KNOWN })));
/** One icon, or a symbol: with a label, as it should be, and without one. */
const icons = [{ 'icon-only': '', 'aria-label': 'x' }, { 'icon-only': '' }, { 'symbol-only': '', 'aria-label': 'x' }, { 'symbol-only': '' }].flatMap((icon) => every({ variant: 'ghost', ...icon }));
// The attribute is reflected, so color="default" is what an upgraded button has; before that there is none.
icons.push({ attrs: { variant: 'ghost', 'icon-only': '', 'aria-label': 'x' }, known: KNOWN });
const words = [{ variant: 'ghost' }, { variant: 'ghost', 'aria-label': 'x' }].flatMap(every);
words.push({ attrs: { variant: 'ghost' }, known: KNOWN });

/** Every way a resting icon-only ghost button would draw something with these stylesheets. */
function drawn(files) {
  const { rules, rank } = collect(files);
  const problems = new Set();
  for (const el of icons) {
    for (const pseudo of [null, '::before', '::after']) {
      const sure = [];
      const perhaps = [];
      for (const r of rules) {
        const m = matchSelector(r.sel, el, pseudo);
        if (m === 2) sure.push(r);
        else if (m === 1) perhaps.push(r);
      }
      // The rules that always apply, and those plus each rule that applies somewhere.
      for (const extra of [null, ...perhaps]) {
        const won = cascade(extra ? [...sure, extra] : sure, rank);
        const env = Object.fromEntries(Object.entries(won).filter(([k]) => k.startsWith('--')).map(([k, x]) => [k, x.value]));
        for (const [what, x] of Object.entries(won)) {
          if (what.startsWith('--')) continue;
          if (!nothing(privateValue(x.value, env))) problems.add(`${pseudo ? `${pseudo} ` : ''}${what}: ${x.value}  (${x.r.where})`);
        }
      }
    }
  }
  return { problems: [...problems], rules };
}

test('the rules of a ghost button are found in the built theme', () => {
  const { rules } = drawn(['void.css']);
  assert.ok(rules.some((r) => /void-button\[variant="ghost"\]:where\(\[icon-only\]/.test(r.where)), 'no rule for void-button[variant="ghost"] in dist/void.css');
});

test('an icon-only ghost button draws nothing at rest in the theme', () => {
  assert.deepEqual(drawn(['void.css']).problems, []);
});

for (const file of [...sheets('themes'), ...sheets('skins')]) {
  test(`an icon-only ghost button draws nothing at rest with ${file}`, () => {
    assert.deepEqual(drawn(['void.css', file]).problems, []);
  });
}

/** What wins for a button where only the rules that always apply are counted, with its private properties filled in. */
function atRest(el, { rules, rank }) {
  const won = cascade(rules.filter((r) => matchSelector(r.sel, el, null) === 2), rank);
  const env = Object.fromEntries(Object.entries(won).filter(([k]) => k.startsWith('--')).map(([k, x]) => [k, x.value]));
  return Object.fromEntries(Object.entries(won).filter(([k]) => !k.startsWith('--')).map(([k, x]) => [k, privateValue(x.value, env)]));
}

test('a ghost button with a word has an edge on every side, in every colour and state, and is the outline button', () => {
  const sheet = collect(['void.css']);
  for (const el of words) {
    const ghost = atRest(el, sheet);
    for (const side of SIDES) assert.ok(!nothing(ghost[`border-${side}`]), `${side} of ${JSON.stringify(el.attrs)}`);
    assert.deepEqual(ghost, atRest({ ...el, attrs: { ...el.attrs, variant: 'outline' } }, sheet), JSON.stringify(el.attrs));
  }
});

test('no rule of the theme takes the edge from a ghost button with a word, wherever it is', () => {
  const { rules } = collect(['void.css']);
  // Its own rules are for an icon or a symbol alone; before the script runs, CSS cannot see bare text beside an icon with a label.
  const ICON = /:where\(\[icon-only\], \[symbol-only\], \[aria-label\]:not\(:defined\):has\( ?> :is\(svg, ?i\):only-child\)\)/;
  const bare = rules.filter((r) => /variant="ghost"/.test(r.where) && !ICON.test(r.where) && words.some((el) => matchSelector(r.sel, el, null) > 0));
  assert.deepEqual(bare.map((r) => r.where), []);
});
