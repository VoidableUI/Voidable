// SPDX-License-Identifier: MIT
//
// Defence in depth: the finished SVG must not script, navigate away or load anything.
import DOMPurify from 'dompurify';

/**
 * Makes CSS unable to load anything. Backslashes go first (an escape can spell `url` or `@import`);
 * then every loader is renamed to something CSS ignores. References to `#ids` in the SVG stay.
 */
export function inertCss(css: string): string {
  return css
    .replace(/\\/g, '')
    .replace(/@import/gi, '@blocked')
    .replace(/image-set\s*\(/gi, 'blocked(')
    .replace(/\b(url|src|image)\s*\((?!\s*["']?#)/gi, 'blocked(');
}

/** The sanitized SVG as nodes, not markup: a page that enforces Trusted Types refuses a string in `innerHTML`. */
export function sanitizeSvg(svg: string): DocumentFragment {
  // A private instance, so these hooks never affect Mermaid's own sanitizing.
  const purify = DOMPurify(window);
  purify.addHook('uponSanitizeAttribute', (_node, data) => {
    const name = data.attrName;
    if (name === 'href' || name === 'xlink:href' || name === 'src') {
      if (!data.attrValue.startsWith('#')) data.keepAttr = false;
    } else if (name === 'style') {
      data.attrValue = inertCss(data.attrValue);
    } else if (/url\s*\(\s*(?!["']?#)|image-set\s*\(|@import/i.test(data.attrValue.replace(/\\/g, ''))) {
      // Presentation attributes (fill, filter, marker-end, ...) take url() and image-set() too.
      data.keepAttr = false;
    }
  });
  purify.addHook('uponSanitizeElement', (node, data) => {
    if (data.tagName === 'style' && node.textContent) node.textContent = inertCss(node.textContent);
  });
  const clean = purify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ['style', 'use'],
    FORBID_TAGS: ['foreignObject', 'script', 'image', 'feImage'],
    RETURN_DOM_FRAGMENT: true,
  });
  if (!clean) throw new Error('The diagram could not be sanitized.');
  return clean;
}
