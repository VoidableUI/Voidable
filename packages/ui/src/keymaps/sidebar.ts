import type { KeyMap } from '../keys.js';

/**
 * Separator of a resizable sidebar. The actions name what happens to the width (`decrement` narrows it), so the
 * arrow that narrows a sidebar on the start side is the one that widens a sidebar on the end side: the separator
 * follows the arrow in both. `close` is not the separator's: it hides the name of an item of the collapsed sidebar.
 */
export const sidebarKeys = {
  decrement: ['ArrowInlineStart'],
  increment: ['ArrowInlineEnd'],
  previousPage: ['Shift+ArrowInlineStart'],
  nextPage: ['Shift+ArrowInlineEnd'],
  first: ['Home'],
  last: ['End'],
  reset: ['Enter'],
  close: ['Escape'],
} satisfies KeyMap;

/** The same actions for `side="end"`: the arrows swap, so the separator still moves the way the arrow points. */
export const sidebarEndKeys = {
  decrement: ['ArrowInlineEnd'],
  increment: ['ArrowInlineStart'],
  previousPage: ['Shift+ArrowInlineEnd'],
  nextPage: ['Shift+ArrowInlineStart'],
  first: ['Home'],
  last: ['End'],
  reset: ['Enter'],
  close: ['Escape'],
} satisfies KeyMap;
