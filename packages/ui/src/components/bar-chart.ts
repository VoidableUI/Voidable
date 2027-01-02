import { html, svg, nothing } from 'lit';
import { styleProps } from '../style-props.js';
import { VoidElement } from '../base.js';
import { msg } from '../messages.js';
import { property, state } from 'lit/decorators.js';
import { LinearScale, BandScale, fitScale } from './charts/scale.js';
import { barPath } from './charts/shape.js';
import { ChartBox, END_GAP, placeLabels, plotArea, shorten, tickCount, valueRoom, VALUE_GAP, type LabelWidths, type Plot, type ValueRoom } from './charts/axis.js';
import { fitNames, isSequence } from './charts/names.js';
import { SlantedLabels, slantedAxis, slantedTicks, type Slant } from './charts/slant.js';
import { LEGEND_HEIGHT, legend, seriesColor } from './charts/legend.js';
import { PointReader, ReadingBox, type Reading } from './charts/reading.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { chartKeys } from '../keymaps/chart.js';
import { guard } from 'lit/directives/guard.js';
import { useProjection } from '../projection.js';
import { readChartInput, normalizeSeriesData, dataTable, seriesTable, pointTexts, spokenPoint, chartLocale, type ChartSource } from './charts/data.js';
import { durationToken, numberToken } from './charts/motion.js';
import { formatTicks, formatValue } from './charts/format.js';
import { DASH, drawn, isMissing, axisWords, seriesWords, OwnTexts, type ChartValue } from './charts/words.js';

useProjection();

export interface BarChartSeries {
  name: string;
  /** One for each label; `null` where there is no value. */
  values: ChartValue[];
  /** The texts of the values, index-aligned with `values`: what is read in place of each number, such as `1 h 22 min`.
      An entry that is left out or `null` has its number. */
  texts?: Array<string | null | undefined>;
  /** Series-wide color. Falls back to the rotating palette when omitted. */
  color?: string;
  /** Per-bar color override, index-aligned with `values`. Use a sparse array
      (or `undefined`s) to override only specific bars; the rest fall back to
      `series.color` or the palette. */
  colors?: Array<string | undefined>;
}

