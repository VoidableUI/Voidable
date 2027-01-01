import { nothing, svg, type SVGTemplateResult } from 'lit';
import { styleProps } from '../../style-props.js';
import { EDGE, TICK_HEIGHT, placeLabels, plotArea, thinTicks, type LabelWidths, type Plot, type ValueRoom } from './axis.js';
import { countsFromLast, isSequence } from './names.js';
import type { LinearScale } from './scale.js';

/** How far a label is turned, in degrees: it runs down to the left. */
const ANGLE = 38;
const SIN = Math.sin((ANGLE * Math.PI) / 180);
const COS = Math.cos((ANGLE * Math.PI) / 180);

/** From the bottom of the plot to the centre of a point, its radius, and from its centre to the end of the text. */
const POINT = 9;
const RADIUS = 2.5;
const AWAY = 8;

/** The least space from one point to the next. */
const APART = 24;

/** The least part of the drawing the plot keeps; once the labels were flat for want of it, they wait for a little more. */
const LEAST = 0.5;
const LEAST_AGAIN = 0.6;
/** Slanted labels are flat again once labels this many times as wide would fit. */
const SLACK = 1.5;

/** Labels that are slanted: which of them are drawn, the plot above them, and where their points are. */
export interface Slant {
  plot: Plot;
  shown: number[];
  /** The centres of the points. */
  y: number;
  /** The height of a line of labels. */
  line: number;
}

export interface SlantOptions {
  width: number;
  height: number;
  /** How many bars or points the chart has. */
  count: number;
  /** Whether each has a band of the width, with its label in the middle, as bars do. */
  bands: boolean;
  room?: ValueRoom;
  locale: string;
}

type Mode = 'flat' | 'slanted' | 'low';

/**
 * Decides whether the labels of a chart are slanted: those of a sequence that do not all fit beside each other. While
 * labels are added one by one it does not change its mind back and forth, although each is a little wider or narrower
 * than the one before.
 */
export class SlantedLabels {
  private _key: unknown[] = [];
  private _last: { mode: Mode; width: number; height: number; count: number } | null = null;
  private _slant: Slant | null = null;

  /** The slanted labels, or null where they are flat. `measured` is a new object whenever the labels were measured. */
  fit(labels: readonly string[], widths: LabelWidths, measured: object, o: SlantOptions): Slant | null {
    const key = [measured, o.width, o.height, o.count, o.room?.above, o.room?.below];
    if (key.some((part, i) => part !== this._key[i])) {
      this._key = key;
      const last = this._last;
      const live = last && last.width === o.width && last.height === o.height && Math.abs(last.count - o.count) <= 1;
      const before = live ? last.mode : 'flat';
      this._slant = null;
      let mode: Mode = 'flat';
      if (!fitsFlat(labels, widths, o, before === 'flat' ? 1 : SLACK) && isSequence(labels, o.locale)) {
        this._slant = slantLabels(labels, widths, o, before === 'low' ? LEAST_AGAIN : LEAST);
        mode = this._slant ? 'slanted' : 'low';
      }
      this._last = { mode, width: o.width, height: o.height, count: o.count };
    }
    return this._slant;
  }
}

/** Where the label at `index` is between the two ends of the plot, from 0 to 1. */
const along = (index: number, { count, bands }: SlantOptions) => (bands ? (index + 0.5) / count : count > 1 ? index / (count - 1) : 0.5);

function fitsFlat(labels: readonly string[], widths: LabelWidths, o: SlantOptions, slack: number): boolean {
  const plot = plotArea(o.width, o.height, widths, o.bands ? o.count : 0, o.room);
  const centres = labels.map((_, i) => plot.left + plot.innerWidth * along(i, o));
  const wide = slack === 1 ? widths.x : widths.x.map((w) => w * slack);
  return placeLabels(labels, centres, wide, o.width).length === labels.filter((label) => label !== '').length;
}

