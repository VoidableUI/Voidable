/** Where the open overlays of a document are kept (`OverlayRegistry` in `overlay.ts`). In a file of its own, so that reading it does not load the overlay code. */
export const REGISTRY_KEY = Symbol.for('@voidable/ui:overlays');
/**
 * On the document: functions to call with a `<dialog>` right before it closes, while what is in it is still drawn. The
 * overlay code calls them; a registered symbol, for pages with several copies of the library.
 */
const CLOSING_KEY = Symbol.for('@voidable/ui:modal-closing');
type ClosingDocument = Document & { [CLOSING_KEY]?: Set<(dialog: Element) => void> };

/** Tells whoever put something into the modal for the time being that `dialog` closes now. */
export function modalCloses(doc: Document, dialog: Element): void {
  for (const listener of [...((doc as ClosingDocument)[CLOSING_KEY] ?? [])]) listener(dialog);
}

/** The mark of a surface that is shown again while open (`overlay.ts`). */
const RESHOW_ATTR = 'data-void-reshow';

interface OpenOverlays {
  stack: readonly { kind: string; host: HTMLElement; surfaceElement: HTMLElement | null }[];
}

/** A modal that is open: the element the author wrote, and the native `<dialog>` that makes the rest of the page inert. */
export interface OpenModal {
  host: HTMLElement;
  dialog: HTMLElement;
}

/** Every open modal: those of the library from the one opened first, after the native ones an author opened. */
function openModals(doc: Document): OpenModal[] {
  const overlays = (doc as unknown as Record<symbol, OpenOverlays | undefined>)[REGISTRY_KEY];
  const ours: OpenModal[] = [];
  for (const { kind, host, surfaceElement } of overlays?.stack ?? []) {
    if (kind === 'modal' && surfaceElement?.isConnected) ours.push({ host, dialog: surfaceElement });
  }
  const open: OpenModal[] = [];
  try {
    for (const dialog of doc.querySelectorAll<HTMLElement>('dialog:modal')) {
      if (!ours.some(m => m.dialog === dialog)) open.push({ host: dialog, dialog });
    }
  } catch {
    // No :modal in this engine.
  }
  return [...open, ...ours];
}

/** The modal on top of those that were open before anyone watched: the innermost one that holds focus, else the last. */
function likelyTop(doc: Document, open: OpenModal[]): OpenModal | undefined {
  const holding = open.filter(m => m.host.contains(doc.activeElement));
  return holding.find(m => !holding.some(o => o !== m && m.host.contains(o.host))) ?? open[open.length - 1];
}

/**
 * Knows which open modal of a document is on top, the only part of the page that is not inert, and says when that may
 * have changed. The platform does not tell the order of the top layer, so it is learnt from the modals as they open.
 * Only dialogs in the document itself are seen, and those of the library.
 */
export class ModalWatch {
  private static readonly _all = new WeakMap<Document, ModalWatch>();

  /**
   * Calls `listener` when a modal of `doc` is about to close, and on a later microtask when one opened, closed without
   * a word or was shown again.
   */
  static join(doc: Document, listener: () => void): ModalWatch {
    let watch = this._all.get(doc);
    if (!watch) this._all.set(doc, (watch = new ModalWatch(doc)));
    watch._listeners.add(listener);
    return watch;
  }

  private readonly _listeners = new Set<() => void>();
  private readonly _observer: MutationObserver;
  /** The open modals, the top one last. */
  private _order: OpenModal[];
  private _queued = false;
  /** The one that closes now: not on top any more. */
  private _closing: Element | null = null;

  private constructor(private readonly _doc: Document) {
    const open = openModals(_doc);
    const top = likelyTop(_doc, open);
    this._order = top ? [...open.filter(m => m !== top), top] : open;
    this._observer = new MutationObserver(records => this._read(records));
    this._observer.observe(_doc, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['open', RESHOW_ATTR] });
    // It does not bubble. Heard as well, because the <dialog> of a void-dialog is in a shadow root, out of sight here.
    _doc.addEventListener('void-open', this._onOpen, true);
    // A <dialog> of the author's, in the browsers that have the event for it. Elsewhere it is seen once it has closed.
    _doc.addEventListener('beforetoggle', this._onBeforeToggle, true);
    ((_doc as ClosingDocument)[CLOSING_KEY] ??= new Set()).add(this._onClosing);
  }

  leave(listener: () => void): void {
    this._listeners.delete(listener);
    if (this._listeners.size) return;
    this._observer.disconnect();
    this._doc.removeEventListener('void-open', this._onOpen, true);
    this._doc.removeEventListener('beforetoggle', this._onBeforeToggle, true);
    (this._doc as ClosingDocument)[CLOSING_KEY]?.delete(this._onClosing);
    ModalWatch._all.delete(this._doc);
  }

  /** The modal on top, or `null` when none is open. */
  top(): OpenModal | null {
    this._read(this._observer.takeRecords());
    this._refresh();
    return this._order[this._order.length - 1] ?? null;
  }

  private _refresh(): void {
    const open = openModals(this._doc).filter(m => m.dialog !== this._closing);
    const known = this._order.flatMap(m => open.find(o => o.dialog === m.dialog) ?? []);
    this._order = [...known, ...open.filter(o => !known.includes(o))];
  }

  private _raise(el: EventTarget | null): boolean {
    const modal = this._order.find(m => m.dialog === el || m.host === el);
    if (!modal) return false;
    this._order = [...this._order.filter(m => m !== modal), modal];
    return true;
  }

  private _read(records: MutationRecord[]): void {
    if (!records.length) return;
    const before = this._order;
    this._refresh();
    let changed = before.length !== this._order.length || before.some((m, i) => m.dialog !== this._order[i].dialog);
    for (const { target, attributeName, oldValue } of records) {
      const el = target as Element;
      // It was absent, so this is an opening (or the mark coming on), not markup that wrote it once more.
      if (oldValue !== null || !el.hasAttribute(attributeName!)) continue;
      // The `open` of a host says what it wants to be; its overlay tells when it is (`void-open`).
      if (attributeName === RESHOW_ATTR || el.localName === 'dialog') changed = this._raise(el) || changed;
    }
    if (changed) this._notify();
  }

  private _onOpen = (e: Event): void => {
    // What opened before it comes first.
    this._read(this._observer.takeRecords());
    this._refresh();
    if (this._raise(e.target)) this._notify();
  };

  private _onBeforeToggle = (e: Event): void => {
    if ((e as ToggleEvent).newState === 'closed' && (e.target as Element).localName === 'dialog') this._onClosing(e.target as Element);
  };

  private _onClosing = (dialog: Element): void => {
    if (!this._order.some(m => m.dialog === dialog)) return;
    this._closing = dialog;
    try {
      for (const listener of [...this._listeners]) listener();
    } finally {
      this._closing = null;
    }
  };

  private _notify(): void {
    if (this._queued) return;
    this._queued = true;
    queueMicrotask(() => {
      this._queued = false;
      for (const listener of [...this._listeners]) listener();
    });
  }
}
