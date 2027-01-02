// SPDX-License-Identifier: MIT
//
// Large documents draw only the blocks that were on the screen or near the cursor. Each other block is an
// empty box of about its height. On every key a browser tells the input method about the whole editable text
// it has in the page, which for a megabyte takes longer than everything the editor does.
//
// A browser's own search and a screen reader do not find what is not drawn, so documents of a usual size
// are drawn whole.
import type { Node } from 'prosemirror-model';
import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView, type NodeView } from 'prosemirror-view';

/** Larger documents than this, in characters, are drawn in part. */
export const LARGE = 150_000;
/** Blocks drawn at first, and beyond the screen on both sides. */
const FIRST = 40;
const AROUND = 20;

const key = new PluginKey<DecorationSet>('void-editor-drawn');

/** About how many lines a block takes. */
function lines(node: Node): number {
  if (node.type.name === 'line' || node.type.name === 'paragraph') return Math.max(1, Math.ceil(node.content.size / 75));
  if (node.type.spec.code) return node.textContent.split('\n').length + 1.5;
  if (node.isTextblock) return 1.5;
  if (node.type.name === 'table') return node.childCount * 1.6;
  let sum = 0;
  node.forEach((child) => (sum += lines(child)));
  return sum || 1;
}

/**
 * The blocks that are boxes. Nodes never change, so a block that was edited is another one and is drawn. This
 * is not a decoration because the engine compares every block with every decoration.
 */
const far = new WeakSet<Node>();

class Box implements NodeView {
  readonly dom = document.createElement('div');

  constructor(private readonly _node: Node) {
    this.dom.className = 'void-editor-box';
    this.dom.contentEditable = 'false';
    this.dom.style.blockSize = `${lines(_node) * 1.5}em`;
  }

  update(node: Node): boolean {
    return node === this._node && far.has(node);
  }

  ignoreMutation(): boolean {
    return true;
  }
}

/** For every kind of block: a box while it is far, and otherwise (undefined) what the schema says. */
export const boxes = Object.fromEntries(
  ['paragraph', 'heading', 'blockquote', 'bullet_list', 'ordered_list', 'code_block', 'raw_block', 'table', 'line'].map((name) => [name, (node: Node) => (far.has(node) ? new Box(node) : undefined) as unknown as NodeView]),
);

/** Draws the boxes among the blocks from `first` to `last`. A decoration makes the engine look at them again. */
function draw(doc: Node, ranges: readonly [number, number][]): DecorationSet {
  const found: Decoration[] = [];
  let pos = 0;
  const end = Math.max(...ranges.map(([, last]) => last));
  for (let i = 0; i <= end && i < doc.childCount; i++) {
    const node = doc.child(i);
    if (far.has(node) && ranges.some(([first, last]) => i >= first && i <= last)) {
      far.delete(node);
      found.push(Decoration.node(pos, pos + node.nodeSize, {}, { drawn: true }));
    }
    pos += node.nodeSize;
  }
  return found.length ? DecorationSet.create(doc, found) : DecorationSet.empty;
}

/** Which blocks are boxes at first. A document that is shown again draws what is new in it. */
function start(doc: Node): void {
  if (doc.content.size >= LARGE) doc.forEach((node, _pos, i) => void (i >= FIRST && far.add(node)));
}

export const drawn = new Plugin<DecorationSet>({
  key,
  state: {
    init: (_config, { doc }) => {
      start(doc);
      return DecorationSet.empty;
    },
    apply(tr, _old, _before, { doc, selection }) {
      const ranges: [number, number][] = [];
      const seen = tr.getMeta(key) as [number, number] | undefined;
      if (seen) ranges.push(seen);
      if (tr.selectionSet || tr.docChanged) for (const at of [selection.$anchor, selection.$head]) ranges.push([at.index(0) - 1, at.index(0) + 1]);
      return ranges.length && doc.content.size >= LARGE ? draw(doc, ranges) : DecorationSet.empty;
    },
  },
  props: { decorations: (state) => key.getState(state) },
  view(view) {
    let queued = 0;
    const look = () => {
      queued = 0;
      const { doc } = view.state;
      if (doc.content.size < LARGE) return;
      const [first, last] = onScreen(view);
      const from = Math.max(0, first - AROUND);
      const to = Math.min(doc.childCount - 1, last + AROUND);
      let any = false;
      for (let i = from; i <= to && !any; i++) any = far.has(doc.child(i));
      if (!any) return;
      // What is above the screen may turn out higher or lower than its box.
      const before = view.dom.children[first]?.getBoundingClientRect().top ?? 0;
      view.dispatch(view.state.tr.setMeta(key, [from, to]));
      const now = view.dom.children[first]?.getBoundingClientRect().top ?? 0;
      if (Math.abs(now - before) > 1) scroller(view.dom).scrollBy(0, now - before);
      queue();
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

/** The first and last block on the screen, found by halving. */
export function onScreen(view: EditorView): [number, number] {
  const { children } = view.dom;
  const find = (y: number) => {
    let low = 0;
    let high = children.length - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (children[mid]!.getBoundingClientRect().bottom < y) low = mid + 1;
      else high = mid;
    }
    return low;
  };
  return [find(0), find(window.innerHeight)];
}

export function scroller(from: Element): Element {
  for (let node = from.parentElement; node; node = node.parentElement) if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  return document.scrollingElement!;
}
