import { EDGE, LABEL_GAP } from './axis.js';

/** The fewest letters of a name worth drawing before an ellipsis. */
const FEWEST = 3;

const WORD = /[\p{L}\p{M}]+/gu;
const NUMBER = /\d+/g;

const DAY = '(?:0?[1-9]|[12]\\d|3[01])';
const MONTH = '(?:0?[1-9]|1[0-2])';
const YEAR = '[12]\\d{3}';
/** Two digits, as in "05": a version or a decimal seldom has them in every place. */
const TWO = '(?:0[1-9]|[12]\\d|3[01])';
/** Dates written in numbers. Not "1.2.3" or "10.0.0.1", nor "1/2", which can be a fraction. */
const DATE = new RegExp(`(?<![\\d.])(?:${[
  `${YEAR}([-/.]) ?${MONTH}\\1 ?${DAY}\\.?`, `${YEAR}[-/]${MONTH}`, `${DAY}([-/.]) ?${DAY}\\2 ?${YEAR}`, `${DAY}/${DAY}/\\d\\d`, `${TWO}([-.])${TWO}\\3\\d\\d`,
  `\\d\\d\\. ${MONTH}\\. ${DAY}\\.`, `${TWO}/${TWO}`, `${DAY}\\. ?${MONTH}\\.`,
].join('|')})(?![\\d/]|[.-]\\d)`, 'g');
const TIME = /(?:(?<=\d)t|(?<![\d:]))(?:[01]?\d|2[0-4]):[0-5]\d(?::[0-5]\d(?:[.,]\d+)?)?(?: ?(?:z|utc|gmt)(?!\p{L}))?(?:[+-]\d\d:?\d\d)?(?![\d:])/gu;

interface DateWords {
  /** Months, weekdays, and what is written between them. */
  words: ReadonlySet<string>;
  /** The weekdays alone: some are one letter, as no other word of a date that says something is. */
  days: ReadonlySet<string>;
  /** "AM", "PM". */
  halves: RegExp;
  /** What is written beside the hour, as "Uhr". */
  hours: ReadonlySet<string>;
}
/** For each language asked for, as all its charts share them. */
const dateWords = new Map<string, DateWords>();

/** The words `locale` writes in dates and times. */
function wordsOfDates(locale: string): DateWords {
  let known = dateWords.get(locale);
  if (!known) {
    const words = new Set<string>();
    const halves = new Set<string>();
    const days = new Set<string>();
    const hours = new Set<string>();
    const formats: Intl.DateTimeFormatOptions[] = [
      { month: 'long' }, { month: 'short' }, { weekday: 'long' }, { weekday: 'short' }, { hour: 'numeric', hour12: true },
      { dateStyle: 'full' }, { weekday: 'short', day: 'numeric' }, { month: 'short', day: 'numeric', year: 'numeric' },
    ];
    for (const options of formats) {
      let format: Intl.DateTimeFormat;
      try {
        format = new Intl.DateTimeFormat(locale, options);
      } catch {
        break;
      }
      // Twelve days, 31 apart, are in twelve months and on all weekdays; two hours apart, before and after noon.
      for (let i = 0; i < 12; i++) {
        const parts = format.formatToParts(new Date(2024, 0, 1 + i * 31, i * 2));
        // Not part by part: some languages write a word and the next as one.
        const text = parts.map(({ type, value }) => (type === 'dayPeriod' ? ' ' : value)).join('');
        for (const word of plain(text).match(WORD) ?? []) {
          words.add(word);
          if (options.hour) hours.add(word);
        }
        for (const { type, value } of parts) {
          if (type === 'dayPeriod') halves.add(plain(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
          if (type === 'weekday') days.add(plain(value));
        }
      }
    }
    known = { words, days, hours, halves: new RegExp(`(?<!\\p{L})(?:${[...halves].join('|') || '(?!)'})(?!\\p{L})`, 'gu') };
    dateWords.set(locale, known);
  }
  return known;
}

/** `text` in small letters, with European digits for both sets of Arabic ones, plain spaces and no marks for direction. */
function plain(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/[\u200e\u200f\u061c]/g, '').replace(/\s+/g, ' ').trim()
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 15));
}

