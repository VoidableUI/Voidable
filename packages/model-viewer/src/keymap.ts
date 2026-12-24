// SPDX-License-Identifier: MIT
import type { KeyMap } from '@voidable/ui/keys';

/** What the keys do while the view has the focus. None is a shortcut: nothing is bound anywhere else on the page. */
export const modelViewerKeys = {
  orbitLeft: ['ArrowLeft'],
  orbitRight: ['ArrowRight'],
  orbitUp: ['ArrowUp'],
  orbitDown: ['ArrowDown'],
  panLeft: ['Shift+ArrowLeft'],
  panRight: ['Shift+ArrowRight'],
  panUp: ['Shift+ArrowUp'],
  panDown: ['Shift+ArrowDown'],
  zoomIn: ['+', '='],
  zoomOut: ['-'],
  reset: ['Home'],
} satisfies KeyMap;

export type ModelViewerAction = keyof typeof modelViewerKeys;
