// SPDX-License-Identifier: MIT
// The report: one case per audit per page, and no way to pass without a result.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { annotation, toCases, toJUnit, toMarkdown } from './report.mjs';

const { RUNS } = createRequire(import.meta.url)('./pages.cjs');
const base = 'http://localhost:4000';
const pass = { title: 'Fine', score: 1, scoreDisplayMode: 'binary' };

/** Results for every page of a run; `audits` replaces the audits of the first page. */
function results(name, audits, assertions) {
  const urls = RUNS[name].pages.map((p) => base + p);
  return [
    name,
    urls.map((finalDisplayedUrl, i) => ({ finalDisplayedUrl, audits: i ? { doctype: pass } : audits })),
    urls.flatMap((url, i) => (i ? [{ auditId: 'doctype', level: 'error', passed: true }] : assertions).map((a) => ({ name: 'minScore', operator: '>=', expected: 0.9, actual: a.passed ? 1 : 0, ...a, url }))),
  ];
}
const statuses = (cases) => Object.fromEntries(cases.filter((c) => c.page === cases[0].page).map((c) => [c.audit, c.status]));

test('each audit is one case: passed, failed, a warning, or off with its reason', () => {
  const cases = toCases(...results('docs',
    { doctype: pass, 'image-alt': { ...pass, score: 0 }, 'speed-index': { ...pass, score: 0.4 }, 'csp-xss': { ...pass, score: null } },
    [{ auditId: 'doctype', level: 'error', passed: true }, { auditId: 'image-alt', level: 'error', passed: false }, { auditId: 'speed-index', level: 'warn', passed: false }]));
  assert.deepEqual(statuses(cases), { doctype: 'passed', 'image-alt': 'failed', 'speed-index': 'warned', 'csp-xss': 'skipped' });
  assert.match(cases.find((c) => c.audit === 'csp-xss').detail, /header/);
});

test('two assertions on one audit are one case, and either fails it', () => {
  const items = [{ node: { selector: 'table > caption', snippet: '<caption role="caption">' } }];
  const cases = toCases(...results('docs', { 'aria-allowed-role': { ...pass, scoreDisplayMode: 'informative', details: { items } } }, [
    { auditId: 'aria-allowed-role', level: 'error', passed: true },
    { auditId: 'aria-allowed-role', level: 'error', passed: false, name: 'maxLength', operator: '<=', expected: 0, actual: 1 },
  ])).filter((c) => c.audit === 'aria-allowed-role');
  assert.equal(cases.length, 1);
  assert.equal(cases[0].status, 'failed');
  assert.match(cases[0].detail, /table > caption/);
});

test('a missing llms.txt fails, though Lighthouse calls it not applicable', () => {
  const cases = toCases(...results('docs', { 'llms-txt': { ...pass, score: null, scoreDisplayMode: 'notApplicable' } }, [{ auditId: 'llms-txt', level: 'error', passed: true }]));
  assert.equal(statuses(cases)['llms-txt'], 'failed');
});

test('a page without a result fails, and so does an audit nobody asserted or explained', () => {
  for (const name of Object.keys(RUNS)) {
    const none = toCases(name, [], []);
    assert.equal(none.length, RUNS[name].pages.length);
    assert.ok(none.every((c) => c.status === 'failed'));
  }
  assert.equal(statuses(toCases(...results('docs', { 'brand-new-audit': pass }, [])))['brand-new-audit'], 'failed');
});

test('search audits are off on the reference screens and not on the docs', () => {
  const audits = { canonical: pass };
  assert.equal(statuses(toCases(...results('screens-desktop', audits, []))).canonical, 'skipped');
  assert.equal(statuses(toCases(...results('docs', audits, []))).canonical, 'failed');
});

test('the JUnit file, the summary and the annotations survive markup in a snippet', () => {
  const c = { form: 'mobile', page: '/', audit: 'image-alt', title: 'Images, all: "alt"', status: 'failed', detail: 'found 0\n<img src="a|b.png">\u0007 100%' };
  const junit = toJUnit([c]);
  assert.match(junit, /<testsuite name="\/ \(mobile\)" tests="1" failures="1" skipped="0">/);
  assert.match(junit, /&lt;img src=&quot;a\|b\.png&quot;&gt; 100%/);
  assert.match(toMarkdown([c]), /\| `image-alt` \| `\/` \(mobile\) \| found 0 \|/);
  assert.equal(annotation(c).split('\n').length, 1);
  assert.match(annotation(c), /^::error title=Lighthouse image-alt::.*%0A.*100%25$/);
});
