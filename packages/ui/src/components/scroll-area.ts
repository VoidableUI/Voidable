import { html } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { OverflowWatcher } from '../overflow.js';
import { ProjectionController } from '../projection.js';

/** Scrollable container with styled scrollbars for long content areas, code blocks, and chat histories. */
export class VoidScrollArea extends VoidElement {
  /**
   * CSS length (for example `20rem` or `50vh`) at which the area stops growing and scrolls. Without it
   * the area is as tall as its content and does not scroll vertically.
   */
  @property({ type: String, attribute: 'max-height' }) maxHeight = '';
  /** Which way the content scrolls: `vertical` (default), `horizontal` or `both`. */
  @property({ type: String, reflect: true }) orientation: 'vertical' | 'horizontal' | 'both' = 'vertical';

  // Consumer content is projected into the scroll viewport.
  protected readonly _projection = new ProjectionController(this, {
    regions: [{ name: 'viewport', target: () => this._viewport, scrolls: true }],
    onChange: () => this._watch(),
  });

  private readonly _overflow = new OverflowWatcher(() => this._report());

  private get _viewport(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > .void-scroll-area-viewport');
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this._watch();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._overflow.stop();
  }

  /** Follows the size of the viewport and of what is in it, where the area scrolls sideways. */
  private _watch(): void {
    const viewport = this.orientation === 'vertical' ? null : this._viewport;
    this._overflow.watch(viewport, ...Array.from(viewport?.children ?? []));
    this._report();
  }

  /** The scrollbar takes no room of its own: the theme keeps it off the last line. */
  private _report(): void {
    this._viewport?.toggleAttribute('data-overlay-scrollbar', this._overflow.covered);
  }

  protected override updated(_changed: Map<string, unknown>): void {
    super.updated(_changed);
    this.setHostStyle('--void-scroll-area-max-height', this.maxHeight || '');
    this._watch();
  }

  render() {
    return html`<div class="void-scroll-area-viewport"></div>`;
  }
}

if (!customElements.get('void-scroll-area')) {
  customElements.define('void-scroll-area', VoidScrollArea);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-scroll-area': VoidScrollArea;
  }
}
