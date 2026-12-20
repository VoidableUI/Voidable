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
export const failing: Record<string, string> = {
  fallback_states_unknown_type_and_cyclic_diagnostics:
    'A message with a cyclic reference is refused whole (RECURSION_LIMIT_EXCEEDED), so no cyclic placeholder is drawn and no CYCLIC_REFERENCE is reported. The surface keeps the ingest checks of @a2ui/web_core in its default mode (they also bound the depth and the paths of an untrusted payload) and those checks cannot let a cycle through; running the case without them would be the way to pass it, and would drop that bound.',
};
