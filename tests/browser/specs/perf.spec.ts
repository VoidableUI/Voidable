// SPDX-License-Identifier: MIT
//
// Performance budgets (budgets.ts). Runs in the `perf` project: Chromium,
// after every other project has finished, one test at a time. Each test
// does its work on the built packages and on a published release, in turns on
// one machine, and prints how the two compare.
import type { BrowserContext } from '@playwright/test';
import { test, expect, load, type Page } from '../helpers/test';
import { expectNoBrowserStorage, storageReported, watchBrowserStorage } from '../helpers/browser-storage';
import { expectNoOtherHosts, watchOtherHosts } from '../helpers/other-hosts';
import { IMPROVED, LIMIT, SIZE_TOLERANCE, leaks, modelMillionBlockedMs, sizes } from '../budgets';
import * as esbuild from 'esbuild';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// In order, and on after a failure: one figure over its limit must not hide the ones after it.
test.describe.configure({ mode: 'default' });

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const release = JSON.parse(readFileSync(join(root, 'baseline/package.json'), 'utf8')).dependencies['@voidable/ui'] as string;

function report(line: string) {
  console.log(`[perf] ${line}`);
  test.info().annotations.push({ type: 'perf', description: line });
}

const run = <T,>(page: Page, name: string) => page.evaluate((n) => (window as any).perf[n](), name) as Promise<T>;
/** One run of a workload in perf.html, started `phase` into a frame. */
const at = <T,>(page: Page, name: string, phase: number) => page.evaluate(([n, p]) => (window as any).perf.at(n, p), [name, phase] as const) as Promise<T>;

/** Median; of an even count, the mean of the middle two. */
const mid = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};

type Figure<T> = {
  name: string;
  ms: (sample: T) => number;
  /** The samples this figure is in, when not in all. */
  of?: (sample: T) => boolean;
};

type Work<T> = {
  /** The page in pages/ that does the work. */
  path?: string;
  /** Makes a loaded page ready for the samples. */
  setup?: (page: Page) => Promise<unknown>;
  /** A multiple of 4, so that each build goes first as often as the other. */
  rounds: number;
  sample: (page: Page, round: number, phase: number) => Promise<T>;
  figures: Figure<T>[];
};

/** Opens `path` and warms up the parser, the JIT and the style system. */
async function open(page: Page, path: string, setup?: (page: Page) => Promise<unknown>) {
  await load(page, path);
  if (path.endsWith('/perf')) {
    await run(page, 'calibrate');
    await run(page, 'mixed1000');
  }
  await setup?.(page);
}

/**
 * Takes the samples of both builds and returns, for each figure, how many times the baseline's time this build takes.
 *
 * A round is one sample of each, one right after the other, and the median of the rounds' ratios is the result: other
 * guests of the host take the processor for seconds at a time, and that must fall on both. Which build goes first
 * changes every second round, so that what a sample leaves for the next one to clean up falls on both too.
 */
async function sideBySide<T>(context: BrowserContext, page: Page, { path = '/perf', setup, rounds, sample, figures }: Work<T>) {
  const other = await context.newPage();
  await open(other, `/baseline${path}`, setup);
  await open(page, path, setup);
  await sample(other, 1, 0);
  await sample(page, 1, 0);
  const samples: T[] = [];
  const baseline: T[] = [];
  for (let i = 0; i < rounds; i++) {
    // Around the frame in golden-ratio steps, which spread evenly over any number of rounds.
    const phase = (i * 0.618) % 1;
    const turns = [() => sample(page, i, phase).then((s) => samples.push(s)), () => sample(other, i, phase).then((s) => baseline.push(s))];
    if (i & 2) turns.reverse();
    for (const turn of turns) await turn();
  }
  await other.close();
  const ratios = figures.map(({ name, ms, of = () => true }) => {
    const rows = samples.flatMap((s, i) => (of(s) ? [[ms(s), ms(baseline[i])]] : []));
    const each = rows.map(([a, b]) => a / b);
    const ratio = mid(each);
    report(`${name}: ${ratio.toFixed(3)} times ${release} (${mid(rows.map((r) => r[0])).toFixed(1)} against ${mid(rows.map((r) => r[1])).toFixed(1)} ms, limit ${LIMIT})`);
    // Every round, in the order taken: a few far from the rest are something else running inside the timed part.
    console.log(`[perf] ${name}, each round: ${each.map((r) => r.toFixed(2)).join(' ')}`);
    return ratio;
  });
  return { samples, ratios };
}