export interface BarChartData {
  series: BarChartSeries[];
  labels?: string[];
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

/** The widest bar of a chart, and the space between the bars of a group, in pixels. */
const WIDEST = 28;
const GAP = 2;
/** From one stroke of a `ticks` bar to the next; the theme draws each half as long. */
const TICK = 4;
/** The height a bar on its side has with the space around it, and the space between two groups of them. */
const ROW = 16;
const ROW_GAP = 8;

const bandsOf = ({ left, innerWidth }: Plot, count: number) => new BandScale(count, [left, left + innerWidth], 0.3);

/** The least height of the plot that still gives up room for a second line of names. */
const LEAST_PLOT = 48;
/** From the baseline of one line of a name to the next, as a part of the height of a line. */
const LEADING = 0.95;

/**
 * Bar chart for comparing categories and series, drawn in SVG with animated bars. Give it `data`
 * (`{ series: [{ name, values }], labels }`) as the `data` property or as JSON in the `data` attribute, so
 * server-rendered markup draws it with no script; it has no children. The value axis runs from zero to the first round step past the data, and a
 * legend names the series when there is more than one. `orientation="horizontal"` lays the bars on their side, with
 * the value of each at the end of its row: use it for many or long names. The values of a
 * group are shown exactly as in the data (`5,460`, where the chart prints `5.5k`) under the mouse or a finger, and with the
 * arrow keys, Home, End and Escape while the drawing has focus: it is one tab stop, a `slider` that speaks them. A
 * visually hidden data table (captioned with `aria-label`) carries all values for assistive technology; add
 * `show-table` to show the table below the chart too.
 */
export class VoidBarChart extends VoidElement {
  /** Key bindings for reading the bars, as JSON; `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = chartKeys;

  /**
   * Height of the chart in pixels. Defaults to 220. The width fills the container, and the chart is drawn at
   * that width: its text has the same size in a narrow and a wide one. Where the labels along the
   * horizontal axis do not fit beside each other, names are broken over two lines or shortened with an ellipsis, and
   * dates, times and numbers are slanted: every second, third, ... bar has one, with a point under it. They take
   * their room from the bars; a chart too low for them keeps them flat. The legend is part of the
   * height. With `orientation="horizontal"` the chart is higher than this where its rows need more room.
   */
  @property({ type: Number, reflect: true }) height = 220;
  /**
   * Print each bar's value above it (below it for a negative value), abbreviated above 1000 (`1.2k`). The
   * numbers take their room from the drawing: the axis stays as it is, and the bars are a little shorter. Bars on
   * their side always have their value at the end of the row.
   */
  @property({ type: Boolean, attribute: 'show-value', reflect: true }) showValue = false;
  /**
   * How bars are drawn: `filled` (default, solid: the one to use when in doubt), `ticks` (fine strokes up to the
   * value and pale ones for the rest of the scale: for readings against a limit, such as load or capacity),
   * `outline` (tinted fill with a border) or `wireframe` (border only).
   */
  @property({ reflect: true }) variant: 'filled' | 'outline' | 'wireframe' | 'ticks' = 'filled';
  /**
   * The direction of the bars: `vertical` (default, upright: for a few categories or periods in order) or
   * `horizontal` (thin bars on their side, with the name before each row and the value at its end, and no value
   * axis: for ranked lists, and for many or long names, which are shortened or left out under upright
   * bars). Every `variant` works in both.
   */
  @property({ reflect: true }) orientation: 'vertical' | 'horizontal' = 'vertical';
  /**
   * Accessible name of the chart, such as `Revenue by quarter`; it is also the caption of the data table.
   * Set it: a drawing has no text that could name it.
   */
  @property({ attribute: 'aria-label' }) ariaLabel = '';
  /**
   * Show the data table (one row per category, one column per series) below the chart. The table is always
   * there for assistive technology; this makes it visible too.
   */
  @property({ type: Boolean, attribute: 'show-table', reflect: true }) showTable = false;

  /**
   * How a value is written wherever it is read: the box of the point being read, the printed values, the data table
   * and what a screen reader says. A function of the value that returns its text, such as `(hours) => "1 h 22 min"`;
   * set it from a script (`chart.formatValue = hours`). It gets the numbers of the data, never one on its way in an
   * animation, and never a missing one (see `missing-text`). An empty text leaves the number. In markup, write the
   * texts beside the values in `data` (`"texts":["1 h 22 min"]`); they win over the function.
   * @default null
   */
  @property({ attribute: false }) formatValue: ((value: number) => string) | null = null;
  /**
   * How the labels of the value axis are written: a function of the tick that returns its text. Without it they are
   * short numbers, also with `formatValue`: a tick is a round number that need not be in the data, and a long text
   * takes its width from the plot.
   * @default null
   */
  @property({ attribute: false }) formatAxis: ((tick: number) => string) | null = null;
  /**
   * What is read for a value that is missing (`null` in `data`), such as `Not known yet`: in the box, the printed
   * values, the data table and by a screen reader. Without it that is a dash; a text beside the missing value in
   * `data` is for that one. No bar is drawn for it either way.
   */
  @property({ attribute: 'missing-text' }) missingText = '';

  /** Leave out the legend, which names the series above the chart when there is more than one. */
  @property({ type: Boolean, attribute: 'hide-legend', reflect: true }) hideLegend = false;

  /**
   * Delay in milliseconds between the bars as they animate in, one after another. Without it the theme's
   * `--void-stagger-chart-bars` applies; `stagger="0"` animates them together.
   */
  @property({ type: Number }) stagger: number | null = null;

