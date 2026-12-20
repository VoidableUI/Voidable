// SPDX-License-Identifier: MIT
//
// The chosen label of a <void-select> narrower than it: one line, vertically centred, ending
// in an ellipsis, clear of the arrow, at the control's usual height. No engine reports through
// the DOM how it draws a select's label (it lies in the browser's own shadow tree), so these
// tests read the pixels: which rows and columns of the control carry ink.
import { test, expect, load, settle, type Page } from '../helpers/test';

// No descenders, so the ink runs from the cap height to the baseline.
const LONG = 'Create a local trunk note for each branch and release';
const HEIGHT = { sm: 28, md: 36, lg: 44 } as const;
type Size = keyof typeof HEIGHT;

const plain = (label: string) => `<option>${label}</option><option>Other</option>`;
const ownButton = (label: string) => `<button><selectedcontent></selectedcontent></button>${plain(label)}`;

/** The same select with a long and a short label. The arrow is hidden: what is left is the label. */
async function mount(page: Page, size: Size, dir: string, options = plain): Promise<void> {
  await page.addStyleTag({ content: 'void-select::after { visibility: hidden; } void-select { inline-size: 150px; }' });
  await page.evaluate(([html, d]) => {
    document.documentElement.setAttribute('data-theme', 'light');
    const root = document.getElementById('root')!;
    root.dir = d!;
    root.innerHTML = html!;
  }, [
    `<void-select id="long" size="${size}" aria-label="Long"><select>${options(LONG)}</select></void-select>
     <void-select id="short" size="${size}" aria-label="Short"><select>${options('Create')}</select></void-select>`,
    dir,
  ]);
  await settle(page);
}

/** What a browser without the customizable select sees: the theme without its @supports blocks for it. */
async function withoutBaseSelect(page: Page): Promise<void> {
  const removed = await page.evaluate(() => {
    let n = 0;
    const walk = (parent: CSSStyleSheet | CSSGroupingRule): void => {
      for (let i = parent.cssRules.length - 1; i >= 0; i--) {
        const rule = parent.cssRules[i]!;
        if (rule instanceof CSSSupportsRule && rule.conditionText.includes('base-select')) {
          parent.deleteRule(i);
          n++;
        } else if (rule instanceof CSSImportRule) {
          if (rule.styleSheet) walk(rule.styleSheet);
        } else if ('cssRules' in rule && 'deleteRule' in rule) walk(rule as CSSGroupingRule);
      }
    };
    for (const sheet of Array.from(document.styleSheets)) walk(sheet);
    return n;
  });
  expect(removed).toBeGreaterThan(0);
}

/** The ink inside a select, in px from its top left corner, and the tallest ink in the last 4px at the label's end. */
async function ink(page: Page, selector: string, dir: string) {
  const control = page.locator(`${selector} select`);
  const shot = (await control.screenshot({ animations: 'disabled', scale: 'css' })).toString('base64');
  return control.evaluate(async (el, [png, d]) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, image.width, image.height);
    const at = (x: number, y: number) => (data[(y * width + x) * 4]! + data[(y * width + x) * 4 + 1]! + data[(y * width + x) * 4 + 2]!) / 3;
    const ground = at(Math.round(width / 2), 3);
    // Inside the border and its rounded corners.
    const cells: [number, number][] = [];
    for (let y = 2; y < height - 2; y++) {
      for (let x = 4; x < width - 4; x++) if (Math.abs(at(x, y) - ground) > 60) cells.push([x, y]);
    }
    const xs = cells.map((c) => c[0]);
    const ys = cells.map((c) => c[1]);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const tail = cells.filter(([x]) => (d === 'rtl' ? x < left + 4 : x > right - 4)).map((c) => c[1]);
    const cs = getComputedStyle(el);
    return {
      left,
      right,
      top: Math.min(...ys),
      bottom: Math.max(...ys),
      tail: Math.max(...tail) - Math.min(...tail) + 1,
      width,
      height: el.getBoundingClientRect().height,
      paddingLeft: parseFloat(cs.paddingLeft),
      paddingRight: parseFloat(cs.paddingRight),
      fontSize: parseFloat(cs.fontSize),
    };
  }, [shot, dir] as const);
}