/** Holds the figures of some work to the limit, and returns the samples of this build. */
async function judge<T>(context: BrowserContext, page: Page, work: Work<T>): Promise<T[]> {
  const first = await sideBySide(context, page, work);
  let ratios = first.ratios;
  if (ratios.some((r) => r > LIMIT)) {
    // A browser can be slow for as long as it lives (where its memory lies, what was compiled when), so one over the
    // limit is measured again in a new one. A slower build is slower there too.
    report('over the limit: measuring again in a fresh browser');
    const { launchOptions, viewport, baseURL } = test.info().project.use;
    const browser = await context.browser()!.browserType().launch({ ...launchOptions, headless: test.info().project.use.headless });
    try {
      const fresh = await browser.newContext({ viewport, baseURL });
      // Watched like the page of the test (helpers/test.ts).
      const hosts = watchOtherHosts(fresh);
      const storage = await watchBrowserStorage(fresh);
      const second = await sideBySide(fresh, await fresh.newPage(), work);
      await storageReported(fresh);
      expectNoOtherHosts(hosts);
      expectNoBrowserStorage(storage);
      ratios = ratios.map((r, i) => Math.min(r, second.ratios[i]));
    } finally {
      await browser.close();
    }
  }
  for (const [i, { name }] of work.figures.entries()) {
    // Written as a workflow command, which puts it on the run's page: Playwright's reporter for GitHub lists failures only.
    if (ratios[i] < IMPROVED) console.log(`${process.env.GITHUB_ACTIONS ? '::warning title=Performance baseline::' : '[perf] '}${name} takes ${ratios[i].toFixed(2)} times as long as in ${release}: move the baseline (tests/browser/budgets.ts says how), or a later slowdown can hide in that room`);
    expect.soft(ratios[i], `${name}, times ${release}`).toBeLessThanOrEqual(LIMIT);
  }
  return first.samples;
}

// What the run was measured on. The verdict does not depend on it; the times do.
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await load(page, '/perf');
  await run(page, 'calibrate');
  const times: number[] = [];
  for (let i = 0; i < 5; i++) times.push(await run<number>(page, 'calibrate'));
  await page.close();
  console.log(`[perf] processor: ${cpus()[0]?.model ?? 'unknown'}, ${cpus().length} threads; 4,000 plain rows in ${mid(times).toFixed(0)} ms`);
});

test('first render of 1,000 mixed components', async ({ page, context }) => {
  test.setTimeout(120_000);
  await judge(context, page, { rounds: 20, sample: (p, _, phase) => at<number>(p, 'mixed1000', phase), figures: [{ name: '1,000 mixed components', ms: (ms) => ms }] });
});

test('500-row table: first render and one Turbo morph', async ({ page, context }) => {
  test.setTimeout(300_000);
  type R = { first: number; morph: number; intact: { rows: number; menus: number; row7: string } };
  const samples = await judge<R>(context, page, {
    rounds: 20,
    sample: async (p, _, phase) => {
      await load(p, p.url());
      return p.evaluate((ph) => (window as any).perf.table500(ph), phase);
    },
    figures: [
      { name: '500-row table, first render', ms: (s) => s.first },
      { name: '500-row table, one Turbo morph', ms: (s) => s.morph },
    ],
  });
  for (const s of samples) expect(s.intact).toEqual({ rows: 500, menus: 500, row7: 'Row 7 b' });
});

