/**
 * The bound on putting back an attribute a component manages, shared by the
 * host attributes (base.ts) and the attributes of parts (parts.ts). When
 * something else changes one every time it comes back (a page script, a second
 * component wired to the same element), it wins after REPAIR_LIMIT rounds
 * within REPAIR_WINDOW ms. Without the bound the two would write in turns in
 * microtasks forever and the page would never respond again.
 */
export const REPAIR_LIMIT = 10;
export const REPAIR_WINDOW = 1000;

/** Per attribute: [repairs in the window, start of the window]; Infinity once given up. */
export type Repairs = Map<string, [number, number]>;

/** Set by `@voidable/ui/dev` when it is loaded (an app imports it in development only). */
export const DEV_KEY = Symbol.for('voidable.dev');
export type DevHook = { report?: (warning: { kind: string; tag: string; subject: string; message: string; element?: Element }) => void };

/** Whether `name` was given up on: it is left as the other writer has it. */
export const gaveUp = (repairs: Repairs | null | undefined, name: string): boolean => repairs?.get(name)?.[0] === Infinity;

/** Counts one repair of `name` on `element`; false when it must not be made. Giving up is reported once through `@voidable/ui/dev`. */
export function mayRepair(repairs: Repairs, name: string, element: Element, message: () => string, subject = name): boolean {
  if (gaveUp(repairs, name)) return false;
  const now = Date.now();
  let entry = repairs.get(name);
  if (!entry || now - entry[1] > REPAIR_WINDOW) repairs.set(name, (entry = [0, now]));
  if (++entry[0] <= REPAIR_LIMIT) return true;
  entry[0] = Infinity;
  const dev = (globalThis as Record<symbol, unknown>)[DEV_KEY] as DevHook | undefined;
  dev?.report?.({ kind: 'attribute-fight', tag: element.localName, subject, message: `<${element.localName}> ${subject}: ${message()}`, element });
  return false;
}
