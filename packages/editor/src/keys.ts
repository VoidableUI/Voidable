// SPDX-License-Identifier: MIT
//
// The keys of the editor, as named actions an application can rebind or turn off (`keys`, `configureKeys`).
// What is not here is the editing of text itself (arrows, Backspace, Ctrl+A), as in any text field.
import { actionFor, type KeyMap } from '@voidable/ui/keys';

/** Ctrl does other things in the text fields of a Mac, so this is one key and not both. */
const MOD = /^(Mac|iP)/.test(globalThis.navigator?.platform ?? '') ? 'Meta' : 'Control';

const general = {
  undo: [`${MOD}+z`],
  redo: [`${MOD}+Shift+z`, `${MOD}+y`],
  newBlock: ['Enter'],
  lineBreak: ['Shift+Enter'],
  /** The next Tab leaves the editor, wherever the cursor is. */
  leave: ['Escape'],
  // Shortcuts are off until the application asks for them: with the `shortcuts` attribute, or one by one in `keys`.
  bold: [],
  italic: [],
  strike: [],
  code: [],
  toggleTask: [],
} satisfies KeyMap;
const asked = { ...general, bold: [`${MOD}+b`], italic: [`${MOD}+i`], code: [`${MOD}+e`], toggleTask: [`${MOD}+Enter`] } satisfies KeyMap;
const inList = { indent: ['Tab'], outdent: ['Shift+Tab'] } satisfies KeyMap;
const inTable = { nextCell: ['Tab'], previousCell: ['Shift+Tab'] } satisfies KeyMap;

export type EditorAction = keyof typeof general | keyof typeof inList | keyof typeof inTable;
export const editorKeys: KeyMap = { ...general, ...inList, ...inTable };

/** The action a key is, where the cursor is. */
export function editorAction(host: HTMLElement & { shortcuts: boolean }, event: KeyboardEvent, place: 'list' | 'table' | null): EditorAction | undefined {
  // The engine makes events of its own for what a phone's keyboard did; they have no modifiers.
  const { key, ctrlKey = false, altKey = false, metaKey = false, shiftKey = false, isComposing = false, keyCode, defaultPrevented } = event;
  const plain = { key, ctrlKey, altKey, metaKey, shiftKey, isComposing, keyCode, defaultPrevented } as KeyboardEvent;
  const map = { ...(host.shortcuts ? asked : general), ...(place === 'list' ? inList : place === 'table' ? inTable : {}) };
  return actionFor(host, plain, map) as EditorAction | undefined;
}
