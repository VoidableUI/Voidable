// SPDX-License-Identifier: MIT
// The assertions against the Lighthouse that is installed (no browser).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const { WARN, OFF, OFF_ON_SCREENS, INFORMATIVE } = require('./levels.cjs');
const { ci } = require('./lighthouserc.cjs');

// Lighthouse and LHCI's presets are dependencies of @lhci/cli, not of the workspace.
const fromLhci = createRequire(require.resolve('@lhci/cli/src/cli.js'));
const core = dirname(fromLhci.resolve('lighthouse'));
const load = async (file) => (await import(pathToFileURL(join(core, file)).href)).default;
const preset = fromLhci('@lhci/utils/src/presets/all.js').assertions;
const { categories } = await load('config/default-config.js');
const idsOf = (category) => categories[category].auditRefs.map((r) => r.id);
const levelOf = (id) => [ci.assert.assertions[id] ?? preset[id] ?? 'none'].flat()[0];

test('every audit of every category is asserted, or has a reason not to be', () => {
  const all = new Set(Object.keys(categories).flatMap(idsOf));
  const unexplained = [...all].filter((id) => !OFF[id] && !['error', 'warn'].includes(levelOf(id)));
  assert.deepEqual(unexplained, []);
});

test('no level names an audit Lighthouse does not have', () => {
  const all = new Set(Object.keys(categories).flatMap(idsOf));
  for (const id of [...Object.keys({ ...WARN, ...OFF, ...OFF_ON_SCREENS }), ...INFORMATIVE]) assert.ok(all.has(id), id);
});

test('only performance audits are warnings, and no other category is softened', () => {
  const performance = new Set(idsOf('performance'));
  for (const id of Object.keys(WARN)) assert.ok(performance.has(id), id);
  for (const category of ['accessibility', 'best-practices', 'seo', 'agentic-browsing']) {
    for (const id of idsOf(category)) assert.ok(OFF[id] || levelOf(id) === 'error', `${category}: ${id} is ${levelOf(id)}`);
  }
});

test('only search audits are off on the reference screens alone', () => {
  const elsewhere = new Set(Object.keys(categories).filter((c) => c !== 'seo').flatMap(idsOf));
  for (const id of Object.keys(OFF_ON_SCREENS)) {
    assert.ok(idsOf('seo').includes(id), id);
    assert.ok(!elsewhere.has(id), `${id} also belongs to another category`);
  }
});

test('the informative accessibility audits are the ones Lighthouse marks so', async () => {
  const informative = [];
  for (const id of idsOf('accessibility').filter((id) => !OFF[id])) {
    const audit = await load(`audits/accessibility/${id}.js`);
    if (audit.meta.scoreDisplayMode === 'informative') informative.push(id);
  }
  assert.deepEqual([...INFORMATIVE].sort(), informative.sort());
});

test('Lighthouse gates neither CI nor a release', () => {
  for (const file of ['ci.yml', 'release.yml']) assert.doesNotMatch(readFileSync(join(root, '.github/workflows', file), 'utf8'), /lighthouse/i, file);
  assert.doesNotMatch(readFileSync(join(root, '.github/workflows/lighthouse.yml'), 'utf8'), /^\s*workflow_call:/m);
});
