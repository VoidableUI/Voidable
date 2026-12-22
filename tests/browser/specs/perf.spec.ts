// SPDX-License-Identifier: MIT
//
// Performance budgets (budgets.ts). Runs in the `perf` project: Chromium,
// after every other project has finished, one test at a time. Each test
// prints what it measured and the budget it was held to.
import { test, expect, load, type Page } from '../helpers/test';
import { TOLERANCE, calibrationMs, leaks, reference } from '../budgets';
import * as esbuild from 'esbuild';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

test.describe.configure({ mode: 'serial' });

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let scale = 1;

/** Median of `runs` measurements: one slow outlier does not fail a budget. */
async function median(runs: number, measure: () => Promise<number>): Promise<number> {
  const xs: number[] = [];
  for (let i = 0; i < runs; i++) xs.push(await measure());
  xs.sort((a, b) => a - b);
  return xs[Math.floor(xs.length / 2)];
}

function within(name: string, measured: number, ref: number, unit: string, by = scale) {
  const budget = ref * TOLERANCE * by;
  const line = `${name}: ${measured.toFixed(1)} ${unit} (reference ${ref} ${unit}, budget ${budget.toFixed(1)} ${unit}${by > 1 ? `, scaled x${by.toFixed(2)} for this machine` : ''})`;
  console.log(`[perf] ${line}`);
  test.info().annotations.push({ type: 'perf', description: line });
  expect(measured, line).toBeLessThanOrEqual(budget);
}

const run = <T,>(page: Page, name: string) => page.evaluate((n) => (window as any).perf[n](), name) as Promise<T>;

// Before every workload: warm up the parser, JIT and style system, then
// measure the plain-DOM calibration again, so a machine that is busy right now
// (another job, a GC-heavy neighbour) gets proportionally more time.
test.beforeEach(async ({ page }) => {
  await load(page, '/perf');
  await run(page, 'calibrate');
  await run(page, 'mixed1000');
  const ms = await median(5, () => run<number>(page, 'calibrate'));
  scale = Math.max(1, ms / calibrationMs);
  const line = `calibration: ${ms.toFixed(1)} ms (reference machine ${calibrationMs} ms): timing budgets scaled x${scale.toFixed(2)}`;
  console.log(`[perf] ${line}`);
  test.info().annotations.push({ type: 'perf', description: line });
});

test('first render of 1,000 mixed components', async ({ page }) => {
  within('1,000 mixed components', await median(5, () => run<number>(page, 'mixed1000')), reference.mixed1000Ms, 'ms');
});

test('500-row table: first render and one Turbo morph', async ({ page }) => {
  const results: { first: number; morph: number; intact: { rows: number; menus: number; row7: string } }[] = [];
  for (let i = 0; i < 3; i++) {
    await load(page, '/perf');
    results.push(await run(page, 'table500'));
  }
  const med = (k: 'first' | 'morph') => results.map((r) => r[k]).sort((a, b) => a - b)[1];
  expect(results[0].intact).toEqual({ rows: 500, menus: 500, row7: 'Row 7 b' });
  within('500-row table, first render', med('first'), reference.table500FirstMs, 'ms');
  within('500-row table, one Turbo morph', med('morph'), reference.table500MorphMs, 'ms');
});

test('5,000-row table: sort, filter and select-all stay interactive', async ({ page }) => {
  test.setTimeout(300_000);
  type R = { first: number; sortText: number; sortNumber: number; filterFirst: number; filterNext: number; selectAll: number; events: number; selected: number; ordered: string };
  const measure = async (native: boolean, runs: number) => {
    const results: R[] = [];
    for (let i = 0; i < runs; i++) {
      await load(page, '/perf');
      results.push((await page.evaluate((n) => (window as any).perf.data5000(n), native)) as R);
    }
    return results;
  };
  // What the table itself costs: native checkboxes in the rows. Budgeted.
  const results = await measure(true, 3);
  const med = (k: 'sortText' | 'sortNumber' | 'filterNext' | 'selectAll') => results.map((r) => r[k]).sort((a, b) => a - b)[1];
  // Select-all is one pass and one event; the rows are in the order the number sort gives.
  for (const r of results) expect({ events: r.events, selected: r.selected }).toEqual({ events: 1, selected: 5000 });
  expect(results[0].ordered).toBe('0');
  within('5,000-row table, sort by text', med('sortText'), reference.table5000SortTextMs, 'ms');
  within('5,000-row table, sort by number', med('sortNumber'), reference.table5000SortNumberMs, 'ms');
  within('5,000-row table, next keystroke of the filter', med('filterNext'), reference.table5000FilterNextMs, 'ms');
  within('5,000-row table, select all', med('selectAll'), reference.table5000SelectAllMs, 'ms');
  // A void-checkbox in every row is a component each: measured, not budgeted.
  const [boxes] = await measure(false, 1);
  expect({ events: boxes.events, selected: boxes.selected }).toEqual({ events: 1, selected: 5000 });
  console.log(`[perf] 5,000 rows with void-checkbox: first render ${boxes.first.toFixed(0)} ms, sort by text ${boxes.sortText.toFixed(0)} ms, sort by number ${boxes.sortNumber.toFixed(0)} ms, filter ${boxes.filterFirst.toFixed(0)} ms, next keystroke ${boxes.filterNext.toFixed(0)} ms, select all ${boxes.selectAll.toFixed(0)} ms`);
});

