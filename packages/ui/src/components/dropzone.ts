import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { PartsController, triggerControl } from '../parts.js';
import { sortFiles } from '../files.js';

const TRIGGER = 'void-dropzone-trigger';

/** How the files arrived: dropped on the zone, pasted inside it, or chosen with the trigger's file picker. */
export type FileSource = 'drop' | 'paste' | 'browse';

const hasFiles = (data: DataTransfer | null): boolean => !!data && Array.from(data.types).includes('Files');

/**
 * Area around any content (a message list and its composer, a form, a whole page) that takes files dropped on it,
 * pasted in it, or chosen with a button, and hands them to the application.
 *
 * It keeps no list and uploads nothing: accepted files arrive in `void-files`, refused ones in `void-reject`, with
 * the same rules and reasons as `<void-file-upload>`. Show what is being sent in an `<void-attachment-tray>`.
 *
 * Wrap one button in `<void-dropzone-trigger>`, anywhere inside, and it opens the file picker: dragging and pasting
 * need a pointer or a clipboard, the button is the way in for everyone else. The content is never moved, and while
 * files are dragged over the zone it carries `dragging`.
 *
 * @fires {CustomEvent<{ files: File[]; source: 'drop' | 'paste' | 'browse' }>} void-files - Files were accepted. `detail.source` says how they arrived. Does not bubble.
 * @fires {CustomEvent<{ rejected: { file: File; reason: 'type' | 'size' | 'count' }[] }>} void-reject - Files were refused: one entry per file with the reason. Does not bubble.
 */
