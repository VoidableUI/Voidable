// SPDX-License-Identifier: MIT
// system-packages.sh and the task that calls it, with a stand-in apt-get: no network, no root, nothing installed.
// Run with: mise run release:test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const script = join(root, 'scripts', 'release', 'system-packages.sh');
const scratch = [];
after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const executable = (file, text) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  chmodSync(file, 0o755);
};

// Logs "<step> <mirror> <arguments>" and does what the mirror's name says. The mirror is read from the file the
// source list points to, as apt does.
const APT = `#!/usr/bin/env bash
list=""
for arg in "$@"; do case "$arg" in Dir::Etc::sourcelist=*) list="\${arg#*=}" ;; esac; done
file="$(sed -n '1s/.*mirror+file:\\([^ ]*\\) .*/\\1/p' "$list")"
mirror="$(cat "$file")"
step=install
case " $* " in *" update "*) step=update ;; *" --download-only "*) step=download ;; esac
echo "$step $mirror $*" >> "$APT_LOG"
case "$step:$mirror" in
  *:*stalls-on-lists*) exec sleep 60 ;;
  download:*stalls*) exec sleep 60 ;;
  update:*dead*) echo "E: Failed to fetch" >&2; exit 100 ;;
  download:*lacks*) echo "E: Unable to locate package" >&2; exit 100 ;;
  install:*) exit "\${APT_INSTALL_STATUS:-0}" ;;
esac
`;

/** A directory with the stand-ins, first on PATH. */
function machine() {
  const dir = mkdtempSync(join(tmpdir(), 'voidable-system-packages-'));
  scratch.push(dir);
  executable(join(dir, 'bin', 'apt-get'), APT);
  executable(join(dir, 'bin', 'sudo'), '#!/bin/sh\nexec "$@"\n');
  mkdirSync(join(dir, 'tmp'));
  const log = join(dir, 'log');
  const env = {
    ...process.env,
    PATH: join(dir, 'bin') + delimiter + process.env.PATH,
    TMPDIR: join(dir, 'tmp'),
    APT_LOG: log,
    VOID_APT_CODENAME: 'noble',
    // Out of reach on a busy machine too; only a mirror that is meant to stall gets a short limit.
    VOID_APT_LIMIT: '60',
    VOID_APT_LIMIT_LAST: '60',
  };
  return { dir, env, calls: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []) };
}

function run(mirrors, env = {}) {
  const m = machine();
  const started = Date.now();
  const result = spawnSync('bash', [script, 'libone', 'libtwo'], {
    env: { ...m.env, VOID_APT_MIRRORS: mirrors.join(' '), ...env },
    encoding: 'utf8',
    timeout: 50_000,
  });
  const steps = m.calls().map((line) => line.split(' ').slice(0, 2).join(' '));
  return { ...result, ...m, steps, seconds: (Date.now() - started) / 1000 };
}

