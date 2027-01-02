import { html, nothing, type ComplexAttributeConverter } from 'lit';
import { property, state } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { msg, nameHost } from '../messages.js';
import { useProjection } from '../projection.js';

useProjection();

/** The attribute as it was written; an array given to the property is written as a JSON array. */
const stepNames: ComplexAttributeConverter<string | string[]> = {
  fromAttribute: (attribute: string | null): string => attribute ?? '',
  toAttribute: (steps: string | string[] | null | undefined): string => (Array.isArray(steps) ? JSON.stringify(steps) : steps ?? ''),
};

/** The names in `steps`: an array, the text of a JSON array, or names separated by commas. */
function namesOf(steps: string | readonly unknown[] | null | undefined): string[] {
  let names: readonly unknown[] = [];
  if (Array.isArray(steps)) names = steps;
  else if (typeof steps === 'string') {
    names = steps.split(',');
    if (steps.trimStart().startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(steps);
        if (Array.isArray(parsed)) names = parsed;
      } catch {
        // Not JSON: a name may start with a bracket.
      }
    }
  }
  return names.map((name) => String(name ?? '').trim()).filter(Boolean);
}

/** How many lines the text of `el` takes, also while it is clipped. */
function linesOf(el: Element): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  return new Set(Array.from(range.getClientRects(), (line) => Math.round(line.top))).size;
}

const waiting = new Set<VoidStepper>();

/**
 * Measures `stepper` once the elements that are updating now have rendered: before the next paint, also when it was
 * added in an animation frame. All reads, then all writes: one layout however many steppers there are.
 */
function measureSoon(stepper: VoidStepper): void {
  if (!waiting.size) {
    queueMicrotask(() => {
      const read = [...waiting].map((s) => [s, s.namesFit()] as const);
      waiting.clear();
      for (const [s, fit] of read) s.showNames(fit);
    });
  }
  waiting.add(stepper);
}

/**
 * Multi-step progress tracker for onboarding flows, checkout funnels, and guided wizards.
 *
 * It shows where the user is, so it is a list (`role="list"`, named "Progress") of steps with
 * `aria-current="step"` on the current one, not a navigation landmark: its steps are text, not links or
 * buttons. A page with one navigation region can use it freely. When the steps are controls the user moves
 * between, write them yourself inside a `<nav aria-label="...">`.
 *
 * `variant="bar"` draws a flat bar per step with its name below, for the state of something in little height.
 * A name takes two lines at most. Where one does not fit like that, it shows the name of the current step and its
 * place ("2 of 4").
 */
export class VoidStepper extends VoidElement {
  /** Zero-based index of the current step. Earlier steps show as completed, later ones as upcoming. */
  @property({ type: Number, reflect: true }) value: number = 0;
  /**
   * Step labels in order, separated by commas: `Account, Plan, Payment`. For names that hold a comma, a JSON
   * array: `["Packed, labelled", "Sent"]`; the property takes an array too. The element draws them; it does not
   * hold any step content.
   */
  @property({ converter: stepNames, reflect: true }) steps: string | string[] = '';
  /** `default` draws numbered circles joined by lines; `bar` a flat bar per step with its name below. */
  @property({ reflect: true }) variant: 'default' | 'bar' = 'default';

  /** The bars have no room for every name: only the current one is drawn. */
  @state() private _compact = false;
  private _observer: ResizeObserver | null = null;
  private _frame = 0;

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'list');
    this._name();
    if (this.hasUpdated) this._watch();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._unwatch();
  }

  private _name(): void {
    nameHost(this, msg(this, 'stepper.label'), (n, v) => this.setHostAttribute(n, v));
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    this._name();
    if (changed.has('steps') || changed.has('value') || changed.has('variant')) this._watch();
  }

  private _unwatch(): void {
    this._observer?.disconnect();
    cancelAnimationFrame(this._frame);
  }

  /** Measures before the next paint, and again whenever the stepper gets another size. */
  private _watch(): void {
    if (this.variant !== 'bar') {
      this._unwatch();
      this._compact = false;
      return;
    }
    measureSoon(this);
    if (typeof ResizeObserver === 'undefined') return;
    // Showing or hiding names changes the height. Done while sizes are being reported, the browser logs "ResizeObserver
    // loop completed with undelivered notifications", for this observer or for one around it: so in the next frame.
    this._observer ??= new ResizeObserver(() => {
      cancelAnimationFrame(this._frame);
      this._frame = requestAnimationFrame(() => this.showNames(this.namesFit()));
    });
    this._observer.observe(this);
  }

  /**
   * Whether every word of the names is as narrow as its bar and no name needs a third line; undefined while the stepper
   * is not displayed. The names keep the width of their bars while they are hidden.
   * @internal
   */
  namesFit(): boolean | undefined {
    if (this.variant !== 'bar' || !this.clientWidth) return undefined;
    const names = [...this.querySelectorAll<HTMLElement>('.void-stepper-label')];
    return !names.some((name) => name.scrollWidth > name.clientWidth || linesOf(name) > 2);
  }

  /** @internal */
  showNames(fit: boolean | undefined): void {
    if (fit !== undefined) this._compact = !fit;
  }

  render() {
    const labels = namesOf(this.steps);
    // A finished step differs by its look alone, so a screen reader is told.
    const done = (state: string) =>
      state === 'completed' ? html`<span class="void-stepper-status">${msg(this, 'stepper.completed')}</span>` : nothing;
    const stateOf = (i: number) => (i < this.value ? 'completed' : i === this.value ? 'active' : 'upcoming');

    if (this.variant === 'bar') {
      const count = labels.length;
      // With every step finished there is no current one: the last name stands for them.
      const shown = Math.min(Math.max(Math.trunc(this.value) || 0, 0), count - 1);
      return html`${labels.map((label, i) => {
        const state = stateOf(i);
        return html`<div
          class="void-stepper-step"
          role="listitem"
          data-state=${state}
          ?data-compact=${this._compact}
          aria-current=${i === this.value ? 'step' : nothing}
        >
          <span class="void-stepper-bar" aria-hidden="true"></span>
          <span class="void-stepper-label">${label}</span>
          ${done(state)}
        </div>`;
      })}${this._compact && count
        ? html`<div class="void-stepper-summary" aria-hidden="true">
            <span class="void-stepper-summary-name">${labels[shown]}</span>
            <span class="void-stepper-summary-position">${msg(this, 'stepper.position', { index: shown + 1, count })}</span>
          </div>`
        : nothing}`;
    }

    return html`${labels.map((label, i) => {
      const state = stateOf(i);

      return html`${i > 0
          ? html`<div class="void-stepper-connector" aria-hidden="true" data-state=${i <= this.value ? 'completed' : 'upcoming'}></div>`
          : null}<div
          class="void-stepper-step"
          role="listitem"
          data-state=${state}
          aria-current=${i === this.value ? 'step' : nothing}
        >
          <span class="void-stepper-circle"
            >${state === 'completed'
              ? html`<svg
                  aria-hidden="true"
                  viewBox="0 0 12 12"
                  width="1em"
                  height="1em"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="var(--void-icon-stroke-width)"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <polyline points="2,6 5,9 10,3"></polyline>
                </svg>`
              : i + 1}</span
          >
          <span class="void-stepper-label">${label}</span>
          ${done(state)}
        </div>`;
    })}`;
  }
}

if (!customElements.get('void-stepper')) {
  customElements.define('void-stepper', VoidStepper);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-stepper': VoidStepper;
  }
}
