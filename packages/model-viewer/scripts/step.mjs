// SPDX-License-Identifier: MIT
//
// Builds `step/step.wasm.gz`, the STEP reader, and the licence texts that go with it. The module is not in the
// repository, because every version of it would stay in the history. `.github/workflows/step-reader.yml` runs this
// script and keeps the result as a release of its own, `step-reader-<n>`. Run with `mise run model-viewer:step`.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const step = join(dirname(fileURLToPath(import.meta.url)), '../step');
const { solidcore } = JSON.parse(readFileSync(join(step, 'pins.json'), 'utf8'));
const checkout = join(step, '.solidcore');
const TARGET = 'wasm32-unknown-unknown';
const run = (command, args, options = {}) => execFileSync(command, args, { cwd: step, stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28, ...options }).toString();

// The one directory of the pinned commit: the repository is 2 GB.
if (!existsSync(join(checkout, '.git'))) {
  mkdirSync(checkout, { recursive: true });
  run('git', ['init', '--quiet', checkout]);
  run('git', ['-C', checkout, 'remote', 'add', 'origin', solidcore.repository]);
}
run('git', ['-C', checkout, 'sparse-checkout', 'set', 'solidcore/crates']);
run('git', ['-C', checkout, 'fetch', '--quiet', '--depth', '1', '--filter=blob:none', 'origin', solidcore.commit]);
run('git', ['-C', checkout, 'checkout', '--quiet', '--force', solidcore.commit]);

// Compiling all of the kernel takes more memory than most machines have, and a hundredth of it is used:
// `hint-mostly-unused` (Cargo.toml) compiles what `engine` reaches. The hint is not in stable Cargo yet.
const env = {
  ...process.env,
  RUSTC_BOOTSTRAP: '1',
  RUSTFLAGS: ['-Zmir-opt-level=1', '-Zlocation-detail=none', '-Clink-arg=-zstack-size=8388608', `--remap-path-prefix=${step}=/step`, `--remap-path-prefix=${realpathSync(checkout)}=/solidcore`, `--remap-path-prefix=${process.env.CARGO_HOME ?? join(homedir(), '.cargo')}=/cargo`].join(' '),
};
run('cargo', ['build', '-Zprofile-hint-mostly-unused', '--release', '--locked', '--target', TARGET, '--jobs', process.env.VOIDABLE_STEP_JOBS ?? '2'], { env });
const wasm = join(step, 'step.wasm');
// What the browsers of the library's baseline run (Safari 17). With `--all-features`, `-Oz` also merges similar
// functions, which needs the garbage collection types that Safari has from 18.2.
const FEATURES = ['mutable-globals', 'sign-ext', 'bulk-memory', 'bulk-memory-opt', 'nontrapping-float-to-int', 'reference-types', 'multivalue'].map((name) => `--enable-${name}`);
run('wasm-opt', ['-Oz', '--mvp-features', ...FEATURES, join(process.env.CARGO_TARGET_DIR ?? join(step, 'target'), TARGET, 'release/voidable_step.wasm'), '-o', wasm]);

// ── The licences of what is in the module ──
const { packages } = JSON.parse(run('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', TARGET], { env }));
// Build-time crates (procedural macros and what they use) are not in the module.
const used = new Set(run('cargo', ['tree', '--locked', '--edges', 'normal,no-proc-macro', '--target', TARGET, '--prefix', 'none', '--format', '{p}'], { env }).split('\n').map((line) => line.split(' ').slice(0, 2).join(' ')));
const ALLOWED = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause'];
const texts = new Map();
for (const { name, version, license, manifest_path } of packages.sort((a, b) => (a.name < b.name ? -1 : 1))) {
  if (!used.has(`${name} v${version}`) || manifest_path.startsWith(join(step, 'Cargo.toml')) || ['step-engine', 'foldhash'].includes(name)) continue;
  const choice = ALLOWED.find((id) => (license ?? '').split(/ OR |\//).includes(id));
  if (!choice) throw new Error(`${name} ${version} is under "${license}": only ${ALLOWED.join(', ')} may be in this package.`);
  if (manifest_path.startsWith(checkout)) continue;
  const files = readdirSync(dirname(manifest_path)).filter((file) => /^(licen[cs]e|copying|notice)/i.test(file));
  const file = files.find((f) => f.toUpperCase().includes(choice === 'MIT' ? 'MIT' : 'APACHE')) ?? files[0];
  if (!file) throw new Error(`${name} ${version} has no licence file.`);
  const text = readFileSync(join(dirname(manifest_path), file), 'utf8').trim();
  texts.set(text, [...(texts.get(text) ?? []), `${name} ${version} (${choice})`]);
}
const unicode = readFileSync(join(run('rustc', ['--print', 'sysroot']).trim(), 'share/doc/rust/licenses/Unicode-3.0.txt'), 'utf8').trim();
const kernel = (file) => readFileSync(join(checkout, 'solidcore', file), 'utf8').trim();
const rule = '='.repeat(78);
writeFileSync(join(step, 'THIRD-PARTY.txt'), `step.wasm, the STEP reader of @voidable/model-viewer, contains the software below.

${rule}
solidcore (Apache-2.0)
${solidcore.repository}, directory solidcore, commit ${solidcore.commit}
Compiled to WebAssembly without changes to its source.
${rule}

${kernel('NOTICE')}

${rule}

${kernel('LICENSE')}

${rule}
The Rust standard library (Apache-2.0), with dlmalloc, hashbrown and compiler-builtins (Apache-2.0)
Copyright: The Rust Project Developers (see https://thanks.rust-lang.org)
The text of the licence is above.
${rule}

Its tables of characters are made from the Unicode Character Database, Copyright 1991-2024 Unicode, Inc.:

${unicode}
${[...texts].map(([text, crates]) => `\n${rule}\n${crates.join('\n')}\n${rule}\n\n${text}\n`).join('')}`.replaceAll('\r\n', '\n'));

// Compressed here, because many servers send .wasm as it is.
const bytes = gzipSync(readFileSync(wasm), { level: 9 });
writeFileSync(`${wasm}.gz`, bytes);
// What the release holds, in the format of sha256sum.
const sums = ['step.wasm.gz', 'THIRD-PARTY.txt'].map((file) => `${createHash('sha256').update(readFileSync(join(step, file))).digest('hex')}  ${file}\n`).join('');
writeFileSync(join(step, 'checksums.txt'), sums);
console.log(`step.wasm: ${(statSync(wasm).size / 1e6).toFixed(1)} MB, ${(bytes.length / 1e6).toFixed(1)} MB gzipped\n${sums}`);
