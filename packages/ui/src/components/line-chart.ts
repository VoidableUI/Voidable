import { html, svg, nothing } from 'lit';
import { styleProps } from '../style-props.js';
import { VoidElement } from '../base.js';
import { msg } from '../messages.js';
import { property, state } from 'lit/decorators.js';
import { LinearScale, fitScale } from './charts/scale.js';
import { linePath, areaPath, smoothLinePath, smoothLinePoints, smoothAreaPath } from './charts/shape.js';
import { ChartBox, END_GAP, placeLabels, plotArea, spreadLabels, tickCount, type LabelWidths, type Plot } from './charts/axis.js';
import { VALUE_RISE, placeValues, type ValuePlace, type ValueText } from './charts/values.js';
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

export interface LineChartSeries {
  name: string;
  /** One for each label; `null` where there is no value. */
  values: ChartValue[];
  /** The texts of the values, index-aligned with `values`: what is read in place of each number, such as `1 h 22 min`.
      An entry that is left out or `null` has its number. */
  texts?: Array<string | null | undefined>;
  color?: string;
}

export interface LineChartData {
  series: LineChartSeries[];
  labels?: string[];
}

/** Where everything goes: the plot, slanted labels, the room between the plot and its labels, and the printed values. */
interface Layout {
  plot: Plot;
  slant: Slant | null;
  below: number;
  /** One for each value of each series; null until their texts have been measured. */
  places: ValuePlace[][] | null;
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Line chart for trends over time with one or more series, linear or stepped, drawn in SVG with an animated
 * entry. Its scale fits the data, a legend names the series when there is more than one, and the latest value is
 * printed at the end of each line. The values at a point are shown exactly as in the data (`5,460`, where the chart prints `5.5k`) under the mouse or a finger, and with the arrow
 * keys, Home, End and Escape while the drawing has focus: it is one tab stop, a `slider` that speaks them. Give it `data` (`{ series: [{ name, values }], labels }`) as the `data` property or as JSON in the
 * `data` attribute, so server-rendered markup draws it with no script; it has no children. A visually hidden data
 * table (captioned with `aria-label`) carries all values for assistive technology; add `show-table` to show the
 * table below the chart too.
 */
export class VoidLineChart extends VoidElement {
  /** Key bindings for reading the points, as JSON; `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = chartKeys;

  /**
   * Height of the chart in pixels, with its legend on one line. Defaults to 220. The width fills the container, and the chart is drawn at
   * that width: its text has the same size in a narrow and a wide one, and where the labels along the
   * horizontal axis do not fit beside each other, only every second, third, ... one is drawn. Dates, times and
   * numbers are then slanted, with a point under the place on the line each belongs to. They take their room from
   * the plot; a chart too low for them keeps them flat.
   */
  @property({ type: Number, reflect: true }) height = 220;
  /**
   * Print each point's value above it, abbreviated above 1000 (`1.2k`), or beside or below it where the line is in the
   * way. The end of the line then has only its dot.
   */
  @property({ type: Boolean, attribute: 'show-value', reflect: true }) showValue = false;
  /**
   * How the area under the lines is drawn: `outline` (default, a light tint under the first series only),
   * `filled` (a stronger tint under every series) or `wireframe` (no area, just the lines).
   */
  @property({ reflect: true }) variant: 'filled' | 'outline' | 'wireframe' = 'outline';
  /**
   * How points are joined: `linear` (default; a curve that never goes past a point, or straight segments where
   * the theme has sharp corners) or `step` (a horizontal run, then a
   * vertical jump).
   */
  @property({ reflect: true }) interpolation: 'linear' | 'step' = 'linear';
  /**
   * Accessible name of the chart, such as `Visitors per day`; it is also the caption of the data table.
   * Set it: a drawing has no text that could name it.
   */
  @property({ attribute: 'aria-label' }) ariaLabel = '';
  /**
   * Show the data table (one row per point, one column per series) below the chart. The table is always
   * there for assistive technology; this makes it visible too.
   */
  @property({ type: Boolean, attribute: 'show-table', reflect: true }) showTable = false;