  private _box = new ChartBox(this, 'void-bar-chart', 'values');
  private _reader = new PointReader(this, {
    count: () => this._groups(),
    at: (x, y, nearest) => this._groupAt(x, y, nearest),
    down: () => this.orientation === 'horizontal',
  });
  private _reading = new ReadingBox(this, 'void-bar-chart');
  /** The plot as last drawn, to find the bars under the mouse. */
  private _plot: Plot | null = null;
  /** The lines of the names as last fitted, where they go, and what they were fitted for. */
  private _names: { key: unknown[]; at: number[]; lines: string[][] | null } | null = null;
  private _slanted = new SlantedLabels();
  /** The theme's corner radius, in pixels. */
  private _radius = 0;
  private _words = new OwnTexts<Array<Array<string | null>>>();
  private _data: BarChartData = { series: [] };

  private _source: ChartSource = { text: null };
  private _entered = false;

  /**
   * The chart's data: `{ series: [{ name, values, texts?, color?, colors? }], labels? }`. `values` are aligned with
   * `labels` (the category names along the axis); `color` colours a whole series and `colors` overrides single
   * bars; `texts` are read in place of the numbers (`1 h 22 min`). Negative values are bars below a zero baseline: the value axis then spans the lowest value as
   * well, and a baseline is drawn at zero. Give it as a property (assign a new object to update the chart
   * and animate to it) or as JSON in the `data` attribute: `<void-bar-chart data='{"series":[{"name":"Sales","values":[3,5]}],"labels":["Mon","Tue"]}'>`.
   * Invalid JSON draws nothing and is reported by `@voidable/ui/dev`. The property is not reflected to the
   * attribute (the data can be large), and an attribute a server morph leaves unchanged does not animate again.
   * @default { series: [] }
   */
  @property({ attribute: 'data' })
  get data(): BarChartData { return this._data; }
  set data(input: BarChartData) {
    const r = readChartInput<BarChartData>(input, this._source, {
      attr: 'data',
      shape: '{"series":[{"name":"Sales","values":[3,5]}],"labels":["Mon","Tue"]}',
      empty: () => ({ series: [] }),
      normalize: normalizeSeriesData,
      warn: (subject, message) => this.reportDev('invalid-data', subject, message),
    });
    if (!r) return;
    const prev = new Map(this._display);
    this._data = r.value;
    this._refreshTargets();
    this.requestUpdate();
    // Before the entrance animation has started, it draws whatever is there.
    if (this._entered) this.updateComplete.then(() => this._startAnimation(prev));
  }

  @state() private _phase: 'pre' | 'animating' | 'idle' = 'pre';
  private _display = new Map<string, number>();
  private _targets = new Map<string, number>();
  private _animFrom = new Map<string, number>();
  private _animStart = 0;
  private _animDuration = 0;
  private _staggerMs = 0;
  private _rafHandle = 0;

  private _key(seriesIdx: number, barIdx: number) { return `${seriesIdx}-${barIdx}`; }

  private _refreshTargets() {
    this._targets.clear();
    this._data.series.forEach((s, si) => {
      s.values.forEach((v, bi) => this._targets.set(this._key(si, bi), Number.isFinite(v) ? v! : 0));
    });
  }

  connectedCallback() {
    super.connectedCallback();
    // A figure, not an image: an image's children are presentational and would hide the data table.
    this.setHostAttribute('role', 'figure');
    this._refreshTargets();
    requestAnimationFrame(() => { this._entered = true; this._startAnimation(new Map()); });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    cancelAnimationFrame(this._rafHandle);
  }

