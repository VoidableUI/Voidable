// SPDX-License-Identifier: MIT
//
// Photographs two refs and builds the before/after gallery.
//
//   node shots/compare.mjs <base-ref> [<head-ref>] [--out DIR] [--keep] [capture filters]
//
// Each ref is checked out in a temporary git worktree, installed and built
// there (`mise run build`), and photographed by THIS checkout's tooling: the ref
// does not need to contain any of the screenshot code. When <head-ref> is
// omitted the head is the current working tree (it must be built already; the
// mise task does that). The filters are the ones `mise run shots` takes
// (--page, --theme, --skin, --scheme, --width, --smoke, --part, --jobs).
//
// Images that differ are photographed again, several times on each side, while both
// builds still exist: one whose base and head can look the same is unstable, not
// changed (retake.mjs).
//
// Output (default tmp/shots/compare): base/, head/ (captures), retakes/, gallery/ (open
// gallery/index.html), summary.json and summary.md (what changed, worst first).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { capture, recapture, parseArgs as parseCapture } from './capture.mjs';
import { markUnreliable, sameImage } from './diff.mjs';
import { buildGallery } from './gallery.mjs';
import { TOOLING_ROOT } from './lib.mjs';
import { nameImages, unreliableNote, unsafePaths } from './names.mjs';
import { Phases, command } from './phases.mjs';
import { ROUNDS, recheck } from './retake.mjs';

const git = (args, cwd = TOOLING_ROOT) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

/** Splits the command line into refs, our own options and the capture filters. */
function parse(argv) {
  const refs = [];
  const own = { out: join(TOOLING_ROOT, 'tmp/shots/compare'), keep: false, title: null };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') own.out = resolve(argv[++i]);
    else if (a === '--title') own.title = argv[++i];
    else if (a === '--keep') own.keep = true;
    else if (a === '--smoke' || a === '--stories') rest.push(a);
    else if (a.startsWith('--')) rest.push(a, argv[++i]);
    else refs.push(a);
  }
  if (refs.length < 1 || refs.length > 2) throw new Error('usage: compare.mjs <base-ref> [<head-ref>] [--out DIR] [--keep] [filters]');
  return { refs, own, rest };
}

/** How many minutes these steps may take; a capture has its own limits. */
const LIMITS = { build: 10, compare: 5, retakes: 8, gallery: 3 };

/** A worktree of `ref`, built. Returns its path. */
async function checkout(ref, dir, signal) {
  console.log(`\n== ${ref}: check out, install, build`);
  git(['worktree', 'add', '--detach', dir, ref]);
  // The worktree's own mise.toml is not trusted by default; its tasks are the repository's.
  await command('mise', ['trust', dir], { cwd: dir, signal });
  // A change of the Node or pnpm version leaves this checkout with other ones than the ref pins. Only these two: the
  // build needs no other tool of mise.toml.
  await command('mise', ['install', 'node', 'npm:pnpm'], { cwd: dir, signal });
  await command('mise', ['run', 'build'], { cwd: dir, env: { MISE_TASK_RUN_AUTO_INSTALL: 'false' }, signal });
  return dir;
}

