// SPDX-License-Identifier: MIT
// github-release.sh and binaries-attach.sh against a `gh` that fails: a short outage is waited out, and what they leave
// behind is a published release with its files. Run with: mise run release:test
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { TARGETS, archiveName, checksumsText, sha256File } from './binaries.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const scratch = [];
after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const tmp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'voidable-github-release-'));
  scratch.push(dir);
  return dir;
};

const VERSION = '0.9.0';
const URL = 'https://api.github.com/repos/o/r/releases/1';
const HTTP_500 = `HTTP 500: Internal Server Error (${URL})`;
const HTTP_422 = `HTTP 422: Validation Failed (${URL})`;

/** The remote whose highest tag is the version under test. */
const REMOTE = tmp();
const git = (...args) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], {
  cwd: REMOTE,
  env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' },
});
git('init', '-q', '-b', 'master');
git('commit', '-q', '--allow-empty', '-m', 'feat: a');
git('tag', '-a', `v${VERSION}`, '-m', 'a');

/**
 * Keeps one release in state.json. `failures` in it are used up in order, each by the next call of its command:
 * `message` is the error, `leaves` the release that the failed call leaves behind.
 */
const GH = `
import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
const [dir, , command, tag, ...args] = process.argv.slice(2);
const file = dir + '/state.json';
const state = JSON.parse(readFileSync(file, 'utf8'));
const save = () => writeFileSync(file, JSON.stringify(state));
const fail = (message) => { console.error(message); process.exit(1); };
appendFileSync(dir + '/log', [command, tag, ...args].join(' ') + '\\n');
const i = state.failures.findIndex((f) => f.on === command);
if (i >= 0) {
  const f = state.failures[i];
  if (!f.always) state.failures.splice(i, 1);
  if (f.leaves !== undefined) state.release = f.leaves;
  save();
  fail(f.message);
}
const attach = () => {
  for (const path of args.filter((a, n) => !a.startsWith('--') && !['--title', '--notes-file'].includes(args[n - 1]))) {
    if (basename(path) === state.loses) continue;
    state.release.assets = state.release.assets.filter((a) => a.name !== basename(path));
    state.release.assets.push({ name: basename(path), size: statSync(path).size, state: 'uploaded' });
  }
};
if (command === 'create') {
  if (state.release) fail('HTTP 422: Validation Failed (${URL})\\nRelease.tag_name already exists');
  state.release = { isDraft: false, assets: [] };
  attach();
} else if (!state.release) fail('release not found');
else if (command === 'upload') attach();
else if (command === 'edit' && args.includes('--draft=false') && !state.sticky) state.release.isDraft = false;
else if (command === 'view' && args[0] === '--json') console.log(JSON.stringify(state.release));
save();
`;

/** Runs a release script with that `gh`, and a `sleep` that only writes down how long. */
function run(script, args, state, env = {}) {
  const dir = tmp();
  writeFileSync(join(dir, 'gh.mjs'), GH);
  writeFileSync(join(dir, 'gh'), `#!/bin/sh\nexec '${process.execPath}' '${dir}/gh.mjs' '${dir}' "$@"\n`, { mode: 0o755 });
  writeFileSync(join(dir, 'sleep'), `#!/bin/sh\necho "$1" >> '${dir}/sleeps'\n`, { mode: 0o755 });
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ release: null, failures: [], ...state }));
  const { status, stdout, stderr } = spawnSync(join(here, script), args, {
    encoding: 'utf8',
    env: {
      ...process.env, VERSION, REMOTE, DRY_RUN: 'false', OUT: dir, PREVIOUS_TAG: '', SHA: 'HEAD', GITHUB_STEP_SUMMARY: '', ...env,
      PATH: `${dir}${delimiter}${process.env.PATH}`,
    },
  });
  const lines = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf8').trim().split('\n') : []);
  const { release } = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'));
  const calls = lines('log');
  return { status, stdout, stderr, release, calls, commands: calls.map((c) => c.split(' ')[0]), sleeps: lines('sleeps').map(Number) };
}

function assertGaveUp(r) {
  assert.notEqual(r.status, 0);
  assert.equal(r.sleeps.length, 4);
  assert.deepEqual(r.sleeps, r.sleeps.toSorted((a, b) => a - b));
  assert.ok(r.sleeps.reduce((a, b) => a + b) <= 120, r.sleeps.join());
}

const asset = (name, size = 1) => ({ name, size, state: 'uploaded' });

