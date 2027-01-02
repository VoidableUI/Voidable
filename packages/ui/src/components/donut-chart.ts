import { html, svg, nothing } from 'lit';
import { styleProps } from '../style-props.js';
import { VoidElement } from '../base.js';
import { msg } from '../messages.js';
import { property, state } from 'lit/decorators.js';
import { arcPath, shareStrokes, strokesPath } from './charts/shape.js';
import { seriesColor } from './charts/legend.js';
import { PointReader } from './charts/reading.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { chartKeys } from '../keymaps/chart.js';
import { guard } from 'lit/directives/guard.js';
import { useProjection } from '../projection.js';
import { readChartInput, normalizeSegments, isRecord, dataTable, segmentsTable, tableNumbers, chartLocale, type ChartSource } from './charts/data.js';
import { durationToken, numberToken } from './charts/motion.js';
import { formatValue } from './charts/format.js';
import { DASH, OwnTexts, isMissing, ownText, word, written, type ChartValue } from './charts/words.js';

useProjection();

export interface DonutChartSegment {
  name: string;
  /** `null` where there is no value. */
  value: ChartValue;
  /** The text of the value: what is read in place of the number, such as `1 h 22 min`. */
  text?: string | null;
  color?: string;
}

export interface DonutChartData {
  segments: DonutChartSegment[];
  /** The text of the total, read in place of the sum, such as `4 h 10 min`. */
  totalText?: string | null;
}

