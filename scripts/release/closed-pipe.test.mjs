// SPDX-License-Identifier: MIT
// `writer | grep -q` under pipefail: grep exits at the first match, the writer dies of SIGPIPE and the match counts as
// a miss. Every fixture here writes far more than a pipe holds after the match, so the old form fails each time.
// Run with: mise run release:test
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const scratch = [];
after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const tmp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'voidable-closed-pipe-'));
  scratch.push(dir);
  return dir;
};
const write = (file, text) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

const VERSION = '1.2.3';
const filler = '# filler\n'.repeat(100_000);

/** Run hex.sh in a checkout of its own, with a `mix` whose hex.build delivers a prepared package. */
function hex({ metaVersion = VERSION, mixVersion = VERSION, llms = true, mix = true, corrupt = false } = {}) {
  const dir = tmp();
  const release = join(dir, 'scripts', 'release');
  mkdirSync(release, { recursive: true });
  copyFileSync(join(root, 'scripts', 'release', 'hex.sh'), join(release, 'hex.sh'));
  for (const name of ['stamp.mjs', 'check.mjs']) write(join(release, name), '');
  write(join(release, 'registry.mjs'), "console.log('false');\n");
  mkdirSync(join(dir, 'packages', 'liveview', 'hex'), { recursive: true });

  const contents = join(dir, 'contents');
  const names = [];
  const add = (name, text) => {
    write(join(contents, name), text);
    names.push(name);
  };
  if (llms) add('llms.txt', 'reference\n');
  if (mix) add('mix.exs', `version: "${mixVersion}"\n${filler}`);
  // 2000 names of about 200 characters: a listing of 400 kB after llms.txt.
  for (let i = 0; i < 2000; i++) add(`lib/${'x'.repeat(190)}${i}.ex`, '');
  write(join(dir, 'names'), `${names.join('\n')}\n`);
  if (corrupt) write(join(dir, 'contents.tar.gz'), 'not an archive');
  else execFileSync('tar', ['-czf', join(dir, 'contents.tar.gz'), '-C', contents, '-T', join(dir, 'names')]);
  write(join(dir, 'metadata.config'), `{<<"name">>,<<"live_voidable">>}.\n{<<"version">>,<<"${metaVersion}">>}.\n${filler}`);
  execFileSync('tar', ['-cf', join(dir, 'package.tar'), '-C', dir, 'metadata.config', 'contents.tar.gz']);

  const bin = join(dir, 'bin', 'mix');
  write(bin, '#!/usr/bin/env bash\nif [ "$1" = hex.build ]; then cp "$PACKAGE" "$3"; fi\n');
  chmodSync(bin, 0o755);
  return spawnSync('bash', [join(release, 'hex.sh')], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dirname(bin)}${delimiter}${process.env.PATH}`,
      PACKAGE: join(dir, 'package.tar'),
      OUT: join(dir, 'out'),
      VERSION,
      DRY_RUN: 'true',
      GITHUB_STEP_SUMMARY: '',
    },
  });
}

describe('hex.sh checks the package', () => {
  test('a right package passes, however much follows each match', () => {
    const run = hex();
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /would {4}live_voidable 1\.2\.3/);
  });

  for (const [what, options, message] of [
    ['no llms.txt', { llms: false }, /does not carry llms\.txt/],
    ['another version in the metadata', { metaVersion: '1.2.4' }, /hex metadata does not carry 1\.2\.3/],
    ['another version in mix.exs', { mixVersion: '1.2.4' }, /packed mix\.exs does not carry 1\.2\.3/],
    ['no mix.exs', { mix: false }, /mix\.exs/],
    ['contents tar cannot read', { corrupt: true }, /tar|gzip/],
  ]) {
    test(`${what} stops the release`, () => {
      const run = hex(options);
      assert.notEqual(run.status, 0, run.stdout);
      assert.match(run.stderr, message);
      assert.doesNotMatch(run.stdout, /would/);
    });
  }
});

describe('lint:styles', () => {
  const lint = (source) => {
    const dir = tmp();
    write(join(dir, 'packages', 'ui', 'src', 'components', 'void-x.ts'), source);
    mkdirSync(join(dir, 'packages', 'theme', 'src', 'patterns'), { recursive: true });
    mkdirSync(join(dir, 'packages', 'theme', 'src', 'media'), { recursive: true });
    return spawnSync('bash', [join(root, '.mise', 'tasks', 'lint', 'styles')], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 26 });
  };

  for (const [what, line, message] of [
    ['inline styles', '<p style="color: red">', /ERROR: Inline style/],
    ['style assignments', 'this.style.color = red;', /ERROR: Direct style property/],
    ['stroke widths', '<path stroke-width="2">', /ERROR: Hardcoded stroke-width/],
    ['svg sizes', '<svg width="24">', /ERROR: Hardcoded absolute dimensions/],
  ]) {
    test(`many ${what} are reported`, () => {
      const run = lint(`${line}\n`.repeat(50_000));
      assert.equal(run.status, 1, run.stderr);
      assert.match(run.stdout, message);
    });
  }

  test('a clean component passes', () => {
    const run = lint('export const x = 1;\n');
    assert.equal(run.status, 0, run.stdout + run.stderr);
  });
});
