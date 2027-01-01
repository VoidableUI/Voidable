// SPDX-License-Identifier: MIT
//
// The icons of void-file-chip are Tabler's, as scripts/icons.mjs writes them, one for every kind of file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SHEET, TABLER, withIcons } from '../scripts/icons.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('file-chip.css holds what scripts/icons.mjs writes', () => {
  const css = readFileSync(SHEET, 'utf8');
  assert.equal(css, withIcons(css), 'run node scripts/icons.mjs in packages/theme');
});

test('every kind of file has an icon', () => {
  const union = /export type FileKind = ([^;]+);/.exec(read('../../ui/src/files.ts'))[1];
  assert.deepEqual(Object.keys(TABLER).sort(), [...union.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort());
});

test("THIRD-PARTY.txt names each icon and holds Tabler's licence", () => {
  const notice = read('../THIRD-PARTY.txt');
  const icons = /Icons:([^]*?)Source:\s+https:\/\/github.com\/tabler/.exec(notice)[1].split(/[\s,;()]+/);
  for (const icon of Object.values(TABLER)) assert.ok(icons.includes(icon), icon);
  assert.match(notice, /Copyright \(c\) 2020-2026 Paweł Kuna/);
});
