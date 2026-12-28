// SPDX-License-Identifier: MIT
//
// Puts the STEP reader and its licence texts into `dist/`, as part of the package's build. They come from the GitHub
// release `step/reader.json` names (`.github/workflows/step-reader.yml` publishes it), and only with the SHA-256
// written there. A download is kept in `step/.reader` and used again while its hash is right.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const TRIES = 5;
const TIMEOUT_MS = 60_000;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function download(url, pause) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) throw new Error(`the server answered ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      const why = [error.message, error.cause?.message].filter(Boolean).join(': ');
      if (attempt === TRIES) throw new Error(`The STEP reader could not be downloaded, after ${TRIES} tries: ${url}: ${why}. @voidable/model-viewer cannot be built without it; run the build again when the address answers.`);
      console.warn(`${url}: ${why}. Trying again (${attempt} of ${TRIES - 1}).`);
      await sleep(pause * 2 ** (attempt - 1));
    }
  }
}

/** Makes sure that `dir` holds each of `files` (name to SHA-256), from `base` where it does not. `pause`: milliseconds before the second try. */
export async function fetchReader({ base, files, dir, pause = 2000 }) {
  mkdirSync(dir, { recursive: true });
  for (const [name, expected] of Object.entries(files)) {
    const path = join(dir, name);
    if (existsSync(path) && sha256(readFileSync(path)) === expected) continue;
    const url = `${base}/${name}`;
    const bytes = await download(url, pause);
    const actual = sha256(bytes);
    if (actual !== expected) throw new Error(`${url} is not the file step/reader.json names: its SHA-256 is ${actual}, not ${expected}. Nothing was built with it.`);
    // Whole or not at all, also when the build is interrupted.
    writeFileSync(`${path}.${process.pid}`, bytes);
    renameSync(`${path}.${process.pid}`, path);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const { release, files } = JSON.parse(readFileSync(join(root, 'step/reader.json'), 'utf8'));
  const dir = join(root, 'step/.reader');
  try {
    await fetchReader({ base: `https://github.com/VoidableUI/Voidable/releases/download/${release}`, files, dir });
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exit(1);
  }
  mkdirSync(join(root, 'dist'), { recursive: true });
  copyFileSync(join(dir, 'step.wasm.gz'), join(root, 'dist/step.wasm.gz'));
  copyFileSync(join(dir, 'THIRD-PARTY.txt'), join(root, 'dist/THIRD-PARTY.txt'));
}
