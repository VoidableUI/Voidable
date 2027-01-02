import { html } from 'lit';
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
  /** One to three letters shown when there is no image. Used as the accessible name when `alt` is empty. */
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
  /**
   * The word said for the state in place of "online", "away" or "offline": with `working` a program is "Survey
   * helper, working". Written in the language of the page. The colour and the shape still come from `status`, and
   * without a `status` it does nothing.
   */
  @property({ type: String, reflect: true, attribute: 'status-label' }) statusLabel?: string;

  connectedCallback(): void {
    super.connectedCallback();
    this.setHostAttribute('role', 'img');
    this._name();
    this._pickColor();
  }

  updated(changed: Map<string, unknown>): void {
    this._pickColor();
    // No property changed: the language did.
    if (!changed.size || changed.has('alt') || changed.has('initials') || changed.has('status') || changed.has('statusLabel')) this._name();
    if ((changed.has('status') || changed.has('statusLabel')) && !this.status && this.statusLabel?.trim()) {
      this.reportDev('attribute-conflict', 'status-label', 'status-label has no effect without a status: there is no dot and no state to name. Add status="online", "away" or "offline", or remove status-label.');
    }
  }

  render() {
    if (this.src) {
      return html`<img src="${this.src}" alt="${this.alt}" @error="${this._onImgError}" />`;
    }
    if (this.initials) {
      // The name is the host's aria-label: text inside role="img" must not reach the accessibility tree
      // (WebKitGTK crashes when a screen reader is told of a selection over non-Latin-1 text in an image).
      return html`<span class="void-avatar-initials" aria-hidden="true">${this.initials}</span>`;
    }
    return html``;
  }

  /** The name, and the state after it. A state without a name is not a name, so the avatar stays unnamed then. */
  private _name(): void {
    const name = this.alt || this.initials;
    const status = this.status && Object.hasOwn(STATUS, this.status) ? STATUS[this.status] : null;
    const word = this.statusLabel?.trim();
    const full = word ? msg(this, 'avatar.status', { name, status: word }) : status && msg(this, status, { name });
    this.setHostAttribute('aria-label', name && status ? full : name);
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
