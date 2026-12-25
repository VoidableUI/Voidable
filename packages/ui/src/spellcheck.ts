/**
 * `boolean`, or the words of the attribute. It has to be `any`: the DOM types `HTMLElement.spellcheck` as a
 * boolean, which a property that also takes a string cannot override.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Spellcheck = any;

/**
 * Sets `spellcheck` on a text control as a property. The native property is a boolean, for which the string
 * `"false"` is true, and a framework that sets properties passes on whichever the application wrote. So the
 * value goes to the host's attribute in its own words, and null or undefined removes it.
 */
export function writeSpellcheck(host: HTMLElement, value: unknown): void {
  if (value === null || value === undefined) host.removeAttribute('spellcheck');
  else host.setAttribute('spellcheck', String(value));
}