export class VoidDropzone extends VoidElement {
  /**
   * Comma-separated file types the zone takes, as on a native file input: extensions (`.pdf`), MIME types
   * (`image/png`) or wildcards (`image/*`). Others are refused with reason `type`.
   */
  @property({ type: String }) accept = '';
  /** Largest allowed file in bytes. 0 (the default) means no limit. Larger files are refused with reason `size`. */
  @property({ type: Number, attribute: 'max-size' }) maxSize = 0;
  /**
   * Most files taken at one time, with `multiple`. 0 (the default) means no limit. The ones beyond it are refused
   * with reason `count`. The zone keeps no list, so for a limit on the whole message set it to what is left.
   */
  @property({ type: Number, attribute: 'max-files' }) maxFiles = 0;
  /** Take more than one file at a time. Without it the first acceptable file is taken and the rest are refused with reason `count`. */
  @property({ type: Boolean, reflect: true }) multiple = false;
  /**
   * Also take files pasted inside the zone (a screenshot, a copied file). Pasted text is left alone, and so are
   * copied spreadsheet cells and the like, which carry a picture of themselves beside the text.
   */
  @property({ type: Boolean, reflect: true }) paste = false;
  /** Take no files, and disable the trigger's button. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  protected readonly _parts = new PartsController(this, {
    tags: [TRIGGER],
    onChange: () => this._wire(),
  });

  /** The last element a drag entered: a drag has left the zone when it leaves that one. */
  private _entered: EventTarget | null = null;
  /** The file input behind the trigger. Never in the document; held here so that it lives until the user has chosen. */
  protected _input: HTMLInputElement | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('dragenter', this._onDragEnter);
    this.addEventListener('dragover', this._onDragOver);
    this.addEventListener('dragleave', this._onDragLeave);
    this.addEventListener('drop', this._onDrop);
    this.addEventListener('paste', this._onPaste);
    this.addEventListener('click', this._onClick);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('dragenter', this._onDragEnter);
    this.removeEventListener('dragover', this._onDragOver);
    this.removeEventListener('dragleave', this._onDragLeave);
    this.removeEventListener('drop', this._onDrop);
    this.removeEventListener('paste', this._onPaste);
    this.removeEventListener('click', this._onClick);
    this._drag(null);
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('disabled')) {
      if (this.disabled) this._drag(null);
      this._parts.sync();
    }
  }

  private _wire(): void {
    if (!this.disabled) return;
    for (const part of this._parts.all(TRIGGER)) {
      const control = triggerControl(part);
      // Only filled in: a button the author disabled stays disabled when the zone is enabled again.
      if (control) this._parts.provide(control, 'disabled', '');
    }
  }

  /** Opens the file picker, as the trigger does. Browsers allow it only in answer to a click or a key press. */
  browse(): void {
    if (this.disabled) return;
    const input = this.ownerDocument.createElement('input');
    input.type = 'file';
    input.accept = this.accept;
    input.multiple = this.multiple;
    input.addEventListener('change', () => {
      this._input = null;
      this._take(Array.from(input.files ?? []), 'browse');
    });
    this._input = input;
    input.click();
  }

  private _onClick = (e: Event): void => {
    if (e.defaultPrevented || !(e.target instanceof Node)) return;
    const target = e.target;
    const control = this._parts.all(TRIGGER).map(triggerControl).find(c => c?.contains(target));
    if (!control || control.hasAttribute('disabled') || control.getAttribute('aria-disabled') === 'true') return;
    this.browse();
  };

  // ── Dragging ──

  /** Marks the zone while files are over it. `entered` is the element under the pointer, null once the drag is gone. */
  private _drag(entered: EventTarget | null): void {
    this._entered = entered;
    this.setHostAttribute('dragging', entered ? '' : null);
  }

  // An event another control inside has taken (a nested zone, a file upload, an editor) is `defaultPrevented`.
  private _onDragEnter = (e: DragEvent): void => {
    if (!hasFiles(e.dataTransfer)) return;
    if (e.defaultPrevented) return this._drag(null);
    e.preventDefault();
    if (!this.disabled) this._drag(e.target);
  };

  private _onDragOver = (e: DragEvent): void => {
    if (!hasFiles(e.dataTransfer)) return;
    if (e.defaultPrevented) return this._drag(null);
    // Taken even while disabled: a file dropped where nothing takes it makes the browser leave the page for it.
    e.preventDefault();
    e.dataTransfer!.dropEffect = this.disabled ? 'none' : 'copy';
    if (!this.disabled && !this._entered) this._drag(e.target);
  };

  private _onDragLeave = (e: DragEvent): void => {
    // Moving between two elements inside, the new one is entered before the old one is left.
    if (e.target === this._entered) this._drag(null);
  };

  private _onDrop = (e: DragEvent): void => {
    this._drag(null);
    const data = e.dataTransfer;
    if (e.defaultPrevented || !hasFiles(data)) return;
    e.preventDefault();
    if (this.disabled) return;
    // A folder arrives as a file that cannot be read: refused as a type nobody takes.
    const folders = new Set<string>();
    for (const item of Array.from(data!.items ?? [])) {
      const entry = item.kind === 'file' ? item.webkitGetAsEntry?.() : null;
      if (entry?.isDirectory) folders.add(entry.name);
    }
    this._take(Array.from(data!.files), 'drop', folders);
  };

  // ── Pasting ──

  private _onPaste = (e: ClipboardEvent): void => {
    if (!this.paste || this.disabled || e.defaultPrevented) return;
    const data = e.clipboardData;
    const files = Array.from(data?.files ?? []);
    if (!files.length) return;
    // Cells and formatted text come with a picture of themselves; whoever pastes them wants the text. (A copied
    // file may bring its name as plain text, a copied picture its `<img>` as HTML: neither brings both.)
    const types = Array.from(data!.types);
    if (types.includes('text/plain') && types.includes('text/html')) return;
    e.preventDefault();
    this._take(files, 'paste');
  };

  // ── Files ──

  private _take(incoming: File[], source: FileSource, folders?: ReadonlySet<string>): void {
    const isFolder = (f: File): boolean => !!folders?.has(f.name) && !f.type;
    const room = !this.multiple ? 1 : this.maxFiles > 0 ? this.maxFiles : Infinity;
    const { accepted, rejected } = sortFiles(incoming.filter(f => !isFolder(f)), { accept: this.accept, maxSize: this.maxSize, room });
    const refused = [...incoming.filter(isFolder).map(file => ({ file, reason: 'type' as const })), ...rejected];
    if (refused.length) this.dispatchEvent(new CustomEvent('void-reject', { bubbles: false, detail: { rejected: refused } }));
    if (accepted.length) this.dispatchEvent(new CustomEvent('void-files', { bubbles: false, detail: { files: accepted, source } }));
  }
}

if (!customElements.get('void-dropzone')) {
  customElements.define('void-dropzone', VoidDropzone);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-dropzone': VoidDropzone;
  }
}
