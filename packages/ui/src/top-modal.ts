/** Where the open overlays of a document are kept (`OverlayRegistry` in `overlay.ts`). In a file of its own, so that reading it does not load the overlay code. */
export const REGISTRY_KEY = Symbol.for('@voidable/ui:overlays');

interface OpenOverlays {
  stack: readonly { kind: string; host: HTMLElement; surfaceElement: HTMLElement | null }[];
}

/** A modal that is open: the element the author wrote, and the native `<dialog>` that makes the rest of the page inert. */
export interface OpenModal {
  host: HTMLElement;
  dialog: HTMLElement;
}

/**
 * The modal on top, the only part of the page that is not inert, or `null` when none is open. It is the innermost one
 * that holds focus; with focus on nothing, the void dialog or drawer opened last, else the last native `<dialog>`.
 */
export function topModal(doc: Document): OpenModal | null {
  const open: OpenModal[] = [];
  try {
    for (const dialog of doc.querySelectorAll<HTMLElement>('dialog:modal')) open.push({ host: dialog, dialog });
  } catch {
    // No :modal in this engine.
  }
  const overlays = (doc as unknown as Record<symbol, OpenOverlays | undefined>)[REGISTRY_KEY];
  for (const { kind, host, surfaceElement } of overlays?.stack ?? []) {
    if (kind === 'modal' && surfaceElement) open.push({ host, dialog: surfaceElement });
  }
  const holding = open.filter(m => m.host.contains(doc.activeElement));
  const innermost = holding.find(m => !holding.some(o => o !== m && m.host.contains(o.host)));
  return innermost ?? open[open.length - 1] ?? null;
}
