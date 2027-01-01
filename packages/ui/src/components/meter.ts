import { html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { keysConverter, type KeyOverrides } from '../keys.js';
import { meterKeys } from '../keymaps/meter.js';
import { msg, nameHost } from '../messages.js';
import { useProjection } from '../projection.js';
import { styleProps } from '../style-props.js';
import { isRecord, normalizeSegments, readChartInput, type ChartSource } from './charts/data.js';
import { unitNumber } from './charts/format.js';
import { seriesColor } from './charts/legend.js';
import { PointReader } from './charts/reading.js';

useProjection();

export interface MeterSegment {
  name: string;
  value: number;
  color?: string;
}

export interface MeterData {
  segments: MeterSegment[];
}

/** An empty or missing attribute is no maximum; anything else is read as a number. */
const optionalNumber = {
  fromAttribute: (value: string | null): number | undefined =>
    value === null || value.trim() === '' ? undefined : Number(value),
  toAttribute: (value: unknown): string | null =>
    typeof value === 'number' && Number.isFinite(value) ? String(value) : null,
};

/** What a part takes of the bar: a value that is not a number, or below zero, takes nothing. */
const amount = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

/**
 * Bar in several parts for how a whole is used up, such as a budget or storage: the parts stand next to each other in
 * the order of `data`, what is left of `max` stays empty, and a legend below gives the name and value of each. For one
 * value use `void-progress`; to compare values, a bar chart. Give it `data` (`{ segments: [{ name, value }] }`) as the
 * `data` property or as JSON in the `data` attribute; it has no children. It is one `meter` that says every part with
 * its value, and what is left or how far over `max` the parts are. Name it with `aria-label`. Pointing at a part, or
 * the arrow keys while the bar has focus, marks it in the legend, or shows its name and value with `hide-legend`.
 */
export class VoidMeter extends VoidElement {
  /** Key bindings for reading the parts, as JSON; `[]` switches an action off. See the keyboard guide. */
  @property({ attribute: 'keys', converter: keysConverter }) keys: KeyOverrides | null = null;
  /** @internal The actions of this element and their default keys. */
  static readonly keyMap = meterKeys;

  /** The whole. What the parts leave of it is empty. Without it the parts fill the bar. */
  @property({ type: Number, reflect: true, converter: optionalNumber }) max?: number;
  /**
   * Text shown with every value, such as `GB` or `%`. A currency sign (`$`, `€`) goes where the language of the page
   * writes it.
   */
  @property() unit = '';
  /** Thickness step of the bar, as of `void-progress`: `sm`, `md` (default) or `lg`. */
  @property({ reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';
  /** Leave out the legend, where the page shows the names and values itself. */
  @property({ type: Boolean, attribute: 'hide-legend', reflect: true }) hideLegend = false;

  private _reader = new PointReader(this, {
    count: () => (this._used() > 0 ? this._parts.length : 0),
    at: (x, y, nearest) => this._partAt(x, y, nearest),
  });
  private _data: MeterData = { segments: [] };
  private _parts: MeterSegment[] = [];
  private _source: ChartSource = { text: null };
  private _focusable = false;

  /**
   * The parts: `{ segments: [{ name, value, color? }] }`, drawn in this order. Give it as a property (assign a new
   * object to update the bar) or as JSON in the `data` attribute:
   * `<void-meter max="3000" data='{"segments":[{"name":"Spent","value":1640},{"name":"Planned","value":640}]}'>`.
   * Invalid JSON draws an empty bar and is reported by `@voidable/ui/dev`. The property is not reflected to the
   * attribute.
   * @default { segments: [] }
   */
  @property({ attribute: 'data' })
  get data(): MeterData { return this._data; }
  set data(input: MeterData) {
    const r = readChartInput<MeterData>(input, this._source, {
      attr: 'data',
      shape: '{"segments":[{"name":"Spent","value":1640},{"name":"Planned","value":640}]}',
      empty: () => ({ segments: [] }),
      normalize: (raw) => {
        if (!isRecord(raw)) return null;
        const segments = normalizeSegments<MeterSegment>(raw.segments ?? []);
        return segments ? { segments } : null;
      },
      warn: (subject, message) => this.reportDev('invalid-data', subject, message),
    });
    if (!r) return;
    const old = this._data;
    this._data = r.value;
    this._parts = normalizeSegments<MeterSegment>((r.value as Partial<MeterData>).segments) ?? [];
    for (const part of this._parts) {
      if (typeof part.value === 'number' && part.value >= 0 && part.value < Infinity) continue;
      this.reportDev('invalid-data', `data ${part.name}`,
        `the part "${part.name}" has the value ${JSON.stringify(part.value)}, which takes no room in the bar. Expected a number from 0 up, not in quotes: {"name":"${part.name}","value":640}.`);
    }
    this.requestUpdate('data', old);
  }

  connectedCallback(): void {
    super.connectedCallback();
    // Its children are presentational, so the bar is read as one thing, as a void-progress is.
    this.setHostAttribute('role', 'meter');
    this.setHostAttribute('aria-valuemin', '0');
  }

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    super.willUpdate(changed);
    if (changed.has('max') && this.max != null && this._whole() === null) {
      this.reportDev('invalid-data', 'max', `max="${this.getAttribute('max') ?? this.max}" is not a number above 0, so the parts fill the bar. Write the whole they are parts of, as max="3000", or leave it out.`);
    }
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    super.updated(changed);
    const used = this._used();
    const whole = this._whole();
    const top = whole ?? (used || 1);
    this.setHostAttribute('aria-valuemax', String(top));
    this.setHostAttribute('aria-valuenow', String(Math.min(used, top)));
    // A text the author wrote stays.
    nameHost(this, this._spoken(used, whole), (name, value) => this.setHostAttribute(name, value), 'aria-valuetext');
    const focusable = this._parts.length > 1 && used > 0;
    if (focusable !== this._focusable) {
      this._focusable = focusable;
      this.setHostAttribute('tabindex', focusable ? '0' : null);
    }
  }

  private _used(): number {
    return this._parts.reduce((sum, part) => sum + amount(part.value), 0);
  }

  /** `max`, or null without a usable one. */
  private _whole(): number | null {
    return typeof this.max === 'number' && Number.isFinite(this.max) && this.max > 0 ? this.max : null;
  }

  /** What a screen reader says: every part with its value, then what is left, or by how much it is too much. */
  private _spoken(used: number, whole: number | null): string | null {
    if (this._parts.length === 0) return null;
    const format = unitNumber(this, this.unit);
    const said = this._parts.map((part) => `${part.name} ${format(part.value)}`.trim());
    if (whole !== null) {
      // A sum of decimals carries a floating-point error: near enough is exact.
      const left = Math.abs(whole - used) < whole * 1e-9 ? 0 : whole - used;
      const max = format(whole);
      said.push(left < 0 ? msg(this, 'meter.over', { over: format(-left), max }) : msg(this, 'meter.left', { left: format(left), max }));
    }
    return said.join(', ');
  }

  /** The part at a place on the screen: in the legend, or in the bar (`nearest`: the closest one, for a finger). */
  private _partAt(x: number, y: number, nearest: boolean): number | null {
    const inside = (el: Element, room = 0) => {
      const r = el.getBoundingClientRect();
      return x >= r.left - room && x <= r.right + room && y >= r.top - room && y <= r.bottom + room;
    };
    const item = [...this.querySelectorAll('.void-meter-item')].findIndex((el) => inside(el));
    if (item >= 0) return item;
    const bar = this.querySelector('.void-meter-bar');
    // A bar is thin: a finger, and a mouse that is not quite on it, mean the part all the same.
    if (!bar || !inside(bar, nearest ? 16 : 4)) return null;
    let best: number | null = null;
    let distance = nearest ? Infinity : 2;
    for (const el of bar.querySelectorAll<HTMLElement>('.void-meter-part')) {
      const r = el.getBoundingClientRect();
      const away = Math.max(r.left - x, x - r.right, 0);
      if (away < distance) {
        distance = away;
        best = Number(el.dataset.partIndex);
      }
    }
    return best;
  }

  render() {
    const parts = this._parts;
    const used = this._used();
    const all = Math.max(used, this._whole() ?? 0);
    const active = this._reader.active;
    // In percent, so that the shares of the bar always add up to more than 1, as flex-grow needs to fill it.
    const share = (value: number) => (all > 0 ? (value / all) * 100 : 0);
    const left = share(all - used);
    return html`<div class="void-meter-bar" aria-hidden="true">${parts.map((part, i) => (amount(part.value) === 0 ? nothing : html`<div
      class="void-meter-part"
      style=${styleProps({ '--segment-color': seriesColor(part, i), '--_void-meter-share': share(amount(part.value)) })}
      data-part-index=${i}
      data-pattern=${i % 6}
      ?data-dim=${active !== null && active !== i}
    ></div>`))}${left > 1e-7 || used === 0 ? html`<div class="void-meter-rest" style=${styleProps({ '--_void-meter-share': used === 0 ? 100 : left })}></div>` : nothing}</div>${this.hideLegend ? this._label(active, all) : this._legend(active)}`;
  }

  private _legend(active: number | null) {
    if (this._parts.length === 0) return nothing;
    const format = unitNumber(this, this.unit);
    return html`<div class="void-meter-legend" aria-hidden="true">${this._parts.map((part, i) => html`<span
      class="void-meter-item"
      style=${styleProps({ '--segment-color': seriesColor(part, i) })}
      ?data-active=${active === i}
      ?data-dim=${active !== null && active !== i}
    ><i data-pattern=${i % 6}></i><span>${part.name}</span><b>${format(part.value)}</b></span>`)}</div>`;
  }

  /** The name and value of the part being read, under it, where no legend has them. */
  private _label(active: number | null, all: number) {
    if (active === null) return nothing;
    const part = this._parts[active]!;
    const before = this._parts.slice(0, active).reduce((sum, p) => sum + amount(p.value), 0);
    const middle = ((before + amount(part.value) / 2) / all) * 100;
    return html`<div class="void-meter-label" aria-hidden="true" style=${styleProps({ '--_void-meter-at': `${middle}%` })}><span>${part.name}</span><b>${unitNumber(this, this.unit)(part.value)}</b></div>`;
  }
}

if (!customElements.get('void-meter')) {
  customElements.define('void-meter', VoidMeter);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-meter': VoidMeter;
  }
}
