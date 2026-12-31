#!/usr/bin/env node
// SPDX-License-Identifier: MIT
//
// Verify a packed npm tarball before it is published:
//
//   node scripts/release/inspect-npm.mjs dist/voidable-ui-react-0.8.0.tgz 0.8.0 [oldest compatible version]
//
// The packed package.json must carry the release version, and every
// @voidable/* dependency must be exactly that version (no workspace: protocol,
// no range), so an adapter can only ever resolve the core it was released with.
// Every file the package.json points at (main, module, types, bin and each
// target in exports) must be in the tarball: a package packed before its build
// has a valid package.json and none of the files it promises.
// The version entry of the theme and the core must carry the release version and
// the oldest compatible one: a package built before the stamp says 0.0.0.
// A package with work of other projects must carry their notice.
import { execFileSync } from 'node:child_process';
import { NOTICE_FILE, VERSION_ENTRIES, noticeProblem, versionPairProblem } from './lib.mjs';

const FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies', 'devDependencies'];

export async function inspect(tgz, version, compatibleSince) {
  const pkg = JSON.parse(execFileSync('tar', ['-xzOf', tgz, 'package/package.json'], { encoding: 'utf8' }));
  const errors = [];
  if (pkg.version !== version) errors.push(`version is ${pkg.version}, expected ${version}`);
  const siblings = [];
  for (const field of FIELDS) {
    for (const [name, spec] of Object.entries(pkg[field] || {})) {
      if (String(spec).startsWith('workspace:')) errors.push(`${field}.${name} still uses ${spec}`);
      if (!name.startsWith('@voidable/')) continue;
      siblings.push(`${field}.${name}=${spec}`);
      if (spec !== version) errors.push(`${field}.${name} is ${spec}, expected exactly ${version}`);
    }
  }
  const files = new Set(execFileSync('tar', ['-tzf', tgz], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').map((f) => f.replace(/^package\//, '')));
  for (const target of entryPoints(pkg)) {
    const rel = target.replace(/^\.\//, '');
    if (rel.includes('*')) {
      const [head, tail] = rel.split('*');
      if (![...files].some((f) => f.startsWith(head) && f.endsWith(tail))) errors.push(`nothing in the tarball matches ${target}`);
    } else if (!files.has(rel)) errors.push(`${target} is referenced by package.json but is not in the tarball`);
  }
  const entry = VERSION_ENTRIES.find((e) => e.name === pkg.name);
  if (entry && files.has(entry.packed)) {
    // Loaded as an application would load it. The entry imports nothing, so its text alone is the module.
    const code = execFileSync('tar', ['-xzOf', tgz, `package/${entry.packed}`], { encoding: 'utf8' });
    const loaded = await import(`data:text/javascript,${encodeURIComponent(code)}`);
    const problem = versionPairProblem(loaded, version);
    if (problem) errors.push(`${entry.packed}: ${problem}`);
    else if (compatibleSince && loaded.compatibleSince !== compatibleSince) errors.push(`${entry.packed}: compatibleSince is ${loaded.compatibleSince}, expected ${compatibleSince}`);
  } else if (entry) errors.push(`${entry.packed} is not in the tarball`);
  const notice = noticeProblem(pkg.name, files.has(NOTICE_FILE) ? execFileSync('tar', ['-xzOf', tgz, `package/${NOTICE_FILE}`], { encoding: 'utf8' }) : null);
  if (notice) errors.push(notice);
  return { name: pkg.name, version: pkg.version, siblings, errors };
}

/** Every file path package.json promises: main, module, types, bin and all export targets. */
export function entryPoints(pkg) {
  const out = new Set();
  const walk = (v) => {
    if (typeof v === 'string') { if (v.startsWith('./')) out.add(v); }
    else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
  };
  for (const k of ['main', 'module', 'types', 'typings', 'browser', 'style']) if (typeof pkg[k] === 'string') out.add(pkg[k].startsWith('./') ? pkg[k] : `./${pkg[k]}`);
  walk(pkg.bin); walk(pkg.exports);
  return [...out];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [tgz, version, compatibleSince] = process.argv.slice(2);
  const r = await inspect(tgz, version, compatibleSince);
  console.log(`${r.name}@${r.version}${r.siblings.length ? `  ${r.siblings.join(' ')}` : ''}`);
  if (r.errors.length) {
    for (const e of r.errors) console.error(`ERROR: ${tgz}: ${e}`);
    process.exit(1);
  }
}
