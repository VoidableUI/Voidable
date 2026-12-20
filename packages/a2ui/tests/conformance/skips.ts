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
    'A card that contains itself is refused whole, with RECURSION_LIMIT_EXCEEDED. The case expects the rest of it to be drawn, with a placeholder and CYCLIC_REFERENCE. The refusal comes from the checks @a2ui/web_core makes on every message, which also limit how deep an untrusted card may nest; they cannot let a cycle through, so passing the case would mean giving up that limit.',
};
