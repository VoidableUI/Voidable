// The site files a live example points to, and which of them do not exist.
// Example.astro calls this for what it renders, so `mise run docs_build` fails
// on an example that would show an empty picture or a dead download.
import { statSync } from 'node:fs';
import { join } from 'node:path';

const isFile = (path) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

/** Attributes whose value is always a file (`src`, `poster`, `download-src`, ...). */
const loads = (name) => name === 'src' || name === 'poster' || name.endsWith('-src');

/**
 * Site files `html` points to. What an element loads is one whatever its name;
 * any other attribute (`href`) only when the path ends in a file name with an
 * extension, because `/settings` is a page of the example's application.
 * Links to other origins, fragments and `data:` are left out.
 */
export function siteFiles(html) {
  const found = new Set();
  const add = (url, always) => {
    const path = url.trim().replace(/[?#].*$/s, '');
    if (!path || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) return;
    if (always || /^\/(?:[^\s]*\/)?[^\s/]+\.[a-z0-9]+$/i.test(path)) found.add(path);
  };
  for (const [, name, double, single] of html.matchAll(/\s([a-z][a-z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const value = double ?? single;
    const attr = name.toLowerCase();
    if (attr === 'srcset') for (const part of value.split(/,\s+/)) add(part.trim().split(/\s+/)[0], true);
    else add(value, loads(attr));
    if (attr === 'style') for (const [, url] of value.matchAll(/url\(\s*['"]?([^'")]+)/gi)) add(url, true);
  }
  return [...found];
}

/** The site files `html` points to that are not in `publicDir`. A relative path is missing: it depends on the page. */
export const missingFiles = (html, publicDir) =>
  siteFiles(html).filter((path) => !path.startsWith('/') || !isFile(join(publicDir, decodeURIComponent(path))));
