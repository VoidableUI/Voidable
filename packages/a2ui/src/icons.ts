import { ResolvedBinding } from '@a2ui/web_core';
import { html, nothing, type TemplateResult } from 'lit';
import { sanitizeSvgPath } from './security.js';
import type { A2uiRenderContext } from './types.js';

function unwrap<T = unknown>(val: unknown): T {
  return val instanceof ResolvedBinding ? (val.value as T) : (val as T);
}

/**
 * Compact 24x24 single-path stroke icons authored for all standard A2UI v1.0 icon names.
 * Consumers can override or extend via the surface's `icons` property.
 */
export const DEFAULT_A2UI_ICONS: Readonly<Record<string, string>> = {
  accountCircle: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zm0 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm-5.5 11.5a7 7 0 0 1 11 0',
  add: 'M12 5v14M5 12h14',
  arrowBack: 'M19 12H5M12 19l-7-7 7-7',
  arrowForward: 'M5 12h14M12 5l7 7-7 7',
  attachFile: 'M21 11.5l-8.5 8.5a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8',
  calendarToday: 'M4 6h16v14H4zM8 3v3M16 3v3M4 10h16',
  call: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  camera: 'M4 7h4l2-2h4l2 2h4v12H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7',
  check: 'M5 13l4 4L19 7',
  close: 'M6 6l12 12M18 6L6 18',
  delete: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  download: 'M12 4v11M7 11l5 5 5-5M5 19h14',
  edit: 'M4 20h4L19 9l-4-4L4 16v4M14 6l4 4',
  error: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zm0 6v5m0 4h.01',
  event: 'M4 6h16v14H4zM8 3v3M16 3v3M4 10h16M8 14h3v3H8z',
  fastForward: 'M4 7l7 5-7 5V7zm9 0l7 5-7 5V7z',
  favorite: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  favoriteOff: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10zM4 4l16 16',
  folder: 'M3 6h6l2 2h10v11H3z',
  help: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zm-2.5 7a2.5 2.5 0 0 1 5 .5c0 1.5-2.5 2-2.5 3.5m0 3h.01',
  home: 'M3 11l9-7 9 7v9h-6v-6h-6v6H3z',
  info: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zm0 9v6m0-9h.01',
  locationOn: 'M12 21s-6-5.5-6-11a6 6 0 1 1 12 0c0 5.5-6 11-6 11zm0-11a2 2 0 1 0 0-4 2 2 0 1 0 0 4z',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  lockOpen: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  menu: 'M4 7h16M4 12h16M4 17h16',
  moreHoriz: 'M6 12h.01M12 12h.01M18 12h.01',
  moreVert: 'M12 6h.01M12 12h.01M12 18h.01',
  notifications: 'M6 16h12l-1.5-2V10a4.5 4.5 0 1 0-9 0v4L6 16zm4 3a2 2 0 0 0 4 0',
  notificationsOff: 'M6 16h12l-1.5-2V10a4.5 4.5 0 0 0-8-2.8M4 4l16 16M10 19a2 2 0 0 0 4 0',
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  payment: 'M3 6h18v12H3zM3 10h18M7 15h4',
  person: 'M12 5a4 4 0 1 0 0 8 4 4 0 1 0 0-8zM5 20a7 7 0 0 1 14 0',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  photo: 'M3 5h18v14H3zM8 10a1.5 1.5 0 1 0 0 .01M4 16l5-5 4 4 3-3 5 4',
  play: 'M7 5l12 7-12 7V5z',
  print: 'M6 9V4h12v5M5 9h14v7H5zM7 16h10v4H7z',
  refresh: 'M20 11a8 8 0 1 0-2 5.3M20 5v6h-6',
  rewind: 'M20 7l-7 5 7 5V7zm-9 0l-7 5 7 5V7z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14zM20 20l-4-4',
  send: 'M4 12l16-8-5 8 5 8-16-8z',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8zm0-5v2m0 14v2M4.9 4.9l1.4 1.4m11.4 11.4l1.4 1.4M3 12h2m14 0h2M4.9 19.1l1.4-1.4m11.4-11.4l1.4-1.4',
  share: 'M16 5a2.5 2.5 0 1 0 0 .01M6 12a2.5 2.5 0 1 0 0 .01M16 19a2.5 2.5 0 1 0 0 .01M8.2 10.8l5.6-3.6M8.2 13.2l5.6 3.6',
  shoppingCart: 'M3 5h2l2.5 9h10l2-6H6.5M9 19a1 1 0 1 0 0 .01M17 19a1 1 0 1 0 0 .01',
  skipNext: 'M5 6l9 6-9 6V6zM18 6v12',
  skipPrevious: 'M19 6l-9 6 9 6V6zM6 6v12',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
  starHalf: 'M12 3l-2.8 5.7-6.2.9 4.5 4.4-1 6.2L12 17.3V3z',
  starOff: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9zM4 4l16 16',
  stop: 'M6 6h12v12H6z',
  upload: 'M12 16V5M7 9l5-5 5 5M5 19h14',
  visibility: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6zm10-3a3 3 0 1 0 0 6 3 3 0 1 0 0-6z',
  visibilityOff: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6zM4 4l16 16',
  volumeDown: 'M4 9h4l5-4v14l-5-4H4zM16.5 9.5a4 4 0 0 1 0 5',
  volumeMute: 'M4 9h4l5-4v14l-5-4H4z',
  volumeOff: 'M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6',
  volumeUp: 'M4 9h4l5-4v14l-5-4H4zM16.5 9.5a4 4 0 0 1 0 5M19 7a7 7 0 0 1 0 10',
  warning: 'M12 3L2 20h20L12 3zm0 7v4m0 3h.01',
};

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
