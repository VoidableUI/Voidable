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
// (--page, --theme, --skin, --scheme, --width, --smoke, --jobs).
//
// Images that differ are photographed again, several times on each side, while both
// builds still exist: one whose base and head can look the same is unstable, not
// changed (retake.mjs).
//
// Output (default tmp/shots/compare): base/, head/ (captures), retakes/, gallery/ (open
// gallery/index.html), summary.json and summary.md (what changed, worst first).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { capture, recapture, parseArgs as parseCapture } from './capture.mjs';
import { sameImage } from './diff.mjs';
import { buildGallery } from './gallery.mjs';
import { TOOLING_ROOT } from './lib.mjs';
import { unsafePaths } from './names.mjs';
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

function run(cmd, args, cwd, env = {}) {
  const r = spawnSync(cmd, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed in ${cwd}`);
}

/** A worktree of `ref`, built. Returns its path. */
function checkout(ref, dir) {
  console.log(`\n== ${ref}: check out, install, build`);
  git(['worktree', 'add', '--detach', dir, ref]);
  // The worktree's own mise.toml is not trusted by default; its tasks are the repository's.
  run('mise', ['trust', dir], dir);
  run('mise', ['run', 'build'], dir, { MISE_TASK_RUN_AUTO_INSTALL: 'false' });
  return dir;
}

export async function compare(argv) {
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
    const baseRoot = checkout(baseRef, join(scratch, 'base'));
    made.push(baseRoot);
    let headRoot = TOOLING_ROOT;
    if (headRef) {
      headRoot = checkout(headRef, join(scratch, 'head'));
      made.push(headRoot);
    }
    const roots = { base: baseRoot, head: headRoot };
    const dirs = { base: join(own.out, 'base'), head: join(own.out, 'head') };
    for (const [name, root] of Object.entries(roots)) {
      console.log(`\n== photograph ${name} (${root})`);
      const opts = parseCapture(['--out', dirs[name], '--root', root, ...rest]);
      const { failures, broken } = await capture(opts);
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
      recheck: (items) =>
        recheck(items, {
          dirs,
          same: sameImage,
          photograph: async (side, shots) => {
            const dir = join(own.out, 'retakes', side);
            console.log(`\n== photograph ${shots.length} differing image(s) of the ${side} ${ROUNDS} more times`);
            await recapture(roots[side], dir, shots, { rounds: ROUNDS, jobs: parseCapture(['--out', dir, ...rest]).jobs });
            return dir;
          },
        }),
    });
    const unsafe = unsafePaths(own.out);
    if (unsafe.length) throw new Error(`paths that artifact upload or Windows rejects: ${unsafe.slice(0, 5).join(', ')}`);
    const named = (status) => data.items.filter((i) => i.status === status).map(({ page, look, scheme, width, changed: pixels, ratio, bbox }) => ({ page, look, scheme, width, ...(pixels ? { pixels, ratio: Number(ratio.toFixed(5)), bbox } : {}) }));
    const changed = named('changed');
    const unstable = named('unstable');
    const summary = {
      base: { ref: baseRef, sha: baseSha },
      head: { ref: headRef ?? 'working tree', sha: headSha },
      ...data.summary,
      changed_images: changed,
      unstable_images: unstable,
      removed_images: named('removed'),
    };
    writeFileSync(join(own.out, 'summary.json'), `${JSON.stringify(summary, null, 1)}\n`);
    const md = [
      `${data.summary.changed} of ${data.summary.total} images changed (${data.summary.unstable} unstable, ${data.summary.added} new, ${data.summary.removed} removed, ${data.summary.same} identical): \`${baseRef}\` (${baseSha}) to \`${headRef ?? 'working tree'}\` (${headSha}).`,
      '',
      ...(changed.length ? ['| Image | Changed area |', '| --- | --- |', ...changed.slice(0, 15).map((i) => `| ${i.page} / ${i.look} / ${i.scheme} / ${i.width}px | ${(i.ratio * 100).toFixed(2)}% |`), ...(changed.length > 15 ? [`| and ${changed.length - 15} more | |`] : [])] : []),
      ...(unstable.length ? ['', `Unstable, not changed (the base and the head can draw the same image): ${unstable.map((i) => `${i.page} / ${i.look} / ${i.scheme} / ${i.width}px`).join(', ')}.`] : []),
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
