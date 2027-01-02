// SPDX-License-Identifier: MIT
//
// What can be done to the text, by name: for toolbars, and for the keys.
import { setBlockType, toggleMark, wrapIn } from 'prosemirror-commands';
import { redo, undo } from 'prosemirror-history';
import type { MarkType, Node, NodeType } from 'prosemirror-model';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import { type Command, type EditorState, TextSelection } from 'prosemirror-state';
import { addColumnAfter, addColumnBefore, addRowAfter, addRowBefore, deleteColumn, deleteRow, deleteTable } from 'prosemirror-tables';
import { isDangerous, linkTarget } from './address.js';
import { schema } from './schema.js';

const { nodes, marks } = schema as unknown as { nodes: Record<string, NodeType>; marks: Record<string, MarkType> };

/** Whether the cursor is in a list or in a table, whichever is closer. */
export function placeOf(state: EditorState): 'list' | 'table' | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type === nodes.list_item) return 'list';
    if ($from.node(depth).type === nodes.table) return 'table';
  }
  return null;
}

/** The position of the item the cursor is in, and how many items are around that one. */
function itemAt(state: EditorState): { pos: number; node: Node; level: number } | null {
  const { $from } = state.selection;
  let found: { pos: number; node: Node; level: number } | null = null;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type !== nodes.list_item) continue;
    if (found) found.level++;
    else found = { pos: $from.before(depth), node: $from.node(depth), level: 0 };
  }
  return found;
}

export const indent: Command = sinkListItem(nodes.list_item!);
/** Not for an item of the outermost list: that would take the list away. */
export const outdent: Command = (state, dispatch) => !!itemAt(state)?.level && liftListItem(nodes.list_item!)(state, dispatch);

const toggleTask: Command = (state, dispatch) => {
  const item = itemAt(state);
  if (!item || item.node.attrs.checked === null) return false;
  dispatch?.(state.tr.setNodeAttribute(item.pos, 'checked', !item.node.attrs.checked));
  return true;
};


export const hardBreak: Command = (state, dispatch) => {
  if (!state.selection.$from.parent.inlineContent || state.selection.$from.parent.type.spec.code) return false;
  dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break!.create(), true).scrollIntoView());
  return true;
};

/** A new item of a task list is a task that is open. */
export const splitItem: Command = (state, dispatch) => {
  const item = state.selection.$from.node(-1);
  return splitListItem(nodes.list_item!, item?.type === nodes.list_item && item.attrs.checked !== null ? { checked: false } : undefined)(state, dispatch);
};

/** Leaves the block at the end of the document when there is nothing after it. */
export const leaveBlock: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  if (!empty || !$head.parent.type.spec.code || $head.parentOffset < $head.parent.content.size || $head.end(1) + 1 < state.doc.content.size) return false;
  const end = state.doc.content.size;
  const tr = state.tr.insert(end, nodes.paragraph!.create());
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView());
  return true;
};

const newTable = (): Node => {
  const row = (type: string) => nodes.table_row!.create(null, [0, 1, 2].map(() => nodes[type]!.create()));
  return nodes.table!.create(null, [row('table_header'), row('table_cell'), row('table_cell')]);
};

const insert = (make: () => Node): Command => (state, dispatch) => {
  const { $from } = state.selection;
  const node = make();
  const empty = $from.parent.type === nodes.paragraph && $from.parent.content.size === 0;
  const at = empty ? $from.before() : $from.after();
  if (!$from.depth || !$from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), node.type)) return false;
  const tr = empty ? state.tr.replaceWith(at, at + 2, node) : state.tr.insert(at, node);
  dispatch?.(tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1))).scrollIntoView());
  return true;
};

