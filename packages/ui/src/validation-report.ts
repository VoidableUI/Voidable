import type { VoidField } from './components/field.js';

/** A control that says what the browser finds wrong with it. */
export interface ReportingControl extends Element {
  /**
   * @internal What is wrong, in words: from when the browser's verdict is exposed (like `:user-invalid`) until the
   * value is right. Empty beside an `error` of the control's own, which says it already.
   */
  _shownValidationMessage(): string;
}

/** Tells the `void-field` around a control when what the control has to say changes. */
export class ValidationReport {
  readonly #control: ReportingControl;
  #last = '';

  constructor(control: ReportingControl) {
    this.#control = control;
  }

  sync(): void {
    const message = this.#control._shownValidationMessage();
    if (message === this.#last) return;
    this.#last = message;
    (this.#control.closest('void-field') as VoidField | null)?._controlValidity?.(this.#control);
  }
}
