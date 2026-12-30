// SPDX-License-Identifier: MIT
//
// The one place that turns an id (a page id, or a story id such as `story:charts-bar-chart--custom-stagger`)
// into a name that is safe in a path. Artifact upload and Windows reject " : < > | * ? and control
// characters, so no file or directory the shots tooling writes may contain one. The readable id stays
// in the manifest, the gallery's index and the report tables; only the path is mapped.
import { readdirSync } from 'node:fs';

/** `story:x` becomes `story-x`; any other character a path cannot hold becomes `_`. */
export const safeName = (id) => id.replace(/:/g, '-').replace(/["<>|*?\u0000-\u001f]/g, '_');

/** The paths under `dir` that hold a character artifact upload or Windows rejects. */
export function unsafePaths(dir) {
  return readdirSync(dir, { recursive: true }).filter((p) => /[":<>|*?\u0000-\u001f]/.test(String(p)));
}

/** The most images an annotation names; the rest are counted. */
export const NAMED = 20;

/** The images as one line each: where, and how much of the image differs. */
export function nameImages(images, limit = NAMED) {
  const lines = images.slice(0, limit).map((i) => {
    const size = i.pixels ? `: ${i.pixels} px (${(i.ratio * 100).toFixed(3)}%)${i.bbox ? ` in ${i.bbox.w}x${i.bbox.h} at ${i.bbox.x},${i.bbox.y}` : ''}${i.delta ? `, by at most ${i.delta} of 255` : ''}` : '';
    return `${i.page} / ${i.look} / ${i.scheme} / ${i.width}px${size}`;
  });
  if (images.length > limit) lines.push(`and ${images.length - limit} more`);
  return lines;
}

/**
 * What a run says about pictures not reliably taken: a line that counts and explains them, then one for each with the
 * sides of a comparison it is about. Beyond `limit` they are counted. Nothing when there are none.
 */
export function unreliableNote(images, limit = Infinity) {
  if (!images.length) return [];
  return [
    `${images.length} image(s) not reliably taken: Chromium collapsed the page during every take, so an open overlay may be on the wrong side. The last take was kept:`,
    ...images.slice(0, limit).map((i) => `${i.page} / ${i.look} / ${i.scheme} / ${i.width}px${Array.isArray(i.unreliable) ? ` (${i.unreliable.join(' and ')})` : ''}`),
    ...(images.length > limit ? [`and ${images.length - limit} more`] : []),
  ];
}

/** The most characters of names in an annotation of expected changes: GitHub cuts a message at 64 KB. */
export const NAMED_CHARS = 50_000;

/**
 * The images as one line for each page, the page that changed most first, and on it the image that changed most.
 * A change of the theme differs everywhere, so a line for each image would hide which pages it reaches.
 */
export function nameByPage(images, { limit = NAMED, chars = NAMED_CHARS } = {}) {
  const ratio = (i) => i.ratio ?? 0;
  const percent = (i) => (i.pixels ? ` ${(i.ratio * 100).toFixed(3)}%` : '');
  const pages = new Map();
  for (const i of [...images].sort((a, b) => ratio(b) - ratio(a))) pages.set(i.page, [...(pages.get(i.page) ?? []), i]);
  const lines = [];
  let named = 0;
  let length = 0;
  for (const [page, list] of pages) {
    const names = list.slice(0, limit).map((i) => `${i.look} / ${i.scheme} / ${i.width}px${percent(i)}`);
    if (list.length > limit) names.push(`and ${list.length - limit} more`);
    const line = `${page} (${list.length}): ${names.join(', ')}`;
    length += line.length + 1;
    if (length > chars) {
      lines.push(`and ${images.length - named} more on ${pages.size - lines.length} more page(s)`);
      break;
    }
    lines.push(line);
    named += list.length;
  }
  return lines;
}
