// SPDX-License-Identifier: MIT
//
// Pictures. No request is made before the application has said what to do with an address, so nothing else in
// this package writes the `src` of a picture that is in the page.
import '@voidable/ui/components/button';
import type { Node } from 'prosemirror-model';
import { NodeSelection, Plugin, PluginKey } from 'prosemirror-state';
import type { EditorView, NodeView } from 'prosemirror-view';
import { isDangerous, linkTarget, pictureTarget, schemeOf, webAddress } from './address.js';
import type { EditorHost } from './host.js';
import { editorMsg } from './messages.js';

/**
 * What an application answers for the address of a picture:
 * - `{ load }`: load it from this address. `width` and `height`, if known, keep its place until it is there.
 * - `'ask'`: a box with "Show picture". Nothing is loaded before the press. Only for `https`, otherwise as `'dont-load'`.
 * - `'dont-load'`: a box with "Open link".
 * - `'blocked'`: a box with the description only.
 */
export type PictureAnswer = { load: string; width?: number; height?: number } | 'ask' | 'dont-load' | 'blocked';

type Shown =
  | { kind: 'load'; src: string; width?: number; height?: number }
  | { kind: 'ask' | 'link'; url: URL }
  | { kind: 'blocked' };
/** Firefox gives no focus to a link in an editor, not even in a part of it that cannot be edited. */
const LINKS_WITHOUT_FOCUS = !!globalThis.CSS?.supports?.('-moz-appearance', 'none');
const BLOCKED: Shown = { kind: 'blocked' };

/** What is drawn for an answer. The answer is checked as well: it may repeat what stood in the text. */
export function decide(address: string, answer: PictureAnswer): Shown {
  if (isDangerous(address)) return BLOCKED;
  if (typeof answer === 'object' && answer !== null && typeof answer.load === 'string') {
    const src = pictureTarget(answer.load);
    // One the browser cannot read, such as `http://[`, leads nowhere.
    return src === null || !URL.canParse(src, document.baseURI) ? BLOCKED : { kind: 'load', src, width: answer.width, height: answer.height };
  }
  const url = answer === 'ask' || answer === 'dont-load' ? webAddress(address) : null;
  if (!url) return BLOCKED;
  return { kind: answer === 'ask' && url.protocol === 'https:' && !url.username && !url.password ? 'ask' : 'link', url };
}

/** What the application said, once per address for as long as a document is open. */
export class Pictures {
  private readonly _answers = new Map<string, Promise<Shown>>();
  /** Sizes of pictures that were loaded, so that one that is drawn again keeps its place. */
  readonly sizes = new Map<string, readonly [number, number]>();

  constructor(private readonly _host: EditorHost) {}

  ask(address: string): Promise<Shown> {
    let answer = this._answers.get(address);
    if (!answer) {
      // A moment later, so that a page can set the text first and the function right after it.
      answer = Promise.resolve()
        .then(() => {
          if (isDangerous(address)) return 'blocked';
          const { resolvePicture } = this._host;
          if (resolvePicture) return resolvePicture(address);
          return ['', 'http', 'https'].includes(schemeOf(address)) ? { load: address } : 'blocked';
        })
        .then(
          (given) => decide(address, given),
          (error: unknown) => {
            console.error('<void-editor>: resolvePicture failed, so the picture is not loaded.', error);
            return BLOCKED;
          },
        );
      this._answers.set(address, answer);
    }
    return answer;
  }

  /** An address that was good for a while may not be any more. */
  forget(address: string): void {
    this._answers.delete(address);
  }
}

interface Press {
  pos: number;
  src: string;
}
const key = new PluginKey<readonly Press[]>('void-editor-pictures');

/**
 * Where "Show picture" was pressed. It is kept by place and not in the box, because the engine draws a box
 * again when something around it changes. It is not in the document, and a document that is opened again has none.
 */
export const pressed = new Plugin<readonly Press[]>({
  key,
  state: {
    init: () => [],
    apply(tr, old) {
      const added = tr.getMeta(key) as Press | undefined;
      if (!added && (!old.length || !tr.docChanged)) return old;
      const kept = old.flatMap(({ pos, src }) => {
        const at = tr.mapping.mapResult(pos, 1);
        const node = at.deletedAfter ? null : tr.doc.nodeAt(at.pos);
        return node?.type.name === 'image' && node.attrs.src === src ? [{ pos: at.pos, src }] : [];
      });
      return added ? [...kept, added] : kept;
    },
  },
});

const make = <T extends keyof HTMLElementTagNameMap>(tag: T, name: string, text = ''): HTMLElementTagNameMap[T] => {
  const made = document.createElement(tag);
  if (name) made.className = name;
  made.textContent = text;
  return made;
};

export class PictureView implements NodeView {
  readonly dom = make('span', 'void-editor-picture');
  private _gone = false;
  private _loading = false;

  constructor(
    private _node: Node,
    private readonly _view: EditorView,
    private readonly _getPos: () => number | undefined,
    private readonly _host: EditorHost,
    private readonly _pictures: Pictures,
  ) {
    this.dom.contentEditable = 'false';
    this.dom.addEventListener('keydown', (event) => this._key(event));
    this._box(null).setAttribute('aria-busy', 'true');
    void _pictures.ask(this._address).then((shown) => {
      if (this._gone) return;
      if (shown.kind === 'load') this._load(shown.src, shown);
      else if (shown.kind === 'ask' && this._isPressed()) this._load(this._address);
      else this._box(shown);
    });
  }

