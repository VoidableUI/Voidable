export const DEFAULT_MAX_DEPTH = 32;
export const DEFAULT_MAX_NODES = 1000;
export const DEFAULT_MAX_SVG_PATH_LENGTH = 2048;

const SVG_PATH_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]+$/;

/**
 * Refuse all media URLs except explicit `http:` and `https:` URLs.
 * Blocks `javascript:`, `data:`, `blob:`, `file:`, relative paths, and invalid URLs.
 */
export function sanitizeMediaUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validate and length-cap an SVG path `d` attribute string before rendering.
 */
export function sanitizeSvgPath(
  raw: unknown,
  maxLength: number = DEFAULT_MAX_SVG_PATH_LENGTH,
): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLength) return null;
  if (!SVG_PATH_RE.test(trimmed)) return null;
  return trimmed;
}

/**
 * Verify a custom `markdownRenderer` hook returned DOM nodes or a Lit TemplateResult
 * rather than an unescaped HTML string.
 */
export function isSafeMarkdownResult(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return false;
  if (typeof Node !== 'undefined' && value instanceof Node) return true;
  if (typeof value === 'object' && '_$litType$' in value) return true;
  if (Array.isArray(value)) return value.every((item) => isSafeMarkdownResult(item));
  return false;
}
