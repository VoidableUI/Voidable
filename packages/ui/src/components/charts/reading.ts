import { nothing, svg, type ReactiveController, type ReactiveControllerHost, type SVGTemplateResult } from 'lit';
import { styleProps } from '../../style-props.js';
import { actionFor } from '../../keyboard.js';
import { measureTexts, shorten } from './axis.js';

type Host = ReactiveControllerHost & HTMLElement;

export interface PointReaderOptions {
  /** How many points there are to read. */
  count: () => number;
  /** The point at a place on the screen, or null; `nearest` takes the closest one also from beside the plot. */
  at: (clientX: number, clientY: number, nearest: boolean) => number | null;
  /** Whether the points run down the page: Arrow Down then goes to the next one, and Arrow Up to the one before. */
  down?: () => boolean;
}

/**
 * The point of a chart a person is reading: the one under the mouse, the one a finger touched (it stays after the
 * finger is lifted, until something else is touched), or the one chosen with the host's key actions (`next`,
 * `previous`, `first`, `last`, `close`) while the drawing has focus. The host draws `active`, and makes its drawing
 * one tab stop, a `slider` whose value is `position`: screen readers hand a slider its arrow keys and speak its value.
 */
export class PointReader implements ReactiveController {
  private _active: number | null = null;
  /** The point read last; the last one of the chart until then. */
  private _position: number | null = null;
  private _touched = false;

  constructor(private readonly _host: Host, private readonly _o: PointReaderOptions) {
    _host.addController(this);
  }

  /** The point whose values are shown, or null. */
  get active(): number | null {
    return this._active !== null && this._active < this._o.count() ? this._active : null;
  }

  /** The point the keys start from. */
  get position(): number {
    const last = Math.max(0, this._o.count() - 1);
    return Math.min(this._position ?? last, last);
  }

  hostConnected(): void {
    for (const [type, listener] of this._listeners) this._host.addEventListener(type, listener as EventListener);
  }

  hostDisconnected(): void {
    for (const [type, listener] of this._listeners) this._host.removeEventListener(type, listener as EventListener);
    this._clear();
  }

  private _set(index: number | null, touched = false): void {
    if (touched !== this._touched) {
      this._touched = touched;
      const doc = this._host.ownerDocument;
      if (touched) doc.addEventListener('pointerdown', this._outside, true);
      else doc.removeEventListener('pointerdown', this._outside, true);
    }
    if (index !== null) this._position = index;
    if (index === this._active) return;
    this._active = index;
    this._host.requestUpdate();
  }

  private _clear = (): void => this._set(null);

  private _outside = (e: Event): void => {
    if (!e.composedPath().includes(this._host)) this._clear();
  };

  // A browser sends mouse events for a tap too, in Chromium a `mouseleave` right after it: they are not a mouse.
  private _mouse = (e: MouseEvent): void => {
    if (!this._touched) this._set(this._o.at(e.clientX, e.clientY, false));
  };

  private _leave = (): void => {
    if (!this._touched) this._clear();
  };

  private _touch = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      if (this._touched) this._clear();
      return;
    }
    const index = this._o.at(e.clientX, e.clientY, true);
    if (index !== null) this._set(index, true);
  };

  /** The browser took the touch to scroll the page. */
  private _cancel = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') this._clear();
  };

  private _focus = (e: FocusEvent): void => {
    if (this._active === null && this._o.count() > 1 && (e.target as Element).matches(':focus-visible')) this._set(this.position);
  };

  private _key = (e: KeyboardEvent): void => {
    const last = this._o.count() - 1;
    if (last < 1) return;
    let action = actionFor(this._host, e);
    // Only the default keys: an application that chose its own means what it says.
    const keys = (this._host as { keys?: Record<string, unknown> | null }).keys;
    if (/^Arrow(Up|Down)$/.test(e.key) && this._o.down?.() && !keys?.next && !keys?.previous) {
      action = action === 'next' ? 'previous' : action === 'previous' ? 'next' : action;
    }
    const to = action === 'next' ? Math.min(last, this.position + 1)
      : action === 'previous' ? Math.max(0, this.position - 1)
      : action === 'first' ? 0
      : action === 'last' ? last
      : null;
    // With nothing shown, Escape is left to the page: it may close the dialog the chart is in.
    if (to === null && (action !== 'close' || this.active === null)) return;
    e.preventDefault();
    this._set(to);
  };

  private readonly _listeners = [
    ['mousemove', this._mouse],
    ['mouseleave', this._leave],
    ['pointerdown', this._touch],
    ['pointermove', this._touch],
    ['pointercancel', this._cancel],
    ['focusin', this._focus],
    ['focusout', this._clear],
    ['keydown', this._key],
  ] as const;
}

/** What is shown of the point being read: its label, and the value of every series that has one there. */
export interface Reading {
  title: string;
  rows: Array<{ name: string; text: string; color: string; /** Its place on the line; a series without a value there has none. */ y?: number }>;
  /** Where the point is, and the rectangle the plot takes; `width` is the drawing's. */
  x: number;
  top: number;
  bottom: number;
  width: number;
  /** For bars, which are marked themselves: half the width of the group, beside which the box goes. */
  half?: number;
  /** For bars on their side: the top and the bottom of the row, under or above which the box goes. */
  row?: readonly [number, number];
}