  private _startAnimation(prev: Map<string, number>) {
    cancelAnimationFrame(this._rafHandle);
    this._readRadius();
    const cs = getComputedStyle(this);
    const scale = numberToken(cs, '--void-anim-scale', 1);
    const baseDur = durationToken(cs, '--void-duration-chart-enter', 700);
    const baseStg = durationToken(cs, '--void-stagger-chart-bars', 40);
    this._animDuration = baseDur * scale;
    if (this.stagger === null || Number.isNaN(this.stagger)) {
      this._staggerMs = baseStg * scale;
    } else {
      this._staggerMs = this.stagger * scale;
    }
    this._animFrom = prev;
    this._animStart = performance.now();

    if (this._animDuration <= 0) {
      this._display = new Map(this._targets);
      this._phase = 'idle';
      this.requestUpdate();
      return;
    }
    this._phase = 'animating';
    this._rafHandle = requestAnimationFrame(this._tick);
  }

  private _tick = (now: number) => {
    const elapsed = now - this._animStart;
    let inFlight = false;
    for (const [key, target] of this._targets) {
      const [, biStr] = key.split('-');
      const barIdx = Number(biStr);
      const localStart = barIdx * this._staggerMs;
      const localEnd = localStart + this._animDuration;
      const from = this._animFrom.get(key) ?? 0;
      if (elapsed <= localStart) {
        this._display.set(key, from);
        inFlight = true;
      } else if (elapsed >= localEnd) {
        this._display.set(key, target);
      } else {
        const t = (elapsed - localStart) / this._animDuration;
        this._display.set(key, from + (target - from) * easeOutCubic(t));
        inFlight = true;
      }
    }
    this.requestUpdate();
    if (inFlight) {
      this._rafHandle = requestAnimationFrame(this._tick);
    } else {
      this._phase = 'idle';
    }
  };

  /** How many groups of bars can be read; one alone has nothing to move to. */
  private _groups(): number {
    const count = Math.max(0, ...this._data.series.map(s => s.values.length));
    return count > 1 ? count : 0;
  }

  private _groupAt(clientX: number, clientY: number, nearest: boolean): number | null {
    const plot = this._plot;
    const count = this._groups();
    const rect = this.querySelector('svg')?.getBoundingClientRect();
    if (!plot || !rect || count === 0 || rect.width === 0) return null;
    if (clientY < rect.top || clientY > rect.top + rect.height) return null;
    // The place in the drawing's coordinates: the same pixels, unless an ancestor is scaled.
    const at = this.orientation === 'horizontal'
      ? (clientY - rect.top) / rect.height
      : (((clientX - rect.left) / rect.width) * plot.width - plot.left) / (plot.innerWidth || 1);
    if (!nearest && (at < 0 || at > 1)) return null;
    return Math.max(0, Math.min(count - 1, Math.floor(at * count)));
  }

  render() {
    const { series } = this._data;
    const width = this._box.width;
    if (series.length === 0) {
      return html`<svg width="100%" height=${this.height} viewBox="0 0 ${width} ${this._box.height(this.height)}" preserveAspectRatio="none" aria-hidden="true"></svg>`;
    }
    if (this._phase !== 'animating') this._readRadius();
    const names = this.hideLegend ? nothing : legend('void-bar-chart', series);
    // The legend takes its line from the chart's height, but never the little a low chart has.
    const room = names === nothing ? this.height : Math.max(this.height - LEGEND_HEIGHT, Math.min(this.height, 96));
    const count = Math.max(...series.map(s => s.values.length));
    const { height, drawing } = this.orientation === 'horizontal' ? this._rows(width, room, count) : this._columns(width, room, count);
    const readable = this._groups() > 0;

    return html`
      ${names}
      <svg
        width="100%"
        height=${height}
        viewBox="0 0 ${width} ${this._box.height(height)}"
        preserveAspectRatio="none"
        aria-hidden=${readable ? nothing : 'true'}
        role=${readable ? 'slider' : nothing}
        tabindex=${readable ? '0' : nothing}
        aria-label=${readable ? this._label() : nothing}
        aria-orientation=${readable && this.orientation === 'horizontal' ? 'vertical' : nothing}
        aria-valuemin=${readable ? 1 : nothing}
        aria-valuemax=${readable ? count : nothing}
        aria-valuenow=${readable ? this._reader.position + 1 : nothing}
        aria-valuetext=${readable ? this._spoken(this._reader.position) : nothing}
        data-phase=${this._phase}
      ><g aria-hidden="true">${drawing}</g></svg>
      ${this._table()}
    `;
  }

