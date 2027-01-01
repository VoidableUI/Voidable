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
  /** The observer has not reported since it began to watch: its next report comes before the first paint. */
  private _fresh = false;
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

  /** Measures after the next layout, which forces none, and again whenever the stepper gets another size. */
  private _watch(): void {
    this._unwatch();
    if (this.variant !== 'bar') {
      this._compact = false;
      return;
    }
    if (typeof ResizeObserver === 'undefined') return;
    this._observer ??= new ResizeObserver(() => {
      cancelAnimationFrame(this._frame);
      if (this._fresh) this._measure();
      // Showing or hiding names changes the height: in the next frame, so that an observer around it is served first.
      else this._frame = requestAnimationFrame(() => this._measure());
      this._fresh = false;
    });
    this._fresh = true;
    this._observer.observe(this);
  }

  /**
   * Whether a word of a name is wider than its bar, or a name needs a third line. The names keep the width of their
   * bars while they are hidden.
   */
  private _measure(): void {
    if (!this.clientWidth) return;
    const names = [...this.querySelectorAll<HTMLElement>('.void-stepper-label')];
    this._compact = names.some((name) => name.scrollWidth > name.clientWidth || linesOf(name) > 2);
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