const PAD = 10;
const SWATCH = 14;
const COLUMN_GAP = 16;
/** Space between the point and the box with its values. */
const AWAY = 12;
/** The room a name keeps beside a long value, in heights of its line: about six letters. */
const NAME_LINES = 3;
/** The box's width until its texts have been measured. */
const UNMEASURED = 140;

/** Draws the values of the point being read: a line through it, a mark on every series and a box as wide as its texts. */
export class ReadingBox implements ReactiveController {
  private _texts: { title: string; names: string[]; values: string[] } | null = null;
  private _measured: { key: string; title: number; names: number[]; values: number[]; ellipsis: number; height: number } | null = null;

  /** `prefix` is the class prefix of what is drawn, such as `void-line-chart`. */
  constructor(private readonly _host: Host, private readonly _prefix: string) {
    _host.addController(this);
  }

  hostUpdated(): void {
    const t = this._texts;
    if (!t || this._measured?.key === JSON.stringify(t)) return;
    const group = this._host.querySelector(`.${this._prefix}-hover`);
    const measure = (part: string, texts: string[]) => measureTexts(group, texts, `${this._prefix}-tooltip-${part}`);
    const title = measure('label', [t.title]);
    const names = measure('name', [...t.names, '…']);
    const values = measure('value', t.values);
    if (!title || !names || !values) return;
    this._measured = {
      key: JSON.stringify(t), title: title.widths[0]!, names: names.widths.slice(0, -1), values: values.widths, ellipsis: names.widths.at(-1)!,
      height: Math.max(title.height, names.height, values.height),
    };
    this._host.requestUpdate();
  }

  /** The drawing for `r`, or nothing to measure for without one. */
  render(r: Reading | null): SVGTemplateResult | null {
    this._texts = r && { title: r.title, names: r.rows.map((row) => row.name), values: r.rows.map((row) => row.text) };
    if (!r) return null;
    const p = this._prefix;
    const m = this._measured?.key === JSON.stringify(this._texts) ? this._measured : null;
    const valueWidth = Math.max(0, ...(m?.values ?? []));
    // Wide enough for its texts, and never so wide that it has no room on either side of a point in the middle.
    const fixed = 2 * PAD + SWATCH + COLUMN_GAP + valueWidth;
    const line = Math.max(18, Math.ceil(m?.height ?? 0) + 2);
    const longest = Math.max(0, ...(m?.names ?? []));
    const width = m
      ? Math.min(r.width, Math.max(
        Math.min(Math.max(m.title + 2 * PAD, fixed + longest), Math.max(UNMEASURED, r.width * 0.6)),
        // A value is never cut, and beside a long one there is still room for the start of a name.
        fixed + Math.min(longest, NAME_LINES * line),
        // The name of a bar can be shortened below it: here it is whole, as far as the drawing is wide.
        r.half === undefined ? 0 : m.title + 2 * PAD,
      ))
      : UNMEASURED;
    // `shorten` counts the ellipsis as one letter: in large text it is much wider than that.
    const named = (name: string, natural: number) => {
      const room = width - fixed;
      return shorten(name, natural, natural > room ? room - Math.max(0, m!.ellipsis - natural / name.length) : room);
    };
    const height = 2 * PAD - 4 + line * (r.rows.length + 1);
    const away = AWAY + (r.half ?? 0);
    const left = r.row ? Math.max(0, Math.min(r.x, r.width - width))
      : r.x + away + width <= r.width ? r.x + away : Math.max(0, Math.min(r.x - away - width, r.width - width));
    const top = !r.row ? r.top
      : r.row[1] + height <= r.bottom ? r.row[1] : Math.max(0, r.row[0] - height);
    const y = (row: number) => top + PAD - 2 + line * (row + 0.5);
    return svg`<g class="${p}-hover">
      ${r.half !== undefined || r.row ? nothing : svg`<line class="${p}-hairline" x1=${r.x} x2=${r.x} y1=${r.top} y2=${r.bottom}></line>
      ${r.rows.map((row) => row.y === undefined ? nothing : svg`<circle class="${p}-marker" cx=${r.x} cy=${row.y} r="4.5" style=${styleProps({ '--marker-color': row.color })}></circle>`)}`}
      <rect class="${p}-tooltip-bg" x=${left} y=${top} width=${width} height=${height}></rect>
      <text class="${p}-tooltip-label" x=${left + PAD} y=${y(0)} dy="0.35em">${m ? shorten(r.title, m.title, width - 2 * PAD) : r.title}</text>
      ${r.rows.map((row, i) => svg`
        <rect class="${p}-tooltip-swatch" x=${left + PAD} y=${y(i + 1) - 1} width="8" height="2" style=${styleProps({ '--swatch-color': row.color })}></rect>
        <text class="${p}-tooltip-name" x=${left + PAD + SWATCH} y=${y(i + 1)} dy="0.35em">${m ? named(row.name, m.names[i]!) : row.name}</text>
        <text class="${p}-tooltip-value" x=${left + width - PAD} y=${y(i + 1)} dy="0.35em" text-anchor="end">${row.text}</text>`)}
    </g>`;
  }
}
