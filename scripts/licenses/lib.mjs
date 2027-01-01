// SPDX-License-Identifier: MIT
//
// Finding and writing the licence texts of work by others: shared by the archives of the `voidable` binary
// (scripts/release/go-licenses.mjs) and the published site (scripts/licenses/site.mjs).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const LICENCE = /^(un)?(licen[cs]e|copying|ofl)([-._].*)?$/i;
const NOTICE = /^(notices?|patents|third[-_]?party.*)([-._].*)?$/i;
const CODE = /\.([cm]?[jt]s|json|go|py|sh)$/i;

/** The licence and notice files directly in `dir`, by name. `licensed`: whether one of them is a licence, not only a notice. */
export function licenceFiles(dir) {
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !CODE.test(e.name) && (LICENCE.test(e.name) || NOTICE.test(e.name)))
    .map((e) => e.name)
    .sort();
  return {
    licensed: names.some((name) => LICENCE.test(name)),
    texts: names.map((name) => readFileSync(join(dir, name), 'utf8')),
  };
}

/** The package.json with a name that a file belongs to, and its directory; null outside of any package. */
export function packageOf(file) {
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) {
    const manifest = join(dir, 'package.json');
    if (!existsSync(manifest)) continue;
    const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
    if (pkg.name) return { dir, pkg };
  }
  return null;
}

/** The address of a package's source, from its package.json. */
export function sourceUrl(pkg) {
  const repository = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  if (!repository) return pkg.homepage ?? '';
  const url = repository.replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/^(ssh:\/\/)?git@github\.com[:/]/, 'https://github.com/').replace(/\.git$/, '');
  return /^https?:/.test(url) ? url : `https://github.com/${url.replace(/^github:/, '')}`;
}

/**
 * The packages whose code a built file says it holds. Bundlers leave the path of each module in a comment, or as the
 * name of a CommonJS wrapper (`"../node_modules/x/index.js"(exports)`).
 */
export function packagesNamedIn(code) {
  const names = new Set();
  for (const [, path] of code.matchAll(/(?:^|[\s{,(;])(?:\/\/ |\/\*\* |")((?:[^\s"*]*\/)?node_modules\/[^\s"*]+)/g)) {
    const name = /^(@[\w.-]+\/[\w.-]+|[\w][\w.-]*)\//.exec(path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length));
    if (name) names.add(name[1]);
  }
  return names;
}

const RULE = '='.repeat(72);
const clean = (text) => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, '');

/**
 * One text file: what it is for, the list of the software, then every licence text once, under the names it holds for.
 * `entries`: { name, version, licence, url, texts }.
 */
export function noticesText(intro, entries) {
  const sorted = entries.slice().sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : 1));
  const label = ({ name, version }) => (version ? `${name} ${version}` : name);
  const byText = new Map();
  for (const entry of sorted) {
    for (const text of new Set(entry.texts.map(clean))) byText.set(text, [...(byText.get(text) ?? []), label(entry)]);
  }
  const list = sorted.map((e) => `  ${[label(e) + (e.licence ? ` (${e.licence})` : ''), e.url].filter(Boolean).join('\n    ')}`);
  const texts = [...byText].map(([text, names]) => `${RULE}\n${names.join('\n')}\n${RULE}\n\n${text}\n`);
  return `${intro.trim()}\n\n${list.join('\n')}\n\n${texts.join('\n')}`;
}
