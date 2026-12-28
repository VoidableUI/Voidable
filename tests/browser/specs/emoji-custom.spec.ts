// SPDX-License-Identifier: MIT
//
// void-emoji-picker with pictures: entries of `custom`, local and paged by the application (`manual`).
import { createRequire } from 'node:module';
import { test, expect, load, settle, type Page } from '../helpers/test';

const require = createRequire(import.meta.url);
const log = (page: Page) => page.evaluate(() => (window as any).log.splice(0) as [string, string, string][]);

async function open(page: Page, tab = 'Custom') {
  await load(page, '/emoji-custom');
  await page.evaluate(() => Promise.all([...document.querySelectorAll<any>('void-emoji-picker')].map((el) => el.ready)));
  await settle(page);
  const picker = page.locator('#local');
  if (tab) await picker.getByRole('tab', { name: tab, exact: true }).click();
  await settle(page);
  return picker;
}

/** Sets `custom` of #paged to the entries `from`..`to`. */
const page_ = (page: Page, from: number, to: number) =>
  page.evaluate(
    async ([a, b]) => {
      const el = document.getElementById('paged') as any;
      el.custom = Array.from({ length: b - a + 1 }, (_, i) => (window as any).picture(a + i));
      await el.updateComplete;
    },
    [from, to],
  );

test('custom entries have a tab after the built-in ones, are drawn as pictures and select their value', async ({ page }) => {
  const picker = await open(page, '');
  await expect(picker.getByRole('tab')).toHaveCount(11);
  await expect(picker.getByRole('tab').last()).toHaveText('Custom');
  await expect(picker.getByRole('tab', { selected: true })).toHaveText('Smileys');

  await picker.getByRole('tab', { name: 'Custom' }).click();
  const cells = picker.locator('.void-emoji-picker-cell');
  await expect(cells).toHaveCount(30);
  const third = picker.getByRole('button', { name: ':blob-3:', exact: true });
  await expect(third.locator('img')).toHaveAttribute('alt', '');
  await expect(third.locator('img')).toHaveAttribute('loading', 'lazy');
  await expect.poll(() => third.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await third.click();
  await picker.getByRole('group', { name: 'Quick reactions' }).getByRole('button', { name: ':blob-2:' }).click();
  expect(await log(page)).toEqual([['local', 'void-select', 'e-3'], ['local', 'void-select', 'e-2']]);
});

test('search finds custom entries by label and keyword, beside the built-in ones', async ({ page }) => {
  const picker = await open(page, '');
  const search = picker.getByRole('searchbox');
  const cells = picker.locator('.void-emoji-picker-cell');
  await search.fill('blob-1');
  await expect(cells).toHaveCount(11); // 1, 10 to 19
  await search.fill('tenth');
  await expect(cells).toHaveCount(3);
  // The value is opaque: it is not searched.
  await search.fill('e-2');
  await expect(picker.getByRole('button', { name: ':blob-2:' })).toHaveCount(1); // the quick reaction
  await search.fill('unicorn');
  await expect(cells).toHaveText(['🦄']);
  expect(await log(page)).toEqual([]);
});

test('the arrow keys walk the pictures and Enter selects one', async ({ page }) => {
  const picker = await open(page);
  const cells = picker.locator('.void-emoji-picker-cell');
  await cells.first().focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(cells.nth(9)).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await log(page)).toEqual([['local', 'void-select', 'e-10']]);
});

for (const size of ['sm', 'md', 'lg']) {
  test(`a picture (${size}) sits in the box of a glyph and moves nothing while it loads`, async ({ page }) => {
    const picker = await open(page, '');
    await picker.evaluate(async (el: any, s) => {
      el.size = s;
      el.custom = [{ value: 'slow', label: 'Slow', src: '/files/image.png?w=300&h=100&delay=700' }];
      await el.updateComplete;
    }, size);
    const box = () =>
      picker.evaluate((el) => {
        const button = el.querySelector('.void-emoji-picker-cell')!;
        const { width, height } = button.getBoundingClientRect();
        const img = button.querySelector('img');
        const pic = img?.getBoundingClientRect();
        return {
          cell: [width, height],
          grid: el.querySelector('.void-emoji-picker-row')!.getBoundingClientRect().height,
          picture: pic ? [pic.width, pic.height] : null,
          em: parseFloat(getComputedStyle(button).fontSize),
          fit: img ? getComputedStyle(img).objectFit : null,
          loaded: !!img?.naturalWidth,
        };
      });
    const glyph = await box();
    await picker.getByRole('tab', { name: 'Custom' }).click();
    await settle(page);
    const before = await box();
    expect(before.loaded).toBe(false);
    await expect.poll(async () => (await box()).loaded).toBe(true);
    const after = await box();
    expect({ ...after, loaded: false }).toEqual(before);
    expect(after.cell).toEqual(glyph.cell);
    expect(after.grid).toBeCloseTo(glyph.grid, 0);
    expect(after.picture![0]).toBeCloseTo(after.em * 1.2, 0);
    expect(after.picture![1]).toBeCloseTo(after.em * 1.2, 0);
    expect(after.fit).toBe('contain');
  });
}

