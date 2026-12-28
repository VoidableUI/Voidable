// SPDX-License-Identifier: MIT
//
// Writes src/grammars/<name>.grammar.js, one module per grammar of tm-grammars (the grammars Shiki ships) that a
// language in src/languages.ts loads. Not committed: this script, run by the package's build, is the one writer.
//
// Only the grammar itself is taken. Shiki's own modules import every language a grammar can embed, which makes
// Ruby 180 kB gzipped; here a language names the few it needs. THIRD-PARTY.txt lists the origin and licence of
// each, and tests/grammars.test.ts fails for one that is missing there.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'src/grammars');
const source = join(dirname(fileURLToPath(import.meta.resolve('tm-grammars'))), 'grammars');

const languages = readFileSync(join(root, 'src/languages.ts'), 'utf8');
const names = [...new Set([...languages.matchAll(/import\('\.\/grammars\/([\w-]+)\.grammar\.js'\)/g)].map((m) => m[1]))];
if (!names.length) throw new Error('src/languages.ts loads no grammar');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const name of names) {
  const { scopeName, patterns, repository, injections } = JSON.parse(readFileSync(join(source, `${name}.json`), 'utf8'));
  const json = JSON.stringify({ name, scopeName, patterns, repository, injections });
  const file = join(out, `${name}.grammar.js`);
  // JSON.parse of a string is faster to load than the object literal.
  writeFileSync(`${file}.tmp`, `export default JSON.parse(${JSON.stringify(json)});\n`);
  renameSync(`${file}.tmp`, file);
}
