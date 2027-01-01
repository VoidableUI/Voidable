#!/usr/bin/env node
// SPDX-License-Identifier: MIT
//
// Write the licences of the software in a built site, and fail when one has no licence text:
//
//   node scripts/licenses/site.mjs docs docs/dist/licenses/docs.txt
//   node scripts/licenses/site.mjs storybook storybook-static/licenses.txt
//
// Runs at the end of the build of each site. A minified script keeps no licence text, and the licences ask for it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PREBUILT, ROOT, SITES, collect } from './collect.mjs';
import { noticesText } from './lib.mjs';

const [site, out] = process.argv.slice(2);
if (!SITES[site] || !out) {
  console.error(`usage: site.mjs <${Object.keys(SITES).join('|')}> <file>`);
  process.exit(2);
}
const { entries, missing } = collect(site, JSON.parse(readFileSync(PREBUILT, 'utf8')));
const empty = entries.filter((e) => !e.texts.length).map((e) => e.name);
if (missing.length || empty.length) {
  console.error(`ERROR: the ${site} site holds software without a licence text: ${[...new Set([...missing, ...empty])].join(', ')}`);
  console.error('Run `mise run licenses:update` and commit scripts/licenses/prebuilt.json.');
  process.exit(1);
}
const file = join(ROOT, out);
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, noticesText(
  `THIRD-PARTY NOTICES OF ${SITES[site].title}\n\nThe software of other projects in its files. An entry without a version was prebuilt into\nanother one, which does not say which version it holds.`,
  entries,
));
console.log(`${out}: the licences of ${entries.length} packages`);