/** Whether `text` is a date or a time: in numbers, or in no other words than those of `known`. */
function isDate(text: string, known: readonly DateWords[]): boolean {
  let rest = text.replace(TIME, ' ').replace(DATE, ' ');
  const inNumbers = rest !== text;
  const withoutHalf = /\d/.test(text) ? known.reduce((left, { halves }) => left.replace(halves, ' '), rest) : rest;
  const inHalves = withoutHalf !== rest;
  rest = withoutHalf;
  const words = rest.match(WORD) ?? [];
  // A short form is the start of a word: "Sept", "Tues", "Mo".
  const isKnown = (word: string) => known.some(({ words: all }) => all.has(word) || (word.length > 1 && [...all].some((whole) => whole.startsWith(word))));
  if (words.length > 0) return words.every(isKnown) && words.some((word) => word.length > 1 || !/[a-z]/.test(word) || known.some(({ days }) => days.has(word)));
  return inHalves || (inNumbers && !/\d/.test(rest));
}

/** Whether numbers go up in one step, as those of weeks do, also where they start again ("W51", "W52", "W1"). */
function evenSteps(numbers: readonly number[]): boolean {
  const steps = numbers.slice(1).map((n, i) => n - numbers[i]!);
  const step = steps.find((s) => s > 0) ?? 0;
  const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
  return steps.every((s, i) => s === 0 || same(s, step) || (s < 0 && [0, 1, step].includes(numbers[i + 1]!)));
}

/** Whether every text is the same but for numbers that go up, or down, evenly. Two are too few to tell. */
function countsEvenly(texts: readonly string[]): boolean {
  // "1.2.3" and "10.0.0.1" do not count anything.
  if (texts.length < 3 || new Set(texts).size < 2 || texts.some((text) => /\d(?:\.\d+){2}/.test(text))) return false;
  const whole = texts.map((text) => Number(text.replace('\u2212', '-').replace(/(?<=\d)[, ](?=\d{3}(?!\d))/g, '')));
  const rows = whole.every(Number.isFinite) ? whole.map((n) => [n])
    : new Set(texts.map((text) => text.replace(NUMBER, '#'))).size === 1 ? texts.map((text) => (text.match(NUMBER) ?? []).map(Number))
    : [];
  const rising = (all: number[][]) => all[0]!.every((_, at) => evenSteps(all.map((row) => row[at]!)));
  return !!rows[0]?.length && (rising(rows) || rising([...rows].reverse()));
}

/** Whether the texts are ranges of numbers, each of which starts where the one before ends: "18-24", "25-34". */
function joinsRanges(texts: readonly string[]): boolean {
  const ranges = texts.map((text) => /^(\d+(?:\.\d+)?) ?[-\u2013] ?(\d+(?:\.\d+)?)$/.exec(text)?.slice(1).map(Number));
  return ranges.length > 1 && ranges.every((range, i) => range && range[0]! < range[1]! && (i === 0 || [0, 1].includes(range[0]! - (ranges[i - 1]?.[1] ?? NaN))));
}

/**
 * Whether a reader can tell a label left out from those beside it. All labels are then dates or times (in `locale` or
 * in English), also with gaps; or one text with numbers that go up evenly ("Week 1", "Week 2", "Week 3"; "10", "20",
 * "30"); or ranges that join. Everything else is names: "SVB1", "TOS1"; "404", "500", "503"; "Mon", "Tue", "Total".
 */
export function isSequence(labels: readonly string[], locale: string): boolean {
  const texts = labels.map(plain).filter((text) => text !== '');
  if (texts.length === 0) return false;
  if (countsEvenly(texts) || joinsRanges(texts)) return true;
  const known = [...new Set([locale, 'en'])].map(wordsOfDates);
  return texts.every((text) => isDate(text, known));
}

