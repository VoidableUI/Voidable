// Skin tones of the emoji catalog. Shared by the lazily loaded catalog (`@voidable/ui/emoji-data`) and the picker,
// so the picker can apply a tone without loading the catalog.

/** A Fitzpatrick skin tone, or `default` for the unmodified (yellow) emoji. */
export type EmojiSkinTone = 'default' | 'light' | 'medium-light' | 'medium' | 'medium-dark' | 'dark';

export const EMOJI_SKIN_TONES: readonly EmojiSkinTone[] = [
  'default',
  'light',
  'medium-light',
  'medium',
  'medium-dark',
  'dark',
];

/** The modifier character of each tone (U+1F3FB–U+1F3FF); empty for `default`. */
export const EMOJI_SKIN_TONE_MODIFIERS: Readonly<Record<EmojiSkinTone, string>> = {
  default: '',
  light: '\u{1F3FB}',
  'medium-light': '\u{1F3FC}',
  medium: '\u{1F3FD}',
  'medium-dark': '\u{1F3FE}',
  dark: '\u{1F3FF}',
};

/**
 * The emoji of `entry` in skin tone `tone`: a fully-qualified Unicode sequence for every entry of the built-in
 * catalog that supports tones, and `entry.emoji` unchanged for `default`, an unknown tone or an emoji without tones.
 */
export function applySkinTone(entry: { emoji: string; tones?: string }, tone: EmojiSkinTone | string): string {
  const mod = EMOJI_SKIN_TONE_MODIFIERS[tone as EmojiSkinTone];
  if (!mod || !entry.tones) return entry.emoji;
  if (entry.tones !== '1') return entry.tones.split('\u{1F3FB}').join(mod);
  const first = String.fromCodePoint(entry.emoji.codePointAt(0)!);
  return first + mod + entry.emoji.slice(first.length).replace(/^\uFE0F/, '');
}
