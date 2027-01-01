// SPDX-License-Identifier: MIT
// Only the highest vX.Y.Z is the latest GitHub release and deploys the docs, also when the run of an older version is
// repeated after it. Run with: mise run release:test
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const scratch = [];
after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const tmp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'voidable-latest-'));
  scratch.push(dir);
  return dir;
};

/** A repository to use as the remote, with these tags on its one commit. */
function remote(...tags) {
  const dir = tmp();
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const git = (...args) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], { cwd: dir, env });
  git('init', '-q', '-b', 'master');
  git('commit', '-q', '--allow-empty', '-m', 'feat: a');
  // Annotated, as tag.sh makes them.
  for (const tag of tags) git('tag', '-a', tag, '-m', tag);
  return dir;
}

const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

/** Runs a release script with a `gh` that writes down how it is called. `released`: the release it knows. */
function run(script, env, { released = '' } = {}) {
  const dir = tmp();
  writeFileSync(join(dir, 'gh'), `#!/usr/bin/env bash
printf '%s\\n' "$*" >> '${join(dir, 'log')}'
if [ "$4" = --json ]; then echo '{"isDraft":false,"assets":[]}'
elif [ "$2" = view ] && [ "$3" != '${released}' ]; then echo 'release not found' >&2; exit 1; fi
`, { mode: 0o755 });
  const { status, stdout, stderr } = spawnSync(join(here, script), [], {
    encoding: 'utf8',
    env: {
      ...process.env,
      OUT: dir,
      PREVIOUS_TAG: '',
      SHA: 'HEAD',
      GITHUB_OUTPUT: join(dir, 'output'),
      GITHUB_STEP_SUMMARY: join(dir, 'summary'),
      ...env,
      PATH: `${dir}${delimiter}${process.env.PATH}`,
    },
  });
  return { status, stdout, stderr, gh: read(join(dir, 'log')), output: read(join(dir, 'output')), summary: read(join(dir, 'summary')) };
}

const CASES = [
  ['the newest version', '0.69.0', ['v0.68.0', 'v0.69.0'], true],
  ['an older version', '0.68.0', ['v0.68.0', 'v0.69.0'], false],
  ['0.10.0 beside 0.9.0', '0.10.0', ['v0.9.0', 'v0.10.0'], true],
  ['0.9.0 beside 0.10.0', '0.9.0', ['v0.9.0', 'v0.10.0'], false],
  ['0.9.10 beside 0.9.9', '0.9.10', ['v0.9.9', 'v0.9.10'], true],
  ['a version beside tags of another form', '0.9.0', ['v0.9.0', 'step-reader-6', 'ui-v0.10.0', 'v1-experiment', 'v1.0.0-rc.1', 'v01.0.0'], true],
];

const UNREADABLE = [
  ['a remote that does not answer', () => join(tmp(), 'gone')],
  ['a remote without a vX.Y.Z tag', () => remote('step-reader-6')],
];

describe('github-release.sh', () => {
  const release = (version, tags, options) => run('github-release.sh', { VERSION: version, DRY_RUN: 'false', REMOTE: tags }, options);

  for (const [what, version, tags, latest] of CASES) {
    for (const [verb, released] of [['create', ''], ['edit', `v${version}`]]) {
      test(`${verb}s ${what} with --latest=${latest}`, () => {
        const r = release(version, remote(...tags), { released });
        assert.equal(r.status, 0, r.stderr);
        const calls = r.gh.split('\n').filter((line) => /^release (create|edit) /.test(line));
        assert.equal(calls.length, 1, r.gh);
        assert.ok(calls[0].startsWith(`release ${verb} v${version} `), calls[0]);
        assert.deepEqual(calls[0].match(/--latest\S*/g), [`--latest=${latest}`]);
      });
    }
  }

  for (const [what, tags] of UNREADABLE) {
    test(`stops at ${what}`, () => {
      const r = release('0.9.0', tags());
      assert.notEqual(r.status, 0);
      assert.equal(r.gh, '');
    });
  }
});

describe('pages-check.sh', () => {
  const check = (tag, tags) => run('pages-check.sh', { TAG: tag, REMOTE: tags });

  for (const [what, version, tags, latest] of CASES) {
    test(`${latest ? 'deploys' : 'skips'} the docs of ${what}`, () => {
      const r = check(`v${version}`, remote(...tags));
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.output, `deploy=${latest}\n`);
      if (latest) assert.doesNotMatch(r.summary, /skipped/);
      else assert.match(r.summary, new RegExp(`skipped: the docs are not deployed.* v${version} and ${tags.at(-1)} is released`));
    });
  }

  for (const [what, tags] of UNREADABLE) {
    test(`fails at ${what}`, () => {
      const r = check('v0.9.0', tags());
      assert.notEqual(r.status, 0);
      assert.equal(r.output, '');
    });
  }
});
