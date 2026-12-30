// SPDX-License-Identifier: MIT
//
// Compares two capture directories image by image.
//
//   compareDirs(baseDir, headDir, outDir) -> { items, base, head }
//
// An image that is byte-identical in both is `same` without decoding it. One
// that differs is decoded (sharp), the rows that differ are found by comparing
// bytes, and only those rows go through pixelmatch (with a small anti-aliasing
// tolerance). An image whose pixels differ, but none beyond that tolerance (a
// small colour shift, say), is `slight`: reported, never a failure. The diff
// image is the head, faded, with every changed pixel in red.
// A size difference counts as change (the missing area is changed pixels).
// Images in only one side are `added` or `removed`.
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import pixelmatch from 'pixelmatch';
import sharp from 'sharp';
import { safeName } from './names.mjs';

export const TOLERANCE = 0.1;

async function decode(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** The image on a transparent canvas of the given size. */
function pad(img, width, height) {
  if (img.width === width && img.height === height) return img.data;
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0; y < img.height; y++) img.data.copy(out, y * width * 4, y * img.width * 4, (y + 1) * img.width * 4);
  return out;
}

/**
 * Compares two images and, when they differ and `diffFile` is given, draws the difference there.
 * `changed` counts the pixels beyond the tolerance. When there are none, `slight` counts the pixels that
 * differ at all, and `delta` is the largest difference in one channel (of 255).
 */
export async function diffImages(baseFile, headFile, diffFile) {
  const [a, b] = await Promise.all([decode(baseFile), decode(headFile)]);
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  const A = pad(a, width, height);
  const B = pad(b, width, height);
  const stride = width * 4;
  let r0 = -1;
  let r1 = -1;
  for (let y = 0; y < height; y++) {
    if (A.compare(B, y * stride, (y + 1) * stride, y * stride, (y + 1) * stride) !== 0) {
      if (r0 < 0) r0 = y;
      r1 = y;
    }
  }
  const size = { base: [a.width, a.height], head: [b.width, b.height] };
  if (r0 < 0) return { changed: 0, slight: 0, ratio: 0, size };

  // The head, faded toward white, everywhere; pixelmatch draws the region that differs.
  const out = Buffer.allocUnsafe(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = 255 - (255 - B[i]) * 0.25;
    out[i + 1] = 255 - (255 - B[i + 1]) * 0.25;
    out[i + 2] = 255 - (255 - B[i + 2]) * 0.25;
    out[i + 3] = 255;
  }
  const rows = r1 - r0 + 1;
  const region = out.subarray(r0 * stride, (r1 + 1) * stride);
  const changed = pixelmatch(A.subarray(r0 * stride, (r1 + 1) * stride), B.subarray(r0 * stride, (r1 + 1) * stride), region, width, rows, {
    threshold: TOLERANCE,
    alpha: 0.25,
    diffColor: [255, 45, 85],
    aaColor: [255, 200, 0],
  });
  // Nothing beyond the tolerance, yet the rows differ: the strict pass marks every pixel that is not equal.
  let slight = 0;
  let delta = 0;
  if (!changed) {
    for (let i = r0 * stride; i < (r1 + 1) * stride; i += 4) {
      const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]), Math.abs(A[i + 3] - B[i + 3]));
      if (!d) continue;
      slight++;
      if (d > delta) delta = d;
      out.set([255, 45, 85, 255], i);
    }
  }
  // The box around the changed pixels: the gallery crops its thumbnail to it.
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = r0; y <= r1; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (out[i] === 255 && out[i + 1] === 45 && out[i + 2] === 85) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (diffFile) {
    mkdirSync(dirname(diffFile), { recursive: true });
    await sharp(out, { raw: { width, height, channels: 4 } }).png({ compressionLevel: 3 }).toFile(diffFile);
  }
  return { changed, slight, ...(slight ? { delta } : {}), ratio: (changed || slight) / (width * height), bbox: x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, size };
}

/** Whether two images are equal by the measure compareDirs uses: the same bytes, or no pixel beyond the tolerance. */
export async function sameImage(a, b) {
  return readFileSync(a).equals(readFileSync(b)) || (await diffImages(a, b, null)).changed === 0;
}

// The key names an image by its readable page id; the path it is written to goes through safeName.
const key = (s) => `${s.page}/${s.look}.${s.scheme}.${s.width}`;
const diffPath = (s) => `diff/${safeName(s.page)}/${s.look}.${s.scheme}.${s.width}.png`;

/** Notes on an item that its picture of `side` ("base", "head") is one of which every take went wrong. */
export function markUnreliable(item, side) {
  item.unreliable = [...new Set([...(item.unreliable ?? []), side])];
}

/**
 * Image paths are relative to the capture directories; `diff` is relative to outDir.
 * Items: { page, look, scheme, width, status: same|slight|changed|added|removed, ... }; `unreliable` lists the
 * sides whose picture is unreliable, whatever the status: two wrong pictures can be equal.
 */
export async function compareDirs(baseDir, headDir, outDir, concurrency = 6) {
  const base = JSON.parse(readFileSync(join(baseDir, 'manifest.json'), 'utf8'));
  const head = JSON.parse(readFileSync(join(headDir, 'manifest.json'), 'utf8'));
  const baseMap = new Map(base.shots.map((s) => [key(s), s]));
  const headMap = new Map(head.shots.map((s) => [key(s), s]));
  // Two ids that map to one safe name would overwrite each other's files.
  const seen = new Map();
  for (const s of [...base.shots, ...head.shots]) {
    const name = safeName(s.page);
    if (seen.has(name) && seen.get(name) !== s.page) throw new Error(`pages "${seen.get(name)}" and "${s.page}" map to the same path name "${name}"`);
    seen.set(name, s.page);
  }
  const items = [];
  const todo = [];
  for (const [k, h] of headMap) {
    const b = baseMap.get(k);
    const item = { page: h.page, look: h.look, scheme: h.scheme, width: h.width, head: h.file };
    if (!b) {
      items.push({ ...item, status: 'added' });
      continue;
    }
    item.base = b.file;
    const bf = join(baseDir, b.file);
    const hf = join(headDir, h.file);
    if (readFileSync(bf).equals(readFileSync(hf))) {
      items.push({ ...item, status: 'same' });
      continue;
    }
    todo.push({ item, k, bf, hf });
  }
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const { item, k, bf, hf } = todo[next++];
      const diff = diffPath(item);
      const r = await diffImages(bf, hf, join(outDir, diff));
      // Neither: the files differ, the pixels do not.
      items.push(r.changed || r.slight ? { ...item, status: r.changed ? 'changed' : 'slight', ...r, diff } : { ...item, status: 'same' });
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  for (const [k, b] of baseMap) if (!headMap.has(k)) items.push({ page: b.page, look: b.look, scheme: b.scheme, width: b.width, base: b.file, status: 'removed' });
  for (const item of items) {
    if (baseMap.get(key(item))?.unreliable) markUnreliable(item, 'base');
    if (headMap.get(key(item))?.unreliable) markUnreliable(item, 'head');
  }
  return { items, base, head };
}
