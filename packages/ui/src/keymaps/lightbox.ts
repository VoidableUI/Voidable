import type { KeyMap } from '../keys.js';

export const browseKeys = { next: ['ArrowInlineEnd'], previous: ['ArrowInlineStart'] } satisfies KeyMap;

/** The picture on show. */
export const zoomKeys = { zoomIn: ['+', '='], zoomOut: ['-'], zoomFit: ['0'] } satisfies KeyMap;

/** While the picture is enlarged; they come before `browseKeys` then. Physical arrows: a picture does not mirror. */
export const panKeys = { panLeft: ['ArrowLeft'], panRight: ['ArrowRight'], panUp: ['ArrowUp'], panDown: ['ArrowDown'] } satisfies KeyMap;

/**
 * The open lightbox, whichever element it was opened from: the arrows move through its gallery, except while the
 * focus is inside the content of a `<void-lightbox>`, whose own keys they are, and while a picture is enlarged, which
 * they move. Nothing is bound while it is closed.
 */
export const lightboxKeys = { ...browseKeys, ...zoomKeys, ...panKeys, close: ['Escape'] } satisfies KeyMap;
