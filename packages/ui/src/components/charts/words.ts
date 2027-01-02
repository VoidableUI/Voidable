import { html, type TemplateResult } from 'lit';

/** A value as the data has it: a number, or `null` where there is none. */
export type ChartValue = number | null;

/** How a page says its values are written: the properties every chart has for it. */
export interface ChartWords {
  formatValue: ((value: number) => string) | null;
  missingText: string;
}

/** What is written for a value that is missing, unless the page has words for it. */
export const DASH = '–';

/** Whether there is no value: nothing is drawn for it, where a zero has its place. */
export function isMissing(value: unknown): boolean {
  return !Number.isFinite(value);
}

/** A text worth showing, or null: an empty one would leave a value unread. */
export function word(text: unknown): string | null {
  return typeof text === 'string' && text.trim() !== '' ? text : null;
}

/**
 * The page's own words for a value, or null where the chart writes the number itself: the text beside it in the data,
 * else what `formatValue` makes of it. Without a value there is nothing to format: `missingText` says so.
 */
export function ownText(words: ChartWords, value: unknown, text: unknown): string | null {
  const given = word(text);
  if (given !== null) return given;
  if (isMissing(value)) return word(words.missingText);
  return words.formatValue ? word(words.formatValue(value as number)) : null;
}

/** What the page's words were made from, and the words: made once, not in every frame of an animation. */
export class OwnTexts<T> {
  private _key: unknown[] = [];
  private _texts: T | null = null;

  get(key: unknown[], make: () => T): T {
    if (this._texts === null || key.some((part, i) => part !== this._key[i])) {
      this._key = key;
      this._texts = make();
    }
    return this._texts;
  }
}

/** The page's words for every value of every series, as far as the longest one goes. */
export function seriesWords(words: ChartWords, series: ReadonlyArray<{ values: readonly ChartValue[]; texts?: ReadonlyArray<string | null | undefined> }>): Array<Array<string | null>> {
  const count = Math.max(0, ...series.map((s) => s.values.length));
  return series.map((s) => Array.from({ length: count }, (_, i) => ownText(words, s.values[i], s.texts?.[i])));
}

/** The labels of an axis: `labels`, or what the page's function makes of each tick. */
export function axisWords(format: ((tick: number) => string) | null, ticks: readonly number[], labels: string[]): string[] {
  return format ? ticks.map((tick, i) => drawn(word(format(tick)) ?? labels[i]!)) : labels;
}

const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/**
 * `text` for a drawing, which is laid out from the left in every page: words of a language written from the right keep
 * their own order inside it ("first strong isolate").
 */
export function drawn(text: string): string {
  return RIGHT_TO_LEFT.test(text) ? `\u2068${text}\u2069` : text;
}

/** The page's words in the text of the page, whose direction can be another than theirs; or `number`. */
export function written(own: string | null | undefined, number: string): TemplateResult | string {
  return own == null ? number : html`<bdi>${own}</bdi>`;
}
