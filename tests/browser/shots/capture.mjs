// SPDX-License-Identifier: MIT
//
// Photographs the reference pages: every page, in every shipped theme and skin,
// in dark and light, at 1440x900 and 390x844, full page.
//
//   node shots/capture.mjs --out DIR [filters] [--root CHECKOUT] [--smoke]
//
// Filters take comma lists and may be repeated; no filter means all:
//   --page overview,form   --theme void,paper   --skin loft   --scheme dark   --width 390
// (`--theme` and `--skin` together name looks; `--look` takes ids such as skin-loft.)
//   --smoke      the small subset (SMOKE pages x void and Loft x both schemes x both widths)
//   --root DIR   a checkout whose built packages are photographed (default: this one)
//   --jobs N     pages photographed at once (default: 4)
//   --gallery D  also build the review gallery in D (shots/gallery.mjs)
//   --webp       store the gallery's images as lossless WebP (the docs site)
//   --stories    also photograph the Storybook stories (see stories.mjs), at one look
//   --story A,B  only the stories whose id starts with one of these (implies --stories, and no reference
//                pages unless --page names some)
//   --part NAME  only one part of the images: pages, pages-<scheme>, or stories-<n>-of-<count> (see parts.mjs)
//
// Output: DIR/<page>/<look>.<scheme>.<width>.png and DIR/manifest.json.
//
// What makes two runs identical (see "Visual review" in CONTRIBUTING.md):
//   software rendering (no GPU), hinting and LCD text off, sRGB, device scale 1;
//   animations and transitions finished (0s), reduced motion, caret hidden,
//   scrollbars hidden; fonts bundled and awaited (document.fonts.ready);
//   fixed clock (2026-01-15T12:00:00Z), en-US, UTC; fixed data (it is in the HTML).
import { MAX_TAKES, launch, newContext, takeShot } from './browser.mjs';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { SCHEMES, TOOLING_ROOT, WIDTHS, pageDocument, serveReference } from './lib.mjs';
import { safeName, unreliableNote } from './names.mjs';
import { parsePart } from './parts.mjs';
import { Phases } from './phases.mjs';
import { PAGES, SMOKE_LOOKS } from './pages.mjs';

export function parseArgs(argv) {
  const opts = { out: null, root: TOOLING_ROOT, page: [], theme: [], skin: [], look: [], story: [], scheme: [], width: [], jobs: 4, smoke: false, stories: false, webp: false, gallery: null, part: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--smoke' || a === '--stories' || a === '--webp') opts[a.slice(2)] = true;
    else if (a.startsWith('--')) {
      const key = a.slice(2);
      const value = argv[++i];
      if (!(key in opts) || value === undefined) throw new Error(`unknown or incomplete option ${a}`);
      if (Array.isArray(opts[key])) opts[key].push(...value.split(',').filter(Boolean));
      else opts[key] = key === 'jobs' ? Number(value) : value;
    } else throw new Error(`unexpected argument ${a}`);
  }
  if (!opts.out) throw new Error('--out DIR is required');
  if (opts.story.length) opts.stories = true;
  if (opts.part) parsePart(opts.part);
  opts.out = resolve(opts.out);
  opts.root = resolve(opts.root);
  if (opts.gallery) opts.gallery = resolve(opts.gallery);
  return opts;
}

const csv = (list) => (list.length ? new Set(list) : null);

/** The jobs a set of options asks for, from what the checkout ships. */
export function plan(opts, looks) {
  const partSchemes = opts.part ? parsePart(opts.part).pages : SCHEMES;
  if (!partSchemes) return [];
  const pages = csv(opts.page) ?? (opts.story.length ? new Set() : null);
  const themes = csv(opts.theme);
  const skins = csv(opts.skin);
  const ids = csv(opts.look);
  const schemes = csv(opts.scheme);
  const widths = csv(opts.width.map(Number).map(String));
  const lookWanted = (l) => {
    if (opts.smoke && !SMOKE_LOOKS.includes(l.id)) return false;
    if (ids && !ids.has(l.id)) return false;
    if (themes || skins) return (l.kind === 'theme' && themes?.has(l.name)) || (l.kind === 'skin' && skins?.has(l.name));
    return true;
  };
  const jobs = [];
  for (const page of PAGES) {
    if (pages && !pages.has(page.id)) continue;
    if (opts.smoke && !page.smoke) continue;
    for (const look of looks.filter((l) => lookWanted(l) && (page.looks?.includes(l.id) ?? true)))
      for (const scheme of partSchemes) {
        if (schemes && !schemes.has(scheme)) continue;
        for (const width of WIDTHS) {
          if (widths && !widths.has(String(width))) continue;
          jobs.push({ page, look, scheme, width });
        }
      }
  }
  return jobs;
}

