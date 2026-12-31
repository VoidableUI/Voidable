// SPDX-License-Identifier: MIT
//
// Date and time fields of <void-input>. WebKit draws today's date in an empty one, which reads as a date somebody
// picked; Chromium and Firefox draw a format hint. What is compared is the picture: WebKit sets the colour of an
// empty part after CSS, so a computed `color` says nothing about what is on screen.
import { expect, load, settle, test, type Page } from '../helpers/test';

const VALUES: Record<string, string> = {
  date: '2026-03-04',
  'datetime-local': '2026-03-04T05:06',
  time: '05:06',
  month: '2026-03',
};

const input = (page: Page) => page.locator('#field input');

async function show(page: Page, attrs: string) {
  await page.evaluate((a) => {
    document.querySelector('main')!.innerHTML = `<form><void-input id="field" name="when" aria-label="When" ${a} style="width: 22rem"></void-input><button id="after" type="button">After</button><button id="reset" type="reset">Reset</button></form>`;
  }, attrs);
  await settle(page);
}

/** The text drawn in the field: how many pixels, the one furthest from the field's background, and how colourful it gets (0 is grey). */
async function ink(page: Page): Promise<{ pixels: number; color: number[]; tint: number }> {
  await settle(page);
  const box = (await input(page).boundingBox())!;
  // Inside the border, and short of the button at the end.
  return inkIn(page, { x: box.x + 4, y: box.y + 4, width: box.width - 50, height: box.height - 8 });
}

async function inkIn(page: Page, clip: { x: number; y: number; width: number; height: number }) {
  const png = (await page.screenshot({ clip, animations: 'disabled' })).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data: px } = context.getImageData(0, 0, canvas.width, canvas.height);
    const end = px.length - 4; // The last corner is always background.
    let pixels = 0;
    let furthest = 0;
    let tint = 0;
    let color = [px[end], px[end + 1], px[end + 2]];
    for (let i = 0; i < px.length; i += 4) {
      const distance = Math.abs(px[i] - px[end]) + Math.abs(px[i + 1] - px[end + 1]) + Math.abs(px[i + 2] - px[end + 2]);
      if (distance > 30) {
        pixels++;
        tint = Math.max(tint, Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]));
      }
      if (distance > furthest) {
        furthest = distance;
        color = [px[i], px[i + 1], px[i + 2]];
      }
    }
    return { pixels, color, tint };
  }, png);
}

