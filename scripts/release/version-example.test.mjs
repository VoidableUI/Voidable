// SPDX-License-Identifier: MIT
// Runs the example of "Check a bundle before you load it" as the docs print it.
// Run with: mise run release:test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const PAGE = new URL('../../docs/src/content/docs/getting-started/design-philosophy.mdx', import.meta.url);
const shell = /```js\n\/\/ In the shell\n(.*?)```/s.exec(readFileSync(PAGE, 'utf8'))?.[1];

/** Runs the example with the given versions loaded and `file` as the bundle's voidable.json. */
async function run({ file, loaded, loadedTheme = loaded, entry = async () => {} }) {
  const text = { textContent: '' };
  const alert = { hidden: true, querySelector: () => text };
  const place = { shown: null, replaceChildren(el) { this.shown = el; } };
  const document = { querySelector: (id) => (id === '#billing' ? place : alert), createElement: (tag) => ({ tag }) };
  const loads = [];
  const load = async (url) => { loads.push(url); await entry(); };
  const body = shell.replace(/^import \* as .*$/gm, '').replace('await import(', 'await load(');
  const AsyncFunction = (async () => {}).constructor;
  await new AsyncFunction('ui', 'theme', 'document', 'fetch', 'load', body)(loaded, loadedTheme, document, async () => new Response(file), load);
  await new Promise((done) => { setTimeout(done); });
  assert.deepEqual(loads, ['/services/billing/entry.js'], 'the bundle is loaded whatever the check says');
  return { warning: alert.hidden ? null : text.textContent, failed: place.shown };
}

const loaded = { version: '0.12.3', compatibleSince: '0.9.0' };
const built = (ui, theme = ui) => JSON.stringify({ ui, theme });

test('no warning for a bundle in the range, its ends included', async () => {
  for (const v of ['0.9.0', '0.10.0', '0.12.3']) assert.equal((await run({ file: built(v), loaded })).warning, null, v);
});

test('an older bundle loads with a warning to update the bundle', async () => {
  for (const file of [built('0.8.9'), built('0.10.0', '0.8.9')]) assert.match((await run({ file, loaded })).warning, /older version.*until Billing is updated/);
});

test('a newer bundle loads with a warning to update the shell', async () => {
  for (const file of [built('0.12.4'), built('1.0.0'), built('0.10.0', '0.13.0')]) assert.match((await run({ file, loaded })).warning, /newer version.*until this app is updated/);
});

test('an unknown version on either side loads with a warning that it was not checked', async () => {
  for (const file of [built('0.0.0'), built('v0.10.0'), built('0.10.0', null), '{}', 'null', '<h1>Not found</h1>']) {
    assert.match((await run({ file, loaded })).warning, /^Could not check/, file);
  }
  const placeholder = { version: '0.0.0', compatibleSince: '0.0.0' };
  assert.match((await run({ file: built('0.10.0'), loaded: placeholder })).warning, /^Could not check/);
  assert.match((await run({ file: built('0.10.0'), loaded, loadedTheme: placeholder })).warning, /^Could not check/);
});

test('a bundle that fails shows a message in its place', async () => {
  const { failed } = await run({ file: built('0.10.0'), loaded, entry: async () => { throw new Error('broken'); } });
  assert.equal(failed.tag, 'void-error-fallback');
  assert.match(failed.heading, /could not be loaded/);
});