/** The file of a job, relative to the capture's directory. */
const fileOf = (job) => `${safeName(job.page.id)}/${job.look.id}.${job.scheme}.${job.width}.png`;

/**
 * Forces the pseudo-classes a page names with data-force="hover active" on everything inside the marked element, and
 * keyboard focus inside each element with data-focus: on the control it names when that takes focus itself (an item of
 * a menu), otherwise on the first thing Tab stops at. What is around it gets `focus-within`.
 */
async function forceStates(page) {
  const marked = await page.evaluate(() => {
    for (const cell of document.querySelectorAll('[data-focus]')) {
      const stops = [...cell.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')];
      const named = cell.querySelector(cell.dataset.focus);
      const stop = (named?.hasAttribute('tabindex') && named) || stops.find((el) => el.tabIndex >= 0 && !el.disabled && el.checkVisibility());
      if (!stop) continue;
      stop.dataset.forceOwn = 'focus focus-visible focus-within';
      const control = stop.closest(cell.dataset.focus);
      if (control && control !== stop) for (let el = stop.parentElement; el !== control.parentElement; el = el.parentElement) el.dataset.forceOwn = 'focus-within';
    }
    return document.querySelectorAll('[data-force], [data-force-own]').length;
  });
  if (!marked) return;
  const client = await page.context().newCDPSession(page);
  await client.send('DOM.enable');
  await client.send('CSS.enable');
  const { root } = await client.send('DOM.getDocument', { depth: 0 });
  const { nodeIds } = await client.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-force]' });
  for (const id of nodeIds) {
    const { attributes } = await client.send('DOM.getAttributes', { nodeId: id });
    const forced = attributes[attributes.indexOf('data-force') + 1].split(/\s+/).filter(Boolean);
    const inside = await client.send('DOM.querySelectorAll', { nodeId: id, selector: '*' });
    for (const nodeId of inside.nodeIds) await client.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: forced });
  }
  for (const forced of ['focus focus-visible focus-within', 'focus-within']) {
    const own = await client.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: `[data-force-own="${forced}"]` });
    await Promise.all(own.nodeIds.map((nodeId) => client.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: forced.split(' ') })));
  }
  // focus-visible is also drawn by the browser, on the focused element, only when the page is focused.
  await client.send('Emulation.setFocusEmulationEnabled', { enabled: true });
}

/** Waits for everything that can still change: fonts, the components, the chart draw-in, two frames. */
async function settle(page) {
  await page.waitForFunction(() => window.__hydrated === true && typeof window.__settle === 'function' && !!customElements.get('void-button'));
  await page.evaluate(async () => {
    await document.fonts.ready;
    await window.__settle(document);
  });
}

/**
 * Fails when a page meant for forced colours is not drawn in them, in the scheme asked for. Asked after the
 * photograph: one of a page taller than its viewport turns them off, while the media query goes on matching. `fit`
 * avoids it.
 */
async function checkForced(page, scheme) {
  const drawn = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('span'));
    probe.style.cssText = 'color: rgb(1, 2, 3); background: Canvas';
    const { color, backgroundColor } = getComputedStyle(probe);
    probe.remove();
    return { color, backgroundColor };
  });
  const canvas = scheme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)';
  if (drawn.color === 'rgb(1, 2, 3)' || drawn.backgroundColor !== canvas) throw new Error(`not drawn in forced colours (${scheme}): text ${drawn.color} on ${drawn.backgroundColor}`);
}

