import type { VoidField } from './components/field.js';

/*
 * A person submits a form that has something wrong in it. The browser moves the focus to the first wrong control and
 * shows a bubble there. Where a `void-field` shows the same words below the control, the bubble says them twice and
 * covers them: cancelling the `invalid` events keeps it away, and the focus with it, which is moved here instead.
 *
 * Only for a person's submit. `checkValidity()` fires the same events, and an application that only asks must not
 * have the focus moved; what a script starts (`reportValidity()`, `requestSubmit()`) is left to the browser.
 */

class Submit {
  readonly #form: HTMLFormElement;
  readonly #root: Node;
  /** Whether what the browser checks now is this submit, and not a listener that asks before it. */
  readonly #active: () => boolean;
  /** The first wrong control, once the application let its event through: ours to focus, or `null` for the browser's. */
  #first: HTMLElement | null | undefined;

  constructor(form: HTMLFormElement, active: () => boolean) {
    this.#form = form;
    this.#active = active;
    this.#root = form.getRootNode();
    this.#root.addEventListener('invalid', this.#onInvalid, true);
    // The check is over: what a listener of the submit asks is the application's.
    this.#root.addEventListener('submit', this.#stop, true);
  }

  #stop = (): void => {
    this.#root.removeEventListener('invalid', this.#onInvalid, true);
    this.#root.removeEventListener('submit', this.#stop, true);
  };

  #onInvalid = (e: Event): void => {
    const control = e.target as HTMLElement & { form?: HTMLFormElement | null };
    if (control.form !== this.#form || !this.#active()) return;
    // Behind every other listener: by then the field shows the message, and the application has cancelled the event
    // or not. One it cancelled is its own affair, and the browser passes over it too.
    control.addEventListener('invalid', (last) => {
      if (last !== e || e.defaultPrevented) return;
      if (this.#first === undefined) {
        const field = control.closest('void-field') as VoidField | null;
        this.#first = field?._showsMessageOf?.(control) ? control : null;
      }
      if (this.#first) e.preventDefault();
    }, { once: true });
  };

  end(): void {
    this.#stop();
    const control = this.#first;
    if (!control?.isConnected) return;
    control.focus({ preventScroll: true });
    // The field, so that its label and the message are in view too, unless it does not fit.
    const field = control.closest<HTMLElement>('void-field');
    (field && field.offsetHeight < innerHeight ? field : control).scrollIntoView({ block: 'nearest' });
  }
}

/** Runs `submit`, in which a component submits `form` or checks it for a submit, because a person asked for it. */
export function personSubmits<T>(form: HTMLFormElement, submit: () => T): T {
  const started = new Submit(form, () => true);
  try {
    return submit();
  } finally {
    started.end();
  }
}

/** The form that the browser submits after this event, unless a listener cancels it. */
function submittedBy(e: Event): HTMLFormElement | null {
  const target = e.composedPath()[0] as Element;
  if (e.type === 'click') {
    const button = target.closest?.<HTMLButtonElement | HTMLInputElement>('button, input');
    return button && /^(submit|image)$/.test(button.type) ? button.form : null;
  }
  // Enter in a form without a submit button; with one the browser clicks it.
  return (e as KeyboardEvent).key === 'Enter' && target.localName === 'input' ? (target as HTMLInputElement).form : null;
}

/** Follows the submits that the browser makes itself: of a native submit button, and of Enter in a field. */
export function watchNativeSubmits(): void {
  if (typeof document === 'undefined') return;
  for (const type of ['click', 'keydown', 'keypress']) {
    document.addEventListener(type, (e) => {
      const form = submittedBy(e);
      if (!form) return;
      // The browser submits once the event has been through all its listeners.
      const submit = new Submit(form, () => e.eventPhase === Event.NONE && !e.defaultPrevented);
      // Ahead of what the fields do after a check, which looks at where the focus went.
      setTimeout(() => submit.end());
    }, true);
  }
}
