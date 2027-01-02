import type { KeyMap } from '../keys.js';

/** The keys of a combobox one types in: every other key is the text field's. */
export const comboboxTextKeys = {
  next: ['ArrowDown'],
  previous: ['ArrowUp'],
  open: ['Alt+ArrowDown'],
  activate: ['Enter'],
  close: ['Escape', 'Alt+ArrowUp'],
} satisfies KeyMap;

/** Space, and every action from `first` on, only with `select-only`: nothing is typed there. */
export const comboboxKeys = {
  next: ['ArrowDown'],
  previous: ['ArrowUp'],
  open: ['Alt+ArrowDown'],
  activate: ['Enter', 'Space'],
  close: ['Escape', 'Alt+ArrowUp'],
  first: ['Home'],
  last: ['End'],
  nextPage: ['PageDown'],
  previousPage: ['PageUp'],
  typeahead: ['Printable'],
} satisfies KeyMap;

export const multiselectKeys = {
  next: ['ArrowDown'],
  previous: ['ArrowUp'],
  first: ['Home'],
  last: ['End'],
  nextPage: ['PageDown'],
  previousPage: ['PageUp'],
  activate: ['Enter', 'Space'],
  typeahead: ['Printable'],
  close: ['Escape', 'Alt+ArrowUp'],
} satisfies KeyMap;

export const calendarKeys = {
  previousDay: ['ArrowInlineStart'],
  nextDay: ['ArrowInlineEnd'],
  previousWeek: ['ArrowUp'],
  nextWeek: ['ArrowDown'],
  startOfWeek: ['Home'],
  endOfWeek: ['End'],
  previousMonth: ['PageUp'],
  nextMonth: ['PageDown'],
  previousYear: ['Shift+PageUp'],
  nextYear: ['Shift+PageDown'],
  activate: ['Enter', 'Space'],
} satisfies KeyMap;

export const datePickerKeys = { activate: ['Enter', 'Space'], open: ['ArrowDown'], close: ['Escape'] } satisfies KeyMap;

/** A field one types in, with a list: the keys of such a combobox. */
export const timePickerKeys = { ...comboboxTextKeys } satisfies KeyMap;

export const emojiPickerKeys = {
  previousColumn: ['ArrowInlineStart'],
  nextColumn: ['ArrowInlineEnd'],
  previousRow: ['ArrowUp'],
  nextRow: ['ArrowDown'],
  startOfRow: ['Home'],
  endOfRow: ['End'],
  activate: ['Enter', 'Space'],
} satisfies KeyMap;

/** The grid is the emoji picker's, and so are its keys. */
export const stickerPickerKeys = { ...emojiPickerKeys } satisfies KeyMap;
