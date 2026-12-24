// SPDX-License-Identifier: MIT
//
// Holds manifest.json to the vendored upstream text, one to one, and to the
// specs it names. `mise run test:conformance` runs it (part of `mise run ci`);
// it needs no browser: Playwright only lists its tests.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, test } from 'node:test';
import { hash, parseCases, parseExpectations, readIndex, readManifest, root, upstreamCases, upstreamRecommendations } from './lib.mjs';

const suite = join(root, '..');
const manifest = readManifest();
const index = readIndex();
const entries = [...manifest.recommendations, ...manifest.cases];

/** Every test Playwright would run on Chromium: { spec, title, line }. */
let listed;
before(() => {
  const out = execFileSync(join(suite, 'node_modules/.bin/playwright'), ['test', '--list', '--reporter=json', '--project=chromium'], {
    cwd: suite,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    // The config leaves out browsers that are not installed; listing needs none.
    env: { ...process.env, VOID_RESOLVED_BROWSERS: 'chromium' },
  });
  listed = [];
  const walk = (node, titles) => {
    for (const s of node.specs ?? []) listed.push({ spec: s.file, title: [...titles, s.title].join(' › '), line: s.line });
    for (const s of node.suites ?? []) walk(s, [...titles, s.title]);
  };
  const report = JSON.parse(out);
  assert.deepEqual(report.errors, [], 'Playwright could not load the specs');
  for (const file of report.suites) walk(file, []);
});

const find = ({ spec, title, id }) => listed.filter((t) => t.spec === spec && (id ? new RegExp(`(^| › )${id}: `).test(t.title) : t.title === title));

/** The source of the test that starts at `line`, up to the next test. */
function bodyOf({ spec, line }) {
  const lines = readFileSync(join(suite, spec), 'utf8').split('\n').slice(line - 1);
  const next = lines.findIndex((l, i) => i > 0 && /^\s*test(\.describe)?\(/.test(l));
  return lines.slice(0, next < 0 ? undefined : next).join('\n');
}

const difference = (a, b) => a.filter((x) => !b.includes(x));

describe('the manifest and the vendored upstream text', () => {
  test('every upstream guide has a decision, and every decision a guide', () => {
    assert.deepEqual(difference(Object.keys(index), Object.keys(manifest.guides)), [], 'upstream guides without an entry in "guides"');
    assert.deepEqual(difference(Object.keys(manifest.guides), Object.keys(index)), [], '"guides" entries upstream no longer has');
    for (const [id, g] of Object.entries(manifest.guides)) {
      assert.ok(['mapped', 'pending', 'n/a'].includes(g.status), `${id}: unknown status ${g.status}`);
      if (g.status === 'n/a') assert.ok(g.reason?.trim(), `${id}: n/a needs a reason`);
    }
  });

  test('the text of every mapped guide is vendored, unchanged', () => {
    for (const [id, g] of Object.entries(manifest.guides)) {
      if (g.status !== 'mapped') continue;
      const text = readFileSync(join(root, 'vendor/modern-web-guidance/guides', id, 'expectations.md'), 'utf8');
      assert.equal(hash(text), index[id].hash, `${id}: not the text of the pinned commit; run scripts/vendor.mjs`);
      assert.equal(parseExpectations(text).length, index[id].recommendations, id);
    }
  });

  for (const [what, upstream, mine] of [
    ['recommendation', upstreamRecommendations(Object.keys(manifest.guides).filter((g) => manifest.guides[g].status === 'mapped')), manifest.recommendations],
    ['Custom Elements Everywhere case', upstreamCases(), manifest.cases],
  ]) {
    test(`every ${what} has one entry, and every entry a ${what}`, () => {
      const line = ({ id, text }) => `${id} ${text}`;
      assert.ok(upstream.length > 0);
      assert.deepEqual(difference(upstream.map(line), mine.map(line)), [], 'upstream has these, the manifest does not');
      assert.deepEqual(difference(mine.map(line), upstream.map(line)), [], 'the manifest has these, upstream does not');
      assert.equal(new Set(mine.map((e) => e.id)).size, mine.length, 'an id appears twice');
    });
  }
});

describe('the manifest and the specs', () => {
  test('every entry has a known status and what it needs', () => {
    for (const e of entries) {
      assert.ok(['covered', 'test', 'failing', 'n/a'].includes(e.status), `${e.id}: unknown status ${e.status}`);
      if (e.status === 'n/a' || e.status === 'failing') assert.ok(e.reason?.trim() && !e.reason.includes('\n'), `${e.id}: ${e.status} needs a one-line reason`);
      if (e.status === 'n/a') assert.equal(e.tests, undefined, `${e.id}: n/a names no test`);
      else assert.ok(e.tests?.length, `${e.id}: names no test`);
      const inSuite = (e.tests ?? []).map((t) => t.spec.startsWith('conformance/specs/'));
      assert.ok(e.status === 'covered' ? !inSuite.includes(true) : !inSuite.includes(false), `${e.id}: "covered" names specs/, "test" and "failing" name conformance/specs/`);
    }
  });

  test('every test an entry names exists', () => {
    const missing = entries.flatMap((e) => (e.tests ?? []).filter((t) => find(t).length !== 1).map((t) => `${e.id}: ${t.spec} › ${t.title ?? t.id} (${find(t).length} found)`));
    assert.deepEqual(missing, []);
  });

  // A failing entry may also name tests of the part that works.
  test('"failing" and expectedFailure() go together', () => {
    const marked = (e) => (e.tests ?? []).flatMap(find).some((t) => bodyOf(t).includes('expectedFailure('));
    assert.deepEqual(entries.filter((e) => marked(e) !== (e.status === 'failing')).map((e) => `${e.id} is "${e.status}"`), []);
  });

  test('every test of the suite belongs to an entry', () => {
    const named = new Set(entries.flatMap((e) => (e.tests ?? []).flatMap(find)));
    assert.deepEqual(listed.filter((t) => t.spec.startsWith('conformance/') && !named.has(t)).map((t) => t.title), []);
  });
});

describe('reading the upstream files', () => {
  test('nested items, numbered items and comments', () => {
    assert.deepEqual(parseExpectations('# T\n\n- One\n  - nested\n  more\n<!-- - no -->\n1. Two\n* Three\n## Next\ntext\n'), ['One - nested more', 'Two', 'Three']);
  });

  test('cases that are commented out are not cases', () => {
    assert.deepEqual(parseCases(`it("a b", function () {\n  // it('c', function() {\n  it('d', async () => {`, 'basic').map((c) => c.name), ['a b', 'd']);
  });
});
