import type { KeyMap } from '../keys.js';

/** The WAI-ARIA tree view keys, on the focused `<void-tree-item>`. */
export const treeKeys = {
  next: ['ArrowDown'],
  previous: ['ArrowUp'],
  expand: ['ArrowInlineEnd'],
  collapse: ['ArrowInlineStart'],
  first: ['Home'],
  last: ['End'],
  activate: ['Enter', 'Space'],
  typeahead: ['Printable'],
} satisfies KeyMap;
