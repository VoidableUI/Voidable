import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import type { VoidElement } from './base.js';
import { describeByError, errorId } from './error-message.js';
import type { FormValidityResult, VoidInternalsFormControl } from './form-control.js';

/*
 * What the date picker and the time picker share: a text field whose text stands for a value written another way
 * (`03/14/2026` for `2026-03-14`, `8:45 PM` for `20:45`), with a button that opens a popup of choices.
 *
 * The text somebody types is a draft until it is committed (Enter, or focus leaving the field). A text that names a
 * value sets it and fires `void-change` once; a listener that cancels the event gets the old value back. Any other text is refused: it stays for correction, `error` says why, and
 * the form is not submitted. The component says how a value is written and read, and draws the popup.
 */

/** Why a typed text is not taken: as the browser's validity reports it, and in words. */
export interface Refusal {
  flags: ValidityStateFlags;
  message: string;
}

// Mixin constructor type; `any[]` is required by TypeScript for mixin constructors.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Constructor<T = object> = new (...args: any[]) => T;

/** The properties the component declares itself, with descriptions of its own. */
export interface TypedFieldHost {
  value: string;
  disabled: boolean;
  open: boolean;
  error: string;
}

/** What `TypedField` adds, for the component that uses it. */
export declare class VoidTypedField {
  /** Text typed and not committed yet; null while the field shows `value`. Survives re-renders and morphs until committed. */
  protected _draft: string | null;
  /** Why the committed text was refused; null when it was taken. */
  protected _rejected: Refusal | null;
  /** The text field. */
  protected get _field(): HTMLInputElement | null;
  /** The text field differs from what the committed value shows. */
  protected get _edited(): boolean;
  /** Hook: how `value` is written in the field. Called with a value that is not empty. */
  protected _write(value: string): string;
  /** Hook: the value a typed text names, or why it is refused. Called with trimmed text that is not empty. */
  protected _read(text: string): string | Refusal;
  /** The message this field wrote into `error`, so one the author wrote is told apart from it. */
  protected _ownError: string;
  /** Hook: dispatches a cancelable `void-change` for the value just set. Returns false when a listener refused it. */
  protected _announceChange(): boolean;
  protected _onInput: (e: Event) => void;
  /** Takes the typed text, or refuses it. */
  protected _commit: () => void;
  /** The text was taken (or discarded): no refusal, and the error the field wrote itself goes. */
  protected _accept(rerender?: boolean): void;
  /** Says the refusal again, where the way values are written has changed. */
  protected _refuseAgain(): void;
  /** Draws the field, its button and the error message. */
  protected _renderField(parts: {
    hint: string;
    /** A class of its own for the text field, beside the shared one. */
    inputClass?: string;
    popup: 'dialog' | 'listbox';
    popupId: string;
    toggle: string;
    icon: TemplateResult;
    active?: string | null;
    onClick: (e: MouseEvent) => void;
    onKeydown: (e: KeyboardEvent) => void;
    onToggle: (e: MouseEvent) => void;
  }): TemplateResult;
}

