/**
 * Turbo morph integration for `void-*` elements.
 *
 * Before Turbo morphs a `void-*` element (`turbo:before-morph-element`) this
 * calls the element's `voidBeforeMorph(newElement)` pre-morph hook, which
 * applies Void UI's rule for state: a reflected attribute the server changed
 * since its last render wins; every other one keeps the client's value (an
 * opened dialog, a pressed toggle, a collapsed sidebar), and attributes the
 * component manages on its host (`role`, `tabindex`, `aria-*`) are carried over.
 * The hook also parks the chrome the component rendered, so the morph compares
 * the element's own children with the server markup. Turbo morphs parents
 * before children, so outer elements are parked first; every element puts the
 * same chrome back (same nodes, state, typed text and focus) in the microtask
 * after the morph. The rule itself lives in the base class, shared with the
 * Livewire and LiveView adapters; this module only connects it to Turbo. An
 * element whose server markup is identical to the server's previous render
 * (`voidUnchanged`) is left out of the morph with its subtree.
 *
 * Usage:
 * ```js
 * import { VoidTurbo } from '@voidable/ui-hotwire';
 * const stop = VoidTurbo.start(); // call stop() to detach
 * ```
 */

type Morphable = Element & {
  voidBeforeMorph?: (incoming?: Element | null) => boolean;
  voidUnchanged?: (incoming: Element) => boolean;
};

/**
 * While a modal is open, toasts are in it; they return to their place before the page is compared or copied.
 * Set by `@voidable/ui` on the document while there are any (see its `before-morph.ts`). `hold`: 0 before a morph has
 * begun, ms to stay out of the modal, left out in the middle of a morph.
 */
const BEFORE_MORPH = Symbol.for('@voidable/ui:before-morph');

function returnToasts(doc: Document, hold?: number): void {
  const away = (doc as unknown as Record<symbol, Set<(hold?: number) => void> | undefined>)[BEFORE_MORPH];
  for (const back of [...(away ?? [])]) back(hold);
}

const started = new WeakMap<Document, () => void>();

export const VoidTurbo = {
  /** Start listening. Returns a function that removes the listener. */
  start(target: Document = document): () => void {
    // Idempotent: a second start() on the same document (an app that starts it
    // in two entry points) shares the first listener.
    const running = started.get(target);
    if (running) return running;
    const onBeforeMorphElement = ((event: CustomEvent<{ newElement?: Element }>) => {
      const el = event.target as Morphable;
      const next = event.detail?.newElement;
      returnToasts(el.ownerDocument, 0);
      // Only if the element is really about to be morphed (another listener may cancel it).
      if (!next || event.defaultPrevented || !el.tagName?.startsWith('VOID-')) return;
      // The server sent exactly what it sent last time: the morph would change
      // nothing the server controls, so Turbo skips the element and its subtree.
      if (el.voidUnchanged?.(next)) {
        event.preventDefault();
        return;
      }
      el.voidBeforeMorph?.(next);
    }) as EventListener;

    // Before a page, a frame or a stream is drawn. A morph of the children of a frame names no element before it has
    // compared the first ones, which would be too late for a container among them.
    const onBeforeRender = (event: Event) => {
      const detail = (event as CustomEvent<{ render?: (...args: unknown[]) => unknown }>).detail;
      const render = detail?.render;
      if (!render) return;
      detail.render = (...args) => {
        returnToasts(target, 0);
        return render(...args);
      };
    };
    const renders = ['turbo:before-render', 'turbo:before-frame-render', 'turbo:before-stream-render'];
    for (const name of renders) target.addEventListener(name, onBeforeRender);
    // Turbo copies the page for its cache a task later: with the toasts in a modal, the copy would have them there for good.
    const onBeforeCache = () => returnToasts(target, 100);

    target.addEventListener('turbo:before-morph-element', onBeforeMorphElement);
    target.addEventListener('turbo:before-cache', onBeforeCache);
    const stop = () => {
      target.removeEventListener('turbo:before-morph-element', onBeforeMorphElement);
      target.removeEventListener('turbo:before-cache', onBeforeCache);
      for (const name of renders) target.removeEventListener(name, onBeforeRender);
      started.delete(target);
    };
    started.set(target, stop);
    return stop;
  },
};
