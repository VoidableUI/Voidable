/**
 * Terminal output as text with styles, for the log view. SGR sequences (`ESC [ … m`) become a small set of named
 * inks the theme colours with its tokens; every other escape sequence and control character is dropped. The
 * result is plain strings and names from a closed list: nothing here produces or reads HTML.
 */

/** The inks a colour is reduced to; the theme decides what each looks like. `white` is the ordinary text. */
export type AnsiInk = 'grey' | 'white' | 'red' | 'orange' | 'yellow' | 'green' | 'cyan' | 'blue' | 'magenta' | 'pink';

export interface AnsiStyle {
  readonly fg?: AnsiInk;
  readonly bg?: AnsiInk;
  readonly bold?: boolean;
  readonly dim?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly inverse?: boolean;
}

/** A stretch of a line that ends before `end`; `style` is null for ordinary text. */
export interface AnsiRun {
  end: number;
  style: AnsiStyle | null;
}

/** What one stream carries from a chunk to the next. */
export interface AnsiState {
  style: AnsiStyle | null;
  /** The start of an escape sequence that the chunk cut off. */
  tail: string;
  /** A carriage return was read: what follows (unless it is the newline) writes over the line. */
  cr: boolean;
}

export const ansiState = (): AnsiState => ({ style: null, tail: '', cr: false });

/* eslint-disable no-control-regex -- control characters are what this file is about */
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/;
/** CSI (its parameters and final byte captured), OSC, the other string sequences, two-byte escapes, control characters. */
const TOKEN =
  /(?:\x1b\[|\x9b)([0-?]*)[ -/]*([@-~])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[PX^_][^\x1b]*(?:\x1b\\)?|\x1b[ -/]*[0-~]?|[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
/** A sequence the end of the text cuts off. */
const CUT = /(?:(?:\x1b\[|\x9b)[0-?]*[ -/]*|\x1b\][^\x07\x1b]*\x1b?|\x1b[PX^_][^\x1b]*\x1b?|\x1b[ -/]*)$/;
/* eslint-enable no-control-regex */
/** A cut-off sequence longer than this is not one that will end. */
const MAX_TAIL = 4096;

const BASIC: readonly AnsiInk[] = ['grey', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

/** The nearest ink: greys by lightness, everything else by hue. */
function inkOf(r: number, g: number, b: number): AnsiInk {
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  if (!(chroma >= 32)) return max < 170 ? 'grey' : 'white';
  const sector = max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const hue = sector * 60;
  if (hue < 15 || hue >= 345) return 'red';
  if (hue < 42) return 'orange';
  if (hue < 70) return 'yellow';
  if (hue < 165) return 'green';
  if (hue < 200) return 'cyan';
  if (hue < 255) return 'blue';
  return hue < 315 ? 'magenta' : 'pink';
}

/** The ink of an entry of the 256-colour palette. */
function paletteInk(n: number): AnsiInk | undefined {
  if (!(n >= 0 && n <= 255)) return undefined;
  if (n < 16) return n === 8 ? 'grey' : BASIC[n % 8];
  if (n >= 232) return inkOf((n - 232) * 10 + 8, (n - 232) * 10 + 8, (n - 232) * 10 + 8);
  const level = (v: number): number => (v ? v * 40 + 55 : 0);
  return inkOf(level(Math.floor((n - 16) / 36)), level(Math.floor((n - 16) / 6) % 6), level((n - 16) % 6));
}

/** The style after one SGR sequence with these parameters. */
function applySgr(from: AnsiStyle | null, params: string): AnsiStyle | null {
  if (/[<-?]/.test(params)) return from; // A private sequence that only ends like SGR.
  let style: { -readonly [K in keyof AnsiStyle]: AnsiStyle[K] } = { ...from };
  const codes = params.split(';');
  for (let i = 0; i < codes.length; i++) {
    const sub = codes[i]!.split(':');
    const code = Number(sub[0]);
    if (code === 38 || code === 48) {
      // 38;5;n and 38;2;r;g;b, or with colons (38:5:n, 38:2::r:g:b).
      let ink: AnsiInk | undefined;
      const colons = sub.length > 1;
      const kind = Number(colons ? sub[1] : codes[i + 1]);
      if (kind === 5) ink = paletteInk(Number(colons ? sub[2] : codes[i + 2]));
      else if (kind === 2) {
        const [r, g, b] = (colons ? sub.slice(-3) : codes.slice(i + 2, i + 5)).map(Number);
        ink = inkOf(r ?? 0, g ?? 0, b ?? 0);
      }
      if (!colons) i += kind === 5 ? 2 : kind === 2 ? 4 : 0;
      if (ink) style[code === 38 ? 'fg' : 'bg'] = ink;
    } else if (code === 0) style = {};
    else if (code === 1) style.bold = true;
    else if (code === 2) style.dim = true;
    else if (code === 3) style.italic = true;
    else if (code === 4) style.underline = sub[1] !== '0';
    else if (code === 7) style.inverse = true;
    else if (code === 22) style.bold = style.dim = false;
    else if (code === 23) style.italic = false;
    else if (code === 24) style.underline = false;
    else if (code === 27) style.inverse = false;
    else if (code === 39) delete style.fg;
    else if (code === 49) delete style.bg;
    else if (code >= 30 && code <= 37) style.fg = BASIC[code - 30];
    else if (code >= 40 && code <= 47) style.bg = BASIC[code - 40];
    else if (code >= 90 && code <= 97) style.fg = BASIC[code - 90];
    else if (code >= 100 && code <= 107) style.bg = BASIC[code - 100];
  }
  return Object.values(style).some(Boolean) ? style : null;
}

/**
 * Reads a piece of a line (no newline in it), carrying `state` on. `ends`: the line ends after it. `over` is true
 * when the piece writes over what the line held before it (a progress bar redrawn after a carriage return).
 * `runs` is null when all of the text is ordinary.
 */
export function readAnsi(piece: string, state: AnsiState, ends: boolean): { text: string; runs: AnsiRun[] | null; over: boolean } {
  let input = state.tail + piece;
  state.tail = '';
  let text = '';
  let runs: AnsiRun[] = [];
  let over = false;
  const push = (part: string): void => {
    if (!part) return;
    if (state.cr) {
      state.cr = false;
      over = true;
      text = '';
      runs = [];
    }
    text += part;
    const last = runs[runs.length - 1];
    if (last && last.style === state.style) last.end = text.length;
    else runs.push({ end: text.length, style: state.style });
  };
  if (CONTROL.test(input)) {
    const cut = CUT.exec(input);
    if (cut) {
      input = input.slice(0, cut.index);
      if (!ends && cut[0].length <= MAX_TAIL) state.tail = cut[0];
    }
    let at = 0;
    for (const token of input.matchAll(TOKEN)) {
      push(input.slice(at, token.index));
      at = token.index + token[0].length;
      if (token[0] === '\r') state.cr = true;
      else if (token[2] === 'm') state.style = applySgr(state.style, token[1]!);
    }
    push(input.slice(at));
  } else {
    push(input);
  }
  if (ends) state.cr = false;
  return { text, runs: runs.some((r) => r.style) ? runs : null, over };
}