describe('github-release.sh', () => {
  const dist = tmp();
  const files = ['a.tgz', 'b.gem'].map((name) => join(dist, name));
  for (const file of files) writeFileSync(file, `content of ${file}`);
  const release = (state, env) => run('github-release.sh', files, state, env);
  const assertPublished = (r) => {
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.release.isDraft, false);
    assert.deepEqual(r.release.assets.map((a) => a.name).sort(), ['a.tgz', 'b.gem']);
  };

  test('creates the release without a pause', () => {
    const r = release({});
    assertPublished(r);
    assert.deepEqual(r.commands, ['view', 'create', 'view']);
    assert.deepEqual(r.sleeps, []);
  });

  for (const [what, message] of [
    ['a 500', HTTP_500],
    ['a 500 whose clean-up gets a 404', `${HTTP_500}\ncleaning up draft failed: HTTP 404: Not Found (${URL})`],
    ['a lost connection', `Post "${URL}": read tcp 10.0.0.1:1->10.0.0.2:443: read: connection reset by peer`],
    ['a failed look-up of the host', 'error connecting to api.github.com\ncheck your internet connection or https://githubstatus.com'],
  ]) {
    test(`tries again after ${what}`, () => {
      const r = release({ failures: [{ on: 'create', message }] });
      assertPublished(r);
      assert.deepEqual(r.commands, ['view', 'create', 'view', 'create', 'view']);
      assert.equal(r.sleeps.length, 1);
    });
  }

  test('publishes the draft that its own failed try left behind', () => {
    const r = release({ failures: [{ on: 'create', message: HTTP_500, leaves: { isDraft: true, assets: [asset('a.tgz')] } }] });
    assertPublished(r);
    assert.deepEqual(r.commands, ['view', 'create', 'view', 'upload', 'edit', 'view']);
  });

  test('does not take a 500 for a missing release', () => {
    const r = release({ release: { isDraft: false, assets: [] }, failures: [{ on: 'view', message: HTTP_500 }] });
    assertPublished(r);
    assert.ok(!r.commands.includes('create'), r.calls.join('\n'));
  });

  test('gives up when GitHub keeps failing', () => {
    const r = release({ failures: [{ on: 'create', message: HTTP_500, always: true }] });
    assertGaveUp(r);
    assert.equal(r.commands.filter((c) => c === 'create').length, 5);
  });

  test('has one limit for all its calls together', () => {
    const r = release({ failures: [{ on: 'view', message: HTTP_500 }, { on: 'view', message: HTTP_500 }, { on: 'create', message: HTTP_500, always: true }] });
    assertGaveUp(r);
  });

  test('starts no try after the time limit', () => {
    const r = release({ failures: [{ on: 'create', message: HTTP_500 }] }, { RETRY_WITHIN: '1' });
    assert.notEqual(r.status, 0);
    assert.deepEqual(r.sleeps, []);
  });

  test('does not try again after a 422', () => {
    const r = release({ failures: [{ on: 'create', message: HTTP_422 }] });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /HTTP 422/);
    assert.deepEqual(r.commands, ['view', 'create']);
    assert.deepEqual(r.sleeps, []);
  });

  test('publishes a draft left behind, after its files are complete', () => {
    const r = release({ release: { isDraft: true, assets: [asset('a.tgz')] } });
    assertPublished(r);
    assert.deepEqual(r.commands, ['view', 'upload', 'edit', 'view']);
  });

  test('updates an existing release and keeps its other files', () => {
    const r = release({ release: { isDraft: false, assets: [asset('a.tgz'), asset('checksums.txt')] } });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.release.assets.map((a) => a.name).sort(), ['a.tgz', 'b.gem', 'checksums.txt']);
    assert.match(r.calls.find((c) => c.startsWith('edit ')), /^edit v0\.9\.0 .*--latest=true --title v0\.9\.0 --notes-file /);
    assert.match(r.calls.find((c) => c.startsWith('upload ')), / --clobber$/);
    assert.match(r.stdout, /updated {2}GitHub release v0\.9\.0/);
  });

  test('fails when the release is still a draft at the end', () => {
    const r = release({ release: { isDraft: true, assets: [] }, sticky: true });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /still a draft/);
  });

  test('fails when a file is missing at the end', () => {
    const r = release({ loses: 'b.gem' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /has no file b\.gem/);
  });
});

describe('github-release-check.mjs', () => {
  const dir = tmp();
  const file = join(dir, 'a.tgz');
  writeFileSync(file, '12345');
  const check = (...assets) => spawnSync(process.execPath, [join(here, 'github-release-check.mjs'), 'v0.9.0', file], {
    encoding: 'utf8', input: JSON.stringify({ isDraft: false, assets }),
  });

  test('passes for the file at its full size', () => assert.equal(check(asset('a.tgz', 5)).status, 0));
  test('fails for a file that was cut off', () => assert.match(check(asset('a.tgz', 3)).stderr, /3 bytes instead of 5/));
  test('fails for an upload that never finished', () => {
    const r = check({ name: 'a.tgz', size: 5, state: 'starter' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /incomplete a\.tgz/);
  });
});

describe('binaries-attach.sh', () => {
  const dist = join(tmp(), 'dist');
  mkdirSync(dist);
  const entries = TARGETS.map(archiveName).map((name) => {
    writeFileSync(join(dist, name), `archive ${name}`);
    return { name, sha256: sha256File(join(dist, name)) };
  });
  writeFileSync(join(dist, 'checksums.txt'), checksumsText(entries));
  const attach = (state) => run('binaries-attach.sh', [dist], state);
  const published = () => ({ isDraft: false, assets: [asset('a.tgz')] });

  test('waits out a 500 of the look-up and of the upload', () => {
    const r = attach({ release: published(), failures: [{ on: 'view', message: HTTP_500 }, { on: 'upload', message: HTTP_500 }] });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.release.assets.length, 1 + TARGETS.length + 1);
    assert.equal(r.sleeps.length, 2);
  });

  test('gives up when GitHub keeps failing', () => {
    assertGaveUp(attach({ release: published(), failures: [{ on: 'upload', message: HTTP_500, always: true }] }));
  });

  test('does not try again after a 422', () => {
    const r = attach({ release: published(), failures: [{ on: 'upload', message: HTTP_422 }] });
    assert.notEqual(r.status, 0);
    assert.deepEqual(r.sleeps, []);
  });

  test('fails at once without a release', () => {
    const r = attach({});
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /does not exist yet/);
    assert.deepEqual(r.commands, ['view']);
  });

  test('fails when the release is a draft', () => {
    const r = attach({ release: { isDraft: true, assets: [] } });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /still a draft/);
  });

  test('fails when a file is missing at the end', () => {
    const r = attach({ release: published(), loses: 'checksums.txt' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /has no file checksums\.txt/);
  });
});