test('5,000-row table: sort, filter and select-all stay interactive', async ({ page, context }) => {
  test.setTimeout(600_000);
  type R = { operation: string; ms: number; events: number; selectedBefore: number; selected: number; shown: number; firstName: string; firstNumber: string };
  // What the table itself costs: native checkboxes in the rows.
  const setup = (p: Page) => run(p, 'tableSetup');
  const sample = (p: Page, operation: string, phase: number) => p.evaluate(([o, ph]) => (window as any).perf.tableSample(o, ph) as Promise<R>, [operation, phase] as const);
  // Every sample did what it timed: the rows are in the order of the sort, and select-all is one pass and one event.
  // The two sorts take turns: each starts from the order the other left.
  const isText = (s: R) => s.operation === 'sortText';
  const sorts = await judge<R>(context, page, {
    setup,
    rounds: 24,
    sample: (p, round, phase) => sample(p, round % 2 ? 'sortNumber' : 'sortText', phase),
    figures: [
      { name: '5,000-row table, sort by text', ms: (s) => s.ms, of: isText },
      { name: '5,000-row table, sort by number', ms: (s) => s.ms, of: (s) => !isText(s) },
    ],
  });
  for (const s of sorts) expect(isText(s) ? s.firstName : s.firstNumber).toBe(isText(s) ? 'Item 0' : '0');
  const next = await judge<R>(context, page, { setup, rounds: 20, sample: (p, _, phase) => sample(p, 'next', phase), figures: [{ name: '5,000-row table, next keystroke of the filter', ms: (s) => s.ms }] });
  for (const s of next) expect(s.shown).toBe(296);
  const all = await judge<R>(context, page, { setup, rounds: 20, sample: (p, _, phase) => sample(p, 'selectAll', phase), figures: [{ name: '5,000-row table, select all', ms: (s) => s.ms }] });
  for (const s of all) expect({ before: s.selectedBefore, events: s.events, selected: s.selected }).toEqual({ before: 0, events: 1, selected: 5000 });
});

// A void-checkbox in every row is a component each: measured, not budgeted.
test('5,000-row table with a void-checkbox in every row: select-all is one event', async ({ page }) => {
  test.setTimeout(300_000);
  await open(page, '/perf');
  const boxes = await run<Record<'first' | 'sortText' | 'sortNumber' | 'filterFirst' | 'filterNext' | 'selectAll' | 'events' | 'selected', number>>(page, 'data5000');
  expect({ events: boxes.events, selected: boxes.selected }).toEqual({ events: 1, selected: 5000 });
  console.log(`[perf] 5,000 rows with void-checkbox: first render ${boxes.first.toFixed(0)} ms, sort by text ${boxes.sortText.toFixed(0)} ms, sort by number ${boxes.sortNumber.toFixed(0)} ms, filter ${boxes.filterFirst.toFixed(0)} ms, next keystroke ${boxes.filterNext.toFixed(0)} ms, select all ${boxes.selectAll.toFixed(0)} ms`);
});

test('5,000-row table: the first filter', async ({ page, context }) => {
  test.setTimeout(180_000);
  const samples = await judge<{ ms: number; matched: number }>(context, page, {
    setup: (p) => run(p, 'tableSetup'),
    rounds: 20,
    sample: (p, round, phase) => p.evaluate(([r, ph]) => (window as any).perf.filterSample(r, ph), [round, phase]),
    figures: [{ name: '5,000-row table, filter', ms: (s) => s.ms }],
  });
  // Every sample read the rows again (see filterSample) and none timed a cached filter.
  expect(samples.map((s) => s.matched)).toEqual(samples.map((_, i) => (i % 2 ? 2895 : 2896)));
});

test('a select with 5,000 options', async ({ page, context }) => {
  test.setTimeout(120_000);
  const samples = await judge(context, page, { rounds: 20, sample: (p) => run<{ ms: number; value: string }>(p, 'select5000'), figures: [{ name: 'select with 5,000 options', ms: (s) => s.ms }] });
  for (const s of samples) expect(s.value).toBe('4321');
});

test('a diff and a code block of 5,000 lines', async ({ page, context }) => {
  test.setTimeout(180_000);
  type Diff = { ms: number; plainMs: number; lines: number; touched: number; tall: boolean; focusable: string | null };
  type Code = { ms: number; lines: number; touched: number; chars: number; textMs: number; tall: boolean };
  const diffs = await judge(context, page, { rounds: 16, sample: (p, _, phase) => at<Diff>(p, 'diff5000', phase), figures: [{ name: 'diff of 5,000 lines, first render', ms: (d) => d.ms }] });
  const codes = await judge(context, page, { rounds: 16, sample: (p, _, phase) => at<Code>(p, 'code5000', phase), figures: [{ name: 'code block of 5,000 numbered lines, first render', ms: (c) => c.ms }] });
  // Every line is drawn, and the component wrote on none of them: the work is the browser's style and layout.
  for (const d of diffs) expect({ lines: d.lines, touched: d.touched, tall: d.tall }).toEqual({ lines: 5000, touched: 0, tall: true });
  for (const c of codes) expect({ lines: c.lines, touched: c.touched, tall: c.tall }).toEqual({ lines: 5000, touched: 0, tall: true });
  expect(codes[0].chars).toBeGreaterThan(5000 * 30);
  console.log(`[perf] 5,000 plain <div> lines (no component, no theme rule): ${mid(diffs.map((d) => d.plainMs)).toFixed(1)} ms; the text of the 5,000-line code block for a copy: ${mid(codes.map((c) => c.textMs)).toFixed(1)} ms`);
});

