// SPDX-License-Identifier: MIT
//
// A web address that stands in the text by itself is a link to what it says. When it is edited, the link goes
// where it now says. Without this it would keep its old target and be written as `[new](old)`.
import type { Mark, Node } from 'prosemirror-model';
import { isHistoryTransaction } from 'prosemirror-history';
import { Plugin, PluginKey, type Transaction } from 'prosemirror-state';
import { parseMarkdown } from './parse.js';
import { schema } from './schema.js';

const { link, code, spelling } = schema.marks as unknown as Record<'link' | 'code' | 'spelling', import('prosemirror-model').MarkType>;

/** How much of `word` the reader takes for an address, and where that goes. */
function readAddress(word: string, open: string): { length: number; href: string } | null {
  const read = parseMarkdown(open === '<' ? `<${word}>` : word);
  const first = read.firstChild!.firstChild;
  const mark = first?.marks.find((each) => each.type === link && each.attrs.open === open);
  return mark && first!.isText && first!.marks.length === 1 ? { length: first!.text!.length, href: mark.attrs.href } : null;
}

function keepBare(tr: Transaction, block: Node, start: number): void {
  let offset = 0;
  for (let i = 0; i < block.childCount; ) {
    const from = offset;
    const mark = block.child(i).marks.find((each) => each.type === link);
    let text = '';
    let plain = true;
    const others = (node: Node) => node.marks.filter((each) => each.type !== link);
    const same = (node: Node, marks: readonly Mark[]) => others(node).length === marks.length && marks.every((each) => each.isInSet(node.marks));
    const marks = others(block.child(i));
    do {
      const child = block.child(i++);
      plain &&= child.isText && same(child, marks) && !marks.some((each) => each.type === code || each.type === spelling);
      text += child.text ?? '';
      offset += child.nodeSize;
    } while (mark && i < block.childCount && mark.isInSet(block.child(i).marks));
    if (!mark || !plain || (mark.attrs.open !== '' && mark.attrs.open !== '<')) continue;
    let word = text;
    // What is typed at its end is not in the link yet.
    for (let next = i; mark.attrs.open === '' && next < block.childCount; next++) {
      const child = block.child(next);
      if (!child.isText || child.marks.some((each) => each.type === link) || !same(child, marks)) break;
      const more = /^\S*/.exec(child.text!)![0];
      word += more;
      if (more.length < child.text!.length) break;
    }
    const now = readAddress(word, mark.attrs.open);
    if (!now || (now.length === text.length && now.href === mark.attrs.href)) continue;
    tr.removeMark(start + from, start + from + word.length, link);
    tr.addMark(start + from, start + from + now.length, link.create({ ...mark.attrs, href: now.href }));
  }
}

const key = new PluginKey('void-editor-bare');

export const bareAddresses = new Plugin({
  key,
  appendTransaction(transactions, _before, state) {
    const ranges: [number, number][] = [];
    for (const tr of transactions) {
      // While an input method is at work its text must not be drawn anew.
      if (tr.getMeta('composition') !== undefined || isHistoryTransaction(tr)) continue;
      if (tr.getMeta(key)) ranges.push([state.selection.from, state.selection.to]);
      else tr.mapping.maps.forEach((map, i) => map.forEach((_from, _to, from, to) => {
        const rest = tr.mapping.slice(i + 1);
        ranges.push([rest.map(from, -1), rest.map(to, 1)]);
      }));
    }
    if (!ranges.length) return null;
    const { tr } = state;
    const size = state.doc.content.size;
    const seen = new Set<number>();
    for (const [from, to] of ranges) {
      // The blocks the ends are in as well, for a place between two letters.
      state.doc.nodesBetween(Math.max(0, Math.min(from, size) - 1), Math.min(size, to + 1), (node, pos) => {
        if (!node.isTextblock) return true;
        if (!node.type.spec.code && !seen.has(pos)) keepBare(tr, node, pos + 1);
        seen.add(pos);
        return false;
      });
    }
    return tr.docChanged ? tr : null;
  },
  props: {
    handleDOMEvents: {
      compositionend(view) {
        // After the engine has read what was composed.
        setTimeout(() => !view.isDestroyed && !view.composing && view.dispatch(view.state.tr.setMeta(key, true)), 60);
        return false;
      },
    },
  },
});
