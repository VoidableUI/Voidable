/** A value as the data has it: a number, or `null` where there is none. */
export type ChartValue = number | null;

/** What is written for a value that is missing. */
export const DASH = '–';

/** Whether there is no value: nothing is drawn for it, where a zero has its place. */
export function isMissing(value: unknown): boolean {
  return !Number.isFinite(value);
}
