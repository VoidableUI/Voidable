// SPDX-License-Identifier: MIT
//
// Normal text is 16px, a sentence at least 14px and a label at least 12px, in every theme and skin: owner decision.
// If a test here fails, the change is wrong, not the test. A sentence is text of four words or more.
//
// Measured on the reference screens and the component sheet, as they are photographed (shots/), and at the sizes
// where larger text runs out of room. The scheme changes no size, so one is enough. The themes and skins come from
// the theme package's generated export list, so a new one is covered by itself.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as base, expect, settle, type Page } from '../helpers/test';
import { readText } from '../helpers/text';
import { TOOLING_ROOT, discoverLooks, serveReference } from '../shots/lib.mjs';
import { PAGES } from '../shots/pages.mjs';

type Look = { id: string; kind: 'theme' | 'skin'; name: string };
const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const LOOKS = discoverLooks(TOOLING_ROOT) as Look[];
const SCREENS = ['overview', 'table', 'form', 'settings', 'chat', 'empty', 'live'];
const SHEETS = ['sheet', 'states-fields', 'states-choices', 'states-more', 'ov-toast', 'ov-dialog', 'ov-tooltip', 'ov-menu', 'ov-select', 'ov-date'];

const test = base.extend<object, { reference: string }>({
  reference: [
    async ({}, use) => {
      // The suite's own server has VOID_TEST_PORT.
      const port = process.env.VOID_TEST_PORT;
      delete process.env.VOID_TEST_PORT;
      const server = await serveReference(TOOLING_ROOT);
      if (port !== undefined) process.env.VOID_TEST_PORT = port;
      await use(server.url);
      await server.close();
    },
    { scope: 'worker' },
  ],
});

// Each test wears every theme and skin at two widths or more: half a minute in WebKit on a busy machine.
test.slow();

/** Opens a reference page with the stylesheets of every look, so that `wear` can change it in place. */
async function open(page: Page, reference: string, id: string): Promise<void> {
  await page.goto(`${reference}/p/${id}?look=void&scheme=dark`);
  await page.waitForFunction(() => (window as unknown as { __hydrated?: boolean }).__hydrated === true);
  await page.addStyleTag({ content: LOOKS.map((l) => readFileSync(join(DIST, `${l.kind}s/${l.name}.css`), 'utf8')).join('\n') });
  // What an overlay page opens.
  await PAGES.find((p) => p.id === id)!.setup?.(page);
  await settle(page);
}

async function wear(page: Page, look: Look, width: number, text = 100): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(
    ({ look, text }) => {
      const root = document.documentElement;
      root.removeAttribute('data-void-theme');
      root.removeAttribute('data-void-skin');
      root.setAttribute(`data-void-${look.kind}`, look.name);
      root.style.fontSize = `${text}%`;
    },
    { look, text },
  );
  await page.evaluate(() => document.fonts.ready);
  await settle(page);
  // A chart takes its new width in a later frame, and until then its text is drawn scaled. The widths of two looks can
  // be less than a pixel apart, which already draws a 12px label at 11.95px: allow for rounding only.
  await page.waitForFunction(() =>
    [...document.querySelectorAll('void-bar-chart svg, void-line-chart svg')].every((svg) => {
      const { width } = svg.getBoundingClientRect();
      return !width || Math.abs((svg as SVGSVGElement).viewBox.baseVal.width - width) <= 0.02;
    }),
  );
}

test('ThemesHaveTheNewSize: normal text is at least 16px in every theme and skin', async ({ page, reference }) => {
  await open(page, reference, 'overview');
  const sizes: Record<string, number> = {};
  for (const look of LOOKS) {
    await wear(page, look, 1440);
    sizes[look.id] = await page.locator('void-alert').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  }
  expect(Object.entries(sizes).filter(([, size]) => size < 16)).toEqual([]);
  expect(sizes).toMatchObject({ void: 16, aurora: 16, console: 16, paper: 16, dune: 17 });
});

