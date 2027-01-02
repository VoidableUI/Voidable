// SPDX-License-Identifier: MIT
import { VoidElement } from '@voidable/ui/base';
import { keysConverter, type KeyMap, type KeyOverrides } from '@voidable/ui/keys';
import { type Node, Slice } from 'prosemirror-model';
import { type EditorState, Selection, TextSelection } from 'prosemirror-state';
import { ReplaceStep } from 'prosemirror-transform';
import { EditorView } from 'prosemirror-view';
import { commands, type EditorCommand, type EditorCommands } from './commands.js';
import { LARGE, scroller } from './drawn.js';
import type { EditorHost } from './host.js';
import { EditorInput } from './input.js';
import { editorKeys } from './keys.js';
import { editorMsg } from './messages.js';
import { parseMarkdown } from './parse.js';
import type { PictureAnswer } from './pictures.js';
import { plainHeadings, plainOffset, plainPosition, plainState, plainText } from './plain.js';
import { offsetOf, positionOf } from './position.js';
import { nodeViews, richPlugins, richState } from './rich.js';
import { schema } from './schema.js';
import { writeMarkdown } from './serialize.js';
import { adoptOrigin, originOf, setOrigin } from './source.js';

export interface VoidEditorHeading {
  /** 1 to 6. */
  level: number;
  text: string;
}

export type VoidEditorStyle = 'text' | `heading-${1 | 2 | 3 | 4 | 5 | 6}` | 'code-block' | 'raw';

/** What applies at the cursor, or to the selected words. */
export interface VoidEditorActive {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  /** The address of the link, or null. */
  link: string | null;
  /** What kind of block it is. `raw` is one that is shown as the text it is, such as HTML. */
  style: VoidEditorStyle;
  list: 'bullets' | 'numbers' | 'tasks' | null;
  quote: boolean;
  table: boolean;
}

const NOTHING: VoidEditorActive = { bold: false, italic: false, strike: false, code: false, link: null, style: 'text', list: null, quote: false, table: false };
let count = 0;

/**
 * An editor that shows Markdown as it looks when finished, and the Markdown itself in the same place. Markdown goes
 * in and comes out, and what was not edited comes out byte for byte.
 *
 * @fires {CustomEvent<{ value: string }>} void-input - The text was edited. `detail.value` is written when it is read.
 * @fires {CustomEvent<{ value: string }>} void-change - The focus left the editor after an edit.
 * @fires {CustomEvent} void-selection-change - The cursor moved, or something else applies at it: read `active` and `can()`.
 * @fires {CustomEvent<{ headings: VoidEditorHeading[] }>} void-headings-change - The list of headings is another one.
 */
export class VoidEditor extends VoidElement implements EditorHost {
  static override properties = {
    value: { attribute: false, noAccessor: true },
    view: { type: String, reflect: true },
    readonly: { type: Boolean, reflect: true },
    shortcuts: { type: Boolean, reflect: true },
    keys: { attribute: 'keys', converter: keysConverter },
    resolvePicture: { attribute: false },
  };

  static override labelTarget = ':scope > .ProseMirror';
  /** The actions of this element and their default keys. */
  static keyMap: KeyMap = editorKeys;

  /** `text` for the finished look, `markdown` for the Markdown itself. */
  declare view: 'text' | 'markdown';
  /** Shows the document but lets nobody change it. */
  declare readonly: boolean;
  /** Turns `**words**`, `# ` and the like into what they mean while typing, and binds Ctrl or Cmd with B, I, E and Enter. */
  declare shortcuts: boolean;
  /** Key overrides: an action name and its keys. */
  declare keys: KeyOverrides | null;
  /**
   * Gets the address of a picture as it stands in the Markdown, and answers what to do with it, now or later. Nothing
   * is requested before the answer. Without it, pictures load from `http` and `https` addresses. Set it with the text or before it.
   */
  declare resolvePicture: ((address: string) => PictureAnswer | PromiseLike<PictureAnswer>) | null;

