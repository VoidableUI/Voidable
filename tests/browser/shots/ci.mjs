// SPDX-License-Identifier: MIT
//
// The pull request path of visual regression (the `visual-part` jobs of ci.yml).
//
//   BASE_SHA=<the commit the pull request is against> node shots/ci.mjs [--part NAME] [--out DIR] [capture filters]
//
// The job passes --part: the images are divided over parallel jobs (parts.mjs), and each job compares the
// base and the head of its own. The `visual` job passes when all of them do.
// Other filters (those of capture.mjs, such as --story) narrow a local run; the job passes none.
//
// There are no stored baselines. The job photographs the base commit and the
// head (this checkout) on the same machine, with the same browser, and
// compares: a difference between two renderings made side by side is a
// difference the change made, whatever the machine draws like. The before/after
// gallery is the artefact; the job's verdict is:
//
//   - The change touches the theme, a component, the reference pages or the
//     lockfile: a visual difference is expected. The job reports it (summary, gallery
//     and a notice that names the images) and passes. Reviewing the gallery is the
//     reviewer's job.
//   - It touches none of these: a visual difference is an accident. The job
//     fails, unless a commit in the pull request carries the trailer
//     `Visual-Change: <reason>`, which says it is intended.
//
// An image that differs is photographed again, several times on each side, before
// it counts (retake.mjs): when the base and the head can draw the same image, the
// page is unstable, not changed. It is named in a warning and does not fail the job.
//
// An image whose pixels differ only below the comparison's tolerance (diff.mjs) changed slightly:
// it is named in a warning too, and does not fail the job either.
//
// A picture of which every take went wrong (takeShot in browser.mjs) is compared like any other and named in a
// warning, whatever the comparison said about it; it does not change the verdict.
//
// The full matrix is photographed when something that can change the look
// changed; otherwise the smoke subset (a few pages in the default theme and
// Loft), which is enough to catch an accident from anywhere else.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { compare } from './compare.mjs';
import { TOOLING_ROOT } from './lib.mjs';
import { NAMED, nameByPage, nameImages, unreliableNote } from './names.mjs';
import { parsePart } from './parts.mjs';
import { Phases } from './phases.mjs';

/** Paths where a change is expected to move pixels. */
export const EXPECTED = ['packages/theme/', 'packages/ui/src/', 'packages/storybook/stories/reference/'];
/** Paths that can move pixels without being the point of the change: the full matrix runs, a difference still fails. */
export const FULL_ONLY = ['pnpm-lock.yaml', 'packages/ui/package.json'];

const git = (...args) => execFileSync('git', args, { cwd: TOOLING_ROOT, encoding: 'utf8' }).trim();

export function decide(changedFiles, messages) {
  const touches = (list) => changedFiles.some((f) => list.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p)));
  const expected = touches(EXPECTED);
  const acknowledged = /^Visual-Change:\s*\S/im.test(messages);
  return {
    expected,
    acknowledged,
    full: expected || touches(FULL_ONLY),
    reason: expected ? 'it changes the theme, a component or the reference pages' : acknowledged ? 'a commit carries a Visual-Change trailer' : null,
  };
}

/**
 * What a comparison means for the change. An image only the head has (a new story, or one that threw in
 * the base) has nothing to differ from, so it is listed in the summary but is not a changed look.
 */
export function judge(summary, d) {
  if (summary.changed === 0 && summary.removed === 0) return 'identical';
  return d.expected || d.acknowledged ? 'expected' : 'unexpected';
}

/** A workflow command that annotates the run. Annotations can be read without a login, unlike logs and artifacts. */
export function annotation(level, title, lines) {
  const data = (s) => s.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  return `::${level} title=${data(title).replaceAll(':', '%3A').replaceAll(',', '%2C')}::${data(lines.join('\n'))}`;
}

/** What the summary says when no image counts as changed. */
export function unchangedText(summary) {
  const notes = [];
  if (summary.slight) notes.push('Some changed slightly: their pixels differ, none beyond the tolerance. Look at them in the gallery.');
  if (summary.unstable) notes.push('The unstable ones draw differently from run to run, and the base and the head can draw the same image.');
  if (summary.unreliable) notes.push('The ones not reliably taken may be wrong on both sides, which hides a change.');
  return notes.length ? `No image changed beyond the tolerance. ${notes.join(' ')}` : 'No pixel differs in the images both have.';
}

