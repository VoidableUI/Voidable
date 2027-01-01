// SPDX-License-Identifier: MIT
//
// The names under upright bars of <void-bar-chart>: each bar keeps one, and none touches another. Measured on what is drawn.
import { test, expect, load, settle, type Page } from '../helpers/test';

const STATIONS = ['Svalbard', 'Kiruna', 'Punta Arenas', 'Hartebeesthoek', 'Troll'];
const SETS: Record<string, string[]> = {
  stations: STATIONS,
  unbroken: ['Hartebeesthoek', 'Kangerlussuaq', 'Longyearbyen', 'Thiruvananthapuram', 'Bishkek'],
  phrases: ['Production server east', 'Production server west', 'Staging', 'Build machines', 'Customer support desk', 'Lab'],
  codes: ['SVB1-primary', 'SVB2-primary', 'TOS1-primary', 'PUQ1-spare', 'SIN1-spare'],
  arabic: ['سفالبارد', 'كيرونا', 'بونتا أريناس', 'هارتبيستهوك', 'محطة ترول الجنوبية'],
};

test.beforeEach(async ({ page }) => load(page, '/charts'));

interface Options { width: number; grouped?: boolean; dir?: string; lang?: string; attrs?: Record<string, string>; style?: string }

async function add(page: Page, id: string, labels: string[], { width, grouped = false, dir = 'ltr', lang = 'en', attrs = {}, style = '' }: Options): Promise<void> {
  await page.evaluate(([id, labels, width, grouped, dir, lang, attrs, style]) => {
    const box = document.createElement('div');
    box.style.cssText = `width: ${width}px; ${style}`;
    box.dir = dir;
    box.lang = lang;
    const el = document.createElement('void-bar-chart') as HTMLElement & { data: unknown };
    el.id = id;
    for (const [name, value] of Object.entries({ 'aria-label': id, ...attrs })) el.setAttribute(name, value);
    el.style.setProperty('--void-anim-scale', '0');
    const values = labels.map((_, i) => 2940 - i * 310);
    el.data = { labels, series: [{ name: 'Today', values }, ...(grouped ? [{ name: 'Peak', values: values.map((v) => (v % 4 ? v * 1.2 : -v / 3)) }] : [])] };
    box.append(el);
    document.body.append(box);
  }, [id, labels, width, grouped, dir, lang, attrs, style] as const);
  await expect.poll(() => page.evaluate((id) => (document.querySelector(`#${id} svg`) as SVGSVGElement).viewBox.baseVal.width, id)).toBeCloseTo(width, 0);
  await settle(page);
}

/** The lines of each label with the place each takes, in the drawing's own pixels, and every other text of the drawing. */
const drawn = (page: Page, id: string) =>
  page.evaluate((id) => {
    const svg = document.querySelector(`#${id} svg`) as SVGSVGElement;
    const lines = (text: SVGTextElement) => {
      const rows = new Map<number, { text: string; left: number; right: number; top: number; bottom: number }>();
      for (let i = 0; i < text.getNumberOfChars(); i++) {
        const c = text.getExtentOfChar(i);
        // What is not drawn, such as the space between two lines, has no place.
        if (c.width === 0 || /\s/.test(text.textContent![i]!)) continue;
        // By the baseline: the boxes of letters from two fonts differ.
        const y = Math.round(text.getStartPositionOfChar(i).y);
        const row = rows.get(y);
        if (row) Object.assign(row, { text: row.text + text.textContent![i], left: Math.min(row.left, c.x), right: Math.max(row.right, c.x + c.width), top: Math.min(row.top, c.y), bottom: Math.max(row.bottom, c.y + c.height) });
        else rows.set(y, { text: text.textContent![i]!, left: c.x, right: c.x + c.width, top: c.y, bottom: c.y + c.height });
      }
      return [...rows.values()];
    };
    const all = (group: string) => [...svg.querySelectorAll<SVGTextElement>(`.void-bar-chart-${group} text`)];
    return {
      width: svg.viewBox.baseVal.width,
      height: svg.viewBox.baseVal.height,
      host: document.getElementById(id)!.getBoundingClientRect().height,
      texts: all('x-axis').map((t) => t.textContent!.replace(/\u200f/g, '')),
      labels: all('x-axis').map(lines),
      others: [...all('values'), ...all('y-axis')].flatMap(lines),
      baseline: Math.max(...[...svg.querySelectorAll('.void-bar-chart-grid line')].map((l) => Number(l.getAttribute('y1')))),
      bars: [...svg.querySelectorAll('.void-bar-chart-bar')].map((b) => (b as SVGGraphicsElement).getBBox()).map((b) => ({ centre: b.x + b.width / 2, height: b.height })),
    };
  }, id);

