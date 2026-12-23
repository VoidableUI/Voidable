// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stripComments } from './strip-comments.mjs';

test('a slash and star in a string or a template open no comment', () => {
  for (const accept of [`'image/*'`, `'*/*'`, `'/*'`, `".pdf, /*"`]) {
    const out = stripComments(`const accept = ${accept};\nconst a = html\`<void-swallowed></void-swallowed>\`;\n/** A story. */\nconst b = 1;\n`, 'a.stories.ts');
    assert.match(out, /<\/void-swallowed>/, accept);
    assert.ok(out.includes(accept), accept);
    assert.doesNotMatch(out, /A story/);
  }
  assert.match(stripComments('const a = html`<input accept="*/*"><void-one></void-one>`;\n/* note */\n', 'a.ts'), /<\/void-one>/);
});

test('comments of every kind go, wherever they stand', () => {
  const out = stripComments(`// </void-line>\nconst a = 1; // </void-trailing>\nconst b = a/* </void-block> */;\n/** </void-doc> */\nexport const c = b;\n`, 'a.ts');
  assert.doesNotMatch(out, /void-/);
  assert.match(out, /export const c = b/);
});

test('a URL is not a comment, and JSX is read as JSX', () => {
  const out = stripComments(`const u = 'https://example.com/a';\nexport const S = () => <void-card title={u}>{/* </void-gone> */}</void-card>;\n`, 'a.tsx');
  assert.match(out, /example\.com\/a/);
  assert.match(out, /<\/void-card>/);
  assert.doesNotMatch(out, /void-gone/);
});

test('source that does not parse is an error, not a gap', () => {
  assert.throws(() => stripComments('const a = ;\n', 'broken.ts'), /broken\.ts:1: /);
});
