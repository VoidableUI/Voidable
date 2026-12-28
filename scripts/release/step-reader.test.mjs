// SPDX-License-Identifier: MIT
// The STEP reader has releases of its own (step-reader-<n>) beside the vX.Y.Z ones. They must never be taken for a
// release of Voidable, never replace a file, and never hold up a release. Run with: mise run release:test
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const workflows = join(root, '.github', 'workflows');
const scratch = [];
after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const tmp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'voidable-step-reader-'));
  scratch.push(dir);
  return dir;
};

/** A repository with a vX.Y.Z tag, a later commit, and a STEP reader's tag on that commit. */
function repository(message) {
  const dir = tmp();
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const git = (...args) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8', env }).trim();
  const commit = (file, text) => {
    mkdirSync(join(dir, dirname(file)), { recursive: true });
    writeFileSync(join(dir, file), text);
    git('add', '-A');
    git('commit', '-q', '-m', text);
  };
  git('init', '-q', '-b', 'master');
  commit('packages/ui/a', 'feat(ui): a');
  git('tag', 'v0.9.0');
  commit('packages/ui/b', message);
  git('tag', 'step-reader-7');
  return dir;
}

describe('the release plan beside a step-reader tag', () => {
  const node = (script, args, dir) => execFileSync('node', [join(here, script), ...args], { encoding: 'utf8', env: { ...process.env, VOIDABLE_RELEASE_GIT_DIR: dir } });
  const planned = (dir) => Object.fromEntries(node('version.mjs', ['plan'], dir).trim().split('\n').map((line) => line.split(/=(.*)/s).slice(0, 2)));

  test('counts from the last vX.Y.Z tag', () => {
    const plan = planned(repository('fix(ui): b'));
    assert.equal(plan.release, 'true');
    assert.equal(plan.version, '0.9.1');
    assert.equal(plan.previous_tag, 'v0.9.0');
  });

  test('releases nothing for the commit that brings the reader', () => {
    const plan = planned(repository('ci: build the STEP reader'));
    assert.equal(plan.release, 'false');
    assert.equal(plan.previous_tag, 'v0.9.0');
  });

  test('writes the notes since the last vX.Y.Z tag', () => {
    const notes = node('notes.mjs', ['0.9.1'], repository('fix(ui): something'));
    assert.match(notes, /something/);
    assert.doesNotMatch(notes, /step-reader/);
  });
});

describe('step-reader.sh', () => {
  /** The three files, as the build leaves them. */
  function built() {
    const dir = tmp();
    const files = { 'step.wasm.gz': 'the module', 'THIRD-PARTY.txt': 'the licences' };
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    writeFileSync(join(dir, 'checksums.txt'), Object.entries(files).map(([name, text]) => `${createHash('sha256').update(text).digest('hex')}  ${name}\n`).join(''));
    return dir;
  }

  /** Runs the script with a `gh` that writes down how it is called. `released`: the releases it knows. */
  function publish(dist, { env = {}, released = [], latest = 'v0.9.0', remote = repository('ci: c') } = {}) {
    const bin = tmp();
    const log = join(bin, 'log');
    writeFileSync(join(bin, 'gh'), `#!/usr/bin/env bash
printf '%s\\n' "$*" >> '${log}'
case "$*" in
  "release view --json"*) echo '${latest}' ;;
  "release view "*) case " ${released.join(' ')} " in *" $3 "*) ;; *) exit 1 ;; esac ;;
esac
`, { mode: 0o755 });
    const { status, stdout, stderr } = spawnSync(join(here, 'step-reader.sh'), [dist], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: '', NUMBER: '8', DRY_RUN: 'false', REMOTE: remote, ...env, PATH: `${bin}:${process.env.PATH}` },
    });
    return { status, stdout, stderr, gh: existsSync(log) ? readFileSync(log, 'utf8') : '' };
  }

  test('publishes the three files, and never as the latest release', () => {
    const r = publish(built());
    assert.equal(r.status, 0, r.stderr);
    const create = r.gh.slice(r.gh.indexOf('release create'));
    assert.match(create, /^release create step-reader-8 --target [0-9a-f]{40} --latest=false /);
    for (const file of ['step.wasm.gz', 'THIRD-PARTY.txt', 'checksums.txt']) assert.ok(create.includes(`/${file}`), file);
    assert.doesNotMatch(r.gh, /--clobber|release (upload|edit|delete)/);
  });

  test('fails when it became the latest release after all', () => {
    const r = publish(built(), { latest: 'step-reader-8' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /became the latest release/);
  });

  test('refuses a tag or a release that exists', () => {
    for (const options of [{ env: { NUMBER: '7' } }, { released: ['step-reader-8'] }]) {
      const r = publish(built(), options);
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, /already exists/);
      assert.doesNotMatch(r.gh, /release create/);
    }
  });

  test('stops when it cannot ask for the tags', () => {
    const r = publish(built(), { remote: join(tmp(), 'gone') });
    assert.notEqual(r.status, 0);
    assert.equal(r.gh, '');
  });

  test('refuses files that are not the ones the build summed, and a number that is none', () => {
    const changed = built();
    writeFileSync(join(changed, 'step.wasm.gz'), 'another module');
    const unlisted = built();
    writeFileSync(join(unlisted, 'checksums.txt'), readFileSync(join(unlisted, 'checksums.txt'), 'utf8').split('\n')[0]);
    for (const [dist, env] of [[changed, {}], [unlisted, {}], [built(), { NUMBER: '8 --latest' }]]) {
      const r = publish(dist, { env });
      assert.notEqual(r.status, 0);
      assert.equal(r.gh, '');
    }
  });

  test('a dry run only checks', () => {
    const r = publish(built(), { env: { DRY_RUN: 'true' } });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /would {4}publish step-reader-8/);
    assert.equal(r.gh, '');
  });
});