  /** The page's words for every value, or null where the chart writes the number. */
  private get _own(): Array<Array<string | null>> {
    return this._words.get([this._data, this.formatValue, this.missingText], () => seriesWords(this, this._data.series));
  }

  /** Whether there is no value here: nothing is drawn for it. */
  private _missing(si: number, i: number): boolean {
    return isMissing(this._data.series[si]!.values[i]);
  }

  private _shown(si: number, bi: number): number {
    return this._missing(si, bi) ? 0 : this._display.get(this._key(si, bi)) ?? 0;
  }

  /**
   * One bar from `zero` to `end`, `thick` wide from `side` on. `limit` is the end of the scale on its side of zero:
   * how far the pale strokes of a `ticks` bar go.
   */
  private _bar(si: number, bi: number, zero: number, end: number, limit: number, side: number, thick: number) {
    const horizontal = this.orientation === 'horizontal';
    const active = this._reader.active;
    const dim = active !== null && active !== bi ? '' : nothing;
    const style = styleProps({ '--series-color': this._data.series[si]!.colors?.[bi] });
    // A value other than zero is never drawn as nothing.
    if (end !== zero && Math.abs(end - zero) < 1) end = zero + Math.sign(end - zero);
    if (this.variant !== 'ticks') {
      return svg`<path class="void-bar-chart-bar" data-dim=${dim} style=${style} d=${barPath(zero, end, side, thick, this._radius, horizontal)}></path>`;
    }
    const length = Math.abs(end - zero);
    const up = Math.sign(end - zero);
    const line = (name: string, from: number, to: number) => {
      const across = side + thick / 2;
      return horizontal
        ? svg`<line class="void-bar-chart-${name}" x1=${from} x2=${to} y1=${across} y2=${across} stroke-width=${thick}></line>`
        : svg`<line class="void-bar-chart-${name}" x1=${across} x2=${across} y1=${from} y2=${to} stroke-width=${thick}></line>`;
    };
    // Whole strokes from zero on, then one that ends at the exact value. A bar too short for both is solid.
    const strokes = Math.floor((length - 1) / TICK);
    return svg`<g data-dim=${dim} style=${style}>
      ${line('rest', zero, limit)}
      ${line('bar', zero, strokes > 0 ? zero + up * (strokes * TICK - TICK / 2) : zero)}
      ${line('cap', strokes > 0 ? end - up * (TICK / 2) : zero, end)}
    </g>`;
  }

