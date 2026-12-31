/**
 * Whether an element shows a word, as opposed to an icon, a count or a symbol.
 *
 * A word is two cased letters in a row (with their combining marks), or one letter of a script without case, such as
 * a Han character. Digits, punctuation, symbols and emoji are not words, and neither is one letter used as a glyph.
 * `ª` and `º` are letters without case to Unicode, but Latin ones.
 */
const WORD = /\p{LC}\p{M}*\p{LC}|(?!\p{Script=Latin})\p{Lo}/u;

/** Elements that are an icon, whatever text they hold (a `<title>`, the ligature of an icon font). */
const ICONS = new Set(['svg', 'i']);

/** The elements in `root`, itself included, that hold a word directly, shown or not. Reads no style. */
export function wordHolders(root: Element): Element[] {
  const out: Element[] = [];
  const visit = (el: Element): void => {
    let run = '';
    let found = false;
    for (const node of el.childNodes) {
      // Text that a framework split in two is one run; a comment between the halves does not end it.
      if (node instanceof Text) run += node.data;
      else if (node instanceof Element) {
        found ||= WORD.test(run);
        run = '';
        if (!ICONS.has(node.localName)) visit(node);
      }
    }
    if (found || WORD.test(run)) out.push(el);
  };
  visit(root);
  return out;
}

/**
 * Whether `el` is left out of what `root` shows: it, or an element between them, is `display: none` or visually hidden
 * (clipped, or cut to a pixel). Text that is only invisible or transparent counts as shown: it keeps its room, which is
 * how a label steps aside for a spinner. Whether `root` itself is shown does not matter. Reads computed style.
 */
export function isLeftOut(el: Element, root: Element): boolean {
  for (let n: Element | null = el; n && n !== root; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.display === 'none') return true;
    if (s.position !== 'absolute' && s.position !== 'fixed') continue;
    if (/^rect\((0px|1px)(,? \1){3}\)$/.test(s.clip) || /^inset\((50|100)%\)$/.test(s.clipPath)) return true;
    if (/hidden|clip/.test(s.overflow) && (parseFloat(s.width) <= 1 || parseFloat(s.height) <= 1)) return true;
  }
  return false;
}
