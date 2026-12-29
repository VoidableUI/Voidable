// SPDX-License-Identifier: MIT
// plan() against scratch git repositories. Run with: mise run release:test
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const scratch = [];
after(() => scratch.forEach((d) => rmSync(d, { recursive: true, force: true })));

function scratchRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'voidable-release-'));
  scratch.push(dir);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const run = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env }).trim();
  run('init', '-q', '-b', 'master');
  run('config', 'user.email', 't@example.com');
  run('config', 'user.name', 'T');
  run('config', 'commit.gpgsign', 'false');
  run('config', 'tag.gpgsign', 'false');
  let n = 0;
  const commit = (path, message) => {
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(join(dir, path), String(n++));
    run('add', '-A');
    run('commit', '-q', '-m', message);
    return run('rev-parse', 'HEAD');
  };
  return { dir, run, commit };
}

function planIn(dir, args = []) {
  const out = execFileSync('node', [join(here, 'version.mjs'), 'plan', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, VOIDABLE_RELEASE_GIT_DIR: dir },
  });
  return Object.fromEntries(out.trim().split('\n').map((l) => l.split(/=(.*)/s).slice(0, 2)));
}

test('bootstrap to 0.8.0 when only legacy per-package tags exist', () => {
  const r = scratchRepo();
  r.commit('packages/ui/a', 'feat(ui): a');
  r.run('tag', 'ui-v0.6.1');
  r.run('tag', 'gem-hotwire-v0.7.2');
  r.commit('packages/ui/b', 'fix(ui)!: b\n\nBREAKING CHANGE: c');
  const p = planIn(r.dir);
  assert.equal(p.release, 'true');
  assert.equal(p.version, '0.8.0');
  assert.equal(p.tag, 'v0.8.0');
  assert.match(p.previous_tag, /-v0\.\d\.\d$/);
});

test('bootstrap refuses when a legacy tag is already at 0.8.0', () => {
  const r = scratchRepo();
  r.commit('packages/ui/a', 'feat(ui): a');
  r.run('tag', 'theme-v0.8.0');
  assert.throws(() => planIn(r.dir), /not above/);
});

test('bumps from the last unified tag, counting only package paths', () => {
  const r = scratchRepo();
  r.commit('packages/ui/a', 'feat(ui): a');
  r.run('tag', 'v0.8.0');
  r.commit('docs/x.mdx', 'feat(docs): docs-only feature');
  r.commit('packages/storybook/y', 'feat(storybook): not released');
  r.commit('.github/workflows/ci.yml', 'fix(ci): not released');
  r.commit('packages/react/c', 'chore(react): not a releasing type');
  let p = planIn(r.dir);
  assert.equal(p.release, 'false');
  assert.equal(p.previous_tag, 'v0.8.0');
  assert.equal(p.version, '0.8.1'); // candidate, used only by a dry run

  r.commit('packages/theme/z', 'fix(theme): z');
  p = planIn(r.dir);
  assert.equal(p.release, 'true');
  assert.equal(p.version, '0.8.1');

  r.commit('packages/ui/f', 'feat(ui): f');
  assert.equal(planIn(r.dir).version, '0.9.0');

  r.commit('packages/hotwire/gem/w', 'fix(hotwire)!: w');
  assert.equal(planIn(r.dir).version, '0.9.0');

  r.commit('.github/workflows/release.yml', 'fix(ci): release workflow counts');
  assert.equal(planIn(r.dir).release, 'true');
});

test('demo apps are not released: a feat or fix touching only a demo does not count', () => {
  const r = scratchRepo();
  r.commit('packages/ui/a', 'feat(ui): a');
  r.run('tag', 'v0.8.0');
  r.commit('packages/hotwire/demo/app/x.erb', 'feat(hotwire): demo-only feature');
  r.commit('packages/hotwire/demo-vite/app/y', 'fix(hotwire): demo-vite-only fix');
  r.commit('packages/liveview/demo/lib/z.ex', 'fix(liveview): liveview-demo-only fix');
  r.commit('tests/browser/specs/a.spec.ts', 'fix(test): test-only fix');
  assert.equal(planIn(r.dir).release, 'false');
  // The same commit also touching a published path does release.
  const dir = r.dir;
  mkdirSync(join(dir, 'packages/hotwire/demo/app'), { recursive: true });
  mkdirSync(join(dir, 'packages/hotwire/src'), { recursive: true });
  writeFileSync(join(dir, 'packages/hotwire/demo/app/q.erb'), 'q');
  writeFileSync(join(dir, 'packages/hotwire/src/q.ts'), 'q');
  r.run('add', '-A');
  r.run('commit', '-q', '-m', 'fix(hotwire): demo and source together');
  assert.equal(planIn(r.dir).release, 'true');
});

