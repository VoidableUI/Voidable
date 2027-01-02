// SPDX-License-Identifier: MIT
//
// The Markdown itself, one block per line. Each line keeps its own line end, so nothing is lost here either.
import { highlightTree, tagHighlighter, tags } from '@lezer/highlight';
import { TreeFragment, type Tree } from '@lezer/common';
import { baseKeymap } from 'prosemirror-commands';
import { history } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { Fragment, type Node, Schema, Slice } from 'prosemirror-model';
import { EditorState, Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { drawn, onScreen } from './drawn.js';
import { near } from './near.js';
import { markdownParser } from './syntax.js';

export const plainSchema = new Schema({
  nodes: {
    doc: { content: 'line+' },
    line: { content: 'text*', attrs: { end: { default: '\n' } }, parseDOM: [{ tag: 'div' }, { tag: 'p' }], toDOM: () => ['div', 0] },
    text: {},
  },
});
const { line: lineType } = plainSchema.nodes;

const lines = (text: string): Node[] => text.split('\n').map((line) => {
  const windows = line.endsWith('\r');
  const words = windows ? line.slice(0, -1) : line;
  return lineType!.create(windows ? { end: '\r\n' } : null, words ? plainSchema.text(words) : undefined);
});

/** The text, with the line end each line was given. */
export function plainText(doc: Node): string {
  const out: string[] = [];
  doc.forEach((line, _o, i) => out.push(line.textContent, i < doc.childCount - 1 ? line.attrs.end : ''));
  return out.join('');
}

export function plainOffset(doc: Node, pos: number): number {
  const at = doc.resolve(pos);
  let offset = at.parentOffset;
  for (let i = 0; i < at.index(0); i++) offset += doc.child(i).content.size + doc.child(i).attrs.end.length;
  return offset;
}

export function plainPosition(doc: Node, offset: number): number {
  let pos = 0;
  for (let i = 0; i < doc.childCount; i++) {
    const line = doc.child(i);
    const length = line.content.size + (i < doc.childCount - 1 ? line.attrs.end.length : 0);
    if (offset < length || i === doc.childCount - 1) return pos + 1 + Math.min(offset, line.content.size);
    offset -= length;
    pos += line.nodeSize;
  }
  return pos;
}

const marks = tagHighlighter([
  { tag: [tags.processingInstruction, tags.contentSeparator], class: 'void-editor-sign' },
  { tag: tags.heading, class: 'void-editor-strong' },
  { tag: tags.strong, class: 'void-editor-strong' },
  { tag: tags.emphasis, class: 'void-editor-em' },
  { tag: [tags.url, tags.labelName], class: 'void-editor-url' },
]);

interface Colours {
  tree: Tree;
  fragments: readonly TreeFragment[];
  from: number;
  to: number;
  set: DecorationSet;
}
const key = new PluginKey<Colours>('void-editor-colours');
/** How many lines are coloured around the ones on the screen. */
const AROUND = 60;

const flat = (doc: Node): string => doc.textBetween(0, doc.content.size, '\n');

/** Colours only what is on the screen; the reader goes on from what it knew. */
function colour(doc: Node, tree: Tree, fragments: readonly TreeFragment[], from: number, to: number): Colours {
  const found: Decoration[] = [];
  let pos = 0;
  let offset = 0;
  const starts: { pos: number; offset: number; size: number }[] = [];
  for (let i = 0; i < Math.min(to, doc.childCount); i++) {
    const { size } = doc.child(i).content;
    if (i >= from) starts.push({ pos: pos + 1, offset, size });
    pos += size + 2;
    offset += size + 1;
  }
  const first = starts[0];
  const last = starts.at(-1);
  if (first && last) {
    let line = 0;
    highlightTree(tree, marks, (start, end, name) => {
      while (line < starts.length - 1 && starts[line + 1]!.offset <= start) line++;
      for (let i = line; i < starts.length && starts[i]!.offset < end; i++) {
        const { pos: at, offset: base, size } = starts[i]!;
        const a = Math.max(0, start - base);
        const b = Math.min(size, end - base);
        if (b > a) found.push(Decoration.inline(at + a, at + b, { class: name }));
      }
    }, first.offset, last.offset + last.size);
  }
  return { tree, fragments, from, to, set: DecorationSet.create(doc, found) };
}

function read(doc: Node, fragments: readonly TreeFragment[] = []): { tree: Tree; fragments: readonly TreeFragment[] } {
  const tree = markdownParser.parse(flat(doc), fragments);
  return { tree, fragments: TreeFragment.addTree(tree, fragments) };
}

const colours = new Plugin<Colours>({
  key,
  state: {
    init: (_config, { doc }) => {
      const { tree, fragments } = read(doc);
      return colour(doc, tree, fragments, 0, AROUND * 2);
    },
    apply(tr, old, _before, { doc }) {
      const seen = tr.getMeta(key) as { from: number; to: number } | undefined;
      if (!tr.docChanged) return seen ? colour(doc, old.tree, old.fragments, seen.from, seen.to) : old;
      let { fragments } = old;
      const start = tr.before.content.findDiffStart(doc.content);
      if (start !== null) {
        const end = tr.before.content.findDiffEnd(doc.content)!;
        const a = plainFlat(tr.before, start);
        fragments = TreeFragment.applyChanges(fragments, [{ fromA: a, toA: Math.max(a, plainFlat(tr.before, Math.max(start, end.a))), fromB: a, toB: Math.max(a, plainFlat(doc, Math.max(start, end.b))) }]);
      }
      const now = read(doc, fragments);
      return colour(doc, now.tree, now.fragments, old.from, old.to);
    },
  },
  props: { decorations: (state) => key.getState(state)!.set },
  view(view) {
    let queued = 0;
    const look = () => {
      queued = 0;
      const [from, last] = onScreen(view);
      const to = last + 1;
      const now = key.getState(view.state)!;
      if (from >= now.from && to <= now.to) return;
      view.dispatch(view.state.tr.setMeta(key, { from: Math.max(0, from - AROUND), to: to + AROUND }));
    };
    const queue = () => (queued ||= requestAnimationFrame(look));
    document.addEventListener('scroll', queue, { capture: true, passive: true });
    queue();
    return {
      destroy() {
        document.removeEventListener('scroll', queue, { capture: true });
        cancelAnimationFrame(queued);
      },
    };
  },
});

/** An offset in the text with one character per line end. */
function plainFlat(doc: Node, pos: number): number {
  const at = doc.resolve(Math.min(pos, doc.content.size));
  // Each line before counts two places in the document and one in the text.
  return Math.max(0, pos - at.index(0) - (at.depth ? 1 : 0));
}

/** The headings outside lists and quotes: each one's level, its line, and its text as it is written. */
export function plainHeadings(state: EditorState): { level: number; position: number; raw: string }[] {
  const { tree } = key.getState(state)!;
  const { doc } = state;
  const out: { level: number; position: number; raw: string }[] = [];
  let line = 0;
  let offset = 0;
  let position = 0;
  let text: string | undefined;
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    const level = /^(?:ATX|Setext)Heading(\d)$/.exec(node.name)?.[1];
    if (!level) continue;
    for (; line < doc.childCount - 1 && offset + doc.child(line).content.size + 1 <= node.from; line++) {
      offset += doc.child(line).content.size + 1;
      position += doc.child(line).nodeSize;
    }
    out.push({ level: Number(level), position, raw: (text ??= flat(doc)).slice(node.from, node.to) });
  }
  return out;
}

export function plainState(text: string, keys: Plugin): EditorState {
  return EditorState.create({
    doc: plainSchema.nodes.doc!.create(null, lines(text)),
    plugins: [
      keys,
      keymap(baseKeymap),
      history(),
      colours,
      drawn,
      near,
      new Plugin({
        props: {
          clipboardTextParser: (given) => new Slice(Fragment.from(lines(given.replace(/\r\n?/g, '\n'))), 1, 1),
          clipboardTextSerializer: (slice) => slice.content.textBetween(0, slice.content.size, '\n'),
        },
      }),
    ],
  });
}