for (const id of [...SCREENS, ...SHEETS]) {
  test(`NoSentenceBelow14px, NoLabelBelow12px: ${id}`, async ({ page, reference }) => {
    await open(page, reference, id);
    const sentences: string[] = [];
    const labels: string[] = [];
    for (const width of [1440, 390]) {
      for (const look of LOOKS) {
        await wear(page, look, width);
        const runs = await readText(page);
        expect(runs.length).toBeGreaterThan(5);
        for (const { text, where, size, words } of runs) {
          const line = `${look.id} ${width}px: ${size}px "${text}" (${where})`;
          if (words >= 4 && size < 14) sentences.push(line);
          if (size < 12) labels.push(line);
        }
      }
    }
    expect(sentences, 'sentences under 14px').toEqual([]);
    expect(labels, 'labels under 12px').toEqual([]);
  });
}

for (const id of SCREENS) {
  test(`NamesAreNotCutOff: ${id}`, async ({ page, reference }) => {
    await open(page, reference, id);
    const cut: string[] = [];
    for (const width of [1440, 1024, 390]) {
      for (const look of LOOKS) {
        await wear(page, look, width);
        for (const run of await readText(page)) if (run.cut) cut.push(`${look.id} ${width}px: "${run.text}" (${run.where})`);
      }
    }
    expect(cut).toEqual([]);
  });
}

// Not the sheet at 200%: its large figure ("$48,200", one word) alone is wider than a phone then, and always was.
for (const id of [...SCREENS, 'sheet']) {
  test(`NothingLeavesThePage: ${id}`, async ({ page, reference }) => {
    await open(page, reference, id);
    const wider: string[] = [];
    for (const width of [1024, 390, 360]) {
      for (const text of width === 1024 || id === 'sheet' ? [100] : [100, 200]) {
        for (const look of LOOKS) {
          await wear(page, look, width, text);
          const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          if (over > 0) wider.push(`${look.id} ${width}px, text at ${text}%: ${over}px`);
        }
      }
    }
    expect(wider).toEqual([]);
  });
}

/** A segmented control was taller than its step here before the text grew: its padding in the lowest sizes, and Slab's 2px frame. */
const TALLER_BEFORE = ['console sm', 'orbit sm', 'skin-slab sm', 'skin-slab md', 'skin-slab lg'];

test('ControlHeightsStay: the text never makes a control of one line taller than its size step', async ({ page, reference }) => {
  await open(page, reference, 'sheet');
  const taller: string[] = [];
  for (const look of LOOKS) {
    await wear(page, look, 1440);
    taller.push(
      ...(await page.evaluate(({ look, before }) => {
        const steps = { sm: '-sm', md: '', lg: '-lg' } as Record<string, string>;
        const found: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>('void-button, void-input input, void-number-input, void-toggle, void-segmented-control, void-tabs-trigger')) {
          if (!el.checkVisibility() || el.closest('[orientation="vertical"]')) continue;
          // A control at the start of a combobox is as high as that field, whatever its own size.
          const sized = el.closest('void-combobox-start')?.closest('void-combobox') ?? el;
          const size = sized.closest('[size]')?.getAttribute('size') ?? 'md';
          const probe = el.parentElement!.appendChild(document.createElement('i'));
          probe.style.cssText = `position: absolute; display: block; padding: 0; border: 0; height: var(--void-control-height${steps[size]})`;
          const step = parseFloat(getComputedStyle(probe).height);
          probe.remove();
          if (el.localName === 'void-segmented-control' && before.includes(`${look} ${size}`)) continue;
          const { height } = el.getBoundingClientRect();
          if (height > step + 0.5) found.push(`${look} ${el.localName} ${size}: ${height}px, the step is ${step}px`);
        }
        return [...new Set(found)];
      }, { look: look.id, before: TALLER_BEFORE })),
    );
  }
  expect(taller).toEqual([]);
});
