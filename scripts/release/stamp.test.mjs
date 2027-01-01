// SPDX-License-Identifier: MIT
// The stamp, in a copy of the files it writes, and the check of a packed version entry.
// Run with: mise run release:test
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { inspect } from './inspect-npm.mjs';
import { NOTICES, NOTICE_FILE, ROOT, VERSION_ENTRIES, read } from './lib.mjs';
import { FIELDS } from './stamp.mjs';

const scratch = [];
after(() => scratch.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'voidable-stamp-'));
  scratch.push(dir);
  return dir;
};

/** A checkout with only the stamped files and the scripts. */
function checkout() {
  const dir = tmp();
  const scripts = ['lib', 'stamp', 'version'].map((n) => `scripts/release/${n}.mjs`);
  for (const file of new Set([...FIELDS.map((f) => f.file), ...scripts])) {
    mkdirSync(join(dir, dirname(file)), { recursive: true });
    cpSync(join(ROOT, file), join(dir, file));
  }
  const stamp = (args, env = {}) =>
    spawnSync('node', [join(dir, 'scripts/release/stamp.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, COMPATIBLE_SINCE: '', ...env } });
  const read = (file) => readFileSync(join(dir, file), 'utf8');
  const pairs = () =>
    VERSION_ENTRIES.map(({ source }) => ['version', 'compatibleSince'].map((n) => new RegExp(`^export const ${n}(?:: string)? = '(.*)';$`, 'm').exec(read(source))[1]));
  return { stamp, read, pairs };
}

test('both version entries get the version and the oldest compatible one, and 0.0.0 restores them', () => {
  const c = checkout();
  const before = VERSION_ENTRIES.map((e) => c.read(e.source));
  assert.equal(c.stamp(['1.12.3', '1.9.0']).status, 0);
  assert.deepEqual(c.pairs(), [['1.12.3', '1.9.0'], ['1.12.3', '1.9.0']]);
  assert.equal(JSON.parse(c.read('packages/ui/package.json')).version, '1.12.3');
  // The release scripts restore with COMPATIBLE_SINCE still set.
  assert.equal(c.stamp(['0.0.0'], { COMPATIBLE_SINCE: '1.9.0' }).status, 0);
  assert.deepEqual(VERSION_ENTRIES.map((e) => c.read(e.source)), before);
});

test('COMPATIBLE_SINCE from the release plan is used', () => {
  const c = checkout();
  assert.equal(c.stamp(['1.12.3'], { COMPATIBLE_SINCE: '1.12.3' }).status, 0);
  assert.deepEqual(c.pairs(), [['1.12.3', '1.12.3'], ['1.12.3', '1.12.3']]);
});

test('a wrong pair is refused and nothing is written', () => {
  for (const args of [['1.2.3', '1.10.0'], ['1.2.3', '0.0.0'], ['1.2.3', 'v1.0.0'], ['1.2', '1.0.0'], []]) {
    const c = checkout();
    const run = c.stamp(args);
    assert.equal(run.status, 1, args.join(' '));
    assert.match(run.stderr, /stamp failed/);
    assert.deepEqual(c.pairs(), [['0.0.0', '0.0.0'], ['0.0.0', '0.0.0']]);
  }
});

test('a packed version entry must carry the released pair, and a package its third-party notice', async () => {
  const pack = (name, entry, notice = NOTICES[name] && read(`packages/${name.slice('@voidable/'.length)}/${NOTICE_FILE}`)) => {
    const dir = tmp();
    mkdirSync(join(dir, 'package/dist'), { recursive: true });
    writeFileSync(join(dir, 'package/package.json'), JSON.stringify({ name, version: '1.2.3' }));
    if (entry) writeFileSync(join(dir, 'package/dist/version.js'), entry);
    if (notice) writeFileSync(join(dir, 'package', NOTICE_FILE), notice);
    execFileSync('tar', ['-czf', join(dir, 'p.tgz'), '-C', dir, 'package']);
    return join(dir, 'p.tgz');
  };
  const entry = (version, since) => `const v = '${version}', c = '${since}';\nexport { c as compatibleSince, v as version };\n`;
  const errors = async (tgz) => (await inspect(tgz, '1.2.3', '1.1.0')).errors.join('\n');
  for (const { name } of VERSION_ENTRIES) {
    assert.equal(await errors(pack(name, entry('1.2.3', '1.1.0'))), '');
    assert.match(await errors(pack(name, entry('0.0.0', '0.0.0'))), /version is 0\.0\.0, expected 1\.2\.3/);
    assert.match(await errors(pack(name, entry('1.2.3', '1.0.0'))), /compatibleSince is 1\.0\.0, expected 1\.1\.0/);
    assert.match(await errors(pack(name)), /not in the tarball/);
  }
  assert.equal(await errors(pack('@voidable/ui-react')), '');
  // So must the notice of the icons and grammars a package copied.
  assert.equal(await errors(pack('@voidable/highlight')), '');
  for (const name of Object.keys(NOTICES)) {
    const version = VERSION_ENTRIES.some((e) => e.name === name) ? entry('1.2.3', '1.1.0') : undefined;
    assert.equal(await errors(pack(name, version, '')), 'THIRD-PARTY.txt is not in the tarball');
    assert.match(await errors(pack(name, version, 'MIT')), /THIRD-PARTY\.txt does not hold: Copyright/);
  }
});
