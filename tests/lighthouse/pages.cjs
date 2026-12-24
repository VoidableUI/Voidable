// SPDX-License-Identifier: MIT
// The pages Lighthouse loads, as paths of the built docs site.

/** Docs pages: the home page and one of each kind. */
const DOCS = [
  '/',
  '/getting-started/installation/',
  '/components/button/',
  '/components/table/',
  '/guides/forms/',
];

/** The reference screens, each by URL (docs/src/pages/theme/preview.astro). */
const SCREENS = ['overview', 'table', 'form', 'settings', 'live'].map((id) => `/theme/preview/?screen=${id}`);

/**
 * The runs of LHCI. They go side by side to stay fast, and each has a directory
 * of its own because LHCI merges two results of one URL into one.
 */
const RUNS = {
  docs: { form: 'mobile', pages: DOCS },
  'screens-mobile': { form: 'mobile', pages: SCREENS },
  'screens-desktop': { form: 'desktop', pages: SCREENS },
};

module.exports = { DOCS, SCREENS, RUNS };
