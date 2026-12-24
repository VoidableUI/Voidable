// SPDX-License-Identifier: MIT
// What each Lighthouse audit counts for. LHCI's `lighthouse:all` preset makes
// every audit an `error`; this file holds the exceptions, each with its reason
// in one line. `levels.test.mjs` fails when an audit of a category has neither
// an assertion nor a reason here, so a new Lighthouse cannot add one unseen.

/** Performance audits report and never fail: the pages are static, and tests/browser/specs/perf.spec.ts is the gate. */
const PERFORMANCE = 'performance is measured by tests/browser/specs/perf.spec.ts; on a shared runner it only informs';

/** Audits that are only a warning: { id: reason }. */
const WARN = Object.fromEntries(
  [
    'bf-cache',
    'bootup-time',
    'cache-insight',
    'document-latency-insight',
    'duplicated-javascript-insight',
    'first-contentful-paint',
    'font-display-insight',
    'forced-reflow-insight',
    'image-delivery-insight',
    'interactive',
    'largest-contentful-paint',
    'lcp-discovery-insight',
    'legacy-javascript-insight',
    'long-tasks',
    'mainthread-work-breakdown',
    'max-potential-fid',
    'modern-http-insight',
    'non-composited-animations',
    'redirects',
    'render-blocking-insight',
    'server-response-time',
    'speed-index',
    'total-blocking-time',
    'total-byte-weight',
    'unminified-css',
    'unminified-javascript',
    'unsized-images',
    'unused-css-rules',
    'unused-javascript',
    'viewport-insight',
  ].map((id) => [id, PERFORMANCE]),
);

const HEADER = 'a response header of the host (GitHub Pages), not of the build; the local server sends none';
const MANUAL = 'a manual check: Lighthouse lists it and never scores it';
const DIAGNOSTIC = 'data for the report, with no pass or fail';
const DUPLICATE = 'explains a metric that is asserted under its own name';
const TOOLS = 'the pages register no WebMCP tools, and the audit only lists them';

/** Audits that are not asserted: { id: reason }. */
const OFF = {
  // Best practices
  'csp-xss': HEADER,
  'has-hsts': HEADER,
  'origin-isolation': HEADER,
  'clickjacking-mitigation': HEADER,
  'trusted-types-xss': HEADER,
  'redirects-http': 'HTTPS is the host\'s; the build is served from http://localhost',
  baseline: 'lists the web features a page uses, with no pass or fail; the browser support guide states the floor',
  'js-libraries': DIAGNOSTIC,

  // Agentic browsing
  'webmcp-form-coverage': TOOLS,
  'webmcp-registered-tools': TOOLS,

  // Accessibility and SEO: manual checks
  'focusable-controls': MANUAL,
  'interactive-element-affordance': MANUAL,
  'logical-tab-order': MANUAL,
  'visual-order-follows-dom': MANUAL,
  'focus-traps': MANUAL,
  'managed-focus': MANUAL,
  'use-landmarks': MANUAL,
  'offscreen-content-hidden': MANUAL,
  'custom-controls-labels': MANUAL,
  'custom-controls-roles': MANUAL,
  'structured-data': MANUAL,

  // Performance
  'interaction-to-next-paint': 'needs a user interaction; a page load has none',
  'inp-breakdown-insight': 'needs a user interaction; a page load has none',
  'cls-culprits-insight': DUPLICATE,
  'dom-size-insight': DUPLICATE,
  'layout-shifts': DUPLICATE,
  'lcp-breakdown-insight': DUPLICATE,
  'network-dependency-tree-insight': DUPLICATE,
  'third-parties-insight': DUPLICATE,
  diagnostics: DIAGNOSTIC,
  'final-screenshot': DIAGNOSTIC,
  'main-thread-tasks': DIAGNOSTIC,
  metrics: DIAGNOSTIC,
  'network-requests': DIAGNOSTIC,
  'network-rtt': DIAGNOSTIC,
  'network-server-latency': DIAGNOSTIC,
  'resource-summary': DIAGNOSTIC,
  'screenshot-thumbnails': DIAGNOSTIC,
  'script-treemap-data': DIAGNOSTIC,
  'user-timings': DIAGNOSTIC,
};

/** Search audits, asserted on the docs pages and off on the reference screens: { id: reason }. */
const NOINDEX = 'the theme preview is noindex on purpose; search audits run on the docs pages';
const OFF_ON_SCREENS = Object.fromEntries(
  ['canonical', 'crawlable-anchors', 'hreflang', 'http-status-code', 'is-crawlable', 'link-text', 'meta-description', 'robots-txt'].map((id) => [id, NOINDEX]),
);

/**
 * Accessibility audits Lighthouse calls informative: it scores them 1 even when
 * it lists offending elements, so a score alone never fails them. These are also
 * asserted to list nothing. `levels.test.mjs` compares the list with Lighthouse.
 */
const INFORMATIVE = [
  'aria-allowed-role',
  'bypass',
  'duplicate-id-aria',
  'empty-heading',
  'form-field-multiple-labels',
  'frame-title-unique',
  'identical-links-same-purpose',
  'image-redundant-alt',
  'table-duplicate-name',
  'th-has-data-cells',
  'video-caption',
];

module.exports = { WARN, OFF, OFF_ON_SCREENS, INFORMATIVE };
