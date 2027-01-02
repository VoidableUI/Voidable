// SPDX-License-Identifier: MIT
import { Plugin } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

/**
 * Marks the blocks around the cursor. The others are only drawn on the screen (`content-visibility`), and a
 * browser types into the wrong place when the cursor is put into a block it has not drawn yet, such as the
 * one that Enter just made.
 */
export const near = new Plugin({
  props: {
    decorations({ doc, selection }) {
      const found = new Map<number, Decoration>();
      for (const at of [selection.$anchor, selection.$head]) {
        const index = at.index(0);
        let pos = at.depth ? at.before(1) : at.pos;
        if (index > 0) pos -= doc.child(index - 1).nodeSize;
        for (let i = Math.max(0, index - 1); i <= index + 1 && i < doc.childCount; i++) {
          const end = pos + doc.child(i).nodeSize;
          found.set(pos, Decoration.node(pos, end, { class: 'void-editor-near' }));
          pos = end;
        }
      }
      return DecorationSet.create(doc, [...found.values()]);
    },
  },
});
