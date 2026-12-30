// SPDX-License-Identifier: MIT
//
// The verdict of the visual job: which differing image is unstable and which is changed, and what the run says.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { join } from 'node:path';
import { after, test } from 'node:test';
import sharp from 'sharp';
import { annotations, judge, unchangedText } from './ci.mjs';
import { compareDirs, sameImage } from './diff.mjs';
import { MAX_TAKES } from './browser.mjs';
import { parseArgs, photograph, plan } from './capture.mjs';
import { TOOLING_ROOT, closeServer } from './lib.mjs';
import { NAMED_CHARS, nameByPage, nameImages, unreliableNote } from './names.mjs';
import { PARTS, inShard, parsePart } from './parts.mjs';
import { Phases, command } from './phases.mjs';
import { MAX_RETAKEN, ROUNDS, classify, recheck } from './retake.mjs';
import { photographStories } from './stories.mjs';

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
async function draw(file, { border = 0, box = 200, compressionLevel = 6 } = {}) {
  mkdirSync(join(file, '..'), { recursive: true });
  const data = Buffer.alloc(40 * 20 * 3, 255);
  for (let y = 5; y < 15; y++) for (let x = 5; x < 35; x++) data.fill(y < 5 + border ? 0 : box, (y * 40 + x) * 3, (y * 40 + x) * 3 + 3);
  await sharp(data, { raw: { width: 40, height: 20, channels: 3 } }).png({ compressionLevel }).toFile(file);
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

const summary = (over) => ({ changed: 0, slight: 0, removed: 0, unstable: 0, unreliable: 0, added: 0, unreliable_images: [], changed_images: [], slight_images: [], unstable_images: [], removed_images: [], ...over });
const named = (page) => ({ page, look: 'void', scheme: 'dark', width: 390, pixels: 12, ratio: 0.00042, bbox: { x: 1, y: 2, w: 3, h: 4 } });

test('a colour shift below the tolerance is a slight change, not an identical image', async () => {
  const dir = (side) => join(scratch, 'slight', side);
  const pages = { shifted: [{}, { box: 197 }], restyled: [{}, { box: 90 }], recoded: [{}, { compressionLevel: 0 }], still: [{}, {}] };
  for (const [ix, side] of ['base', 'head'].entries()) {
    for (const [page, looks] of Object.entries(pages)) await draw(join(dir(side), `${page}.png`), looks[ix]);
    const shots = Object.keys(pages).map((page) => ({ page, look: 'void', scheme: 'dark', width: 390, file: `${page}.png` }));
    writeFileSync(join(dir(side), 'manifest.json'), JSON.stringify({ shots }));
  }
  const { items } = await compareDirs(dir('base'), dir('head'), dir('out'));
  const by = Object.fromEntries(items.map((i) => [i.page, i]));
  assert.deepEqual(Object.keys(pages).map((p) => by[p].status), ['slight', 'changed', 'same', 'same']);
  const { changed, slight, delta, bbox, diff } = by.shifted;
  assert.deepEqual({ changed, slight, delta, bbox }, { changed: 0, slight: 300, delta: 3, bbox: { x: 5, y: 5, w: 30, h: 10 } });
  assert.ok(existsSync(join(dir('out'), diff)), 'the difference is drawn');
  // Not a difference to photograph again: that is for the images that would fail the job.
  await recheck([by.shifted], { dirs: {}, same: sameImage, photograph: () => assert.fail('photographed') });
});

test('slightly changed images pass with a warning that names them', () => {
  const s = summary({ slight: 1, slight_images: [{ ...named('form'), delta: 3 }] });
  assert.equal(judge(s, none), 'identical');
  const out = annotations(s, 'identical');
  assert.equal(out.length, 1);
  assert.match(out[0], /^::warning title=Slightly changed images::1 image\(s\).*%0Aform \/ void \/ dark \/ 390px: 12 px .*, by at most 3 of 255$/);
  assert.match(unchangedText(s), /changed slightly/);
  assert.equal(unchangedText(summary()), 'No pixel differs in the images both have.');
});

test('unstable images pass with a warning that names them', () => {
  const s = summary({ unstable: 1, unstable_images: [named('story:donut')] });
  assert.equal(judge(s, none), 'identical');
  const out = annotations(s, 'identical');
  assert.equal(out.length, 1);
  assert.match(out[0], /^::warning title=Unstable images::1 image\(s\).*%0Astory:donut \/ void \/ dark \/ 390px: 12 px \(0\.042%25\) in 3x4 at 1,2$/);
});

/** A browser whose page collapses during its first `collapses` photographs. */
function collapsing(collapses) {
  const seen = { takes: 0 };
  const page = {
    on: () => {},
    goto: async () => {},
    close: async () => {},
    addStyleTag: async () => {},
    waitForFunction: async () => {},
    screenshot: async () => void seen.takes++,
    evaluate: async (fn) => {
      const source = String(fn);
      if (/!window\.__collapsed/.test(source)) return seen.takes > collapses;
      if (/sb-show-errordisplay/.test(source)) return null;
      return /scrollHeight/.test(source) ? 2000 : 0;
    },
  };
  const context = { clock: { setFixedTime: async () => {} }, newPage: async () => page, close: async () => {}, addInitScript: async () => {}, route: async () => {} };
  return { seen, browser: { newContext: async () => context } };
}

test('a picture of which every take collapsed is kept and marked unreliable, of a page and of a story', async () => {
  const root = join(scratch, 'storybook');
  mkdirSync(join(root, 'storybook-static'), { recursive: true });
  writeFileSync(join(root, 'storybook-static/index.json'), JSON.stringify({ entries: { a: { type: 'story', id: 'menu--open', title: 'Menu', name: 'Open' } } }));
  const job = { page: { id: 'form' }, look: { id: 'void' }, scheme: 'dark', width: 390 };
  const takers = {
    page: (browser) => photograph(browser, 'http://x', job, join(scratch, 'taken/form.png')),
    story: async (browser) => {
      const { shots, failures } = await photographStories(browser, root, join(scratch, 'taken'), { schemes: new Set(['dark']), widths: new Set(['390']) });
      assert.deepEqual(failures, []);
      assert.equal(shots.length, 1, 'no picture is skipped');
      return shots[0];
    },
  };
  for (const [what, take] of Object.entries(takers)) {
    const last = collapsing(MAX_TAKES - 1);
    assert.equal((await take(last.browser)).unreliable, undefined, `${what}: the last take was right`);
    assert.equal(last.seen.takes, MAX_TAKES);
    const never = collapsing(Infinity);
    assert.equal((await take(never.browser)).unreliable, true, `${what}: every take was wrong`);
    assert.equal(never.seen.takes, MAX_TAKES);
  }
});

test('a picture not reliably taken is named, also when the base and the head are equal', async () => {
  const dir = (side) => join(scratch, 'unreliable', side);
  const wrong = { base: ['both', 'gone'], head: ['both', 'one', 'fresh'] };
  const pages = { base: ['both', 'one', 'gone', 'fine'], head: ['both', 'one', 'fresh', 'fine'] };
  for (const side of ['base', 'head']) {
    for (const page of pages[side]) await draw(join(dir(side), `${page}.png`));
    const shots = pages[side].map((page) => ({ page, look: 'void', scheme: 'dark', width: 390, file: `${page}.png`, ...(wrong[side].includes(page) ? { unreliable: true } : {}) }));
    writeFileSync(join(dir(side), 'manifest.json'), JSON.stringify({ shots }));
  }
  const { items } = await compareDirs(dir('base'), dir('head'), dir('out'));
  assert.deepEqual(Object.fromEntries(items.map((i) => [i.page, [i.status, i.unreliable]])), {
    both: ['same', ['base', 'head']],
    one: ['same', ['head']],
    fresh: ['added', ['head']],
    fine: ['same', undefined],
    gone: ['removed', ['base']],
  });
  const images = items.filter((i) => i.unreliable && i.status === 'same');
  const s = summary({ unreliable: images.length, unreliable_images: images });
  // It warns; the verdict is that of the comparison.
  assert.equal(judge(s, none), 'identical');
  const out = annotations(s, 'identical');
  assert.equal(out.length, 1);
  assert.match(out[0], /^::warning title=Images not reliably taken::2 image\(s\) not reliably taken: .*%0Aboth \/ void \/ dark \/ 390px \(base and head\)%0Aone \/ void \/ dark \/ 390px \(head\)$/);
  assert.match(unchangedText(s), /not reliably taken/);
  assert.deepEqual(unreliableNote([]), []);
  assert.equal(unreliableNote([named('a'), named('b')], 1).at(-1), 'and 1 more');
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

test('expected changes pass with one notice that counts them and names them by page, worst first', () => {
  const of = (page, look, ratio) => ({ ...named(page), look, ratio });
  const s = summary({ changed: 4, removed: 1, changed_images: [of('form', 'void', 0.01), of('sheet', 'paper', 0.02), of('form', 'loft', 0.3), of('sheet', 'void', 0.1)], removed_images: [{ page: 'gone', look: 'void', scheme: 'light', width: 1440 }] });
  for (const d of [{ expected: true, acknowledged: false }, { expected: false, acknowledged: true }]) assert.equal(judge(s, d), 'expected');
  const out = annotations(s, 'expected', 'visual-review-pages-dark');
  assert.equal(out.length, 1);
  assert.match(out[0], /^::notice title=Expected visual changes::4 image\(s\) differ, 1 removed\..* visual-review-pages-dark artifact\.%0A/);
  assert.deepEqual(out[0].split('%0A').slice(1), [
    'Changed, the most first:',
    'form (2): loft / dark / 390px 30.000%25, void / dark / 390px 1.000%25',
    'sheet (2): void / dark / 390px 10.000%25, paper / dark / 390px 2.000%25',
    'Removed:',
    'gone (1): void / light / 1440px',
  ]);
  // Nothing changed: nothing to say, whatever was expected.
  assert.deepEqual(annotations(summary(), judge(summary(), { expected: true, acknowledged: false })), []);
});

test('a notice of many changes stays within what an annotation holds, and counts what it leaves out', () => {
  const many = (pages, each) => Array.from({ length: pages * each }, (_, i) => ({ ...named(`story:components-thing-${i % pages}--default`), look: `look-${i}` }));
  assert.match(nameByPage(many(1, 25))[0], /^story:components-thing-0--default \(25\): look-0 .*look-19 [^,]*, and 5 more$/);
  assert.equal(nameByPage(many(300, 2)).length, 300, 'every story of a part');
  const lines = nameByPage(many(3000, 2));
  assert.ok(lines.join('\n').length < NAMED_CHARS + 100);
  assert.equal(lines.at(-1), `and ${6000 - 2 * (lines.length - 1)} more on ${3000 - (lines.length - 1)} more page(s)`);
});

test('an annotation names the first twenty images and counts the rest', () => {
  const lines = nameImages(Array.from({ length: 25 }, (_, i) => named(`p${i}`)));
  assert.equal(lines.length, 21);
  assert.equal(lines[20], 'and 5 more');
});

test('a server closes while a connection that never carried a request is open', { timeout: 10_000 }, async (t) => {
  // Chromium holds such a spare connection; a plain close() waits for it without end.
  const server = createServer((_, res) => res.end());
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const accepted = new Promise((ok) => server.once('connection', ok));
  const socket = connect(server.address().port, '127.0.0.1');
  socket.on('error', () => {});
  t.after(() => socket.destroy());
  await accepted;
  await closeServer(server);
});

test('a page under another condition is photographed in the default theme only', () => {
  const looks = ['void', 'paper'].map((id) => ({ id, kind: 'theme', name: id }));
  const of = (page) => [...new Set(plan(parseArgs(['--out', scratch, '--page', page]), looks).map((j) => j.look.id))];
  assert.deepEqual([of('form'), of('rtl-form'), of('contrast-form'), of('text-200-form')], [['void', 'paper'], ['void'], ['void'], ['void']]);
});

test('every image belongs to exactly one of the parts CI photographs', () => {
  const ids = Array.from({ length: 600 }, (_, i) => `components-thing-${i}--default`);
  const shards = PARTS.map((p) => parsePart(p).stories).filter(Boolean);
  for (const id of ids) assert.equal(shards.filter((s) => inShard(id, s)).length, 1, id);
  for (const s of shards) assert.ok(ids.filter((id) => inShard(id, s)).length > 250, 'the shards are about as large');
  assert.equal(inShard('any', null), true);

  const looks = [{ id: 'void', kind: 'theme', name: 'void' }];
  const jobs = (...args) => plan(parseArgs(['--out', scratch, ...args]), looks).length;
  assert.ok(jobs() > 0);
  // Half of the reference pages' images in each of the two page parts, none in a part of stories.
  assert.deepEqual(PARTS.map((p) => jobs('--part', p)), PARTS.map((p) => (p.startsWith('pages-') ? jobs() / 2 : 0)));
  assert.equal(jobs('--part', 'pages'), jobs());
  assert.equal(jobs('--part', 'pages-dark', '--scheme', 'light'), 0);
  for (const bad of ['stories', 'stories-0-of-2', 'stories-3-of-2', 'page', 'pages-blue']) assert.throws(() => parseArgs(['--out', scratch, '--part', bad]), /unknown part/);
});

test('ci.yml runs every part, and the visual job gives their verdict', () => {
  const ci = readFileSync(join(TOOLING_ROOT, '.github/workflows/ci.yml'), 'utf8');
  const job = (name) => ci.split(new RegExp(`^  ${name}:\\n`, 'm'))[1].split(/^  \S/m)[0];
  assert.deepEqual([...job('visual-part').matchAll(/^ {10}- (\S+)$/gm)].map((m) => m[1]), PARTS);
  assert.match(job('visual'), /needs: \[visual-part\]/);
  assert.match(job('visual'), /always\(\) && github\.event_name == 'pull_request'/);
});

const quiet = (options) => new Phases({ log: () => {}, ...options });

test('phases report how long each took, and how long an image took', async () => {
  const phases = quiet();
  assert.equal(await phases.run('base: stories', 1, async () => 7, { images: (n) => n }), 7);
  await assert.rejects(phases.run('gallery', 1, async () => { throw new Error('no'); }), /^Error: no$/);
  phases.done[0].ms = 70_000;
  phases.done[1].ms = 2000;
  assert.deepEqual(phases.lines(), ['base: stories: 1 min 10 s, 7 images, 10000 ms each', 'gallery: 2 s (failed)', 'total: 1 min 12 s']);
});

test('a phase that hangs is stopped with its name and what it was working on', { timeout: 10_000 }, async () => {
  const never = () => new Promise(() => {});
  const limit = quiet();
  let aborted;
  await assert.rejects(
    limit.run('head: stories', 0.001, (signal) => {
      aborted = signal;
      limit.start('stories/a.png')();
      limit.start('stories/b.png');
      return never();
    }),
    /the phase "head: stories" was stopped: it reached its limit of 0\.001 min\. Still working on: stories\/b\.png \(for 0 s\)$/,
  );
  assert.equal(aborted.aborted, true);

  const stalled = quiet({ stalled: 0.001 });
  const photographs = { images: () => 1 };
  await assert.rejects(stalled.run('base: stories', 1, () => (stalled.start('stories/c.png'), never()), photographs), /an image took more than 0\.001 min\. Still working on: stories\/c\.png/);
  await assert.rejects(stalled.run('base: retakes', 1, () => (stalled.start('stories/c.png')(), never()), photographs), /"base: retakes" was stopped: it had finished its images and did not end/);
});

test('a command is stopped with the processes it started', { timeout: 10_000 }, async () => {
  const controller = new AbortController();
  const run = command('sh', ['-c', 'sleep 30 & wait'], { cwd: scratch, signal: controller.signal });
  controller.abort();
  await assert.rejects(run, /^Error: sh .* failed/);
  await assert.rejects(command('sh', ['-c', 'exit 3'], { cwd: scratch }), /failed in/);
});
