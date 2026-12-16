import type { KeyMap } from '../keys.js';

/**
 * The open lightbox of a `<void-lightbox>`: the arrows move through its gallery, except while the focus is inside the
 * content, whose own keys they are. Nothing is bound while it is closed.
 */
export const lightboxKeys = { next: ['ArrowInlineEnd'], previous: ['ArrowInlineStart'], close: ['Escape'] } satisfies KeyMap;