/** `unreliable` in the result says that every take went wrong and the last one was kept (see `takeShot`). */
export async function photograph(browser, base, job, outFile, take = 1) {
  const { page: def, look, scheme, width } = job;
  const context = await newContext(browser, { width, scheme, forcedColors: def.variant?.forcedColors });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.location().url) && errors.push(m.text()));
  try {
    await page.goto(`${base}/p/${def.id}?look=${look.id}&scheme=${scheme}`, { waitUntil: 'load' });
    await settle(page);
    if (def.fit) {
      await page.setViewportSize({ width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
      if (def.fit === 'reload') await page.reload({ waitUntil: 'load' });
      await settle(page);
    }
    if (def.setup) {
      await def.setup(page);
      await settle(page);
    }
    await forceStates(page);
    // Fonts may be requested late by what setup opened.
    await page.evaluate(() => document.fonts.ready);
    mkdirSync(join(outFile, '..'), { recursive: true });
    const reliable = await takeShot(page, outFile);
    if (!reliable && take < MAX_TAKES) return await photograph(browser, base, job, outFile, take + 1);
    if (def.variant?.forcedColors) await checkForced(page, scheme);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    return { errors, height, ...(reliable ? {} : { unreliable: true }) };
  } finally {
    await context.close();
  }
}

/** How many minutes each step of a capture may take: several times what it takes on a CI runner. */
const LIMITS = { pages: 12, storybook: 5, stories: 20 };

/** `side` ("base", "head") names the phases of a comparison's two captures. */
export async function capture(opts, { phases = new Phases(), side = '' } = {}) {
  const named = (name) => (side ? `${side}: ${name}` : name);
  const started = Date.now();
  rmSync(opts.out, { recursive: true, force: true });
  mkdirSync(opts.out, { recursive: true });
  const server = await serveReference(opts.root);
  const browser = await launch();
  const jobs = plan(opts, server.looks);
  const shots = [];
  const failures = [];
  let next = 0;
  const worker = async (signal) => {
    while (next < jobs.length && !signal.aborted) {
      const job = jobs[next++];
      const rel = fileOf(job);
      const finished = phases.start(rel);
      try {
        const { errors, height, unreliable } = await photograph(browser, server.url, job, join(opts.out, rel));
        shots.push({ page: job.page.id, look: job.look.id, scheme: job.scheme, width: job.width, file: rel, height, ...(unreliable ? { unreliable } : {}), ...(errors.length ? { errors } : {}) });
        if (errors.length) failures.push(`${rel}: ${errors.join('; ')}`);
      } catch (err) {
        failures.push(`${rel}: ${err.message.split('\n')[0]}`);
      } finally {
        finished();
      }
    }
  };
  const workers = (signal) => Promise.all(Array.from({ length: Math.max(1, opts.jobs) }, () => worker(signal)));
  if (jobs.length) await phases.run(named('reference pages'), LIMITS.pages, workers, { images: () => jobs.length });
  let storyPages = [];
  let broken = [];
  const shard = opts.part ? parsePart(opts.part).stories : null;
  if (opts.stories && (shard || !opts.part)) {
    const { buildStorybook, photographStories } = await import('./stories.mjs');
    await phases.run(named('build Storybook'), LIMITS.storybook, (signal) => buildStorybook(opts.root, signal));
    const work = (signal) => photographStories(browser, opts.root, opts.out, { phases, signal, jobs: opts.jobs, prefixes: opts.story, shard, schemes: csv(opts.scheme), widths: csv(opts.width.map(String)) });
    const r = await phases.run(named('stories'), LIMITS.stories, work, { images: (done) => done.shots.length });
    shots.push(...r.shots);
    failures.push(...r.failures);
    broken = r.broken;
    storyPages = r.stories;
  }
  await browser.close();
  await server.close();

  const fallback = [];
  for (const page of PAGES) {
    if (!shots.some((s) => s.page === page.id)) continue;
    if (pageDocument(opts.root, page, server.looks[0], 'dark').fallback) fallback.push(page.id);
  }
  shots.sort((a, b) => a.file.localeCompare(b.file));
  const manifest = {
    version: 1,
    pages: PAGES.filter((p) => shots.some((s) => s.page === p.id)).map(({ id, title, group }) => ({ id, title, group })),
    storyPages,
    looks: server.looks.filter((l) => shots.some((s) => s.look === l.id)),
    schemes: SCHEMES.filter((s) => shots.some((x) => x.scheme === s)),
    widths: WIDTHS.filter((w) => shots.some((s) => s.width === w)),
    fallbackMarkup: fallback,
    shots,
    seconds: Math.round((Date.now() - started) / 100) / 10,
  };
  writeFileSync(join(opts.out, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
  console.log(`${shots.length} screenshots in ${manifest.seconds}s -> ${opts.out}`);
  if (fallback.length) console.log(`note: ${fallback.join(', ')} use the markup of this checkout: the photographed ref has no such reference file`);
  const note = unreliableNote(shots.filter((s) => s.unreliable));
  if (note.length) console.warn(note.join('\n  '));
  if (failures.length) console.error(`${failures.length} problem(s):\n  ${failures.join('\n  ')}`);
  if (broken.length) console.error(`${broken.length} image(s) not taken, the story throws:\n  ${broken.join('\n  ')}`);
  return { manifest, failures, broken };
}

/**
 * Photographs some images of a checkout again, `rounds` times each, with as many pages at once as a capture.
 * `shots` are items with page, look, scheme and width; the files are outDir/<round>/<the file a capture writes>.
 * Storybook must be built in `root` already (the capture did).
 * Resolves to the files (as a capture names them) of which a retake is `unreliable` (see `takeShot`).
 */
export async function recapture(root, outDir, shots, { rounds, jobs, phases = null, signal = null }) {
  const isStory = (s) => s.page.startsWith('story:');
  rmSync(outDir, { recursive: true, force: true });
  const browser = await launch();
  const failures = [];
  const unreliable = new Set();
  try {
    const pages = shots.filter((s) => !isStory(s));
    if (pages.length) {
      const server = await serveReference(root);
      const wanted = new Set(pages.map((s) => `${s.page}/${s.look}.${s.scheme}.${s.width}`));
      const name = (j) => `${j.page.id}/${j.look.id}.${j.scheme}.${j.width}`;
      const jobList = plan(parseArgs(['--out', outDir]), server.looks).filter((j) => wanted.has(name(j)));
      const queue = Array.from({ length: rounds }, (_, i) => jobList.map((job) => ({ job, round: i + 1 }))).flat();
      let next = 0;
      const worker = async () => {
        while (next < queue.length && !signal?.aborted) {
          const { job, round } = queue[next++];
          const rel = `${round}/${fileOf(job)}`;
          const finished = phases?.start(rel);
          try {
            const { errors, unreliable: wrong } = await photograph(browser, server.url, job, join(outDir, rel));
            if (wrong) unreliable.add(fileOf(job));
            if (errors.length) failures.push(`${rel}: ${errors.join('; ')}`);
          } catch (err) {
            failures.push(`${rel}: ${err.message.split('\n')[0]}`);
          } finally {
            finished?.();
          }
        }
      };
      await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker));
      await server.close();
    }
    const stories = shots.filter(isStory);
    if (stories.length) {
      const { photographStories } = await import('./stories.mjs');
      const only = new Set(stories.map((s) => `${s.page.slice('story:'.length)}.${s.scheme}.${s.width}`));
      const r = await photographStories(browser, root, outDir, { jobs, only, rounds, phases, signal });
      failures.push(...r.failures, ...r.broken);
      for (const s of r.shots) if (s.unreliable) unreliable.add(s.file.replace(/^\d+\//, ''));
    }
  } finally {
    await browser.close();
  }
  if (failures.length) throw new Error(`${failures.length} image(s) could not be photographed again:\n  ${failures.join('\n  ')}`);
  return unreliable;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const { failures, broken } = await capture(opts);
    if (opts.gallery) {
      const { buildGallery } = await import('./gallery.mjs');
      await buildGallery({ head: opts.out, out: opts.gallery, webp: opts.webp });
      console.log(`open ${join(opts.gallery, 'index.html')}`);
    }
    process.exit(failures.length || broken.length ? 1 : 0);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}
