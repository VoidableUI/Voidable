import type { KeyMap } from '../keys.js';

/** Of a list whose rows can be selected. Space on a row's checkbox is the checkbox's own key. */
export const listKeys = {
  selectRange: ['Shift+Space'],
  cancel: ['Escape'],
} satisfies KeyMap;