test('a picture that fails to load shows its label, and a new address draws again', async ({ page, allowPageErrors }) => {
  allowPageErrors.value = true;
  const picker = await open(page);
  const set = (src: string) =>
    picker.evaluate(async (el: any, s) => {
      el.custom = [{ value: 'x', label: 'Gone', src: s }];
      await el.updateComplete;
    }, src);
  await set('/files/image.png?status=404');
  const button = picker.getByRole('button', { name: 'Gone' });
  await expect(button).toHaveText('Gone');
  await expect(button.locator('img')).toHaveCount(0);
  const spill = await button.evaluate((b) => b.firstElementChild!.getBoundingClientRect().width - b.clientWidth);
  expect(spill).toBeLessThanOrEqual(0);
  await button.focus();
  await set('/files/image.png?w=40&h=40');
  await expect(button.locator('img')).toHaveCount(1);
  await expect(button).toHaveText('');
  await expect(button).toBeFocused();
});

test('markup in an entry stays text', async ({ page, allowPageErrors }) => {
  allowPageErrors.value = true;
  const picker = await open(page);
  await picker.evaluate(async (el: any) => {
    const bad = '"><img src=x onerror="window.pwned=1">';
    el.custom = [{ value: bad, label: bad, src: bad, category: bad }];
    await el.updateComplete;
  });
  await picker.getByRole('tab').last().click();
  const button = picker.locator('.void-emoji-picker-cell');
  await expect(button).toHaveText('"><img src=x onerror="window.pwned=1">');
  await expect(button.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).pwned)).toBeUndefined();
});

test('entries added before the focused one leave focus on it; a new address replaces the picture in place', async ({ page }) => {
  const picker = await open(page);
  const ten = picker.getByRole('button', { name: ':blob-10:', exact: true });
  await ten.focus();
  const same = await ten.evaluateHandle((b) => [b, b.querySelector('img')]);
  await picker.evaluate(async (el: any) => {
    el.custom = el.custom.map((e: any) => (e.value === 'e-10' ? { ...e, src: '/files/image.png?w=10&h=10' } : e));
    await el.updateComplete;
  });
  await expect(ten).toBeFocused();
  await expect(ten.locator('img')).toHaveAttribute('src', '/files/image.png?w=10&h=10');
  expect(await ten.evaluate((b, was) => b === was[0] && b.querySelector('img') === was[1], same)).toBe(true);

  await picker.evaluate(async (el: any) => {
    el.custom = [(window as any).picture(100), (window as any).picture(101), ...el.custom];
    await el.updateComplete;
  });
  await expect(ten).toBeFocused();
  await expect(ten).toHaveAttribute('tabindex', '0');
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('an animated picture stands still on its first frame, and `still` is used where there is one', async ({ page }) => {
    const picker = await open(page);
    await picker.evaluate(async (el: any) => {
      el.custom = [
        { value: 'a', label: 'Moving', src: '/files/moving.gif' },
        { value: 'b', label: 'With still', src: '/files/moving.gif?b', still: '/files/image.png?w=40&h=40' },
      ];
      await el.updateComplete;
    });
    const moving = picker.getByRole('button', { name: 'Moving' });
    await expect(moving.locator('img')).toBeHidden();
    await expect(moving.locator('canvas')).toBeVisible();
    const pixel = () =>
      moving.locator('canvas').evaluate((c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data]);
    // Red is the first frame, blue the second. The canvas is drawn once.
    await expect.poll(pixel).toEqual([255, 0, 0, 255]);

    const still = picker.getByRole('button', { name: 'With still' });
    await expect(still.locator('img')).toHaveAttribute('src', '/files/image.png?w=40&h=40');
    await expect(still.locator('canvas')).toHaveCount(0);

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(still.locator('img')).toHaveAttribute('src', '/files/moving.gif?b');
    await expect(moving.locator('img')).toBeVisible();
    await expect(moving.locator('canvas')).toHaveCount(0);
  });
});

