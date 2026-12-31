// SPDX-License-Identifier: MIT
//
// A sortable column of a void-table shows that it can be sorted, at rest and on a touch screen: a faint pair of
// chevrons, and one arrow in the same box once it is sorted. The arrow stands before the name in a column of numbers.
import { test, expect, load, settle, type Page } from '../helpers/test';

const TABLE = `
  <void-table id="t" stack aria-label="Stations">
    <table>
      <thead><tr>
        <th data-stack="title" data-key="name" data-sort>Station</th>
        <th id="plain">Region</th>
        <th data-key="passes" data-sort="number" data-align="end">Passes</th>
        <th data-key="up" data-sort="number" data-numeric>Uptime</th>
      </tr></thead>
      <tbody>
        <tr><td>Svalbard 1</td><td>Arctic</td><td><span>212</span></td><td data-numeric><span>99.98</span></td></tr>
        <tr><td>Troll</td><td>Southern</td><td><span>9</span></td><td data-numeric><span>91.03</span></td></tr>
      </tbody>
    </table>
  </void-table>`;

const THEMES = ['aurora', 'capsule', 'console', 'dune', 'iris', 'orbit', 'paper', 'void'];
const LOOKS: { theme?: string; skin?: string }[] = [{}, ...THEMES.map((theme) => ({ theme })), { skin: 'loft' }, { skin: 'slab' }];

async function open(page: Page, { scheme = 'dark', theme, skin, dir = 'ltr' }: { scheme?: string; theme?: string; skin?: string; dir?: string } = {}): Promise<void> {
  await load(page, `/blank?theme=${scheme}`);
  for (const name of [theme, skin]) if (name) await page.addStyleTag({ url: `/build/${name}.css` });
  await page.evaluate(({ html, theme, skin, dir }) => {
    const root = document.documentElement;
    root.dir = dir;
    if (theme) root.setAttribute('data-void-theme', theme);
    if (skin) root.setAttribute('data-void-skin', skin);
    document.getElementById('root')!.innerHTML = html;
  }, { html: TABLE, theme, skin, dir });
  await settle(page);
}

const sortBy = async (page: Page, key: string, direction: string) => {
  await page.locator('#t').evaluate((t, [key, direction]) => {
    if (direction === 'none') { t.removeAttribute('sort'); t.removeAttribute('sort-direction'); return; }
    t.setAttribute('sort', key);
    t.setAttribute('sort-direction', direction);
  }, [key, direction]);
  await settle(page);
};

/** The arrow of every sort button: its contrast with the page, that of the name, and its shape and size. */
const arrows = (page: Page) =>
  page.locator('#t th[data-sort] > button').evaluateAll((buttons) =>
    buttons.map((b) => {
      const { rgba, over, bgOf, ratio } = (window as any).__color;
      const s = getComputedStyle(b, '::after');
      const bg = bgOf(b);
      return {
        arrow: ratio(over(rgba(s.backgroundColor), bg), bg) as number,
        name: ratio(over(rgba(getComputedStyle(b).color), bg), bg) as number,
        shape: s.maskImage || s.webkitMaskImage,
        width: parseFloat(s.width),
        height: parseFloat(s.height),
        opacity: s.opacity,
      };
    }),
  );

for (const look of LOOKS) {
  for (const scheme of ['dark', 'light']) {
    test(`SortableColumnShowsItCanBeSorted (${look.theme ?? look.skin ?? 'default'}, ${scheme})`, async ({ page }) => {
      await open(page, { ...look, scheme });
      const rest = await arrows(page);
      expect(rest).toHaveLength(3);
      for (const a of rest) {
        expect(a.arrow).toBeGreaterThanOrEqual(3);
        expect(a.arrow, 'quieter than the name').toBeLessThan(a.name);
        expect(a.shape).toContain('url(');
        expect(a.opacity).toBe('1');
        expect(Math.min(a.width, a.height)).toBeGreaterThan(6);
      }
      expect(await page.locator('#plain').evaluate((th) => [getComputedStyle(th, '::after').content, th.querySelector('button')])).toEqual(['none', null]);

      await page.locator('#t th button').first().hover();
      expect((await arrows(page))[0].arrow, 'stronger on hover').toBeGreaterThan(rest[0].arrow);

      await sortBy(page, 'passes', 'ascending');
      const up = (await arrows(page))[1];
      await sortBy(page, 'passes', 'descending');
      const down = (await arrows(page))[1];
      expect(up.arrow, 'the colour of the name').toBe(up.name);
      expect(new Set([rest[1].shape, up.shape, down.shape]).size, 'three shapes').toBe(3);
    });
  }
}