  /** The bars upright, over a value axis. */
  private _columns(width: number, svgHeight: number, count: number) {
    const { series, labels = [] } = this._data;
    const height = this._box.height(svgHeight);
    const allValues = series.flatMap(s => s.values).filter((v): v is number => Number.isFinite(v));
    // The printed values take their room from the drawing: a longer axis would make every bar shorter.
    const negative = allValues.some(v => v < 0);
    // Bars grow from zero: up for positive values, down for negative ones.
    const { min, max, ticks: yTicks } = fitScale(allValues, tickCount(height, this.showValue ? valueRoom(negative) : undefined));
    const xLabels = labels.slice(0, count);
    const yLabels = axisWords(this.formatAxis, yTicks, formatTicks(yTicks));
    const widths = this._box.labels(xLabels, yLabels, this.showValue ? this._texts() : []);
    const room = this.showValue ? valueRoom(negative, widths?.endHeight) : undefined;
    const { plot, shownLabels, leading, slant } = this._labelled(xLabels, widths, count, width, height, room);
    this._plot = plot;
    const { top, left, innerWidth, innerHeight } = plot;
    const yScale = new LinearScale([min, max], [top + innerHeight, top]);
    const zero = yScale.scale(0);
    const drawnTicks = slantedTicks(slant, yTicks, yScale);
    const xScale = bandsOf(plot, count);
    const centre = (bi: number) => xScale.scale(bi) + xScale.bandwidth / 2;
    const labelY = top + innerHeight + (room?.below ?? 0) + 18;

    // The bars of a group are beside each other in the middle of its band, apart enough for their values.
    const most = xScale.bandwidth / series.length;
    const thick = Math.min(WIDEST, Math.max(most - GAP, most / 2));
    const pitch = Math.min(most, Math.max(thick + GAP, ...(widths?.ends ?? []).map(w => w + GAP * 2)));
    const group = pitch * (series.length - 1) + thick;
    const side = (si: number, bi: number) => centre(bi) - group / 2 + si * pitch;
    const active = this._reader.active;

    return { height: svgHeight, drawing: svg`
      <g class="void-bar-chart-grid">
        ${drawnTicks.map(({ tick }) => svg`<line x1=${left} x2=${left + innerWidth} y1=${yScale.scale(tick)} y2=${yScale.scale(tick)}></line>`)}
      </g>
      <g class="void-bar-chart-y-axis">
        ${drawnTicks.map(({ tick, index }) => svg`<text x=${left - 8} y=${yScale.scale(tick)} dy="0.32em" text-anchor="end">${yLabels[index]}</text>`)}
      </g>
      ${series.map((s, si) => svg`<g class="void-bar-chart-series" style=${styleProps({ '--series-color': seriesColor(s, si) })}>
        ${s.values.map((v, bi) => this._missing(si, bi) ? nothing : this._bar(si, bi, zero, yScale.scale(this._shown(si, bi)), yScale.scale(v! < 0 || max === 0 ? min : max), side(si, bi), thick))}
      </g>`)}
      <line class="void-bar-chart-baseline" x1=${left} x2=${left + innerWidth} y1=${zero} y2=${zero}></line>
      ${this.showValue ? series.map((s, si) => svg`<g class="void-bar-chart-values">
        ${s.values.map((_, bi) => {
          const shown = this._shown(si, bi);
          const y = yScale.scale(shown) + (shown < 0 ? room?.drop ?? 0 : -VALUE_GAP);
          return svg`<text x=${side(si, bi) + thick / 2} y=${y} text-anchor="middle">${this._text(si, bi)}</text>`;
        })}
      </g>`) : nothing}
      ${slant ? slantedAxis('void-bar-chart', xLabels, slant, centre, active, (bi) => series[0]!.colors?.[bi] ?? seriesColor(series[0]!, 0)) : svg`<g class="void-bar-chart-x-axis">
        ${shownLabels.map(({ x, lines: [first, second] }) => svg`<text x=${x} y=${labelY} text-anchor="middle">${second === undefined ? first
          // The space has a place of its own: the text is still one of words, and each line is in the middle.
          : svg`<tspan>${first}</tspan><tspan x=${x}> </tspan><tspan x=${x} y=${labelY + leading}>${second}</tspan>`}</text>`)}
      </g>`}
      ${this._reading.render(active === null ? null : { ...this._readingAt(active), x: centre(active), half: group / 2, top, bottom: top + innerHeight, width })}
    ` };
  }

