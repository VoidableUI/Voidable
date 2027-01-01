// SPDX-License-Identifier: MIT
// Check a GitHub release: published, not a draft, and with these files at their full size.
//
//   gh release view v0.8.0 --json isDraft,assets | node scripts/release/github-release-check.mjs v0.8.0 [files...]
import { readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';

const [tag, ...files] = process.argv.slice(2);
const release = JSON.parse(readFileSync(0, 'utf8'));
const assets = new Map(release.assets.map((asset) => [asset.name, asset]));

const problems = [];
if (release.isDraft !== false) problems.push('is still a draft; run the GitHub release job again to publish it');
for (const file of files) {
  const name = basename(file);
  const asset = assets.get(name);
  const { size } = statSync(file);
  if (!asset) problems.push(`has no file ${name}`);
  // A broken upload leaves an asset behind in the state "starter".
  else if (asset.state !== 'uploaded') problems.push(`has an incomplete ${name} (${asset.state})`);
  else if (asset.size !== size) problems.push(`has ${name} with ${asset.size} bytes instead of ${size}`);
}
for (const problem of problems) console.error(`ERROR: GitHub release ${tag} ${problem}`);
if (problems.length) process.exitCode = 1;
