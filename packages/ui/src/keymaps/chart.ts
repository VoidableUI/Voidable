import type { KeyMap } from '../keys.js';

/** The drawing of a chart runs from left to right in every page, so its arrow keys do too. */
export const chartKeys = {
  next: ['ArrowRight', 'ArrowUp'],
  previous: ['ArrowLeft', 'ArrowDown'],
  first: ['Home'],
  last: ['End'],
  close: ['Escape'],
} satisfies KeyMap;
