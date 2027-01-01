// SPDX-License-Identifier: MIT
//
// The check behind `mise run lint:theme` that keeps `:has()` off the root element: which selectors it refuses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asksRootForDescendants, selectorsOf } from '../scripts/lib.mjs';

const refused = (selector) => selectorsOf(`${selector} { color: red }`).some((s) => asksRootForDescendants(s.selector));

for (const selector of [
  ':root:has(void-save-bar:not([hidden]))',
  ':root:has(> body > void-shell)',
  'html:has(void-dialog[open]) void-page',
  'body:has(void-save-bar)',
  ':where(:root):has(void-save-bar)',
  ':where(:root:has(void-save-bar)) void-page',
  ':root:not(:has(void-save-bar)) void-page',
  'void-page, :root[data-theme]:has(void-page)',
]) test(`refuses ${selector}`, () => assert.equal(refused(selector), true));

for (const selector of [
  'void-page:has(~ void-save-bar:not([hidden]))',
  ':root void-page:has(~ void-save-bar)',
  ':where(:root[data-void-narrow="sm"]) void-nav-bar:has(> void-spacer)',
  ':root:not([data-x]) void-table :is(td, th):not(:has(> a))',
  'body > void-shell:has(> main)',
  ':where(:root, [data-theme], void-content:not(:has(> video)))',
]) test(`allows ${selector}`, () => assert.equal(refused(selector), false));
