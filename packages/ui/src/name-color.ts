/**
 * The colour (1 to `count`) of a text, or null for a text with nothing in it.
 *
 * Never change this rule, nor the number and the order of the colours in the theme: everybody's colour would change,
 * and so would every tag's. It uses only the text, so that every browser and server gets the same: trim, Unicode NFC,
 * lower case without a language, then the 32-bit FNV-1a hash of the UTF-8 bytes, modulo `count`, plus 1. It is
 * written down on the docs pages of the avatar and the tag.
 */
export function colorOf(text: string, count: number): string | null {
  const key = text.trim().normalize('NFC').toLowerCase();
  if (!key) return null;
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(key)) hash = Math.imul(hash ^ byte, 0x01000193);
  return String(((hash >>> 0) % count) + 1);
}
