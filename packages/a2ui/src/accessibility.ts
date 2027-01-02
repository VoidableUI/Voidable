import type { ComponentNode } from '@a2ui/web_core';
import { nothing } from 'lit';
import { AsyncDirective } from 'lit/async-directive.js';
import { directive, PartType, type ElementPart, type PartInfo } from 'lit/directive.js';
import { readProps, unwrapBoolean, unwrapString, unwrapValue } from './values.js';

/** The resolved `@accessibility` attributes of an A2UI component. */
export interface A2uiAccessibility {
  label: string;
  description: string;
  live: '' | 'off' | 'polite' | 'assertive';
  hidden: boolean;
}

/** Reads `@accessibility` (or `accessibility`, its name before v1.0) with every binding resolved. */
export function readAccessibility(node: ComponentNode): A2uiAccessibility {
  const props = readProps(node);
  const raw = unwrapValue(props['@accessibility'] ?? props.accessibility);
  const attrs = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const live = unwrapString(attrs.live);
  return {
    label: unwrapString(attrs.label).trim(),
    description: unwrapString(attrs.description).trim(),
    live: live === 'off' || live === 'polite' || live === 'assertive' ? live : '',
    hidden: unwrapBoolean(attrs.hidden),
  };
}

/** Roles that may not be named: an element with one of these (or none) becomes a `group` when it gets a label. */
const UNNAMED_TAGS = /^(DIV|SPAN|P|VOID-CARD)$/;

const CONTROLS =
  'a[href], button, input, select, textarea, audio[controls], video[controls], [tabindex], void-button, void-input, ' +
  'void-textarea, void-select, void-combobox, void-multiselect, void-checkbox, void-radio, void-toggle, void-slider, ' +
  'void-date-picker, void-time-picker, void-tabs-trigger';

type Updating = HTMLElement & { updateComplete?: Promise<unknown> };

/** The elements inside a Void control that take its name and description, or the host when it has the role itself. */
function controlsOf(host: HTMLElement): HTMLElement[] {
  const selector = (host.constructor as { labelTarget?: string }).labelTarget;
  return selector ? Array.from(host.querySelectorAll<HTMLElement>(selector)) : [host];
}

/**
 * Writes A2UI accessibility attributes onto the element that stands for the component. A Void control passes
 * `aria-label` on to the control inside it; the description, and the attributes in `forward`, are written there once it
 * has rendered. Only attributes this directive wrote are removed again.
 */
class AccessibilityDirective extends AsyncDirective {
  #written = new Set<string>();
  #forwarded = new Set<string>();
  #run = 0;

  constructor(info: PartInfo) {
    super(info);
    if (info.type !== PartType.ELEMENT) throw new Error('a11y() is an element directive');
  }

  override update(part: ElementPart, [attrs, forward]: [A2uiAccessibility, Record<string, string>?]) {
    const el = part.element as Updating;
    const moves = Boolean((el.constructor as { labelTarget?: string }).labelTarget);
    const run = ++this.#run;

    this.#write(el, 'aria-live', attrs.live);
    this.#write(el, 'aria-hidden', attrs.hidden ? 'true' : '');

    if (moves) {
      // The host hands its aria-label to the control inside; an empty one takes the name back.
      if (attrs.label) {
        el.setAttribute('aria-label', attrs.label);
        this.#written.add('aria-label');
      } else if (this.#written.delete('aria-label')) {
        el.setAttribute('aria-label', '');
      }
    } else {
      this.#write(el, 'aria-label', attrs.label);
      if (UNNAMED_TAGS.test(el.tagName)) {
        if (attrs.label && !el.hasAttribute('role')) {
          this.#write(el, 'role', 'group');
        } else if (!attrs.label && this.#written.has('role')) {
          this.#write(el, 'role', '');
        }
      }
    }

    const inner = { ...forward, 'aria-description': attrs.description };
    const settle = () => {
      if (run !== this.#run || !this.isConnected) return;
      // What nobody can perceive must not take focus either.
      const inert = attrs.hidden && (el.matches(CONTROLS) || el.querySelector(CONTROLS) !== null);
      this.#write(el, 'inert', inert ? 'true' : '');
      for (const control of controlsOf(el)) {
        for (const [name, value] of Object.entries(inner)) {
          if (value) {
            if (control.getAttribute(name) !== value) control.setAttribute(name, value);
            this.#forwarded.add(name);
          } else if (this.#forwarded.has(name)) {
            control.removeAttribute(name);
          }
        }
      }
    };
    // After Lit has rendered what is inside, and a Void control its own control.
    queueMicrotask(() => {
      if (el.updateComplete) void el.updateComplete.then(settle);
      else settle();
    });
    return nothing;
  }

  #write(el: Element, name: string, value: string): void {
    if (value) {
      if (el.getAttribute(name) !== value) el.setAttribute(name, value);
      this.#written.add(name);
    } else if (this.#written.delete(name)) {
      el.removeAttribute(name);
    }
  }

  render(_attrs: A2uiAccessibility, _forward?: Record<string, string>) {
    return nothing;
  }
}

export const a11y = directive(AccessibilityDirective);
