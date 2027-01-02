import type { ReactiveController, ReactiveControllerHost } from 'lit';

/** The width a chart is drawn at until its own has been measured. */
export const FALLBACK_WIDTH = 600;

/** Space between a Y tick label and the plot, and the least space between two X labels. */
export const LABEL_GAP = 8;

/** Space kept between a label and the edge of the drawing (glyphs can reach past their advance width). */
export const EDGE = 2;

const TOP = 16;
const RIGHT = 16;
const BOTTOM = 32;
/** The left margin until the tick labels have been measured, and the least it is after. */
const LEFT_UNMEASURED = 40;
const LEFT_MIN = 24;
/** The least height one Y tick takes, so that the labels of a low chart do not touch. */
export const TICK_HEIGHT = 24;

/** The drawing's size and the rectangle inside it that the axes enclose, in pixels. */
export interface Plot {
  width: number;
  height: number;
  top: number;
  left: number;
  innerWidth: number;
  innerHeight: number;
}

/** Rendered widths of the axis labels, in the order of the labels. */
export interface LabelWidths {
  x: readonly number[];
  y: readonly number[];
  /** Values printed on the chart (past the right end of the plot, unless left out here), and the height of a line of them. */
  ends?: readonly number[];
  endHeight?: number;
  /** The height of a line of X labels. */
  xHeight?: number;
  /** Values printed beside the points of a line, the height of a line of them and the part of it above the baseline. */
  values?: readonly number[];
  valueHeight?: number;
  valueAscent?: number;
}

/** Space between the right end of the plot and the values printed past it. */
export const END_GAP = 10;

/** Space between the end of a bar and the foot of the value printed above it. */
export const VALUE_GAP = 6;

/** The height of a line of values until it has been measured. */
const VALUE_HEIGHT = 16;

/** Space the values printed at the ends of bars need outside the plot. */
export interface ValueRoom {
  /** Above the top of the plot. */
  above: number;
  /** Between the bottom of the plot and the X labels. */
  below: number;
  /** From the end of a negative bar down to the baseline of its value. */
  drop: number;
}

/** The room for values in lines `lineHeight` high, above the plot and, with `negative` values, below it. */
export function valueRoom(negative: boolean, lineHeight = VALUE_HEIGHT): ValueRoom {
  const line = Math.ceil(lineHeight || VALUE_HEIGHT);
  // Never less than the line itself: how much of it is below the baseline differs from font to font.
  return { above: line + VALUE_GAP, below: negative ? Math.ceil(line * 1.3) : 0, drop: line - 2 };
}

/**
 * How many intervals the value axis is divided into (about): five, fewer where the chart is low. `room` is that of
 * values in a line not measured yet, so that the ticks do not depend on a measurement that waits for them.
 */
export function tickCount(height: number, room?: ValueRoom): number {
  const plot = height - Math.max(TOP, room?.above ?? 0) - BOTTOM - (room?.below ?? 0);
  return Math.max(1, Math.min(5, Math.floor(plot / TICK_HEIGHT)));
}

/**
 * Which of `ticks`, `apart` pixels from one to the next, are drawn so that there are `least` pixels between them:
 * zero, and from there every one, or every second, third, ...
 */
export function thinTicks(ticks: readonly number[], apart: number, least: number): boolean[] {
  const every = apart > 0 ? Math.max(1, Math.ceil(least / apart - 1e-9)) : 1;
  const zero = Math.max(0, ticks.indexOf(0));
  return ticks.map((_, i) => (i - zero) % every === 0);
}

/**
 * The plot of a chart `width` by `height`. The left margin fits the widest Y tick label. The first and the
 * last X label are centred on the ends of the plot (moved inwards by half a band with `bands`), so the margins
 * also hold what of them reaches past it, up to an eighth of the width each: {@link placeLabels} moves a
 * longer label inwards instead. The right margin fits the values printed past the plot too.
 * Without `labels` (nothing measured yet) the side margins are fixed. `room` is kept free above and below the plot.
 */
export function plotArea(width: number, height: number, labels: LabelWidths | null, bands = 0, room?: ValueRoom): Plot {
  let left = LEFT_UNMEASURED;
  let right = RIGHT;
  if (labels) {
    left = Math.max(LEFT_MIN, Math.ceil(Math.max(0, ...labels.y)) + LABEL_GAP + EDGE);
    const inset = bands > 0 ? Math.max(0, width - left - right) / bands / 2 : 0;
    const reach = (w = 0) => Math.ceil(Math.min(w / 2 + EDGE - inset, width / 8));
    left = Math.max(left, reach(labels.x[0]));
    right = Math.max(right, reach(labels.x[labels.x.length - 1]));
    if (labels.ends?.length) right = Math.max(right, Math.ceil(Math.max(...labels.ends)) + END_GAP + EDGE);
  }
  const top = Math.max(TOP, room?.above ?? 0);
  return {
    width,
    height,
    top,
    left,
    innerWidth: Math.max(0, width - left - right),
    innerHeight: Math.max(0, height - top - BOTTOM - (room?.below ?? 0)),
  };
}