/** The contrast with the field of each colour that fills an area of the text, and not just an antialiased edge. */
async function solidContrasts(page: Page): Promise<number[]> {
  await settle(page);
  const box = (await input(page).boundingBox())!;
  const clip = { x: box.x + 4, y: box.y + 4, width: box.width - 60, height: box.height - 8 };
  const png = (await page.screenshot({ clip, animations: 'disabled' })).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data: px } = context.getImageData(0, 0, canvas.width, canvas.height);
    const counts = new Map<string, number>();
    const at = (x: number, y: number) => {
      const i = (y * canvas.width + x) * 4;
      return `${px[i]},${px[i + 1]},${px[i + 2]}`;
    };
    // Only pixels inside a stroke: the edge of a straight stem is a long line of one paler colour.
    for (let y = 1; y < canvas.height - 1; y++) {
      for (let x = 1; x < canvas.width - 1; x++) {
        const key = at(x, y);
        if (key === at(x - 1, y) && key === at(x + 1, y) && key === at(x, y - 1) && key === at(x, y + 1)) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    const luminance = (key: string) => {
      const [r, g, b] = key.split(',').map((v) => Number(v) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [background, ...solid] = [...counts].sort((a, b) => b[1] - a[1]).filter(([, n]) => n > 20).map(([key]) => luminance(key));
    return solid.map((l) => (Math.max(l, background) + 0.05) / (Math.min(l, background) + 0.05));
  }, png);
}

/** A token as the rgb the page draws it in. */
const token = (page: Page, name: string) => page.evaluate((n) => {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const probe = document.createElement('i');
  probe.style.color = `var(${n})`;
  document.querySelector('main')!.append(probe);
  context.fillStyle = getComputedStyle(probe).color;
  probe.remove();
  context.fillRect(0, 0, 1, 1);
  return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
}, name);

const apart = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

test.beforeEach(({ page }) => load(page, '/blank'));

for (const type of Object.keys(VALUES)) {
  test.describe(type, () => {
    test.skip(({ browserName }) => browserName === 'firefox' && type === 'month', 'Firefox has no month control: it is a text field');
    // Playwright's desktop Safari profile (`isMobile: false`) turns WebKit's month control off; WebKitGTK has it.
    if (type === 'month') {
      test.use({
        context: async ({ browser, baseURL }, use) => {
          const context = await browser.newContext({ baseURL, isMobile: undefined });
          await use(context);
          await context.close();
        },
      });
    }
    test.beforeEach(async ({ page }) => {
      await show(page, `type="${type}"`);
      expect(await input(page).evaluate((el: any) => el.type), 'the engine has a control for it').toBe(type);
    });

    test('EmptyDateShowsNoDate', async ({ page, browserName }) => {
      await show(page, `type="${type}"`);
      const { pixels } = await ink(page);
      if (browserName === 'webkit') expect(pixels).toBe(0);
      else expect(pixels, 'the format hint').toBeGreaterThan(20);
    });

    test('EmptyDateIsVisibleWhileFocused', async ({ page, browserName }) => {
      await show(page, `type="${type}"`);
      await input(page).focus();
      const { pixels } = await ink(page);
      expect(pixels).toBeGreaterThan(20);
      if (browserName === 'webkit') {
        const fill = await input(page).evaluate((el) => getComputedStyle(el).webkitTextFillColor);
        const muted = await page.evaluate(() => {
          const probe = document.querySelector('main')!.appendChild(document.createElement('i'));
          probe.style.color = 'var(--void-color-text-muted)';
          const { color } = getComputedStyle(probe);
          probe.remove();
          return color;
        });
        expect(fill).toBe(muted);
      }
      await page.locator('#after').focus();
      if (browserName === 'webkit') expect((await ink(page)).pixels).toBe(0);
    });

    for (const theme of ['dark', 'light']) {
      test(`PartlyTypedDateStaysVisible, ${theme}`, async ({ page, browserName }) => {
        await load(page, `/blank?theme=${theme}`);
        await page.addStyleTag({ url: '/build/aurora.css' });
        await page.evaluate(() => { document.documentElement.dataset.voidTheme = 'aurora'; });
        await show(page, `type="${type}"`);
        await input(page).focus();
        await page.keyboard.press('1');
        expect((await ink(page)).pixels).toBeGreaterThan(20);
        await page.locator('#after').focus();
        expect(await page.locator('#field').evaluate((el: any) => el.value)).toBe('');
        const { pixels, tint } = await ink(page);
        expect(pixels).toBeGreaterThan(20);
        if (browserName !== 'webkit') return;
        // WebKit gives the parts still to type a colour of its own, teal here: they are a neutral grey.
        expect(tint).toBeLessThan(25);
        // And one that can be read, as the typed part can. Large type, so that each has pixels of its full colour.
        await page.locator('#field').evaluate((el) => { el.style.cssText = 'width: 60rem; --void-control-text: 3rem; --void-control-height: 5rem'; });
        const contrasts = await solidContrasts(page);
        expect(contrasts.length, `typed and still to type: ${contrasts}`).toBeGreaterThanOrEqual(2);
        expect(Math.min(...contrasts), `${contrasts}`).toBeGreaterThanOrEqual(4.5);
        expect(Math.max(...contrasts), `the typed part: ${contrasts}`).toBeGreaterThan(14);
      });
    }

    test('ClearedDateIsEmptyAgain', async ({ page, browserName }) => {
      await show(page, `type="${type}"`);
      const empty = await ink(page);
      const set = (value: string) => page.locator('#field').evaluate((el: any, v) => { el.value = v; }, value);

      await set(VALUES[type]);
      expect((await ink(page)).pixels).not.toBe(empty.pixels);
      await set('');
      expect(await ink(page)).toEqual(empty);

      await set(VALUES[type]);
      await page.locator('#reset').click();
      await expect(input(page)).toHaveValue('');
      await expect.poll(() => ink(page)).toEqual(empty);

      // Partly typed, then reset: `value` was empty all along.
      await input(page).focus();
      await page.keyboard.press('1');
      await page.locator('#reset').click();
      await expect.poll(() => ink(page)).toEqual(empty);

      // Typed, and deleted again. Firefox completes a time itself when it loses focus, in a native field too.
      if (browserName === 'firefox' && type === 'time') return;
      await input(page).focus();
      await page.keyboard.press('1');
      await page.keyboard.press('Backspace');
      await page.locator('#after').focus();
      expect(await ink(page)).toEqual(empty);
    });

    for (const theme of ['dark', 'light']) {
      test(`PickedDateUsesTheTextColour, ${theme}`, async ({ page }) => {
        await load(page, `/blank?theme=${theme}`);
        await show(page, `type="${type}" value="${VALUES[type]}"`);
        const { color, pixels } = await ink(page);
        expect(pixels).toBeGreaterThan(20);
        // Antialiased text may not have one pixel of the full colour.
        expect(apart(color, await token(page, '--void-color-text'))).toBeLessThan(40);
        // Every part and the separators: nothing in the field has a colour of its own.
        const drawn = await input(page).evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).webkitTextFillColor]);
        expect(drawn[1]).toBe(drawn[0]);
      });
    }
  });
}