const list = (type: string, checked: boolean | null): Command => (state, dispatch) => {
  const { $from, $to } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if (!/_list$/.test($from.node(depth).type.name)) continue;
    const current = $from.node(depth);
    const task = $from.node(depth + 1).attrs.checked !== null;
    // The same again takes the list away, another kind changes it.
    if (current.type.name === type && task === (checked !== null)) return liftListItem(nodes.list_item!)(state, dispatch);
    const tr = state.tr;
    if (current.type.name !== type) tr.setNodeMarkup($from.before(depth), nodes[type]!, { tight: current.attrs.tight });
    let at = $from.start(depth);
    current.forEach((item) => {
      if (at + item.nodeSize > $from.pos && at < $to.pos) tr.setNodeMarkup(at, null, { checked: checked === null ? null : (item.attrs.checked ?? false) });
      at += item.nodeSize;
    });
    dispatch?.(tr);
    return true;
  }
  return wrapInList(nodes[type]!)(state, dispatch && ((tr) => {
    if (checked !== null) tr.doc.nodesBetween(tr.selection.from, tr.selection.to, (node, pos) => void (node.type === nodes.list_item && tr.setNodeMarkup(pos, null, { checked })));
    dispatch(tr);
  }));
};

const picture = (value: PictureValue): Command => (state, dispatch) => {
  if (!value?.src || isDangerous(value.src) || state.selection.$from.parent.type.spec.code || !state.selection.$from.parent.inlineContent) return false;
  dispatch?.(state.tr.replaceSelectionWith(nodes.image!.create({ src: value.src, alt: value.alt ?? '', title: value.title ?? '' }), false).scrollIntoView());
  return true;
};

export interface PictureValue {
  /** The address as it is written into the Markdown. */
  src: string;
  alt?: string;
  title?: string;
}

/** What `run()` can do, and the value each needs. */
export interface EditorCommands {
  undo: undefined;
  redo: undefined;
  bold: undefined;
  italic: undefined;
  strike: undefined;
  code: undefined;
  /** The address. Without one the link is taken away. */
  link: string | null;
  text: undefined;
  /** The level, 1 to 6. */
  heading: number;
  bullets: undefined;
  numbers: undefined;
  tasks: undefined;
  toggleTask: undefined;
  indent: undefined;
  outdent: undefined;
  quote: undefined;
  codeBlock: undefined;
  line: undefined;
  picture: PictureValue;
  table: undefined;
  rowBefore: undefined;
  rowAfter: undefined;
  columnBefore: undefined;
  columnAfter: undefined;
  deleteRow: undefined;
  deleteColumn: undefined;
  deleteTable: undefined;
}
export type EditorCommand = keyof EditorCommands;

export const commands: { [Name in EditorCommand]: (value: EditorCommands[Name]) => Command } = {
  undo: () => undo,
  redo: () => redo,
  bold: () => toggleMark(marks.strong!),
  italic: () => toggleMark(marks.em!),
  strike: () => toggleMark(marks.strike!),
  code: () => toggleMark(marks.code!),
  link: (href) => (state, dispatch) => {
    if (!href) return toggleMark(marks.link!)(state, dispatch);
    return linkTarget(href) !== null && toggleMark(marks.link!, { href }, { removeWhenPresent: false })(state, dispatch);
  },
  text: () => setBlockType(nodes.paragraph!),
  heading: (level) => setBlockType(nodes.heading!, { level: Math.min(6, Math.max(1, Math.round(Number(level)) || 1)) }),
  bullets: () => list('bullet_list', null),
  numbers: () => list('ordered_list', null),
  tasks: () => list('bullet_list', false),
  toggleTask: () => toggleTask,
  indent: () => indent,
  outdent: () => outdent,
  quote: () => wrapIn(nodes.blockquote!),
  codeBlock: () => setBlockType(nodes.code_block!),
  line: () => insert(() => nodes.horizontal_rule!.create()),
  picture,
  table: () => insert(newTable),
  rowBefore: () => addRowBefore,
  rowAfter: () => addRowAfter,
  columnBefore: () => addColumnBefore,
  columnAfter: () => addColumnAfter,
  deleteRow: () => deleteRow,
  deleteColumn: () => deleteColumn,
  deleteTable: () => deleteTable,
};

/** Enter on a second empty line at the end of a code block goes on below it. */
export const leaveBlockOnEmptyLine: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  if (!empty || $head.parent.type !== nodes.code_block || $head.parentOffset !== $head.parent.content.size || !$head.parent.textContent.endsWith('\n\n')) return false;
  const tr = state.tr.delete($head.pos - 2, $head.pos);
  const after = tr.mapping.map($head.after());
  tr.insert(after, nodes.paragraph!.create());
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
  return true;
};