  private get _address(): string {
    return this._node.attrs.src;
  }

  private _isPressed(): boolean {
    const pos = this._getPos();
    return !!key.getState(this._view.state)?.some((press) => press.pos === pos && press.src === this._address);
  }

  private _box(shown: Shown | null): HTMLElement {
    const box = make('span', 'void-editor-picture-box');
    const name = this._node.attrs.alt || editorMsg(this._host, 'picture');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', name);
    box.append(make('span', 'void-editor-picture-name', name));
    if (shown && 'url' in shown) {
      box.append(make('span', 'void-editor-picture-from', editorMsg(this._host, 'pictureFrom').replace('{host}', shown.url.host)));
      // Here from the start, so that a screen reader speaks what is written into it later.
      const status = make('span', 'void-editor-picture-status');
      status.setAttribute('role', 'status');
      box.append(status, shown.kind === 'ask' ? this._showButton() : this._openLink(shown.url));
    }
    this.dom.replaceChildren(box);
    return box;
  }

  private _control(control: HTMLElement): HTMLElement {
    const button = document.createElement('void-button');
    button.setAttribute('size', 'sm');
    button.append(control);
    return button;
  }

  private _showButton(): HTMLElement {
    const button = make('button', '', editorMsg(this._host, 'showPicture'));
    button.type = 'button';
    button.addEventListener('click', () => {
      const pos = this._getPos();
      if (this._loading || pos === undefined) return;
      this._view.dispatch(this._view.state.tr.setMeta(key, { pos, src: this._address }));
      this._load(this._address);
    });
    return this._control(button);
  }

  private _openLink(url: URL): HTMLElement {
    const link = make('a', '', editorMsg(this._host, 'openLink'));
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    link.href = linkTarget(url.href) ?? '';
    if (!LINKS_WITHOUT_FOCUS) return this._control(link);
    const button = make('button', '', link.textContent);
    button.type = 'button';
    button.setAttribute('role', 'link');
    button.addEventListener('click', () => link.click());
    return this._control(button);
  }

  /** Loads the picture. Where a box with a button is, it stays until the picture is there. */
  private _load(src: string, known?: { width?: number; height?: number }): void {
    const { alt, title } = this._node.attrs;
    const box = known ? null : this.dom.querySelector<HTMLElement>('.void-editor-picture-box');
    const picture = document.createElement('img');
    const [width, height] = known?.width && known.height ? [known.width, known.height] : (this._pictures.sizes.get(src) ?? []);
    if (width && height) {
      picture.width = width;
      picture.height = height;
    }
    picture.alt = alt;
    if (title) picture.title = title;
    picture.tabIndex = -1;
    this._loading = true;
    box?.setAttribute('aria-busy', 'true');
    picture.addEventListener('load', () => {
      this._loading = false;
      // An SVG can have no size of its own.
      if (picture.naturalWidth && picture.naturalHeight) this._pictures.sizes.set(src, [picture.naturalWidth, picture.naturalHeight]);
      if (this._gone || !box) return;
      const focused = this.dom.contains(document.activeElement);
      this.dom.replaceChildren(picture);
      if (focused) picture.focus({ preventScroll: true });
    });
    picture.addEventListener('error', () => {
      this._loading = false;
      this._pictures.forget(this._address);
      if (!this._gone) this._failed();
    });
    // Before the address, which is what starts the request.
    if (new URL(src, document.baseURI).origin !== location.origin) picture.referrerPolicy = 'no-referrer';
    if (!box) {
      picture.loading = 'lazy';
      this.dom.replaceChildren(picture);
    }
    picture.src = src;
  }

  private _failed(): void {
    const focused = this.dom.contains(document.activeElement);
    const url = webAddress(this._address);
    let box = this.dom.querySelector<HTMLElement>('.void-editor-picture-box');
    if (!box) box = this._box(url ? { kind: 'link', url } : BLOCKED);
    box.removeAttribute('aria-busy');
    const status = box.querySelector('.void-editor-picture-status') ?? box.appendChild(make('span', 'void-editor-picture-status'));
    status.textContent = editorMsg(this._host, 'pictureFailed');
    if (url) {
      const link = this._openLink(url);
      box.querySelector('void-button')?.replaceWith(link);
      if (focused) link.querySelector<HTMLElement>('a, button')!.focus({ preventScroll: true });
    }
  }

  /** From the box back into the text. */
  private _key(event: KeyboardEvent): void {
    const pos = this._getPos();
    if (this._host.readonly || pos === undefined || !/^(Arrow|Escape$)/.test(event.key)) return;
    event.preventDefault();
    this._view.dispatch(this._view.state.tr.setSelection(NodeSelection.create(this._view.state.doc, pos)));
    this._view.focus();
  }

  update(node: Node): boolean {
    if (node.type !== this._node.type || ['src', 'alt', 'title'].some((name) => node.attrs[name] !== this._node.attrs[name])) return false;
    this._node = node;
    return true;
  }

  /** What is pressed in the box is for the box. */
  stopEvent(event: Event): boolean {
    return event.target instanceof Element && (!!event.target.closest('void-button') || (event.type.startsWith('key') && this.dom.contains(event.target)));
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy(): void {
    this._gone = true;
  }
}
