// SPDX-License-Identifier: MIT
// Runs Lighthouse CI over the built docs, once per entry of RUNS (pages.cjs),
// side by side, then writes the report. `mise run lighthouse` is the entry point.
// Arguments name the runs to do; none means all. Everything lands in tmp/lighthouse/.
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { report } from './report.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const out = join(root, 'tmp/lighthouse');
const require = createRequire(import.meta.url);
const lhci = require.resolve('@lhci/cli/src/cli.js');
const { RUNS } = require('./pages.cjs');

const args = process.argv.slice(2);
const unknown = args.filter((a) => !Object.hasOwn(RUNS, a));
if (unknown.length) {
  console.error(`lighthouse: unknown run ${unknown.join(', ')}; use ${Object.keys(RUNS).join(', ')}`);
  process.exit(2);
}
const names = args.length ? args : Object.keys(RUNS);

const chrome = process.env.CHROME_PATH || process.env.VOID_CHROMIUM_PATH || chromium.executablePath();
if (!existsSync(chrome)) {
  console.error(`lighthouse: no Chromium at ${chrome}. Run VOID_BROWSERS=chromium mise run test:browser:install, or set CHROME_PATH.`);
  process.exit(2);
}

/** Run one LHCI command in the directory of a run, its output in a log there; resolves with its exit code. */
function lhciCommand(name, command) {
  const cwd = join(out, name);
  const log = openSync(join(cwd, `${command}.log`), 'w');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [lhci, command, `--config=${join(here, 'lighthouserc.cjs')}`], {
      cwd,
      env: { ...process.env, CHROME_PATH: chrome, VOID_LH_RUN: name },
      stdio: ['ignore', log, log],
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      closeSync(log);
      resolve(code ?? 1);
    });
  });
}

rmSync(out, { recursive: true, force: true });
const codes = await Promise.all(
  names.map(async (name) => {
    mkdirSync(join(out, name), { recursive: true });
    const started = Date.now();
    const collected = await lhciCommand(name, 'collect');
    console.log(`lighthouse: ${name}, ${RUNS[name].pages.length} pages in ${Math.round((Date.now() - started) / 1000)} s`);
    if (collected !== 0) {
      console.error(readFileSync(join(out, name, 'collect.log'), 'utf8').slice(-4000));
      return collected;
    }
    return lhciCommand(name, 'assert');
  }),
);

const failures = report(out, names);
// LHCI's own verdict counts too: a crash must never read as a pass.
process.exit(failures || codes.some((c) => c !== 0) ? 1 : 0);
