// SPDX-License-Identifier: MIT
import { VoidElement } from '@voidable/ui/base';
import { DEFAULT_MAX_CHARS, DEFAULT_MAX_EDGES, refusalReason, type VoidMermaidErrorReason } from './limits.js';
import { mermaidMsg, type MermaidMessageKey } from './messages.js';
import { renderDiagram } from './render.js';
import { readTheme, watchTheme } from './theme.js';

const SOURCE_TRIGGER = 'void-mermaid-source-trigger';
const COPY = 'void-mermaid-copy';
/** Marks the nodes the component writes itself. */
const OWN = 'data-void-mermaid';
type OwnNode = 'diagram' | 'problem' | 'live';
/** How long the copy part carries `copied` or `failed` after a copy. */
const COPIED_MS = 2000;

export type VoidMermaidState = 'loading' | 'rendered' | 'error';

const REASON_MESSAGE: Record<VoidMermaidErrorReason, MermaidMessageKey> = {
  'too-large': 'tooLarge',
  unsafe: 'unsafe',
  render: 'render',
};

/**
 * A Mermaid diagram with its source one press away. Write the source as a native `<pre><code>` inside it
 * (it is what shows before the script loads, and when the diagram cannot be drawn), and optionally a
 * `<void-mermaid-source-trigger>` wrapping a button that shows the source and a `<void-mermaid-copy>`
 * wrapping one that copies it.
 *
 * The source is treated as untrusted: Mermaid runs with `securityLevel: 'strict'` and without HTML labels,
 * sources that could load a resource are refused, and the SVG is sanitized. None of this is configurable.
 * Mermaid itself is imported when the first diagram is drawn.
 *
 * @fires {CustomEvent<{ value: string }>} void-render - A diagram was drawn.
 * @fires {CustomEvent<{ value: string, reason: 'too-large' | 'unsafe' | 'render' }>} void-error - The source is
 *   shown instead of a diagram.
 * @fires {CustomEvent<{ value: string }>} void-copy - The source was copied.
 */
export class VoidMermaid extends VoidElement {
  static override properties = {
    showSource: { type: Boolean, reflect: true, attribute: 'show-source' },
    maxChars: { type: Number, attribute: 'max-chars' },
    maxEdges: { type: Number, attribute: 'max-edges' },
  };

  /** Shows the source instead of the diagram. */
  declare showSource: boolean;
  /** Longer sources are not drawn. */
  declare maxChars: number;
  /** Diagrams with more edges are not drawn. */
  declare maxEdges: number;