test('a log of 100,000 lines', async ({ page, context }) => {
  test.setTimeout(300_000);
  type Log = { appendMs: number; followMs: number; searchMs: number; scrollMs: number; rows: number; rowsAfter: number; atEnd: boolean; matches: number; first: string };
  const samples = await judge(context, page, {
    rounds: 12,
    sample: (p) => run<Log>(p, 'log100k'),
    figures: [
      { name: 'log view, appending 100,000 lines', ms: (s) => s.appendMs },
      { name: 'log view of 100,000 lines, 60 appends while following', ms: (s) => s.followMs },
      { name: 'log view of 100,000 lines, search', ms: (s) => s.searchMs },
      { name: 'log view of 100,000 lines, 30 times to the end and the start', ms: (s) => s.scrollMs },
    ],
  });
  for (const s of samples) {
    expect(s.rows, 'only the lines in view are in the DOM').toBeLessThan(80);
    expect(s.rowsAfter).toBeLessThan(80);
    expect({ atEnd: s.atEnd, matches: s.matches, first: s.first }).toEqual({ atEnd: true, matches: 100_180, first: '2026-01-05T09:30:00Z GET /api/projects/0 404' });
  }
});

for (const built of [null, '50%']) test(`a model of a million triangles${built ? `, built to ${built} and further` : ''}, and nothing drawn while it is idle`, async ({ page, context }) => {
  test.setTimeout(180_000);
  const setup = async (p: Page) => {
    await expect(p.locator('#cube[state="rendered"]')).toHaveCount(1);
    await p.evaluate((height) => {
      (document.getElementById('cube') as any).builtHeight = height;
      // A bumpy sheet as a binary STL: 1000 x 500 cells of two triangles.
      const [w, h] = [1000, 500];
      const stl = new ArrayBuffer(84 + w * h * 2 * 50);
      const view = new DataView(stl);
      view.setUint32(80, w * h * 2, true);
      let at = 84;
      const facet = (...corners: number[][]) => {
        at += 12;
        for (const [x, y] of corners) for (const value of [x / 10, y / 10, Math.sin(x / 40) * Math.cos(y / 40) * 5]) { view.setFloat32(at, value, true); at += 4; }
        at += 2;
      };
      for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { facet([x, y], [x + 1, y], [x + 1, y + 1]); facet([x, y], [x + 1, y + 1], [x, y + 1]); }
      (window as any).million = stl;
    }, built);
  };
  type R = { ms: number; blocked: number; triangles: number };
  const named = `STL of 1,000,000 triangles${built ? `, built to ${built}` : ''}`;
  const samples = await judge<R>(context, page, { path: '/model-viewer', setup, rounds: 12, figures: [{ name: `${named}, load`, ms: (s) => s.ms }], sample: (p) =>
    p.evaluate(async () => {
      const el = document.getElementById('cube') as any;
      const loads = () => new Promise<any>((resolve) => el.addEventListener('void-load', (e: CustomEvent) => resolve(e.detail), { once: true }));
      // Every round starts from the small part: without a GPU, one more frame of the last million takes as long as the load.
      if (el.model) {
        const small = loads();
        el.model = null;
        await small;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
      // The file is made ready first: the copy of it is the test's, not the viewer's.
      const file = new Blob([(window as any).million]);
      let blocked = 0;
      let last = performance.now();
      let watching = true;
      // Until the model goes to the GPU: how long the page then waits for it says nothing about the viewer.
      const { bufferData } = WebGL2RenderingContext.prototype as any;
      (WebGL2RenderingContext.prototype as any).bufferData = function (...args: any[]) {
        if (args[1]?.byteLength > 1e7) {
          blocked = Math.max(blocked, performance.now() - last);
          watching = false;
        }
        return bufferData.apply(this, args);
      };
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        if (!watching) return;
        const now = performance.now();
        blocked = Math.max(blocked, now - last);
        last = now;
        channel.port2.postMessage(0);
      };
      channel.port2.postMessage(0);
      const start = performance.now();
      const loaded = loads();
      el.model = file;
      const { triangles } = await loaded;
      const ms = performance.now() - start;
      (WebGL2RenderingContext.prototype as any).bufferData = bufferData;
      return { ms, blocked, triangles } as R;
    }),
  });
  for (const s of samples) expect(s.triangles).toBe(1_000_000);
  const blocked = mid(samples.map((s) => s.blocked));
  console.log(`[perf] ${named}, longest block of the page while it is read: ${blocked.toFixed(1)} ms (limit ${modelMillionBlockedMs} ms)`);
  expect(blocked, 'the page stays responsive while a worker reads the file').toBeLessThanOrEqual(modelMillionBlockedMs);
  const draws = () => page.evaluate(() => (window as any).gpu.draws as number);
  const wait = () => page.evaluate(async () => { for (let i = 0; i < 60; i++) await new Promise((r) => requestAnimationFrame(r)); });
  if (built) {
    // What a slider does: the page's own work for each step, from the property to the frame handed to the GPU.
    const steps = await page.evaluate(async () => {
      const el = document.getElementById('cube') as any;
      const times: number[] = [];
      for (let i = 1; i <= 20; i++) {
        const start = performance.now();
        el.builtHeight = `${i * 4.5}%`;
        await el.updateComplete;
        const set = performance.now() - start;
        // The viewer asked for its frame before this one does, so it draws between the two marks.
        let from = 0;
        const { clear } = WebGL2RenderingContext.prototype;
        WebGL2RenderingContext.prototype.clear = function (...args) { from ||= performance.now(); return clear.apply(this, args); };
        await new Promise((r) => requestAnimationFrame(r));
        times.push(set + performance.now() - from);
        WebGL2RenderingContext.prototype.clear = clear;
      }
      return times;
    });
    console.log(`[perf] ${named}, one change of built-height: ${mid(steps).toFixed(1)} ms (limit ${modelMillionBlockedMs} ms)`);
    expect(mid(steps), 'a change of built-height does not touch the triangles').toBeLessThanOrEqual(modelMillionBlockedMs);
  }
  await wait();
  const before = await draws();
  await wait();
  expect(await draws(), 'draw calls in 60 idle frames').toBe(before);
});

