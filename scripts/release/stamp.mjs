#!/usr/bin/env node
// SPDX-License-Identifier: MIT
//
// Write one version into every manifest that must carry it:
//
//   node scripts/release/stamp.mjs 0.8.0   # before building and packing a release
//   node scripts/release/stamp.mjs 0.0.0   # back to the committed placeholder
//
// The version entries of @voidable/ui and @voidable/theme also carry the oldest
// compatible version. It is the second argument, else $COMPATIBLE_SINCE (the
// release jobs pass on what the plan found, their checkouts have no history),
// else it is read from the commits (version.mjs).
//
// The repository commits 0.0.0 everywhere; the release workflow stamps the
// computed version into its checkout and never commits it. Composer has no
// version field: Packagist reads the tag on the split repository.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GEM, HEX, PLACEHOLDER, ROOT, SEMVER, VERSION_ENTRIES, npmPackages, read, versionPairProblem } from './lib.mjs';
import { compatibleSince as deriveCompatibleSince } from './version.mjs';

/** Replace exactly one match of re (whose group 1 is the version) in a file. */
function replaceOne(rel, re, version) {
  const src = read(rel);
  const matches = [...src.matchAll(new RegExp(re.source, 'gm'))];
  if (matches.length !== 1) throw new Error(`${rel}: expected one version field, found ${matches.length}`);
  const m = matches[0];
  const start = m.index + m[0].indexOf(m[1]);
  const out = src.slice(0, start) + version + src.slice(start + m[1].length);
  writeFileSync(join(ROOT, rel), out);
  return m[1];
}

export const FIELDS = [
  ...npmPackages().map((p) => ({ file: p.file, re: /^ {2}"version": "([^"]*)"/ })),
  { file: GEM.versionFile, re: /^\s*VERSION = "([^"]*)"/ },
  { file: HEX.mixfile, re: /^\s*version: "([^"]*)"/ },
  ...VERSION_ENTRIES.map(({ source }) => ({ file: source, re: /^export const version(?:: string)? = '([^']*)'/ })),
];

export const COMPATIBLE_FIELDS = VERSION_ENTRIES.map(({ source }) => ({ file: source, re: /^export const compatibleSince(?:: string)? = '([^']*)'/ }));

export function stamp(version, compatibleSince) {
  if (!SEMVER.test(version)) throw new Error(`not a semantic version: ${version}`);
  const problem = versionPairProblem({ version, compatibleSince }, version);
  if (problem) throw new Error(problem);
  const write = (value) => ({ file, re }) => ({ file, from: replaceOne(file, re, value), to: value });
  return [...FIELDS.map(write(version)), ...COMPATIBLE_FIELDS.map(write(compatibleSince))];
}

const valueOf = ({ file, re }) => new RegExp(re.source, 'm').exec(read(file))?.[1] ?? null;

/** Current value of every stamped field. */
export function current() {
  return FIELDS.map((field) => ({ file: field.file, version: valueOf(field) }));
}

/** Current oldest compatible version of every version entry. */
export function currentCompatible() {
  return COMPATIBLE_FIELDS.map((field) => ({ file: field.file, compatibleSince: valueOf(field) }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [version, given = process.env.COMPATIBLE_SINCE] = process.argv.slice(2);
  try {
    if (!SEMVER.test(version || '')) throw new Error(`not a semantic version: ${version}`);
    const since = version === PLACEHOLDER ? PLACEHOLDER : given || deriveCompatibleSince(version);
    for (const { file, from, to } of stamp(version, since)) console.log(`${file}: ${from} -> ${to}`);
  } catch (e) {
    console.error(`stamp failed: ${e.message}`);
    process.exit(1);
  }
}
