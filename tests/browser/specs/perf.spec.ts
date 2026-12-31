// SPDX-License-Identifier: MIT
//
// Performance budgets (budgets.ts). Runs in the `perf` project: Chromium,
// after every other project has finished, one test at a time. Each test
// prints what it measured and the budget it was held to.
import type { BrowserContext } from '@playwright/test';
import { test, expect, load, type Page } from '../helpers/test';
import { TOLERANCE, calibrationMs, leaks, modelMillionBlockedMs, reference } from '../budgets';
import * as esbuild from 'esbuild';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

test.describe.configure({ mode: 'serial' });

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function within(name: string, measured: number, ref: number, unit: string, by: number) {
  const budget = ref * TOLERANCE * by;
  const line = `${name}: ${measured.toFixed(1)} ${unit} (reference ${ref} ${unit}, budget ${budget.toFixed(1)} ${unit}${by > 1 ? `, scaled x${by.toFixed(2)} for this machine` : ''})`;
  console.log(`[perf] ${line}`);
  test.info().annotations.push({ type: 'perf', description: line });
  expect(measured, line).toBeLessThanOrEqual(budget);
}

const run = <T,>(page: Page, name: string) => page.evaluate((n) => (window as any).perf[n](), name) as Promise<T>;
/** One run of a workload in perf.html, started `phase` into a frame. */
const at = <T,>(page: Page, name: string, phase: number) => page.evaluate(([n, p]) => (window as any).perf.at(n, p), [name, phase] as const) as Promise<T>;

/** Median; of an even count, the mean of the middle two. */
const mid = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};

/**
 * Takes `rounds` samples, each between two calibrations, and returns them with `judge`, which holds one of their
 * times to its budget.
 *
 * A few samples against one calibration taken seconds earlier did not measure the code: other guests of the host take
 * the CPU for seconds at a time, so the calibration and the samples ran on machines of different speed (the ratio of
 * the two went from 0.6 to 2.3 on the same code). Here every sample is divided by the calibrations right before and
 * after it, and the median of those ratios is what is judged.
 */
async function paired<T>(context: BrowserContext, rounds: number, sample: (round: number, phase: number) => Promise<T>) {
  // The calibration runs in a page of its own: next to 5,000 rows it takes half as long again, which would widen the budget.
  const empty = await context.newPage();
  await load(empty, '/perf');
  const calibrate = (phase: number) => empty.evaluate((p) => (window as any).perf.calibrateAt(p) as Promise<number>, phase);
  // Warm up both, then go around the frame in golden-ratio steps, which spread evenly over any number of rounds.
  await calibrate(0);
  await sample(1, 0);
  const phase = (i: number) => (i * 0.618) % 1;
  const calibrations = [await calibrate(phase(0))];
  const samples: T[] = [];
  for (let i = 0; i < rounds; i++) {
    samples.push(await sample(i, phase(i)));
    calibrations.push(await calibrate(phase(i + 1)));
  }
  await empty.close();
  const machine = mid(calibrations);
  const judge = (name: string, ms: (s: T) => number, ref: number, of: (s: T) => boolean = () => true) => {
    const ratios = samples.flatMap((s, i) => (of(s) ? [ms(s) / ((calibrations[i] + calibrations[i + 1]) / 2)] : []));
    const ratio = mid(ratios);
    console.log(`[perf] ${name} / calibration: ${ratio.toFixed(3)} (calibration ${machine.toFixed(1)} ms, reference machine ${calibrationMs} ms, ${ratios.length} samples)`);
    // Every sample, in the order taken: a few far above the rest are something else running inside the timed part.
    console.log(`[perf] ${name}, samples / calibration: ${ratios.map((r) => r.toFixed(3)).join(' ')} (${Math.min(...ratios).toFixed(3)} to ${Math.max(...ratios).toFixed(3)})`);
    within(name, ratio * machine, ref, 'ms', Math.max(1, machine / calibrationMs));
  };
  return { samples, judge };
}

// Before every workload: warm up the parser, JIT and style system.
test.beforeEach(async ({ page }) => {
  await load(page, '/perf');
  await run(page, 'calibrate');
  await run(page, 'mixed1000');
});

test('first render of 1,000 mixed components', async ({ page, context }) => {
  test.setTimeout(120_000);
  const { judge } = await paired(context, 24, (_, phase) => at<number>(page, 'mixed1000', phase));
  judge('1,000 mixed components', (ms) => ms, reference.mixed1000Ms);
});

test('500-row table: first render and one Turbo morph', async ({ page, context }) => {
  test.setTimeout(180_000);
  type R = { first: number; morph: number; intact: { rows: number; menus: number; row7: string } };
  const { samples, judge } = await paired(context, 24, async (_, phase) => {
    await load(page, '/perf');
    return (await page.evaluate((p) => (window as any).perf.table500(p), phase)) as R;
  });
  for (const s of samples) expect(s.intact).toEqual({ rows: 500, menus: 500, row7: 'Row 7 b' });
  judge('500-row table, first render', (s) => s.first, reference.table500FirstMs);
  judge('500-row table, one Turbo morph', (s) => s.morph, reference.table500MorphMs);
});