export function TypedField<T extends Constructor<VoidElement & VoidInternalsFormControl>>(Base: T) {
  class Typed extends Base {
    declare value: string;
    declare disabled: boolean;
    declare open: boolean;
    declare error: string;

    _draft: string | null = null;
    _rejected: Refusal | null = null;
    /** The message this field wrote into `error`, so one the author wrote is told apart from it. */
    _ownError = '';
    readonly _errorId = errorId(this.localName);

    /** The typed text is the field's own to keep: a server patch of `value` discards it, any other morph does not. */
    static clientState = { _draft: 'value' };
    /** While focus is inside, a morph does not apply the server's value over the text the user is typing. */
    static editState = ['value'];

    get _field(): HTMLInputElement | null {
      return this.querySelector<HTMLInputElement>(`.${this.localName}-input`);
    }

    /** What the field shows for the committed value. */
    get _display(): string {
      return this.value ? this._write(this.value) : '';
    }

    get _edited(): boolean {
      return this._draft !== null && this._draft.trim() !== this._display;
    }

    _write(value: string): string {
      return value;
    }

    _read(text: string): string | Refusal {
      return text;
    }

    _announceChange(): boolean {
      return true;
    }

    _onInput = (e: Event): void => {
      this._draft = (e.target as HTMLInputElement).value;
    };

    _commit = (): void => {
      if (this._draft === null || this.disabled) return;
      const text = this._draft.trim();
      const read = !this._edited ? this.value : text && this._read(text);
      if (typeof read !== 'string') {
        this.#refuse(read);
        return;
      }
      this._draft = null;
      this._accept();
      const before = this.value;
      if (read === before) return;
      this.value = read;
      // The listener may have written another value: that one stays.
      if (!this._announceChange() && this.value === read) this.value = before;
    };

    #refuse(refusal: Refusal): void {
      this._rejected = refusal;
      if (!this.error || this.error === this._ownError) {
        this.error = refusal.message;
        this._ownError = refusal.message;
      }
      this.requestUpdate();
    }

    _refuseAgain(): void {
      const read = this._rejected && this._draft !== null ? this._read(this._draft.trim()) : '';
      if (typeof read !== 'string') this.#refuse(read);
    }

    _accept(rerender = true): void {
      this._rejected = null;
      if (this._ownError && this.error === this._ownError) this.error = '';
      this._ownError = '';
      if (rerender) this.requestUpdate();
    }

    _renderField(parts: Parameters<VoidTypedField['_renderField']>[0]): TemplateResult {
      const name = this.localName;
      return html`
        <div class="${name}-anchor">
          <input
            class="${name}-input${parts.inputClass ? ` ${parts.inputClass}` : ''}"
            .value=${live(this._draft ?? this._display)}
            placeholder=${parts.hint}
            ?disabled=${this.disabled}
            autocomplete="off"
            role="combobox"
            aria-label=${parts.hint}
            aria-haspopup=${parts.popup}
            aria-expanded=${String(this.open)}
            aria-controls=${parts.popupId}
            aria-activedescendant=${parts.active ?? nothing}
            @input=${this._onInput}
            @blur=${this._commit}
            @click=${parts.onClick}
            @keydown=${parts.onKeydown}
          />
          <button
            type="button"
            class="${name}-icon"
            aria-label=${parts.toggle}
            ?disabled=${this.disabled}
            tabindex="-1"
            @click=${parts.onToggle}
          >${parts.icon}</button>
        </div>
        ${this.error ? html`<span class="${name}-error" id=${this._errorId} role="alert">${this.error}</span>` : nothing}
      `;
    }

    protected override updated(changed: Map<string, unknown>): void {
      super.updated(changed);
      describeByError(this._field, this._errorId, !!this.error);
    }

    protected override willUpdate(changed: Map<string, unknown>): void {
      super.willUpdate(changed);
      // Another value arrived (a script, or the server once focus left): what was typed is gone with it, as it is
      // in a native field whose value is set, and so is the refusal. The field's own commits clear the draft first.
      // Not for a value that is back to what it was (a refused pick): the draft is back with it.
      if (changed.has('value') && changed.get('value') !== this.value) {
        this._draft = null;
        if (this._rejected) this._accept(false);
      }
    }

    protected override formValidity(): FormValidityResult | null {
      if (this._rejected) return { ...this._rejected, anchor: this._field ?? undefined };
      return super.formValidity();
    }

    /** The host has no role: the field inside carries `aria-invalid`, for `error` and for the browser's validation. */
    protected override formInvalidTarget(): Element | null {
      return this._field;
    }

    protected override formRestore(state: unknown): void {
      this._draft = null;
      this._accept();
      super.formRestore(state);
    }
  }
  return Typed as unknown as Constructor<VoidTypedField & TypedFieldHost> & T;
}
