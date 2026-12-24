// SPDX-License-Identifier: MIT
//
// Tells an unstable image from a changed one.
//
// One photograph of the base and one of the head differ when the change moved pixels, or when the page
// does not draw the same on every run. Photographing only the images that differ again, several times on
// each side, separates the two: if any rendering of the base equals any rendering of the head, the two
// can look the same and the difference is the page's own (unstable). If none does, the look changed.
import { join } from 'node:path';

/** Retakes of each differing image, for the base and for the head. */
export const ROUNDS = 5;
/**
 * More differing images than this is a change, not noise: they are not retaken and stay changed. It is below the
 * 40 looks of one page: a page that changed in all of them (a component added to the reference sheet) is no noise,
 * and retaking it 400 times reaches the phase's time limit on a slow machine.
 */
export const MAX_RETAKEN = 30;

/**
 * `same(a, b)` says whether two renderings are equal, by the measure the comparison uses.
 * Resolves to 'unstable' when a base rendering equals a head rendering, otherwise to 'changed'.
 */
export async function classify(baseRenderings, headRenderings, same) {
  for (const b of baseRenderings) for (const h of headRenderings) if (await same(b, h)) return 'unstable';
  return 'changed';
}

/**
 * Photographs the `changed` items again and marks the ones that are not changed as `unstable`, in place.
 *
 *   photograph(side, items)  takes ROUNDS photographs of each item ('base' or 'head') and resolves to the
 *                            directory that holds them, as <round>/<the item's file>
 *   dirs                     { base, head }: the directories of the first photographs, which count too
 */
export async function recheck(items, { photograph, dirs, same, rounds = ROUNDS, max = MAX_RETAKEN }) {
  const suspects = items.filter((i) => i.status === 'changed');
  if (!suspects.length) return;
  if (suspects.length > max) {
    console.log(`${suspects.length} images differ, more than the ${max} that are photographed again: all count as changed`);
    return;
  }
  const renderings = {};
  for (const side of ['base', 'head']) {
    const dir = await photograph(side, suspects);
    renderings[side] = (item) => [join(dirs[side], item[side]), ...Array.from({ length: rounds }, (_, i) => join(dir, String(i + 1), item[side]))];
  }
  for (const item of suspects) {
    item.status = await classify(renderings.base(item), renderings.head(item), same);
    console.log(`${item.page} / ${item.look} / ${item.scheme} / ${item.width}px: ${item.status}`);
  }
}