test('the arrow is stronger while its button has the keyboard focus', async ({ page }) => {
  await open(page);
  const rest = await arrows(page);
  await page.locator('#t th button').first().focus();
  await page.keyboard.press('Shift');
  await expect.poll(async () => (await arrows(page))[0].arrow).toBeGreaterThan(rest[0].arrow);
});

for (const skin of [undefined, 'loft', 'slab']) {
  test(`SortingMovesNothing (${skin ?? 'no skin'})`, async ({ page }) => {
    await open(page, { skin });
    const boxes = () =>
      page.evaluate(() => {
        const out: number[][] = [];
        const add = (r: DOMRect) => out.push([r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100));
        for (const el of document.querySelectorAll('#t th, #t th button')) {
          add(el.getBoundingClientRect());
          const range = document.createRange();
          range.selectNodeContents(el);
          add(range.getBoundingClientRect());
        }
        return out;
      });
    const none = await boxes();
    for (const key of ['name', 'passes', 'up']) {
      for (const direction of ['ascending', 'descending', 'none']) {
        await sortBy(page, key, direction);
        expect(await boxes(), `${key} ${direction}`).toEqual(none);
      }
    }
  });
}

for (const dir of ['ltr', 'rtl']) {
  test(`NumberHeaderEndsWithItsNumbers (${dir})`, async ({ page }) => {
    await open(page, { dir });
    const found = await page.evaluate(() => {
      const rtl = document.documentElement.dir === 'rtl';
      const text = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect();
      };
      const names = [...document.querySelectorAll('#t th')].map((th) => text(th.querySelector('button') ?? th));
      return {
        gaps: [2, 3].map((i) => {
          const value = text(document.querySelector(`#t tbody tr td:nth-child(${i + 1}) span`)!);
          return rtl ? names[i].left - value.left : names[i].right - value.right;
        }),
        lines: names.map((r) => r.top),
      };
    });
    for (const gap of found.gaps) expect(Math.abs(gap)).toBeLessThanOrEqual(1);
    // An arrow before the name does not lift the name off the line of the others.
    expect(Math.max(...found.lines) - Math.min(...found.lines)).toBeLessThanOrEqual(0.5);
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('a stacked table shows its sort buttons with the arrows, each after its name', async ({ page }) => {
    await open(page);
    const buttons = page.locator('#t th[data-sort] > button');
    for (let i = 0; i < 3; i++) await expect(buttons.nth(i)).toBeInViewport({ ratio: 1 });
    for (const a of await arrows(page)) {
      expect(a.arrow).toBeGreaterThanOrEqual(3);
      expect(a.width).toBeGreaterThan(6);
    }
    expect(await buttons.evaluateAll((all) => all.map((b) => getComputedStyle(b, '::after').order))).toEqual(['0', '0', '0']);
    await buttons.nth(1).tap();
    await expect(page.locator('#t')).toHaveAttribute('sort', 'passes');
  });
});

test('SortArrowInForcedColours', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'forced colours are emulated in Chromium');
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page);
  await sortBy(page, 'passes', 'ascending');
  // The arrow is what differs between a photograph with it and one without it.
  const pixels = await page.locator('#t th[data-sort] > button').evaluateAll((all) => all.map((b, i) => (b.setAttribute('data-n', String(i)), i)));
  const shapes = new Set<string>();
  for (const i of pixels) {
    const button = page.locator(`[data-n="${i}"]`);
    const shown = await button.screenshot();
    const style = await page.addStyleTag({ content: `[data-n="${i}"]::after { visibility: hidden !important; }` });
    const hidden = await button.screenshot();
    await style.evaluate((s) => (s as Element).remove());
    expect(shown.equals(hidden), `arrow ${i} is drawn`).toBe(false);
    const { colour, expected, shape } = await button.evaluate((b) => {
      const probe = document.createElement('div');
      probe.style.cssText = 'forced-color-adjust: none; background: ButtonText';
      document.body.append(probe);
      const s = getComputedStyle(b, '::after');
      const out = { colour: s.backgroundColor, expected: getComputedStyle(probe).backgroundColor, shape: s.maskImage };
      probe.remove();
      return out;
    });
    expect(colour).toBe(expected);
    shapes.add(shape);
  }
  expect(shapes.size, 'the sorted column has a shape of its own').toBe(2);
});
