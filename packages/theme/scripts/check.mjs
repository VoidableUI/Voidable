// Lint for the theme's architecture (mise run lint:theme). Run after build.mjs.
//
// Keeps four things from rotting:
//   1. the layer order, and that every source file is composed into the right layer;
//   2. the scoping rule: no selector reaches an element outside `void-*` markup
//      except the documented base, `:has()` is never on the root element and never
//      asks for what every button writes, and the generated reset is current;
//   3. the `!important` declarations, each of which inverts inside a layer;
//   5. the attribute scales: every component's `color` takes the same set, and the
//      theme styles every value on it.
//   4. the built output: nothing unlayered, every export target present, every
//      component stylesheet self-contained and generated, never hand-listed.
import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import * as L from './lib.mjs';

const { SRC, DIST } = L;
const errors = [];
const fail = (m) => errors.push(m);
const rel = (f) => path.relative(L.ROOT, f);

// ── 1. Layers ───────────────────────────────────────────────────────────────
const EXPECTED = ['components.void.reset', 'components.void.tokens', 'components.void.themes', 'components.void.type', 'components.void.components', 'components.void.patterns', 'components.void.skins', 'components.void.a11y'];
const statement = L.readLayersStatement();
const order = statement.replace(/^@layer\s+|;$/g, '').split(',').map((s) => s.trim());
if (order.filter((n) => n.startsWith('components.void.')).join() !== EXPECTED.join()) fail(`src/layers.css: the components.void.* layers must be ${EXPECTED.join(', ')} in that order (got ${order.filter((n) => n.startsWith('components.void.')).join(', ')})`);
const iv = order.indexOf(EXPECTED[0]);
const before = order.slice(0, iv).join();
const after = order.slice(iv + EXPECTED.length).join();
if (before !== 'theme,base') fail('src/layers.css: `theme, base` must come before the void layers, so a framework reset (Tailwind preflight) sits under the theme whichever stylesheet loads first');
if (after !== 'utilities') fail('src/layers.css: `utilities` must come after the void layers, so Tailwind utilities beat the theme');