/** The annotations a comparison leaves on the run. */
export function annotations(summary, verdict, artifact = 'visual-review') {
  const out = [];
  if (summary.slight) {
    out.push(annotation('warning', 'Slightly changed images', [`${summary.slight} image(s) differ, but no pixel beyond the tolerance. This does not fail the job; see the ${artifact} artifact:`, ...nameImages(summary.slight_images)]));
  }
  if (summary.unstable) {
    out.push(annotation('warning', 'Unstable images', [`${summary.unstable} image(s) draw differently from run to run. The base and the head can draw the same image, so they do not count as changed:`, ...nameImages(summary.unstable_images)]));
  }
  if (summary.unreliable) out.push(annotation('warning', 'Images not reliably taken', unreliableNote(summary.unreliable_images, NAMED)));
  if (verdict === 'unexpected') {
    out.push(
      annotation('error', 'Unexpected visual change', [
        `${summary.changed} image(s) differ, ${summary.removed} removed. See the ${artifact} artifact; add a Visual-Change trailer if intended.`,
        ...(summary.changed ? ['Changed:', ...nameImages(summary.changed_images)] : []),
        ...(summary.removed ? ['Removed:', ...nameImages(summary.removed_images)] : []),
      ]),
    );
  }
  if (verdict === 'expected') {
    out.push(
      annotation('notice', 'Expected visual changes', [
        `${summary.changed} image(s) differ, ${summary.removed} removed. This is expected and does not fail the job; look at them in the ${artifact} artifact.`,
        ...(summary.changed ? ['Changed, the most first:', ...nameByPage(summary.changed_images)] : []),
        ...(summary.removed ? ['Removed:', ...nameByPage(summary.removed_images)] : []),
      ]),
    );
  }
  return out;
}

async function main(phases) {
  const base = process.env.BASE_SHA;
  if (!base) throw new Error('BASE_SHA is required: the commit the pull request is against');
  const filters = process.argv.slice(2);
  const at = filters.indexOf('--out');
  const out = at < 0 ? join(TOOLING_ROOT, 'tmp/shots/compare') : resolve(filters.splice(at, 2)[1]);
  const part = filters.includes('--part') ? filters[filters.indexOf('--part') + 1] : null;
  const artifact = part ? `visual-review-${part}` : 'visual-review';
  const files = git('diff', '--name-only', base, 'HEAD').split('\n').filter(Boolean);
  const messages = git('log', '--format=%B', `${base}..HEAD`);
  const d = decide(files, messages);
  console.log(`${files.length} changed file(s); ${d.full ? 'full matrix' : 'smoke subset'}; a visual difference is ${d.expected || d.acknowledged ? `expected (${d.reason})` : 'not expected'}.`);

  if (part && !parsePart(part).pages && !d.full) {
    console.log(`The smoke subset has no stories: nothing to photograph in ${part}.`);
    return false;
  }

  const summary = await compare([base, '--out', out, ...(d.full ? ['--stories'] : ['--smoke']), ...filters], { phases });
  const verdict = judge(summary, d);
  const lines = [
    `### Visual review${part ? ` (${part})` : ''}`,
    '',
    `${d.full ? 'Full matrix' : 'Smoke subset'}: ${summary.total} images, ${summary.changed} changed, ${summary.slight} changed slightly, ${summary.unstable} unstable, ${summary.unreliable} not reliably taken, ${summary.added} new, ${summary.removed} removed. Base ${summary.base.sha}, head ${summary.head.sha}, photographed on this runner.`,
    '',
    verdict === 'identical' ? unchangedText(summary) : verdict === 'expected' ? `Differences are expected: ${d.reason}. Open the gallery in the \`${artifact}\` artifact of this run (unzip it, open \`index.html\`) and look at the changed images before approving.` : `This pull request changes the look of the reference pages but touches nothing that is meant to (packages/theme, packages/ui/src, the reference pages). If the change is intended, add a \`Visual-Change: <why>\` trailer to a commit message; otherwise find what moved the pixels. The gallery is in the \`${artifact}\` artifact.`,
  ];
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n\n${summaryTable(out)}\n`);
  console.log(`\n${lines.join('\n')}`);
  for (const a of annotations(summary, verdict, artifact)) console.log(a);
  return verdict === 'unexpected';
}

function summaryTable(out) {
  try {
    return readFileSync(join(out, 'summary.md'), 'utf8');
  } catch {
    return '';
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const phases = new Phases();
  // Where the time went, also when a phase failed: an annotation, so that it can be read without a login.
  const report = () => {
    if (phases.done.length) console.log(annotation('notice', 'Duration of the visual review', phases.lines()));
  };
  try {
    const unexpected = await main(phases);
    report();
    process.exit(unexpected ? 1 : 0);
  } catch (err) {
    console.error(err.message);
    report();
    console.log(annotation('error', 'The visual review did not finish', [err.message]));
    process.exit(2);
  }
}
