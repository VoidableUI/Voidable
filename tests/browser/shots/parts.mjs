// SPDX-License-Identifier: MIT
//
// The parts the images of a full run are divided into, so that CI can photograph them in parallel jobs.
//
//   pages-dark        the reference pages in dark (pages-light: in light; pages: in both)
//   stories-1-of-2    the stories whose id falls in the first of two shards
//
// A part holds the base and the head of its images: one machine photographs both. A story's shard comes
// from its id alone, not from its place in the list, so a story the change adds or removes moves no other
// story to another part, and the base and the head agree on where each one belongs.
import { createHash } from 'node:crypto';
import { SCHEMES } from './lib.mjs';

/** The parts CI runs, one job each (the matrix of `visual-part` in ci.yml). Together they hold every image. */
export const PARTS = ['pages-dark', 'pages-light', 'stories-1-of-2', 'stories-2-of-2'];

/**
 * 'pages-dark' -> { pages: ['dark'], stories: null }; 'pages' -> both schemes;
 * 'stories-1-of-2' -> { pages: null, stories: { index: 1, count: 2 } }.
 */
export function parsePart(name) {
  if (name === 'pages') return { pages: SCHEMES, stories: null };
  const scheme = SCHEMES.find((s) => name === `pages-${s}`);
  if (scheme) return { pages: [scheme], stories: null };
  const [, index, count] = (/^stories-(\d+)-of-(\d+)$/.exec(name) ?? []).map(Number);
  if (!(index >= 1 && index <= count)) throw new Error(`unknown part "${name}": pages, pages-<scheme>, or stories-<n>-of-<count>`);
  return { pages: null, stories: { index, count } };
}

/** Whether the story `id` belongs to the shard. No shard holds every story. */
export function inShard(id, shard) {
  if (!shard) return true;
  return (createHash('sha256').update(id).digest().readUInt32BE(0) % shard.count) + 1 === shard.index;
}
