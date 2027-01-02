// SPDX-License-Identifier: MIT
//
// The finished look: ProseMirror with the schema, lists, tables, and what one types as Markdown.
import { baseKeymap } from 'prosemirror-commands';
import { dropCursor } from 'prosemirror-dropcursor';
import { gapCursor } from 'prosemirror-gapcursor';
import { history } from 'prosemirror-history';
import { InputRule, inputRules, textblockTypeInputRule, wrappingInputRule } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import type { MarkType, Node, NodeType } from 'prosemirror-model';
import { EditorState, Plugin } from 'prosemirror-state';
import { tableEditing } from 'prosemirror-tables';
import type { EditorView, NodeView, NodeViewConstructor } from 'prosemirror-view';
import { bareAddresses } from './bare.js';
import { leaveBlock } from './commands.js';
import { boxes, drawn } from './drawn.js';
import type { EditorHost } from './host.js';
import { near } from './near.js';
import { clipboardSerializer, cleanHtml, textSlice } from './paste.js';
import { Pictures, PictureView, pressed } from './pictures.js';
import { RawView } from './raw.js';
import { schema } from './schema.js';

const { nodes, marks } = schema as unknown as { nodes: Record<string, NodeType>; marks: Record<string, MarkType> };

const rules = inputRules({
  rules: [
    textblockTypeInputRule(/^(#{1,6})\s$/, nodes.heading!, (match) => ({ level: match[1]!.length })),
    textblockTypeInputRule(/^```([\w+#.-]*)\s$/, nodes.code_block!, (match) => ({ info: match[1] })),
    wrappingInputRule(/^\s*>\s$/, nodes.blockquote!),
    wrappingInputRule(/^\s*([-+*])\s$/, nodes.bullet_list!, (match) => ({ marker: match[1] })),
    wrappingInputRule(/^(\d+)([.)])\s$/, nodes.ordered_list!, (match) => ({ start: Number(match[1]), marker: match[2] }), (match, node) => node.childCount + node.attrs.start === Number(match[1])),
    new InputRule(/^\[([ x])\]\s$/, (state, match, start, end) => {
      const { $from } = state.selection;
      const item = $from.node(-1);
      if (item?.type !== nodes.list_item) return null;
      return state.tr.delete(start, end).setNodeMarkup($from.before(-1), null, { checked: match[1] === 'x' });
    }),
  ],
});

/** Signs that close: the text between them gets the mark. */
const closers = inputRules({
  rules: (
    [
      [/(?:^|[^*])(\*\*([^*\s](?:[^*]*[^*\s])?)\*\*)$/, 'strong', 2],
      [/(?:^|[^*])(\*([^*\s](?:[^*]*[^*\s])?)\*)$/, 'em', 1],
      [/(?:^|[^`])(`([^`]+)`)$/, 'code', 1],
      [/(?:^|[^~])(~~([^~\s](?:[^~]*[^~\s])?)~~)$/, 'strike', 2],
    ] as const
  ).map(
    ([pattern, name, size]) =>
      new InputRule(pattern, (state, match, _start, end) => {
        // The last sign is not in the document yet.
        const from = end - match[1]!.length + 1;
        const tr = state.tr;
        if (size > 1) tr.delete(end - size + 1, end);
        tr.delete(from, from + size);
        return tr.addMark(from, from + match[2]!.length, marks[name]!.create()).removeStoredMark(marks[name]!);
      }),
  ),
});

/** The check box of a task. It is a control, so it is reached with Tab and pressed with Space. */
class ItemView implements NodeView {
  readonly dom = document.createElement('li');
  readonly contentDOM: HTMLElement;
  private readonly _box: HTMLInputElement | null = null;

  constructor(node: Node, view: EditorView, getPos: () => number | undefined, host: EditorHost) {
    this.contentDOM = this.dom;
    if (node.attrs.checked === null) return;
    this.contentDOM = document.createElement('div');
    this.contentDOM.id = `void-editor-task-${++ItemView._count}`;
    this._box = document.createElement('input');
    this._box.type = 'checkbox';
    this._box.contentEditable = 'false';
    this._box.disabled = host.readonly;
    this._box.setAttribute('aria-labelledby', this.contentDOM.id);
    this._box.addEventListener('change', () => {
      const pos = getPos();
      if (pos !== undefined) view.dispatch(view.state.tr.setNodeAttribute(pos, 'checked', this._box!.checked));
    });
    this.dom.append(this._box, this.contentDOM);
    this.update(node);
  }

  private static _count = 0;

  update(node: Node): boolean {
    if (node.type !== nodes.list_item || (node.attrs.checked === null) !== !this._box) return false;
    if (this._box) {
      this._box.checked = node.attrs.checked;
      this.dom.dataset.checked = String(node.attrs.checked);
    }
    return true;
  }

  stopEvent(event: Event): boolean {
    return event.target === this._box;
  }

  ignoreMutation(mutation: { target: globalThis.Node; type: string }): boolean {
    return mutation.type !== 'selection' && !this.contentDOM.contains(mutation.target);
  }
}

/** How the blocks are drawn, for one opening of a document. */
export function nodeViews(host: EditorHost): Record<string, NodeViewConstructor> {
  const pictures = new Pictures(host);
  return {
    ...boxes,
    list_item: (node, view, getPos) => new ItemView(node, view, getPos, host),
    image: (node, view, getPos) => new PictureView(node, view, getPos, host, pictures),
    raw_block: (node) => boxes.raw_block!(node) ?? new RawView(node, host),
  };
}

const paste = new Plugin({
  props: {
    clipboardSerializer,
    transformPastedHTML: cleanHtml,
    clipboardTextParser: (text, _context, plain) => (plain ? null! : textSlice(text)),
  },
});

const always = [pressed, bareAddresses, paste, keymap({ ArrowDown: leaveBlock }), keymap(baseKeymap), tableEditing(), gapCursor(), dropCursor(), history()];

/** `keys` comes before everything else that looks at keys. */
export const richPlugins = (keys: Plugin, shortcuts: boolean): Plugin[] => [drawn, near, keys, ...(shortcuts ? [rules, closers] : []), ...always];

export const richState = (doc: Node, keys: Plugin, shortcuts: boolean): EditorState => EditorState.create({ doc, plugins: richPlugins(keys, shortcuts) });
