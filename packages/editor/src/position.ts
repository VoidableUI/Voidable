// SPDX-License-Identifier: MIT
//
// Where a place in the drawn document is in the text, and the other way round. Both work on a document that
// was just read from that text, so every node knows its offsets.
import type { Node } from 'prosemirror-model';
import { originOf } from './source.js';

const isEmpty = (node: Node): boolean => node.type.name === 'paragraph' && node.content.size === 0;

/** The offset in the given text for position `pos` of `doc`. `read` is what the text reads as. */
export function offsetOf(read: Node, doc: Node, pos: number): number {
  const at = doc.resolve(pos);
  let node = read;
  for (let depth = 0; depth < at.depth && !node.isTextblock; depth++) {
    const parent = at.node(depth);
    let index = at.index(depth);
    // Empty paragraphs are not in the text.
    if (read.childCount !== doc.childCount && depth === 0) for (let i = at.index(0) - 1; i >= 0; i--) if (isEmpty(parent.child(i))) index--;
    const child = node.maybeChild(Math.min(index, node.childCount - 1));
    if (!child) break;
    node = child;
  }
  const origin = originOf(node);
  const { source } = originOf(read)!;
  if (!origin) return source.toGiven(originOf(read)!.to);
  let offset = origin.contentFrom;
  if (node.isTextblock && origin.runs) {
    const place = at.parentOffset;
    for (let i = 0; i < origin.runs.length && origin.runs[i]! <= place; i += 3) offset = origin.runs[i + 1]! + Math.min(place - origin.runs[i]!, origin.runs[i + 2]!);
  }
  return source.toGiven(offset);
}

/** The position in `read` for an offset in the text it was read from. */
export function positionOf(read: Node, given: number): number {
  const offset = originOf(read)!.source.fromGiven(given);
  let node = read;
  let pos = 0; // the start of the node's content
  while (!node.isTextblock && node.childCount) {
    let found = 0;
    let foundPos = pos;
    let childPos = pos;
    node.forEach((child, _o, i) => {
      const origin = originOf(child);
      if (origin && origin.from <= offset) {
        found = i;
        foundPos = childPos;
      }
      childPos += child.nodeSize;
    });
    node = node.child(found);
    pos = foundPos + 1;
  }
  if (node.isLeaf && !node.isTextblock) return pos - 1;
  const runs = originOf(node)?.runs ?? [];
  let place = 0;
  for (let i = 0; i < runs.length && runs[i + 1]! <= offset; i += 3) place = runs[i]! + Math.min(offset - runs[i + 1]!, runs[i + 2]!);
  return pos + place;
}
