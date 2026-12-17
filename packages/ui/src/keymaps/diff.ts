import type { KeyMap } from '../keys.js';

/**
 * The keys of a diff act only on its own controls: the title of a collapsible diff, an expand bar, and the line
 * that holds the comment stop of a `commentable` diff (one line at a time is in the tab order). None is a
 * shortcut: each works only while focus is on that control, and the arrow keys only move between lines while a
 * line has focus.
 */
export const diffKeys = {
  activate: ['Enter', 'Space'],
  next: ['ArrowDown'],
  previous: ['ArrowUp'],
  previousColumn: ['ArrowLeft'],
  nextColumn: ['ArrowRight'],
} satisfies KeyMap;
