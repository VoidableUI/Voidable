/**
 * The number in a custom property of a computed style, without its unit. Zero is a value like any other;
 * the fallback is for a property that is empty or does not start with a number.
 */
export function numberToken(style: CSSStyleDeclaration, name: string, fallback: number): number {
  const n = parseFloat(style.getPropertyValue(name));
  return Number.isFinite(n) ? n : fallback;
}

const TIME = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(ms|s)?$/i;

/**
 * The time in a custom property of a computed style, in milliseconds: `700ms`, `.7s` (a CSS minifier writes one for
 * the other) or a plain number of milliseconds. The fallback is for a property that is empty or holds no such time.
 */
export function durationToken(style: CSSStyleDeclaration, name: string, fallback: number): number {
  const [, number, unit] = TIME.exec(style.getPropertyValue(name).trim()) ?? [];
  if (number === undefined) return fallback;
  return unit?.toLowerCase() === 's' ? Number(number) * 1000 : Number(number);
}
