// SPDX-License-Identifier: MIT
import type { PictureAnswer } from './pictures.js';

/** What the parts of the editor ask of the element they are in. */
export interface EditorHost extends HTMLElement {
  readonly readonly: boolean;
  readonly shortcuts: boolean;
  readonly resolvePicture: ((address: string) => PictureAnswer | PromiseLike<PictureAnswer>) | null;
}
