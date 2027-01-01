// SPDX-License-Identifier: MIT
// Finding the licences of the software in the docs site and Storybook. Run with: mise run release:test
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { PREBUILT } from './collect.mjs';
import { licenceFiles, noticesText, packageOf, packagesNamedIn, sourceUrl } from './lib.mjs';
import { bundledFiles } from './vite.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'voidable-licenses-test-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

test('licence files are found under their usual names, and code of that name is not one', () => {
  const dir = join(scratch, 'files');
  mkdirSync(dir);
  for (const name of ['LICENSE-MIT', 'license.txt', 'NOTICE', 'THIRD_PARTY_NOTICES', 'license-update.mjs', 'README.md']) writeFileSync(join(dir, name), name);
  assert.deepEqual(licenceFiles(dir), { licensed: true, texts: ['LICENSE-MIT', 'NOTICE', 'THIRD_PARTY_NOTICES', 'license.txt'] });
  rmSync(join(dir, 'LICENSE-MIT'));
  rmSync(join(dir, 'license.txt'));
  assert.equal(licenceFiles(dir).licensed, false);
});

test('a file belongs to the nearest package with a name', () => {
  const dir = join(scratch, 'node_modules/x');
  mkdirSync(join(dir, 'esm'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), '{"name":"x","version":"1.0.0"}');
  writeFileSync(join(dir, 'esm/package.json'), '{"type":"module"}');
  assert.equal(packageOf(join(dir, 'esm/index.js')).pkg.name, 'x');
});

test('the names of prebuilt packages are read from the comments and wrappers bundlers leave', () => {
  const code = [
    '// ../../node_modules/.pnpm/fastdom@1.0.12_patch_hash=10bad/node_modules/fastdom/fastdom.js',
    'var a = __commonJS({ "../node_modules/@scope/pkg.js/lib/a.js"(exports) {} });',
    'import "node_modules";',
    'console.log("see node_modules/not-a-module/index.js");',
  ].join('\n');
  assert.deepEqual([...packagesNamedIn(code)], ['fastdom', '@scope/pkg.js']);
});

test('the address of the source comes from any way to write a repository', () => {
  for (const repository of ['git+https://github.com/a/b.git', { url: 'git://github.com/a/b.git' }, 'git@github.com:a/b.git', 'github:a/b', 'a/b']) {
    assert.equal(sourceUrl({ repository }), 'https://github.com/a/b');
  }
  assert.equal(sourceUrl({ homepage: 'https://a.example' }), 'https://a.example');
});

test('a text that holds for several packages is written once, under all their names', () => {
  const text = noticesText('Intro', [
    { name: 'b', version: '2.0.0', licence: 'MIT', url: 'https://b.example', texts: ['Same text\r\n'] },
    { name: 'a', version: '1.0.0', licence: 'MIT', url: '', texts: ['Same text'] },
  ]);
  assert.equal(text.split('Same text').length, 2);
  assert.match(text, /=\na 1\.0\.0\nb 2\.0\.0\n=/);
});

test('a bundle is made of the modules with code left in it, its style sheets and its assets', () => {
  const files = bundledFiles({
    'a.js': { type: 'chunk', modules: { '/x/used.js': { renderedLength: 9 }, '/x/shaken.js': { renderedLength: 0 }, '/x/style.css?inline': { renderedLength: 0 }, '\0helper': { renderedLength: 9 } } },
    'f.woff2': { type: 'asset', originalFileNames: ['fonts/f.woff2'] },
  }, '/root');
  assert.deepEqual(files, ['/root/fonts/f.woff2', '/x/style.css', '/x/used.js']);
});

test('every package of prebuilt.json has a text, and every text a package', () => {
  const { packages, texts, pagefind } = JSON.parse(readFileSync(PREBUILT, 'utf8'));
  const used = new Set();
  for (const [name, entry] of Object.entries(packages)) {
    assert.ok(entry.texts.length, name);
    for (const id of entry.texts) assert.ok(texts[id]?.trim(), `${name}: ${id}`);
    entry.texts.forEach((id) => used.add(id));
  }
  assert.deepEqual(Object.keys(texts).filter((id) => !used.has(id)), []);
  for (const name of pagefind.parts) assert.ok(packages[name], name);
});
