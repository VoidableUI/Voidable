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
  'untracked:native-validation-not-exposed':
    'After a blocked submit a required void-select, void-number-input or void-checkbox without a value has no aria-invalid="true"; the text controls and the form-associated controls have it. Found by conformance/specs/form-controls-and-security.spec.ts.',
  'untracked:slider-track-contrast':
    'The unfilled part of the track of void-slider is drawn with --void-color-border, the faint divider colour, well under 3:1 against the page, so a user with low vision cannot see where the range ends. Found by conformance/specs/form-controls-and-security.spec.ts.',
  'untracked:trusted-types':
    "On a page with the policy require-trusted-types-for 'script', void-dialog, void-drawer and toast() throw and show nothing: attachChrome() (packages/ui/src/parts.ts) and the close button of toast() (components/toast.ts) assign a string to innerHTML. Found by conformance/specs/form-controls-and-security.spec.ts.",
  'untracked:pre-upgrade-fails-closed':
    'packages/theme/src/pre-upgrade.css hides content before its element is defined (closed overlays, inactive tab panels, closed collapsible bodies, option lists) with display: none and never reveals it, so when the script does not arrive that content cannot be reached. Modern Web Guidance asks for visibility: hidden with a delayed reveal. Found by conformance/specs/component-authoring.spec.ts.',
  'untracked:carousel-autoplay-pause':
    'A <void-carousel autoplay> has no way to pause it: it stops only while a pointer is over it and goes on when the pointer leaves, so keyboard, touch and screen reader users cannot stop slides that move by themselves (WCAG 2.2.2). It does not stop while focus is inside it either. Found by conformance/specs/behaviors.spec.ts.',
  'untracked:carousel-dots':
    'The dots of a <void-carousel> are 8px wide with 8px between them (packages/theme/src/components/carousel.css), too small and too close for a 24px target (WCAG 2.5.8), also under a coarse pointer along the row; and a dot that is not current is drawn in --void-color-border, far below 3:1 against the page (WCAG 1.4.11). Found by conformance/specs/components-a-to-m.spec.ts.',
  'untracked:carousel-change-not-announced':
    'The live region of a <void-carousel> is its content part, which holds every slide all the time: moving to another slide only changes a transform, so nothing in the region changes and a screen reader says nothing after Next or Previous. Found by conformance/specs/components-a-to-m.spec.ts.',
  'untracked:carousel-not-scrollable':
    'The slides of a <void-carousel> are cut off by overflow: hidden and moved by script only, so they cannot be swiped on a touch screen, and without the script no slide after the first can be reached. Tabbing to a link on a slide that is out of view makes the browser scroll the cut-off box, which then stays between two slides while index does not change. Found by conformance/specs/components-a-to-m.spec.ts.',
  'untracked:carousel-double-tap-zoom':
    'The arrows and dots of a <void-carousel> have touch-action: auto, so tapping Next twice quickly on a phone can be taken as a double tap that zooms the page. Found by conformance/specs/components-a-to-m.spec.ts.',
  'untracked:carousel-takes-field-keys':
    'A <void-carousel> takes the arrow keys of every element in it: in a text field on a slide, Left and Right change the slide and the caret does not move. Found by conformance/specs/components-a-to-m.spec.ts.',
  'untracked:checkbox-mixed-and-checked':
    'A <void-checkbox> that is both checked and indeterminate draws the tick while it exposes aria-checked="mixed"; a native checkbox draws the dash. Found by conformance/specs/components-a-to-m.spec.ts.',
  'untracked:copy-failure-silent':
    'When the browser refuses the clipboard, the copy button of <void-code> says and shows nothing (the code is the same in <void-log-view>), so the user believes the text was copied. Found by conformance/specs/components-a-to-m.spec.ts.',
  'untracked:modal-lost-on-move-before':
    'In Firefox, moving an open <void-dialog> or <void-drawer> with Element.moveBefore (an application, or a morph that uses it) leaves it open but no longer modal: Firefox drops the modal state of a <dialog> in the shadow root of the moved host, and the component does nothing on a move (connectedMoveCallback in packages/ui/src/base.ts is empty), so the page behind it can be focused and used. Found by conformance/specs/behaviors.spec.ts.',
  'untracked:drawer-exit-transition':
    'In Firefox and WebKit a <void-drawer> closes at once: on the first frame after open = false the panel is already off-screen and the ::backdrop at opacity 0, with no slide or fade running. Chromium slides it out. Found by overlay-reshow.spec.ts; it happens without any move, so it is not caused by the reshow path.',
  'untracked:voiceover-dialog-description':
    'Reader behaviour, not a component defect: VoiceOver says "Profile settings web dialog with 6 items" on entry and does not speak the dialog description ("Change how your name appears."), which it exposes as help text rather than reading it. The dialog is correct in the accessibility tree and NVDA speaks name and description once ("Profile settings, dialog, Change how your name appears."). An aria-description mirror was tried and made no difference, so it was removed. The scenario stays an expected failure as a record of the difference.',
  'untracked:voiceover-multiselect-selection':
    'Not confirmed as a component defect: after Enter chooses an option in a multiselect, VoiceOver says only "You are currently on a selectable (null), inside of a list box." and nothing about the selection; NVDA says "selected". Hiding the placeholder and chips (aria-hidden) did not change it. A plain-HTML reference with the same trigger children is silent on the first Enter as well, and speaks on the next one, so VoiceOver reports a choice late or not at all there too.',
  'untracked:voiceover-separator-value':
    'Not confirmed as a component defect: on the separator of a resizable sidebar VoiceOver says "vertical splitter Resize sidebar" and not its width. The separator has role, name, aria-valuenow, aria-valuemin and aria-valuemax, and NVDA reads the value ("240, Resize sidebar, separator").',
  'untracked:nav-menu-menubar-roles':
    '<void-nav-menu> gives site navigation the roles of an application menu: the host is a menubar, a link in it a menuitem (so it is no longer announced as a link), and a panel a menu that holds plain links and no items (packages/ui/src/components/nav-menu.ts). Found by conformance/specs/components-n-to-z.spec.ts.',
  'untracked:nav-menu-panel-off-screen':
    'The panel of a <void-nav-menu-item> is absolutely positioned at the start edge of its item (packages/theme/src/components/nav-menu.css) instead of being an overlay that flips, so the panel of an item near the end of the bar runs off the screen and makes the page scroll sideways. Found by conformance/specs/components-n-to-z.spec.ts.',
  'untracked:toast-focus-return':
    'When the last toast is dismissed with focus in it, focus goes to the next focusable element in document order or else the last one before the toast (packages/ui/src/dismiss.ts). The container is usually last in the page, so that is the last control of the page and not the control the user came from. Found by conformance/specs/components-n-to-z.spec.ts.',
  'untracked:drawer-covers-phone':
    'A left, right, start or end <void-drawer> of the default size is 24rem wide with a max-width of 100vw (packages/theme/src/components/drawer.css), so on a phone up to 384px wide it covers the whole screen and no backdrop is left to press. Found by conformance/specs/components-n-to-z.spec.ts.',
  'untracked:skeleton-forced-colors':
    'In forced colours the fill of <void-skeleton> is replaced by the page colour and nothing else is drawn, so placeholders are invisible (packages/theme/src/components/skeleton.css, forced-colors.css). Found by conformance/specs/components-n-to-z.spec.ts.',
  'untracked:tooltip-not-hoverable':
    'The content of a <void-tooltip> has pointer-events: none and closes as soon as the pointer leaves the trigger, so it cannot be hovered (WCAG 1.4.13), for example by a user of a screen magnifier who moves to read it. Found by conformance/specs/components-n-to-z.spec.ts.',
  'untracked:tooltip-repeats-name':
    '<void-tooltip> always points aria-describedby of its control at the content, also when the text is the same as the accessible name of the control (an icon button), so a screen reader says it twice. Found by conformance/specs/components-n-to-z.spec.ts.',
  'untracked:tabs-scroll-hint-fallback':
    'A row of tabs that scrolls hides its scrollbar (scrollbar-width: none) and shows that it scrolls only through a fade driven by a scroll timeline (packages/theme/src/components/tabs.css). In a browser without scroll-driven animations nothing says that there are more tabs. Found by conformance/specs/atoms-and-visual-design.spec.ts.',
  'untracked:file-chip-name-hover-only':
    'A <void-file-chip> cuts a long name to one line and gives the whole name only in a title attribute, which appears on hover and never on keyboard focus, so somebody who uses a keyboard cannot read it. Found by conformance/specs/atoms-and-visual-design.spec.ts.',
  'untracked:status-dot-colour-only':
    '<void-status-dot> draws online, away and offline as the same circle in three colours. The state has a name for a screen reader, but somebody who cannot tell the colours apart does not get it (WCAG 1.4.1). Found by conformance/specs/atoms-and-visual-design.spec.ts.',
  'untracked:unnamed-svg-exposed':
    'The mark of a completed step (stepper.ts), the check of a checkbox (checkbox.ts) and the icons of the number input buttons and of the action input button are <svg> without aria-hidden="true". The one in the stepper is in the accessibility tree as an image without a name. Found by conformance/specs/accessibility-and-forms.spec.ts.',
  'untracked:tag-remove-name':
    'The remove button of every removable <void-tag> is named "Remove" (tag.ts), so in a row of tags a screen reader user cannot tell which one a button removes. <void-tags-input> names the tag in its buttons. Found by conformance/specs/accessibility-and-forms.spec.ts.',
  'untracked:toast-silent-behind-modal':
    'A toast shown while a modal dialog is open is drawn above it, but the live regions that announce it are in the toast container, which is inert while the dialog is open: a screen reader says nothing (toast.ts). Found by conformance/specs/accessibility-and-forms.spec.ts.',
  'untracked:targets-under-24px':
    'With a mouse, some targets are smaller than 24 by 24 pixels and too close to their neighbours: the dots of a carousel, breadcrumb and sidebar links, and the compact field of the colour picker (the target-size entries of axe-baseline.json). With a touch screen the hit area is 44px, except along a row of dots. Found by conformance/specs/accessibility-and-forms.spec.ts.',
  'untracked:autocorrect-not-forwarded':
    'The text fields forward autocapitalize, spellcheck, inputmode and enterkeyhint to the native control, but not autocorrect, so a user name field cannot turn correction off on iOS and macOS. Found by conformance/specs/accessibility-and-forms.spec.ts.',
  'untracked:native-invalid-not-drawn':
    'When the browser finds a field invalid (required, type, pattern) and the user leaves it, aria-invalid becomes true but the theme draws nothing: a screen reader user is told and a sighted user is not. Only the error attribute has a style. Found by conformance/specs/accessibility-and-forms.spec.ts.',
  'untracked:field-text-under-16px':
    'The text of a field is 14px on a touch screen too, and Safari on iOS zooms the page in when a field with text under 16px takes the focus. Found by conformance/specs/accessibility-and-forms.spec.ts.',
} as const;

export type KnownIssue = keyof typeof KNOWN_ISSUES;
