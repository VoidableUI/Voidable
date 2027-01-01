import { html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { msg } from '../messages.js';
import { useProjection } from '../projection.js';

useProjection();

/** The states an avatar draws; any other value of `status` draws and says nothing. */
const STATUS = { online: 'avatar.online', away: 'avatar.away', offline: 'avatar.offline' } as const;

/** How many colours the theme has for avatars: `--void-color-avatar-1` to `--void-color-avatar-8`. */
const COLORS = 8;

/**
 * The colour (1 to 8) of a text, or null for a text with nothing in it.
 *
 * Never change this rule, nor the order of the colours in the theme: everybody's colour would change. It uses only
 * the text, so that every browser and server gets the same: trim, Unicode NFC, lower case without a language, then
 * the 32-bit FNV-1a hash of the UTF-8 bytes, modulo 8, plus 1. It is written down on the docs page of the avatar.
 */
function colorOf(text: string): string | null {
  const key = text.trim().normalize('NFC').toLowerCase();
  if (!key) return null;
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(key)) hash = Math.imul(hash ^ byte, 0x01000193);
  return String(((hash >>> 0) % COLORS) + 1);
}

/** The letters of a text as a reader counts them: an accent or a joined emoji is not one of its own. */
function lettersOf(text: string): string[] {
  const clean = text.trim().normalize('NFC');
  return typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter().segment(clean)].map((s) => s.segment) : [...clean];
}

/** About how wide letters are in a semibold sans-serif, in hundredths of the font size; any other letter is 68. */
const WIDTHS: Array<[RegExp, number]> = [
  [/[WЖШЩЮ\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}]/u, 100],
  [/[MmМФЫ]/u, 90],
  [/[CDGHNOQUwΘОНИ]/u, 75],
  [/[EFIJLijlftr1]/u, 55],
];

/** Whether two letters side by side are too wide for the smallest avatar at the size of the others: "WW" and "OM", not "AK". */
function isWide(pair: string[]): boolean {
  const width = (letter: string) => WIDTHS.find(([letters]) => letters.test([...letter.normalize('NFD')][0]))?.[1] ?? 68;
  return pair.length === 2 && width(pair[0]) + width(pair[1]) >= 165;
}

/**
 * Identity of a person or a thing for comment threads, lists, and cards: an image, or initials when there is none.
 * A person is round, the default; an application, a project or another thing is `shape="square"`.
 */
export class VoidAvatar extends VoidElement {
  /** URL of the image. When it is empty, or the image fails to load, the avatar shows `initials` instead. */
  @property({ type: String, reflect: true }) src: string = '';
  /**
   * Accessible name of the avatar, normally the person's name. Without it the name falls back to
   * `initials`.
   */
  @property({ type: String, reflect: true }) alt: string = '';
  /**
   * One to three letters shown when there is no image; the smallest avatar shows the first two. Used as the
   * accessible name, with all its letters, when `alt` is empty.
   */
  @property({ type: String, reflect: true }) initials: string = '';
  /**
   * Size step: `sm`, `md` or `lg`. Without one the avatar takes the size of the `<void-identity>` it is in,
   * and is `md` anywhere else.
   */
  @property({ type: String, reflect: true }) size?: 'sm' | 'md' | 'lg';
  /** `circular` (default) for a person or an agent, `square` for a thing (an application, a project), with the corners of a control. */
  @property({ type: String, reflect: true }) shape: 'circular' | 'square' = 'circular';
  /**
   * `auto` puts the initials on one of eight fixed colours, picked from `alt`, or from `initials` without one: the
   * same name has the same colour in every application. It has no meaning: red is not an error. Without it the
   * avatar is grey, as it is when there is nothing to pick from. With an image the colour does not show.
   */
  @property({ type: String, reflect: true }) color?: 'auto';
  /**
   * With `color="auto"`, the text the colour is picked from instead of the name, such as a stable id. Two people
   * with the same name can then differ, and somebody who changes their name keeps their colour.
   */
  @property({ type: String, reflect: true, attribute: 'color-key' }) colorKey: string = '';
  /**
   * Whether the person is there: `online` (a filled dot), `away` (a moon) or `offline` (a ring), drawn at the
   * bottom corner and said after the name ("Sam Rivera, online"). Without it there is no dot. A change is not
   * announced.
   */
  @property({ type: String, reflect: true }) status?: 'online' | 'away' | 'offline';

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'img');
    this._name();
    this._pickColor();
  }

  updated(changed: Map<string, unknown>): void {
    this._pickColor();
    // No property changed: the language did.
    if (!changed.size || changed.has('alt') || changed.has('initials') || changed.has('status')) this._name();
  }

  render() {
    if (this.src) {
      return html`<img src="${this.src}" alt="${this.alt}" @error="${this._onImgError}" />`;
    }
    if (this.initials) {
      // The name is the host's aria-label: text inside role="img" must not reach the accessibility tree
      // (WebKitGTK crashes when a screen reader is told of a selection over non-Latin-1 text in an image).
      // The marks are for the theme, which cannot count or measure letters: three are drawn smaller, or only the first two.
      const letters = lettersOf(this.initials);
      const pair = letters.slice(0, 2);
      const rest = letters.slice(2).join('');
      return html`<span class="void-avatar-initials" ?data-void-long=${!!rest} ?data-void-wide=${isWide(pair)} aria-hidden="true">${pair.join('')}${rest ? html`<span class="void-avatar-rest">${rest}</span>` : nothing}</span>`;
    }
    return html``;
  }

  /** The name, and the state after it. A state without a name is not a name, so the avatar stays unnamed then. */
  private _name(): void {
    const name = this.alt || this.initials;
    const status = this.status && Object.hasOwn(STATUS, this.status) ? STATUS[this.status] : null;
    this.setHostAttribute('aria-label', name && status ? msg(this, status, { name }) : name);
  }

  /** Tells the theme which colour to draw; none while there is an image, which may be transparent. */
  private _pickColor(): void {
    const color = this.color === 'auto' && !this.src ? (colorOf(this.colorKey) ?? colorOf(this.alt) ?? colorOf(this.initials)) : null;
    this.setHostAttribute('data-void-color', color);
  }

  private _onImgError = (): void => {
    this.src = '';
  };
}

if (!customElements.get('void-avatar')) {
  customElements.define('void-avatar', VoidAvatar);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-avatar': VoidAvatar;
  }
}
