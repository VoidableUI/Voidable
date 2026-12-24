// SPDX-License-Identifier: MIT
// Turns LHCI's results into one test result per audit per page: JUnit XML, the
// job summary, and an error annotation for each audit that failed.
import { appendFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { WARN, OFF, OFF_ON_SCREENS } = require('./levels.cjs');
const { SCREENS, RUNS } = require('./pages.cjs');

/** Audits that pass when what they look for is missing, which here is a failure: { id: what is missing }. */
export const REQUIRED = { 'llms-txt': 'the build has no /llms.txt' };

const pathOf = (url) => {
  const { pathname, search } = new URL(url);
  return pathname + search;
};

/** Up to five offending items of an audit, as short lines. */
function evidence(audit) {
  // The items of a `list` hold tables of their own.
  const items = (audit?.details?.items ?? []).flatMap((item) => item.value?.items ?? [item]);
  const lines = items.slice(0, 5).map((item) => {
    const node = item.node ?? item.element;
    if (node?.snippet) return [item.description, node.selector, node.snippet, node.explanation].filter(Boolean).join('\n    ');
    return JSON.stringify(item).slice(0, 400);
  });
  if (items.length > 5) lines.push(`and ${items.length - 5} more`);
  return lines;
}

/**
 * One case per audit per page.
 * @param {string} name an entry of RUNS (pages.cjs)
 * @param {object[]} lhrs Lighthouse results
 * @param {object[]} assertions LHCI's assertion results, passed ones included
 * @returns {{ form: string, page: string, audit: string, title: string, status: 'passed'|'failed'|'warned'|'skipped', detail: string }[]}
 */
export function toCases(name, lhrs, assertions) {
  const { form, pages } = RUNS[name];
  const cases = [];
  for (const page of pages) {
    const lhr = lhrs.find((l) => pathOf(l.finalDisplayedUrl ?? l.finalUrl) === page);
    if (!lhr) {
      cases.push({ form, page, audit: 'page-loads', title: 'Lighthouse has a result for the page', status: 'failed', detail: 'no result: the page redirected, or Lighthouse did not finish' });
      continue;
    }
    if (lhr.runtimeError) cases.push({ form, page, audit: 'page-loads', title: 'Lighthouse has a result for the page', status: 'failed', detail: lhr.runtimeError.message });

    // An audit may have two assertions (a score and a number of items): one case.
    const byAudit = Map.groupBy(assertions.filter((r) => pathOf(r.url) === page), (r) => r.auditId);
    for (const [id, results] of byAudit) {
      const audit = lhr.audits[id];
      const missing = audit?.scoreDisplayMode === 'notApplicable' ? REQUIRED[id] : undefined;
      const broken = results.filter((r) => !r.passed);
      const passed = !broken.length && !missing;
      const detail = passed
        ? ''
        : [missing, audit?.displayValue, audit?.explanation, audit?.errorMessage, ...broken.map((r) => r.message ?? `${r.name} ${r.operator} ${r.expected}, found ${r.actual}`), ...evidence(audit)].filter(Boolean).join('\n');
      cases.push({ form, page, audit: id, title: audit?.title ?? id, status: passed ? 'passed' : !missing && results[0].level === 'warn' ? 'warned' : 'failed', detail });
    }

    const off = SCREENS.includes(page) ? { ...OFF, ...OFF_ON_SCREENS } : OFF;
    for (const id of Object.keys(lhr.audits).filter((id) => !byAudit.has(id))) {
      const reason = off[id];
      cases.push({ form, page, audit: id, title: lhr.audits[id].title, status: reason ? 'skipped' : 'failed', detail: reason ?? 'this audit has no assertion and no reason in tests/lighthouse/levels.cjs' });
    }
  }
  return cases;
}

const xml = (s) =>
  String(s)
    // Characters XML 1.0 does not allow, which a snippet of a page may hold.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const count = (cases, status) => cases.filter((c) => c.status === status).length;

/** The suites of a JUnit file: one per page and form factor. */
const suites = (cases) => Map.groupBy(cases, (c) => `${c.page} (${c.form})`);

export function toJUnit(cases) {
  const body = [...suites(cases)].map(([name, list]) => {
    const tests = list.map((c) => {
      const open = `    <testcase classname="${xml(name)}" name="${xml(`${c.audit}: ${c.title}`)}"`;
      if (c.status === 'passed') return `${open}/>`;
      const inner = {
        failed: `<failure message="${xml(c.detail.split('\n')[0])}">${xml(c.detail)}</failure>`,
        skipped: `<skipped message="${xml(c.detail)}"/>`,
        warned: `<system-out>${xml(`warning (${WARN[c.audit] ?? 'not a failure'})\n${c.detail}`)}</system-out>`,
      }[c.status];
      return `${open}>${inner}</testcase>`;
    });
    return `  <testsuite name="${xml(name)}" tests="${list.length}" failures="${count(list, 'failed')}" skipped="${count(list, 'skipped')}">\n${tests.join('\n')}\n  </testsuite>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="lighthouse" tests="${cases.length}" failures="${count(cases, 'failed')}" skipped="${count(cases, 'skipped')}">\n${body.join('\n')}\n</testsuites>\n`;
}

const cell = (s) => s.replace(/\s+/g, ' ').replace(/\|/g, '\\|').replace(/</g, '&lt;');

export function toMarkdown(cases) {
  const lines = ['## Lighthouse', '', '| Page | Form factor | Passed | Failed | Warnings | Off |', '| --- | --- | ---: | ---: | ---: | ---: |'];
  for (const list of suites(cases).values()) {
    lines.push(`| \`${list[0].page}\` | ${list[0].form} | ${['passed', 'failed', 'warned', 'skipped'].map((s) => count(list, s)).join(' | ')} |`);
  }
  for (const [status, heading] of [['failed', 'Failed'], ['warned', 'Warnings']]) {
    const list = cases.filter((c) => c.status === status);
    if (!list.length) continue;
    lines.push('', `### ${heading}`, '', '| Audit | Page | Found |', '| --- | --- | --- |');
    for (const c of list) lines.push(`| \`${c.audit}\` | \`${c.page}\` (${c.form}) | ${cell(c.detail.split('\n')[0])} |`);
  }
  return `${lines.join('\n')}\n`;
}

/** A GitHub error annotation for a failed case (its message is one line, so newlines are escaped). */
export const annotation = (c) =>
  `::error title=${`Lighthouse ${c.audit}`.replace(/[:,]/g, ' ')}::${`${c.page} (${c.form}): ${c.title}\n${c.detail}`.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`;

const json = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** Read the results LHCI left in `<out>/<run>/.lighthouseci`; an unreadable directory gives none. */
function read(out, name) {
  const dir = join(out, name, '.lighthouseci');
  try {
    const lhrs = readdirSync(dir).filter((f) => /^lhr-.*\.json$/.test(f)).map((f) => json(join(dir, f)));
    return { lhrs, assertions: json(join(dir, 'assertion-results.json')) };
  } catch (e) {
    console.error(`lighthouse: no results for ${name}: ${e.message}`);
    return { lhrs: [], assertions: [] };
  }
}

/** Write junit.xml and summary.md, print the verdict, and return the number of failures. */
export function report(out, names) {
  const cases = names.flatMap((name) => {
    const { lhrs, assertions } = read(out, name);
    return toCases(name, lhrs, assertions);
  });
  writeFileSync(join(out, 'junit.xml'), toJUnit(cases));
  const summary = toMarkdown(cases);
  writeFileSync(join(out, 'summary.md'), summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);

  for (const c of cases) {
    if (c.status === 'warned') console.log(`warning  ${c.audit}  ${c.page} (${c.form})  ${c.detail.split('\n')[0]}`);
  }
  const failed = cases.filter((c) => c.status === 'failed');
  for (const c of failed) console.log(process.env.GITHUB_ACTIONS ? annotation(c) : `FAILED   ${c.audit}  ${c.page} (${c.form}): ${c.title}\n${c.detail.replace(/^/gm, '    ')}`);
  console.log(`lighthouse: ${count(cases, 'passed')} passed, ${failed.length} failed, ${count(cases, 'warned')} warnings, ${count(cases, 'skipped')} off (tmp/lighthouse/junit.xml, summary.md)`);
  return failed.length;
}
