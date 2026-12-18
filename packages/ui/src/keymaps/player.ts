import type { KeyMap } from '../keys.js';

/**
 * A wrapped `<audio>` or `<video>`: the arrows seek by `seek-step` seconds while the focus is on the media element.
 * Physical keys: a timeline does not flip in right-to-left pages. A video with a lightbox adds the actions of the open
 * lightbox, which act while the focus is on its buttons.
 */
export const playerKeys = {
  seekBack: ['ArrowLeft'],
  seekForward: ['ArrowRight'],
  next: ['ArrowInlineEnd'],
  previous: ['ArrowInlineStart'],
  close: ['Escape'],
} satisfies KeyMap;