/**
 * Which X labels are drawn, and where their centres go. Every label is drawn if they fit beside each other;
 * otherwise every second, third, ... one, the smallest step at which none touches the next. A label that would
 * leave the drawing is moved inwards. Empty labels take no space and are not counted, so labels the author has
 * already thinned out stay as they are. Without `widths` every label is drawn on its centre.
 */
export function placeLabels(
  labels: readonly string[],
  centres: readonly number[],
  widths: readonly number[] | null,
  width: number,
): Array<{ index: number; x: number }> {
  const all = labels.flatMap((label, index) => (label === '' ? [] : [{ index, x: centres[index]! }]));
  if (!widths) return all;
  const placed = all.map(({ index, x }) => {
    const half = widths[index]! / 2 + EDGE;
    return { index, x: Math.max(half, Math.min(width - half, x)) };
  });
  for (let step = 1; step < placed.length; step++) {
    const shown = placed.filter((_, i) => i % step === 0);
    const fits = shown.every((label, i) => {
      const prev = shown[i - 1];
      return !prev || label.x - prev.x >= (widths[label.index]! + widths[prev.index]!) / 2 + LABEL_GAP;
    });
    if (fits) return shown;
  }
  return placed.slice(0, 1);
}

/**
 * The sizes `labels` are drawn at in `group` (with the font its CSS gives a text, or one of `className`), or null
 * without a layout. The box, because WebKit leaves the letter spacing out of the text length; the length first,
 * because the box of a text that is not displayed is an error in some browsers.
 */
export function measureTexts(group: Element | null | undefined, labels: readonly string[], className = ''): { widths: number[]; height: number; ascent: number } | null {
  if (!group) return null;
  // All are added before the first is read: one layout, however many labels.
  const probes = new Map<string, SVGTextElement>();
  for (const label of labels) {
    if (label === '' || probes.has(label)) continue;
    const probe = group.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'text');
    if (className) probe.setAttribute('class', className);
    probe.textContent = label;
    probes.set(label, probe);
  }
  group.append(...probes.values());
  const widths = new Map<string, number>();
  let height = 0;
  let ascent = 0;
  for (const [label, probe] of probes) {
    const box = probe.getComputedTextLength?.() ? probe.getBBox() : null;
    widths.set(label, box?.width ?? 0);
    height = Math.max(height, box?.height ?? 0);
    ascent = Math.max(ascent, -(box?.y ?? 0));
  }
  for (const probe of probes.values()) probe.remove();
  return widths.size === 0 || height > 0 ? { widths: labels.map((label) => widths.get(label) ?? 0), height, ascent } : null;
}

/** `text`, `natural` pixels wide, cut to about `room` pixels with an ellipsis where it is wider. */
export function shorten(text: string, natural: number, room: number): string {
  return natural > room ? `${text.slice(0, Math.max(1, Math.floor((text.length * room) / natural) - 1)).trimEnd()}…` : text;
}

/**
 * Where labels centred on `ys` go so that none is nearer than `gap` to the next, all between `min` and `max`: labels
 * that are too close move apart evenly and keep their order. There must be room for all of them.
 */
export function spreadLabels(ys: readonly number[], gap: number, min: number, max: number): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a]! - ys[b]!);
  const groups: Array<{ items: number[]; first: number }> = [];
  const place = (items: number[]) => {
    const mean = items.reduce((sum, i, k) => sum + ys[i]! - k * gap, 0) / items.length;
    return { items, first: Math.max(min, Math.min(max - (items.length - 1) * gap, mean)) };
  };
  for (const i of order) {
    let group = place([i]);
    for (let prev = groups[groups.length - 1]; prev && prev.first + prev.items.length * gap > group.first; prev = groups[groups.length - 1]) {
      groups.pop();
      group = place([...prev.items, ...group.items]);
    }
    groups.push(group);
  }
  const out = [...ys];
  for (const { items, first } of groups) items.forEach((i, k) => (out[i] = first + k * gap));
  return out;
}

/**
 * Keeps a chart's drawing at the size of its box, so that one unit of the SVG is one CSS pixel and text is as
 * large as its `font-size` says, and measures the axis labels with the font the theme gives them.
 *
 * One `ResizeObserver` watches the rendered `<svg>`; a report is applied in the next animation frame, never in
 * the callback (WebKit settles a height capped by the container in a second layout, and a drawing changed in
 * between is logged as a "ResizeObserver loop"). The SVG's height does not depend on its width, so nothing
 * around the chart moves when the drawing follows.
 */