export async function compare(argv, { phases = new Phases() } = {}) {
  const { refs, own, rest } = parse(argv);
  const [baseRef, headRef] = refs;
  const sha = (r) => git(['rev-parse', '--short=10', `${r}^{commit}`]);
  const baseSha = sha(baseRef);
  const headSha = headRef ? sha(headRef) : `${sha('HEAD')}${git(['status', '--porcelain']) ? '+worktree' : ''}`;
  rmSync(own.out, { recursive: true, force: true });
  mkdirSync(own.out, { recursive: true });
  const scratch = mkdtempSync(join(tmpdir(), 'void-shots-'));
  const made = [];
  try {
    // Listed before it is built, so that a build that fails or is stopped leaves no worktree behind.
    const build = (side, ref) => {
      const dir = join(scratch, side);
      made.push(dir);
      return phases.run(`${side}: install and build`, LIMITS.build, (signal) => checkout(ref, dir, signal));
    };
    const baseRoot = await build('base', baseRef);
    let headRoot = TOOLING_ROOT;
    if (headRef) headRoot = await build('head', headRef);
    const roots = { base: baseRoot, head: headRoot };
    const dirs = { base: join(own.out, 'base'), head: join(own.out, 'head') };
    for (const [name, root] of Object.entries(roots)) {
      console.log(`\n== photograph ${name} (${root})`);
      const opts = parseCapture(['--out', dirs[name], '--root', root, ...rest]);
      const { failures, broken } = await capture(opts, { phases, side: name });
      if (failures.length) throw new Error(`the ${name} capture had ${failures.length} problem(s)`);
      // A story that already throws in the base is not this change's doing: it has no image to compare with.
      if (broken.length && name === 'head') throw new Error(`${broken.length} image(s) of the head could not be taken: the story throws`);
    }
    console.log('\n== gallery');
    const data = await buildGallery({
      ...dirs,
      out: join(own.out, 'gallery'),
      title: own.title || `${baseRef} to ${headRef ?? 'working tree'}`,
      baseLabel: `${baseRef} (${baseSha})`.slice(0, 40),
      headLabel: `${headRef ?? 'working tree'} (${headSha})`.slice(0, 40),
      webp: false,
      step: (name, work) => phases.run(name, LIMITS[name], work),
      recheck: (items) =>
        recheck(items, {
          dirs,
          same: sameImage,
          photograph: async (side, shots) => {
            const dir = join(own.out, 'retakes', side);
            console.log(`\n== photograph ${shots.length} differing image(s) of the ${side} ${ROUNDS} more times`);
            const { jobs } = parseCapture(['--out', dir, ...rest]);
            const unreliable = await phases.run(`${side}: retakes`, LIMITS.retakes, (signal) => recapture(roots[side], dir, shots, { rounds: ROUNDS, jobs, phases, signal }), { images: () => shots.length * ROUNDS });
            for (const s of shots) if (unreliable.has(s[side])) markUnreliable(s, side);
            return dir;
          },
        }),
    });
    const unsafe = unsafePaths(own.out);
    if (unsafe.length) throw new Error(`paths that artifact upload or Windows rejects: ${unsafe.slice(0, 5).join(', ')}`);
    const named = (status) => data.items.filter((i) => i.status === status).map(({ page, look, scheme, width, changed: beyond, slight, delta, ratio, bbox }) => ({ page, look, scheme, width, ...(beyond || slight ? { pixels: beyond || slight, ratio: Number(ratio.toFixed(5)), bbox, ...(slight ? { delta } : {}) } : {}) }));
    const changed = named('changed');
    const slight = named('slight');
    const unstable = named('unstable');
    const summary = {
      base: { ref: baseRef, sha: baseSha },
      head: { ref: headRef ?? 'working tree', sha: headSha },
      ...data.summary,
      changed_images: changed,
      slight_images: slight,
      unstable_images: unstable,
      removed_images: named('removed'),
      unreliable_images: data.items.filter((i) => i.unreliable).map(({ page, look, scheme, width, unreliable }) => ({ page, look, scheme, width, unreliable })),
    };
    writeFileSync(join(own.out, 'summary.json'), `${JSON.stringify(summary, null, 1)}\n`);
    const [unreliable, ...unreliableNames] = unreliableNote(summary.unreliable_images);
    const md = [
      `${data.summary.changed} of ${data.summary.total} images changed (${data.summary.slight} changed slightly, ${data.summary.unstable} unstable, ${data.summary.added} new, ${data.summary.removed} removed, ${data.summary.same} identical): \`${baseRef}\` (${baseSha}) to \`${headRef ?? 'working tree'}\` (${headSha}).`,
      '',
      ...(changed.length ? ['| Image | Changed area |', '| --- | --- |', ...changed.slice(0, 15).map((i) => `| ${i.page} / ${i.look} / ${i.scheme} / ${i.width}px | ${(i.ratio * 100).toFixed(2)}% |`), ...(changed.length > 15 ? [`| and ${changed.length - 15} more | |`] : [])] : []),
      ...(slight.length ? ['', `Changed slightly (pixels differ, none beyond the tolerance; look at them in the gallery): ${nameImages(slight).join('; ')}.`] : []),
      ...(unstable.length ? ['', `Unstable, not changed (the base and the head can draw the same image): ${unstable.map((i) => `${i.page} / ${i.look} / ${i.scheme} / ${i.width}px`).join(', ')}.`] : []),
      ...(unreliable ? ['', `${unreliable} ${unreliableNames.join('; ')}.`] : []),
    ].join('\n');
    writeFileSync(join(own.out, 'summary.md'), `${md}\n`);
    console.log(`\n${md}\n\nopen ${join(own.out, 'gallery/index.html')}`);
    return summary;
  } finally {
    if (!own.keep) {
      for (const dir of made) {
        try {
          git(['worktree', 'remove', '--force', dir]);
        } catch {
          rmSync(dir, { recursive: true, force: true });
        }
      }
      git(['worktree', 'prune']);
      rmSync(scratch, { recursive: true, force: true });
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    await compare(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
