// SPDX-License-Identifier: MIT
//
// Performance budgets for specs/perf.spec.ts. Adjust them here.
//
// Every time is compared with the same work on a published release, the baseline (baseline/package.json), in the
// same browser on the same machine, the two taking turns. There are no limits in milliseconds and no machine speed
// to scale them by. There were: a plain-DOM workload measured the machine and each figure was held to a multiple
// of it. But processors differ in more than one speed. In 59 CI runs of nearly the same code, 200 dialog cycles took
// 3.0 to 3.7 times that workload on some runners, 4.1 to 4.9 on others and 6.4 on one, each group steady in itself,
// and every other timed figure spread by 1.3 to 2.2 as well. No limit both allows that and catches a slowdown of 30 %.
//
// Work of a few milliseconds is timed without the frame it is painted in (`worked` in pages/perf.html). Ending on a
// frame made the search of a log read 0.93 or 1.4 from one round to the next, and hid a slower jump to its start.
//
// Moving the baseline: a figure may grow up to LIMIT times the baseline over any number of changes, so the baseline
// stays until there is a reason to move it, and is never moved only because a release came out. Reasons are
//   - a slowdown that is accepted: say which and why in the commit;
//   - an improvement: the run warns when a figure is under IMPROVED, because a slowdown of 30 % from there would pass;
//   - a new figure, whose component the baseline does not have yet: add it once a release has the component.
// Set the four versions in baseline/package.json to one release and run `mise run install`.

/** How many times the baseline's time a figure may take. Above it, it is measured again in a fresh browser, and fails when that is above it too. */
export const LIMIT = 1.15;

/** Under this many times the baseline's time, the run says to move the baseline. */
export const IMPROVED = 0.88;

/** How many times its reference a bundle size may be. */
export const SIZE_TOLERANCE = 1.5;

export const sizes = {
  /** Gzipped size of `import '@voidable/ui'` (everything, Lit included), minified. */
  // 69.9 -> 77.3 kB with the messages (issue 29): the English catalogue (about 100 strings and the plural and
  // number helpers), the registry and the wiring in the components that write words. fr and ar are separate
  // modules and are not in it; the shared base chunk and the single-component figure did not grow.
  // 77.3 -> 83.3 kB on the combined 0.12.0 tree (messages, key actions with the maps of every element, the table's
  // sorting, filtering and selection and its messages; the testing entry and the locales are separate), measured on
  // the build host on the integrated tree.
  // 83.3 -> 144.7 kB with the complete Unicode Emoji 18.0 catalog (1,923 emojis with CLDR names and keywords) in
  // `@voidable/ui/emoji-data`. The picker loads it with a dynamic import, which this measurement (esbuild without
  // `splitting`) inlines, so it counts here although an application's bundler splits it out: the packed catalog
  // is 33.2 kB gzipped against 4.2 kB for the 221-emoji subset before, on a root entry that measured about
  // 115 kB on master. Measured with scripts/release/bundle-size.mjs; the single-component figure (button) did not move.
  // 144.7 -> 145.7 kB on the tree with void-toolbar and void-compose-input-toolbar (the toolbar's roving focus and
  // its key map), re-measured with scripts/release/bundle-size.mjs after rebasing; the button figure did not move.
  rootEntryGzipKB: 145.7,
  /** Gzipped size of `import '@voidable/ui/components/button'` (one component, Lit included), minified. */
  // 10.1 -> 10.6 kB on the combined tree: the button reads its key map and the shared resolver (key actions).
  singleComponentGzipKB: 10.6,
};

/** Leak limits for the 200 dialog cycles (absolute, not scaled). */
export const leaks = {
  nodeGrowth: 0,
  heapGrowthKB: 512,
};

/** The longest the page may be blocked while a worker reads that STL or G-code, in ms (absolute, not scaled; measured 12 to 17). */
export const modelMillionBlockedMs = 50;
