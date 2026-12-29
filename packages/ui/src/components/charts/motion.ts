/**
 * The number in a custom property of a computed style, without its unit. Zero is a value like any other;
 * the fallback is for a property that is empty or does not start with a number.
 */
export function numberToken(style: CSSStyleDeclaration, name: string, fallback: number): number {
  const n = parseFloat(style.getPropertyValue(name));
  return Number.isFinite(n) ? n : fallback;
}
