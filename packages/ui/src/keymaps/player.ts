import type { KeyMap } from '../keys.js';

/** A wrapped `<audio>` or `<video>`: the arrows seek by `seek-step` seconds. Physical keys: a timeline does not flip in right-to-left pages. */
export const playerKeys = { seekBack: ['ArrowLeft'], seekForward: ['ArrowRight'] } satisfies KeyMap;
