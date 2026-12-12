import type { KeyMap } from '../keys.js';

export const splitterKeys = {
  decrement: ['ArrowInlineStart'],
  increment: ['ArrowInlineEnd'],
  previousPage: ['Shift+ArrowInlineStart'],
  nextPage: ['Shift+ArrowInlineEnd'],
  first: ['Home'],
  last: ['End'],
  activate: ['Enter'],
} satisfies KeyMap;

/** Vertical splitter separator key bindings. */
export const splitterVerticalKeys = {
  decrement: ['ArrowUp'],
  increment: ['ArrowDown'],
  previousPage: ['Shift+ArrowUp'],
  nextPage: ['Shift+ArrowDown'],
  first: ['Home'],
  last: ['End'],
  activate: ['Enter'],
} satisfies KeyMap;
