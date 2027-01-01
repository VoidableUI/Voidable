// SPDX-License-Identifier: MIT
//
// Which software of others a built site holds. Three sources, none of them typed by hand where a file can tell:
//
//   - the modules the bundler put in a chunk (tmp/licenses/<site>.json, written by vite.mjs during the build);
//   - the packages prebuilt into those modules, or into files that are copied as they are (Storybook's manager,
//     Pagefind): the bundler that made them left their names in the code, but not their versions or licences.
//     prebuilt.json holds those texts; `mise run licenses:update` collects them;
//   - EXTRA: what reaches the pages without either.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { licenceFiles, packageOf, packagesNamedIn, sourceUrl } from './lib.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PREBUILT = join(ROOT, 'scripts/licenses/prebuilt.json');

export const SITES = {
  docs: {
    title: 'the documentation site of Voidable',
    dist: 'docs/dist',
    copied: ['pagefind'],
    // Installed packages that write into the pages at build time: the icons, the code frames and their script, the search.
    extra: [['docs', '@tabler/icons'], ['docs', '@astrojs/starlight', 'astro-expressive-code'], ['docs', '@astrojs/starlight', 'pagefind']],
    pagefind: true,
  },
  storybook: {
    title: 'the Storybook of Voidable',
    dist: 'storybook-static',
    copied: ['sb-manager', 'sb-addons', 'sb-preview'],
    extra: [],
    // The typeface of Storybook's own interface (sb-common-assets).
    prebuilt: ['font:nunito-sans'],
  },
};

/** The directory of a package, found from a workspace directory through the packages between: pnpm shows a package only its own dependencies. */
export function installed([from, ...names]) {
  let dir = join(ROOT, from);
  for (const name of names) {
    const base = createRequire(join(dir, 'package.json')).resolve.paths(name).map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')));
    if (!base) throw new Error(`${name} is not installed for ${from}`);
    dir = createRequire(join(base, 'package.json')).resolve('./package.json').replace(/\/package\.json$/, '');
  }
  return dir;
}

/** Our own packages are under the licence of this repository; what they hold of others is in these files. */
function ownNotices(dir) {
  const files = ['THIRD-PARTY.txt', 'dist/THIRD-PARTY.txt'];
  if (existsSync(join(dir, 'dist/fonts'))) files.push(...readdirSync(join(dir, 'dist/fonts')).filter((f) => f.startsWith('LICENSE')).map((f) => `dist/fonts/${f}`));
  return files.map((f) => join(dir, f)).filter((f) => existsSync(f)).map((f) => readFileSync(f, 'utf8'));
}

/**
 * The software in a built site: `entries` with their licence texts, and `wanted`: every name that needs a text in
 * prebuilt.json, with the package it was found in. `missing` are the wanted names prebuilt.json does not hold.
 */
export function collect(site, prebuilt) {
  const { dist, copied, extra, pagefind, prebuilt: fixed = [] } = SITES[site];
  const record = join(ROOT, 'tmp/licenses', `${site}.json`);
  for (const path of [record, join(ROOT, dist)]) if (!existsSync(path)) throw new Error(`${path} is missing: build the ${site} site first`);

  const entries = new Map();
  const wanted = new Map(fixed.map((name) => [name, null]));
  const want = (name, host) => wanted.has(name) || wanted.set(name, { name: host.pkg.name, version: host.pkg.version });
  const add = (found) => {
    const { dir, pkg } = found;
    if (entries.has(dir)) return;
    const { licensed, texts } = licenceFiles(dir);
    if (!licensed) want(pkg.name, found);
    entries.set(dir, { name: pkg.name, version: pkg.version, licence: typeof pkg.license === 'string' ? pkg.license.replace(/^\((.*)\)$/, '$1') : '', url: sourceUrl(pkg), texts: licensed ? texts : [...texts, ...(prebuilt.packages[pkg.name]?.texts ?? []).map((id) => prebuilt.texts[id])] });
  };
  const scan = (file, host) => {
    for (const name of packagesNamedIn(readFileSync(file, 'utf8'))) if (name !== host.pkg.name) want(name, host);
  };

  for (const file of JSON.parse(readFileSync(record, 'utf8'))) {
    if (!existsSync(file)) continue; // a script block of a page: our own
    const found = packageOf(file);
    if (!found) continue;
    if (file.includes('/node_modules/')) {
      add(found);
      if (/\.[cm]?js$/.test(file)) scan(file, found);
    } else if (!entries.has(found.dir)) {
      const texts = ownNotices(found.dir);
      if (texts.length) entries.set(found.dir, { name: `${found.pkg.name} (the work of others in it)`, url: sourceUrl(found.pkg), texts });
    }
  }
  for (const path of extra) {
    const dir = installed(path);
    add({ dir, pkg: JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) });
  }
  const maker = pagefind ? installed(['docs', '@astrojs/starlight', 'pagefind']) : installed(['packages/storybook', 'storybook']);
  const makerPkg = JSON.parse(readFileSync(join(maker, 'package.json'), 'utf8'));
  for (const dir of copied) {
    if (!existsSync(join(ROOT, dist, dir))) continue;
    for (const file of readdirSync(join(ROOT, dist, dir), { recursive: true })) if (file.endsWith('.js')) scan(join(ROOT, dist, dir, file), { pkg: makerPkg });
  }
  if (pagefind) {
    // Pagefind publishes minified scripts and WebAssembly without names, so its parts are read from its source (update.mjs).
    if (prebuilt.pagefind?.version === makerPkg.version) for (const name of prebuilt.pagefind.parts) want(name, { pkg: makerPkg });
    else wanted.set(`pagefind@${makerPkg.version}`, null);
  }

  const missing = [...wanted.keys()].filter((name) => !prebuilt.packages[name]);
  const own = new Set([...entries.values()].map((e) => e.name));
  for (const name of wanted.keys()) {
    const entry = prebuilt.packages[name];
    if (entry && !own.has(name)) entries.set(`prebuilt:${name}`, { name: entry.label ?? name, licence: entry.licence, url: entry.url, texts: entry.texts.map((id) => prebuilt.texts[id]) });
  }
  return { entries: [...entries.values()], wanted, missing };
}