// The filter has its own test because three samples against one calibration, taken seconds earlier, did not
// measure it: other guests of the host take the CPU for seconds at a time, so the calibration and the samples ran
// on machines of different speed (the ratio of the two went from 0.6 to 2.3 on the same code). Here every sample is
// divided by the calibrations right before and after it, and the median of those ratios is what is judged.
test('5,000-row table: the first filter', async ({ page, context }) => {
  test.setTimeout(180_000);
  const rounds = 24;
  // The calibration runs in a page of its own: next to 5,000 rows it takes half as long again, which would widen the budget.
  const empty = await context.newPage();
  await load(empty, '/perf');
  await load(page, '/perf');
  const calibrate = (phase: number) => empty.evaluate((p) => (window as any).perf.calibrateAt(p) as Promise<number>, phase);
  const filter = (round: number, phase: number) => page.evaluate(([r, p]) => (window as any).perf.filterSample(r, p) as Promise<{ ms: number; matched: number }>, [round, phase]);
  await run(page, 'filterSetup');
  // Warm up both, then go around the frame in golden-ratio steps, which spread evenly over any number of rounds.
  await calibrate(0);
  await filter(1, 0);
  const phase = (i: number) => (i * 0.618) % 1;
  const calibrations = [await calibrate(phase(0))];
  const samples: { ms: number; matched: number }[] = [];
  for (let i = 0; i < rounds; i++) {
    samples.push(await filter(i, phase(i)));
    calibrations.push(await calibrate(phase(i + 1)));
  }
  // Every sample read the rows again (see filterSample) and none timed a cached filter.
  expect(samples.map((s) => s.matched)).toEqual(samples.map((_, i) => (i % 2 ? 2895 : 2896)));
  const mid = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
  };
  const ratio = mid(samples.map((s, i) => s.ms / ((calibrations[i] + calibrations[i + 1]) / 2)));
  const machine = mid(calibrations);
  console.log(`[perf] filter / calibration: ${ratio.toFixed(3)} (calibration ${machine.toFixed(1)} ms, ${rounds} rounds)`);
  within('5,000-row table, filter', ratio * machine, reference.table5000FilterFirstMs, 'ms', Math.max(1, machine / calibrationMs));
});

test('a select with 5,000 options', async ({ page }) => {
  const ms = await median(5, async () => {
    const r = await run<{ ms: number; value: string }>(page, 'select5000');
    expect(r.value).toBe('4321');
    return r.ms;
  });
  within('select with 5,000 options', ms, reference.select5000Ms, 'ms');
});

test('a diff and a code block of 5,000 lines', async ({ page }) => {
  type Diff = { ms: number; plainMs: number; lines: number; touched: number; tall: boolean; focusable: string | null };
  type Code = { ms: number; lines: number; touched: number; chars: number; textMs: number; tall: boolean };
  const diffs: Diff[] = [];
  const codes: Code[] = [];
  for (let i = 0; i < 5; i++) diffs.push(await run<Diff>(page, 'diff5000'));
  for (let i = 0; i < 5; i++) codes.push(await run<Code>(page, 'code5000'));
  const med = <T,>(xs: T[], k: (x: T) => number) => xs.map(k).sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  // Every line is drawn, and the component wrote on none of them: the work is the browser's style and layout.
  for (const d of diffs) expect({ lines: d.lines, touched: d.touched, tall: d.tall }).toEqual({ lines: 5000, touched: 0, tall: true });
  for (const c of codes) expect({ lines: c.lines, touched: c.touched, tall: c.tall }).toEqual({ lines: 5000, touched: 0, tall: true });
  expect(codes[0].chars).toBeGreaterThan(5000 * 30);
  console.log(`[perf] 5,000 plain <div> lines (no component, no theme rule): ${med(diffs, (d) => d.plainMs).toFixed(1)} ms; the text of the 5,000-line code block for a copy: ${med(codes, (c) => c.textMs).toFixed(1)} ms`);
  within('diff of 5,000 lines, first render', med(diffs, (d) => d.ms), reference.diff5000Ms, 'ms');
  within('code block of 5,000 numbered lines, first render', med(codes, (c) => c.ms), reference.code5000Ms, 'ms');
});

test('200 dialog open and close cycles, without leaks', async ({ page }) => {
  const runs: { ms: number; nodeGrowth: number; heapGrowthKB: number | null }[] = [];
  for (let i = 0; i < 3; i++) runs.push(await run(page, 'dialog200'));
  within('200 dialog open/close cycles', runs.map((r) => r.ms).sort((a, b) => a - b)[1], reference.dialog200Ms, 'ms');
  const heap = runs.map((r) => r.heapGrowthKB ?? 0).sort((a, b) => a - b)[1];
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