test('a commit that already carries its tag resumes at that version', () => {
  const r = scratchRepo();
  r.commit('packages/ui/a', 'feat(ui): a');
  r.run('tag', 'v0.8.0');
  r.commit('packages/ui/b', 'feat(ui): b');
  r.run('tag', 'v0.9.0');
  const p = planIn(r.dir);
  assert.equal(p.release, 'true');
  assert.equal(p.version, '0.9.0');
  assert.equal(p.previous_tag, 'v0.8.0');
  assert.match(p.reason, /resuming/);
});

test('non-semver v tags are ignored', () => {
  const r = scratchRepo();
  r.commit('packages/ui/a', 'feat(ui): a');
  r.run('tag', 'v0.8.0');
  r.commit('packages/ui/b', 'fix(ui): b');
  r.run('tag', 'v1-experiment');
  const p = planIn(r.dir);
  assert.equal(p.previous_tag, 'v0.8.0');
  assert.equal(p.version, '0.8.1');
});

test('pages_changed follows docs and storybook paths in the push', () => {
  const r = scratchRepo();
  const a = r.commit('packages/ui/a', 'feat(ui): a');
  r.run('tag', 'v0.8.0');
  const b = r.commit('docs/page.mdx', 'docs: page');
  assert.equal(planIn(r.dir, ['--before', a]).pages_changed, 'true');
  r.commit('packages/react/x', 'chore(react): x');
  assert.equal(planIn(r.dir, ['--before', b]).pages_changed, 'false');
  assert.equal(planIn(r.dir, ['--before', '0000000000000000000000000000000000000000']).pages_changed, 'true');
});

test('compatible_since is the last release with a breaking commit in a published package', () => {
  const r = scratchRepo();
  const since = () => planIn(r.dir).compatible_since;
  r.commit('packages/ui/a', 'feat(ui): a');
  assert.equal(since(), '0.8.0'); // the first release has nothing before it
  r.run('tag', 'v0.8.0');
  r.commit('packages/ui/b', 'fix(ui): b');
  assert.equal(planIn(r.dir).version, '0.8.1');
  assert.equal(since(), '0.8.0');
  r.run('tag', 'v0.8.1');

  // Any published package counts, and the release that contains the commit is the answer.
  r.commit('packages/react/c', 'feat(react): c\n\nBreaking (0.x): d is gone.');
  r.commit('packages/ui/e', 'fix(ui): e');
  assert.equal(since(), '0.9.0');
  r.run('tag', 'v0.9.0');
  assert.equal(since(), '0.9.0'); // resuming at the tag

  // Numbers, not text: 0.10.0 is after 0.9.0. A release without a breaking commit keeps the earlier value.
  r.commit('packages/theme/f', 'feat(theme): f');
  assert.equal(planIn(r.dir).version, '0.10.0');
  assert.equal(since(), '0.9.0');
  r.run('tag', 'v0.10.0');
  r.commit('packages/theme/g', 'fix(theme): g');
  assert.equal(since(), '0.9.0');
});

test('a breaking line in a commit that touches no published package does not count', () => {
  const r = scratchRepo();
  r.commit('packages/ui/a', 'feat(ui): a');
  r.run('tag', 'v0.8.0');
  for (const path of ['docs/x.mdx', 'packages/storybook/y', 'packages/hotwire/demo/z', '.github/workflows/release.yml']) {
    r.commit(path, 'fix: w\n\nBreaking (0.x): not in a package.');
  }
  const p = planIn(r.dir);
  assert.equal(p.version, '0.8.1');
  assert.equal(p.compatible_since, '0.8.0');
});

test('compatible-since refuses a shallow checkout instead of guessing', () => {
  const r = scratchRepo();
  r.commit('packages/ui/a', 'feat(ui): a');
  r.commit('packages/ui/b', 'feat(ui): b');
  const shallow = mkdtempSync(join(tmpdir(), 'voidable-release-'));
  scratch.push(shallow);
  execFileSync('git', ['clone', '-q', '--depth', '1', `file://${r.dir}`, shallow], { stdio: 'pipe' });
  const run = () => execFileSync('node', [join(here, 'version.mjs'), 'compatible-since', '0.9.0'], { stdio: 'pipe', env: { ...process.env, VOIDABLE_RELEASE_GIT_DIR: shallow } });
  assert.throws(run, /shallow/);
});
