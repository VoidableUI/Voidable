/**
 * On the document, while an element is away from its place (toasts that are in an open modal, `modal-guest.ts`):
 * functions that bring each one back before something compares the page with the server's markup or copies it. They go
 * into the modal again on a later microtask, or after `hold` ms. Called without `hold`, in the middle of a morph, they
 * leave a comment beside the element until then; an adapter that knows the morph has not begun passes 0. The adapters call them too, so the key is a
 * registered symbol. In a file of its own, so that the base class does not load the rest.
 */
export const MORPH_KEY = Symbol.for('@voidable/ui:before-morph');
export type MorphDocument = Document & { [MORPH_KEY]?: Set<(hold?: number) => void> };

/** Brings every such element back to its place, before a morph. */
export function beforeMorph(doc: Document): void {
  const away = (doc as MorphDocument)[MORPH_KEY];
  if (away?.size) for (const back of [...away]) back();
}
