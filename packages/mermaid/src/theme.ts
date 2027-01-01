// SPDX-License-Identifier: MIT
//
// Mermaid's colour maths cannot read var(), oklch() or color-mix(), so theme tokens are resolved
// where the element is and handed over as hex.

const THEME_TOKENS = {
  background: '--void-color-bg',
  primaryColor: '--void-color-bg-elevated',
  secondaryColor: '--void-color-bg-secondary',
  tertiaryColor: '--void-color-surface',
  primaryTextColor: '--void-color-text',
  secondaryTextColor: '--void-color-text',
  tertiaryTextColor: '--void-color-text',
  textColor: '--void-color-text',
  primaryBorderColor: '--void-color-border-strong',
  secondaryBorderColor: '--void-color-border-strong',
  tertiaryBorderColor: '--void-color-border',
  lineColor: '--void-color-text-muted',
  noteBkgColor: '--void-color-bg-secondary',
  noteTextColor: '--void-color-text',
  noteBorderColor: '--void-color-border',
} as const;

/**
 * Theme variables for Mermaid as resolved inside `parent`. Without a theme package loaded the tokens
 * are undefined and only the font is passed on, so Mermaid's own palette applies.
 */
export function readTheme(parent: HTMLElement): Record<string, string | boolean> {
  const vars: Record<string, string | boolean> = {};
  const style = getComputedStyle(parent);
  if (style.fontFamily) vars.fontFamily = style.fontFamily;
  if (!style.getPropertyValue(THEME_TOKENS.textColor).trim()) return vars;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  } catch {
    // No canvas: Mermaid's default palette applies.
  }
  if (!ctx) return vars;

  const probe = document.createElement('span');
  parent.append(probe);
  const toHex = (token: string, under?: string): string => {
    probe.style.color = `var(${token})`;
    ctx.clearRect(0, 0, 1, 1);
    if (under) {
      ctx.fillStyle = under;
      ctx.fillRect(0, 0, 1, 1);
    }
    ctx.fillStyle = getComputedStyle(probe).color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  };

  let background: string;
  try {
    background = toHex(THEME_TOKENS.background);
    for (const [name, token] of Object.entries(THEME_TOKENS)) vars[name] = toHex(token, background);
  } finally {
    probe.remove();
  }
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
  vars.darkMode = r * 0.299 + g * 0.587 + b * 0.114 < 128;
  return vars;
}

/**
 * Calls `onChange` when the theme around `el` may have changed: `data-theme`, a theme, skin or surface,
 * the page's ligature setting, a class or inline style on the element or any ancestor, or the system colour scheme. Returns the stop.
 */
export function watchTheme(el: Element, onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  const options = {
    attributes: true,
    attributeFilter: ['data-theme', 'data-void-theme', 'data-void-skin', 'data-void-surface', 'data-shape', 'data-void-ligatures', 'class', 'style', 'lang'],
  };
  // Out of a shadow root too: the theme and the settings of the page are on <html>.
  for (let node: Element | null = el; node; node = node.parentElement ?? (node.getRootNode() as Partial<ShadowRoot>).host ?? null) observer.observe(node, options);
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  media?.addEventListener?.('change', onChange);
  return () => {
    observer.disconnect();
    media?.removeEventListener?.('change', onChange);
  };
}
