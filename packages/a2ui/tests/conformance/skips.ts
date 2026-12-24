/**
 * Cases of the official suite that are not run, or that are known to fail, each with its reason.
 *
 * `skipped`: the case needs something this renderer refuses or does not have, by design.
 * `failing`: the case shows a defect that is not fixed yet; it still runs, and the run fails when it starts to pass,
 * so that the entry is removed with the fix.
 *
 * A key is the case name. Nothing here edits a case or weakens an assertion.
 */
export const skipped: Record<string, string> = {};
export const failing: Record<string, string> = {};
