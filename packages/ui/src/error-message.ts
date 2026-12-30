import { uid } from './keyboard.js';

/** The id of the `error` message one `tag` renders, such as `void-input-error-3`. */
export const errorId = (tag: string): string => uid(`${tag}-error`);

/**
 * Describes `control` by the `error` message its component renders with the id `id` (while `shown`), next to
 * whatever else describes it: the attribute is also the author's, a `void-field`'s and a tooltip's, so only our own
 * token is added and taken off. Call it after every render: a control that was rendered again has no token yet.
 */
export function describeByError(control: Element | null, id: string, shown: boolean): void {
  if (control) rewrite(control, (tokens) => [...tokens.filter(t => t !== id), ...(shown ? [id] : [])]);
}

/** A copy of a rendered host brings the author's control with the token of the original's message: takes that off. */
export function dropCopiedError(control: Element, id: string): void {
  const prefix = id.slice(0, id.lastIndexOf('-') + 1);
  rewrite(control, (tokens) => tokens.filter(t => t === id || !t.startsWith(prefix) || !/^\d+$/.test(t.slice(prefix.length))));
}

function rewrite(control: Element, change: (tokens: string[]) => string[]): void {
  const before = (control.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  const after = change(before);
  if (after.length === before.length && after.every(t => before.includes(t))) return;
  if (after.length) control.setAttribute('aria-describedby', after.join(' '));
  else control.removeAttribute('aria-describedby');
}
