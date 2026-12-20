// SPDX-License-Identifier: MIT
import { test, expect, load, settle, type Page } from '../helpers/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate((markup) => {
    const main = document.querySelector('main') ?? document.body;
    main.innerHTML = markup;
  }, html);
  await settle(page);
}

test.beforeEach(async ({ page }) => load(page, '/blank'));

test('drags separator horizontally and emits void-input then void-change', async ({ page }) => {
  await mount(page, `
    <void-splitter id="sp" style="width: 400px; height: 180px;">
      <void-splitter-item id="a" size="40" min="15" max="85">Pane A</void-splitter-item>
      <void-splitter-separator></void-splitter-separator>
      <void-splitter-item id="b" min="15">Pane B</void-splitter-item>
    </void-splitter>
  `);

  await page.evaluate(() => {
    const sp = document.getElementById('sp')!;
    (window as any).__events = [];
    sp.addEventListener('void-input', (e: any) => (window as any).__events.push(['input', ...e.detail.sizes]));
    sp.addEventListener('void-change', (e: any) => (window as any).__events.push(['change', ...e.detail.sizes]));
  });

  const sep = page.locator('#sp > void-splitter-separator');
  const box = (await sep.boundingBox())!;
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await expect(page.locator('#sp')).toHaveAttribute('dragging', '');
  await page.mouse.move(startX + 80, startY, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#sp')).not.toHaveAttribute('dragging');

  const sizes = await page.evaluate(() => (document.getElementById('sp') as any).sizes);
  expect(sizes[0]).toBeGreaterThan(55);
  expect(sizes[1]).toBeLessThan(45);

  const events = await page.evaluate(() => (window as any).__events);
  expect(events.some((e: any[]) => e[0] === 'input')).toBe(true);
  expect(events.at(-1)[0]).toBe('change');
});

test('a mouse drag focuses the separator without the focus ring and selects no text; Tab shows the ring', async ({ page }) => {
  await mount(page, `
    <button id="first">First</button>
    <button id="second">Second</button>
    <void-splitter style="width: 400px; height: 180px;">
      <void-splitter-item size="40">Pane A</void-splitter-item>
      <void-splitter-separator></void-splitter-separator>
      <void-splitter-item>Pane B</void-splitter-item>
    </void-splitter>
  `);
  const sep = page.locator('void-splitter-separator');
  const ring = () => sep.evaluate((el) => el.matches(':focus-visible'));
  for (const before of ['nothing focused', 'keyboard focus']) {
    if (before === 'keyboard focus') {
      await page.locator('#first').focus();
      await page.keyboard.press('Tab');
    }
    const box = (await sep.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y, { steps: 5 });
    await page.mouse.up();
    await expect(sep).toBeFocused();
    expect(await ring(), before).toBe(false);
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
  }
  await page.locator('#second').focus();
  await page.keyboard.press('Tab');
  await expect(sep).toBeFocused();
  expect(await ring(), 'Tab').toBe(true);
});

test('supports keyboard resize, collapse toggle, double-click reset, and nested vertical split', async ({ page }) => {
  await mount(page, `
    <void-splitter id="outer" style="width: 480px; height: 260px;">
      <void-splitter-item id="nav" size="30" min="20" collapsible collapsed-size="0">Nav</void-splitter-item>
      <void-splitter-separator id="outer-sep"></void-splitter-separator>
      <void-splitter-item>
        <void-splitter id="inner" orientation="vertical" style="height: 100%;">
          <void-splitter-item size="50" min="20">Top</void-splitter-item>
          <void-splitter-separator id="inner-sep"></void-splitter-separator>
          <void-splitter-item min="20">Bottom</void-splitter-item>
        </void-splitter>
      </void-splitter-item>
    </void-splitter>
  `);

  const outerSep = page.locator('#outer-sep');
  await outerSep.focus();
  await outerSep.press('Enter');
  await expect(page.locator('#nav')).toHaveAttribute('collapsed', '');

  await outerSep.dispatchEvent('dblclick');
  await expect(page.locator('#nav')).not.toHaveAttribute('collapsed');
  const outerSizes = await page.evaluate(() => (document.getElementById('outer') as any).sizes);
  expect(Math.round(outerSizes[0])).toBe(30);

  const innerSep = page.locator('#inner-sep');
  await innerSep.focus();
  await innerSep.press('Shift+ArrowDown');
  const innerSizes = await page.evaluate(() => (document.getElementById('inner') as any).sizes);
  expect(innerSizes).toEqual([60, 40]);
});

test('passes strict CSP and axe-core checks', async ({ page }) => {
  await page.route('**/blank', async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .replace(/<style>[\s\S]*?<\/style>/g, '')
      .replace(/<script>[\s\S]*?<\/script>/g, '')
      .replace(/\sstyle="[^"]*"/g, '');
    await route.fulfill({
      response,
      body,
      headers: {
        ...response.headers(),
        'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'report-sample'; img-src 'self' data:; font-src 'self'; connect-src 'self'",
      },
    });
  });
  await page.addInitScript(() => {
    (window as any).__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as any).__violations.push(`${e.violatedDirective}:${e.sample ?? ''}`);
    });
  });
  await load(page, '/blank');

  await mount(page, `
    <h1>Splitter</h1>
    <void-splitter>
      <void-splitter-item size="35">Left</void-splitter-item>
      <void-splitter-separator></void-splitter-separator>
      <void-splitter-item>Right</void-splitter-item>
    </void-splitter>
  `);

  expect(await page.evaluate(() => (window as any).__violations)).toEqual([]);

  // Check axe-core on clean page without CSP script blocking addScriptTag.
  await page.unroute('**/blank');
  await load(page, '/blank');
  await mount(page, `
    <h1>Splitter</h1>
    <void-splitter>
      <void-splitter-item size="35">Left</void-splitter-item>
      <void-splitter-separator></void-splitter-separator>
      <void-splitter-item>Right</void-splitter-item>
    </void-splitter>
  `);
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const violations = await page.evaluate(async () => {
    const result = await (window as any).axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      resultTypes: ['violations'],
    });
    return result.violations;
  });
  expect(violations).toEqual([]);
});
