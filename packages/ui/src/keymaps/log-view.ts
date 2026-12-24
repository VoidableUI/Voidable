import type { KeyMap } from '../keys.js';

/**
 * Enter, Shift + Enter and Escape act only in the log's own search field. Moving to that field from the log is a
 * shortcut, so `search` has no default key: an application binds it with `keys='{"search":["Control+f","Meta+f"]}'`,
 * and until then Control + F stays the browser's.
 */
export const logViewKeys = {
  next: ['Enter'],
  previous: ['Shift+Enter'],
  cancel: ['Escape'],
  search: [],
} satisfies KeyMap;
