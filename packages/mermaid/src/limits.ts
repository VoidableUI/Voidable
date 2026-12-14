// SPDX-License-Identifier: MIT

export const DEFAULT_MAX_CHARS = 10_000;
export const DEFAULT_MAX_EDGES = 200;

/** Why a diagram is shown as its source: `void-error`'s `detail.reason`. */
export type VoidMermaidErrorReason = 'too-large' | 'unsafe' | 'render';

/**
 * Mermaid loads some resources while it is still laying a diagram out, before
 * the finished SVG can be sanitized, so sources able to name one are refused.
 */
const RESOURCE_PATTERNS = [
  /url\s*\(/i,
  /@import/i,
  /image-set\s*\(/i,
  /<\s*(img|image|iframe|object|embed|video|audio|source|link|style|script)\b/i,
  /!\[/,
  // Image and icon-pack node shapes: A@{ img: "https://..." }
  // Deliberately broad: a quoted '}' must not hide a later key.
  /@\{[\s\S]*(\bimg\b|\\)/i,
  // CSS or YAML escapes can spell any of the above. A statement starts a line (\n or \r) or follows a ';'.
  /(^|[;\r\n])\s*(style|classDef|linkStyle|cssClass)\b.*\\/i,
  /themeCSS/i,
];

/** Whether `source` may be handed to Mermaid at all; `null` when it may. */
export function refusalReason(source: string, maxChars = DEFAULT_MAX_CHARS): 'too-large' | 'unsafe' | null {
  if (source.length > maxChars) return 'too-large';
  if (RESOURCE_PATTERNS.some((pattern) => pattern.test(source))) return 'unsafe';
  return null;
}