describe('system-packages.sh', () => {
  test('a mirror that works is the only one asked', () => {
    const r = run(['http://good/', 'http://other/']);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.steps, ['update http://good/', 'download http://good/', 'install http://good/']);
    assert.match(r.stdout, /installing what came from http:\/\/good\/ \(the first choice\)/);
    assert.doesNotMatch(r.stdout, /::warning/);
  });

  test('a mirror that stalls is given up on, and the next one is used', () => {
    for (const slow of ['http://stalls/', 'http://stalls-on-lists/']) {
      const r = run([slow, 'http://good/'], { VOID_APT_LIMIT: '2' });
      assert.equal(r.status, 0, r.stderr);
      assert.ok(r.seconds < 40, `took ${r.seconds} s`);
      assert.deepEqual(r.steps.slice(-3), ['update http://good/', 'download http://good/', 'install http://good/']);
      assert.ok(r.stdout.includes(`Used http://good/ because ${slow} was too slow: not done after 2 s`), r.stdout);
    }
  });

  test('a dead mirror is passed over at once', () => {
    const r = run(['http://dead/', 'http://good/']);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.steps, ['update http://dead/', 'update http://good/', 'download http://good/', 'install http://good/']);
    assert.match(r.stdout, /Used http:\/\/good\/ because http:\/\/dead\/ failed after \d+ s: apt-get exited with 100/);
  });

  test('when no mirror delivers, it fails and says what each did', () => {
    const r = run(['http://dead/', 'http://lacks/', 'http://stalls/'], { VOID_APT_LIMIT_LAST: '3' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /::error .*No mirror delivered the packages/);
    assert.match(r.stderr, /http:\/\/dead\/ failed .*http:\/\/lacks\/ failed .*http:\/\/stalls\/ was too slow: not done after 3 s/);
    assert.match(r.stderr, /could not download: libone libtwo/);
    assert.ok(!r.steps.some((step) => step.startsWith('install')), 'nothing is installed');
  });

  test('a failure to install fails, without another mirror', () => {
    const r = run(['http://good/', 'http://other/'], { APT_INSTALL_STATUS: '100' });
    assert.equal(r.status, 100);
    assert.equal(r.steps.at(-1), 'install http://good/');
  });

  test('installs without the network, upgrades nothing it was asked for, and leaves no files', () => {
    const r = run(['http://good/']);
    const [update, download, install] = r.calls();
    for (const line of [download, install]) assert.match(line, / install -y --no-install-recommends --no-upgrade .*libone libtwo$/);
    assert.match(install, / --no-download /);
    for (const line of [update, download, install]) assert.match(line, /Dir::Etc::sourceparts=\/dev\/null/);
    assert.deepEqual(readdirSync(join(r.dir, 'tmp')), []);
  });
});

describe('test:browser:install', () => {
  /** Runs the task in a checkout of stand-ins: Playwright, and a system-packages.sh that writes down its arguments. */
  function install(args, { ci = 'true', id = 'ubuntu', browsers = 'firefox', names = 'liba libb' } = {}) {
    const m = machine();
    const task = join(m.dir, 'task');
    // The task reads the distribution from /etc/os-release, and the machine from uname.
    writeFileSync(join(m.dir, 'os-release'), `ID=${id}\n`);
    executable(task, readFileSync(join(root, '.mise', 'tasks', 'test', 'browser', 'install'), 'utf8').replaceAll('/etc/os-release', join(m.dir, 'os-release')));
    executable(join(m.dir, 'bin', 'uname'), '#!/bin/sh\necho x86_64\n');
    executable(join(m.dir, 'bin', 'apt-get'), '#!/bin/sh\necho "apt-get $*" >> "$APT_LOG"\n');
    executable(
      join(m.dir, 'tests', 'browser', 'node_modules', '.bin', 'playwright'),
      `#!/bin/sh\nif [ "$1" = install-deps ]; then [ -z "${names}" ] || apt-get install -s --no-install-recommends ${names}; else echo "playwright $*" >> "$APT_LOG"; fi\n`,
    );
    executable(join(m.dir, 'scripts', 'release', 'system-packages.sh'), 'echo "system-packages $*" >> "$APT_LOG"\n');
    const r = spawnSync('bash', [task, ...args], { cwd: m.dir, env: { ...m.env, CI: ci, VOID_BROWSERS: browsers }, encoding: 'utf8' });
    return { ...r, calls: m.calls() };
  }

  test("in CI, Playwright's packages go through system-packages.sh, with EGL for Firefox", () => {
    assert.deepEqual(install(['--with-deps']).calls, ['system-packages liba libb libegl1', 'playwright install firefox']);
    assert.deepEqual(install(['--with-deps'], { browsers: 'webkit' }).calls, ['system-packages liba libb', 'playwright install webkit']);
  });

  test('elsewhere Playwright installs them from the sources of the machine', () => {
    const own = ['playwright install --with-deps firefox', 'apt-get install -y --no-install-recommends libegl1'];
    assert.deepEqual(install(['--with-deps'], { ci: '' }).calls, own);
    assert.deepEqual(install(['--with-deps'], { id: 'debian' }).calls, own);
    assert.deepEqual(install(['--with-deps'], { ci: '', browsers: 'webkit' }).calls, ['playwright install --with-deps webkit']);
    assert.deepEqual(install([]).calls, ['playwright install firefox']);
  });

  test('fails when Playwright names no packages', () => {
    const r = install(['--with-deps'], { names: '' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /named no packages/);
  });
});