  /**
   * The plot, and the lines of the labels under it. Where they do not all fit in one line, every name keeps its place
   * and the plot gives up the height of a second line; of more names than there is room for some are left out, and
   * those of a sequence are slanted.
   */
  private _labelled(labels: string[], widths: LabelWidths | null, count: number, width: number, height: number, room?: ValueRoom): {
    plot: Plot; leading: number; shownLabels: Array<{ x: number; lines: string[] }>; slant?: Slant;
  } {
    const centres = (plot: Plot) => {
      const bands = bandsOf(plot, count);
      return labels.map((_, i) => bands.scale(i) + bands.bandwidth / 2);
    };
    const plot = plotArea(width, height, widths && { x: widths.x, y: widths.y }, count, room);
    const placed = placeLabels(labels, centres(plot), widths?.x ?? null, width);
    const slant = widths && this._slanted.fit(labels, { x: widths.x, y: widths.y, xHeight: widths.xHeight }, widths, { width, height, count, bands: true, room, locale: chartLocale(this) });
    if (slant) return { plot: slant.plot, leading: 0, shownLabels: [], slant };
    const plain = { plot, leading: 0, shownLabels: placed.map(({ index, x }) => ({ x, lines: [labels[index]!] })) };
    if (!widths || placed.length === labels.filter((label) => label !== '').length) return plain;

    const leading = Math.ceil((widths.xHeight ?? 0) * LEADING);
    const most = plot.innerHeight - leading >= LEAST_PLOT ? 2 : 1;
    // The widths are measured anew when the labels, their font or the size of the drawing change; a bar that grows changes nothing.
    const key = [widths, width, most, plot.left, plot.innerWidth];
    if (!this._names || key.some((part, i) => part !== this._names!.key[i])) {
      // The names are kept off the edges below, so the margins need no room for them.
      const at = centres(plotArea(width, height, { x: [], y: widths.y }, count, room));
      const lines = isSequence(labels, chartLocale(this)) ? null : fitNames(labels, at, widths.x, width, most, (texts) => this._box.measure(texts));
      this._names = { key, at, lines };
    }
    const { at, lines } = this._names;
    if (!lines) return plain;
    const two = lines.some((line) => line.length > 1);
    return {
      plot: plotArea(width, height - (two ? leading : 0), { x: [], y: widths.y }, count, room),
      leading,
      shownLabels: lines.flatMap((line, i) => (line.length > 0 ? [{ x: at[i]!, lines: line }] : [])),
    };
  }

  /** The bars on their side, one group to a row: its name, the bars, and their values at the end of the row. */
  private _rows(width: number, room: number, count: number) {
    const { series, labels = [] } = this._data;
    const names = labels.slice(0, count);
    const widths = this._box.labels(names, [], this._texts());
    const line = Math.max(ROW, Math.ceil(widths?.endHeight ?? 0));
    const svgHeight = Math.max(room, count * (series.length * line + ROW_GAP));
    const height = this._box.height(svgHeight);
    const nameRoom = Math.min(Math.ceil(Math.max(0, ...(widths?.x ?? names.map(() => width)))), Math.floor(width * 0.4));
    const left = nameRoom > 0 ? nameRoom + END_GAP : 1;
    const right = Math.max(left, width - Math.ceil(Math.max(0, ...(widths?.ends ?? [40]))) - END_GAP);
    this._plot = { width, height, top: 0, left, innerWidth: right - left, innerHeight: height };

    let low = 0;
    let high = 0;
    for (const v of series.flatMap(s => s.values)) if (Number.isFinite(v)) [low, high] = [Math.min(low, v!), Math.max(high, v!)];
    if (low === high) high = 1;
    const scale = new LinearScale([low, high], [left, right]);
    const zero = scale.scale(0);
    const row = height / count;
    const pitch = Math.min(row / series.length, line);
    const thick = Math.min(this.variant === 'ticks' ? 10 : this.variant === 'filled' ? 6 : 8, Math.max(pitch - 4, pitch / 2));
    const middle = (si: number, bi: number) => row * (bi + 0.5) + (si - (series.length - 1) / 2) * pitch;
    // In a container lower than its rows need: no name or value on top of another.
    const every = Math.ceil((line - 4) / row);
    const active = this._reader.active;

    return { height: svgHeight, drawing: svg`
      <g class="void-bar-chart-x-axis">
        ${names.map((name, i) => (i % every === 0 ? svg`<text x="0" y=${row * (i + 0.5)} dy="0.35em">${widths ? shorten(name, widths.x[i]!, nameRoom) : name}</text>` : nothing))}
      </g>
      <g class="void-bar-chart-y-axis"></g>
      ${series.map((s, si) => svg`<g class="void-bar-chart-series" style=${styleProps({ '--series-color': seriesColor(s, si) })}>
        ${s.values.map((v, bi) => {
          const end = scale.scale(this._shown(si, bi));
          // On both sides of the bar, not through it.
          const track = `M ${left} ${middle(si, bi)} H ${Math.min(zero, end)} M ${Math.max(zero, end)} ${middle(si, bi)} H ${right}`;
          return svg`
          ${this.variant === 'ticks' ? nothing : svg`<path class="void-bar-chart-track" d=${track}></path>`}
          ${this._missing(si, bi) ? nothing : this._bar(si, bi, zero, end, v! < 0 || high === 0 ? left : right, middle(si, bi) - thick / 2, thick)}`;
        })}
      </g>`)}
      <line class="void-bar-chart-baseline" x1=${zero} x2=${zero} y1="0" y2=${height}></line>
      <g class="void-bar-chart-values">
        ${series.map((s, si) => s.values.map((_, bi) => (pitch >= line - 4 ? svg`<text x=${width} y=${middle(si, bi)} dy="0.35em" text-anchor="end">${this._text(si, bi)}</text>` : nothing)))}
      </g>
      ${this._reading.render(active === null ? null : { ...this._readingAt(active), x: left, row: [row * active, row * (active + 1)], top: 0, bottom: height, width })}
    ` };
  }