export class ChartBox implements ReactiveController {
  width = FALLBACK_WIDTH;
  /** The box's height where a container keeps it lower than the chart's `height`. */
  private _maxHeight = Infinity;
  private _svg: SVGSVGElement | null = null;
  private _observer: ResizeObserver | null = null;
  /** Whether the box has been measured since the chart was connected. */
  private _sized = false;
  private _frame = 0;
  private _x: readonly string[] = [];
  private _y: readonly string[] = [];
  private _ends: readonly string[] = [];
  private _values: readonly string[] = [];
  /** The labels last measured; `widths` is null when they had no layout. */
  private _measured: { key: string; widths: LabelWidths | null } | null = null;
  private _awaitingFonts = false;

  /** `prefix` is the class prefix of the chart's groups, such as `void-bar-chart`; `endsGroup` names that of its printed values. */
  constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _prefix: string,
    private readonly _endsGroup = 'latest',
  ) {
    _host.addController(this);
  }

  /** The height to draw at for a chart whose `height` is `height`. */
  height(height: number): number {
    return Math.min(height, this._maxHeight);
  }

  /**
   * The widths of these labels, or null until they have been measured (another render follows then). `ends` are the
   * values in the chart's group of printed values, `values` those a line chart prints beside its points.
   */
  labels(x: readonly string[], y: readonly string[], ends: readonly string[] = [], values: readonly string[] = []): LabelWidths | null {
    this._x = x;
    this._y = y;
    this._ends = ends;
    this._values = values;
    return this._measured?.key === this._key() ? this._measured.widths : null;
  }

  /** The widths `texts` have as X labels, now: for texts that depend on the widths {@link labels} gave. */
  measure(texts: readonly string[]): readonly number[] {
    if (texts.length === 0) return [];
    return measureTexts(this._svg?.querySelector(`.${this._prefix}-x-axis`), texts)?.widths ?? texts.map(() => 0);
  }

  hostConnected(): void {
    this._watch();
  }

  hostUpdated(): void {
    this._watch();
    if (this._sized && this._measured?.key !== this._key() && this._measure()) this._host.requestUpdate();
  }

  hostDisconnected(): void {
    this._observer?.disconnect();
    cancelAnimationFrame(this._frame);
    this._svg = null;
    this._sized = false;
  }

  private _key(): string {
    return JSON.stringify([this._x, this._y, this._ends, this._values]);
  }

  /** Observes the rendered SVG (the empty chart and the drawn one are different elements). */
  private _watch(): void {
    const svg = this._host.querySelector<SVGSVGElement>(':scope > svg');
    if (svg === this._svg || typeof ResizeObserver === 'undefined') return;
    this._observer?.disconnect();
    this._svg = svg;
    this._observer ??= new ResizeObserver((entries) => this._report(entries[entries.length - 1]!.contentRect));
    if (svg) this._observer.observe(svg);
  }

  private _report(box: DOMRectReadOnly): void {
    cancelAnimationFrame(this._frame);
    // Not displayed: keep the last size.
    if (box.width === 0 || box.height === 0) return;
    this._frame = requestAnimationFrame(() => this._apply(box));
  }

  private _apply(box: DOMRectReadOnly): void {
    const height = Number(this._svg?.getAttribute('height'));
    this._sized = true;
    this.width = box.width;
    this._maxHeight = box.height < height - 0.5 ? box.height : Infinity;
    // Not in a drawing stretched from its width before: Firefox gives texts, above all joined letters, another width there.
    if (this._svg?.viewBox?.baseVal) this._svg.viewBox.baseVal.width = box.width;
    // The font can differ at another width (a media query), and a chart that was hidden has no widths yet.
    this._measure();
    this._host.requestUpdate();
  }

  /** Measures the current labels in their axis groups; whether they have a layout. */
  private _measure(): boolean {
    const sizes = (group: string, labels: readonly string[]) => measureTexts(this._svg?.querySelector(`.${this._prefix}-${group}`), labels);
    const x = sizes('x-axis', this._x);
    const y = sizes('y-axis', this._y);
    const ends = this._ends.length > 0 ? sizes(this._endsGroup, this._ends) : { widths: [], height: 0 };
    const values = this._values.length > 0 ? sizes('values', this._values) : { widths: [], height: 0, ascent: 0 };
    const widths = x && y && ends && values
      ? { x: x.widths, y: y.widths, ends: ends.widths, endHeight: ends.height, xHeight: x.height, values: values.widths, valueHeight: values.height, valueAscent: values.ascent }
      : null;
    this._measured = { key: this._key(), widths };
    // Measured in a fallback font: once more with the real one.
    const fonts = this._host.ownerDocument.fonts;
    if (widths && fonts?.status === 'loading' && !this._awaitingFonts) {
      this._awaitingFonts = true;
      void fonts.ready.then(() => {
        this._awaitingFonts = false;
        if (this._svg && this._measure()) this._host.requestUpdate();
      });
    }
    return !!widths;
  }
}
