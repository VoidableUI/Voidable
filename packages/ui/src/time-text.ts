/**
 * A time of day as text: how a locale writes it with a 12 or a 24 hour clock, and what people type for it. Minutes
 * after midnight inside; `HH:MM` in 24 hours is what goes in and out of a component.
 */

export type HourCycle = 'h12' | 'h23';

const DAY = 24 * 60;

/**
 * Minutes after midnight for `HH:MM`, or null. The seconds of a `HH:MM:SS`, which a server's time column often
 * writes, are left out.
 */
export function minutesOf(time: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/.exec(time);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** `HH:MM` in 24 hours for minutes after midnight. */
export function timeOf(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Every `step` minutes from midnight, without what is before `min` or after `max`. */
export function timesOfDay(step: number, min: number | null, max: number | null): number[] {
  const every = Number.isFinite(step) && step >= 1 ? Math.trunc(step) : 30;
  const out: number[] = [];
  for (let t = 0; t < DAY; t += every) if (t >= (min ?? 0) && t <= (max ?? DAY)) out.push(t);
  return out;
}

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat(locale, options);
  } catch {
    return new Intl.DateTimeFormat('en-US', options);
  }
}

/** A word as it is compared: without dots, spaces and the marks that only set a direction (`p. m.` is `pm`). */
const bare = (word: string): string => word.normalize('NFKC').toLowerCase().replace(/[\s.\u200e\u200f\u061c]/g, '');

/** Writes and reads times the way of one locale and one clock. */
export class TimeText {
  readonly cycle: HourCycle;
  readonly #format: Intl.DateTimeFormat;
  /** The words of the locale for the part of the day, each with the hours it is said for. */
  #periods: Map<string, number[]> | null = null;
  /** What the locale writes around the numbers, such as the `h` of `20 h 45`. */
  #around = new Set<string>(['h']);
  /** The digits of the locale, where they are not 0 to 9. */
  #digits = new Map<string, string>();

  /** `asked` is the clock to use; without it the locale decides. */
  constructor(readonly locale: string, readonly asked: HourCycle | null = null) {
    const shape: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' };
    this.cycle = asked ?? (/^h1[12]$/.test(formatter(locale, shape).resolvedOptions().hourCycle ?? '') ? 'h12' : 'h23');
    // `timeStyle` for the 24 hour clock: with `hour: 'numeric'` engines disagree on the first zero of `08:45`. The
    // 12 hour clock would get one from it (`08:45 PM`) in locales that write 24 hours.
    this.#format = formatter(locale, this.cycle === 'h23' ? { timeStyle: 'short', timeZone: 'UTC', hourCycle: 'h23' } : { ...shape, hourCycle: 'h12' });
  }

  /** The time as the locale writes it: `8:45 PM`, `20:45`. */
  show(minutes: number): string {
    // Engines differ in which space they put before AM and PM.
    return this.#format.format(minutes * 60_000).replace(/[\u00a0\u202f]/g, ' ');
  }

  #learn(): Map<string, number[]> {
    if (this.#periods) return this.#periods;
    const periods = new Map<string, number[]>();
    const twelve = formatter(this.locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC', hourCycle: 'h12' });
    for (let hour = 0; hour < 24; hour++) {
      for (const f of [twelve, this.#format]) {
        for (const { type, value } of f.formatToParts(hour * 3_600_000)) {
          if (type === 'literal') for (const word of value.split(/\s+/)) if (/\p{L}/u.test(word)) this.#around.add(bare(word));
          if (type !== 'dayPeriod') continue;
          const word = bare(value);
          const hours = periods.get(word) ?? [];
          if (!hours.includes(hour)) hours.push(hour);
          periods.set(word, hours);
        }
      }
    }
    const morning = Array.from({ length: 12 }, (_, i) => i);
    for (const word of ['a', 'am']) if (!periods.has(word)) periods.set(word, morning);
    for (const word of ['p', 'pm']) if (!periods.has(word)) periods.set(word, morning.map(h => h + 12));
    const digits = new Intl.NumberFormat(this.#format.resolvedOptions().locale, {
      useGrouping: false, numberingSystem: this.#format.resolvedOptions().numberingSystem,
    } as Intl.NumberFormatOptions);
    for (let d = 0; d < 10; d++) this.#digits.set(digits.format(d), String(d));
    return (this.#periods = periods);
  }

  /**
   * Minutes after midnight for what somebody typed, or null when it is not a time. `8:45`, `8.45`, `845`, `8`,
   * `8:45 pm`, `8p` and `20:45` are read with either clock, and so is everything `show` writes. Without a word
   * for the part of the day the hour is taken as written: `8:45` is the morning.
   */
  read(text: string): number | null {
    const periods = this.#learn();
    const plain = Array.from(text.normalize('NFKC').toLowerCase(), c => this.#digits.get(c) ?? c).join('');
    // The numbers, and what stands before and after them.
    const m = /^(\D*)(\d{1,2})(?:(\s*[:.]\s*|\s*\p{L}+\.?\s*|\s*)(\d{2}))?(\D*)$/u.exec(plain.trim());
    if (!m) return null;
    // Without the words that belong to the way the locale writes a time, only one for the part of the day may be left.
    const left = (part: string): string => part.split(/\s+/).map(bare).filter(w => !this.#around.has(w)).join('');
    if (left(m[3] ?? '').replace(':', '')) return null;
    const word = left(m[1]!) + left(m[5]!);
    const typed = Number(m[2]);
    const minute = Number(m[4] ?? 0);
    if (minute > 59) return null;
    if (!word) return typed < 24 ? typed * 60 + minute : null;
    // `8 pm` is the hour of the afternoon that a 12 hour clock shows as 8; `20:45 pm` says the same thing twice.
    const hour = periods.get(word)?.find(h => (typed > 12 ? h === typed : h % 12 === typed % 12));
    return hour === undefined ? null : hour * 60 + minute;
  }
}
