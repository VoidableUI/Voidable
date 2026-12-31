import { ResolvedBinding } from '@a2ui/web_core';
import { html, nothing, type TemplateResult } from 'lit';
import { ICON_PATHS } from './icon-paths.js';
import { sanitizeSvgPath } from './security.js';
import type { A2uiRenderContext } from './types.js';

function unwrap<T = unknown>(val: unknown): T {
  return val instanceof ResolvedBinding ? (val.value as T) : (val as T);
}

/**
 * One 24x24 stroke path for each icon name of the A2UI v1.0 catalog: Tabler's outline icons (`scripts/icons.mjs`).
 * Consumers can override or extend via the surface's `icons` property.
 */
export const DEFAULT_A2UI_ICONS: Readonly<Record<string, string>> = ICON_PATHS;

function renderPathSvg(d: string): TemplateResult {
  return html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d=${d}></path></svg>`;
}

/** Render an A2UI Icon name or `{ svgPath }` securely within configured bounds. */
export function renderA2uiIcon(
  nameOrSpec: unknown,
  ctx: A2uiRenderContext,
  componentId?: string,
): TemplateResult | typeof nothing {
  const resolved = unwrap(nameOrSpec);
  if (typeof resolved === 'string') {
    const custom = ctx.icons?.[resolved];
    if (custom !== undefined) {
      if (typeof custom === 'string') {
        const safe = sanitizeSvgPath(custom, ctx.maxSvgPathLength);
        return safe ? renderPathSvg(safe) : nothing;
      }
      if (typeof custom === 'object' && custom !== null && 'd' in custom && typeof custom.d === 'string') {
        const safe = sanitizeSvgPath(custom.d, ctx.maxSvgPathLength);
        return safe ? renderPathSvg(safe) : nothing;
      }
      if (typeof custom === 'object' && custom !== null && '_$litType$' in custom) {
        return custom;
      }
    }
    const builtin = DEFAULT_A2UI_ICONS[resolved];
    return builtin ? renderPathSvg(builtin) : nothing;
  }

  if (typeof resolved === 'object' && resolved !== null && 'svgPath' in resolved) {
    const rawSvgPath = unwrap((resolved as { svgPath: unknown }).svgPath);
    const safe = sanitizeSvgPath(rawSvgPath, ctx.maxSvgPathLength);
    if (!safe) {
      ctx.reportError({
        code: 'INVALID_SVG_PATH',
        message: ctx.msg('error.invalidSvgPath'),
        surfaceId: ctx.surfaceId,
        componentId,
      });
      return nothing;
    }
    return renderPathSvg(safe);
  }

  return nothing;
}
