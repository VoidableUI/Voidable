import { nothing } from 'lit';

/**
 * `'' | 'on' | 'off'`, or the booleans of the native property. It has to be `any`: the DOM types
 * `HTMLElement.autocorrect` as a boolean, which a property that holds a string cannot override.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Autocorrect = any;

/**
 * What a text control writes as `autocorrect` on its native field. The native property is a boolean and the
 * attribute is `on` / `off`, so both are taken: a framework that sets properties passes on whichever the
 * application wrote. Unset leaves the attribute out, and the field follows its form or the browser.
 */
export function nativeAutocorrect(value: unknown): unknown {
  if (value === false) return 'off';
  if (value === true) return 'on';
  return value || nothing;
}
