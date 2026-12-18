import type { KeyMap } from '../keys.js';

/** A horizontal toolbar moves along the reading direction; Home and End go to the ends. */
export const toolbarKeys = {
  next: ['ArrowInlineEnd'],
  previous: ['ArrowInlineStart'],
  first: ['Home'],
  last: ['End'],
} satisfies KeyMap;

/** What a vertical toolbar starts with. */
export const toolbarVerticalKeys = {
  next: ['ArrowDown'],
  previous: ['ArrowUp'],
  first: ['Home'],
  last: ['End'],
} satisfies KeyMap;
