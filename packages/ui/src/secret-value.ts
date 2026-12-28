import type { PropertyDeclaration, PropertyValues, ReactiveElement } from 'lit';

/** Old value that differs from every value, so that a reflection is requested whatever the property held before. */
const REFLECT = Symbol('reflect');

/**
 * Value reflection for a control that can hide what is typed (a password field, a masked PIN): its
 * `value` is reflected to the attribute like any control's, except while it is a secret, because an
 * attribute is readable by every script, devtools panel, DOM snapshot and session recorder on the page.
 *
 * Whether the value is a secret is decided when the element updates, not when `value` is set: until then
 * `type` (or `mask`) may still change, and Lit cannot take back a reflection it was asked for.
 *
 * The component creates one before its `value` field, passes the options of every `value` change through
 * {@link options} in `requestUpdate`, calls {@link reflect} at the start of `update`, and calls
 * {@link dropReflectedValue} when the secret state begins.
 */
export class SecretValue {
  /** The value has been a secret at some time: what the control keeps of it stays in memory from then on. */
  known = false;
  /** `value` was set while it was no secret, and not reflected yet. */
  #waiting = false;
  readonly #host: ReactiveElement & { value: unknown };
  readonly #secret: () => boolean;

  constructor(host: ReactiveElement & { value: unknown }, secret: () => boolean) {
    this.#host = host;
    this.#secret = secret;
  }

  #declared(): PropertyDeclaration {
    return (this.#host.constructor as typeof ReactiveElement).getPropertyOptions('value');
  }

  /** The options for a change of `value`: it is not reflected yet. */
  options(options: PropertyDeclaration | undefined): PropertyDeclaration {
    this.#waiting = !this.#secret();
    return { ...(options ?? this.#declared()), reflect: false };
  }

  /** Reflects a changed `value` with `request` (the `requestUpdate` of the base class) unless it is a secret now. */
  reflect(changed: PropertyValues, request: (oldValue: unknown, options: PropertyDeclaration) => void): void {
    const waiting = this.#waiting;
    this.#waiting = false;
    if (this.#secret()) this.known = true;
    else if (waiting && changed.has('value') && this.#host.getAttribute('value') !== this.#host.value) request(REFLECT, this.#declared());
  }
}

/**
 * Removes the `value` attribute that was reflected before the control became a secret, keeping the
 * property: removing a reflected attribute from outside resets its property, so the value is put back.
 */
export function dropReflectedValue(el: HTMLElement & { value: unknown }): void {
  if (!el.hasAttribute('value')) return;
  const value = el.value;
  el.removeAttribute('value');
  el.value = value;
}
