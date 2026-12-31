import { html, nothing, type TemplateResult } from 'lit';
import { styleProps } from '../../style-props.js';

/** Height of one line of the legend, in pixels: a chart with a legend draws its plot this much lower. */
export const LEGEND_HEIGHT = 28;

/** The colour of the series at `index`: its own, or the palette's. */
export function seriesColor(series: { color?: string }, index: number): string {
  return series.color ?? `var(--void-chart-series-${(index % 6) + 1})`;
}

/**
 * The name and colour of every series, above the drawing; nothing where there is only one name to tell. It wraps, so
 * that every name is there in full. Hidden from assistive technology: the data table has the names as its headers.
 */
export function legend(prefix: string, series: ReadonlyArray<{ name: string; color?: string }>): TemplateResult | typeof nothing {
  const named = series.map((s, i) => ({ name: s.name, color: seriesColor(s, i) })).filter((s) => s.name !== '');
  if (named.length < 2) return nothing;
  return html`<div class=${`${prefix}-legend`} aria-hidden="true">${named.map((s) =>
    html`<span class=${`${prefix}-legend-item`} style=${styleProps({ '--series-color': s.color })}><i></i>${s.name}</span>`)}</div>`;
}
