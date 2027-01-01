// SPDX-License-Identifier: MIT
//
// Performance budgets for specs/perf.spec.ts. Adjust them here.
//
// `reference` is what the workload measured on the machine the budgets were
// set on (median of several runs), together with `calibrationMs`, a plain-DOM
// workload measured on that same machine. The calibration runs again right
// before and after every sample (`paired` in perf.spec.ts) and the median of
// sample / calibration is judged; on a slower or busier machine (a CI runner)
// each timing budget is scaled by how much slower that calibration is, so
// the budget tracks the code, not the hardware. It is never scaled down.
//
// A test fails when the measurement exceeds reference * TOLERANCE (scaled).
// 1.5 catches a regression of about half again without failing on noise.

export const TOLERANCE = 1.5;

/** Plain-DOM calibration workload on the reference machine, in ms. */
export const calibrationMs = 80;

// Re-baselined 2026-11-26 against master after 194 further commits (the shared build host, 32 cores,
// Playwright Chromium; the calibration there is about 177 ms against 80 here, so every run's timings
// were divided by that run's own calibration and rescaled to calibrationMs: medians of four runs,
// rounded up). Before: 65, 72, 115, 40 and 330 ms; 59.5 and 11.6 kB. The calibration now runs in an
// unstyled iframe: in the page it timed the theme's style cost on native buttons and inputs, which
// tripled as the theme grew, so scaled budgets had stopped tracking the machine.
// Re-measured after #77 (same host, master and the change measured back to back, medians of three to five
// quiet runs, normalised the same way). Old budget -> master measured now -> now: table first render
// 114 -> 116 -> 105 ms; 1,000 mixed 62 -> 78 -> 73 ms; Turbo morph 37 -> 40 -> 40 ms; select 33 -> 42 -> 41 ms
// (raw); dialog 276 -> 314 -> 318 ms; root entry 67.8 -> 69.6 -> 69.9 kB; button 15.1 -> 15.1 -> 10.0 kB.
// The old timing figures were re-measured because the host changed, not the code: they were set on a 32-core
// c5ad.8xlarge, and this session's host is 16 vCPUs (Xeon Platinum 8124M, calibration about 170 ms). Commit
// d7c26f8, where the old figures were set, measured back to back here (medians of five, normalised) gives
// mixed 71, table 117.5, morph 40.6, dialog 333 ms and select 38 ms raw: the same as master (78, 116, 40,
// 314, 42), against the old 62, 114, 37, 276 and 33. A different CPU changes the ratio of the plain-DOM
// calibration to the workloads, so normalising does not make budgets portable between host types; re-measure
// d7c26f8 and master together when the host changes. A GitHub runner (calibration about 97 ms, scale 1.2,
// gh-browser-81 log) read mixed 67, table 131, morph 50 ms and select 30.7 ms raw: the old budgets passed
// all but the morph narrowly (60 of 67 ms) and, normalised at 15 ms, the select failed; the new ones pass
// all with room. Only the differences between master and now are the change: the table 9% and
// the mixed page 7% faster (the scoped reset no longer lists the part tags, a parts controller registers its
// observer once), the button 5.1 kB smaller (projection.ts loads only where used). The table is still well above
// its 72 ms of before the parts: about 40% of it is the browser's style and layout of 2,000 theme-styled cells
// and the rest is the components' own connect and update work.
// Tightened after the one-tag-per-rule scoped reset (#77): the 500-row table's cold first render, master and the change back to back
// on the build host (11 rounds, medians), went from 178.7 to 158.7 ms (11% faster; style recalculation 44.7 to 22.9 ms), and the perf
// spec on that change read 125.7 ms at calibration 106 ms (94.5 ms normalised). 105 -> 95 ms. The host type differs from the one the
// other figures were set on (calibration 106 against about 170 ms), so only this figure moved; the others stay until re-measured together.
// Moves, measured on one host with the old and the new commit: the 500-row table's first render
// grew about 50% (most likely the dropdown menu in each row is now a trigger and a content part, the explicit
// parts of #52, and every component base gained the state rule and re-entrant morph hooks, #61 #31);
// the dialog about 20% (likely a shadow-root surface, #52); the Turbo morph and the 5,000-option select
// got about three times faster (likely unchanged components skipped in a morph, #61; a native <select>).
// The single component (button) grew from 11.6 to 15.1 kB: the shared base chunk went from 18.0 to
// 27.3 kB minified (0b32c8d state rule, 91d45a1 re-entrant morph hooks, 439dd84 skip unchanged,
// 2309db4 parts infrastructure), the button from 1.8 to 3.2 kB (real-click activation, link button)
// and the keyboard-activation and form-control chunks are new. The root entry grew from 59.4 to 67.8 kB.
export const reference = {
  /** First render of 1,000 mixed components until all have rendered. */
  mixed1000Ms: 73,
  /** First render of a 500-row table with a dropdown-menu, a badge and two buttons per row. */
  table500FirstMs: 95,
  /** One Turbo morph of that table (one cell changed), through VoidTurbo. */
  table500MorphMs: 40,
  /** First render of a void-select with 5,000 options. Not normalised like the others: about two thirds
   *  of it is the browser laying out 5,000 options inside the settle wait, which measured 31 to 34 ms on
   *  the build host and on hosted runners alike whatever their calibration, so dividing by the
   *  calibration (15 ms) made the test fail on any runner that calibrated fast. */
  select5000Ms: 41,
  /** A 5,000-row table with a native checkbox in each row: sort by text, by number, a filter, the next
   *  keystroke of it, and select-all (one pass, one event). Measured 442, 470, 100, 81 and 184 ms at a
   *  calibration of 101 ms, divided by the 1.27 scale. The filter is measured by its own test: ten runs on a busy 7-core VM read 1.02 to 1.17 times the calibration (mean 1.11),
   *  against the 1.0 of this reference and the 1.5 the budget allows. */
  table5000SortTextMs: 350,
  table5000SortNumberMs: 370,
  table5000FilterFirstMs: 80,
  table5000FilterNextMs: 65,
  table5000SelectAllMs: 145,
  /** First render of a void-diff of 5,000 lines in 50 hunks, with line numbers, and of a void-code of 5,000
   *  numbered lines (#109). The components write nothing on a line, so this is the browser's style and layout
   *  of 5,000 theme-styled lines and their generated numbers and markers. */
  // Measured on the build host (medians of 5, calibration x2.38): diff 412 ms, code 218 ms, against 90 ms for
  // 5,000 plain <div> lines with no component and no theme rule. Divided by the scale: 173 and 91 ms here.
  // The diff costs about twice the code block: it has more generated content per line (two numbers and a marker).
  diff5000Ms: 175,
  code5000Ms: 92,
  /** void-log-view with 100,000 lines, a third of them coloured: appending them all (parsed and drawn), 60 single
   *  appends each drawn at the end (script and layout, no waiting for frames), a search with 100,000 matches,
   *  and a jump from the end to the start. The DOM holds only the lines in view, whatever the log's length. */
  // Measured on a 7-core VM (medians of 12, calibration x3.61): 215, 97, 53 and 32 ms. All but the appends end with the
  // two painted frames of the settle wait (33 ms), which do not shrink on a faster machine, so their references hold them.
  log100kAppendMs: 80,
  // The appends: 28 -> 34 ms. Nothing in that loop waits: it is processor time, about nine tenths of it style and layout.
  // It does not follow the calibration from one processor type to the next, so a hosted runner that calibrates fast can
  // have the highest ratio: 45 CI runs on 2026-12-31 read 0.305 to 0.540 times the calibration, median 0.425, which is
  // 34 ms here. The limit was then 0.638 times the calibration; at 28 it was 0.525, and a run at 0.540 failed.
  // The log view did not get slower, the theme did: 76 runs before the save bar pattern read a median of 0.315 (25 ms).
  // Its `:root:has(void-save-bar:not([hidden]))` made Chromium restyle the root element after every insertion in the page.
  // 34 -> 25 ms: that rule is now an attribute on <html>. Old and new theme in turn on one 7-core VM, 24 rounds each:
  // 0.364 -> 0.225 times the calibration. The reference is the one of the CI runs before the rule, not this VM's (18 ms);
  // the limit is 0.469 times the calibration, and the highest CI run, 0.540 with the rule, would be about 0.33 to 0.40.
  log100kFollowMs: 25,
  log100kSearchMs: 45,
  log100kScrollMs: 40,
  /** `<void-model-viewer>` with a binary STL of 1,000,000 triangles (50 MB): from setting `model` to `void-load`,
   *  after the first frame was handed to the GPU. Three runs on a 7-core VM read 273 to 294 ms at a calibration of
   *  305 to 331 ms, which is 71 ms normalised. The reference is twice that, because most of the load is copying
   *  memory, which a machine with a fast calibration does not do as much faster. */
  modelMillionMs: 150,
  /** `<void-model-viewer>` with generated G-code of 10 MB (all of it is drawn) and of 100 MB (only its outside is):
   *  from setting `model` to `void-load`. */
  // Measured on a 7-core VM: 83 and 464 ms normalised (medians of 10 and 6, calibration x2.8 and x3.5).
  gcode10Ms: 110,
  gcode100Ms: 600,
  /** 200 open/close cycles of a dialog. */
  dialog200Ms: 318,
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
