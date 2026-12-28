// SPDX-License-Identifier: MIT
//
// One hash of everything `step/step.wasm.gz` is built from: `node scripts/step-sources.mjs` prints it.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SOURCES = ['pins.json', 'mise.toml', 'Cargo.toml', 'Cargo.lock', 'src/lib.rs', 'engine/Cargo.toml', 'engine/src/lib.rs', 'foldhash/Cargo.toml', 'foldhash/src/lib.rs', '../scripts/step.mjs'];

export function sourcesHash() {
  const hash = createHash('sha256');
  for (const file of SOURCES) hash.update(`${file}\0`).update(readFileSync(new URL(`../step/${file}`, import.meta.url))).update('\0');
  return hash.digest('hex');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(sourcesHash());
