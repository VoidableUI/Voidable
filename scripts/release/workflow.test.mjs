// SPDX-License-Identifier: MIT
// The shape of the release workflow's job graph. The voidable binaries are an
// addition that must never gate, delay or roll back a package publish, so the
// graph is pinned here: the package jobs keep exactly the needs they had, and
// nothing depends on the binary jobs. Run with: mise run release:test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const file = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.github', 'workflows', 'release.yml');
const text = readFileSync(file, 'utf8');

/** Jobs of the workflow: { name: { needs: [...], text } }. A line-based reading is enough: the file is regular. */
function jobs() {
  const body = text.slice(text.indexOf('\njobs:\n') + 6);
  const out = {};
  let cur = null;
  for (const line of body.split('\n')) {
    const head = /^ {2}([a-z][a-z0-9-]*):\s*$/.exec(line);
    if (head) {
      cur = { name: head[1], needs: [], text: '' };
      out[cur.name] = cur;
    }
    if (!cur) continue;
    cur.text += `${line}\n`;
    const needs = /^ {4}needs: \[([^\]]*)\]\s*$/.exec(line);
    if (needs) cur.needs = needs[1].split(',').map((s) => s.trim()).filter(Boolean);
  }
  return out;
}

const J = jobs();
const BINARY_JOBS = ['binaries', 'binaries-attach'];

function ancestors(name, seen = new Set()) {
  for (const n of J[name].needs) {
    if (!seen.has(n)) {
      seen.add(n);
      ancestors(n, seen);
    }
  }
  return seen;
}

test('the publishing jobs keep the needs they had', () => {
  assert.deepEqual(J.tag.needs, ['plan', 'ci']);
  assert.deepEqual(J['npm-core'].needs, ['plan', 'tag']);
  assert.deepEqual(J['npm-adapters'].needs, ['plan', 'npm-core']);
  assert.deepEqual(J.gem.needs, ['plan', 'npm-adapters']);
  assert.deepEqual(J.hex.needs, ['plan', 'npm-adapters']);
  assert.deepEqual(J.composer.needs, ['plan', 'npm-adapters']);
  assert.deepEqual(J['github-release'].needs, ['plan', 'npm-core', 'npm-adapters', 'gem', 'hex', 'composer']);
  assert.deepEqual(J['pages-build'].needs, ['plan', 'ci', 'github-release']);
  assert.deepEqual(J['pages-deploy'].needs, ['plan', 'pages-build']);
});

test('every job that stamps its checkout, which has no history, gets the oldest compatible version from the plan', () => {
  assert.match(J.plan.text, /compatible_since: \$\{\{ steps\.plan\.outputs\.compatible_since \}\}/);
  for (const name of ['npm-core', 'npm-adapters', 'gem', 'hex', 'binaries']) {
    assert.ok(J[name].text.includes('COMPATIBLE_SINCE: ${{ needs.plan.outputs.compatible_since }}'), name);
  }
});

test('Pages deploys only after the check, made in the same job, that no newer version is released', () => {
  const steps = J['pages-deploy'].text.split(/^(?= {6}- )/m).slice(1);
  const check = steps.findIndex((s) => s.includes('run: scripts/release/pages-check.sh'));
  const deploy = steps.findIndex((s) => s.includes('uses: actions/deploy-pages@'));
  assert.ok(check >= 0 && check < deploy);
  assert.match(steps[check], /\n {8}id: check\n/);
  assert.ok(steps[check].includes("TAG: ${{ needs.plan.outputs.release == 'true' && needs.plan.outputs.tag || needs.plan.outputs.previous_tag }}"));
  assert.doesNotMatch(steps[check], /continue-on-error/);
  assert.match(steps[deploy], /\n {8}if: steps\.check\.outputs\.deploy == 'true'\n/);
});

test('no job but the binary jobs depends, directly or not, on a binary job', () => {
  for (const name of Object.keys(J)) {
    if (BINARY_JOBS.includes(name)) continue;
    const up = ancestors(name);
    for (const b of BINARY_JOBS) assert.ok(!up.has(b), `${name} depends on ${b}`);
  }
});

test('binaries starts beside npm-core: it needs only plan and tag', () => {
  assert.deepEqual(J.binaries.needs, ['plan', 'tag']);
  assert.ok(!ancestors('binaries').has('npm-core'));
});

test('binaries-attach waits for the release and the build, and runs only when both succeeded', () => {
  assert.deepEqual(J['binaries-attach'].needs.slice().sort(), ['binaries', 'github-release', 'plan']);
  assert.match(J['binaries-attach'].text, /!cancelled\(\)/);
  assert.match(J['binaries-attach'].text, /needs\.github-release\.result == 'success'/);
  assert.match(J['binaries-attach'].text, /needs\.binaries\.result == 'success'/);
});

test('the release job does not download the binaries artifact', () => {
  assert.match(J['github-release'].text, /pattern: release-\*/);
  assert.match(J.binaries.text, /name: binaries-dist/);
  assert.doesNotMatch(J.binaries.text, /name: release-/);
});

test('only the binaries job may write attestations, and upload only the attach job writes contents', () => {
  for (const [name, job] of Object.entries(J)) {
    if (name !== 'binaries') assert.doesNotMatch(job.text, /attestations: write/, name);
  }
  assert.match(J.binaries.text, /id-token: write/);
  assert.match(J.binaries.text, /attestations: write/);
  assert.match(J.binaries.text, /contents: read/);
  assert.doesNotMatch(J.binaries.text, /contents: write/);
  assert.match(J['binaries-attach'].text, /contents: write/);
  assert.doesNotMatch(J['binaries-attach'].text, /id-token/);
});