test('name, value and keyboard use stay the same', async ({ page, browserName }) => {
  await show(page, 'type="date"');
  // Hidden from the eye only: the control and its name are there while it is empty.
  await expect(page.getByLabel('When')).toHaveCount(1);
  await expect(input(page)).toHaveAccessibleName('When');
  await expect(input(page)).toHaveValue('');

  await input(page).focus();
  // WebKit waits for Tab after each part, in a native field too; the others move on by themselves.
  for (const part of ['03', '04', '2026']) {
    await page.keyboard.type(part);
    if (browserName === 'webkit' && part !== '2026') await page.keyboard.press('Tab');
  }
  await expect(input(page)).toHaveValue('2026-03-04');
  expect(await page.evaluate(() => [...new FormData(document.querySelector('form')!)])).toEqual([['when', '2026-03-04']]);

  // The added button is not a stop on the way out of the field.
  if (browserName === 'webkit') {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement!.className)).not.toContain('void-input-picker');
  }
});

test('the picker button is added only where the engine draws none and can open a picker', async ({ page, browserName }) => {
  const button = page.locator('#field .void-input-picker');
  const added = browserName === 'webkit' ? 1 : 0;
  for (const type of ['date', 'datetime-local']) {
    await show(page, `type="${type}"`);
    await expect(button).toHaveCount(added);
  }
  for (const attrs of ['type="time"', 'type="month"', 'type="text"', 'type="date" readonly']) {
    await show(page, attrs);
    await expect(button).toHaveCount(0);
  }
  if (!added) return;

  await show(page, 'type="date" disabled');
  await expect(button).toBeDisabled();

  await show(page, 'type="date"');
  await expect(button).toHaveAccessibleName('Choose date');
  await page.evaluate(() => {
    const native = HTMLInputElement.prototype.showPicker;
    HTMLInputElement.prototype.showPicker = function () {
      (window as any).__opened = this.type;
      native.call(this);
    };
  });
  await button.click();
  expect(await page.evaluate(() => (window as any).__opened)).toBe('date');
  await expect(input(page)).toBeFocused();
});

test('the picker icon shows in forced colours', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium emulates forced colours, and its icon is the one drawn as a mask');
  await page.emulateMedia({ forcedColors: 'active' });
  await show(page, 'type="date"');
  await settle(page);
  const box = (await input(page).boundingBox())!;
  const { pixels, color } = await inkIn(page, { x: box.x + box.width - 45, y: box.y + 4, width: 40, height: box.height - 8 });
  expect(pixels).toBeGreaterThan(20);
  // Black or white, whichever the forced palette writes with; a repainted background would leave no icon at all.
  expect(Math.max(...color) - Math.min(...color)).toBeLessThan(10);
});