const LAYER_OF = (file) => {
  if (/^(primitives|knobs|tokens)\.css$/.test(file)) return 'components.void.tokens';
  if (file === 'reset.css') return 'components.void.reset';
  if (file === 'type.css') return 'components.void.type';
  if (file === 'forced-colors.css') return 'components.void.a11y';
  if (file === 'pre-upgrade.css' || file === 'cross.css' || file.startsWith('components/') || file === 'touch/components.css') return 'components.void.components';
  if (/^(patterns|media|app-shell|narrow)\//.test(file) || file === 'touch/patterns.css') return 'components.void.patterns';
  return undefined;
};
const imports = L.indexImports();
const seen = new Map();
for (const { file, layer } of imports) {
  seen.set(file, (seen.get(file) ?? 0) + 1);
  if (!fs.existsSync(path.join(SRC, file))) fail(`src/core.css imports ${file}, which does not exist`);
  const want = LAYER_OF(file);
  if (file === 'layers.css') continue;
  if (!want) fail(`src/core.css imports ${file}: no layer is defined for it in scripts/check.mjs`);
  else if (layer !== want) fail(`src/core.css: ${file} must be imported with layer(${want}), not ${layer ? `layer(${layer})` : 'no layer'}`);
}
const SKIP = new Set(['index.css', 'core.css', 'layers.css', 'base.css']);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const walkCss = (d) => walk(d).filter((f) => f.endsWith('.css'));
const srcFiles = walk(SRC).filter((f) => f.endsWith('.css')).map((f) => path.relative(SRC, f));
for (const f of srcFiles) {
  if (SKIP.has(f) || /^(themes|skins|narrow-src)\//.test(f)) continue; // narrow-src holds templates; narrow/ is built from them
  const n = seen.get(f) ?? 0;
  if (n !== 1) fail(`src/${f} is imported ${n} times by src/core.css (it must be exactly once, or it is never built)`);
}
for (const f of srcFiles) {
  if (f === 'layers.css') continue;
  const text = L.stripComments(L.read(path.join(SRC, f)));
  if (/@layer\b/.test(text)) fail(`src/${f} declares @layer: the layer comes from how src/core.css imports the file`);
  if (!/^(index|core)\.css$/.test(f) && /@import\b/.test(text)) fail(`src/${f} uses @import: only src/core.css and src/index.css compose files`);
}

// ── 2. Scoping ──────────────────────────────────────────────────────────────
// A selector may name a theme element (`void-*`, `.void-*`) or an opt-in
// attribute of the theme. Everything else would restyle an application's own
// markup, so it is only allowed where the file is the documented base, or the
// rule only declares custom properties.
const OPT_IN = /\[data-(void-[a-z-]+|theme|shape|anim-speed)\b/;
const GLOBAL_OK = new Set(['base.css']);
const APP_SHELL_CLASS = /^\.(detail|info-grid|subtable|modal-actions)/;
for (const f of srcFiles) {
  if (GLOBAL_OK.has(f) || /^(themes|skins)\//.test(f) || ['layers.css', 'index.css', 'core.css'].includes(f)) continue;
  for (const { selector, text, rule } of L.selectorsOf(L.read(path.join(SRC, f)), f)) {
    if (L.tagsOfSelector(selector).size > 0 || L.classesOfSelector(selector).size > 0 || OPT_IN.test(text)) continue;
    // App-shell layout classes are opt-in by class name (unprefixed: the framework scaffolds use them).
    if (f.startsWith('app-shell/') && APP_SHELL_CLASS.test(text)) continue;
    // Custom properties on :root are the tokens themselves; they style nothing.
    const customOnly = rule.nodes.every((n) => n.type !== 'decl' || n.prop.startsWith('--'));
    if (customOnly) continue;
    fail(`src/${f}: \`${text}\` matches elements outside the theme. Scope it to a void-* element, or put it in base.css`);
  }
}
{
  // The generated reset must be current.
  const tags = [...L.allStyledTags()].sort();
  const current = L.read(path.join(SRC, 'reset.css'));
  if (!current.includes(L.resetCss(tags))) fail('src/reset.css is stale: run `mise run theme:generate` (the scoped reset lists every void-* tag the theme styles)');
}

// ── 2b. Direction ───────────────────────────────────────────────────────────
// Lightning CSS (the CSS step of Vite 8) rewrites `:dir()` as a list of languages for
// browsers older than Chrome 120, which Vite's default targets include: the direction then follows `lang`
// and `dir` does nothing. It leaves a selector inside `:nth-child(n of ...)` alone. That form matches the
// same elements, and with `:where()` inside it has the specificity of a plain `:dir()`.
const DIR_FORM = /:nth-child\(n of :where\(:dir\((?:rtl|ltr)\)\)\)/g;
{
  const packages = path.resolve(L.ROOT, '..');
  const files = fs.readdirSync(packages).map((p) => path.join(packages, p, 'src')).filter((d) => fs.existsSync(d))
    .flatMap((d) => fs.readdirSync(d, { recursive: true }).filter((f) => f.endsWith('.css')).map((f) => path.join(d, f)));
  for (const f of files) {
    postcss.parse(L.read(f), { from: f }).walkRules((rule) => {
      if (/:dir\(/i.test(rule.selector.replace(DIR_FORM, ''))) fail(`${rel(f)}:${rule.source.start.line}: write \`:nth-child(n of :where(:dir(rtl)))\` instead of \`:dir(rtl)\` (ltr alike): a Vite build turns a bare :dir() into a list of languages`);
    });
  }
}

// ── 2c. Ligatures ───────────────────────────────────────────────────────────
// One setting of the page, --void-ligatures (primitives.css). A `font` shorthand resets the property,
// so after one (other than `font: inherit`) the rule has to read the token again.
{
  const packages = path.resolve(L.ROOT, '..');
  const files = [SRC, path.join(packages, 'a2ui', 'src'), path.join(packages, 'mermaid', 'src')].flatMap((d) => walkCss(d));
  for (const f of files) {
    postcss.parse(L.read(f), { from: f }).walkDecls((d) => {
      const at = `${rel(f)}:${d.source.start.line}`;
      if (d.prop === 'font-variant-ligatures' && !['inherit', 'var(--void-ligatures)'].includes(d.value)) fail(`${at}: font-variant-ligatures is var(--void-ligatures) or inherit, so that data-void-ligatures on <html> reaches it`);
      if (d.prop === 'font-variant') fail(`${at}: \`font-variant\` resets the ligatures: write the longhand you need`);
      if (d.prop === 'font' && d.value !== 'inherit') {
        const after = d.parent.nodes.slice(d.parent.index(d) + 1);
        if (!after.some((n) => n.type === 'decl' && n.prop === 'font-variant-ligatures')) fail(`${at}: \`font\` resets the ligatures: add \`font-variant-ligatures: var(--void-ligatures)\` after it`);
      }
    });
  }
}

// ── 2d. :has() on the root element ──────────────────────────────────────────
// With `:root:has(...)` in a stylesheet Chromium restyles the root element, which holds every token, after each
// insertion anywhere in the document, whether anything matches or not: 0.29 ms instead of 0.007 ms for one insertion,
// and more on a longer page. A child combinator in the argument does not help. `html` and `body` are the same case.
for (const f of srcFiles) {
  for (const { selector, text, line } of L.selectorsOf(L.read(path.join(SRC, f)), f)) {
    if (L.asksRootForDescendants(selector)) fail(`src/${f}:${line} \`${text}\` puts :has() on the root element or the body: Chromium then restyles it after every insertion anywhere in the page, in every application. Put :has() on the nearest void-* element, or let the application write an attribute on the root element`);
  }
}

// ── 2e. The state of a button in :has() ─────────────────────────────────────
// Every button writes `icon-only` or `symbol-only` once it is in the page. With either in a `:has()` WebKit checks the
// whole document again at each write, wherever the button is: 700 icon buttons in a list took 2 to 4 s, and 0.1 s without.
{
  const packages = path.resolve(L.ROOT, '..');
  const files = fs.readdirSync(packages).map((p) => path.join(packages, p, 'src')).filter((d) => fs.existsSync(d)).flatMap(walkCss);
  for (const f of files) {
    for (const { selector, text, line } of L.selectorsOf(L.read(f), f)) {
      if (L.asksForButtonState(selector)) fail(`${rel(f)}:${line} \`${text}\` asks for icon-only or symbol-only inside :has(): WebKit then checks the whole document again for every button on the page that writes it. Ask for data-void-wordless, which a button writes only in the places listed in BARS (ui/src/components/button.ts), and add the place there`);
    }
  }
}

// ── 3. !important ───────────────────────────────────────────────────────────
// Inside a layer, `!important` inverts: an earlier layer's important beats a
// later layer's, and any layered important beats an application's unlayered
// important. So each one has to be a deliberate invariant, never a convenience.
const IMPORTANT_OK = new Map([
  ['tokens.css|--void-anim-scale', 'the OS reduced-motion preference wins over every knob, however it was set'],
  ['reset.css|outline', 'forced colours: a real focus outline wins over every `outline: none`'],
  ['reset.css|display', 'the hidden attribute hides: it wins over every display rule a component or pattern sets'],
  ['components/progress.css|width', 'beats the inline width the component writes (indeterminate and reduced motion)'],
  ['components/gauge.css|stroke-width', 'beats the stroke-width the component sets on its SVG paths'],
  ['components/table.css|mask-image', 'beats the scroll fade the component sets inline while focused'],
  ['cross.css|font-size', "an application's button { font: inherit } must not show the character of a close button beside its drawn x"],
  ['components/overlay.css|translate', 'reduced motion beats the transform the component sets inline'],
  ['components/overlay.css|scale', 'reduced motion beats the transform the component sets inline'],
  ['patterns/shell.css|display', 'data-void-hide is a utility: it must win over any display rule'],
  ['narrow-src/shell.css|display', 'data-void-hide is a utility: it must win over any display rule (template)'],
  ['narrow/shell.css|display', 'data-void-hide is a utility: it must win over any display rule (generated from narrow-src)'],
]);
for (const f of srcFiles) {
  postcss.parse(L.read(path.join(SRC, f)), { from: f }).walkDecls((d) => {
    if (d.important && !IMPORTANT_OK.has(`${f}|${d.prop}`)) fail(`src/${f}:${d.source.start.line} \`${d.prop}: … !important\` is not in the allowlist in scripts/check.mjs. Inside a layer it beats an application's own !important; do not add one without a reason`);
  });
}

// ── 4. Built output ─────────────────────────────────────────────────────────
if (!fs.existsSync(path.join(DIST, 'void.css'))) fail('dist/ is missing: run the theme build first');
else {
  const dist = walk(DIST).filter((f) => f.endsWith('.css') && !f.endsWith('.min.css'));
  // The minifier folds `animation-timeline` into the `animation` shorthand, which
  // browsers do not read: the whole declaration is dropped and the animation never
  // runs. Sources write the timeline through var() to stop that; this proves it held.
  for (const f of walk(DIST).filter((x) => x.endsWith('.css'))) {
    const folded = /animation:[^;}]*\b(?:scroll|view)\(/.exec(L.read(f));
    if (folded) fail(`${path.relative(DIST, f)}: a scroll timeline was folded into the animation shorthand (\`${folded[0].slice(0, 80)}\`), which browsers reject. Write it as \`animation-timeline: var(--_void-timeline, scroll(...))\` in the source`);
  }
  for (const f of dist) {
    const root = postcss.parse(L.read(f), { from: f });
    for (const node of root.nodes) {
      if (node.type === 'comment') continue;
      const ok = node.type === 'atrule' && (node.name === 'layer' || node.name === 'property' || node.name === 'keyframes');
      if (!ok) fail(`${rel(f)}:${node.source?.start.line}: unlayered ${node.type === 'rule' ? `rule \`${node.selector}\`` : `@${node.name}`} (everything the theme ships is in a layer)`);
    }
    const first = root.nodes.find((n) => n.type === 'atrule');
    const norm = (x) => x.replace(/\s+/g, ' ').replace(/;$/, '').replace(/, /g, ',');
    if (!first || first.name !== 'layer' || norm(first.toString()) !== norm(statement)) fail(`${rel(f)}: must open with the layer order statement`);
    if (/@import\b/.test(L.read(f))) fail(`${rel(f)} contains @import: a published stylesheet must be a single file`);
  }

  const exp = JSON.parse(L.read(path.join(DIST, 'exports.json')));
  const names = L.componentNames().filter((n) => !L.SHARED.has(n));
  const built = fs.readdirSync(path.join(DIST, 'components')).filter((f) => f.endsWith('.css') && !f.endsWith('.min.css')).map((f) => f.replace(/\.css$/, ''));
  for (const n of names) if (!built.includes(n)) fail(`no dist/components/${n}.css for src/components/${n}.css`);
  for (const n of built) if (!names.includes(n)) fail(`dist/components/${n}.css has no source`);
  for (const n of names) {
    for (const suffix of ['.css', '.min.css']) if (!fs.existsSync(path.join(DIST, 'components', n + suffix))) fail(`dist/components/${n}${suffix} is missing`);
    // Self-contained: the stylesheet of a component and of what it renders.
    const own = exp.components[n];
    if (!own) fail(`dist/exports.json has no entry for component ${n}`);
  }

  // Every registered tag has a stylesheet, or is listed as intentionally unstyled.
  const NO_STYLE = new Set(['void-error-fallback']);
  const styled = new Set();
  for (const f of srcFiles) for (const t of L.tagsOfCss(L.read(path.join(SRC, f)), f)) styled.add(t);
  for (const [tag, mod] of L.registeredTags()) if (!styled.has(tag) && !NO_STYLE.has(tag)) fail(`<${tag}> (components/${mod}.ts) is registered but nothing in the theme styles it`);

  // package.json exports resolve to files the build produces.
  const pkg = JSON.parse(L.read(path.join(L.ROOT, 'package.json')));
  for (const [key, target] of Object.entries(pkg.exports)) {
    const t = typeof target === 'string' ? target : target.default;
    if (t.includes('*')) {
      const dir = path.dirname(path.join(L.ROOT, t));
      if (!fs.existsSync(dir)) fail(`package.json exports["${key}"] -> ${t}: directory does not exist`);
    } else if (!fs.existsSync(path.join(L.ROOT, t))) fail(`package.json exports["${key}"] -> ${t}: file does not exist`);
  }
  for (const key of ['./components/*', './patterns/*', './themes/*', './skins/*']) if (!pkg.exports[key]) fail(`package.json exports["${key}"] is missing`);
  if (!pkg.files?.includes('dist') || !pkg.files?.includes('src')) fail('package.json "files" must include both dist (the built stylesheets) and src (the sources)');
  if (fs.existsSync(path.join(DIST, 'void.min.css.map'))) fail('dist/void.min.css.map exists: the packaging lint rejects source maps');
}

// ── 5. Attribute scales ─────────────────────────────────────────────────────
{
  const UI = path.join(L.ROOT, '..', 'ui', 'src', 'components');
  const COLORS = ['default', 'error', 'warning', 'caution', 'success', 'info', 'notice', 'highlight'];
  // Colours that only some components take, on top of those: an outline button in the accent of the theme, a tag's colour
  // picked from its text, and its grey.
  const ALSO = { button: ['accent'], tag: ['auto', 'neutral'] };
  const SIZES = ['sm', 'md', 'lg'];
  // Delegates: the group hands its colour to the toggles it contains.
  const DELEGATES = new Set(['toggle-group']);
  const union = (src, attr) => {
    const m = new RegExp(`@property\\([^)]*\\)\\s*${attr}:\\s*((?:'[a-z-]+'\\s*\\|?\\s*)+)`).exec(src);
    return m ? [...m[1].matchAll(/'([a-z-]+)'/g)].map((x) => x[1]) : null;
  };
  for (const f of fs.readdirSync(UI).filter((x) => x.endsWith('.ts'))) {
    const name = f.replace(/\.ts$/, '');
    const src = fs.readFileSync(path.join(UI, f), 'utf8');
    const colors = union(src, 'color');
    if (colors) {
      const expected = [...COLORS, ...(ALSO[name] ?? [])];
      const missing = expected.filter((c) => !colors.includes(c));
      const extra = colors.filter((c) => !expected.includes(c));
      if (missing.length || extra.length) fail(`ui/src/components/${f}: color must be exactly ${expected.join(' | ')} (missing: ${missing.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'})`);
      const cssFile = path.join(SRC, 'components', `${name}.css`);
      if (!DELEGATES.has(name) && fs.existsSync(cssFile)) {
        // With the shared stylesheets of the code it is built on: the date picker and the time picker have one field.
        const shared = [...L.SHARED].filter((n) => src.includes(`'../${n}.js'`)).map((n) => path.join(SRC, 'components', `${n}.css`));
        const css = [cssFile, ...shared].map((file) => fs.readFileSync(file, 'utf8')).join('\n');
        for (const c of expected.filter((x) => x !== 'default')) {
          if (!new RegExp(`\\[(color|data-color)=["']?${c}["']?\\]`).test(css)) fail(`src/components/${name}.css does not style color="${c}", which <void-${name}> accepts`);
        }
      }
    }
    const sizes = union(src, 'size');
    if (sizes && sizes.join() !== SIZES.join()) fail(`ui/src/components/${f}: size must be exactly ${SIZES.join(' | ')}, found ${sizes.join(' | ')}`);
  }
}

if (errors.length) {
  console.error(errors.map((e) => `ERROR: ${e}`).join('\n'));
  process.exit(1);
}
console.log('Theme lint passed: layers in order, every file in its layer, nothing global outside the base, important uses justified, built output layered and complete');