  /**
   * How a value is written wherever it is read: the box of the point being read, the printed values, the data table
   * and what a screen reader says, and the latest value at the end of a line. A function of the value that returns
   * its text, such as `(hours) => "1 h 22 min"`; set it from a script (`chart.formatValue = hours`). It gets the
   * numbers of the data, never one on its way in an animation, and never a missing one (see `missing-text`). An
   * empty text leaves the number. In markup, write the texts beside the values in `data` (`"texts":["1 h 22 min"]`);
   * they win over the function.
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
   * `data` is for that one. The line has a gap there either way.
   */
  @property({ attribute: 'missing-text' }) missingText = '';

  /** Leave out the legend, which names the series above the chart when there is more than one. */
  @property({ type: Boolean, attribute: 'hide-legend', reflect: true }) hideLegend = false;
  /** Leave out the dot and the latest value at the end of each line. */
  @property({ type: Boolean, attribute: 'hide-latest', reflect: true }) hideLatest = false;

  private _box = new ChartBox(this, 'void-line-chart');
  private _reader = new PointReader(this, { count: () => this._points(), at: (x, y, nearest) => this._pointAt(x, y, nearest) });
  private _reading = new ReadingBox(this, 'void-line-chart');
  /** The plot as last drawn, to find the point under the mouse. */
  private _plot: Plot | null = null;
  private _slanted = new SlantedLabels();
  private _words = new OwnTexts<Array<Array<string | null>>>();
  private _layouts = new OwnTexts<Layout>();
  private _data: LineChartData = { series: [] };
  private _source: ChartSource = { text: null };
  private _entered = false;