  private _state: VoidMermaidState = 'loading';
  private _reason: VoidMermaidErrorReason | null = null;
  private _observer: MutationObserver | null = null;
  private _stopTheme: (() => void) | null = null;
  private _queued = false;
  private _generation = 0;
  /** What the last render was asked to draw with; unchanged means nothing to do. */
  private _key: string | null = null;
  private _drawn: string | null = null;
  private _outcome: 'copied' | 'failed' | null = null;
  private _copiedTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    super();
    this.showSource = false;
    this.maxChars = DEFAULT_MAX_CHARS;
    this.maxEdges = DEFAULT_MAX_EDGES;
  }

  /** `loading`, `rendered` or `error`; reflected as the `state` attribute. */
  get state(): VoidMermaidState {
    return this._state;
  }

  /** The diagram source: the text of the `<pre>` without its last newline. */
  get value(): string {
    const pre = this._pre;
    return (pre?.querySelector('code') ?? pre)?.textContent?.replace(/\r?\n$/, '') ?? '';
  }

  private get _pre(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > pre');
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this._onClick);
    this._observer ??= new MutationObserver(this._onMutations);
    this._observer.observe(this, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['hidden', 'aria-pressed', 'aria-disabled', 'aria-label', 'aria-labelledby'],
    });
    this._stopTheme = watchTheme(this, () => this._schedule());
    this._schedule();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this._onClick);
    this._observer?.disconnect();
    this._stopTheme?.();
    this._stopTheme = null;
    // A render under way is dropped, and a reconnection draws again.
    this._generation++;
    this._key = null;
    if (this._copiedTimer !== null) clearTimeout(this._copiedTimer);
    this._copiedTimer = null;
    this._outcome = null;
  }

  protected override updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    this._schedule();
  }

  private _onMutations = (records: MutationRecord[]): void => {
    // What the component drew is not a change of its input.
    const outside = records.some((record) => {
      const node = record.target instanceof Element ? record.target : record.target.parentElement;
      return !node?.closest(`[${OWN}]`);
    });
    if (outside) this._schedule();
  };

  private _schedule(): void {
    if (this._queued) return;
    this._queued = true;
    queueMicrotask(() => {
      this._queued = false;
      if (!this.isConnected) return;
      this._wire();
      void this._draw();
    });
  }

  /** The node of this kind the component writes, adopted when the markup already has one. */
  private _own(kind: OwnNode): HTMLElement {
    const found = this.querySelector<HTMLElement>(`:scope > [${OWN}="${kind}"]`);
    if (found) return found;
    const node = this.ownerDocument.createElement(kind === 'live' ? 'span' : 'div');
    node.setAttribute(OWN, kind);
    if (kind === 'diagram') node.hidden = true;
    if (kind === 'problem') node.hidden = true;
    if (kind !== 'diagram') node.setAttribute('role', 'status');
    this.append(node);
    return node;
  }

  /** Writes state, names and visibility; safe to run any number of times. */
  private _wire(): void {
    const set = (el: Element, name: string, value: string | null): void => {
      if (value === null) {
        if (el.hasAttribute(name)) el.removeAttribute(name);
      } else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
    };
    const showDiagram = this._state === 'rendered' && !this.showSource;

    this.setHostAttribute('state', this._state);
    const labelledBy = this.getAttribute('aria-labelledby');
    const label = this.getAttribute('aria-label');
    this.setHostAttribute('role', label || labelledBy ? 'group' : null);

    const pre = this._pre;
    if (pre) set(pre, 'hidden', showDiagram ? '' : null);

    const diagram = this._own('diagram');
    set(diagram, 'hidden', showDiagram ? null : '');
    set(diagram, 'role', 'region');
    set(diagram, 'aria-labelledby', labelledBy);
    set(diagram, 'aria-label', labelledBy ? null : (label ?? mermaidMsg(this, 'diagram')));
    // A diagram wider than the block is scrolled with the arrow keys.
    set(diagram, 'tabindex', showDiagram && diagram.scrollWidth > diagram.clientWidth ? '0' : null);

    const problem = this._own('problem');
    const text = this._reason ? mermaidMsg(this, REASON_MESSAGE[this._reason]) : '';
    if (problem.textContent !== text) problem.textContent = text;
    set(problem, 'hidden', text ? null : '');

    const trigger = this.querySelector(`:scope > ${SOURCE_TRIGGER} > *`);
    if (trigger) {
      set(trigger, 'aria-pressed', String(!showDiagram && (this.showSource || this._state === 'error')));
      set(trigger, 'aria-disabled', this._state === 'rendered' ? null : 'true');
    }

    const copy = this.querySelector(`:scope > ${COPY}`);
    const button = copy?.firstElementChild;
    if (copy && button) {
      set(copy, 'copied', this._outcome === 'copied' ? '' : null);
      set(copy, 'failed', this._outcome === 'failed' ? '' : null);
      if (!button.textContent?.trim() && !button.hasAttribute('title') && !button.hasAttribute('aria-labelledby')) {
        if (!button.hasAttribute('aria-label')) button.setAttribute('aria-label', mermaidMsg(this, 'copy'));
      }
      this._own('live');
    }
    // Our own writes are only an echo.
    this._observer?.takeRecords();
  }

  private async _draw(): Promise<void> {
    const source = this.value;
    if (!source.trim()) {
      this._generation++;
      this._key = this._drawn = null;
      this._own('diagram').replaceChildren();
      this._enter('loading', null);
      return;
    }
    const refused = refusalReason(source, this.maxChars);
    if (refused) {
      this._generation++;
      this._fail(source, refused, `${refused} ${source}`);
      return;
    }
    const themeVariables = readTheme(this);
    this._observer?.takeRecords();
    // The ligatures are not a variable of Mermaid's, but the size of a label depends on them.
    const key = JSON.stringify([source, themeVariables, getComputedStyle(this).getPropertyValue('--void-ligatures'), this.maxChars, this.maxEdges]);
    if (key === this._key) return;
    this._key = key;
    const generation = ++this._generation;
    // A new source replaces the old diagram; a new theme redraws it in place.
    if (source !== this._drawn) this._enter('loading', null);
    try {
      const svg = await renderDiagram(source, { themeVariables, maxChars: this.maxChars, maxEdges: this.maxEdges });
      if (generation !== this._generation || !this.isConnected) return;
      this._own('diagram').replaceChildren(svg);
      this._drawn = source;
      this._enter('rendered', null);
      this._emit('void-render', { value: source });
    } catch {
      if (generation !== this._generation || !this.isConnected) return;
      this._fail(source, 'render', key);
    }
  }

  /** Shows the source and says why; `void-error` fires once for each thing that failed. */
  private _fail(source: string, reason: VoidMermaidErrorReason, key: string): void {
    const again = this._key === key && this._state === 'error';
    this._key = key;
    if (again) return;
    this._drawn = null;
    this._own('diagram').replaceChildren();
    this._enter('error', reason);
    this._emit('void-error', { value: source, reason });
  }

  private _enter(state: VoidMermaidState, reason: VoidMermaidErrorReason | null): void {
    this._state = state;
    this._reason = reason;
    this._wire();
  }

  private _emit(type: string, detail: object): void {
    this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
  }

  /** A morph's server markup has none of the nodes drawn here: carry them over. */
  override voidBeforeMorph(incoming?: Element | null): boolean {
    if (incoming && incoming !== this) {
      for (const node of Array.from(this.querySelectorAll(`:scope > [${OWN}]`))) {
        if (!incoming.querySelector(`:scope > [${OWN}="${node.getAttribute(OWN)}"]`)) {
          incoming.append(node.cloneNode(true));
        }
      }
    }
    return super.voidBeforeMorph(incoming);
  }

  private _onClick = (event: Event): void => {
    const target = event.target as Element | null;
    const part = target?.closest(`${SOURCE_TRIGGER}, ${COPY}`);
    if (event.defaultPrevented || !part || part.parentElement !== this) return;
    if (part.localName === COPY) void this.copy();
    else if (this._state === 'rendered') this.showSource = !this.showSource;
  };

  /** Copies the source to the clipboard; `true` when it was written, `false` when the browser refused (shown and announced). */
  async copy(): Promise<boolean> {
    const value = this.value;
    let ok = true;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      ok = false;
    }
    if (!this.isConnected) return ok;
    this._outcome = ok ? 'copied' : 'failed';
    if (this._copiedTimer !== null) clearTimeout(this._copiedTimer);
    this._copiedTimer = setTimeout(() => {
      this._copiedTimer = null;
      this._outcome = null;
      this._own('live').textContent = '';
      this._wire();
    }, COPIED_MS);
    this._wire();
    this._own('live').textContent = mermaidMsg(this, ok ? 'copied' : 'copyFailed');
    if (ok) this._emit('void-copy', { value });
    return ok;
  }
}

if (!customElements.get('void-mermaid')) {
  customElements.define('void-mermaid', VoidMermaid);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-mermaid': VoidMermaid;
  }
}