test.describe('manual', () => {
  test('void-input asks for the entries, shown unfiltered beside the built-in ones', async ({ page }) => {
    await open(page, '');
    const picker = page.locator('#paged');
    await page_(page, 1, 3);
    await picker.getByRole('searchbox').pressSequentially('uni');
    expect(await log(page)).toEqual([['paged', 'void-input', 'u'], ['paged', 'void-input', 'un'], ['paged', 'void-input', 'uni']]);
    await page_(page, 7, 8);
    await expect(picker.getByRole('button', { name: 'Unicorn' })).toBeVisible();
    await expect(picker.locator('.void-emoji-picker-cell img')).toHaveCount(2);
    // A search without an answer keeps the tab.
    await page.evaluate(() => ((document.getElementById('paged') as any).custom = []));
    await settle(page);
    await expect(picker.getByRole('tab', { name: 'Custom' })).toHaveCount(1);
  });

  test('void-load-more fires once near the end, again after entries were added, and keeps scroll and focus', async ({ page }) => {
    await open(page, '');
    const picker = page.locator('#paged');
    const grid = picker.getByRole('grid');
    await page_(page, 1, 200);
    await settle(page);
    expect(await log(page)).toEqual([]); // the Smileys tab shows none of them
    await picker.getByRole('tab', { name: 'Custom' }).click();
    await settle(page);
    expect(await log(page)).toEqual([]); // the end is far away

    await picker.getByRole('button', { name: ':blob-200:', exact: true }).focus();
    await expect.poll(() => page.evaluate(() => (window as any).log.length)).toBe(1);
    await grid.evaluate((g) => (g.scrollTop = 0));
    await settle(page);
    await grid.evaluate((g) => (g.scrollTop = g.scrollHeight));
    await settle(page);
    // The same entries set again, as a re-render does, are no new page.
    await page_(page, 1, 200);
    await settle(page);
    expect(await log(page)).toEqual([['paged', 'void-load-more', '']]);

    const top = await grid.evaluate((g) => g.scrollTop);
    await page_(page, 1, 400);
    await settle(page);
    expect(await grid.evaluate((g) => g.scrollTop)).toBe(top);
    await expect(picker.getByRole('button', { name: ':blob-200:', exact: true })).toBeFocused();
    expect(await log(page)).toEqual([]);
    await grid.evaluate((g) => (g.scrollTop = g.scrollHeight));
    await expect.poll(() => page.evaluate(() => (window as any).log.length)).toBe(1);
  });

  test('a search asks for more only once it was answered', async ({ page }) => {
    await open(page, '');
    const picker = page.locator('#paged');
    await page_(page, 1, 20);
    await picker.getByRole('searchbox').fill('zzz');
    await settle(page);
    expect(await log(page)).toEqual([['paged', 'void-input', 'zzz']]);
    // Every entry of the answer was there before, and still it is an answer.
    await page_(page, 1, 10);
    await expect.poll(() => log(page)).toEqual([['paged', 'void-load-more', 'zzz']]);
  });
});

test('1,000 custom entries open and answer the keyboard quickly', async ({ page }) => {
  const picker = await open(page, '');
  const ms = await picker.evaluate(async (el: any) => {
    // Inline images, so that the time is the picker's.
    const src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    el.custom = Array.from({ length: 1000 }, (_, i) => ({ value: `v${i}`, label: `Name ${i}`, src }));
    await el.updateComplete;
    const timed = async (act: () => void) => {
      const from = performance.now();
      act();
      await el.updateComplete;
      el.getBoundingClientRect();
      return performance.now() - from;
    };
    const tab = await timed(() => [...el.querySelectorAll('[role=tab]')].at(-1).click());
    const cells = el.querySelectorAll('.void-emoji-picker-cell');
    const key = await timed(() => cells[500].focus());
    const search = el.querySelector('input');
    const type = await timed(() => {
      search.value = 'name 99';
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return { count: cells.length, left: el.querySelectorAll('.void-emoji-picker-cell').length, tab, key, type };
  });
  test.info().annotations.push({ type: 'timing', description: JSON.stringify(ms) });
  expect(ms.count).toBe(1000);
  expect(ms.left).toBe(11);
  // Generous: a shared runner is several times slower than a desk.
  expect(ms.tab).toBeLessThan(1500);
  expect(ms.key).toBeLessThan(500);
  expect(ms.type).toBeLessThan(500);
});

for (const scheme of ['dark', 'light']) {
  test(`axe finds nothing in a picker with pictures, one of them failed (${scheme})`, async ({ page, browserName, allowPageErrors }) => {
    test.skip(browserName !== 'chromium', 'axe runs on Chromium');
    allowPageErrors.value = true;
    const picker = await open(page);
    await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), scheme);
    await picker.evaluate((el: any) => (el.custom = [...el.custom, { value: 'x', label: 'Gone', src: '/files/image.png?status=404' }]));
    await picker.locator('.void-emoji-picker-grid').evaluate((g) => (g.scrollTop = g.scrollHeight));
    await expect(picker.getByText('Gone')).toBeVisible();
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const found = await page.evaluate(async () =>
      (await (window as any).axe.run('#local')).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' ')}`),
    );
    expect(found).toEqual([]);
  });
}
