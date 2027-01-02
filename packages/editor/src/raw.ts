// SPDX-License-Identifier: MIT
import type { Node } from 'prosemirror-model';
import type { NodeView } from 'prosemirror-view';
import { editorMsg, type EditorMessageKey } from './messages.js';

const NAMES: Record<string, EditorMessageKey> = { html: 'html', comment: 'comment', footnote: 'footnote', 'front-matter': 'settings' };

/** A block that is shown as the text it is, with what it is above it. */
export class RawView implements NodeView {
  readonly dom = document.createElement('pre');
  readonly contentDOM = document.createElement('code');
  private readonly _kind: string;

  constructor(node: Node, host: Element) {
    this._kind = node.attrs.kind;
    const name = document.createElement('span');
    name.className = 'void-editor-name';
    name.contentEditable = 'false';
    name.textContent = editorMsg(host, NAMES[this._kind] ?? 'markdown');
    // As the name of the group it is heard when the cursor comes in, and not only when everything is read.
    name.setAttribute('aria-hidden', 'true');
    this.dom.dataset.raw = this._kind;
    this.dom.setAttribute('role', 'group');
    this.dom.setAttribute('aria-label', name.textContent);
    this.dom.append(name, this.contentDOM);
  }

  update(node: Node): boolean {
    return node.type.name === 'raw_block' && node.attrs.kind === this._kind;
  }

  ignoreMutation(mutation: { target: globalThis.Node; type: string }): boolean {
    return mutation.type !== 'selection' && !this.contentDOM.contains(mutation.target);
  }
}
