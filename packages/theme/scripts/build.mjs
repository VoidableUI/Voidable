// Builds @voidable/theme's published stylesheets from src/.
//
//   node scripts/build.mjs                    everything: src/reset.css, then dist/
//   node scripts/build.mjs --generated-only   only the generated source file (src/reset.css)
//
// dist/ holds, each as `x.css` (readable) and `x.min.css`:
//   void            everything: tokens, base, every component, pattern and chart
//   core            the same without the optional base (html and body)
//   tokens          layer order, primitives, knobs, derived tokens, surfaces, type roles
//   base            the optional html/body defaults
//   primitives, knobs, type, reset, layers   single parts
//   components/<name>   one component, with what it needs to render on its own
//   patterns/<name>     one group of CSS-only elements
//   themes/<name>       one demonstration theme, in its layer
//   fonts               optional: Inter and JetBrains Mono; its files are in fonts/ (build/fonts.js)
//   skins/<name>        one skin (data-void-skin), in the layer above the patterns: the
//                       source's one rule, written out for every scope (build/skins.js)
// plus exports.json. No source map: the bundle is flattened from many files and the
// packaging lint rejects maps (they would point at sources the package does not publish
// under those names); the unminified file is the readable form.
import fs from 'node:fs';
import path from 'node:path';
import { bundleAsync } from 'lightningcss';
import * as L from './lib.mjs';
import { readSkin, scopes, skinCss } from '../build/skins.js';
import { readFonts, stackCss } from '../build/fonts.js';
import { writeNarrow } from './narrow.mjs';
import { touchRules, writeTouch } from './touch.mjs';

const { SRC, DIST } = L;
const generatedOnly = process.argv.includes('--generated-only');

// ── The one generated source file ───────────────────────────────────────────
// Focused elements whose ring is drawn by another box: a part, the host or a
// pseudo-element. forced-colors.css puts those rings in Highlight.
const RING_ELSEWHERE = [
  'void-checkbox', 'void-radio', 'void-switch', 'void-tree-item',
  'void-button > :is(a, button)', 'a.void-file-chip-name',
  ':is(void-card-title, void-row-text) :is(a[href], button)', 'void-link-preview-title a[href]', 'void-mention > :is(a[href], button)',
  // The link or button that opens a list row with actions: the row draws it.
  'void-list-item:has(> void-list-item-action) > :is(a[href], button:not([aria-label]))',
  'void-list-item:has(> void-list-item-action) > span :is(a[href], button:not([aria-label]))',
];
const FOCUS_RING = (tags) => {
  const roots = `:is(${L.resetRoots(tags).join(', ')})`;
  return `
/* Forced colours: many components replace the outline with a shadow or a
   border colour for focus, and forced colours drop shadows. Restore a real
   outline on every theme element; it wins over every \`outline: none\`.
   Left out are the elements whose ring another box draws (the box of a
   checkbox, the row of a tree item): they would have two. */
@media (forced-colors: active) {
  :where(${roots}, ${roots} *):not(:where(${RING_ELSEWHERE.join(', ')})):focus-visible {
    outline: var(--void-focus-ring-width, 2px) solid Highlight !important;
    outline-offset: var(--void-focus-ring-offset, 2px);
  }
}
`;
};

writeNarrow(SRC);
writeTouch(SRC);
const allTags = [...L.allStyledTags()].sort();
const resetSource = L.RESET_HEADER + L.resetCss(allTags) + FOCUS_RING(allTags);
L.writeSource(path.join(SRC, 'reset.css'), resetSource);
if (generatedOnly) process.exit(0);

// ── Analysis ────────────────────────────────────────────────────────────────
const statement = L.readLayersStatement();
const components = L.componentNames();
const ownerOfTag = L.makeOwnerOfTag(components);
const ownerOfClass = L.makeOwnerOfClass(components);

