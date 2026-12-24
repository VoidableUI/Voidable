// SPDX-License-Identifier: MIT
//
// Copies the parts of the two upstream projects the conformance suite uses into
// ../vendor, unchanged. Run it when moving a pin, with checkouts of both:
//
//   node tests/browser/conformance/scripts/vendor.mjs <modern-web-guidance-src> <custom-elements-everywhere>
//
// It writes the commits into vendor/*/SOURCE.json. What then differs from the
// manifest is reported by `mise run test:conformance`.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FRAMEWORKS, hash, parseExpectations, readManifest } from '../lib.mjs';

const [mwg, cee] = process.argv.slice(2).map((p) => resolve(p));
if (!mwg || !cee) {
  console.error('usage: vendor.mjs <modern-web-guidance-src checkout> <custom-elements-everywhere checkout>');
  process.exit(2);
}
const vendor = join(dirname(fileURLToPath(import.meta.url)), '..', 'vendor');
const commit = (dir) => execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const json = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');

// Modern Web Guidance: an index of every guide, and the text of the guides the manifest maps.
{
  const out = join(vendor, 'modern-web-guidance');
  const mapped = new Set(Object.entries(readManifest().guides).filter(([, g]) => g.status === 'mapped').map(([id]) => id));
  rmSync(join(out, 'guides'), { recursive: true, force: true });
  const guides = {};
  const dirs = (dir) => readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  for (const area of dirs(join(mwg, 'guides'))) {
    const dir = join(mwg, 'guides', area);
    for (const name of dirs(dir)) {
      const from = join(dir, name, 'expectations.md');
      if (!existsSync(from)) continue;
      const text = readFileSync(from, 'utf8');
      const id = `${area}/${name}`;
      guides[id] = { recommendations: parseExpectations(text).length, hash: hash(text) };
      if (!mapped.has(id)) continue;
      mkdirSync(join(out, 'guides', id), { recursive: true });
      cpSync(from, join(out, 'guides', id, 'expectations.md'));
    }
  }
  cpSync(join(mwg, 'LICENSE'), join(out, 'LICENSE'));
  if (existsSync(join(mwg, 'NOTICE'))) cpSync(join(mwg, 'NOTICE'), join(out, 'NOTICE'));
  json(join(out, 'index.json'), guides);
  json(join(out, 'SOURCE.json'), { repository: 'https://github.com/GoogleChrome/modern-web-guidance-src', commit: commit(mwg), licence: 'Apache-2.0' });
}

// Custom Elements Everywhere: the tests of each framework the suite runs.
{
  const out = join(vendor, 'custom-elements-everywhere');
  rmSync(join(out, 'libraries'), { recursive: true, force: true });
  for (const name of FRAMEWORKS) {
    mkdirSync(join(out, 'libraries', name), { recursive: true });
    for (const file of ['basic-tests.js', 'advanced-tests.js']) cpSync(join(cee, 'libraries', name, 'src', file), join(out, 'libraries', name, file));
  }
  cpSync(join(cee, 'LICENSE'), join(out, 'LICENSE'));
  if (existsSync(join(cee, 'NOTICE'))) cpSync(join(cee, 'NOTICE'), join(out, 'NOTICE'));
  json(join(out, 'SOURCE.json'), { repository: 'https://github.com/webcomponents/custom-elements-everywhere', commit: commit(cee), licence: 'Apache-2.0' });
}
console.log('vendored; now run `mise run test:conformance`');
