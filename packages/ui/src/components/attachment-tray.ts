import { VoidElement } from '../base.js';
import { PartsController } from '../parts.js';
import { msg, nameHost } from '../messages.js';

const CHIP = 'void-file-chip';

/**
 * Row of the files being attached to a message or a form, one `<void-file-chip>` each, usually right above a
 * `<void-compose-input>`.
 *
 * It is a list for assistive technology, and a finished or failed upload in it is announced politely. It draws
 * nothing while it holds no chip, so it can stay in the page. The application adds and removes the chips; when the
 * chip whose remove button was pressed goes away, focus moves to the next one.
 *
 * Listen on it for the chips' `void-remove` and `void-retry`, which bubble with `detail.value`.
 */
export class VoidAttachmentTray extends VoidElement {
  protected readonly _parts = new PartsController(this, {
    tags: [CHIP],
    onChange: () => this._wire(),
  });

  /** The chip the user asked to remove while focus was in it, and its place. */
  private _leaving: { chip: Element; index: number } | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('void-remove', this._onRemove);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('void-remove', this._onRemove);
    this._leaving = null;
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    this._parts.sync();
  }

  private _wire(): void {
    const chips = this._parts.all(CHIP);
    // A list with nothing in it is not a list.
    this.setHostAttribute('role', chips.length ? 'list' : null);
    nameHost(this, chips.length ? msg(this, 'attachmentTray.label') : null, (name, value) => this.setHostAttribute(name, value));

    const leaving = this._leaving;
    if (!leaving || chips.includes(leaving.chip as HTMLElement)) return;
    this._leaving = null;
    const active = this.ownerDocument.activeElement;
    // Focus the user or the application has moved on is left where it is.
    if (active && active !== this.ownerDocument.body) return;
    const next = chips[Math.min(leaving.index, chips.length - 1)];
    (next?.querySelector<HTMLElement>('.void-file-chip-remove') ?? next?.querySelector<HTMLElement>('a[href], button'))?.focus();
  }

  private _onRemove = (e: Event): void => {
    const chips = this._parts.all(CHIP);
    const index = chips.findIndex(c => c === e.target);
    const chip = chips[index];
    this._leaving = chip?.contains(this.ownerDocument.activeElement) ? { chip, index } : null;
  };
}

if (!customElements.get('void-attachment-tray')) {
  customElements.define('void-attachment-tray', VoidAttachmentTray);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-attachment-tray': VoidAttachmentTray;
  }
}
