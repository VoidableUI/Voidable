import { PACKED } from './emoji-catalog.data.js';

export { EMOJI_VERSION } from './emoji-catalog.data.js';

/** The nine Unicode emoji groups, in Unicode order. */
export type EmojiCategory =
  | 'smileys'
  | 'people'
  | 'animals'
  | 'food'
  | 'travel'
  | 'activities'
  | 'objects'
  | 'symbols'
  | 'flags';

export interface EmojiEntry {
  emoji: string;
  label: string;
  /** One of the nine {@link EmojiCategory} groups for the built-in catalog; any string in a custom list. */
  category: EmojiCategory | (string & {});
  keywords?: string[];
  /**
   * Skin-tone support: absent when the emoji takes no tone, `'1'` when the tone modifier follows its first code
   * point, or a template holding U+1F3FB wherever the tone goes (multi-person sequences). See {@link applySkinTone}.
   */
  tones?: string;
  /** Address of an image the picker draws instead of the glyph. `emoji` stays the value of `void-select`. */
  src?: string;
  /** Address of a still image, used in place of an animated `src` under `prefers-reduced-motion: reduce`. */
  still?: string;
}

/** A picture an application adds to the picker with `custom`. */
export interface CustomEmojiEntry {
  /** Opaque, unique identity: what `void-select` returns and `quick` names. Independent of the label and the image. */
  value: string;
  /** Accessible name and tooltip, searched, and drawn when the image fails to load. Need not be unique. */
  label: string;
  /** Address of the image. */
  src: string;
  /** Address of a still image, used in place of an animated `src` under `prefers-reduced-motion: reduce`. */
  still?: string;
  /** More words the search finds the entry by. */
  keywords?: string[];
  /** The tab the entry is under, headed with this text; without one, the Custom tab. */
  category?: string;
}

export const EMOJI_CATEGORIES: readonly EmojiCategory[] = [
  'smileys',
  'people',
  'animals',
  'food',
  'travel',
  'activities',
  'objects',
  'symbols',
  'flags',
];

export { applySkinTone, EMOJI_SKIN_TONE_MODIFIERS, EMOJI_SKIN_TONES, type EmojiSkinTone } from './emoji-tones.js';

const LOCALE_KEY = Symbol.for('@voidable/ui:emoji-locales');

function localeRegistry(): Map<string, Record<string, string>> {
  const g = globalThis as unknown as Record<symbol, Map<string, Record<string, string>> | undefined>;
  return (g[LOCALE_KEY] ??= new Map());
}

const normalise = (tag: string): string => tag.trim().replace(/_/g, '-').toLowerCase();

/**
 * Registers localized labels for emojis (keyed by emoji character, e.g. `{ '👍': 'Pouce levé' }`).
 * Stored on `globalThis` so multiple copies or module-federated builds share one registry.
 */
export function registerEmojiLocale(locale: string, labels: Record<string, string>): void {
  const r = localeRegistry();
  const tag = normalise(locale);
  r.set(tag, { ...r.get(tag), ...labels });
}

/** Returns the localized label for an emoji entry under `locale`, falling back to its English `label`. */
export function emojiLabel(entry: EmojiEntry, locale: string): string {
  const r = localeRegistry();
  const norm = normalise(locale);
  const parts = norm.split('-').filter(Boolean);
  for (let i = parts.length; i > 0; i--) {
    const candidate = parts.slice(0, i).join('-');
    const found = r.get(candidate)?.[entry.emoji];
    if (found) return found;
  }
  return entry.label;
}

/** The complete Unicode emoji catalog (every fully-qualified emoji of the nine groups, without tone variants). */
export const EMOJI_CATALOG: readonly EmojiEntry[] = decode();

function decode(): EmojiEntry[] {
  const out: EmojiEntry[] = [];
  for (const category of EMOJI_CATEGORIES) {
    for (const record of PACKED[category]!.split('~')) {
      const [emoji, label, keywords, tones] = record.split('|') as [string, string, string?, string?];
      const entry: EmojiEntry = { emoji, label: label.charAt(0).toUpperCase() + label.slice(1), category };
      if (keywords) entry.keywords = keywords.split(',');
      if (tones) entry.tones = tones;
      out.push(entry);
    }
  }
  return out;
}