for (const [megabytes, rounds] of [[10, 12], [100, 8]] as const) test(`G-code of ${megabytes} MB, read as a stream in a worker`, async ({ page, context }) => {
  test.setTimeout(240_000);
  let layers = 0;
  const setup = async (p: Page) => {
    await expect(p.locator('#cube[state="rendered"]')).toHaveCount(1);
    layers = await p.evaluate((size) => {
      // A fluted column as a slicer writes it: an outer wall, two inner ones and a sparse filling in each layer.
      const parts: string[] = ['M83\n'];
      let bytes = 0;
      let layer = 0;
      for (; bytes < size * 1e6; layer++) {
        const lines = [';LAYER_CHANGE', `G0 X90 Y50 Z${((layer + 1) * 0.1).toFixed(2)} F9000`];
        for (const [n, type] of ['External perimeter', 'Perimeter', 'Perimeter'].entries()) {
          lines.push(`;TYPE:${type}`);
          for (let i = 0; i <= 720; i++) {
            const angle = (i / 360) * Math.PI;
            const r = 38 - n * 0.45 + 2 * Math.cos(12 * angle + layer / 100);
            lines.push(`G1 X${(50 + r * Math.cos(angle)).toFixed(3)} Y${(50 + r * Math.sin(angle)).toFixed(3)} E0.01158`);
          }
        }
        lines.push(';TYPE:Internal infill');
        for (let i = 0; i < 900; i++) lines.push(`G1 X${(25 + (i % 30) * 1.7).toFixed(3)} Y${(25 + Math.floor(i / 30) * 1.7 + (i % 2) * 0.8).toFixed(3)} E0.03127`);
        const text = `${lines.join('\n')}\n`;
        bytes += text.length;
        parts.push(text);
      }
      (window as any).job = new File(parts, 'job.gcode');
      return layer;
    }, megabytes);
  };
  const samples = await judge<{ ms: number; blocked: number; triangles: number; layers: number; warnings: number }>(context, page, { path: '/model-viewer', setup, rounds, figures: [{ name: `G-code of ${megabytes} MB, load`, ms: (s) => s.ms }], sample: (p) =>
    p.evaluate(async () => {
      const el = document.getElementById('cube') as any;
      const loads = () => new Promise<any>((resolve) => el.addEventListener('void-load', (e: CustomEvent) => resolve(e.detail), { once: true }));
      // Every round starts from the small part: without a GPU, one more frame of the last file takes as long as the load.
      if (el.model) {
        const small = loads();
        el.model = null;
        await small;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
      let blocked = 0;
      let last = performance.now();
      let watching = true;
      const { bufferData } = WebGL2RenderingContext.prototype as any;
      (WebGL2RenderingContext.prototype as any).bufferData = function (...args: any[]) {
        if (args[1]?.byteLength > 1e6) {
          blocked = Math.max(blocked, performance.now() - last);
          watching = false;
        }
        return bufferData.apply(this, args);
      };
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        if (!watching) return;
        const now = performance.now();
        blocked = Math.max(blocked, now - last);
        last = now;
        channel.port2.postMessage(0);
      };
      channel.port2.postMessage(0);
      const start = performance.now();
      const loaded = loads();
      el.model = (window as any).job;
      const { triangles, layers, warnings } = await loaded;
      const ms = performance.now() - start;
      (WebGL2RenderingContext.prototype as any).bufferData = bufferData;
      return { ms, blocked, triangles: triangles as number, layers: layers.length as number, warnings: warnings.length as number };
    }),
  });
  for (const s of samples) expect({ layers: s.layers, warnings: s.warnings }).toEqual({ layers, warnings: 0 });
  // Six triangles for each stretch of a strand: what the graphics card is given has a limit, whatever the size of the file.
  console.log(`[perf] G-code of ${megabytes} MB: ${layers} layers, ${samples[0].triangles} triangles`);
  expect(samples[0].triangles).toBeLessThanOrEqual(6_000_000);
  const blocked = mid(samples.map((s) => s.blocked));
  console.log(`[perf] G-code of ${megabytes} MB, longest block of the page while it is read: ${blocked.toFixed(1)} ms (limit ${modelMillionBlockedMs} ms)`);
  expect(blocked, 'the page stays responsive while a worker reads the file').toBeLessThanOrEqual(modelMillionBlockedMs);
});

