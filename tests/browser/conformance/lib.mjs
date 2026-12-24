// SPDX-License-Identifier: MIT
//
// Reads the vendored upstream text and the manifest. Used by the check
// (manifest.test.mjs) and by scripts/vendor.mjs; no dependencies.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(root, ...p), 'utf8');

/** The frameworks of Custom Elements Everywhere the suite runs, by their directory upstream. */
export const FRAMEWORKS = ['react', 'vue', 'svelte', 'solid', 'angular'];
/** The fixture apps, and the upstream framework whose cases each runs: React runs twice, raw and through @voidable/ui-react. */
export const APPS = { react: 'react', 'react-wrappers': 'react', vue: 'vue', svelte: 'svelte', solid: 'solid', angular: 'angular' };

export const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 8);

/**
 * The recommendations of an expectations.md, one string each with its whitespace collapsed: every
 * top-level list item (`-`, `*` or `1.`) together with whatever is nested under it.
 */
export function parseExpectations(markdown) {
  const items = [];
  let open = false;
  for (const line of markdown.replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
    const item = /^(?:[-*]|\d+\.)\s+(.*)$/.exec(line);
    if (item) {
      items.push(item[1]);
      open = true;
    } else if (/^#/.test(line)) open = false;
    else if (open && line.trim()) items[items.length - 1] += ' ' + line.trim();
  }
  return items.map((t) => t.replace(/\s+/g, ' ').trim());
}

/** `html/custom-elements` and a text give `custom-elements/1a2b3c4d`: an id that changes when upstream rewords the text. */
export const recommendationId = (guide, text) => `${guide.split('/')[1]}/${hash(text)}`;

/** The names of the `it(...)` cases in an upstream test file, comments left out, prefixed `basic` or `advanced`. */
export function parseCases(source, level) {
  return source
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .flatMap((l) => /\bit\((["'`])(.*?)\1\s*,/.exec(l)?.[2] ?? [])
    .map((name) => ({ level, name }));
}

export const readManifest = () => JSON.parse(read('manifest.json'));
export const readIndex = () => JSON.parse(read('vendor/modern-web-guidance/index.json'));

/** Every recommendation in the vendored guides. */
export function upstreamRecommendations(guides) {
  return guides.flatMap((guide) => {
    const file = `vendor/modern-web-guidance/guides/${guide}/expectations.md`;
    if (!existsSync(join(root, file))) return [];
    return parseExpectations(read(file)).map((text) => ({ id: recommendationId(guide, text), guide, text }));
  });
}

/** Every Custom Elements Everywhere case, once per fixture app that runs it. */
export function upstreamCases() {
  return Object.entries(APPS).flatMap(([app, framework]) =>
    ['basic', 'advanced'].flatMap((level) =>
      parseCases(read(`vendor/custom-elements-everywhere/libraries/${framework}/${level}-tests.js`), level).map(({ name }) => ({
        id: `cee/${app}/${hash(name)}`,
        app,
        level,
        text: name,
      })),
    ),
  );
}
