// Lint for the styles of the docs site (mise run lint:docs-styles).
//
// The docs show every component, so the stylesheets `customCss` names in
// astro.config.mjs must load every stylesheet the theme ships for one, each
// into a cascade layer: an example that lacks its CSS still renders, unstyled,
// and nothing else reports it. Follows the @imports from there and compares
// what they reach with what is in packages/theme/src.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SRC, listCss, read, stripComments } from '../../packages/theme/scripts/lib.mjs';

const DOCS = path.resolve(fileURLToPath(import.meta.url), '../..');
const ROOT = path.dirname(DOCS);
const rel = (f) => path.relative(ROOT, f);
const errors = [];

const customCss = /customCss:\s*\[([^\]]*)\]/.exec(read(path.join(DOCS, 'astro.config.mjs')))?.[1];
const entries = [...(customCss ?? '').matchAll(/'([^']+)'/g)].map((m) => path.resolve(DOCS, m[1]));
if (entries.length === 0) errors.push('docs/astro.config.mjs: no customCss list found');

/** Files reached, with whether an import on the way there put them in a layer. */
const reached = new Map();
const visit = (file, layered) => {
  if (reached.get(file) === true || reached.get(file) === layered) return;
  if (!fs.existsSync(file)) return void errors.push(`${rel(file)} does not exist`);
  reached.set(file, layered);
  for (const m of stripComments(read(file)).matchAll(/@import\s+(?:url\(\s*)?['"]([^'"]+)['"]\s*\)?([^;]*);/g)) {
    if (m[1].startsWith('.')) visit(path.resolve(path.dirname(file), m[1]), layered || /\blayer\b/.test(m[2]));
  }
};
for (const f of entries) visit(f, false);

const DIRS = ['components', 'patterns', 'media', 'narrow', 'touch', 'app-shell', 'themes', 'skins'];
const wanted = DIRS.flatMap(listCss);
for (const f of wanted) {
  const layered = reached.get(path.join(SRC, f));
  if (layered === undefined) errors.push(`packages/theme/src/${f} is not loaded by the docs: what it styles is unstyled there. Import it from docs/src/styles/voidable-docs.css (components and patterns come with the theme's core.css)`);
  else if (!layered) errors.push(`packages/theme/src/${f} is loaded by the docs outside a cascade layer, where it beats every layered rule of the theme`);
}

// Starlight's layers have to be named before the theme's, by the first thing in the head: whichever stylesheet the
// bundler puts first would otherwise decide, and Starlight's `* { margin: 0 }` beats the components.
const head = /<style is:inline>\s*@layer starlight, theme, base, components, utilities;\s*<\/style>\s*<Default>/;
if (!head.test(read(path.join(DOCS, 'src/components/Head.astro')))) errors.push('docs/src/components/Head.astro must declare `@layer starlight, theme, base, components, utilities;` in an inline <style> before <Default>');

if (errors.length > 0) {
  for (const e of errors) console.error(`ERROR: ${e}`);
  process.exit(1);
}
console.log(`Docs style lint passed: all ${wanted.length} theme stylesheets are loaded, each in a layer over Starlight's`);
