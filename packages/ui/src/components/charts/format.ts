import { chartLocale, tableNumbers } from './data.js';

/** Most decimals `toFixed` accepts. */
const MAX_DECIMALS = 100;

/** From 1000 on (either side of zero) a chart prints thousands: one decimal below 10,000, none from there. */
function thousands(v: number): string {
  return `${(v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1)}k`;
}

/** `v` with exactly `decimals` decimals, in thousands if it reads as 1000 or more, and never as "-0". */
function fixed(v: number, decimals: number): string {
  const text = v.toFixed(decimals);
  const read = Number(text);
  if (Math.abs(read) >= 1000) return thousands(v);
  return read === 0 ? text.replace('-', '') : text;
}

/** Without the zeros that end its decimals: "1.50" is "1.5", "1.0k" is "1k". */
const trimZeros = (text: string): string => (text.includes('.') ? text.replace(/\.?0+(k?)$/, '$1') : text);

/** The decimals a value is printed with: at most two, or those of two significant digits below 0.01. */
function valueDecimals(v: number): number {
  const size = Math.abs(v);
  if (size === 0 || size >= 1000) return 0;
  // The exponent after rounding to two digits: 0.00999 is 0.010, not 0.0100.
  const most = size < 0.01 ? Math.min(MAX_DECIMALS, 1 - Number(size.toExponential(1).split('e')[1])) : 2;
  return trimZeros(size.toFixed(most)).split('.')[1]?.length ?? 0;
}

/**
 * A chart's value as text (tooltip, printed values, total): as it is in the data, to at most two decimals and
 * without trailing zeros; below 0.01 with two significant digits, so that it never reads as 0; from 1000 on in
 * thousands ("2.2k", "12k"). While a value is animated, `final` is the one it ends at: its decimals are used
 * all the way, so that they do not come and go.
 */
export function formatValue(v: number, final = v): string {
  return fixed(v, valueDecimals(final));
}

/**
 * The labels of an axis whose ticks are evenly spaced: with the decimals the step needs (no label is rounded
 * away from its position, and no two are the same), without trailing zeros, and from 1000 on in thousands
 * ("1k", "1.5k").
 */
export function formatTicks(ticks: readonly number[]): string[] {
  const step = ticks.length > 1 ? Math.abs(ticks[1]! - ticks[0]!) : Math.abs(ticks[0] ?? 0);
  let decimals = 0;
  // The ticks are sums of the step, so they carry a floating-point error: near enough is exact.
  while (decimals < MAX_DECIMALS && Math.abs(Number(step.toFixed(decimals)) - step) > step * 1e-6) decimals++;
  return ticks.map((tick) => trimZeros(fixed(tick, decimals)));
}

/**
 * Writes values in full with their `unit`, the way the language of `el` does: "1,640 GB", "64%". A currency sign goes
 * where that language has it ("$1,640", "1.640 $"), and an amount with cents has two decimals.
 */
export function unitNumber(el: Element, unit: string): (v: number) => string {
  const { number } = tableNumbers(el);
  const text = unit.trim();
  if (text === '') return number;
  const usable = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (/^\p{L}{0,3}\p{Sc}$/u.test(text)) {
    const make = (digits: number) =>
      new Intl.NumberFormat(chartLocale(el), { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits });
    return (v) => usable(v)
      ? make(Number(v.toFixed(2)) % 1 === 0 ? 0 : 2).formatToParts(v).map((p) => (p.type === 'currency' ? text : p.value)).join('')
      : number(v);
  }
  const space = /^[%‰°′″]/.test(text) ? '' : '\u00a0';
  return (v) => (usable(v) ? `${number(v)}${space}${text}` : number(v));
}