/** No two labels touch, none leaves the drawing or lies on another text, and the two lines of one are apart. */
function expectApart(d: Awaited<ReturnType<typeof drawn>>, id: string): void {
  const lines = d.labels.flatMap((rows, label) => rows.map((row) => ({ ...row, label })));
  for (const a of lines) {
    expect(a.left, `${id}: left of ${a.text}`).toBeGreaterThanOrEqual(-0.5);
    expect(a.right, `${id}: right of ${a.text}`).toBeLessThanOrEqual(d.width + 0.5);
    expect(a.bottom, `${id}: bottom of ${a.text}`).toBeLessThanOrEqual(d.height + 0.5);
    expect(a.top, `${id}: top of ${a.text}`).toBeGreaterThanOrEqual(d.baseline - 0.5);
    for (const b of lines) if (b.label > a.label) expect(a.right + 4 <= b.left || b.right + 4 <= a.left, `${id}: ${a.text} and ${b.text}`).toBe(true);
    for (const b of d.others) expect(a.right <= b.left || b.right <= a.left || a.top >= b.bottom - 3 || b.top >= a.bottom - 3, `${id}: ${a.text} and ${b.text}`).toBe(true);
  }
  for (const [first, second] of d.labels) if (second) expect(second.top - first!.top, `${id}: lines of ${first!.text}`).toBeGreaterThanOrEqual((first!.bottom - first!.top) * 0.8);
}

