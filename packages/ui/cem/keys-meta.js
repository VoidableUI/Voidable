// What each key action (src/keymaps/) does, and the keys that are not actions. The defaults come from the maps
// in src/keymaps/, which the components read too; this file adds only the words.
//
// `cem/keys.js` checks it against the maps (an action with no description, a description for an action that does
// not exist, an `essential` action that is not in the map, an element that is not in the manifest all fail the
// build) and writes the result into the manifest as `voidKeys`, which the docs keyboard tables, `voidable ref`,
// `reference.md` and `voidable check` read.
//
//   intro      The pattern the element follows and anything a reader needs before the table.
//   actions    action name -> what it does (markdown).
//   essential  Actions whose removal can leave the control unusable from the keyboard. `voidable check` warns when
//              an element's `keys` leaves one with no key.
//   browser    [keys, what it does] rows for keys the browser owns (a native control the element wraps) or that
//              follow from focus, not from this library. They cannot be remapped.
//   from       Show another element's actions on this one (the keys sit on the item, the page documents the group).
//   note       Where the keys are set when it is not on the element itself.

/** @type {Record<string, { intro?: string, actions?: Record<string, string>, essential?: string[], browser?: [string, string][], from?: string, note?: string }>} */
export const keysMeta = {
  'void-button': {
    actions: { activate: 'Presses the button: a real `click`, on key down for Enter and on release for Space, as a native button does.' },
    essential: ['activate'],
    browser: [['Tab, Shift + Tab', 'Move focus to and from the button.']],
  },
  'void-switch': {
    actions: { activate: 'Turns the switch on or off.' },
    essential: ['activate'],
  },
  'void-checkbox': {
    actions: { activate: 'Checks or unchecks the box.' },
    essential: ['activate'],
  },
  'void-toggle': {
    actions: { activate: 'Presses the toggle.' },
    essential: ['activate'],
  },
  'void-list': {
    intro: 'For a list whose rows can be selected: a `void-checkbox` that holds the avatar in each row. The checkbox is a tab stop and Space toggles it; Tab goes on to the link or button of the row, which Enter still opens while selecting.',
    actions: {
      selectRange: 'On the checkbox of a row: toggles it, and gives every row between it and the one toggled last the same state.',
      cancel: 'Ends selecting and unchecks every row, from a row or from the selection bar. Focus in the bar goes back to the row toggled last. An open menu or tooltip in the list or the bar takes the key first.',
    },
  },
  'void-list-item': {
    intro: 'For an `interactive` item. One that holds a link or a button of its own leaves the keys to that control.',
    actions: { activate: 'Presses the item (`void-click`).' },
    essential: ['activate'],
  },
  'void-reaction': {
    actions: { activate: 'Toggles the reaction and fires a cancelable `void-change`.' },
    essential: ['activate'],
  },
  'void-emoji-picker': {
    intro: 'Pattern: 2D grid (`role="grid"`) with one tab stop in the grid (`roving tabindex`), category tabs, an optional search input and a skin-tone radio group (`role="radiogroup"`, one tab stop) above.',
    actions: {
      previousColumn: 'Moves focus to the previous emoji in the row (wraps to the previous row); in the skin-tone group, checks the previous tone. In right-to-left pages the default is Right Arrow.',
      nextColumn: 'Moves focus to the next emoji in the row (wraps to the next row); in the skin-tone group, checks the next tone. In right-to-left pages the default is Left Arrow.',
      previousRow: 'Moves focus one row up in the grid; in the skin-tone group, checks the previous tone.',
      nextRow: 'Moves focus one row down in the grid; in the skin-tone group, checks the next tone.',
      startOfRow: 'Moves focus to the first emoji in the current row.',
      endOfRow: 'Moves focus to the last emoji in the current row.',
      activate: 'Selects the focused emoji and fires `void-select`.',
    },
    essential: ['activate'],
    browser: [['Tab, Shift + Tab', 'Moves between the quick-reactions row, search box, skin-tone group, category tabs, and the emoji grid.']],
  },
  'void-sticker-picker': {
    intro: 'Pattern: 2D grid (`role="grid"`) with one tab stop in the grid (`roving tabindex`), and an optional search input and category tabs above.',
    actions: {
      previousColumn: 'Moves focus to the previous sticker in the row (wraps to the previous row). In right-to-left pages the default is Right Arrow.',
      nextColumn: 'Moves focus to the next sticker in the row (wraps to the next row). In right-to-left pages the default is Left Arrow.',
      previousRow: 'Moves focus one row up in the grid.',
      nextRow: 'Moves focus one row down in the grid.',
      startOfRow: 'Moves focus to the first sticker in the current row.',
      endOfRow: 'Moves focus to the last sticker in the current row.',
      activate: 'Selects the focused sticker and fires `void-select`.',
    },
    essential: ['activate'],
    browser: [['Tab, Shift + Tab', 'Moves between the search box, category tabs, and the sticker grid.']],
  },
  'void-hamburger': {
    actions: { activate: 'Opens or closes the navigation it controls.' },
    essential: ['activate'],
  },
  'void-carousel-previous': {
    actions: { activate: 'Goes to the previous slide.' },
    essential: ['activate'],
  },
  'void-carousel-next': {
    actions: { activate: 'Goes to the next slide.' },
    essential: ['activate'],
  },
  'void-collapsible': {
    intro: 'The trigger is a button (`role="button"`, a tab stop).',
    actions: { activate: 'Opens or closes the section (with the focus on the trigger).' },
    essential: ['activate'],
  },
  'void-diff': {
    intro: 'Only the diff\'s own controls take keys: the title of a `collapsible` diff (a button), an expand bar with no buttons of its own (a button), and, with `commentable`, the one line that is in the tab order. None is a shortcut. Controls inside a `<void-diff-thread>`, `<void-diff-actions>` or the title keep their own keys.',
    actions: {
      activate: 'On the title of a `collapsible` diff: opens or closes it. On an expand bar: fires `void-diff-expand`. On the focused line of a `commentable` diff: fires `void-diff-comment` for it.',
      next: 'With a line of a `commentable` diff focused: moves the focus to the next line that can take a comment (in a split diff, on the same side). At the last one, the key scrolls as usual.',
      previous: 'The same, to the previous line.',
      previousColumn: 'In a split `commentable` diff, with a right cell focused: moves the focus to the left cell of the row. In a unified diff the key scrolls sideways as usual.',
      nextColumn: 'The same, from a left cell to the right cell of the row.',
    },
    essential: ['activate'],
    browser: [['Tab, Shift + Tab', 'Move to the title, the controls in the header and threads, the expand bars, the line that takes a comment, and the scroller while it overflows.']],
  },
  'void-accordion-item': {
    intro: 'The trigger is a button (`role="button"`, a tab stop). Set `keys` on each `<void-accordion-item>`, or for all of them with `configureKeys("void-accordion-item", …)`.',
    actions: { activate: 'Opens or closes the item (with the focus on its trigger).' },
    essential: ['activate'],
  },
  'void-file-upload': {
    actions: { activate: 'Opens the file chooser (with the focus on the drop zone).' },
    essential: ['activate'],
  },
  'void-tabs': {
    intro: 'Pattern: [tabs with manual activation](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/examples/tabs-manual/) (default) or [automatic activation](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/examples/tabs-automatic/) with `activation="auto"`. The tab list is one tab stop (roving tabindex): the selected tab, or the first enabled tab while none is selected. Each tab controls its panel and each panel is labelled by its tab; the visible panel is itself a tab stop. Mark a `<void-tabs-trigger disabled>` to disable its tab.',
    actions: {
      next: 'Moves focus to the next tab (wraps, skips disabled tabs). With `activation="auto"` the tab is selected too. In right-to-left pages the default is Left Arrow.',
      previous: 'Moves focus to the previous tab (wraps). With `activation="auto"` the tab is selected too.',
      first: 'Moves focus to the first tab (selects it with `activation="auto"`).',
      last: 'Moves focus to the last tab (selects it with `activation="auto"`).',
      activate: 'Selects the focused tab (manual activation).',
    },
    essential: ['activate'],
    browser: [['Tab', 'Enters the tab list on its tab stop, then moves to the visible panel.']],
  },
  'void-table': {
    intro: 'Pattern: the [sortable table](https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/) and a table with a checkbox in each row, not a `grid`: there is no cell navigation, every control is in the tab order. A sortable header is a real `<button>` inside the `<th>`, which carries `aria-sort`. Selection is the row checkboxes and a select-all checkbox in the header.',
    actions: {
      selectAll: 'Selects every row shown (after filtering), skipping disabled ones. It has no default key, because the page may use Control + A for something else and because select-all-text is how people copy a table: bind it with `keys=\'{"selectAll":["Control+a","Meta+a"]}\'`. It acts only from inside the body, only when `selectable` allows many rows, and never from a text field.',
    },
    browser: [
      ['Tab, Shift + Tab', 'Move between the sort buttons, the filter field, the select-all and row checkboxes, and the controls in the rows.'],
      ['Enter, Space (on a sort button)', 'Sorts by the column: ascending, then descending, then not sorted. Focus stays on the button; the new state is announced ("Sorted by Name, ascending").'],
      ['Space (on a row or select-all checkbox)', 'Toggles it. Select-all acts on the rows shown (after filtering) and skips disabled ones; its state is checked, mixed or unchecked.'],
      ['Shift + click, Shift + Space (on a row checkbox)', 'Selects (or clears) every row shown between the last row toggled and this one, as one change.'],
    ],
  },
  'void-radio': {
    intro: 'Pattern: [radio group](https://www.w3.org/WAI/ARIA/apg/patterns/radio/). One tab stop: the checked radio, or the first enabled one while none is checked. Selection follows focus, so each arrow key fires `void-change`. `<void-radio>` elements outside a group that share a `name` in the same form (or document) work the same way.',
    actions: {
      next: 'Checks the next enabled radio of the group (wraps) and moves focus to it. In right-to-left pages the default inline key is Left Arrow (Down Arrow does not swap).',
      previous: 'Checks the previous enabled radio of the group (wraps) and moves focus to it.',
      activate: 'Checks the focused radio if it is not checked.',
    },
    browser: [
      ['Tab', 'Moves into the group on the checked radio, or the first enabled one while none is checked, and out of it on the next press.'],
      ['Shift + Tab', 'Moves into the group on the checked radio, or the last enabled one while none is checked (as native radios do).'],
    ],
    note: 'Set `keys` on each `<void-radio>`, or for the whole page with `configureKeys("void-radio", …)`.',
  },
  'void-radio-group': { from: 'void-radio' },
  'void-segmented-control': {
    intro: 'Pattern: [radio group](https://www.w3.org/WAI/ARIA/apg/patterns/radio/). `role="radiogroup"` with `role="radio"` items and `aria-checked` from the first paint. One tab stop: the checked item, or the first enabled item while none is checked. Selection follows focus, so each arrow key fires `void-change`.',
    actions: {
      next: 'Selects the next item (wraps). With nothing selected, the first. In right-to-left pages the default inline key is Left Arrow (Down Arrow does not swap).',
      previous: 'Selects the previous item (wraps). With nothing selected, the last.',
    },
    browser: [['Tab, Shift + Tab', 'Move into and out of the group.']],
  },
  'void-segmented-control-item': {
    actions: { activate: 'Selects the focused item.' },
    essential: ['activate'],
  },
  'void-toggle-group': {
    intro: 'Arrow keys move focus between the toggles; they do not press them. A vertical group (`orientation="vertical"`) starts with Down Arrow and Up Arrow instead.',
    actions: {
      next: 'Moves focus to the next toggle, wrapping at the ends. In right-to-left pages the horizontal default is Left Arrow.',
      previous: 'Moves focus to the previous toggle, wrapping at the ends.',
    },
  },
  'void-toolbar': {
    intro: 'Pattern: [toolbar](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/). The buttons, toggles and links of the toolbar are one tab stop (roving tabindex): the one last focused, else the first enabled one. Text fields, selects and other form fields keep their own tab stop, and the arrow keys stay theirs while they have focus; so do the controls inside an open popover or menu. A vertical toolbar (`orientation="vertical"`) starts with Down Arrow and Up Arrow instead.',
    actions: {
      next: 'Moves focus to the next control of the toolbar, wrapping at the end. In right-to-left pages the horizontal default is Left Arrow.',
      previous: 'Moves focus to the previous control, wrapping at the start.',
      first: 'Moves focus to the first control.',
      last: 'Moves focus to the last control.',
    },
    browser: [['Tab', 'Enters the toolbar on its tab stop, then leaves it (fields inside it are tab stops of their own).']],
  },
  'void-menu': {
    intro: 'Pattern: [menu](https://www.w3.org/WAI/ARIA/apg/patterns/menu/). The `<void-menu-content>` of `<void-menu>` is the `menu` and its items are `menuitem`s (groups are `group`s). The items are one tab stop, and the tab stop follows focus. Keys are handled on the menu, so arrow keys keep working in every other control on the page.',
    actions: {
      next: 'Moves focus to the next item (wraps). From a search field, goes to the first item.',
      previous: 'Moves focus to the previous item (wraps). From a search field, goes to the last item; from the first item with a `<void-menu-search>`, returns to the search field.',
      first: 'Moves focus to the first item.',
      last: 'Moves focus to the last item.',
      typeahead: 'Jumps to the next item that starts with the typed text (not in a `<void-menu-search>`, where typing filters).',
      close: 'Closes the menu.',
    },
  },
  'void-menu-item': {
    actions: { activate: 'Activates the item (`void-select`).' },
    essential: ['activate'],
  },
  'void-dropdown-menu': {
    intro: 'Pattern: [menu button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/). The trigger gets `aria-haspopup="menu"`, `aria-expanded` and `aria-controls`; the panel is a `menu` labelled by the trigger, shown in the top layer. A press outside it also closes it. Items take focus from the keyboard handling, not from Tab.',
    actions: {
      open: 'On the trigger: opens the menu and focuses the first item.',
      openLast: 'On the trigger: opens the menu and focuses the last item.',
      activate: 'On the trigger: opens the menu and focuses the first item (a second press closes it). A `<void-button>` or any other non-native trigger is supported.',
      next: 'In the menu: moves to the next item (wraps, skips disabled items).',
      previous: 'In the menu: moves to the previous item (wraps, skips disabled items).',
      first: 'In the menu: moves to the first item.',
      last: 'In the menu: moves to the last item.',
      typeahead: 'In the menu: jumps to the next item that starts with the typed text.',
      leave: 'In the menu: closes it and moves focus on to the next element; focus does not return to the trigger.',
      close: 'Closes the menu and returns focus to the trigger.',
    },
  },
  'void-dropdown-menu-item': {
    actions: { activate: 'Activates the item (`void-select`), closes the menu and returns focus to the trigger. An item with `keep-open` fires `void-select` and leaves the menu open.' },
    essential: ['activate'],
  },
  'void-nav-menu': {
    intro: 'Pattern: [disclosure navigation](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/examples/disclosure-navigation/). Each entry is a button or a link and its own tab stop; hovering opens its panel too, and Tab goes from the button into the open panel. A vertical menu (`orientation="vertical"`) starts with Down Arrow and Up Arrow instead.',
    actions: {
      next: 'Moves focus to the next entry, wrapping at the ends. In right-to-left pages the horizontal default is Left Arrow.',
      previous: 'Moves focus to the previous entry, wrapping at the ends.',
      close: 'Closes the open panel and returns focus to its entry.',
    },
    browser: [['Enter, Space', 'On a button entry, opens or closes its panel; on a link, follows it.']],
  },
  'void-carousel': {
    intro: 'With focus inside the carousel. A vertical carousel (`orientation="vertical"`) starts with Down Arrow and Up Arrow instead. The slides are a scroller and a tab stop: with focus on them, the browser scrolls with its own keys where no action takes them. Keys pressed in a field or a media player on a slide are left to it.',
    actions: {
      next: 'Goes to the next slide. In right-to-left pages the horizontal default is Left Arrow.',
      previous: 'Goes to the previous slide.',
    },
  },
  'void-combobox': {
    intro: 'Pattern: [combobox with listbox popup](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) (editable, list autocomplete, manual selection). The native `<input>` is the `combobox` and keeps DOM focus; the highlighted option is exposed with `aria-activedescendant`. `aria-expanded` and `open` track the list. With `manual` the list opens only by typing: while it is closed the arrow keys are left to the field. With `select-only` nothing is typed ([select-only combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/)): the field is a focusable element with `role="combobox"`, the highlight stops at the ends, and Space and the actions from `first` on apply too.',
    actions: {
      next: 'Opens the list, or highlights the next option (wraps). Opening starts on the chosen option, else the first.',
      previous: 'Opens the list on the chosen option, else the last, or highlights the previous option (wraps).',
      open: 'Opens the list without highlighting an option (with `select-only`, on the chosen one).',
      activate: 'Chooses the highlighted option and closes the list (Space only with `select-only`; in a text field it types a space). With `select-only` it opens a closed list. With no option highlighted the list closes and the key is left alone, so a surrounding form submits; with `allow-custom`, typed text is first committed as the value. While a `manual` combobox is `loading` it does nothing.',
      close: 'Closes the list; focus stays in the field (a second Escape reaches an enclosing dialog). With `allow-custom`, an edit not yet committed is discarded.',
      first: 'Only with `select-only`: highlights the first option. Closed: opens the list there.',
      last: 'Only with `select-only`: highlights the last option. Closed: opens the list there.',
      nextPage: 'Only with `select-only`: moves the highlight ten options on.',
      previousPage: 'Only with `select-only`: moves the highlight ten options back.',
      typeahead: 'Only with `select-only`: jumps to the next option that begins with the typed text. Closed: opens the list there.',
    },
    essential: ['activate'],
    browser: [
      ['Left Arrow, Right Arrow, Home, End', 'Move the text cursor; the highlight leaves the list.'],
      ['Tab', 'Closes the list and moves on without choosing; with `select-only`, chooses the highlighted option.'],
      ['Characters', 'Filter the options (with `manual`, the application is asked for them); nothing is highlighted until you arrow to it.'],
    ],
  },
  'void-multiselect': {
    intro: 'Pattern: [select-only combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/) with a [multiselectable listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/) popup. The trigger is the `combobox` (focusable, `aria-haspopup="listbox"`, `aria-expanded`); the list is `aria-multiselectable` and the list stays open while options are toggled. The remove buttons on the selected pills are for the pointer; from the keyboard, toggle the option in the list. While the list is closed, each movement key opens it where it would have gone.',
    actions: {
      next: 'Highlights the next option; stops at the ends. Closed: opens the list on the first selected option, else the first.',
      previous: 'Highlights the previous option; stops at the ends. Closed: opens the list on the first option.',
      first: 'Highlights the first option. Closed: opens the list there.',
      last: 'Highlights the last option. Closed: opens the list there.',
      nextPage: 'Moves the highlight ten options on.',
      previousPage: 'Moves the highlight ten options back.',
      activate: 'Toggles the highlighted option; the list stays open. Closed: opens the list on the first selected option, else the first.',
      typeahead: 'Jumps to the next option that starts with the typed text. Closed: opens the list there.',
      close: 'Closes the list (a second Escape reaches an enclosing dialog).',
    },
    essential: ['activate'],
    browser: [['Tab', 'Closes the list and moves on.']],
  },
  'void-calendar': {
    intro: 'The focused day moves with the arrow keys and the selection follows Enter or Space.',
    actions: {
      previousDay: 'Moves focus to the previous day. In right-to-left pages the default is Right Arrow.',
      nextDay: 'Moves focus to the next day. In right-to-left pages the default is Left Arrow.',
      previousWeek: 'Moves focus to the same weekday in the previous week.',
      nextWeek: 'Moves focus to the same weekday in the next week.',
      startOfWeek: 'Moves focus to the first day of the week (the week starts on `first-day`, else on the locale\'s first day).',
      endOfWeek: 'Moves focus to the last day of the week.',
      previousMonth: 'Moves focus to the same day in the previous month.',
      nextMonth: 'Moves focus to the same day in the next month.',
      previousYear: 'Moves focus to the same day in the previous year.',
      nextYear: 'Moves focus to the same day in the next year.',
      activate: 'Chooses the focused day.',
    },
    essential: ['activate'],
  },
  'void-date-picker': {
    intro: 'The read-only input is the `combobox` and the calendar opens as a non-modal `dialog` in the top layer. Focus moves to the calendar\'s selected (or current) day when it opens. The calendar inside is a `<void-calendar>` with its own keys (see Calendar).',
    actions: {
      activate: 'On the input: opens or closes the calendar; opening focuses the selected day, else today. With typed text, Enter takes the text instead.',
      open: 'On the input: opens the calendar, or moves into it when it is already open.',
      close: 'Closes the calendar and returns focus to the input.',
    },
    browser: [['Tab', 'Moving focus out of the calendar closes it.']],
  },
  'void-time-picker': {
    intro: 'Pattern: editable combobox with a `listbox` of times. Focus stays in the field; the time the arrow keys are on is `aria-activedescendant`.',
    actions: {
      next: 'Opens the list at the chosen time, else at the time nearest to now; in an open list, moves to the next time (wraps).',
      previous: 'Opens the list at the chosen time, else at the time nearest to now; in an open list, moves to the previous time (wraps).',
      open: 'Opens the list without moving to a time.',
      activate: 'Takes the typed text, or chooses the time the arrow keys are on. With neither, opens or closes the list.',
      close: 'Closes the list.',
    },
    browser: [['Letters, digits, Backspace, Delete, Left Arrow, Right Arrow, Home, End', 'Edit the text, in the native field.'], ['Tab', 'Takes the typed text, moves on and closes the list.']],
  },
  'void-number-input': {
    actions: {
      increment: 'Increases the value by `step` (by 1 when `step="any"`).',
      decrement: 'Decreases the value by `step` (by 1 when `step="any"`).',
    },
    browser: [['Digits, minus sign, Backspace, Delete, Left Arrow, Right Arrow', 'Edit the text, in the native field.']],
  },
  'void-pin-input': {
    intro: 'Each digit has its own cell; focus moves between cells as you type.',
    actions: {
      previous: 'Moves to the previous cell. In right-to-left pages the default is Right Arrow.',
      next: 'Moves to the next cell. In right-to-left pages the default is Left Arrow.',
      deleteBackward: 'Clears the cell; in an empty cell, moves to the previous cell and clears it.',
      deleteForward: 'Clears the cell.',
    },
  },
  'void-tags-input': {
    intro: 'Keys in the text field.',
    actions: {
      add: 'Adds the typed text as a tag.',
      removeLast: 'In an empty field, removes the last tag.',
    },
    browser: [['Characters, Left Arrow, Right Arrow, Backspace', 'Edit the text, in the native field.']],
  },
  'void-compose-input': {
    actions: {
      send: 'Sends the message (`void-submit`) when suggestions are closed. Shift + Enter, which is not bound, adds a new line.',
      next: 'While suggestions are open, highlights the next `<void-option>`.',
      previous: 'While suggestions are open, highlights the previous `<void-option>`.',
      activate: 'While suggestions are open, selects the highlighted `<void-option>` (`void-select`).',
      close: 'Closes the suggestions popover (`void-close` with `reason` `escape`).',
    },
    essential: ['send', 'activate'],
    browser: [['Characters, Enter with Shift, arrows', 'Edit the text, in the native field.']],
  },
  'void-editable': {
    intro: 'Shows text that becomes a field. The preview is a button; the field is native.',
    actions: {
      activate: 'On the preview: starts editing.',
      submit: 'In the field: commits the text (with `submit-mode` `enter` or `both`).',
      cancel: 'In the field: discards the edit and shows the preview again.',
    },
    essential: ['activate'],
  },
  'void-dialog': {
    intro: 'A modal: a native `<dialog>` opened with `showModal()`. The page behind it is inert, so Tab and assistive technology cannot leave it, and scrolling is locked.',
    actions: { close: 'Closes the dialog (`void-close` with `reason` `escape`) and returns focus to the element that opened it, unless `hide-close` or a listener calls `preventDefault()` on `void-close`. With another overlay open inside it, only that overlay closes.' },
    essential: ['close'],
    browser: [
      ['Tab, Shift + Tab', 'Move between the focusable elements inside the dialog, then on to the browser\'s own interface and back in; the page behind it cannot be reached.'],
      ['Enter, Space (on the close button)', 'Closes the dialog and returns focus to the opener.'],
    ],
  },
  'void-drawer': {
    intro: 'A modal like the dialog: a native `<dialog>` opened with `showModal()`, with the page behind it inert.',
    actions: { close: 'Closes the drawer (`void-close` with `reason` `escape`) and returns focus to the element that opened it, unless `hide-close` (without `handle`) or a listener calls `preventDefault()` on `void-close`.' },
    essential: ['close'],
    browser: [
      ['Tab, Shift + Tab', 'Move between the focusable elements inside the drawer, then on to the browser\'s own interface and back in; the page behind it cannot be reached.'],
      ['Enter, Space (on the close button)', 'Closes the drawer and returns focus to the opener.'],
    ],
  },
  'void-image': {
    intro: 'The button over an image that opens (`lightbox`, `lightbox-group`) is native. The lightbox is a modal: a native `<dialog>` opened with `showModal()`. The keys below act while it is open, on the image it was opened from: set `keys` on each image of a group, or for all of them with `configureKeys("void-image", …)`.',
    actions: {
      next: 'Shows the next image of the group (or `<void-lightbox>` element of it); stops at the last. Not while the picture is enlarged: the arrows move it then. In right-to-left pages the default is Left Arrow.',
      previous: 'Shows the previous image of the group (or `<void-lightbox>` element of it); stops at the first. Not while the picture is enlarged. In right-to-left pages the default is Right Arrow.',
      zoomIn: 'Enlarges the picture on show by half, around the middle of the view.',
      zoomOut: 'Makes the enlarged picture smaller by a third, down to the whole picture fitted to the window.',
      zoomFit: 'Shows the whole picture again.',
      panLeft: 'While the picture is enlarged, shows what is further left, up to its edge. Browsing goes on with the Previous and Next buttons, or once the picture is fitted.',
      panRight: 'While the picture is enlarged, shows what is further right, up to its edge.',
      panUp: 'While the picture is enlarged, shows what is further up, up to its edge. A header or caption that has the focus and scrolls keeps the key.',
      panDown: 'While the picture is enlarged, shows what is further down, up to its edge. A header or caption that has the focus and scrolls keeps the key.',
      close: 'Closes the lightbox (`void-close` with `reason` `escape`) and returns focus to the image it was opened from, unless a listener calls `preventDefault()` on `void-close`.',
    },
    essential: ['close'],
    browser: [
      ['Enter, Space (on an image that opens)', 'Opens the lightbox, with the focus on its close button.'],
      ['Tab, Shift + Tab (in the lightbox)', 'Move between its zoom, download, close, previous and next buttons; the page behind it cannot be reached.'],
    ],
  },
  'void-lightbox': {
    intro: 'The control in `<void-lightbox-trigger>` is the author\'s (a `<button>`); it gets `aria-haspopup="dialog"`. The lightbox is the one of `<void-image>`, a modal: a native `<dialog>` opened with `showModal()`. The keys below act while it is open, on the element it was opened from: set `keys` on each element of a group, or for all of them with `configureKeys("void-lightbox", …)` (and `configureKeys("void-image", …)` for a gallery opened from an image). While the focus is inside `<void-lightbox-content>` the arrow keys are the content\'s: browse with the Previous and Next buttons.',
    actions: {
      next: 'Shows the next element of the group; stops at the last. Not while the focus is inside the content. In right-to-left pages the default is Left Arrow.',
      previous: 'Shows the previous element of the group; stops at the first. Not while the focus is inside the content. In right-to-left pages the default is Right Arrow.',
      zoomIn: 'While a picture of the gallery is on show, enlarges it by half, around the middle of the view.',
      zoomOut: 'Makes the enlarged picture smaller by a third, down to the whole picture fitted to the window.',
      zoomFit: 'Shows the whole picture again.',
      panLeft: 'While the picture is enlarged, shows what is further left, up to its edge. Browsing goes on with the Previous and Next buttons, or once the picture is fitted.',
      panRight: 'While the picture is enlarged, shows what is further right, up to its edge.',
      panUp: 'While the picture is enlarged, shows what is further up, up to its edge. A header or caption that has the focus and scrolls keeps the key.',
      panDown: 'While the picture is enlarged, shows what is further down, up to its edge. A header or caption that has the focus and scrolls keeps the key.',
      close: 'Closes the lightbox (`void-close` with `reason` `escape`) and returns focus to the trigger it was opened from, unless a listener calls `preventDefault()` on `void-close`. Inside an iframe in the content, Escape is the iframe\'s.',
    },
    essential: ['close'],
    browser: [
      ['Enter, Space (on the trigger\'s button)', 'Opens the lightbox, with the focus on its close button.'],
      ['Tab, Shift + Tab (in the lightbox)', 'Move between its download, close, previous and next buttons and what is focusable in the content; the page behind it cannot be reached.'],
    ],
  },
  'void-popover': {
    intro: 'A non-modal dialog in the top layer. The trigger gets `aria-haspopup="dialog"`, `aria-expanded` and `aria-controls`. Focus is not trapped.',
    actions: { close: 'Closes the popover and returns focus to the trigger.' },
    browser: [
      ['Enter, Space (on the trigger)', 'Toggle the popover (with `trigger="click"`); opening it moves focus to its first focusable element.'],
      ['Tab, Shift + Tab', 'Move through the popover\'s content; moving focus out of the popover closes it.'],
    ],
  },
  'void-hover-card': {
    intro: 'Supplementary: it opens on hover or keyboard focus of the trigger and never takes focus itself.',
    actions: { close: 'Closes the card; focus stays on the trigger and does not reopen it.' },
    browser: [
      ['Tab (onto the trigger)', 'Opens the card at once, without the `open-delay`.'],
      ['Tab (into the card)', 'Reach links and controls inside the open card; the card closes after `close-delay` once focus has left both trigger and card.'],
    ],
  },
  'void-file-chip': {
    actions: { close: 'Hides the whole name of the file, shown while the link or a button of a chip with a shortened name has keyboard focus. Focus stays where it is.' },
    browser: [
      ['Tab, Shift + Tab', 'Move between the download link, Retry and the remove button. If the name is shortened, the whole of it is shown over the chip.'],
      ['Enter (on the link)', 'Downloads the file.'],
      ['Enter, Space (on a button)', 'Presses it.'],
    ],
  },
  'void-tag': {
    actions: { close: 'Hides the whole text, shown while a link or the remove button in a tag with a shortened text has keyboard focus. Focus stays where it is.' },
    browser: [
      ['Tab, Shift + Tab', 'Move to a link in the tag and to the remove button. If the text is shortened, the whole of it is shown over the tag.'],
      ['Enter, Space (on the remove button)', 'Removes the tag.'],
    ],
  },
  'void-tooltip': {
    intro: 'Pattern: [tooltip](https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/). The trigger is described by the bubble with `aria-describedby`, unless the bubble only repeats its accessible name; the bubble never takes focus.',
    actions: { close: 'Hides the tooltip without moving focus.' },
    browser: [
      ['Tab (onto the trigger)', 'Shows the tooltip at once, without the `delay` (keyboard focus only, not a click).'],
      ['Tab (off the trigger)', 'Hides the tooltip.'],
    ],
  },
  'void-player': {
    intro: 'The controls are the browser\'s own `<audio controls>` or `<video controls>`. The seeking keys act while the focus is on the media element (on the page or in the lightbox) or anything else inside the player but the lightbox\'s buttons, except a text field, and replace each browser\'s own seeking step so that every browser seeks the same distance. They are physical arrows: a timeline does not turn round in right-to-left pages. Set `seek-step="0"` to leave the arrows to the browser. A video with `lightbox` or `lightbox-group` opens the lightbox of `<void-image>` (a modal: a native `<dialog>` opened with `showModal()`); its keys act while the focus is on the lightbox\'s buttons.',
    actions: {
      seekBack: 'Seeks back by `seek-step` seconds (5 by default); stops at the start.',
      seekForward: 'Seeks forward by `seek-step` seconds (5 by default); stops at the end.',
      next: 'In the open lightbox, shows the next element of the group (the video pauses); stops at the last. Not while the focus is on the video, where the arrows seek. In right-to-left pages the default is Left Arrow.',
      previous: 'In the open lightbox, shows the previous element of the group (the video pauses); stops at the first. Not while the focus is on the video, where the arrows seek. In right-to-left pages the default is Right Arrow.',
      zoomIn: 'While a picture of the gallery is on show, enlarges it by half, around the middle of the view.',
      zoomOut: 'Makes the enlarged picture smaller by a third, down to the whole picture fitted to the window.',
      zoomFit: 'Shows the whole picture again.',
      panLeft: 'While the picture is enlarged, shows what is further left, up to its edge. Browsing goes on with the Previous and Next buttons, or once the picture is fitted.',
      panRight: 'While the picture is enlarged, shows what is further right, up to its edge.',
      panUp: 'While the picture is enlarged, shows what is further up, up to its edge. A header or caption that has the focus and scrolls keeps the key.',
      panDown: 'While the picture is enlarged, shows what is further down, up to its edge. A header or caption that has the focus and scrolls keeps the key.',
      close: 'Closes the lightbox (`void-close` with `reason` `escape`), pauses the video and returns focus to the expand button, unless a listener calls `preventDefault()` on `void-close`.',
    },
    essential: ['close'],
    browser: [
      ['Tab, Shift + Tab', 'Move between the browser\'s controls, the expand button and, in the lightbox, its download, close, previous and next buttons.'],
      ['Enter, Space (on the expand button)', 'Opens the lightbox, with the focus on its close button.'],
    ],
  },
  'void-sidebar': {
    intro: 'Pattern: [window splitter](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/). With `resizable`, the `<void-sidebar-separator>` is a `role="separator"` tab stop whose value is the sidebar\'s width in pixels, between `min-width` and `max-width`; the keys act while it has focus and do nothing while the sidebar is `collapsed`. The arrows move the separator the way they point: on a sidebar with `side="end"` the defaults of `decrement` and `increment` (and of the page actions) swap, and in right-to-left pages they mirror. Each press that changes the width fires one `void-resize`.',
    actions: {
      decrement: 'Narrows the sidebar by 10 pixels.',
      increment: 'Widens the sidebar by 10 pixels.',
      previousPage: 'Narrows the sidebar by 50 pixels.',
      nextPage: 'Widens the sidebar by 50 pixels.',
      first: 'Narrows the sidebar to `min-width`.',
      last: 'Widens the sidebar to `max-width`.',
      reset: 'Restores the authored width (`width`, or `--void-sidebar-width`), as a double-click on the separator does.',
      close: 'Hides the name shown beside an item of a `collapsed` sidebar, without moving focus.',
    },
    browser: [
      ['Tab (onto an item of a `collapsed` sidebar)', 'Shows the name of the item beside it (keyboard focus only, not a click).'],
    ],
    essential: ['decrement', 'increment', 'first', 'last'],
  },
  'void-log-view': {
    intro: 'Pattern: a scrolling region with `role="log"`, which is in the tab order so that the browser\'s own keys scroll it. The actions act in the log\'s search field.',
    actions: {
      next: 'In the search field: goes to the next match, from the last one to the first.',
      previous: 'In the search field: goes to the previous match, from the first one to the last.',
      cancel: 'In the search field: ends the search and empties the field. Does nothing while the field is empty, so Escape then closes a dialog the log is in.',
      search: 'Moves focus to the search field and selects its text, from anywhere in the log except another text field. A shortcut, so it has no default key and Control + F stays the browser\'s; bind it with `keys=\'{"search":["Control+f","Meta+f"]}\'`.',
    },
    browser: [
      ['Arrow keys, Page Up, Page Down, Home (on the log)', 'Scroll the log. Scrolling up stops it following its end.'],
      ['End (on the log)', 'Scrolls to the end, which resumes following if scrolling up had stopped it.'],
    ],
  },
  'void-bar-chart': {
    intro: 'Pattern: [slider](https://www.w3.org/WAI/ARIA/apg/patterns/slider/). The drawing of a chart with two or more groups of bars is one tab stop. Focus from the keyboard shows the values of the last group, and each key moves to another one. The drawing runs from left to right in every page, so the arrow keys do too. With `orientation="horizontal"` the groups run down the page: with the default keys, Down Arrow goes to the next one and Up Arrow to the one before.',
    actions: {
      next: 'Reads the next group.',
      previous: 'Reads the previous group.',
      first: 'Reads the first group.',
      last: 'Reads the last group.',
      close: 'Hides the values. While none are shown the key is left to the page.',
    },
  },
  'void-donut-chart': {
    intro: 'Pattern: [slider](https://www.w3.org/WAI/ARIA/apg/patterns/slider/). The ring of a chart with two or more segments is one tab stop. Focus from the keyboard shows the last segment in the centre, and each key moves to another one. The segments run down the list beside the ring: with the default keys, Down Arrow goes to the next one and Up Arrow to the one before.',
    actions: {
      next: 'Reads the next segment.',
      previous: 'Reads the previous segment.',
      first: 'Reads the first segment.',
      last: 'Reads the last segment.',
      close: 'Hides the values. While none are shown the key is left to the page.',
    },
  },
  'void-line-chart': {
    intro: 'Pattern: [slider](https://www.w3.org/WAI/ARIA/apg/patterns/slider/). The drawing of a chart with two or more points is one tab stop. Focus from the keyboard shows the values at the last point, and each key moves to another point. The drawing runs from left to right in every page, so the arrow keys do too.',
    actions: {
      next: 'Reads the next point.',
      previous: 'Reads the previous point.',
      first: 'Reads the first point.',
      last: 'Reads the last point.',
      close: 'Hides the values. While none are shown the key is left to the page.',
    },
  },
  'void-splitter': {
    intro: 'Pattern: [window splitter](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/). Each `<void-splitter-separator>` is a `role="separator"` tab stop between adjacent `<void-splitter-item>` panes; arrow keys use Up/Down when `orientation="vertical"`.',
    actions: {
      decrement: 'Moves the separator back by `step`% (shrinks the preceding pane).',
      increment: 'Moves the separator forward by `step`% (grows the preceding pane).',
      previousPage: 'Moves the separator back by `step * 10`%.',
      nextPage: 'Moves the separator forward by `step * 10`%.',
      first: 'Moves the separator to the preceding pane\'s minimum size (`Home`).',
      last: 'Moves the separator to the preceding pane\'s maximum size (`End`).',
      activate: 'Toggles collapse when the preceding pane is `collapsible`, or resets the adjacent pair to its initial sizes.',
    },
    essential: ['decrement', 'increment', 'first', 'last', 'activate'],
  },
  'void-tree': {
    intro: 'Pattern: [tree view](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/). One `<void-tree-item>` is the tab stop (roving tabindex): the last focused, else the selected, else the first visible item. The keys act on the focused item; disabled items and items inside closed branches are skipped.',
    actions: {
      next: 'Moves focus to the next visible item.',
      previous: 'Moves focus to the previous visible item.',
      expand: 'On a closed branch, opens it; on an open branch, moves focus to its first child. Does nothing on a leaf. Mirrors in right-to-left text.',
      collapse: 'On an open branch, closes it; otherwise moves focus to the parent item. Mirrors in right-to-left text.',
      first: 'Moves focus to the first visible item.',
      last: 'Moves focus to the last visible item.',
      activate: 'Selects the focused item (`void-select`, and `void-change` when the value changed). With `selection="none"`, opens or closes a branch.',
      typeahead: 'Moves focus to the next visible item whose label starts with the typed characters.',
    },
    essential: ['next', 'previous', 'expand', 'collapse', 'activate'],
    browser: [['Tab, Shift + Tab', 'Move focus into and out of the tree (one tab stop).']],
  },
};