const upgrade = L.splitByComponent(L.read(path.join(SRC, 'pre-upgrade.css')), 'pre-upgrade.css', ownerOfTag, ownerOfClass);
const forced = L.splitByComponent(L.read(path.join(SRC, 'forced-colors.css')), 'forced-colors.css', ownerOfTag, ownerOfClass);
const cross = L.splitByComponent(L.read(path.join(SRC, 'cross.css')), 'cross.css', ownerOfTag, ownerOfClass);
const problems = [...upgrade.unmapped, ...forced.unmapped, ...cross.unmapped];
if (upgrade.globals.length || forced.globals.length || cross.globals.length) {
  for (const g of [...upgrade.globals, ...forced.globals, ...cross.globals]) problems.push(`global selector in a split file: ${g.selectors.join(', ')}`);
}
if (problems.length) {
  console.error(`The theme build cannot place these selectors in a component:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

// ── Bundling (lightningcss, with in-memory entries) ─────────────────────────
const virtual = new Map();
const abs = (rel) => path.join(SRC, rel);
// A path written into CSS source: backslashes would be read as escapes (`\a` is a newline), so use slashes.
const cssPath = (file) => file.split(path.sep).join('/');
const resolver = {
  read: (file) => (virtual.has(file) ? virtual.get(file) : fs.readFileSync(file, 'utf8')),
  resolve: (specifier, from) => (specifier.startsWith('virtual:') || path.isAbsolute(specifier) ? specifier : path.resolve(path.dirname(from), specifier)),
};

/**
 * Lightningcss splits the leading layer statement into pieces it leaves
 * around the output. Put the canonical statement first and drop the rest;
 * every layer is still declared, in order, by the first.
 */
const compact = (s) => s.replace(/\s+/g, ' ').replace(/, /g, ',').replace(/\s*;$/, ';');
const withStatement = (css, minify) => {
  const body = css.replace(/@layer\s[\w.,\s-]+;\s*/g, '').replace(/^\s+/, '');
  return minify ? `${compact(statement)}${body}` : `${statement}\n\n${body}`;
};

async function bundle(name, entry, { minify, sourceMap = false }) {
  const filename = `virtual:${name}`;
  virtual.set(filename, entry);
  const r = await bundleAsync({ filename, minify, sourceMap, projectRoot: DIST, resolver });
  let css = r.code.toString();
  css = withStatement(css, minify);
  return { css, map: r.map ? r.map.toString() : null };
}

const sizes = [];
async function emit(rel, entry, { map = false } = {}) {
  const plain = await bundle(rel, entry, { minify: false });
  const min = await bundle(rel, entry, { minify: true, sourceMap: map });
  const out = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(`${out}.css`, plain.css);
  let minCss = min.css;
  if (map && min.map) {
    minCss += `\n/*# sourceMappingURL=${path.basename(rel)}.min.css.map */\n`;
    fs.writeFileSync(`${out}.min.css.map`, min.map);
  }
  fs.writeFileSync(`${out}.min.css`, minCss);
  sizes.push({ file: rel, bytes: Buffer.byteLength(plain.css), min: Buffer.byteLength(minCss) });
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

const imp = (rel, layer) => `@import '${cssPath(abs(rel))}'${layer ? ` layer(${layer})` : ''};`;
const impVirtual = (name, content, layer) => {
  virtual.set(`virtual:${name}`, content);
  return `@import 'virtual:${name}' layer(${layer});`;
};
const wrapReset = (tags) => L.resetCss([...tags].sort());

// layers, primitives, knobs, type, base, reset
await emit('layers', statement);
await emit('primitives', `${statement}\n${imp('primitives.css', 'components.void.tokens')}`);
await emit('knobs', `${statement}\n${imp('knobs.css', 'components.void.tokens')}`);
await emit('type', `${statement}\n${imp('type.css', 'components.void.type')}`);
await emit('base', `${statement}\n${imp('base.css', 'components.void.reset')}`);
await emit('reset', `${statement}\n${imp('reset.css', 'components.void.reset')}`);

// tokens: everything a component's rules read
await emit(
  'tokens',
  [statement, imp('primitives.css', 'components.void.tokens'), imp('knobs.css', 'components.void.tokens'), imp('tokens.css', 'components.void.tokens'), imp('media/surface.css', 'components.void.patterns'), imp('type.css', 'components.void.type')].join('\n'),
);

// core and void
await emit('core', `@import '${cssPath(abs('core.css'))}';`);
await emit('void', `@import '${cssPath(abs('core.css'))}';\n${imp('base.css', 'components.void.reset')}`);

// per component
const exportsJson = { layers: L.voidLayers(), components: {}, patterns: {}, themes: [], skins: [] };
const tagsOfFile = (rel) => L.tagsOfCss(L.read(abs(rel)), rel);
for (const name of components) {
  if (L.SHARED.has(name)) continue;
  const chain = L.closure(name, ownerOfTag);
  const files = chain.map((n) => `components/${n}.css`);
  const tags = new Set();
  for (const f of files) for (const t of tagsOfFile(f)) tags.add(t);
  const upg = chain.map((n) => upgrade.byComponent.get(n) ?? '').join('');
  const fc = chain.map((n) => forced.byComponent.get(n) ?? '').join('');
  const x = chain.map((n) => cross.byComponent.get(n) ?? '').join('');
  const parts = [statement, impVirtual(`reset-${name}`, wrapReset(tags), 'components.void.reset'), ...files.map((f) => imp(f, 'components.void.components'))];
  if (x) parts.push(impVirtual(`cross-${name}`, x, 'components.void.components'));
  // A component whose layout changes at the narrow breakpoint brings those rules along.
  for (const n of chain) if (fs.existsSync(abs(`narrow/${n}.css`))) parts.push(imp(`narrow/${n}.css`, 'components.void.patterns'));
  // And the tap areas a person can switch on without a touch screen.
  const touch = chain.map((n) => touchRules(L.read(abs(`components/${n}.css`)), `components/${n}.css`)).join('');
  if (touch) parts.push(impVirtual(`touch-${name}`, touch, 'components.void.components'));
  if (upg) parts.push(impVirtual(`upgrade-${name}`, upg, 'components.void.components'));
  if (fc) parts.push(impVirtual(`forced-${name}`, fc, 'components.void.a11y'));
  await emit(`components/${name}`, parts.join('\n'));
  exportsJson.components[name] = { requires: chain.filter((n) => n !== name), tags: [...tags].sort() };
}

// per pattern group
const patternGroups = {
  shell: ['patterns/shell.css', 'narrow/shell.css'],
  page: ['patterns/page.css', 'narrow/page.css'],
  data: ['patterns/data.css', 'narrow/data.css'],
  media: ['media/media.css', 'narrow/media.css'],
  'app-shell': L.listCss('app-shell'),
};
for (const f of L.listCss('patterns')) {
  const n = path.basename(f, '.css');
  if (!patternGroups[n]) patternGroups[n] = [f];
}
for (const [name, files] of Object.entries(patternGroups)) {
  if (!files.length) continue;
  const tags = new Set();
  for (const f of files) for (const t of tagsOfFile(f)) tags.add(t);
  const parts = [statement];
  if (tags.size) parts.push(impVirtual(`reset-pattern-${name}`, wrapReset(tags), 'components.void.reset'));
  for (const f of files) parts.push(imp(f, 'components.void.patterns'));
  const touch = files.filter((f) => f.startsWith('patterns/')).map((f) => touchRules(L.read(abs(f)), f)).join('');
  if (touch) parts.push(impVirtual(`touch-pattern-${name}`, touch, 'components.void.patterns'));
  await emit(`patterns/${name}`, parts.join('\n'));
  exportsJson.patterns[name] = { tags: [...tags].sort() };
}

// themes
for (const f of L.listCss('themes')) {
  const n = path.basename(f, '.css');
  await emit(`themes/${n}`, `${statement}\n${imp(f, 'components.void.themes')}`);
  exportsJson.themes.push(n);
}

// skins
const scope = scopes(L.read(abs('tokens.css')));
for (const f of L.listCss('skins')) {
  const n = path.basename(f, '.css');
  // A skin's source is one rule of token assignments; what ships declares it on every scope.
  let skin;
  try {
    skin = readSkin(L.read(abs(f)), n);
  } catch (e) {
    console.error(`src/${f}: ${e.message}`);
    process.exit(1);
  }
  const header = /^\s*\/\*[\s\S]*?\*\//.exec(L.read(abs(f)))?.[0] ?? '';
  await emit(`skins/${n}`, `${statement}\n${impVirtual(`skin-${n}`, `${header}\n${skinCss(skin, scope)}`, 'components.void.skins')}`);
  exportsJson.skins.push(n);
}

// fonts: the typefaces the stacks name, for applications that import them
const fonts = readFonts();
const stacks = stackCss(L.read(abs('knobs.css')), Object.fromEntries(L.listCss('themes').map((f) => [path.basename(f, '.css'), L.read(abs(f))])));
await emit('fonts', [
  statement,
  impVirtual('font-faces', `${fonts.css}\n${stacks.tokens}`, 'components.void.tokens'),
  impVirtual('font-stacks', stacks.themes, 'components.void.themes'),
].join('\n'));
fs.mkdirSync(path.join(DIST, 'fonts'));
for (const f of fonts.files) fs.copyFileSync(f.from, path.join(DIST, 'fonts', f.name));

fs.writeFileSync(path.join(DIST, 'exports.json'), `${JSON.stringify(exportsJson, null, 2)}\n`);
const full = sizes.find((s) => s.file === 'void');
console.log(`@voidable/theme: ${sizes.length} stylesheets built. void.css ${(full.bytes / 1024).toFixed(1)} KB, void.min.css ${(full.min / 1024).toFixed(1)} KB`);
