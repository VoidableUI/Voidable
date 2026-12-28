// SPDX-License-Identifier: MIT
//
// void-sticker-picker: larger pictures, loaded only in sight, local and paged by the application (`manual`).
// What it shares with the emoji picker (search, keyboard, paging) is also covered by emoji-custom.spec.ts.
import { createRequire } from 'node:module';
import { test, expect, load, settle, type Page } from '../helpers/test';

const require = createRequire(import.meta.url);
const log = (page: Page) => page.evaluate(() => (window as any).log.splice(0) as [string, string, string][]);

async function open(page: Page) {
  await load(page, '/stickers');
  await settle(page);
  return page.locator('#local');
}

const set = (page: Page, id: string, from: number, to: number) =>
  page.evaluate(
    async ([i, a, b]) => {
      const el = document.getElementById(i as string) as any;
      el.stickers = (window as any).stickers(a, b);
      await el.updateComplete;
    },
    [id, from, to] as const,
  );

const CELL = '.void-sticker-picker-cell';

test('a sticker is a named button that selects its value', async ({ page }) => {
  const picker = await open(page);
  await expect(picker).toHaveRole('region');
  await expect(picker).toHaveAccessibleName('Sticker picker');
  await expect(picker.locator(CELL)).toHaveCount(30);
  const third = picker.getByRole('button', { name: 'Sticker 3', exact: true });
  await expect(third.locator('img')).toHaveAttribute('alt', '');
  await third.click();
  expect(await log(page)).toEqual([['local', 'void-select', 's-3']]);
});

test('categories are tabs after All, and a search covers every category', async ({ page }) => {
  const picker = await open(page);
  await expect(picker.getByRole('tab')).toHaveText(['All', 'Cats']);
  await expect(picker.getByRole('tab', { selected: true })).toHaveText('All');
  await picker.getByRole('tab', { name: 'Cats' }).click();
  await expect(picker.locator(CELL)).toHaveCount(5);
  const search = picker.getByRole('searchbox', { name: 'Search stickers' });
  await search.fill('sticker 1');
  await expect(picker.locator(CELL)).toHaveCount(11); // 1, 10 to 19
  await search.fill('kitten');
  await expect(picker.locator(CELL)).toHaveCount(5);
  // The value is opaque: it is not searched.
  await search.fill('s-2');
  await expect(picker.locator(CELL)).toHaveCount(0);
  await expect(picker.getByRole('status')).toHaveText('No stickers found');
  expect(await log(page)).toEqual([]);
});

