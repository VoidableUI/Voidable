// SPDX-License-Identifier: MIT
// Lighthouse CI: one run per page of the built docs, one assertion per audit.
// `mise run lighthouse` calls it once per entry of RUNS (pages.cjs), named by
// VOID_LH_RUN.
const { join } = require('node:path');
const { WARN, OFF, OFF_ON_SCREENS, INFORMATIVE } = require('./levels.cjs');
const { RUNS } = require('./pages.cjs');

const name = process.env.VOID_LH_RUN ?? 'docs';
const run = RUNS[name];
if (!run) throw new Error(`VOID_LH_RUN is "${name}"; use one of ${Object.keys(RUNS).join(', ')}`);

const each = (ids, level) => Object.fromEntries(ids.map((id) => [id, level]));

module.exports = {
  ci: {
    collect: {
      staticDistDir: join(__dirname, '../../docs/dist'),
      url: run.pages.map((path) => `http://localhost${path}`),
      numberOfRuns: 1,
      settings: {
        ...(run.form === 'desktop' ? { preset: 'desktop' } : {}),
        // Only this repository's own pages are loaded, and a CI runner or a
        // container often cannot start Chromium's sandbox.
        chromeFlags: '--no-sandbox',
      },
    },
    assert: {
      preset: 'lighthouse:all',
      includePassedAssertions: true,
      assertions: {
        ...each(INFORMATIVE, ['error', { minScore: 0.9, maxLength: 0 }]),
        ...each(Object.keys(WARN), 'warn'),
        ...each(Object.keys(OFF), 'off'),
        ...(name === 'docs' ? {} : each(Object.keys(OFF_ON_SCREENS), 'off')),
      },
    },
  },
};
