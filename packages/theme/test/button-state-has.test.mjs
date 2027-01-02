// SPDX-License-Identifier: MIT
//
// The check behind `mise run lint:theme` that keeps `icon-only` and `symbol-only` out of `:has()`: which selectors it refuses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asksForButtonState, selectorsOf } from '../scripts/lib.mjs';

const refused = (selector) => selectorsOf(`${selector} { color: red }`).some((s) => asksForButtonState(s.selector));

for (const selector of [
  'form:has(> void-button[icon-only])',
  'void-dialog-actions > :where(void-button, :has(> * > void-button:is([icon-only], [symbol-only]))) + form',
  'void-actions > :not([icon-only], :has(> * > :is([symbol-only], [aria-label])))',
  'void-list-item:has(void-button:not([icon-only]))',
  'void-card, void-row:has([symbol-only])',
]) test(`refuses ${selector}`, () => assert.equal(refused(selector), true));

for (const selector of [
  'void-button:where([icon-only], [symbol-only], [aria-label]:not(:defined):has(> :is(svg, i):only-child))',
  'form:has(> void-button[data-void-wordless]) + void-button[icon-only]',
  'void-list-item:has(> a) > void-button[symbol-only]',
]) test(`allows ${selector}`, () => assert.equal(refused(selector), false));
