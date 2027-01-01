// SPDX-License-Identifier: MIT
//
// WebGL cannot read custom properties, so the theme's colours are resolved where the canvas is.

/** sRGB and alpha, 0 to 1. */
export type Rgba = [number, number, number, number];

export interface ModelColors {
  body: Rgba;
  selected: Rgba;
  edge: Rgba;
  grid: Rgba;
  plate: Rgba;
  /** Of the part, on the plate. */
  shadow: Rgba;
  /** What `built-height` leaves unbuilt; its alpha is that of a surface seen from the front. */
  ghost: Rgba;
  /** The CSS colours the model itself names. */
  own: Map<string, Rgba>;
}

// Without a theme the properties are undefined and these greys show.
const SOURCES: Record<Exclude<keyof ModelColors, 'own'>, string> = {
  body: 'var(--_void-model-viewer-body, gray)',
  selected: 'var(--_void-model-viewer-selected, black)',
  edge: 'var(--_void-model-viewer-edge, gray)',
  grid: 'var(--_void-model-viewer-grid, gray)',
  plate: 'var(--_void-model-viewer-plate, transparent)',
  shadow: 'var(--_void-model-viewer-shadow, rgb(0 0 0 / 0.3))',
  ghost: 'var(--_void-model-viewer-ghost, rgb(128 128 128 / 0.2))',
};

/** Computes CSS colours, `var()` included, as they are inside the canvas. */
function withProbe<T>(canvas: HTMLCanvasElement, use: (compute: (color: string) => string) => T): T {
  // Inside a canvas nothing is laid out or drawn, and styles are still computed.
  const probe = canvas.ownerDocument.createElement('span');
  canvas.append(probe);
  try {
    return use((color) => {
      // A value that is no colour leaves the one before: start from none.
      probe.style.color = '';
      probe.style.color = color;
      return getComputedStyle(probe).color;
    });
  } finally {
    probe.remove();
  }
}

/** These colours where the canvas is, for a 2D canvas. */
export const resolveColors = (canvas: HTMLCanvasElement, colors: readonly string[]): string[] => withProbe(canvas, (compute) => colors.map(compute));

/** The component tokens (theme: components/model-viewer.css) as numbers, or null where there is no 2D canvas. */
export function readColors(canvas: HTMLCanvasElement, named: Iterable<string> = []): ModelColors | null {
  const pixel = canvas.ownerDocument.createElement('canvas');
  pixel.width = pixel.height = 1;
  const ctx = pixel.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  return withProbe(canvas, (compute) => {
    const read = (color: string, under?: string): Rgba => {
      ctx.clearRect(0, 0, 1, 1);
      for (const layer of under ? [under, color] : [color]) {
        ctx.fillStyle = compute(layer);
        ctx.fillRect(0, 0, 1, 1);
      }
      return Array.from(ctx.getImageData(0, 0, 1, 1).data, (v) => v / 255) as Rgba;
    };
    // Text colours are the foreground at some opacity. The part is solid: it gets what they look like on the page.
    const page = 'var(--void-color-bg, transparent)';
    const own = new Map([...named].map((color) => [color, read(color)] as const));
    return { own, body: read(SOURCES.body, page), selected: read(SOURCES.selected, page), edge: read(SOURCES.edge, page), grid: read(SOURCES.grid), plate: read(SOURCES.plate), shadow: read(SOURCES.shadow), ghost: read(SOURCES.ghost) };
  });
}

/**
 * Calls `onChange` when the theme around `el` may have changed: `data-theme`, a theme, skin or surface, a
 * class or inline style on the element or any ancestor (the root included), the language, or the system
 * colour scheme. One observer; returns the stop.
 */
export function watchTheme(el: Element, onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  const options = {
    attributes: true,
    attributeFilter: ['data-theme', 'data-void-theme', 'data-void-skin', 'data-void-surface', 'class', 'style', 'lang'],
  };
  for (let node: Element | null = el; node; node = node.parentElement) observer.observe(node, options);
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  media?.addEventListener?.('change', onChange);
  return () => {
    observer.disconnect();
    media?.removeEventListener?.('change', onChange);
  };
}