test('5,000-row table: sort, filter and select-all stay interactive', async ({ page, context }) => {
  test.setTimeout(600_000);
  type R = { operation: string; ms: number; events: number; selectedBefore: number; selected: number; shown: number; firstName: string; firstNumber: string };
  // What the table itself costs: native checkboxes in the rows. Budgeted.
  await load(page, '/perf');
  await run(page, 'tableSetup');
  const sample = (operation: string, phase: number) => page.evaluate(([o, p]) => (window as any).perf.tableSample(o, p) as Promise<R>, [operation, phase] as const);
  // Every sample did what it timed: the rows are in the order of the sort, and select-all is one pass and one event.
  // The two sorts take turns: each starts from the order the other left.
  const sorts = await paired(context, 48, (round, phase) => sample(round % 2 ? 'sortNumber' : 'sortText', phase));
  const isText = (s: R) => s.operation === 'sortText';
  for (const s of sorts.samples) expect(isText(s) ? s.firstName : s.firstNumber).toBe(isText(s) ? 'Item 0' : '0');
  const next = await paired(context, 40, (_, phase) => sample('next', phase));
  for (const s of next.samples) expect(s.shown).toBe(296);
  const all = await paired(context, 40, (_, phase) => sample('selectAll', phase));
  for (const s of all.samples) expect({ before: s.selectedBefore, events: s.events, selected: s.selected }).toEqual({ before: 0, events: 1, selected: 5000 });
  sorts.judge('5,000-row table, sort by text', (s) => s.ms, reference.table5000SortTextMs, isText);
  sorts.judge('5,000-row table, sort by number', (s) => s.ms, reference.table5000SortNumberMs, (s) => !isText(s));
  next.judge('5,000-row table, next keystroke of the filter', (s) => s.ms, reference.table5000FilterNextMs);
  all.judge('5,000-row table, select all', (s) => s.ms, reference.table5000SelectAllMs);
});

// A void-checkbox in every row is a component each: measured, not budgeted.
test('5,000-row table with a void-checkbox in every row: select-all is one event', async ({ page }) => {
  test.setTimeout(300_000);
  const boxes = await run<Record<'first' | 'sortText' | 'sortNumber' | 'filterFirst' | 'filterNext' | 'selectAll' | 'events' | 'selected', number>>(page, 'data5000');
  expect({ events: boxes.events, selected: boxes.selected }).toEqual({ events: 1, selected: 5000 });
  console.log(`[perf] 5,000 rows with void-checkbox: first render ${boxes.first.toFixed(0)} ms, sort by text ${boxes.sortText.toFixed(0)} ms, sort by number ${boxes.sortNumber.toFixed(0)} ms, filter ${boxes.filterFirst.toFixed(0)} ms, next keystroke ${boxes.filterNext.toFixed(0)} ms, select all ${boxes.selectAll.toFixed(0)} ms`);
});

test('5,000-row table: the first filter', async ({ page, context }) => {
  test.setTimeout(180_000);
  await load(page, '/perf');
  await run(page, 'tableSetup');
  const { samples, judge } = await paired(context, 24, (round, phase) => page.evaluate(([r, p]) => (window as any).perf.filterSample(r, p) as Promise<{ ms: number; matched: number }>, [round, phase]));
  // Every sample read the rows again (see filterSample) and none timed a cached filter.
  expect(samples.map((s) => s.matched)).toEqual(samples.map((_, i) => (i % 2 ? 2895 : 2896)));
  judge('5,000-row table, filter', (s) => s.ms, reference.table5000FilterFirstMs);
});

test('a select with 5,000 options', async ({ page, context }) => {
  test.setTimeout(120_000);
  const { samples, judge } = await paired(context, 40, (_, phase) => at<{ ms: number; value: string }>(page, 'select5000', phase));
  for (const s of samples) expect(s.value).toBe('4321');
  judge('select with 5,000 options', (s) => s.ms, reference.select5000Ms);
});