test('the arrow keys walk the grid, which scrolls along, and Enter selects', async ({ page }) => {
  const picker = await open(page);
  const cells = picker.locator(CELL);
  await cells.first().focus();
  await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  await expect(cells.nth(16)).toBeFocused();
  await expect(cells.nth(16)).toBeInViewport();
  await expect.poll(() => cells.nth(16).locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await page.keyboard.press('Enter');
  expect(await log(page)).toEqual([['local', 'void-select', 's-17']]);
});

for (const [size, edge] of [['sm', 64], ['md', 96], ['lg', 128]] as const) {
  test(`a preview (${size}) is ${edge}px, shows the whole picture and moves nothing while it loads`, async ({ page }) => {
    const picker = await open(page);
    await picker.evaluate(async (el: any, s) => {
      el.style.inlineSize = '30rem';
      el.size = s;
      el.stickers = [{ value: 'slow', label: 'Slow', src: '/files/image.png?w=300&h=100&delay=700' }];
      await el.updateComplete;
    }, size);
    const box = () =>
      picker.evaluate((el) => {
        const rect = (s: string) => {
          const { x, y, width, height } = el.querySelector(s)!.getBoundingClientRect();
          return [x, y, width, height];
        };
        const img = el.querySelector('img')!;
        return { host: el.getBoundingClientRect().height, cell: rect('.void-sticker-picker-cell'), picture: rect('img'), fit: getComputedStyle(img).objectFit, loaded: !!img.naturalWidth };
      });
    await settle(page);
    const before = await box();
    expect(before.loaded).toBe(false);
    await expect.poll(async () => (await box()).loaded).toBe(true);
    const after = await box();
    expect({ ...after, loaded: false }).toEqual(before);
    expect(after.picture[2]).toBeCloseTo(edge, 0);
    expect(after.picture[3]).toBeCloseTo(edge, 0);
    expect(after.fit).toBe('contain');
  });
}

test('previews shrink where the columns do not fit, and stay square', async ({ page }) => {
  const picker = await open(page);
  await picker.evaluate(async (el: any) => {
    el.style.inlineSize = '200px';
    await el.updateComplete;
  });
  const m = await picker.evaluate((el) => {
    const grid = el.querySelector('.void-sticker-picker-grid')!;
    const { width, height } = el.querySelector('.void-sticker-picker-picture')!.getBoundingClientRect();
    return { spill: grid.scrollWidth - grid.clientWidth, width, height };
  });
  expect(m.spill).toBe(0);
  expect(m.width).toBeLessThan(70);
  expect(m.height).toBeCloseTo(m.width, 0);
});

test('with 1,000 stickers only those in sight load, and those scrolled away are not drawn', async ({ page }) => {
  const asked = new Set<number>();
  page.on('request', (r) => {
    const n = /image\.png.*[?&]n=(\d+)/.exec(r.url());
    if (n) asked.add(Number(n[1]));
  });
  const picker = await open(page);
  asked.clear();
  const ms = await picker.evaluate(async (el: any) => {
    const timed = async (act: () => void) => {
      const from = performance.now();
      act();
      await el.updateComplete;
      el.getBoundingClientRect();
      return Math.round(performance.now() - from);
    };
    const entries = (window as any).stickers(1001, 2000);
    const show = await timed(() => (el.stickers = entries));
    const cells = el.querySelectorAll('.void-sticker-picker-cell');
    const key = await timed(() => cells[1].focus());
    return { show, key };
  });
  test.info().annotations.push({ type: 'timing', description: JSON.stringify(ms) });
  // Generous: a shared runner is several times slower than a desk.
  expect(ms.show).toBeLessThan(1500);
  expect(ms.key).toBeLessThan(500);

  const cells = picker.locator(CELL);
  await expect(cells).toHaveCount(1000);
  await expect.poll(() => cells.first().locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await settle(page);
  // Three and a half rows of three in sight, and half as many to spare.
  expect(asked.size).toBeGreaterThanOrEqual(12);
  expect(asked.size).toBeLessThanOrEqual(24);

  await picker.getByRole('grid').evaluate((g) => (g.scrollTop = g.scrollHeight));
  await expect.poll(() => cells.last().locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await expect(cells.first().locator('img')).toBeHidden();
  expect(asked.size).toBeLessThanOrEqual(48);
  expect(asked.has(1500)).toBe(false);

  await picker.getByRole('grid').evaluate((g) => (g.scrollTop = 0));
  await expect(cells.first().locator('img')).toBeVisible();
  await expect(cells.last().locator('img')).toBeHidden();
});

test('a new address replaces the picture in place, and entries added before the focused one leave focus on it', async ({ page }) => {
  const picker = await open(page);
  const two = picker.getByRole('button', { name: 'Sticker 2', exact: true });
  await two.focus();
  await expect(two.locator('img')).toHaveAttribute('src', /n=2$/);
  const same = await two.evaluateHandle((b) => [b, b.querySelector('img')]);
  await picker.evaluate(async (el: any) => {
    el.stickers = el.stickers.map((s: any) => (s.value === 's-2' ? { ...s, src: '/files/image.png?w=10&h=10' } : s));
    await el.updateComplete;
  });
  await expect(two).toBeFocused();
  await expect(two.locator('img')).toHaveAttribute('src', '/files/image.png?w=10&h=10');
  expect(await two.evaluate((b, was) => b === was[0] && b.querySelector('img') === was[1], same)).toBe(true);

  await picker.evaluate(async (el: any) => {
    el.stickers = [(window as any).sticker(100), ...el.stickers];
    await el.updateComplete;
  });
  await expect(two).toBeFocused();
  await expect(two).toHaveAttribute('tabindex', '0');
});

test('a picture that fails to load shows its label in the same box', async ({ page, allowPageErrors }) => {
  allowPageErrors.value = true;
  const picker = await open(page);
  const label = 'A rather long name of a picture that is gone, longer than its box is wide or even tall, said at length';
  await picker.evaluate(async (el: any, l) => {
    el.stickers = [(window as any).sticker(1), { value: 'x', label: l, src: '/files/image.png?status=404' }];
    await el.updateComplete;
  }, label);
  const cells = picker.locator(CELL);
  await expect(cells.nth(1)).toHaveText(label);
  await expect(cells.nth(1).locator('img')).toHaveCount(0);
  const [ok, failed] = await cells.evaluateAll((els) => els.map((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height]));
  expect(failed[0]).toBeCloseTo(ok[0], 0);
  expect(failed[1]).toBeCloseTo(ok[1], 0);
});

test('the empty part shows only while there is nothing at all, with a button that works', async ({ page }) => {
  await open(page);
  const picker = page.locator('#paged');
  const empty = picker.locator('void-sticker-picker-empty');
  // A manual picker that was given nothing yet does not call itself empty.
  await expect(empty).toBeHidden();
  await set(page, 'paged', 1, 0);
  await expect(empty).toBeVisible();
  await expect(picker.getByRole('searchbox')).toHaveCount(0);
  await empty.getByRole('button', { name: 'Upload' }).click();
  await set(page, 'paged', 1, 3);
  await expect(empty).toBeHidden();
  await expect(picker.locator(CELL)).toHaveCount(3);
  // A search without a match is another matter.
  await picker.getByRole('searchbox').fill('zzz');
  await set(page, 'paged', 1, 0);
  await expect(empty).toBeHidden();
  await expect(picker.getByRole('status')).toHaveText('No stickers found');
  await expect(picker.getByRole('searchbox')).toBeFocused();
  // Without the part, the picker says it.
  await page.locator('#local').evaluate((el: any) => (el.stickers = []));
  await expect(page.locator('#local').getByRole('status')).toHaveText('No stickers yet');
});

test('manual: the search asks the application, and void-load-more fires once near the end', async ({ page }) => {
  await open(page);
  const picker = page.locator('#paged');
  const grid = picker.getByRole('grid');
  await set(page, 'paged', 1, 90);
  await picker.getByRole('searchbox').pressSequentially('ab');
  expect(await log(page)).toEqual([['paged', 'void-input', 'a'], ['paged', 'void-input', 'ab']]);
  // Shown as they are, whatever the text.
  await set(page, 'paged', 1, 60);
  await expect(picker.locator(CELL)).toHaveCount(60);
  await settle(page);
  expect(await log(page)).toEqual([]);

  await picker.getByRole('button', { name: 'Sticker 60', exact: true }).focus();
  await expect.poll(() => page.evaluate(() => (window as any).log.length)).toBe(1);
  const top = await grid.evaluate((g) => g.scrollTop);
  await set(page, 'paged', 1, 60); // the same entries are no new page
  await settle(page);
  expect(await log(page)).toEqual([['paged', 'void-load-more', 'ab']]);
  await set(page, 'paged', 1, 120);
  await settle(page);
  expect(await grid.evaluate((g) => g.scrollTop)).toBe(top);
  await expect(picker.getByRole('button', { name: 'Sticker 60', exact: true })).toBeFocused();
  expect(await log(page)).toEqual([]);
  await grid.evaluate((g) => (g.scrollTop = g.scrollHeight));
  await expect.poll(() => page.evaluate(() => (window as any).log.length)).toBe(1);
});

test('beside the emoji picker in a popover: loads when its tab is shown, and a choice closes the popover', async ({ page }) => {
  await open(page);
  const picker = page.locator('#inside');
  await expect(picker.locator('img[src]')).toHaveCount(0);
  await page.locator('#open').click();
  await page.getByRole('tab', { name: 'Stickers' }).click();
  await expect(picker.locator('img[src]')).toHaveCount(9);
  await picker.getByRole('button', { name: 'Sticker 5' }).click();
  await expect(page.locator('#pop')).not.toHaveAttribute('open', '');
  expect(await log(page)).toEqual([['inside', 'void-select', 's-5']]);
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('an animated sticker stands still on its first frame, and `still` is used where there is one', async ({ page }) => {
    const picker = await open(page);
    await picker.evaluate(async (el: any) => {
      el.stickers = [
        { value: 'a', label: 'Moving', src: '/files/moving.gif' },
        { value: 'b', label: 'With still', src: '/files/moving.gif?b', still: '/files/image.png?w=40&h=40' },
      ];
      await el.updateComplete;
    });
    const moving = picker.getByRole('button', { name: 'Moving' });
    await expect(moving.locator('canvas')).toBeVisible();
    await expect(moving.locator('img')).toBeHidden();
    const pixel = () =>
      moving.locator('canvas').evaluate((c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data]);
    await expect.poll(pixel).toEqual([255, 0, 0, 255]);

    const still = picker.getByRole('button', { name: 'With still' });
    await expect(still.locator('img')).toHaveAttribute('src', '/files/image.png?w=40&h=40');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(still.locator('img')).toHaveAttribute('src', '/files/moving.gif?b');
    await expect(moving.locator('img')).toBeVisible();
  });
});

for (const scheme of ['dark', 'light']) {
  test(`axe finds nothing in a filled and an empty picker (${scheme})`, async ({ page, browserName, allowPageErrors }) => {
    test.skip(browserName !== 'chromium', 'axe runs on Chromium');
    allowPageErrors.value = true;
    const picker = await open(page);
    await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), scheme);
    await picker.evaluate((el: any) => (el.stickers = [{ value: 'x', label: 'Gone', src: '/files/image.png?status=404', category: 'Lost' }, ...el.stickers]));
    await set(page, 'paged', 1, 0);
    await expect(picker.getByText('Gone')).toBeVisible();
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const found = await page.evaluate(async () =>
      (await (window as any).axe.run({ include: ['#local', '#paged'] })).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' ')}`),
    );
    expect(found).toEqual([]);
  });
}
