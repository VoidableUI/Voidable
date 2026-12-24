import type { ReactiveController, ReactiveElement } from 'lit';

/*
 * A native `<label>` names a Void form control.
 *
 * The browser ties `<label for="seats">` to the element with that id. Void UI
 * renders into light DOM, so that element is the host, while what a screen
 * reader reads is a control inside it (or a role on the host, which a label
 * does not reach either). So the text of the labels that point at a host, or
 * wrap it, is handed to the host, which writes it as the name of its control
 * (VoidElement.setNativeLabel). Pressing a label focuses the control, as it
 * does for a native one.
 *
 * One observer and one click listener per document or shadow root serve every
 * control in it.
 */

/** A host that takes the text of its native labels. */
export type LabelledHost = ReactiveElement & {
  /** @internal */
  setNativeLabel(text: string | null): void;
};

/** The text of `node` as a name reads it: an `aria-label` or `alt` for its element, nothing hidden, nothing of `skip`. */
export function spokenText(node: Node, skip: Element | null): string {
  if (node === skip) return '';
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? '';
  if (!(node instanceof Element)) return '';
  const own = node.getAttribute('aria-label')?.trim() || node.getAttribute('alt');
  if (own) return own;
  let text = '';
  for (const child of node.childNodes) {
    if (!(child instanceof Element && child.getAttribute('aria-hidden') === 'true')) text += spokenText(child, skip);
  }
  return text;
}

const targetOf = (host: Element): string | undefined => (host.constructor as { labelTarget?: string }).labelTarget;

/** The `<label>` around `host` that names it: one without `for` whose first control is this one. */
function wrappingLabel(host: Element): HTMLLabelElement | null {
  const label = host.closest('label');
  if (!label || label.hasAttribute('for')) return null;
  // A checkbox, or a group of them, that has its own text is named by it.
  if (!targetOf(host) && host.textContent?.trim()) return null;
  const control = label.control;
  return !control || host.contains(control) ? label : null;
}

class LabelRegistry {
  readonly #root: Document | ShadowRoot;
  readonly #hosts = new Map<LabelledHost, NativeLabelController>();
  #observer: MutationObserver | null = null;
  #queued = false;

  constructor(root: Document | ShadowRoot) {
    this.#root = root;
  }

  add(host: LabelledHost, controller: NativeLabelController): void {
    this.#hosts.set(host, controller);
    if (this.#observer || typeof MutationObserver === 'undefined') return;
    this.#observer = new MutationObserver((records) => {
      if (records.some((r) => this.#concerns(r))) this.schedule();
    });
    this.#observer.observe(this.#root, { subtree: true, childList: true, attributes: true, attributeFilter: ['for', 'id'] });
    this.#root.addEventListener('click', this.#onClick);
  }

  delete(host: LabelledHost): void {
    this.#hosts.delete(host);
    if (this.#hosts.size) return;
    this.#observer?.disconnect();
    this.#observer = null;
    this.#root.removeEventListener('click', this.#onClick);
  }

  /** Reads the labels once for every control that asked in this task. */
  schedule(): void {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#flush();
    });
  }

  /** Whether a mutation can have changed which labels there are, what they point at or what they say. */
  #concerns(r: MutationRecord): boolean {
    const el = r.target instanceof Element ? r.target : r.target.parentElement;
    if (r.type === 'attributes' && this.#hosts.has(el as LabelledHost)) return true;
    if (el?.closest('label')) return true;
    if (r.type !== 'childList') return false;
    for (const nodes of [r.addedNodes, r.removedNodes]) {
      for (const n of nodes) if (n instanceof Element && (n.localName === 'label' || n.querySelector('label'))) return true;
    }
    return false;
  }

  #flush(): void {
    const byId = new Map<string, Element[]>();
    for (const label of this.#root.querySelectorAll('label[for]')) {
      const id = label.getAttribute('for')!;
      const list = byId.get(id);
      if (list) list.push(label);
      else byId.set(id, [label]);
    }
    for (const [host, controller] of this.#hosts) {
      const labels = (host.id && byId.get(host.id)) || [];
      const around = wrappingLabel(host);
      const all = around ? [...labels, around] : labels;
      for (const label of all) {
        this.#observer?.observe(label, {
          subtree: true, childList: true, characterData: true,
          attributes: true, attributeFilter: ['for', 'id', 'aria-label', 'aria-hidden', 'alt'],
        });
      }
      controller.name(all.map((l) => spokenText(l, host)).join(' ').replace(/\s+/g, ' ').trim() || null);
    }
  }

  /** What the browser does for a label of a native control: focus it, and press a checkbox or a radio. */
  #onClick = (e: Event): void => {
    if (e.defaultPrevented) return;
    // The path, not the tree: a control that redrew on this click may have dropped the target (a tick) already.
    const all = e.composedPath();
    const path = all.slice(all.indexOf(e.target!)).filter((n): n is Element => n instanceof Element);
    const at = path.findIndex((n) => n.localName === 'label');
    // A link or a button inside the label does its own thing.
    if (at < 0 || path.slice(0, at).some((n) => n.matches('a[href], button, input, select, textarea'))) return;
    const label = path[at] as HTMLLabelElement;
    const id = label.getAttribute('for');
    const control = label.control;
    for (const host of this.#hosts.keys()) {
      // The press was on the control: the label would press it again (the hidden input inside it or, in Firefox,
      // the host itself when that is the form control, as a switch is), and undo it.
      if (control && !targetOf(host) && path.slice(0, at).includes(host) && host.contains(control)) {
        e.preventDefault();
        return;
      }
      if (id === null ? wrappingLabel(host) !== label : host.id !== id) continue;
      if (path.includes(host)) return;
      const selector = targetOf(host);
      if (selector) {
        host.querySelector<HTMLElement>(selector)?.focus();
      } else if (!control && /^(checkbox|radio)$/.test(host.getAttribute('role') ?? '') && host.getAttribute('aria-disabled') !== 'true') {
        host.focus();
        host.click();
      }
      return;
    }
  };
}

const registries = new WeakMap<Node, LabelRegistry>();

/** Keeps the name of `host`'s control equal to the text of its native labels, wherever in its root they are. */
export class NativeLabelController implements ReactiveController {
  readonly #host: LabelledHost;
  #registry: LabelRegistry | null = null;
  #read = false;
  #text: string | null = null;

  constructor(host: LabelledHost) {
    this.#host = host;
    host.addController(this);
  }

  hostConnected(): void {
    const root = this.#host.getRootNode();
    if (!('querySelectorAll' in root) || root instanceof Element) return;
    let registry = registries.get(root);
    if (!registry) registries.set(root, (registry = new LabelRegistry(root as Document | ShadowRoot)));
    this.#registry = registry;
    registry.add(this.#host, this);
    if (this.#host.hasUpdated) registry.schedule();
  }

  hostDisconnected(): void {
    this.#registry?.delete(this.#host);
    this.#registry = null;
  }

  hostUpdated(): void {
    if (!this.#read) {
      // Once the control it names has rendered.
      this.#read = true;
      this.#registry?.schedule();
    } else if (this.#text !== null && !targetOf(this.#host)) {
      // A group whose `label` changed wrote that as its name, after this runs.
      queueMicrotask(() => this.#host.setNativeLabel(this.#text));
    }
  }

  /** The labels' text, or null when no label names the host. */
  name(text: string | null): void {
    if (text === null && this.#text === null) return;
    this.#text = text;
    this.#host.setNativeLabel(text);
  }
}
