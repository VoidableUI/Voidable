/** What may be reached with Tab, before it is asked whether it can be now. */
export const TABBABLE =
  'a[href], area[href], button, input, select, textarea, iframe, summary, audio[controls], video[controls], [contenteditable]:not([contenteditable="false"]), [tabindex]';

/** Whether the element can receive focus by Tab right now. */
export function isTabbable(el: Element): el is HTMLElement {
  const h = el as HTMLElement;
  if (typeof h.focus !== 'function' || h.tabIndex < 0) return false;
  if ((h as HTMLButtonElement).disabled) return false;
  if (h.closest('[inert]')) return false;
  if (h.localName === 'input' && (h as HTMLInputElement).type === 'hidden') return false;
  return isRendered(h);
}

/** Whether the element is shown: not in anything hidden. */
export function isRendered(el: Element): boolean {
  if (el.closest('[hidden]')) return false;
  const check = (el as Element & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
  if (typeof check === 'function') return check.call(el, { visibilityProperty: true });
  return true;
}

/** Tabbable elements inside `root`, in document order. */
export function tabbables(root: Element): HTMLElement[] {
  return Array.from(root.querySelectorAll(TABBABLE)).filter(isTabbable);
}
