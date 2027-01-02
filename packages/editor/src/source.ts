// SPDX-License-Identifier: MIT
import type { Node } from 'prosemirror-model';

/**
 * A text as it was given, and the same text with one kind of line end, which is what the parser reads.
 * `original` gives back the given bytes of a range of the second.
 */
export class Source {
  readonly text: string;
  /** What the text uses most, for lines that are written new. */
  readonly eol: '\n' | '\r\n';
  /** Offsets in `text` before which a character of `given` was left out: a mark of byte order, or `\r` of `\r\n`. */
  private readonly _left: number[] = [];
  /** Link targets by their name, lower case. */
  readonly links = new Map<string, { href: string; title: string }>();

  constructor(readonly given: string) {
    let text = given;
    if (given.includes('\r\n') || given.startsWith('\uFEFF')) {
      const parts: string[] = [];
      let at = 0;
      let length = 0;
      if (given.startsWith('\uFEFF')) {
        this._left.push(0);
        at = 1;
      }
      for (let cr = given.indexOf('\r\n', at); cr >= 0; cr = given.indexOf('\r\n', cr + 2)) {
        parts.push(given.slice(at, cr));
        length += cr - at;
        this._left.push(length);
        at = cr + 1;
      }
      parts.push(given.slice(at));
      text = parts.join('');
    }
    this.text = text;
    const windows = this._left.length - (given.startsWith('\uFEFF') ? 1 : 0);
    this.eol = windows > 0 && windows * 2 >= text.split('\n').length - 1 ? '\r\n' : '\n';
  }

  /** The offset in the given text. At a left-out character, `after` says on which side of it. */
  toGiven(offset: number, after = false): number {
    let low = 0;
    let high = this._left.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this._left[mid]! < offset || (after && this._left[mid] === offset)) low = mid + 1;
      else high = mid;
    }
    return offset + low;
  }

  fromGiven(offset: number): number {
    let low = 0;
    let high = this._left.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this._left[mid]! + mid < offset) low = mid + 1;
      else high = mid;
    }
    return offset - low;
  }

  original(from: number, to: number): string {
    if (!this._left.length) return this.text.slice(from, to);
    // The mark of byte order belongs to the text and not to its first block.
    return this.given.slice(from === 0 && this.given.startsWith('\uFEFF') ? 1 : this.toGiven(from), this.toGiven(to));
  }
}

/** Where a node came from. Offsets are in `source.text`. */
export interface Origin {
  source: Source;
  from: number;
  to: number;
  /** The range of a text block's words, without `# `, the fence and so on. */
  contentFrom: number;
  contentTo: number;
  /** What each further line of the node starts with: `> `, or the spaces of a list item. */
  prefix: string;
  /** For a text block: position in its content, offset in the source, length; three numbers per run. */
  runs?: number[];
}

/**
 * Nodes never change in ProseMirror: an edit makes new nodes for what it touched and keeps every other one.
 * So a node that is still found here is as it was written, and its bytes can be given back.
 */
const origins = new WeakMap<Node, Origin>();

export const originOf = (node: Node | null | undefined): Origin | undefined => (node ? origins.get(node) : undefined);

export function setOrigin(node: Node, origin: Origin): Node {
  origins.set(node, origin);
  return node;
}

/** Gives `node` and all in it the origin of `like`, which reads the same. */
export function adoptOrigin(node: Node, like: Node): void {
  if (node === like) return;
  const origin = origins.get(like);
  if (origin) origins.set(node, origin);
  if (node.isTextblock) return;
  node.forEach((child, _offset, index) => adoptOrigin(child, like.child(index)));
}