test('200 dialog open and close cycles, without leaks', async ({ page, context }) => {
  test.setTimeout(180_000);
  type R = { ms: number; nodeGrowth: number; heapGrowthKB: number | null };
  const runs = await judge(context, page, { rounds: 16, sample: (p, _, phase) => at<R>(p, 'dialog200', phase), figures: [{ name: '200 dialog open/close cycles', ms: (r) => r.ms }] });
  const heap = mid(runs.map((r) => r.heapGrowthKB ?? 0));
  console.log(`[perf] dialog cycles: node growth ${runs.map((r) => r.nodeGrowth).join('/')}, heap growth ${runs.map((r) => r.heapGrowthKB?.toFixed(0)).join('/')} KB (limit ${leaks.heapGrowthKB} KB)`);
  for (const r of runs) expect(r.nodeGrowth, 'DOM nodes left behind').toBeLessThanOrEqual(leaks.nodeGrowth);
  expect(heap, 'retained heap after GC').toBeLessThanOrEqual(leaks.heapGrowthKB);
});

test('gzipped bundle size: the root entry and a single component', async () => {
  const size = async (contents: string) => {
    const out = await esbuild.build({
      stdin: { contents, resolveDir: root, loader: 'js' },
      bundle: true,
      minify: true,
      format: 'esm',
      write: false,
      legalComments: 'none',
      logLevel: 'silent',
    });
    return gzipSync(out.outputFiles[0].contents, { level: 9 }).length / 1024;
  };
  const within = (name: string, kB: number, reference: number) => {
    report(`${name}: ${kB.toFixed(1)} kB (reference ${reference} kB, limit ${(reference * SIZE_TOLERANCE).toFixed(1)} kB)`);
    expect.soft(kB, name).toBeLessThanOrEqual(reference * SIZE_TOLERANCE);
  };
  within('gzipped root entry', await size(`import '@voidable/ui';`), sizes.rootEntryGzipKB);
  within('gzipped single component (button)', await size(`import '@voidable/ui/components/button';`), sizes.singleComponentGzipKB);
});
