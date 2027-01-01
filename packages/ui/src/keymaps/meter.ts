import type { KeyMap } from '../keys.js';

/** Unlike a chart's drawing, the bar follows the direction of the text, so its arrow keys do too. */
export const meterKeys = {
  next: ['ArrowInlineEnd', 'ArrowDown'],
  previous: ['ArrowInlineStart', 'ArrowUp'],
  first: ['Home'],
  last: ['End'],
  close: ['Escape'],
} satisfies KeyMap;