  /**
   * The chart's data: `{ series: [{ name, values, texts?, color? }], labels? }`. `values` are aligned with `labels`
   * (the names along the horizontal axis); `color` overrides a series' colour, and `texts` are read in place of the numbers (`1 h 22 min`). Give it as a property
   * (assign a new object to update the chart and animate to it) or as JSON in the `data` attribute:
   * `<void-line-chart data='{"series":[{"name":"Visitors","values":[3,5,4]}],"labels":["Mon","Tue","Wed"]}'>`.
   * Invalid JSON draws nothing and is reported by `@voidable/ui/dev`. The property is not reflected to the
   * attribute (the data can be large), and an attribute a server morph leaves unchanged does not animate again.
   * @default { series: [] }
   */
  @property({ attribute: 'data' })
  get data(): LineChartData { return this._data; }
  set data(input: LineChartData) {
    const r = readChartInput<LineChartData>(input, this._source, {
      attr: 'data',
      shape: '{"series":[{"name":"Visitors","values":[3,5,4]}],"labels":["Mon","Tue","Wed"]}',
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
    if (this._entered) this.updateComplete.then(() => this._startAnimation(prev, false));
  }

  @state() private _phase: 'pre' | 'animating' | 'idle' = 'pre';
  private _display = new Map<string, number>();
  private _targets = new Map<string, number>();
  private _animFrom = new Map<string, number>();
  private _animStart = 0;
  private _animDuration = 0;
  private _rafHandle = 0;
  private _reveal = 0;
  private _revealFrom = 0;

  private _key(si: number, pi: number) { return `${si}-${pi}`; }

  private _refreshTargets() {
    this._targets.clear();
    this._data.series.forEach((s, si) => {
      s.values.forEach((v, pi) => this._targets.set(this._key(si, pi), Number.isFinite(v) ? v! : 0));
    });
  }

  connectedCallback() {
    super.connectedCallback();
    // A figure, not an image: an image's children are presentational and would hide the data table.
    this.setHostAttribute('role', 'figure');
    this._refreshTargets();
    requestAnimationFrame(() => { this._entered = true; this._startAnimation(new Map(), true); });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    cancelAnimationFrame(this._rafHandle);
  }

  private _startAnimation(prev: Map<string, number>, isEntrance: boolean) {
    cancelAnimationFrame(this._rafHandle);
    const cs = getComputedStyle(this);
    const scale = numberToken(cs, '--void-anim-scale', 1);
    const baseDur = durationToken(cs, '--void-duration-chart-enter', 700);
    this._animDuration = baseDur * scale;
    this._animStart = performance.now();

    if (isEntrance) {
      // Entrance: line shape is already at target positions. Only the clip-path
      // reveals left-to-right. _display = _targets so the rendered path is fixed
      // in shape from the very first frame; only _reveal animates 0 → 1.
      this._display = new Map(this._targets);
      this._animFrom = new Map(this._targets);
      this._revealFrom = 0;
      this._reveal = 0;
    } else {
      // Data update: line stays fully revealed; point y-values morph old → new.
      this._animFrom = prev;
      this._revealFrom = 1;
      this._reveal = 1;
    }

    if (this._animDuration <= 0) {
      this._display = new Map(this._targets);
      this._reveal = 1;
      this._phase = 'idle';
      this.requestUpdate();
      return;
    }
    this._phase = 'animating';
    this._rafHandle = requestAnimationFrame(this._tick);
  }

  private _tick = (now: number) => {
    // On a busy page a frame can carry a time from before the start.
    const elapsed = Math.max(0, now - this._animStart);
    const t = Math.min(elapsed / this._animDuration, 1);
    const e = easeOutCubic(t);

    this._reveal = this._revealFrom + (1 - this._revealFrom) * e;

    for (const [key, target] of this._targets) {
      const from = this._animFrom.get(key) ?? 0;
      this._display.set(key, from + (target - from) * e);
    }

    this.requestUpdate();

    if (t < 1) {
      this._rafHandle = requestAnimationFrame(this._tick);
    } else {
      this._phase = 'idle';
    }
  };

  /** How many points can be read; one alone has nothing to move to. */
  private _points(): number {
    const count = Math.max(0, ...this._data.series.map(s => s.values.length));
    return count > 1 ? count : 0;
  }

  private _pointAt(clientX: number, clientY: number, nearest: boolean): number | null {
    const plot = this._plot;
    const count = this._points();
    const rect = this.querySelector('svg')?.getBoundingClientRect();
    if (!plot || !rect || count === 0 || rect.width === 0) return null;
    if (clientY < rect.top || clientY > rect.top + rect.height) return null;
    // The place in the drawing's coordinates: the same pixels, unless an ancestor is scaled.
    const x = ((clientX - rect.left) / rect.width) * plot.width;
    const at = plot.innerWidth > 0 ? (x - plot.left) / plot.innerWidth : 0;
    if (!nearest && (at < 0 || at > 1)) return null;
    return Math.round(Math.max(0, Math.min(1, at)) * (count - 1));
  }

  /** The page's words for every value, or null where the chart writes the number. */
  private get _own(): Array<Array<string | null>> {
    return this._words.get([this._data, this.formatValue, this.missingText], () => seriesWords(this, this._data.series));
  }

  /** Whether there is no value here: nothing is drawn for it. */
  private _missing(si: number, i: number): boolean {
    return isMissing(this._data.series[si]!.values[i]);
  }

  render() {
    const { series, labels = [] } = this._data;
    const width = this._box.width;
    if (series.length === 0) {
      return html`<svg width="100%" height=${this.height} viewBox="0 0 ${width} ${this._box.height(this.height)}" preserveAspectRatio="none" aria-hidden="true"></svg>`;
    }

    const names = this.hideLegend ? nothing : legend('void-line-chart', series);
    // The legend takes its line from the chart's height, but never the little a low chart has.
    const svgHeight = names === nothing ? this.height : Math.max(this.height - LEGEND_HEIGHT, Math.min(this.height, 96));
    const height = this._box.height(svgHeight);

    const numPoints = Math.max(...series.map(s => s.values.length));
    const scale = fitScale(series.flatMap(s => s.values), tickCount(height));
    const yTicks = scale.ticks;
    const xLabels = labels.slice(0, numPoints);
    const yLabels = axisWords(this.formatAxis, yTicks, formatTicks(yTicks));
    const latest = this.hideLatest ? [] : series.flatMap((s, si) => {
      let pi = s.values.length - 1;
      while (pi >= 0 && !Number.isFinite(s.values[pi])) pi--;
      return pi < 0 ? [] : [{ si, pi, text: this._text(si, pi, s.values[pi]!) }];
    });
    // With every value printed the last one is there already.
    const widths = this._box.labels(xLabels, yLabels, this.showValue ? [] : latest.map(l => l.text),
      this.showValue ? series.flatMap((s, si) => s.values.map((v, pi) => this._text(si, pi, v ?? 0))) : []);
    // Monotone cubic curves, which never go past a point; straight segments where the theme has sharp corners.
    const useSmooth = this.interpolation === 'linear' && this._rounded();
    const layout = (below = 0): Layout => {
      const room = below > 0 ? { above: 0, below, drop: 0 } : undefined;
      const slant = widths && this._slanted.fit(xLabels, widths, widths, { width, height, count: numPoints, bands: false, room, locale: chartLocale(this) });
      return { slant, below, plot: slant ? slant.plot : plotArea(width, height, widths, 0, room), places: null };
    };
    // The values have their places from the data, not from how far the line has got: they do not jump while it moves.
    const { slant, plot, below, places } = this.showValue && widths?.valueHeight
      ? this._layouts.get([this._data, widths, width, height, this.interpolation, useSmooth, this.hideLatest, chartLocale(this)], () => this._placeValues(layout, widths, scale, numPoints, useSmooth))
      : layout();
    this._plot = plot;
    const { top: topMargin, left: leftMargin, innerWidth, innerHeight } = plot;

    const { xScale, yScale } = this._scales(plot, scale, numPoints);
    const drawnTicks = slantedTicks(slant, yTicks, yScale);
    const shownLabels = slant ? [] : placeLabels(xLabels, xLabels.map((_, i) => xScale.scale(i)), widths?.x ?? null, width);
    const baseline = yScale.scale(0);

    const linePathFn = useSmooth ? smoothLinePath : linePath;
    const areaPathFn = useSmooth ? smoothAreaPath : areaPath;

    const seriesRuns = this._runs(xScale, yScale, this._display);

    // Values that would overlap move apart; where the plot is too low for all of them, the first series keep theirs.
    const lineHeight = (widths?.endHeight || 14) + 1;
    const room = Math.max(1, Math.floor(innerHeight / lineHeight) + 1);
    const printed = this.showValue ? [] : latest.slice(0, room);
    const latestY = (l: { si: number; pi: number }) => yScale.scale(this._display.get(this._key(l.si, l.pi)) ?? 0);
    const printedY = spreadLabels(printed.map(latestY), lineHeight, topMargin, topMargin + innerHeight);

    const lone = this._lone(latest);

    const readable = this._points() > 0;
    const active = this._reader.active;

    return html`
      ${names}
      <svg
        width="100%"
        height=${svgHeight}
        viewBox="0 0 ${width} ${height}"
        preserveAspectRatio="none"
        aria-hidden=${readable ? nothing : 'true'}
        role=${readable ? 'slider' : nothing}
        tabindex=${readable ? '0' : nothing}
        aria-label=${readable ? this._label() : nothing}
        aria-valuemin=${readable ? 1 : nothing}
        aria-valuemax=${readable ? numPoints : nothing}
        aria-valuenow=${readable ? this._reader.position + 1 : nothing}
        aria-valuetext=${readable ? this._spoken(this._reader.position) : nothing}
        data-phase=${this._phase}
        style=${styleProps({'--reveal': this._reveal})}
      >
        <g aria-hidden="true">
        <g class="void-line-chart-grid">
          ${drawnTicks.map(({ tick }) => {
            const y = yScale.scale(tick);
            return svg`<line class=${tick === 0 ? 'void-line-chart-zero' : nothing} x1=${leftMargin} x2=${leftMargin + innerWidth} y1=${y} y2=${y}></line>`;
          })}
        </g>

        <g class="void-line-chart-y-axis">
          ${drawnTicks.map(({ tick, index }) => {
            const y = yScale.scale(tick);
            return svg`<text x=${leftMargin - 8} y=${y} dy="0.32em" text-anchor="end">${yLabels[index]}</text>`;
          })}
        </g>

        ${series.map((s, si) => {
          const color = seriesColor(s, si);
          const runs = seriesRuns[si]!;
          const path = (of: (pts: Array<[number, number]>) => string) => runs.map(of).filter(Boolean).join(' ');
          return svg`
            <g class="void-line-chart-series" style=${styleProps({'--series-color': color})}>
              ${si === 0 || this.variant === 'filled'
                ? svg`<path class="void-line-chart-area" d=${path(pts => areaPathFn(pts, baseline))}></path>`
                : nothing}
              <path class="void-line-chart-line" d=${path(linePathFn)}></path>
            </g>
          `;
        })}

        ${this.showValue
          ? series.map((s, si) => {
              return svg`
                <g class="void-line-chart-values">
                  ${s.values.map((_, pi) => {
                    const display = this._missing(si, pi) ? 0 : this._display.get(this._key(si, pi)) ?? 0;
                    // At the two ends a value goes inwards: outwards are the numbers of the axis.
                    const place = places?.[si]?.[pi] ?? {
                      x: xScale.scale(pi), dy: -VALUE_RISE, at: numPoints < 2 ? 'middle' : pi === 0 ? 'start' : pi === numPoints - 1 ? 'end' : 'middle',
                    };
                    return svg`<text x=${place.x} y=${yScale.scale(display) + place.dy} text-anchor=${place.at}>${this._text(si, pi, display)}</text>`;
                  })}
                </g>
              `;
            })
          : nothing}

        ${slant ? slantedAxis('void-line-chart', xLabels, slant, (i) => xScale.scale(i), active, () => seriesColor(series[0]!, 0)) : svg`<g class="void-line-chart-x-axis">
          ${shownLabels.map(({ index, x }) => {
            const y = topMargin + innerHeight + below + 18;
            return svg`<text x=${x} y=${y} text-anchor="middle">${xLabels[index]}</text>`;
          })}
        </g>`}

        ${lone.length === 0 ? nothing : svg`<g class="void-line-chart-dots">
          ${lone.map(l => svg`<circle
            cx=${xScale.scale(l.pi)} cy=${latestY(l)} r="3.5"
            style=${styleProps({'--series-color': seriesColor(series[l.si]!, l.si)})}
          ></circle>`)}
        </g>`}

        <g class="void-line-chart-latest">
          ${latest.map(l => svg`<circle
            cx=${xScale.scale(l.pi)} cy=${latestY(l)} r="3.5"
            style=${styleProps({'--series-color': seriesColor(series[l.si]!, l.si)})}
          ></circle>`)}
          ${printed.map((l, i) => svg`<text x=${leftMargin + innerWidth + END_GAP} y=${printedY[i]!} dy="0.35em">${
            this._text(l.si, l.pi, this._display.get(this._key(l.si, l.pi)) ?? 0)}</text>`)}
        </g>

        ${this._reading.render(active === null ? null : this._readingAt(active, xScale, yScale, plot))}
        </g>
      </svg>
      ${this._table()}
    `;
  }

  private _scales(plot: Plot, { min, max }: { min: number; max: number }, count: number) {
    return {
      xScale: new LinearScale([0, Math.max(0, count - 1)], [plot.left, plot.left + plot.innerWidth]),
      yScale: new LinearScale([min, max], [plot.top + plot.innerHeight, plot.top]),
    };
  }

  /** The points of every series, in one run for each part of its line: it stops before a value that is missing and goes on after it. */
  private _runs(xScale: LinearScale, yScale: LinearScale, values: Map<string, number>): Array<Array<Array<[number, number]>>> {
    return this._data.series.map((s, si) => {
      const runs: Array<Array<[number, number]>> = [[]];
      for (let pi = 0; pi < s.values.length; pi++) {
        if (this._missing(si, pi)) runs.push([]);
        else runs.at(-1)!.push([xScale.scale(pi), yScale.scale(values.get(this._key(si, pi)) ?? 0)]);
      }
      if (this.interpolation !== 'step') return runs;
      return runs.map(pts => {
        const step: Array<[number, number]> = [];
        for (let i = 0; i < pts.length; i++) {
          step.push(pts[i]!);
          if (i < pts.length - 1) step.push([pts[i + 1]![0], pts[i]![1]]);
        }
        return step;
      });
    });
  }

  /** The points without a neighbour, which no line shows: they have the dot of a latest value, unless they are one (`latest`). */
  private _lone(latest: ReadonlyArray<{ si: number; pi: number }>): Array<{ si: number; pi: number }> {
    return this._data.series.flatMap((s, si) => s.values.flatMap((_, pi) =>
      (this._missing(si, pi) || !this._missing(si, pi - 1) || !this._missing(si, pi + 1) || latest.some(l => l.si === si && l.pi === pi) ? [] : [{ si, pi }])));
  }

  /**
   * Where the printed values go so that no line runs through them. A value in a dip has its place below it: where the
   * dip is at the foot of the plot, the labels of the horizontal axis make room, if the plot is high enough for that.
   */
  private _placeValues(layout: (below?: number) => Layout, widths: LabelWidths, scale: { min: number; max: number }, count: number, smooth: boolean): Layout {
    const { series } = this._data;
    const line = widths.valueHeight!;
    const ascent = widths.valueAscent!;
    const at = (below: number) => {
      const made = layout(below);
      const { plot } = made;
      const { xScale, yScale } = this._scales(plot, scale, count);
      const runs = this._runs(xScale, yScale, this._targets);
      const ends = this.hideLatest ? [] : runs.flatMap(parts => parts.flat().slice(-1));
      const texts: ValueText[] = [];
      for (const [si, s] of series.entries()) {
        for (const pi of s.values.keys()) {
          texts.push({ x: xScale.scale(pi), y: yScale.scale(this._targets.get(this._key(si, pi)) ?? 0), width: widths.values![texts.length]! });
        }
      }
      const { places, total, worst } = placeValues(texts, {
        lines: runs.flat().map(run => (smooth ? smoothLinePoints(run) : run)),
        dots: [...ends, ...this._lone([]).map(({ si, pi }): [number, number] => [xScale.scale(pi), yScale.scale(this._targets.get(this._key(si, pi)) ?? 0)])],
        height: line,
        ascent,
        left: plot.left,
        right: plot.left + plot.innerWidth,
        top: plot.top - VALUE_RISE - ascent,
        bottom: plot.top + plot.innerHeight + below + Math.min(4, 17 - (widths.xHeight ?? 0)),
      });
      let from = 0;
      return { total, worst, layout: { ...made, places: series.map(s => places.slice(from, (from += s.values.length))) } };
    };
    const usual = at(0);
    if (usual.worst <= line) return usual.layout;
    const roomy = at(Math.ceil(line) + 4);
    return roomy.total < usual.total - line / 2 && roomy.layout.plot.innerHeight >= roomy.layout.plot.height / 2 ? roomy.layout : usual.layout;
  }

  /** The data table for assistive technology (and `show-table`), from the data as given, not the animated state. */
  private _table() {
    const data = this._data;
    const label = this._label();
    return guard([data, this._own, label, chartLocale(this)], () =>
      dataTable('void-line-chart-table', seriesTable(this, label, data.series, data.labels ?? [], this._own)));
  }

  /** The printed value of a point: the page's words for it, or the number as far as its animation has got (`shown`). */
  private _text(si: number, pi: number, shown: number): string {
    const own = this._own[si]![pi];
    if (own != null) return drawn(own);
    return this._missing(si, pi) ? DASH : formatValue(shown, this._targets.get(this._key(si, pi)));
  }

  /** Whether the theme rounds its corners. */
  private _rounded(): boolean {
    const token = getComputedStyle(this).getPropertyValue('--void-radius-sm').trim();
    const radius = parseFloat(token);
    if (token === '' || Number.isFinite(radius)) return radius > 0;
    // A formula (`min(calc(…), 10px)`) is a length only in a property that takes one: the theme gives the drawing it.
    const svg = this.querySelector('svg');
    return !svg || parseFloat(getComputedStyle(svg).borderTopLeftRadius) > 0;
  }

  private _label(): string {
    return this.ariaLabel || msg(this, 'chart.line');
  }

  /** What a screen reader says for a point: its label, and every series with its value as the data table has it. */
  private _spoken(index: number) {
    return guard([this._data, this._own, index, chartLocale(this)], () => spokenPoint(this, this._data, index, this._own));
  }

  /** The values at a point, as in the data also while the line moves. */
  private _readingAt(index: number, xScale: LinearScale, yScale: LinearScale, plot: Plot): Reading {
    const { title, values } = pointTexts(this, this._data, index, this._own);
    // A series that has no value there is left out, unless the page has words for it or the box would be empty.
    const some = this._data.series.some((_, si) => !this._missing(si, index));
    return {
      title,
      rows: this._data.series.flatMap((s, si) => {
        const row = { name: s.name, text: drawn(values[si]!), color: seriesColor(s, si) };
        if (this._missing(si, index)) return some && this._own[si]![index] == null ? [] : [row];
        const shown = this._display.get(this._key(si, index)) ?? 0;
        return [{ ...row, y: yScale.scale(shown) }];
      }),
      x: xScale.scale(index),
      top: plot.top,
      bottom: plot.top + plot.innerHeight,
      width: plot.width,
    };
  }
}

if (!customElements.get('void-line-chart')) {
  customElements.define('void-line-chart', VoidLineChart);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-line-chart': VoidLineChart;
  }
}