/**
 * Whether the labels of a sequence are counted from the last one: days, months and weekdays, the last of which is the
 * one a reader looks for. Times of day and numbers start at the first.
 */
export function countsFromLast(labels: readonly string[], locale: string): boolean {
  const texts = labels.map(plain).filter((text) => text !== '');
  const known = [...new Set([locale, 'en'])].map(wordsOfDates);
  const isTime = (text: string) => {
    const rest = known.reduce((left, { halves }) => left.replace(halves, ' '), text.replace(TIME, ' '));
    return !/\d{3}|\d\D+\d/.test(rest) && (rest.match(WORD) ?? []).every((word) => known.some(({ hours }) => hours.has(word)));
  };
  return texts.every((text) => isDate(text, known)) && !texts.every(isTime);
}

/** The characters a reader sees in `text`: a letter keeps its accents and marks. */
function characters(text: string): string[] {
  return typeof Intl.Segmenter === 'function' ? Array.from(new Intl.Segmenter().segment(text), (s) => s.segment) : Array.from(text);
}

const RTL_END = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc][^\p{L}]*$/u;

/** The first `count` characters and an ellipsis, which a mark keeps on the left of a text that runs to the left. */
function cut(all: readonly string[], count: number): string {
  const text = all.slice(0, count).join('').trimEnd();
  return `${text}…${RTL_END.test(text) ? '\u200f' : ''}`;
}

/**
 * The lines each name is drawn in, centred on `centres` in a drawing `width` wide, so that none touches the next: one,
 * or up to `most` broken at spaces, and an ellipsis where a line is still too long. A name between short ones
 * takes the room they leave. An empty label has no lines. Null where there is no room for a few letters of each.
 * `widths` are those of the whole names, and `measure` gives those of other texts.
 */
