import { html, svg, nothing } from 'lit';
import { styleProps } from '../style-props.js';
import { VoidElement } from '../base.js';
import { msg } from '../messages.js';
import { property, state } from 'lit/decorators.js';
import { LinearScale, BandScale } from './charts/scale.js';
import { ChartBox, placeLabels, plotArea, tickCount } from './charts/axis.js';
import { guard } from 'lit/directives/guard.js';
import { useProjection } from '../projection.js';
import { readChartInput, normalizeSeriesData, dataTable, seriesTable, chartLocale, type ChartSource } from './charts/data.js';

useProjection();

export interface BarChartSeries {
  name: string;
  values: number[];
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

function formatTick(v: number): string {
  if (v === 0) return '0';
  if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function formatValue(v: number): string {
  if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  return Math.round(v).toString();
}

// Shared with scale.ts to avoid re-import
function niceStepLocal(raw: number): number {
  if (raw <= 0) return 1;
  const exp = Math.floor(Math.log10(raw));
  const mag = Math.pow(10, exp);
  const frac = raw / mag;
  const niceFrac = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10;
  return niceFrac * mag;
}

/**
 * Bar chart for comparing categories and series, drawn in SVG with animated bars. Give it `data`
 * (`{ series: [{ name, values }], labels }`) as the `data` property or as JSON in the `data` attribute, so
 * server-rendered markup draws it with no script; it has no children. The drawing is hidden from assistive
 * technology and a visually hidden data table (captioned with `aria-label`) carries the values instead; add
 * `show-table` to show the table below the chart too.
 */
export class VoidBarChart extends VoidElement {

  /**
   * Height of the chart in pixels. Defaults to 220. The width fills the container, and the chart is drawn at
   * that width: its text has the same size in a narrow and a wide one, and where the labels along the
   * horizontal axis do not fit beside each other only every second, third, ... one is drawn.
   */
  @property({ type: Number, reflect: true }) height = 220;
  /** Print each bar's value above it (below it for a negative value), abbreviated above 1000 (`1.2k`). */
  @property({ type: Boolean, attribute: 'show-value', reflect: true }) showValue = false;
  /**
   * How bars are drawn: `filled` (default, solid), `outline` (tinted fill with a border) or `wireframe`
   * (border only).
   */
  @property({ reflect: true }) variant: 'filled' | 'outline' | 'wireframe' = 'filled';
  /**
   * Accessible name of the chart, such as `Revenue by quarter`; it is also the caption of the data table.
   * Set it: the drawing itself is hidden from assistive technology.
   */
  @property({ attribute: 'aria-label' }) ariaLabel = '';
  /**
   * Show the data table (one row per category, one column per series) below the chart. The table is always
   * there for assistive technology; this makes it visible too.
   */
  @property({ type: Boolean, attribute: 'show-table', reflect: true }) showTable = false;

  /**
   * Delay in milliseconds between the bars as they animate in, one after another. Without it the theme's
   * `--void-stagger-chart-bars` applies; `stagger="0"` animates them together.
   */
  @property({ type: Number }) stagger: number | null = null;

  private _box = new ChartBox(this, 'void-bar-chart');
  private _data: BarChartData = { series: [] };

  private _source: ChartSource = { text: null };
  private _entered = false;

  /**
   * The chart's data: `{ series: [{ name, values, color?, colors? }], labels? }`. `values` are aligned with
   * `labels` (the category names along the axis); `color` colours a whole series and `colors` overrides single
   * bars. Negative values are bars below a zero baseline: the value axis then spans the lowest value as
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
      s.values.forEach((v, bi) => this._targets.set(this._key(si, bi), Number.isFinite(v) ? v : 0));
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
    const cs = getComputedStyle(this);
    const scaleStr = cs.getPropertyValue('--void-anim-scale').trim();
    const scale = scaleStr === '' ? 1 : parseFloat(scaleStr);
    const baseDur = parseFloat(cs.getPropertyValue('--void-duration-chart-enter')) || 700;
    const baseStg = parseFloat(cs.getPropertyValue('--void-stagger-chart-bars')) || 40;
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

  render() {
    const { series, labels = [] } = this._data;
    const width = this._box.width;
    const height = this._box.height(this.height);
    if (series.length === 0) {
      return html`<svg width="100%" height=${this.height} viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"></svg>`;
    }

    const numCategories = Math.max(...series.map(s => s.values.length));
    const allValues = series.flatMap(s => s.values).filter(Number.isFinite);
    const maxValue = Math.max(...allValues, 0);
    const minValue = Math.min(...allValues, 0);
    // Bars grow from zero: up for positive values, down for negative ones.
    const domainMin = minValue < 0 ? -niceStepLocal(-minValue * 1.1) : 0;
    const domainMax = maxValue > 0 || domainMin === 0 ? niceStepLocal(maxValue * 1.1) || 1 : 0;
    const yTicks = new LinearScale([domainMin, domainMax], [0, 1]).ticks(tickCount(height));
    const xLabels = labels.slice(0, numCategories);
    const widths = this._box.labels(xLabels, yTicks.map(formatTick));
    const { top: topMargin, left: leftMargin, innerWidth, innerHeight } = plotArea(width, height, widths, numCategories);
    const yScale = new LinearScale([domainMin, domainMax], [topMargin + innerHeight, topMargin]);
    const zeroY = yScale.scale(0);
    const xScale = new BandScale(numCategories, [leftMargin, leftMargin + innerWidth], 0.2);
    const shownLabels = placeLabels(xLabels, xLabels.map((_, i) => xScale.scale(i) + xScale.bandwidth / 2), widths?.x ?? null, width);

    return html`
      <svg
        width="100%"
        height=${this.height}
        viewBox="0 0 ${width} ${height}"
        preserveAspectRatio="none"
        aria-hidden="true"
        data-phase=${this._phase}
      >
        <g class="void-bar-chart-grid">
          ${yTicks.map(tick => {
            const y = yScale.scale(tick);
            return svg`<line x1=${leftMargin} x2=${leftMargin + innerWidth} y1=${y} y2=${y}></line>`;
          })}
        </g>

        ${domainMin < 0
          ? svg`<line class="void-bar-chart-baseline" x1=${leftMargin} x2=${leftMargin + innerWidth} y1=${zeroY} y2=${zeroY}></line>`
          : nothing}

        <g class="void-bar-chart-y-axis">
          ${yTicks.map(tick => {
            const y = yScale.scale(tick);
            return svg`<text x=${leftMargin - 8} y=${y} dy="0.32em" text-anchor="end">${formatTick(tick)}</text>`;
          })}
        </g>

        ${series.map((s, si) => {
          const seriesColor = s.color ?? `var(--void-chart-series-${(si % 6) + 1})`;
          const subBandWidth = xScale.bandwidth / series.length;
          // Two pixels between bars, less where many bars share a narrow chart.
          const barWidth = Math.max(subBandWidth - 2, subBandWidth / 2);
          return svg`
            <g class="void-bar-chart-series" style=${styleProps({'--series-color': seriesColor})}>
              ${s.values.map((_, bi) => {
                const display = this._display.get(this._key(si, bi)) ?? 0;
                const barX = xScale.scale(bi) + subBandWidth * si;
                const valueY = yScale.scale(display);
                const barY = Math.min(valueY, zeroY);
                const barH = Math.abs(zeroY - valueY);
                const barColor = s.colors?.[bi];
                return svg`<rect
                  class="void-bar-chart-bar"
                  x=${barX}
                  y=${barY}
                  width=${barWidth}
                  height=${barH}
                  style=${styleProps({ '--series-color': barColor })}
                ></rect>`;
              })}
            </g>
          `;
        })}

        ${this.showValue
          ? series.map((s, si) => {
              const subBandWidth = xScale.bandwidth / series.length;
              return svg`
                <g class="void-bar-chart-values">
                  ${s.values.map((_, bi) => {
                    const display = this._display.get(this._key(si, bi)) ?? 0;
                    const barX = xScale.scale(bi) + subBandWidth * si + (subBandWidth - 2) / 2;
                    const valueY = yScale.scale(display);
                    const y = display < 0 ? valueY + 14 : valueY - 6;
                    return svg`<text x=${barX} y=${y} text-anchor="middle">${formatValue(display)}</text>`;
                  })}
                </g>
              `;
            })
          : nothing}

        <g class="void-bar-chart-x-axis">
          ${shownLabels.map(({ index, x }) => {
            const y = topMargin + innerHeight + 18;
            return svg`<text x=${x} y=${y} text-anchor="middle">${xLabels[index]}</text>`;
          })}
        </g>
      </svg>
      ${this._table()}
    `;
  }

  /** The data table for assistive technology (and `show-table`), from the data as given, not the animated state. */
  private _table() {
    const data = this._data;
    const label = this.ariaLabel || msg(this, 'chart.bar');
    return guard([data, label, chartLocale(this)], () =>
      dataTable('void-bar-chart-table', seriesTable(this, label, data.series, data.labels ?? [])));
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
