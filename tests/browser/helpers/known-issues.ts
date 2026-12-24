// SPDX-License-Identifier: MIT
//
// Every expected failure in the browser suite names one of these keys.
// "#n" keys are GitHub issues. "untracked:" keys are defects this suite found
// that have no issue yet: open one, then rename the key to its number.
// When a fix lands, its tests start passing, Playwright reports them as
// "expected to fail but passed", and the expectedFailure() calls (and the
// entry here, once nothing uses it) are deleted in the same change.
//
// The "untracked:voiceover-" and "untracked:nvda-" keys come from the first runs (macOS 15 VoiceOver,
// Windows 2025 NVDA, Guidepup). They mark a scenario's `readerIssues`: the
// accessibility tree is right (the tree replay passes), but VoiceOver does not
// say what a user needs. Those scenarios still run with that reader, as expected
// failures, so a fix turns them red and the entry goes.
export const KNOWN_ISSUES = {
  'untracked:native-control-aria-invalid':
    'A control that renders a native input (<void-input>, <void-textarea>, ...) writes aria-invalid only from its own `error` or the one of its <void-field>. When the browser finds it invalid (a bad e-mail address, an empty required field after a blocked submit) aria-invalid stays "false", while form-associated controls such as <void-switch> and <void-pin-input> do set it. Found by conformance/specs/dialogs-and-forms.spec.ts.',
  'untracked:field-error-not-announced':
    'The message of a <void-field> is a plain span: the control is described by it, but nothing announces it when it appears while the focus is elsewhere. It needs a polite live region that exists before the message does. Found by conformance/specs/dialogs-and-forms.spec.ts.',
  'untracked:compose-ime-keycode-229':
    '<void-compose-input> ignores Enter while isComposing is true, but not when keyCode is 229. Safari ends the composition before the keydown of the Enter that commits it, so there that Enter sends the draft. The shared actionFor() in keys.ts checks isComposing only as well. Found by conformance/specs/dialogs-and-forms.spec.ts with a synthetic event, not with a real input method.',
  'untracked:pre-upgrade-fails-closed':
    'packages/theme/src/pre-upgrade.css hides content before its element is defined (closed overlays, inactive tab panels, closed collapsible bodies, option lists) with display: none and never reveals it, so when the script does not arrive that content cannot be reached. Modern Web Guidance asks for visibility: hidden with a delayed reveal. Found by conformance/specs/component-authoring.spec.ts.',
  'untracked:drawer-exit-transition':
    'In Firefox and WebKit a <void-drawer> closes at once: on the first frame after open = false the panel is already off-screen and the ::backdrop at opacity 0, with no slide or fade running. Chromium slides it out. Found by overlay-reshow.spec.ts; it happens without any move, so it is not caused by the reshow path.',
  'untracked:voiceover-dialog-description':
    'Reader behaviour, not a component defect: VoiceOver says "Profile settings web dialog with 6 items" on entry and does not speak the dialog description ("Change how your name appears."), which it exposes as help text rather than reading it. The dialog is correct in the accessibility tree and NVDA speaks name and description once ("Profile settings, dialog, Change how your name appears."). An aria-description mirror was tried and made no difference, so it was removed. The scenario stays an expected failure as a record of the difference.',
  'untracked:voiceover-multiselect-selection':
    'Not confirmed as a component defect: after Enter chooses an option in a multiselect, VoiceOver says only "You are currently on a selectable (null), inside of a list box." and nothing about the selection; NVDA says "selected". Hiding the placeholder and chips (aria-hidden) did not change it. A plain-HTML reference with the same trigger children is silent on the first Enter as well, and speaks on the next one, so VoiceOver reports a choice late or not at all there too.',
  'untracked:voiceover-separator-value':
    'Not confirmed as a component defect: on the separator of a resizable sidebar VoiceOver says "vertical splitter Resize sidebar" and not its width. The separator has role, name, aria-valuenow, aria-valuemin and aria-valuemax, and NVDA reads the value ("240, Resize sidebar, separator").',
} as const;

export type KnownIssue = keyof typeof KNOWN_ISSUES;