for (const width of [390, 320]) {
  for (const dir of ['ltr', 'rtl']) {
    test(`EveryNamedBarHasItsLabel at ${width}px, ${dir}`, async ({ page }) => {
      for (const [name, labels] of Object.entries(SETS)) {
        for (const grouped of [false, true]) {
          const id = `${name}-${grouped ? 'grouped' : 'single'}`;
          await add(page, id, labels, { width, grouped, dir, lang: name === 'arabic' ? 'ar' : 'en', attrs: grouped ? { 'show-value': '' } : {} });
          const d = await drawn(page, id);
          expect(d.texts, id).toHaveLength(labels.length);
          d.texts.forEach((text, i) => {
            // The name, or for each line the start of its words; the second may be a later word.
            const pattern = text.split('…').map((part) => part.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
            expect(labels[i], `${id}: ${text}`).toMatch(new RegExp(`^${pattern}$`));
            expect(text.replace('…', '').trim().length, `${id}: ${text}`).toBeGreaterThanOrEqual(3);
            const [line] = d.labels[i]!;
            const bars = d.bars.filter((_, b) => b % labels.length === i);
            expect((line!.left + line!.right) / 2, `${id}: ${text} is under its bars`).toBeCloseTo(bars.reduce((sum, b) => sum + b.centre, 0) / bars.length, -0.5);
          });
          expectApart(d, id);
          expect(d.host, `${id}: the height is that of the whole`).toBeCloseTo(220, 0);
          expect(Math.max(...d.bars.map((b) => b.height)), id).toBeGreaterThan(60);
        }
      }
      expect((await drawn(page, 'stations-single')).texts).toContain('Punta Arenas');
    });
  }
}

for (const dir of ['ltr', 'rtl']) {
  test(`no two bars with different names have the same label at 390px, ${dir}`, async ({ page }) => {
    const arabic = ['الإنتاجية المحطات شرقية', 'الإنتاجية المحطات غربية', 'كيرونا', 'ترول', 'سفالبارد', 'بيشكيك'];
    const racks = ['Production server east one', 'Production server west one', 'Staging', 'Build machines', 'Customer support desk', 'Lab'];
    for (const [id, labels] of Object.entries({ phrases: SETS.phrases!, racks, arabic })) {
      await add(page, id, labels, { width: 390, dir, lang: id === 'arabic' ? 'ar' : 'en' });
      const d = await drawn(page, id);
      expect(d.texts, id).toHaveLength(labels.length);
      expect(new Set(d.texts).size, `${id}: ${d.texts.join(' | ')}`).toBe(labels.length);
      expectApart(d, id);
      await expect(page.locator(`#${id} .void-bar-chart-table tbody th`)).toHaveText(labels);
      if (id !== 'arabic') {
        expect(d.texts[0], id).toMatch(/^Pro\p{L}*… east$/u);
        expect(d.texts[1], id).toMatch(/^Pro\p{L}*… west$/u);
      }
      await page.locator(`#${id} svg`).focus();
      await page.keyboard.press('Home');
      await expect(page.locator(`#${id} .void-bar-chart-tooltip-label`)).toHaveText(labels[0]!);
    }
  });
}

test('DatesStillThinOut', async ({ page }) => {
  const days = (locale: string) => Array.from({ length: 14 }, (_, i) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(new Date(2026, 11, 25 + i)));
  const cases: Record<string, [string, string[]]> = {
    hours: ['en', Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`)],
    months: ['en', ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']],
    weeks: ['en', Array.from({ length: 20 }, (_, i) => `Week ${((i + 44) % 52) + 1}`)],
    german: ['de', days('de')], arabic: ['ar', days('ar')], japanese: ['ja', days('ja')],
  };
  for (const [id, [lang, labels]] of Object.entries(cases)) {
    await add(page, id, labels, { width: 390, lang });
    const d = await drawn(page, id);
    expect(d.texts.length, id).toBeGreaterThan(1);
    expect(d.texts.length, id).toBeLessThan(labels.length);
    // Whole, in one line, and evenly spaced: dates from the last one, times and numbers from the first.
    const fromLast = id !== 'hours' && id !== 'weeks';
    const step = Math.abs(labels.indexOf(d.texts[1]!) - labels.indexOf(d.texts[0]!));
    expect(d.texts, id).toEqual(labels.filter((_, i) => (fromLast ? labels.length - 1 - i : i) % step === 0));
    expect(d.labels.every((rows) => rows.length === 1), id).toBe(true);
    // Slanted: that they do not touch is measured in chart-slanted-labels.spec.ts.
    await expect(page.locator(`#${id} [data-slanted] circle`), id).toHaveCount(d.texts.length);
  }
});

test('more names than there is room for are left out, and names that fit are not touched', async ({ page }) => {
  await add(page, 'many', Array.from({ length: 30 }, (_, i) => `${STATIONS[i % 5]} ${'ABCDEF'[i % 6]}`), { width: 390 });
  const many = await drawn(page, 'many');
  expect(many.texts.length).toBeGreaterThan(1);
  expect(many.texts.join()).not.toContain('…');
  expectApart(many, 'many');
  await add(page, 'wide', STATIONS, { width: 900 });
  const wide = await drawn(page, 'wide');
  expect(wide.texts).toEqual(STATIONS);
  expect(wide.labels.every((rows) => rows.length === 1)).toBe(true);
});

test('names keep their labels in a low chart, with large text and after a resize', async ({ page }) => {
  await add(page, 'low', STATIONS, { width: 390, attrs: { height: '90' } });
  const low = await drawn(page, 'low');
  expect(low.texts).toHaveLength(5);
  expect(low.labels.every((rows) => rows.length === 1)).toBe(true);
  expectApart(low, 'low');

  await add(page, 'large', STATIONS, { width: 390, style: '--void-text-2xs: 16px' });
  const large = await drawn(page, 'large');
  expect(large.texts).toHaveLength(5);
  expectApart(large, 'large');

  await add(page, 'resized', STATIONS, { width: 900 });
  await page.evaluate(() => (document.getElementById('resized')!.parentElement!.style.width = '320px'));
  await expect.poll(async () => (await drawn(page, 'resized')).width).toBeCloseTo(320, 0);
  await settle(page);
  const resized = await drawn(page, 'resized');
  expect(resized.texts).toHaveLength(5);
  expect(resized.texts.join()).toContain('…');
  expectApart(resized, 'resized');
});

test('the whole name is in the reading box and in the data table', async ({ page }) => {
  const names = ['Thiruvananthapuram ground station', 'Hartebeesthoek radio observatory', 'Troll', 'Kiruna', 'Svalbard'];
  await add(page, 'c', names, { width: 320 });
  expect((await drawn(page, 'c')).texts.join()).toContain('…');
  await page.locator('#c svg').focus();
  for (const [key, name] of [['Home', names[0]!], ['ArrowRight', names[1]!]] as const) {
    await page.keyboard.press(key);
    await settle(page);
    await expect(page.locator('#c .void-bar-chart-tooltip-label')).toHaveText(name);
    const fits = await page.evaluate(() => {
      const box = (s: string) => (document.querySelector(`#c .void-bar-chart-tooltip-${s}`) as SVGGraphicsElement).getBBox();
      return [box('label').x + box('label').width <= box('bg').x + box('bg').width + 0.5, box('bg').x + box('bg').width <= 320.5];
    });
    expect(fits).toEqual([true, true]);
  }
  await expect(page.locator('#c .void-bar-chart-table tbody th')).toHaveText(names);
});