/**
 * Every second label, or every third, fourth, ..., so that the points are far enough apart for the lines of text not to
 * touch. The left margin holds what of the first one reaches past the numbers of the value axis. Null where the plot
 * would keep less than `least` of the drawing.
 */
export function slantLabels(labels: readonly string[], widths: LabelWidths, o: SlantOptions, least = LEAST): Slant | null {
  const all = labels.flatMap((label, i) => (label === '' ? [] : [i]));
  const line = widths.xHeight ?? 0;
  // Large text keeps clear of the lowest number of the value axis.
  const point = Math.max(POINT, Math.round(line * 0.45));
  // By the widest label, also where that is not drawn: the plot then stays where it is while the labels move on.
  const length = AWAY + Math.max(0, ...widths.x);
  const plot = plotArea(o.width, o.height, { ...widths, x: [] }, 0, o.room);
  const bottom = plot.top + plot.innerHeight + (o.room?.below ?? 0);
  const reach = length * COS + (line / 2) * SIN + EDGE;
  const innerHeight = plot.innerHeight - Math.max(0, Math.ceil(bottom + point + length * SIN + (line / 2) * COS + EDGE - o.height));
  if (innerHeight < o.height * least) return null;

  const right = plot.left + plot.innerWidth;
  const apart = Math.max(APART, line / SIN);
  const fromLast = countsFromLast(labels, o.locale);
  for (let every = 2; ; every++) {
    const shown = all.filter((_, i) => (fromLast ? all.length - 1 - i : i) % every === 0);
    const first = along(shown[0]!, o);
    const left = first < 1 ? Math.max(plot.left, Math.ceil((reach - first * right) / (1 - first))) : plot.left;
    const innerWidth = right - left;
    // Each step leaves fewer labels; the last one alone is always far enough from the others.
    if (shown.length > 1 && shown.some((index, i) => i > 0 && (along(index, o) - along(shown[i - 1]!, o)) * innerWidth < apart)) continue;
    if (innerWidth < o.width * LEAST || left + innerWidth * first < reach) return null;
    return { plot: { ...plot, left, innerWidth, innerHeight }, shown, y: plot.top + innerHeight + (o.room?.below ?? 0) + point, line };
  }
}

/** The ticks that are drawn: the plot over slanted labels is lower than the one their number was chosen for. */
export function slantedTicks(slant: Slant | null | undefined, ticks: readonly number[], scale: LinearScale): Array<{ tick: number; index: number }> {
  const apart = ticks.length > 1 ? Math.abs(scale.scale(ticks[1]!) - scale.scale(ticks[0]!)) : 0;
  const drawn = slant ? thinTicks(ticks, apart, Math.max(TICK_HEIGHT, slant.line)) : null;
  return ticks.flatMap((tick, index) => (!drawn || drawn[index] ? [{ tick, index }] : []));
}

/**
 * Draws the labels, each with a point under the bar or the point of the line it belongs to. `centre` is where that is,
 * `active` the one being read, and `color` its colour. `prefix` is the class prefix of the chart.
 */
export function slantedAxis(
  prefix: string, labels: readonly string[], { shown, y }: Slant,
  centre: (index: number) => number, active: number | null, color: (index: number) => string,
): SVGTemplateResult {
  return svg`<g class="${prefix}-x-axis" data-slanted>
    ${shown.map((index) => {
      const x = centre(index);
      const read = index === active;
      return svg`<circle class="${prefix}-x-point" cx=${x} cy=${y} r=${RADIUS} data-active=${read ? '' : nothing} style=${styleProps({ '--series-color': read ? color(index) : undefined })}></circle>
        <text x=${x - AWAY} y=${y} dy="0.35em" text-anchor="end" transform="rotate(${-ANGLE} ${x} ${y})" data-active=${read ? '' : nothing}>${labels[index]}</text>`;
    })}
  </g>`;
}