export function fitNames(
  names: readonly string[],
  centres: readonly number[],
  widths: readonly number[],
  width: number,
  most: number,
  measure: (texts: readonly string[]) => readonly number[],
): string[][] | null {
  const shown = names.flatMap((name, i) => (name.trim() === '' ? [] : [i]));
  // From the centre of each name to that of the ones beside it.
  const before = shown.map((i, k) => (k === 0 ? Infinity : centres[i]! - centres[shown[k - 1]!]!));
  const after = shown.map((_, k) => before[k + 1] ?? Infinity);
  const inside = shown.map((i) => 2 * (Math.min(centres[i]!, width - centres[i]!) - EDGE));
  const least = shown.map((_, k) => Math.min(inside[k]!, Math.min(before[k]!, after[k]!) - LABEL_GAP));

  // Every way to break a name that is too long for one line, and how wide the lines are.
  const breaks = shown.map((i, k) => {
    const words = names[i]!.trim().split(/[ \t\n]+/);
    return most < 2 || widths[i]! <= least[k]! ? [] : words.slice(1).map((_, n) => [words.slice(0, n + 1).join(' '), words.slice(n + 1).join(' ')] as const);
  });
  const parts = [...new Set(breaks.flat(2))];
  const sizes = new Map(measure(parts).map((size, n) => [parts[n]!, size]));
  const wider = (pair: readonly [string, string]) => Math.max(sizes.get(pair[0])!, sizes.get(pair[1])!);
  const best = breaks.map((pairs) => pairs.reduce<readonly [string, string] | null>((a, b) => (a && wider(a) <= wider(b) ? a : b), null));

  const needs = shown.map((i, k) => (best[k] ? wider(best[k]!) : widths[i]!));
  const rooms = needs.map((need, k) => Math.min(need, least[k]!));
  rooms.forEach((_, k) => {
    const beside = (distance: number, other = 0) => 2 * (distance - LABEL_GAP) - other;
    rooms[k] = Math.min(needs[k]!, inside[k]!, beside(before[k]!, rooms[k - 1]), beside(after[k]!, rooms[k + 1]));
  });

  // The texts as they are drawn in their rooms: whole, or as much as fits with an ellipsis. Null for one with no room for a few letters.
  const shorten = (texts: ReadonlyArray<{ text: string; size: number; room: number }>): Array<string | null> => {
    const cuts = texts.map(({ text, size, room }) => {
      if (size <= room) return [];
      const all = characters(text);
      // Letters differ in width, and joined ones change where they are cut: up to twice as many as the average says.
      const most = Math.min(all.length - 1, Math.ceil((2 * all.length * room) / size));
      return Array.from({ length: Math.max(0, most - FEWEST + 1) }, (_, n) => cut(all, n + FEWEST));
    });
    const cutSizes = measure(cuts.flat());
    let from = 0;
    return texts.map(({ text, size, room }, n) => {
      const last = cutSizes.slice(from, (from += cuts[n]!.length)).map((cutSize) => cutSize <= room).lastIndexOf(true);
      return size <= room ? text : (cuts[n]![last] ?? null);
    });
  };

  const whole = shown.flatMap((i, k) => {
    const room = rooms[k]!;
    // Where no break is enough, the first line takes the words it has room for.
    const pair = !best[k] || needs[k]! <= room ? best[k] : [...breaks[k]!].reverse().find(([first]) => sizes.get(first)! <= room) ?? breaks[k]![0];
    return pair ? pair.map((text) => ({ i, text, size: sizes.get(text)!, room })) : [{ i, text: names[i]!.trim(), size: widths[i]!, room }];
  });
  const texts = shorten(whole);
  if (texts.includes(null)) return null;
  const out: string[][] = names.map(() => []);
  const two: Broken[] = [];
  whole.forEach(({ i, text, room }, n) => {
    if (out[i]!.push(texts[n]!) === 2) two.push({ i, words: text.split(/[ \t\n]+/), room });
  });
  return tellApart(out, two, (words) => {
    const wordSizes = measure(words.map(({ text }) => text));
    return shorten(words.map((word, n) => ({ ...word, size: wordSizes[n]! })));
  });
}

/** A name in two lines: its place, the words of the second line, and its room. */
interface Broken { i: number; words: string[]; room: number }

/**
 * `lines`, where names that differ but look the same once shortened show another word in the second line: the last, or
 * where they all end in the same one, the first in which they differ. Names that differ in the first line alone stay.
 */
function tellApart(lines: string[][], two: readonly Broken[], shorten: (words: Array<{ text: string; room: number }>) => Array<string | null>): string[][] {
  const alike = (all: string[][]) => {
    const groups = new Map<string, Broken[]>();
    for (const name of two) {
      const look = all[name.i]!.join('\n');
      groups.set(look, [...(groups.get(look) ?? []), name]);
    }
    return groups;
  };
  let groups = alike(lines);
  let best = lines;
  let most = groups.size;
  let now = lines;
  // The new word can be that of another name again: a second and a third round tell most of those apart.
  for (let round = 0; round < 3 && groups.size < two.length; round++) {
    const changes = [...groups.values()].flatMap((group) => {
      const differ = (at: number) => new Set(group.map(({ words }) => words.at(at))).size > 1;
      const at = differ(-1) ? -1 : group[0]!.words.findIndex((_, n) => differ(n));
      return differ(at) ? group.map(({ i, words, room }) => ({ i, room, text: words.at(at) ?? words.at(-1)! })) : [];
    });
    if (changes.length === 0) break;
    const texts = shorten(changes);
    now = [...now];
    changes.forEach(({ i }, n) => (now[i] = [now[i]![0]!, texts[n] ?? now[i]![1]!]));
    groups = alike(now);
    if (groups.size >= most) [best, most] = [now, groups.size];
  }
  return best;
}