/** Non-finite values (NaN, Infinity) count as zero. */
function fin(v: ChartValue): number {
  return Number.isFinite(v) ? v! : 0;
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

/** The strokes of a whole ring. */
const STROKES = 90;

/**
 * Donut chart for part-to-whole breakdowns: a ring of fine strokes, shared out among the segments, with an optional
 * total in the centre and a list of the segments (name, value and share) beside it, or below it where there is no
 * room. A segment's values are shown in the centre under the mouse or a finger, and with the arrow keys, Home, End
 * and Escape while the ring has focus: it is one tab stop, a `slider` that speaks them. Give it `data` (`{ segments: [{ name, value }] }`) as the `data` property or as JSON in the `data`
 * attribute, so server-rendered markup draws it with no script; it has no children. A visually hidden
 * data table (captioned with `aria-label`) carries all values for assistive technology; add `show-table` to show the table below the chart too.
 */
export class VoidDonutChart extends VoidElement {
  /** Key bindings for reading the segments, as JSON; `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = chartKeys;

  /** Width and height of the ring's own coordinates. Defaults to 220. `--void-donut-chart-size` sets how large it is on the page. */
  @property({ type: Number, reflect: true }) size = 220;
  /**
   * Inner radius as a fraction of the outer radius, from 0 (a pie) to just under 1 (a thin ring).
   * Defaults to 0.8. The strokes of `variant="ticks"` never start nearer to the centre than 0.5.
   */
  @property({ type: Number }) inner = 0.8;
  /** Visible gap between segments, as the percent of the total arc given to gaps. Defaults to 1; `0` = seamless
      (segments touch). Higher % = clearer segmentation but more arc sacrificed to whitespace. The strokes of
      `variant="ticks"` are apart without it. `true` is 1 and `false` is 0. */
  @property({
    converter: {
      fromAttribute(v: string | null) {
        if (v === null) return 1;
        if (v === '' || v === 'true') return true;
        if (v === 'false') return false;
        const n = Number(v);
        return isNaN(n) ? true : n;
      },
      toAttribute(v: boolean | number) {
        return v === true ? '' : v === false ? 'false' : String(v);
      },
    },
  }) gaps: boolean | number = 1;
  /**
   * How segments are drawn: `ticks` (default, fine strokes, at least one for every segment above zero), `filled`
   * (solid, for a small ring or a pie), `outline` (tinted with a border) or `wireframe` (border only).
   */
  @property({ reflect: true }) variant: 'filled' | 'outline' | 'wireframe' | 'ticks' = 'ticks';
  /** Print each segment's value on its arc, abbreviated above 1000 (`1.2k`). */
  @property({ type: Boolean, attribute: 'show-value', reflect: true }) showValue = false;
  /** Print the sum of the segments in the centre of the ring, with the word "Total" under it. */
  @property({ type: Boolean, attribute: 'show-total', reflect: true }) showTotal = false;
  /** Leave out the word under the total. */
  @property({ type: Boolean, attribute: 'hide-total-label', reflect: true }) hideTotalLabel = false;
  /** Leave out the list of the segments beside the ring. The chart is then only the ring, a square. */
  @property({ type: Boolean, attribute: 'hide-list', reflect: true }) hideList = false;
  /**
   * Accessible name of the chart, such as `Traffic by source`; it is also the caption of the data table.
   * Set it: a drawing has no text that could name it.
   */
  @property({ attribute: 'aria-label' }) ariaLabel = '';
  /**
   * Show the data table (one row per segment: name, value and share) below the chart. The table is always
   * there for assistive technology; this makes it visible too.
   */
  @property({ type: Boolean, attribute: 'show-table', reflect: true }) showTable = false;

  /**
   * How a value is written wherever it is read: the middle of the ring (a segment being read, and the total), the
   * values on the ring, the list, the data table and what a screen reader says. A function of the value that returns
   * its text, such as `(hours) => "1 h 22 min"`; set it from a script (`chart.formatValue = hours`). It gets the
   * numbers of the data and their sum, never one on its way in an animation, and never a missing one (see
   * `missing-text`). An empty text leaves the number. In markup, write the texts beside the values in `data`
   * (`"text":"1 h 22 min"` of a segment, `"totalText"`); they win over the function.
   * @default null
   */
  @property({ attribute: false }) formatValue: ((value: number) => string) | null = null;
  /**
   * What is read for a value that is missing (`null` in `data`), such as `Not known yet`: in the middle of the ring,
   * the list, the data table and by a screen reader. Without it that is a dash; a text beside the missing value in
   * `data` is for that one. Either way it has no part of the ring and no share, and the total leaves it out.
   */
  @property({ attribute: 'missing-text' }) missingText = '';

  private _reader = new PointReader(this, {
    count: () => this._readable(),
    at: (x, y, nearest) => this._segmentAt(x, y, nearest),
    // As in the list.
    down: () => true,
  });
  private _words = new OwnTexts<{ segments: Array<string | null>; total: string | null }>();
  private _data: DonutChartData = { segments: [] };
  private _source: ChartSource = { text: null };
  private _entered = false;

  /**
   * The chart's data: `{ segments: [{ name, value, text?, color? }], totalText? }`. Each segment's share of the ring is its
   * `value` over the sum of all values; its `text` (`1 h 22 min`) and `totalText` are read in place of the numbers. Give it as a property (assign a new object to update the chart and
   * animate to it) or as JSON in the `data` attribute:
   * `<void-donut-chart data='{"segments":[{"name":"Search","value":40},{"name":"Direct","value":25}]}'>`.
   * Invalid JSON draws nothing and is reported by `@voidable/ui/dev`. The property is not reflected to the
   * attribute (the data can be large), and an attribute a server morph leaves unchanged does not animate again.
   * @default { segments: [] }
   */
  @property({ attribute: 'data' })
  get data(): DonutChartData { return this._data; }
  set data(input: DonutChartData) {
    const r = readChartInput<DonutChartData>(input, this._source, {
      attr: 'data',
      shape: '{"segments":[{"name":"Search","value":40},{"name":"Direct","value":25}]}',
      empty: () => ({ segments: [] }),
      normalize: (raw) => {
        if (!isRecord(raw)) return null;
        const segments = normalizeSegments<DonutChartSegment>(raw.segments ?? []);
        return segments ? { segments, ...(raw.totalText === undefined ? {} : { totalText: word(raw.totalText) }) } : null;
      },
      warn: (subject, message) => this.reportDev('invalid-data', subject, message),
    });
    if (!r) return;
    const next = r.value;
    const prevSegments = this._data.segments;
    const prevProgress = this._progress;
    const prevDisplayValues = new Map(this._displayValues);
    const prevDisplayTotal = this._displayTotal;
    this._data = next;
    this._refreshTargets();
    this.requestUpdate();
    // Before the entrance animation has started, it draws whatever is there.
    if (!this._entered) return;
    this.updateComplete.then(() => {
      // Snapshot current displayed state before re-animating
      const fromValues = new Map<number, number>();
      for (let i = 0; i < prevSegments.length; i++) {
        fromValues.set(i, prevDisplayValues.get(i) ?? 0);
      }
      // Pad new segments that didn't exist before
      for (let i = 0; i < next.segments.length; i++) {
        if (!fromValues.has(i)) fromValues.set(i, 0);
      }
      this._startAnimation(fromValues, prevDisplayTotal, prevProgress >= 1 ? 1 : prevProgress, false);
    });
  }

  @state() private _phase: 'pre' | 'animating' | 'idle' = 'pre';
  private _progress = 0;
  private _progressFrom = 0;
  private _displayValues = new Map<number, number>();
  private _targetValues = new Map<number, number>();
  private _animFrom = new Map<number, number>();
  private _displayTotal = 0;
  private _displayTotalFrom = 0;
  private _targetTotal = 0;
  private _animStart = 0;
  private _animDuration = 0;
  private _rafHandle = 0;

  private _refreshTargets() {
    this._targetValues.clear();
    const segments = this._data.segments;
    for (let i = 0; i < segments.length; i++) {
      this._targetValues.set(i, fin(segments[i]!.value));
    }
    this._targetTotal = segments.reduce((s, x) => s + fin(x.value), 0);
  }

  connectedCallback() {
    super.connectedCallback();
    // A figure, not an image: an image's children are presentational and would hide the data table.
    this.setHostAttribute('role', 'figure');
    this._refreshTargets();
    requestAnimationFrame(() => { this._entered = true; this._startAnimation(new Map(), 0, 0, true); });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    cancelAnimationFrame(this._rafHandle);
  }

  /** How many segments can be read; one alone has nothing to move to, and without a total there is no share. */
  private _readable(): number {
    const count = this._data.segments.length;
    return count > 1 && this._targetTotal > 0 ? count : 0;
  }

  /** The segment at a place on the screen: in the list, or on the ring (`nearest`: anywhere in its square). */
  private _segmentAt(clientX: number, clientY: number, nearest: boolean): number | null {
    if (this._readable() === 0) return null;
    const rows = [...this.querySelectorAll('.void-donut-chart-row')];
    const row = rows.findIndex(el => {
      const r = el.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY < r.bottom;
    });
    if (row >= 0) return row;
    const rect = this.querySelector('svg')?.getBoundingClientRect();
    if (!rect || rect.width === 0) return null;
    // From the centre, in halves of the drawing.
    const x = ((clientX - rect.left) / rect.width) * 2 - 1;
    const y = ((clientY - rect.top) / rect.height) * 2 - 1;
    const outer = this._radii().outer / (this.size / 2);
    const distance = Math.hypot(x, y) / outer;
    if (nearest ? Math.max(Math.abs(x), Math.abs(y)) > 1 : distance < this._radii().ratio || distance > 1) return null;
    // Clockwise from the top.
    const angle = Math.atan2(x, -y) / (2 * Math.PI);
    const at = angle < 0 ? angle + 1 : angle;
    const parts = this._data.segments.map(s => fin(s.value));
    const shares = this.variant === 'ticks' ? shareStrokes(parts, STROKES) : parts;
    const all = shares.reduce((sum, v) => sum + v, 0);
    let sum = 0;
    const index = shares.findIndex(v => (sum += v) / all > at);
    return index < 0 ? null : index;
  }

  /** The ring's outer radius, and the inner one as a part of it. */
  private _radii(): { outer: number; ratio: number } {
    return { outer: this.size / 2 - 4, ratio: this.variant === 'ticks' ? Math.max(0.5, this.inner) : this.inner };
  }

  private _startAnimation(
    fromValues: Map<number, number>,
    fromTotal: number,
    progressFrom: number,
    isEntrance: boolean,
  ) {
    cancelAnimationFrame(this._rafHandle);
    const cs = getComputedStyle(this);
    const scale = numberToken(cs, '--void-anim-scale', 1);
    const baseDur = durationToken(cs, '--void-duration-chart-enter', 700);
    this._animDuration = baseDur * scale;

    this._animFrom = fromValues;
    this._displayTotalFrom = fromTotal;
    this._progressFrom = isEntrance ? 0 : progressFrom;
    this._progress = this._progressFrom;
    this._animStart = performance.now();

    if (this._animDuration <= 0) {
      this._progress = 1;
      this._displayValues = new Map(this._targetValues);
      this._displayTotal = this._targetTotal;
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

    this._progress = this._progressFrom + (1 - this._progressFrom) * e;

    for (const [i, target] of this._targetValues) {
      const from = this._animFrom.get(i) ?? 0;
      this._displayValues.set(i, from + (target - from) * e);
    }
    this._displayTotal = this._displayTotalFrom + (this._targetTotal - this._displayTotalFrom) * e;

    this.requestUpdate();

    if (t < 1) {
      this._rafHandle = requestAnimationFrame(this._tick);
    } else {
      this._phase = 'idle';
    }
  };

  /** The page's words for every segment and for the total, or null where the chart writes the number. */
  private get _own(): { segments: Array<string | null>; total: string | null } {
    return this._words.get([this._data, this.formatValue, this.missingText], () => ({
      segments: this._data.segments.map(s => ownText(this, s.value, s.text)),
      total: ownText(this, this._targetTotal, this._data.totalText),
    }));
  }

  render() {
    const { segments } = this._data;
    const total = this._targetTotal;
    if (segments.length === 0 || total === 0) {
      return html`<div class="void-donut-chart-ring"><svg viewBox="0 0 ${this.size} ${this.size}" aria-hidden="true"></svg></div>${this._list(null)}${this._table()}`;
    }

    const c = this.size / 2;
    const { outer, ratio } = this._radii();
    const inner = outer * ratio;
    const active = this._reader.active;
    const readable = this._readable() > 0;
    const shown = segments.map((_, i) => this._displayValues.get(i) ?? 0);
    const sum = this._displayTotal > 0 ? this._displayTotal : 0.001;
    const ticks = this.variant === 'ticks';
    const paths = ticks ? this._strokes(shown, c, outer, inner, active) : this._arcs(shown, sum, c, outer, inner);
    const position = this._reader.position;

    return html`
      <div class="void-donut-chart-ring">
        <svg
          viewBox="0 0 ${this.size} ${this.size}"
          aria-hidden=${readable ? nothing : 'true'}
          role=${readable ? 'slider' : nothing}
          tabindex=${readable ? '0' : nothing}
          aria-label=${readable ? this._label() : nothing}
          aria-valuemin=${readable ? 1 : nothing}
          aria-valuemax=${readable ? segments.length : nothing}
          aria-valuenow=${readable ? position + 1 : nothing}
          aria-valuetext=${readable ? this._spoken(position) : nothing}
          data-phase=${this._phase}
        ><g aria-hidden="true">${paths.map((d, i) => (d === '' ? nothing : svg`<path
          class="void-donut-chart-segment"
          d=${d}
          stroke-width=${ticks ? this.size / 80 : nothing}
          style=${styleProps({ '--segment-color': seriesColor(segments[i]!, i) })}
          data-segment-index=${i}
          data-dim=${active !== null && active !== i ? '' : nothing}
        ></path>`))}</g></svg>
        ${this.showValue ? this._labels(shown, sum, (outer * (1 + ratio)) / 2) : nothing}
        ${this._centre(active)}
      </div>
      ${this._list(active)}
      ${this._table()}
    `;
  }

  /** A path for each segment, or '' for one with nothing to draw: its share of the strokes, as far as the entrance has got. */
  private _strokes(shown: number[], c: number, outer: number, inner: number, active: number | null): string[] {
    const strokes = shareStrokes(shown, STROKES);
    const all = strokes.reduce((sum, n) => sum + n, 0);
    const until = Math.ceil(all * this._progress);
    let from = 0;
    return strokes.map((n, i) => {
      const start = from;
      from += n;
      return strokesPath(c, outer, inner * (i === active ? 0.95 : 1), start, Math.min(from, until), all);
    });
  }

  /** The same as closed shapes. */
  private _arcs(shown: number[], sum: number, c: number, outer: number, inner: number): string[] {
    const full = 2 * Math.PI;
    const stop = -Math.PI / 2 + this._progress * full;
    // Resolve `gaps`: false=0%, true=1%, number=explicit %.
    const percent = this.gaps === true ? 1 : this.gaps === false ? 0 : this.gaps;
    // A ring with one non-zero segment has nothing to separate: no gap, no seam.
    const drawn = shown.filter(v => v > 0).length;
    const pad = drawn > 1 ? ((percent / 100) * full) / shown.length / 2 : 0;
    let end = -Math.PI / 2;
    return shown.map(v => {
      const start = end;
      end = start + (v / sum) * full;
      const until = Math.min(end, stop);
      if (until <= start + 0.001) return '';
      const from = start + pad;
      return arcPath(c, c, outer, from, drawn === 1 && until >= start + full - 1e-9 ? from + full : Math.max(from + 0.001, until - pad), inner);
    });
  }

  /** The values on the ring, placed in parts of its width: the text keeps its size however small the ring is. */
  private _labels(shown: number[], sum: number, radius: number) {
    let before = 0;
    return html`<div class="void-donut-chart-labels" aria-hidden="true">${shown.map((v, i) => {
      const angle = ((before + v / 2) / sum) * 2 * Math.PI;
      before += v;
      if (v <= 0) return nothing;
      const at = (offset: number) => `${50 + (offset * radius * 100) / this.size}%`;
      return html`<span style=${styleProps({ left: at(Math.sin(angle)), top: at(-Math.cos(angle)) })}>${written(this._own.segments[i], formatValue(v, this._targetValues.get(i)))}</span>`;
    })}</div>`;
  }

  /** The middle of the ring: the segment being read, or else the total. */
  private _centre(active: number | null) {
    if (active === null && !this.showTotal) return nothing;
    const segment = active === null ? null : this._data.segments[active]!;
    const missing = segment !== null && isMissing(segment.value);
    const label = segment ? `${segment.name} ${missing ? '' : this._share(segment)}`.trim() : this.hideTotalLabel ? '' : msg(this, 'chart.total');
    const value = segment
      ? written(this._own.segments[active!], missing ? DASH : formatValue(this._displayValues.get(active!) ?? 0, fin(segment.value)))
      : written(this._own.total, formatValue(this._displayTotal, this._targetTotal));
    return html`<div class="void-donut-chart-center" aria-hidden="true" ?data-reading=${segment !== null}>
      <span class="void-donut-chart-total">${value}</span>${label === '' ? nothing : html`<span class="void-donut-chart-word">${label}</span>`}
    </div>`;
  }

  /** Name, value and share of every segment. Hidden from assistive technology, which has the same in the data table. */
  private _list(active: number | null) {
    const segments = this._data.segments;
    if (this.hideList || segments.length === 0) return nothing;
    const own = this._own.segments;
    return guard([segments, own, active, chartLocale(this)], () => {
      const { number } = tableNumbers(this);
      return html`<div class="void-donut-chart-list" aria-hidden="true">${segments.map((s, i) => html`<div
        class="void-donut-chart-row"
        style=${styleProps({ '--segment-color': seriesColor(s, i) })}
        ?data-active=${active === i}
      ><i></i><span>${s.name}</span><b>${written(own[i], number(s.value))}</b><em>${isMissing(s.value) ? DASH : this._share(s)}</em></div>`)}</div>`;
    });
  }

  private _share(segment: DonutChartSegment): string {
    return this._targetTotal > 0 ? tableNumbers(this).percent(fin(segment.value) / this._targetTotal) : '–';
  }

  private _label(): string {
    return this.ariaLabel || msg(this, 'chart.donut');
  }

  /** What a screen reader says for a segment: its name, value and share. */
  private _spoken(index: number) {
    const segment = this._data.segments[index]!;
    const own = this._own.segments[index];
    return guard([segment, own, this._targetTotal, chartLocale(this)], () =>
      [segment.name, own ?? tableNumbers(this).number(segment.value), isMissing(segment.value) ? '' : this._share(segment)].filter(Boolean).join(', '));
  }

  /** The data table for assistive technology (and `show-table`), from the data as given, not the animated state. */
  private _table() {
    const segments = this._data.segments;
    const label = this._label();
    return guard([segments, this._own, label, chartLocale(this)], () =>
      dataTable('void-donut-chart-table', segmentsTable(this, label, segments, this._own.segments)));
  }
}

if (!customElements.get('void-donut-chart')) {
  customElements.define('void-donut-chart', VoidDonutChart);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-donut-chart': VoidDonutChart;
  }
}