  private _view: EditorView | null = null;
  /** The document as it was last read from Markdown, which the edits are written against. */
  private _base: Node = parseMarkdown('');
  private _given = '';
  /** The text, while nothing has changed since it was written. */
  private _written: string | null = '';
  private _shown: 'text' | 'markdown' = 'text';
  /** The state of the finished look, while the Markdown is shown. */
  private _kept: { state: ReturnType<typeof richState>; text: string } | null = null;
  /** The function the pictures in the page were asked with. */
  private _resolver: VoidEditor['resolvePicture'] = null;
  private readonly _input = new EditorInput(this);
  private _views: ReturnType<typeof nodeViews> = {};
  /** The text box is being taken out, which is not the focus leaving. */
  private _closing = false;
  private readonly _hint = document.createElement('span');
  /** Edited since the focus came. */
  private _edited = false;
  private _places: { doc: Node; list: (VoidEditorHeading & { position: number })[] } | null = null;
  private _told: VoidEditorHeading[] = [];
  private _timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    super();
    this.view = 'text';
    this.readonly = false;
    this.shortcuts = false;
    this.keys = null;
    this.resolvePicture = null;
    this._hint.id = `void-editor-hint-${++count}`;
    this._hint.hidden = true;
    this.addEventListener('focusout', (event) => {
      if (this._closing || !this._edited || (event.relatedTarget instanceof globalThis.Node && this.contains(event.relatedTarget))) return;
      // The window lost the focus, and not the editor.
      if (!event.relatedTarget && this.contains(document.activeElement)) return;
      this._edited = false;
      this._tell('void-change');
    });
  }

  get value(): string {
    if (this._written !== null) return this._written;
    const { doc } = this._view!.state;
    return (this._written = this._shown === 'markdown' ? plainText(doc) : writeMarkdown(doc, this._base));
  }

  set value(text: string) {
    this._given = text == null ? '' : String(text);
    this._written = this._given;
    this._kept = null;
    this._edited = false;
    if (this._view) this._open();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this._view) this._open();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._given = this.value;
    this._written = this._given;
    clearTimeout(this._timer);
    this._close();
    this._kept = null;
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    const view = this._view;
    if (!view) return;
    if (this.resolvePicture !== this._resolver) {
      this._resolver = this.resolvePicture;
      this._views = nodeViews(this);
      view.setProps({ nodeViews: this._views });
    }
    if (changed.get('shortcuts') !== undefined) {
      const plugins = richPlugins(this._input.plugin, this.shortcuts);
      if (this._kept) this._kept.state = this._kept.state.reconfigure({ plugins });
      else if (this._shown === 'text') view.updateState(view.state.reconfigure({ plugins }));
    }
    if (changed.get('readonly') !== undefined) {
      view.setProps({});
      for (const box of this.querySelectorAll<HTMLInputElement>('li[data-checked] > input')) box.disabled = this.readonly;
      this._moved();
    }
    if (changed.has('view') && this.view !== this._shown) this._switch();
  }

  private _tell(name: 'void-input' | 'void-change'): void {
    const editor = this;
    // Writing a long text takes a moment, which nobody should pay for on each key without reading it.
    const detail = { get value() { return editor.value; } };
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }));
  }

  private _open(): void {
    this._resolver = this.resolvePicture;
    this._shown = this.view;
    if (this.view === 'text') this._base = parseMarkdown(this._given);
    const state = this.view === 'text' ? richState(this._base, this._input.plugin, this.shortcuts) : plainState(this._given, this._input.plugin);
    const focused = this._view?.hasFocus();
    this._views = nodeViews(this);
    this._draw(state);
    if (focused) this._view!.focus();
    this._look(0);
    this._moved();
  }

  /** Takes the text out of the page first: an engine like WebKit is slow to take its blocks out one by one. */
  private _close(): void {
    const view = this._view;
    this._view = null;
    this._closing = true;
    view?.dom.remove();
    this._closing = false;
    view?.destroy();
  }

  /** Puts a new text box into the page. */
  private _draw(state: EditorState): void {
    this._close();
    this._hint.textContent = editorMsg(this, 'leave');
    const dom = document.createElement('void-prose'); // the theme's look for written text
    this.append(dom, this._hint);
    this._view = new EditorView({ mount: dom }, {
      state,
      nodeViews: this._views,
      editable: () => !this.readonly,
      attributes: (): Record<string, string> => ({
        'data-view': this._shown,
        ...(this.readonly ? { role: 'document' } : { role: 'textbox', 'aria-multiline': 'true', 'aria-describedby': this._hint.id }),
      }),
      dispatchTransaction: (tr) => {
        const view = this._view!;
        view.updateState(view.state.apply(tr));
        if (tr.docChanged) {
          this._written = null;
          this._edited = true;
          this._look(200);
          this._tell('void-input');
        }
        if (tr.selectionSet || tr.docChanged || tr.storedMarksSet) this._moved();
      },
    });
    // The name of the element goes to the new text box.
    this.requestUpdate();
  }

  private _moved(): void {
    this.dispatchEvent(new CustomEvent('void-selection-change', { bubbles: true, composed: true }));
  }

  /** Tells of the headings, a moment after the last edit. */
  private _look(wait: number): void {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      const { headings } = this;
      if (headings.length === this._told.length && headings.every(({ level, text }, i) => level === this._told[i]!.level && text === this._told[i]!.text)) return;
      this._told = headings;
      this.dispatchEvent(new CustomEvent('void-headings-change', { bubbles: true, composed: true, detail: { headings } }));
    }, wait);
  }

  /** Shows the same place of the same text the other way. */
  private _switch(): void {
    const view = this._view!;
    // Each block of a large document would be taken out of the page one by one, which takes seconds.
    const show = (state: EditorState) => (view.state.doc.content.size >= LARGE || state.doc.content.size >= LARGE ? this._draw(state) : view.updateState(state));
    const text = this.value;
    const focused = view.hasFocus();
    const y = this._caretY();
    const { anchor, head } = view.state.selection;
    if (this.view === 'markdown') {
      const { doc } = view.state;
      const read = this._base === doc ? doc : parseMarkdown(text);
      const state = plainState(text, this._input.plugin);
      const at = (pos: number) => plainPosition(state.doc, offsetOf(read, doc, pos));
      this._kept = { state: view.state, text };
      this._shown = 'markdown';
      show(state.apply(state.tr.setSelection(TextSelection.create(state.doc, at(anchor), at(head)))));
    } else {
      const offsets = [plainOffset(view.state.doc, anchor), plainOffset(view.state.doc, head)];
      const read = parseMarkdown(text);
      let state = this._kept?.state ?? richState(read, this._input.plugin, this.shortcuts);
      if (this._kept && this._kept.text !== text) {
        // Only the blocks that read differently are replaced, as one step that can be undone.
        const { doc } = state;
        let from = 0;
        while (from < doc.childCount && from < read.childCount && doc.child(from).eq(read.child(from))) from++;
        let to = 0;
        while (to < doc.childCount - from && to < read.childCount - from && doc.child(doc.childCount - 1 - to).eq(read.child(read.childCount - 1 - to))) to++;
        const size = (node: Node, a: number, b: number) => node.content.content.slice(a, b).reduce((sum, child) => sum + child.nodeSize, 0);
        const start = size(read, 0, from);
        const cut = size(doc, from, doc.childCount - to);
        const put = size(read, from, read.childCount - to);
        if (cut || put) state = state.apply(state.tr.step(new ReplaceStep(start, start + cut, new Slice(read.content.cut(start, start + put), 0, 0))));
        state.doc.forEach((child, _o, i) => adoptOrigin(child, read.child(i)));
        this._base = setOrigin(state.doc, originOf(read)!);
      }
      this._kept = null;
      this._shown = 'text';
      const near = (offset: number) => state.doc.resolve(Math.min(positionOf(read, offset), state.doc.content.size));
      show(state);
      const [a, b] = offsets.map((offset) => near(offset!));
      this._view!.dispatch(state.tr.setSelection(a!.parent.inlineContent && b!.parent.inlineContent ? TextSelection.between(a!, b!) : Selection.near(b!)));
    }
    this._written = text;
    this._look(0);
    this._moved();
    if (focused) this._view!.focus();
    // The line with the cursor stays where it was on the screen.
    if (y !== null) this._hold(y, 3);
  }

  /** Blocks get their real height when they are first drawn, which moves what is below them. */
  private _hold(y: number, frames: number): void {
    const now = this._view && this._caretY();
    if (now === null) return;
    if (Math.abs(now - y) > 1) scroller(this).scrollBy(0, now - y);
    if (frames) requestAnimationFrame(() => this._hold(y, frames - 1));
  }

  private _caretY(): number | null {
    try {
      return this._view!.coordsAtPos(this._view!.state.selection.head).top;
    } catch {
      return null;
    }
  }

  override focus(options?: FocusOptions): void {
    if (this.readonly) this._view?.dom.focus(options);
    else this._view?.focus();
  }

  private _command(name: EditorCommand, value: unknown) {
    if (!this._view || this.readonly || !Object.hasOwn(commands, name) || (this._shown === 'markdown' && name !== 'undo' && name !== 'redo')) return null;
    return (commands[name] as (value: unknown) => ReturnType<(typeof commands)['bold']>)(value);
  }

  /**
   * Does what a button of a toolbar says, and puts the focus back into the text. Returns false when it cannot be
   * done where the cursor is. In the Markdown view there is only `undo` and `redo`.
   */
  run<Name extends EditorCommand>(name: Name, ...value: EditorCommands[Name] extends undefined ? [] : [EditorCommands[Name]]): boolean {
    const view = this._view!;
    const done = this._command(name, value[0])?.(view.state, view.dispatch, view) ?? false;
    if (view && !this.readonly) view.focus();
    return done;
  }

  /** Whether `run()` would do something where the cursor is. */
  can<Name extends EditorCommand>(name: Name, ...value: EditorCommands[Name] extends undefined ? [] : [EditorCommands[Name]?]): boolean {
    return this._command(name, value[0])?.(this._view!.state) ?? false;
  }

  /** What applies at the cursor, for a toolbar that follows it. In the Markdown view that is nothing. */
  get active(): VoidEditorActive {
    if (!this._view || this._shown === 'markdown') return { ...NOTHING };
    const { state } = this._view;
    const { $from, from, to, empty } = state.selection;
    const at = state.storedMarks ?? $from.marks();
    const on = (name: string) => (empty ? at.some((mark) => mark.type.name === name) : state.doc.rangeHasMark(from, to, schema.marks[name]!));
    const { type, attrs } = $from.parent;
    const out: VoidEditorActive = {
      ...NOTHING,
      bold: on('strong'),
      italic: on('em'),
      strike: on('strike'),
      code: on('code'),
      link: ($from.nodeAfter?.marks ?? at).find((mark) => mark.type.name === 'link')?.attrs.href ?? null,
      style: type.name === 'heading' ? (`heading-${attrs.level}` as VoidEditorStyle) : type.name === 'code_block' ? 'code-block' : type.name === 'raw_block' ? 'raw' : 'text',
    };
    for (let depth = $from.depth; depth > 0; depth--) {
      const { name } = $from.node(depth).type;
      if (name === 'table') out.table = true;
      if (name === 'blockquote') out.quote = true;
      if (!out.list && /_list$/.test(name)) out.list = $from.node(depth + 1).attrs.checked !== null ? 'tasks' : name === 'bullet_list' ? 'bullets' : 'numbers';
    }
    return out;
  }

  private get _headings(): (VoidEditorHeading & { position: number })[] {
    if (!this._view) return [];
    const { state } = this._view;
    if (this._places?.doc === state.doc) return this._places.list;
    let list: (VoidEditorHeading & { position: number })[] = [];
    if (this._shown === 'markdown') {
      const links = originOf(this._base)?.source.links;
      list = plainHeadings(state).map(({ level, position, raw }) => ({ level, position, text: parseMarkdown(raw, links).textContent }));
    } else state.doc.forEach((node, position) => void (node.type.name === 'heading' && list.push({ level: node.attrs.level, text: node.textContent, position })));
    this._places = { doc: state.doc, list };
    return list;
  }

  /** The headings of the whole document, in both views. Those in lists and quotes do not count. */
  get headings(): VoidEditorHeading[] {
    return this._headings.map(({ level, text }) => ({ level, text }));
  }

  /** The index in `headings` of the part of the document that is at `y` on the screen, or -1 above the first one. */
  headingAt(y: number): number {
    const list = this._headings;
    let low = -1;
    let high = list.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      const dom = this._view!.nodeDOM(list[mid]!.position);
      if (dom instanceof Element && dom.getBoundingClientRect().top <= y) low = mid;
      else high = mid - 1;
    }
    return low;
  }

  /** Scrolls to a heading, by its index in `headings`, and puts the cursor there. */
  goTo(index: number): void {
    const view = this._view;
    const heading = this._headings[index];
    if (!view || !heading) return;
    view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(heading.position + 1))));
    if (!this.readonly) view.focus();
    // In a large document, again once the blocks around it are drawn.
    const show = (frames: number) => {
      const dom = view.isDestroyed ? null : view.nodeDOM(heading.position);
      if (dom instanceof Element) dom.scrollIntoView({ block: 'start' });
      if (frames) requestAnimationFrame(() => show(frames - 1));
    };
    show(view.dom.querySelector('.void-editor-box') ? 2 : 0);
  }
}

if (!customElements.get('void-editor')) customElements.define('void-editor', VoidEditor);

declare global {
  interface HTMLElementTagNameMap {
    'void-editor': VoidEditor;
  }
}