test('a diff and a code block of 5,000 lines', async ({ page, context }) => {
  test.setTimeout(180_000);
  type Diff = { ms: number; plainMs: number; lines: number; touched: number; tall: boolean; focusable: string | null };
  type Code = { ms: number; lines: number; touched: number; chars: number; textMs: number; tall: boolean };
  const diffs = await paired(context, 24, (_, phase) => at<Diff>(page, 'diff5000', phase));
  const codes = await paired(context, 24, (_, phase) => at<Code>(page, 'code5000', phase));
  // Every line is drawn, and the component wrote on none of them: the work is the browser's style and layout.
  for (const d of diffs.samples) expect({ lines: d.lines, touched: d.touched, tall: d.tall }).toEqual({ lines: 5000, touched: 0, tall: true });
  for (const c of codes.samples) expect({ lines: c.lines, touched: c.touched, tall: c.tall }).toEqual({ lines: 5000, touched: 0, tall: true });
  expect(codes.samples[0].chars).toBeGreaterThan(5000 * 30);
  console.log(`[perf] 5,000 plain <div> lines (no component, no theme rule): ${mid(diffs.samples.map((d) => d.plainMs)).toFixed(1)} ms; the text of the 5,000-line code block for a copy: ${mid(codes.samples.map((c) => c.textMs)).toFixed(1)} ms`);
  diffs.judge('diff of 5,000 lines, first render', (d) => d.ms, reference.diff5000Ms);
  codes.judge('code block of 5,000 numbered lines, first render', (c) => c.ms, reference.code5000Ms);
});

test('a log of 100,000 lines', async ({ page, context }) => {
  test.setTimeout(180_000);
  type Log = { appendMs: number; followMs: number; searchMs: number; scrollMs: number; rows: number; rowsAfter: number; atEnd: boolean; matches: number; first: string };
  const { samples, judge } = await paired(context, 12, (_, phase) => at<Log>(page, 'log100k', phase));
  for (const s of samples) {
    expect(s.rows, 'only the lines in view are in the DOM').toBeLessThan(80);
    expect(s.rowsAfter).toBeLessThan(80);
    expect({ atEnd: s.atEnd, matches: s.matches, first: s.first }).toEqual({ atEnd: true, matches: 100_060, first: '2026-01-05T09:30:00Z GET /api/projects/0 404' });
  }
  judge('log view, appending 100,000 lines', (s) => s.appendMs, reference.log100kAppendMs);
  judge('log view of 100,000 lines, 60 appends while following', (s) => s.followMs, reference.log100kFollowMs);
  judge('log view of 100,000 lines, search', (s) => s.searchMs, reference.log100kSearchMs);
  judge('log view of 100,000 lines, end to start', (s) => s.scrollMs, reference.log100kScrollMs);
});

for (const built of [null, '50%']) test(`a model of a million triangles${built ? `, built to ${built} and further` : ''}, and nothing drawn while it is idle`, async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto('/model-viewer');
  await expect(page.locator('#cube[state="rendered"]')).toHaveCount(1);
  await page.evaluate((height) => {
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
  type R = { ms: number; blocked: number; triangles: number };
  const { samples, judge } = await paired(context, 10, () =>
    page.evaluate(async () => {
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
  );
  for (const s of samples) expect(s.triangles).toBe(1_000_000);
  const named = `STL of 1,000,000 triangles${built ? `, built to ${built}` : ''}`;
  judge(`${named}, load`, (s) => s.ms, reference.modelMillionMs);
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

for (const [megabytes, rounds, ref] of [[10, 10, reference.gcode10Ms], [100, 6, reference.gcode100Ms]] as const) test(`G-code of ${megabytes} MB, read as a stream in a worker`, async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto('/model-viewer');
  await expect(page.locator('#cube[state="rendered"]')).toHaveCount(1);
  const layers = await page.evaluate((size) => {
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
  const { samples, judge } = await paired(context, rounds, () =>
    page.evaluate(async () => {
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
  );
  for (const s of samples) expect({ layers: s.layers, warnings: s.warnings }).toEqual({ layers, warnings: 0 });
  // Six triangles for each stretch of a strand: what the graphics card is given has a limit, whatever the size of the file.
  console.log(`[perf] G-code of ${megabytes} MB: ${layers} layers, ${samples[0].triangles} triangles`);
  expect(samples[0].triangles).toBeLessThanOrEqual(6_000_000);
  judge(`G-code of ${megabytes} MB, load`, (s) => s.ms, ref);
  const blocked = mid(samples.map((s) => s.blocked));
  console.log(`[perf] G-code of ${megabytes} MB, longest block of the page while it is read: ${blocked.toFixed(1)} ms (limit ${modelMillionBlockedMs} ms)`);
  expect(blocked, 'the page stays responsive while a worker reads the file').toBeLessThanOrEqual(modelMillionBlockedMs);
});

test('200 dialog open and close cycles, without leaks', async ({ page, context }) => {
  test.setTimeout(180_000);
  const { samples: runs, judge } = await paired(context, 24, (_, phase) => at<{ ms: number; nodeGrowth: number; heapGrowthKB: number | null }>(page, 'dialog200', phase));
  judge('200 dialog open/close cycles', (r) => r.ms, reference.dialog200Ms);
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
  within('gzipped root entry', await size(`import '@voidable/ui';`), reference.rootEntryGzipKB, 'kB', 1);
  within('gzipped single component (button)', await size(`import '@voidable/ui/components/button';`), reference.singleComponentGzipKB, 'kB', 1);
});