  /** The printed value of a bar: the page's words for it, or the number as far as its animation has got. */
  private _text(si: number, bi: number, shown = this._shown(si, bi)): string {
    const own = this._own[si]![bi];
    if (own != null) return drawn(own);
    return this._missing(si, bi) ? DASH : formatValue(shown, this._targets.get(this._key(si, bi)));
  }

  /** Every value as it is printed at the end. */
  private _texts(): string[] {
    return [...new Set(this._data.series.flatMap((s, si) => s.values.map((v, bi) => this._text(si, bi, v ?? 0))))];
  }

  private _readRadius(): void {
    const svg = this.querySelector('svg');
    // The theme gives the drawing its radius as a border radius: a formula is a length only in a property that takes one.
    if (svg) this._radius = parseFloat(getComputedStyle(svg).borderTopLeftRadius) || 0;
  }

  private _label(): string {
    return this.ariaLabel || msg(this, 'chart.bar');
  }

  private _spoken(index: number) {
    return guard([this._data, this._own, index, chartLocale(this)], () => spokenPoint(this, this._data, index, this._own));
  }

  /** The name of a group and the values in it, as in the data also while the bars move. */
  private _readingAt(index: number): Pick<Reading, 'title' | 'rows'> {
    const { title, values } = pointTexts(this, this._data, index, this._own);
    // A series that has no value there is left out, unless the page has words for it or the box would be empty.
    const some = this._data.series.some((_, si) => !this._missing(si, index));
    return {
      title,
      rows: this._data.series.flatMap((s, si) => (this._missing(si, index) && some && this._own[si]![index] == null ? []
        : [{ name: s.name, text: drawn(values[si]!), color: s.colors?.[index] ?? seriesColor(s, si) }])),
    };
  }

  /** The data table for assistive technology (and `show-table`), from the data as given, not the animated state. */
  private _table() {
    const data = this._data;
    const label = this._label();
    return guard([data, this._own, label, chartLocale(this)], () =>
      dataTable('void-bar-chart-table', seriesTable(this, label, data.series, data.labels ?? [], this._own)));
  }
}

if (!customElements.get('void-bar-chart')) {
  customElements.define('void-bar-chart', VoidBarChart);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-bar-chart': VoidBarChart;
  }
}
