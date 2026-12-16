import type { KeyMap } from '../keys.js';

/** The open lightbox of an image: the arrows move through its gallery. Nothing is bound while it is closed. */
export const imageKeys = { next: ['ArrowInlineEnd'], previous: ['ArrowInlineStart'], close: ['Escape'] } satisfies KeyMap;