describe('step-reader.yml', () => {
  const text = readFileSync(join(workflows, 'step-reader.yml'), 'utf8');
  const code = text.replace(/^\s*#.*$/gm, '');
  const [top, build, publish] = code.split(/^ {2}(?:build|publish):$/m);

  test('is started by hand only, and no other workflow names it or shares its group', () => {
    assert.match(top, /\non:\n {2}workflow_dispatch:\n {4}inputs:\n {6}publish:\n(?: {8}.*\n)*? {8}default: false\n/);
    assert.doesNotMatch(code, /^ {2}(push|pull_request|schedule|workflow_call|workflow_run|release):/m);
    assert.match(top, /\n {2}group: step-reader-\$\{\{ inputs\.variant \}\}\n/);
    for (const file of readdirSync(workflows).filter((name) => name !== 'step-reader.yml')) {
      assert.doesNotMatch(readFileSync(join(workflows, file), 'utf8'), /step-reader|model-viewer:step/, file);
    }
  });

  test('may only read where it builds, and builds nothing where it may write', () => {
    assert.match(top, /\npermissions:\n {2}contents: read\n/);
    assert.doesNotMatch(top + build, /: write/);
    assert.match(build, /mise run model-viewer:step/);
    assert.match(publish, /needs: \[build\]\n {4}if: inputs\.publish && inputs\.variant == 'committed' && github\.ref == 'refs\/heads\/master'\n/);
    assert.match(publish, /contents: write/);
    assert.deepEqual([...publish.matchAll(/ run: (.*)/g)].map((m) => m[1]), Array(2).fill('scripts/release/step-reader.sh step-reader'));
    assert.doesNotMatch(publish, /mise|cargo|npm/);
  });

  test('knows the settings of every variant it offers, and refuses to publish one', () => {
    const offered = top.match(/options: \[(.*)\]/)[1].split(', ');
    assert.deepEqual([...build.matchAll(/^ {12}([\w-]+)\) /gm)].map((m) => m[1]), offered);
    assert.equal(offered[0], 'committed');
    assert.match(build, /if: inputs\.publish && inputs\.variant != 'committed'\n {8}run: \|\n.*\n {10}exit 1\n/);
  });

  test('pins every action to a commit, and installs tools without a cache', () => {
    const uses = [...text.matchAll(/uses: (\S+)(.*)$/gm)];
    assert.ok(uses.length >= 5);
    for (const [, action, rest] of uses) {
      assert.match(action, /@[0-9a-f]{40}$/);
      assert.match(rest, /# \S+/);
    }
    assert.equal(text.match(/cache: false/g).length, text.match(/mise-action@/g).length);
  });
});

test('no module is committed', () => {
  const tracked = execFileSync('git', ['ls-files', 'packages/model-viewer'], { cwd: root, encoding: 'utf8' });
  assert.doesNotMatch(tracked, /\.(wasm|gz)$/m);
});
