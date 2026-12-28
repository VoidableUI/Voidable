// The component tokens of the add-on packages: opt-in packages with a
// stylesheet of their own (packages/*/src/**/*.css), which @voidable/theme's
// component-tokens.json does not hold. Read from the `@tokens` comments by the
// same rules as the theme's, so an add-on needs no entry in any list.
//
// Run directly, it prints them as JSON in the shape of component-tokens.json's
// `components`, for the `voidable` tool (tools/voidable, `mise run
// build:manifest` embeds the output). lint:component-tokens reports `problems`.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { byComponent, readComponentTokens } from '../build/component-tokens.js';
import { componentTokensOf, load } from './export-tokens.mjs';
import * as L from './lib.mjs';

const PACKAGES = path.resolve(L.ROOT, '..');

const cssUnder = (dir) =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? cssUnder(path.join(dir, e.name)) : e.name.endsWith('.css') ? [path.join(dir, e.name)] : [])).sort()
    : [];

/** The stylesheets of each add-on, as [{ name, files: [{ file, css }] }]; `file` is relative to `packages`. */
export function addonStylesheets(packages = PACKAGES) {
  return fs
    .readdirSync(packages)
    .sort()
    .filter((dir) => path.join(packages, dir) !== L.ROOT)
    .map((name) => ({ name, files: cssUnder(path.join(packages, name, 'src')).map((f) => ({ file: path.relative(packages, f), css: L.read(f) })) }))
    .filter((p) => p.files.length);
}

/** Read the add-ons' tokens: { tokens, problems }, as readComponentTokens returns them. */
export function readAddonTokens(addons = addonStylesheets(), themeTokens = load().componentTokens) {
  const themeOwners = new Set(L.tokenOwners());
  const themeNames = new Set(themeTokens.map((t) => t.name));
  const defined = [...L.declaredTokens(), ...themeNames];
  const runtime = [...L.runtimeProperties()];
  const tokens = [];
  const problems = [];
  const seen = new Map();
  for (const { files } of addons) {
    // A token belongs to an element the add-on styles and the theme does not.
    const owners = [...new Set(files.flatMap(({ file, css }) => [...L.tagsOfCss(css, file)]))].map((t) => t.replace(/^void-/, '')).filter((o) => !themeOwners.has(o));
    const read = readComponentTokens(files, { owners, runtime, defined });
    problems.push(...read.problems);
    for (const t of read.tokens) {
      const other = themeNames.has(t.name) ? '@voidable/theme' : seen.get(t.component);
      if (other && other !== files) problems.push(`${t.file}: ${t.name}: <${t.owner}> already has tokens in ${typeof other === 'string' ? other : other[0].file}`);
      seen.set(t.component, files);
      tokens.push(t);
    }
  }
  return { tokens, problems };
}

/** The add-ons' tokens grouped by component, as component-tokens.json has the theme's; throws on a problem. */
export function addonTokensData() {
  const { tokens, problems } = readAddonTokens();
  if (problems.length) throw new Error(`component tokens of the add-on packages:\n  ${problems.join('\n  ')}`);
  return { components: componentTokensOf(byComponent(tokens)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.stdout.write(`${JSON.stringify(addonTokensData(), null, 2)}\n`);
