// SPDX-License-Identifier: MIT
//
// The verdict of the visual job: which differing image is unstable and which is changed, and what the run says.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import sharp from 'sharp';
import { annotations, judge, nameImages } from './ci.mjs';
import { sameImage } from './diff.mjs';
import { MAX_RETAKEN, ROUNDS, classify, recheck } from './retake.mjs';

const equal = async (a, b) => a === b;
const none = { expected: false, acknowledged: false };

test('an image is unstable when any base rendering equals any head rendering', async () => {
  assert.equal(await classify(['a', 'a', 'b'], ['c', 'b'], equal), 'unstable');
  assert.equal(await classify(['a'], ['b', 'a'], equal), 'unstable');
});

test('an image is changed when no base rendering equals a head rendering, also when both sides are unstable', async () => {
  assert.equal(await classify(['a', 'a'], ['b', 'b'], equal), 'changed');
  assert.equal(await classify(['a', 'b'], ['c', 'd'], equal), 'changed');
});

const scratch = mkdtempSync(join(tmpdir(), 'void-shots-test-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

/** A 40x20 image with a box in it, `border` px of it drawn in another colour. */
async function draw(file, { border = 0 } = {}) {
  mkdirSync(join(file, '..'), { recursive: true });
  const data = Buffer.alloc(40 * 20 * 3, 255);
  for (let y = 5; y < 15; y++) for (let x = 5; x < 35; x++) data.fill(y < 5 + border ? 0 : 200, (y * 40 + x) * 3, (y * 40 + x) * 3 + 3);
  await sharp(data, { raw: { width: 40, height: 20, channels: 3 } }).png().toFile(file);
}

const image = (page) => ({ page, look: 'void', scheme: 'dark', width: 390, base: `${page}.png`, head: `${page}.png`, status: 'changed' });

test('recheck photographs only the images that differ, on both sides, and compares every rendering', async () => {
  const dirs = { base: join(scratch, 'base'), head: join(scratch, 'head') };
  // The noisy page has two renderings, with and without a line; the first photographs caught one each.
  await draw(join(dirs.base, 'noisy.png'));
  await draw(join(dirs.head, 'noisy.png'), { border: 1 });
  // The restyled page always has the line in the head and never in the base.
  await draw(join(dirs.base, 'restyled.png'));
  await draw(join(dirs.head, 'restyled.png'), { border: 1 });
  const asked = [];
  const items = [image('noisy'), image('restyled'), { ...image('still'), status: 'same' }];
  await recheck(items, {
    dirs,
    same: sameImage,
    photograph: async (side, shots) => {
      asked.push([side, shots.map((s) => s.page)]);
      const dir = join(scratch, 'retakes', side);
      for (let round = 1; round <= ROUNDS; round++) {
        await draw(join(dir, String(round), 'noisy.png'), { border: side === 'head' && round !== 4 ? 1 : 0 });
        await draw(join(dir, String(round), 'restyled.png'), { border: side === 'head' ? 1 : 0 });
      }
      return dir;
    },
  });
  assert.deepEqual(asked, [['base', ['noisy', 'restyled']], ['head', ['noisy', 'restyled']]]);
  assert.deepEqual(items.map((i) => i.status), ['unstable', 'changed', 'same']);
});

test('recheck leaves more differing images than it can photograph again as changed', async () => {
  const items = Array.from({ length: MAX_RETAKEN + 1 }, (_, i) => image(`p${i}`));
  await recheck(items, { dirs: {}, same: equal, photograph: () => assert.fail('photographed') });
  assert.ok(items.every((i) => i.status === 'changed'));
});

const summary = (over) => ({ changed: 0, removed: 0, unstable: 0, added: 0, changed_images: [], unstable_images: [], removed_images: [], ...over });
const named = (page) => ({ page, look: 'void', scheme: 'dark', width: 390, pixels: 12, ratio: 0.00042, bbox: { x: 1, y: 2, w: 3, h: 4 } });

test('unstable images pass with a warning that names them', () => {
  const s = summary({ unstable: 1, unstable_images: [named('story:donut')] });
  assert.equal(judge(s, none), 'identical');
  const out = annotations(s, 'identical');
  assert.equal(out.length, 1);
  assert.match(out[0], /^::warning title=Unstable images::1 image\(s\).*%0Astory:donut \/ void \/ dark \/ 390px: 12 px \(0\.042%25\) in 3x4 at 1,2$/);
});

test('a changed or removed image fails and is named, whatever is unstable beside it', () => {
  const s = summary({ changed: 1, removed: 1, unstable: 1, changed_images: [named('form')], removed_images: [{ page: 'gone', look: 'void', scheme: 'light', width: 1440 }], unstable_images: [named('story:donut')] });
  assert.equal(judge(s, none), 'unexpected');
  const out = annotations(s, 'unexpected');
  assert.equal(out.length, 2);
  assert.match(out[1], /^::error title=Unexpected visual change::1 image\(s\) differ, 1 removed\..*%0AChanged:%0Aform \/ void \/ dark \/ 390px: 12 px.*%0ARemoved:%0Agone \/ void \/ light \/ 1440px$/);
  assert.equal(judge(summary({ removed: 1 }), none), 'unexpected');
  assert.equal(judge(s, { expected: true, acknowledged: false }), 'expected');
});

test('an annotation names the first twenty images and counts the rest', () => {
  const lines = nameImages(Array.from({ length: 25 }, (_, i) => named(`p${i}`)));
  assert.equal(lines.length, 21);
  assert.equal(lines[20], 'and 5 more');
});
