import { html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { InternalsFormControl, type FormSubmission } from '../form-control.js';
import { describeByError, errorId } from '../error-message.js';
import { InvalidMark } from '../invalid-mark.js';
import { useProjection } from '../projection.js';
import { actionFor } from '../keyboard.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { activateKeys } from '../keymaps/activation.js';
import { localeOf, msg } from '../messages.js';
import { sortFiles, type FileRejectReason } from '../files.js';

useProjection();

/**
 * Drag-and-drop file picker for document uploads, image attachment flows, and import wizards.
 *
 * @fires {CustomEvent<{ value: File[]; files: File[] }>} void-change - The user chose or removed files. `preventDefault()` puts the files back to what they were.
 * @fires {CustomEvent<{ rejected: { file: File; reason: 'type' | 'size' | 'count' }[] }>} void-reject - Files were refused: one entry per file with the reason. Does not bubble.
 */
export class VoidFileUpload extends InternalsFormControl(VoidElement) {
  /** Key bindings for this element's actions, as JSON (`{"activate":["Enter"]}`); `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = activateKeys;

  /** The host's `aria-label` / `aria-labelledby` name the inner control. */
  static override labelTarget = '.void-file-upload-dropzone';
  /** Its prompt stays in the name, after the host's. */
  static override labelText = '.void-file-upload-text';

  /**
   * Comma-separated file types the zone takes, as on a native file input: extensions (`.pdf`), MIME
   * types (`image/png`) or wildcards (`image/*`). Other files are not taken: `void-reject` fires with
   * reason `type` and the zone shows an error.
   */
  @property({ type: String }) accept = '';
  /** Allow more than one file. Without it a new choice replaces the old one. */
  @property({ type: Boolean, reflect: true }) multiple = false;
  /** Stop the zone reacting and exclude the files from the form submission. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Largest allowed file in bytes. 0 (the default) means no limit. Larger files are rejected with reason `size`. */
  @property({ type: Number, attribute: 'max-size' }) maxSize = 0;
  /**
   * Most files the zone holds, with `multiple`. 0 (the default) means no limit. The ones beyond it, counting those
   * already chosen, are rejected with reason `count`.
   */
  @property({ type: Number, attribute: 'max-files' }) maxFiles = 0;
  /**
   * Error message shown under the zone; while it is set the drop zone is `aria-invalid` and described by
   * it. Set it for a server-side upload failure. The zone also sets it itself when it rejects a file
   * (see `void-reject`) and clears what it set on the next accepted selection; a message you set is
   * left alone.
   */
  @property({ type: String, reflect: true }) error = '';

  private _files: File[] = [];
  private readonly _errorId = errorId('void-file-upload');
  /** A `void-field` marks the drop zone too. */
  private readonly _invalid = new InvalidMark(() => (this.error ? 'error' : false));
  /** The message we wrote into `error` (a rejection); an accepted selection clears it only while it is still there. */
  private _ownError = '';

  /** One entry per selected file. */
  protected formSubmission(): FormSubmission {
    return this._files;
  }

  protected formSnapshot(): unknown {
    return [...this._files];
  }

  protected formRestore(state: unknown): void {
    this._files = Array.isArray(state) ? [...state] : [];
    this.requestUpdate();
  }

  /** Files cannot be restored from serialised state. */
  formStateRestoreCallback(): void {}

  private get _input(): HTMLInputElement {
    return this.querySelector('input[type="file"]') as HTMLInputElement;
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    // Written here, not in the template: the drop zone is a role="button", and the template lint (rightly, by
    // ARIA 1.2's per-role list) refuses aria-invalid there. It is a global attribute and browsers expose it.
    const zone = this.querySelector('.void-file-upload-dropzone');
    if (!zone) return;
    describeByError(zone, this._errorId, !!this.error);
    this._invalid.sync(zone, false);
  }

  render() {
    return html`
      <input
        type="file"
        class="void-file-upload-input"
        accept=${this.accept || nothing}
        ?multiple=${this.multiple}
        ?disabled=${this.disabled}
        @change=${this._onInputChange}
      />
      <div
        class="void-file-upload-dropzone"
        tabindex=${this.formDisabled ? '-1' : '0'}
        role="button"
        aria-disabled=${this.formDisabled ? 'true' : nothing}
        @click=${this._onDropzoneClick}
        @keydown=${this._onDropzoneKeydown}
        @dragover=${this._onDragOver}
        @dragleave=${this._onDragLeave}
        @drop=${this._onDrop}
      >
        <span class="void-file-upload-text">${this._prompt()}</span>
      </div>
      ${this._files.length > 0 ? html`
        <div class="void-file-upload-files">
          ${this._files.map((file, index) => html`
            <div class="void-file-upload-file">
              <span class="void-file-upload-filename">${file.name}</span>
              <button
                type="button"
                class="void-file-upload-remove"
                aria-label=${msg(this, 'removeItem', { name: file.name })}
                ?disabled=${this.disabled}
                @click=${() => this._removeFile(index)}
              >×</button>
            </div>
          `)}
        </div>
      ` : nothing}
      ${this.error ? html`<span class="void-file-upload-error" id=${this._errorId} role="alert">${this.error}</span>` : nothing}
    `;
  }

  private _onDropzoneClick = (): void => {
    if (this.formDisabled) return;
    this._input?.click();
  };

  private _onDropzoneKeydown = (e: KeyboardEvent): void => {
    if (this.formDisabled) return;
    if (actionFor(this, e) === 'activate') {
      e.preventDefault();
      this._input?.click();
    }
  };

  private _onDragOver = (e: DragEvent): void => {
    if (this.disabled) return;
    e.preventDefault();
    this.setHostAttribute('dragging', '');
  };

  private _onDragLeave = (): void => {
    this.setHostAttribute('dragging', null);
  };

  private _onDrop = (e: DragEvent): void => {
    e.preventDefault();
    this.setHostAttribute('dragging', null);
    if (this.formDisabled) return;
    const files = Array.from(e.dataTransfer?.files ?? []);
    this._addFiles(files);
  };

  private _onInputChange = (e: Event): void => {
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    this._addFiles(files);
    input.value = '';
  };

  private _addFiles(incoming: File[]): void {
    // Without `multiple` the zone takes one file, which replaces the old one: the first acceptable, the rest are over the count.
    const room = !this.multiple ? 1 : this.maxFiles > 0 ? Math.max(0, this.maxFiles - this._files.length) : Infinity;
    const { accepted: valid, rejected } = sortFiles(incoming, { accept: this.accept, maxSize: this.maxSize, room });

    if (rejected.length > 0) {
      this.error = rejected.map(r => this._message(r.file, r.reason)).join(' ');
      this._ownError = this.error;
      this.dispatchEvent(new CustomEvent('void-reject', { bubbles: false, detail: { rejected } }));
    }

    if (valid.length === 0) return;
    const { error, _ownError } = this;
    if (rejected.length === 0) this._clearOwnError();

    if (this._change(this.multiple ? [...this._files, ...valid] : valid)) return;
    // The message of the files that were not taken before is back too.
    if (_ownError && !this.error) Object.assign(this, { error, _ownError });
  }

  /** The user made the files these. False when the application refused it: then they are the old ones again. */
  private _change(files: File[]): boolean {
    const before = this._files;
    this._files = files;
    this.requestUpdate();
    const kept = this.dispatchEvent(new CustomEvent('void-change', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { value: [...files], files: [...files] },
    }));
    if (kept) return true;
    this._files = before;
    this.requestUpdate();
    return false;
  }

  private _message(file: File, reason: FileRejectReason): string {
    if (reason === 'type') return msg(this, 'fileUpload.rejectType', { name: file.name });
    if (reason === 'size') {
      let limit = `${this.maxSize} B`;
      try {
        limit = new Intl.NumberFormat(localeOf(this), { style: 'unit', unit: 'byte', unitDisplay: 'long' }).format(this.maxSize);
      } catch {
        // An engine without unit formatting keeps the plain number.
      }
      return msg(this, 'fileUpload.rejectSize', { name: file.name, limit });
    }
    return msg(this, 'fileUpload.rejectCount', { name: file.name, limit: this.multiple ? this.maxFiles : 1 });
  }

  /** "Drop files here or browse": the language's sentence with the word `browse` drawn as the link. */
  private _prompt() {
    const browse = msg(this, 'fileUpload.browse');
    const text = msg(this, 'fileUpload.prompt', { browse });
    const at = text.indexOf(browse);
    return at < 0
      ? text
      : html`${text.slice(0, at)}<span class="void-file-upload-browse">${browse}</span>${text.slice(at + browse.length)}`;
  }

  private _clearOwnError(): void {
    if (this._ownError && this.error === this._ownError) this.error = '';
    this._ownError = '';
  }

  private _removeFile(index: number): void {
    this._change(this._files.filter((_, i) => i !== index));
  }
}

if (!customElements.get('void-file-upload')) {
  customElements.define('void-file-upload', VoidFileUpload);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-file-upload': VoidFileUpload;
  }
}
