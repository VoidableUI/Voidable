/**
 * Set by a `void-field` with an error on the control it marks `aria-invalid`: the control's own value of
 * that attribute (empty for none), put back when the error goes.
 */
export const FIELD_INVALID = 'data-void-field-invalid';

/** On an element whose `aria-invalid` is ours: the value somebody else had written there, empty for none. */
const MARK = 'data-void-invalid';

/**
 * `aria-invalid` on an element that is not only the component's: its host, or a native control the author
 * wrote. There the attribute can also be the author's (or a framework's, or the server's) and a
 * `void-field`'s, and each keeps its say:
 *
 * - a `void-field` showing an error wins; what is written meanwhile goes into the value it puts back;
 * - a value the author wrote stands over the browser's validation (`true`), and gives way to the
 *   component's own `error` (`'error'`) only until that is cleared;
 * - ours is recorded on the element itself, so it is told apart after a morph and in a copy of the element,
 *   and is written again when a morph to the server's markup dropped it.
 */
export class InvalidMark {
  readonly #verdict: () => boolean | 'error';
  #el: Element | null = null;
  /** Watches the element only while it can carry our mark. */
  #observer: MutationObserver | null = null;

  constructor(verdict: () => boolean | 'error') {
    this.#verdict = verdict;
  }

  /** Brings `el` up to date. `active`: the verdict can be true from here on (the user or a check got to the control). */
  sync(el: Element | null, active: boolean): void {
    if (el !== this.#el) {
      if (this.#el) this.#write(this.#el, false);
      this.#stop();
      this.#el = el;
    }
    if (!el) return;
    if (active && !this.#observer && typeof MutationObserver !== 'undefined') {
      this.#observer = new MutationObserver((records) => this.#settle(records));
      this.#observer.observe(el, { attributes: true, attributeFilter: ['aria-invalid', FIELD_INVALID, MARK, 'required', 'disabled'] });
      // A disabled control is not validated, and a fieldset disables it without touching it.
      for (let f = el.closest('fieldset'); f; f = f.parentElement?.closest('fieldset') ?? null) {
        this.#observer.observe(f, { attributes: true, attributeFilter: ['disabled'] });
      }
    }
    this.#settle(this.#observer?.takeRecords() ?? []);
    if (!active) this.#stop();
  }

  #stop(): void {
    this.#observer?.disconnect();
    this.#observer = null;
  }

  #settle(records: MutationRecord[]): void {
    const el = this.#el!;
    const wrote = (name: string) => records.some((r) => r.attributeName === name);
    // Somebody other than a void-field wrote the attribute (our own writes are never in `records`): it is theirs now.
    if (wrote('aria-invalid') && !wrote(FIELD_INVALID) && !el.hasAttribute(FIELD_INVALID)) el.removeAttribute(MARK);
    this.#write(el, this.#verdict());
    this.#observer?.takeRecords();
  }

  #write(el: Element, verdict: boolean | 'error'): void {
    const mark = el.getAttribute(MARK);
    if (!verdict && mark === null) return;
    const slot = el.hasAttribute(FIELD_INVALID) ? FIELD_INVALID : 'aria-invalid';
    const theirs = mark ?? el.getAttribute(slot) ?? '';
    const ours = verdict === 'error' || (verdict && theirs === '');
    if (ours === (mark !== null)) return;
    if (ours) {
      el.setAttribute(MARK, theirs);
      el.setAttribute(slot, 'true');
    } else {
      el.removeAttribute(MARK);
      if (theirs === '' && slot === 'aria-invalid') el.removeAttribute(slot);
      else el.setAttribute(slot, theirs);
    }
  }
}