test('every action is pinned to a commit SHA with a version comment', () => {
  const uses = [...text.matchAll(/^\s*(?:- )?uses: (\S+)(.*)$/gm)].filter((m) => !m[1].startsWith('./'));
  assert.ok(uses.length > 10);
  for (const [, ref, rest] of uses) {
    assert.match(ref, /@[0-9a-f]{40}$/, `${ref} is not pinned to a SHA`);
    assert.match(rest, /# \S+/, `${ref} has no version comment`);
  }
});

test('every mise-action step installs its tools without a cache', () => {
  // The action caches by default, and does not check the tools it restores.
  // Split into steps, so one step's setting cannot stand in for another's.
  const steps = Object.entries(J).flatMap(([name, job]) =>
    job.text.split(/^(?= {6}- )/m).filter((s) => /^\s*(?:- )?uses: jdx\/mise-action@/m.test(s)).map((s) => [name, s]));
  assert.equal(steps.length, [...text.matchAll(/uses: jdx\/mise-action@/g)].length, 'every mise-action step is read');
  assert.ok(steps.length > 0);
  for (const [name, step] of steps) {
    assert.match(step, /^ {8}with:\n(?: {10}.*\n)*? {10}cache: false\s*$/m, `the mise-action step of ${name} must set cache: false`);
  }
});

test('the tag job runs the breaking-change guard before tagging, with the owner-only override', () => {
  const t = J.tag.text;
  const guard = t.indexOf('.mise/tasks/check/breaking "$PREVIOUS_TAG..HEAD"');
  const root = t.indexOf('.mise/tasks/check/breaking "$root..HEAD"');
  const tagging = t.indexOf('scripts/release/tag.sh');
  assert.ok(guard > 0, 'tag job checks previous_tag..HEAD');
  assert.ok(root > 0, 'tag job checks from the root commit when there is no previous tag');
  assert.ok(tagging > guard && tagging > root, 'the guard runs before scripts/release/tag.sh');
  assert.match(t, /PREVIOUS_TAG: \$\{\{ needs\.plan\.outputs\.previous_tag \}\}/);
  assert.match(t, /ALLOW_MAJOR_BUMP: \$\{\{ vars\.ALLOW_MAJOR_BUMP \}\}/);
  assert.doesNotMatch(t.slice(0, guard), /continue-on-error/, 'the guard is blocking');
});

test('ci.yml has a breaking-change job that sees full history', () => {
  const ci = readFileSync(join(dirname(file), 'ci.yml'), 'utf8');
  const job = ci.slice(ci.indexOf('\n  breaking-changes:\n'), ci.indexOf('\n  ci:\n'));
  assert.ok(job.length > 30, 'ci.yml has a breaking-changes job');
  assert.match(job, /fetch-depth: 0/);
  assert.match(job, /ALLOW_MAJOR_BUMP: \$\{\{ vars\.ALLOW_MAJOR_BUMP \}\}/);
  assert.match(job, /\.mise\/tasks\/check\/breaking "\$range"/);
  assert.doesNotMatch(job, /continue-on-error/);
});

test('the browser jobs run every Playwright project exactly once, and `browser` needs them', () => {
  const ci = readFileSync(join(dirname(file), 'ci.yml'), 'utf8');
  const job = ci.slice(ci.indexOf('\n  browser-engine:\n'), ci.indexOf('\n  browser:\n'));
  const entries = [...job.matchAll(/- browser: (\S+)\n +label: (.+)\n +args: (.+)\n +artifact: (\S+)\n/g)]
    .map(([, browser, label, args, artifact]) => ({ browser, label, args, artifact }));
  assert.equal(entries.length, job.match(/- browser: /g).length, 'every matrix entry was read');

  // The shards of each project, as the fractions "1/n" to "n/n"; the whole project is "1/1".
  const shards = {};
  for (const { browser, args } of entries) {
    // Without a project, or for perf without --no-deps, Playwright also runs the projects perf depends on.
    const m = /^--project=(chromium|firefox|webkit|perf)(?: --shard=(\d+\/\d+))?( --no-deps)?$/.exec(args);
    assert.ok(m, `"${args}" names one project`);
    assert.equal(browser, m[1] === 'perf' ? 'chromium' : m[1], `"${args}" runs on the browser the job installs`);
    assert.equal(Boolean(m[3]), m[1] === 'perf', `--no-deps is for perf: "${args}"`);
    (shards[m[1]] ??= []).push(m[2] ?? '1/1');
  }
  assert.deepEqual(Object.keys(shards).sort(), ['chromium', 'firefox', 'perf', 'webkit']);
  for (const [project, got] of Object.entries(shards)) {
    assert.deepEqual(got.sort(), got.map((_, i) => `${i + 1}/${got.length}`), `the shards of ${project} are complete`);
  }

  for (const key of ['label', 'artifact']) assert.equal(new Set(entries.map((e) => e[key])).size, entries.length, `each ${key} is unique`);
  assert.match(job, /run: mise run test:browser -- \$\{\{ matrix\.args \}\}\n/);
  assert.match(job, /name: browser-test-results-\$\{\{ matrix\.artifact \}\}\n/);
  assert.match(ci, /\n {2}browser:\n {4}needs: \[browser-engine\]\n {4}if: always\(\)\n/);
  assert.match(ci, /"\$\{\{ needs\.browser-engine\.result \}\}" != "success"/);
});
