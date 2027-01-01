// SPDX-License-Identifier: MIT
//
// Writes the icons for the kinds of file into src/components/file-chip.css, between its two icon comments: outline
// icons of Tabler, at the version @voidable/a2ui pins (a development dependency only), read the way its icons are.
// Run it after a change of TABLER or of that version:
//   node scripts/icons.mjs
// test/file-icons.test.mjs fails while the file differs from what this writes. THIRD-PARTY.txt holds Tabler's licence.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tablerPath } from '../../a2ui/scripts/icons.mjs';

export const SHEET = fileURLToPath(new URL('../src/components/file-chip.css', import.meta.url));

/** The Tabler icon of each kind of file (`FileKind` in packages/ui/src/files.ts). */
export const TABLER = {
  file: 'file',
  text: 'file-text',
  pdf: 'file-type-pdf',
  archive: 'file-zip',
  image: 'photo',
  audio: 'file-music',
  video: 'movie',
};

const START = '/* Icons: written by scripts/icons.mjs. Do not edit. */\n';
const END = '/* End of the icons. */\n';

const url = (icon) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='${tablerPath(icon)}'/%3E%3C/svg%3E")`;

/** The text of file-chip.css with the icons in place. `file` is what a kind without a rule of its own shows. */
export function withIcons(css) {
  const start = css.indexOf(START);
  const end = css.indexOf(END);
  if (start < 0 || end < start) throw new Error('file-chip.css: the comments around the icons are gone');
  const rules = Object.entries(TABLER).map(([kind, icon]) =>
    `.void-file-chip-media[data-kind${kind === 'file' ? '' : `="${kind}"`}]::before { mask-image: ${url(icon)}; }\n`);
  return css.slice(0, start + START.length) + rules.join('') + css.slice(end);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(SHEET, withIcons(readFileSync(SHEET, 'utf8')));
}