async function expectEllipsis(page: Page, size: Size, dir: string): Promise<void> {
  const long = await ink(page, '#long', dir);
  const short = await ink(page, '#short', dir);
  expect(long.height, 'height').toBe(HEIGHT[size]);
  expect(short.height, 'height with a short label').toBe(HEIGHT[size]);
  // One line: no taller than the font, on the line the short label is on, in the middle.
  expect(long.bottom - long.top, 'ink is one line high').toBeLessThan(long.fontSize);
  expect(Math.abs(long.top - short.top), 'same line as a short label').toBeLessThanOrEqual(1);
  expect(Math.abs((long.top + long.bottom + 1) / 2 - long.height / 2), 'vertically centred').toBeLessThanOrEqual(2);
  // Inside the padding, which is where the arrow is (1px for antialiasing).
  expect(long.left, 'clear of the left padding').toBeGreaterThanOrEqual(long.paddingLeft - 1);
  expect(long.right, 'clear of the right padding').toBeLessThanOrEqual(long.width - long.paddingRight + 1);
  // It fills the line and ends in dots: ink at the baseline only, where a letter is taller.
  expect(long.right - long.left, 'fills the line').toBeGreaterThan(60);
  expect(long.tail, 'ends in an ellipsis').toBeLessThanOrEqual(3);
  expect(short.tail, 'a short label has none').toBeGreaterThan(3);
}

const baseSelect = (page: Page) => page.evaluate(() => CSS.supports('appearance', 'base-select'));

for (const size of ['sm', 'md', 'lg'] as const) {
  for (const dir of ['ltr', 'rtl']) {
    test(`a long label stays on one line with an ellipsis: ${size}, ${dir}`, async ({ page }) => {
      await load(page, '/blank');
      await mount(page, size, dir);
      await expectEllipsis(page, size, dir);
    });

    test(`and without appearance: base-select: ${size}, ${dir}`, async ({ page }) => {
      await load(page, '/blank');
      await withoutBaseSelect(page);
      await mount(page, size, dir);
      await expectEllipsis(page, size, dir);
    });
  }

  test(`and with the author's own button: ${size}`, async ({ page }) => {
    await load(page, '/blank');
    await mount(page, size, 'ltr', ownButton);
    await expectEllipsis(page, size, 'ltr');
  });
}

test('a long option is read whole in the open list on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await load(page, '/blank');
  test.skip(!(await baseSelect(page)), 'the list is the system\'s own here');
  await mount(page, 'sm', 'ltr', () => plain(`${LONG}, with the reason for every one of them`));
  await page.locator('#long select').click();
  const option = page.locator('#long option').first();
  await expect(option).toBeVisible();
  const box = await option.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, overflow: el.scrollWidth - el.clientWidth, lines: r.height / parseFloat(getComputedStyle(el).lineHeight) };
  });
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(390);
  expect(box.overflow).toBeLessThanOrEqual(0);
  expect(box.lines, 'wraps').toBeGreaterThan(1.5);
});

test('a long group heading wraps between words in the open list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await load(page, '/blank');
  test.skip(!(await baseSelect(page)), 'the list is the system\'s own here');
  await mount(page, 'sm', 'ltr', () => `<optgroup label="${LONG}">${plain('Create')}</optgroup><optgroup><legend>${LONG}</legend><option>Third</option></optgroup>`);
  await page.locator('#long select').click();
  await expect(page.locator('#long option').first()).toBeVisible();
  // The heading made from `label` is in the browser's own tree; it inherits these from the group.
  const styles = await page.locator('#long :is(optgroup, legend)').evaluateAll((els) =>
    els.map((el) => [getComputedStyle(el).whiteSpace, getComputedStyle(el).wordBreak]));
  expect(styles).toEqual([['normal', 'normal'], ['normal', 'normal'], ['normal', 'normal']]);
});

test('a list box (multiple, or size above 1) keeps its own layout', async ({ page }) => {
  await load(page, '/blank');
  await page.evaluate((options) => {
    document.getElementById('root')!.innerHTML = ['multiple', 'size="3"', 'size="1"']
      .map((attr) => `<void-select aria-label="List"><select ${attr}>${options}</select></void-select>`).join('');
  }, plain(LONG));
  await settle(page);
  const styles = await page.locator('select').evaluateAll((els) =>
    els.map((el) => {
      const cs = getComputedStyle(el);
      return { ellipsis: cs.textOverflow, clamp: cs.getPropertyValue('-webkit-line-clamp') || 'none', padding: cs.paddingTop };
    }),
  );
  const untouched = { ellipsis: 'clip', clamp: 'none', padding: '0px' };
  expect(styles.slice(0, 2)).toEqual([untouched, untouched]);
  expect(styles[2]!.ellipsis).toBe('ellipsis');
});
