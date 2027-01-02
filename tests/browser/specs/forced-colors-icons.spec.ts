// SPDX-License-Identifier: MIT
//
// Icons drawn as a mask over a background, in forced colours. The browser repaints an ordinary
// background to Canvas, so an icon that names no system colour disappears. Each icon is photographed
// shown and hidden: the pixels that differ are the icon, and they have to be in its system colour.
import { test, expect, load, settle, type Page } from '../helpers/test';

type Icon = [name: string, selector: string, pseudo: 'before' | 'after', colour: string];

/** The icon's own colour (its pixels that stand out most from what is behind them), that contrast, and the expected colour. */
async function drawn(page: Page, [, selector, pseudo, colour]: Icon) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  const shot = async () => (await el.screenshot({ animations: 'disabled' })).toString('base64');
  const shown = await shot();
  await el.evaluate((node, pseudo) => {
    node.setAttribute('data-hide-icon', '');
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`[data-hide-icon]::${pseudo} { visibility: hidden !important; }`);
    document.adoptedStyleSheets = [sheet];
  }, pseudo);
  const hidden = await shot();
  await el.evaluate((node) => {
    node.removeAttribute('data-hide-icon');
    document.adoptedStyleSheets = [];
  });
  return page.evaluate(async ([a, b, colour]) => {
    const { ratio, rgba } = (window as any).__color;
    const pixels = async (b64: string) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    };
    const [on, off] = [await pixels(a), await pixels(b)];
    let best = { contrast: 1, painted: [] as number[], behind: [] as number[] };
    for (let i = 0; i < on.length; i += 4) {
      const [fg, bg] = [[...on.slice(i, i + 3)], [...off.slice(i, i + 3)]];
      if (fg.every((v, n) => v === bg[n])) continue;
      const contrast = ratio([...fg, 1], [...bg, 1]);
      if (contrast > best.contrast) best = { contrast, painted: fg, behind: bg };
    }
    const probe = document.createElement('div');
    probe.style.cssText = `forced-color-adjust: none; background: ${colour}`;
    document.body.append(probe);
    const expected = rgba(getComputedStyle(probe).backgroundColor).slice(0, 3);
    probe.remove();
    return { ...best, expected };
  }, [shown, hidden, colour] as const);
}

async function expectDrawn(page: Page, icons: Icon[]): Promise<void> {
  expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
  for (const icon of icons) {
    const { contrast, painted, behind, expected } = await drawn(page, icon);
    // How far apart the system colours are is the user's choice (and the emulated palettes'), so this asks only that the icon is seen.
    expect.soft(contrast, `${icon[0]}: contrast with what is behind it`).toBeGreaterThan(1.5);
    // A thin stroke between two rows of pixels is a blend with what is behind it: at least 70% of it is the colour.
    const blend = [0.7, 0.8, 0.9, 1].map((part) => Math.max(...expected.map((v: number, i: number) => Math.abs(behind[i] + (v - behind[i]) * part - (painted[i] ?? -255)))));
    expect.soft(Math.min(...blend), `${icon[0]}: painted ${painted} on ${behind}, ${icon[3]} is ${expected}`).toBeLessThanOrEqual(16);
  }
}

/** Presses the copy button in `part` with a clipboard that accepts or refuses, and keeps the outcome on show (it lasts two seconds). */
async function copy(page: Page, part: string, outcome: 'copied' | 'failed'): Promise<void> {
  await page.evaluate((ok) => {
    const w = window as any;
    w.__setTimeout ??= window.setTimeout;
    w.setTimeout = (fn: TimerHandler, ms?: number, ...rest: unknown[]) => ((ms ?? 0) >= 1500 ? 0 : w.__setTimeout(fn, ms, ...rest));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => (ok ? Promise.resolve() : Promise.reject(new Error('refused'))) } });
    document.execCommand = () => false;
  }, outcome === 'copied');
  await page.locator(`${part} > button`).click();
  await expect(page.locator(part)).toHaveAttribute(outcome, '');
}

const MARKUP = `
  <void-select id="select"><select aria-label="A"><option>One</option></select></void-select>
  <void-select id="select-off"><select aria-label="B" disabled><option>One</option></select></void-select>
  <fieldset disabled><void-select id="select-fieldset"><select aria-label="C"><option>One</option></select></void-select></fieldset>
  <void-accordion><void-accordion-item value="a"><void-accordion-trigger>Title</void-accordion-trigger><void-accordion-content>Text</void-accordion-content></void-accordion-item></void-accordion>
  <void-collapsible id="coll"><void-collapsible-trigger>Title</void-collapsible-trigger><void-collapsible-content>Text</void-collapsible-content></void-collapsible>
  <void-collapsible id="coll-off" disabled><void-collapsible-trigger>Title</void-collapsible-trigger><void-collapsible-content>Text</void-collapsible-content></void-collapsible>
  <void-tree aria-label="Files">
    <void-tree-item id="tree" value="a" expandable><void-tree-item-label>src</void-tree-item-label></void-tree-item>
    <void-tree-item id="tree-off" value="b" expandable disabled><void-tree-item-label>dist</void-tree-item-label></void-tree-item>
  </void-tree>
  <void-diff collapsible open><void-diff-title>a.js</void-diff-title><void-diff-body>
    <void-diff-expand id="expand-up" direction="up" start="1" end="9" hunk="h"></void-diff-expand>
    <void-diff-hunk><void-diff-line old="10" new="10">ten</void-diff-line></void-diff-hunk>
    <void-diff-expand id="expand-both" start="11" end="39" hunk="h"><button type="button" value="all">Show all</button></void-diff-expand>
  </void-diff-body></void-diff>
  <void-code id="code"><void-code-copy><button type="button"></button></void-code-copy><pre><code>one</code></pre></void-code>
  <void-code id="code-copied"><void-code-copy><button type="button"></button></void-code-copy><pre><code>one</code></pre></void-code>
  <void-code id="code-failed"><void-code-copy><button type="button">Copy</button></void-code-copy><pre><code>one</code></pre></void-code>
  <void-code id="code-off"><void-code-copy><button type="button" disabled></button></void-code-copy><pre><code>one</code></pre></void-code>
  <void-file-chip id="chip" name="notes.pdf" bytes="900" type="application/pdf" removable></void-file-chip>
  <void-file-chip id="chip-link" name="notes.pdf" bytes="900" type="application/pdf" href="#notes"></void-file-chip>`;

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`icons in forced colours, ${colorScheme}`, () => {
    test.use({ forcedColors: 'active', colorScheme });
    test.skip(({ browserName }) => browserName === 'webkit', 'emulated forced colours repaint nothing in WebKit');

    test('select, disclosures, tree, diff, code and file chip', async ({ page }) => {
      await load(page, '/blank');
      await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, MARKUP);
      await settle(page);
      await copy(page, '#code-copied void-code-copy', 'copied');
      await copy(page, '#code-failed void-code-copy', 'failed');
      await expectDrawn(page, [
        ['select', '#select', 'after', 'ButtonText'],
        ['disabled select', '#select-off', 'after', 'GrayText'],
        ['select in a disabled fieldset', '#select-fieldset', 'after', 'GrayText'],
        ['accordion', 'void-accordion-trigger', 'after', 'CanvasText'],
        ['collapsible', '#coll > void-collapsible-trigger', 'after', 'CanvasText'],
        ['tree branch', '#tree', 'before', 'CanvasText'],
        ['disabled tree branch', '#tree-off', 'before', 'GrayText'],
        ['collapsible diff', 'void-diff-title', 'before', 'CanvasText'],
        ['diff expand bar', '#expand-up[role="button"]', 'before', 'LinkText'],
        ['diff expand bar with buttons', '#expand-both:not([role])', 'before', 'CanvasText'],
        ['code copy', '#code button', 'before', 'ButtonText'],
        ['code copied', '#code-copied void-code-copy[copied] > button', 'before', 'ButtonText'],
        ['code copy failed', '#code-failed void-code-copy[failed] > button', 'before', 'ButtonText'],
        ['disabled code copy', '#code-off button', 'before', 'GrayText'],
        ['file kind', '#chip .void-file-chip-media', 'before', 'CanvasText'],
        ['file remove', '#chip .void-file-chip-remove', 'before', 'ButtonText'],
        ['file link', '#chip-link .void-file-chip-text', 'after', 'LinkText'],
      ]);
      // The whole of a disabled collapsible is faded, so its chevron is a blend: it only has to be seen.
      const faded = await drawn(page, ['disabled collapsible', '#coll-off > void-collapsible-trigger', 'after', 'GrayText']);
      expect(faded.contrast).toBeGreaterThan(1.5);
    });

    test('multiselect check', async ({ page }) => {
      await load(page, '/blank');
      await page.evaluate(() => {
        document.getElementById('root')!.innerHTML = `<void-multiselect aria-label="Labels" value='["a"]'><void-multiselect-content><void-option value="a">Bug</void-option><void-option value="b">Docs</void-option></void-multiselect-content></void-multiselect>`;
      });
      await settle(page);
      await page.locator('.void-multiselect-trigger').click();
      const option = 'void-multiselect-content void-option[value="a"]';
      if ((await page.locator(option).getAttribute('aria-selected')) !== 'true') await page.locator(option).click();
      await expect(page.locator('void-multiselect-content')).toHaveCSS('opacity', '1');
      await expectDrawn(page, [['multiselect check', `${option}[aria-selected="true"]`, 'after', 'HighlightText']]);
    });

    test('the check of a chosen option in a combobox, a time picker and a select', async ({ page }) => {
      await load(page, '/blank');
      for (const [name, html, row, open] of [
        ['combobox', '<void-combobox aria-label="Place" value="a"><void-combobox-content><void-option value="a">Lisbon</void-option><void-option value="b">Oslo</void-option></void-combobox-content></void-combobox>', 'void-combobox-content void-option[aria-selected="true"]', 'void-combobox input'],
        ['time picker', '<void-time-picker aria-label="Start" value="15:00" min="14:00" max="16:00"></void-time-picker>', '.void-time-picker-option[aria-selected="true"]', 'void-time-picker input'],
      ] as const) {
        await page.evaluate((h) => { document.getElementById('root')!.innerHTML = h; }, html);
        await settle(page);
        await page.locator(open).click();
        await expect(page.locator(row).locator('xpath=..')).toHaveCSS('opacity', '1');
        await expectDrawn(page, [[`${name} check`, row, 'after', 'CanvasText']]);
      }
      // The select's is its own pseudo-element, where the theme draws the list.
      await page.evaluate(() => { document.getElementById('root')!.innerHTML = '<void-select><select aria-label="Place"><option>Lisbon</option><option>Oslo</option></select></void-select>'; });
      await settle(page);
      if (!(await page.evaluate(() => CSS.supports('appearance', 'base-select')))) return;
      expect(await page.locator('option').first().evaluate((o) => {
        const probe = document.body.appendChild(document.createElement('div'));
        probe.style.color = 'CanvasText';
        const same = getComputedStyle(o, '::checkmark').backgroundColor === getComputedStyle(probe).color;
        probe.remove();
        return same;
      })).toBe(true);
    });

    test('carousel pause and play', async ({ page }) => {
      await load(page, '/blank');
      await page.evaluate(() => {
        document.getElementById('root')!.innerHTML = `<void-carousel aria-label="Photos" autoplay loop interval="60000"><void-carousel-pause><button type="button"></button></void-carousel-pause><void-carousel-content><void-carousel-item><div style="height: 80px">One</div></void-carousel-item><void-carousel-item>Two</void-carousel-item></void-carousel-content></void-carousel>`;
      });
      await settle(page);
      const button = 'void-carousel-pause > button';
      await expectDrawn(page, [['pause', button, 'before', 'ButtonText']]);
      await page.locator(button).click();
      await expectDrawn(page, [['play', `void-carousel-pause[paused] > button`, 'before', 'ButtonText']]);
      await page.locator(button).evaluate((el) => { (el as HTMLButtonElement).disabled = true; });
      await expectDrawn(page, [['disabled', button, 'before', 'GrayText']]);
    });

    test('log view', async ({ page }) => {
      await load(page, '/log-view');
      await page.evaluate(() => document.getElementById('log')!.removeAttribute('follow'));
      await settle(page);
      await expectDrawn(page, [
        ['previous', '#log void-log-view-previous > button', 'before', 'ButtonText'],
        ['next', '#log void-log-view-next > button', 'before', 'ButtonText'],
        ['copy', '#log void-log-view-copy > button', 'before', 'ButtonText'],
        ['latest', '#log void-log-view-latest > button', 'before', 'ButtonText'],
      ]);
      const part = '#log void-log-view-copy';
      for (const outcome of ['copied', 'failed'] as const) {
        await copy(page, part, outcome);
        await expectDrawn(page, [[outcome, `${part}[${outcome}] > button`, 'before', 'ButtonText']]);
      }
      await page.locator(`${part} > button`).evaluate((el) => { (el as HTMLButtonElement).disabled = true; });
      await expectDrawn(page, [['disabled copy', `${part} > button`, 'before', 'GrayText']]);
    });

    test('mermaid copy', async ({ page }) => {
      await page.goto('/mermaid');
      await expect(page.locator('#flow[state="rendered"]')).toHaveCount(1);
      const button = '#flow void-mermaid-copy > button';
      await expectDrawn(page, [['copy', button, 'before', 'ButtonText']]);
      for (const outcome of ['copied', 'failed'] as const) {
        await copy(page, '#flow void-mermaid-copy', outcome);
        await expectDrawn(page, [[outcome, `#flow void-mermaid-copy[${outcome}] > button`, 'before', 'ButtonText']]);
      }
      await page.locator(button).evaluate((el) => { (el as HTMLButtonElement).disabled = true; });
      await expectDrawn(page, [['disabled', button, 'before', 'GrayText']]);
    });

    test('lightbox and player', async ({ page }) => {
      await load(page, '/player-lightbox');
      await expect(page.locator('#solo > .void-player-open')).toBeVisible();
      await expectDrawn(page, [['player expand', '#solo > .void-player-open', 'before', 'ButtonText']]);

      await load(page, '/lightbox');
      await page.locator('#doc-open').click();
      const doc = '#doc > .void-lightbox-viewer';
      await expect(page.locator(doc)).toHaveCSS('opacity', '1');
      await expectDrawn(page, [
        ['close', `${doc} .void-lightbox-viewer-close`, 'before', 'ButtonText'],
        ['download', `${doc} .void-lightbox-viewer-download`, 'before', 'LinkText'],
        ['previous', `${doc} .void-lightbox-viewer-previous`, 'before', 'ButtonText'],
        ['next', `${doc} .void-lightbox-viewer-next`, 'before', 'ButtonText'],
      ]);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'View image: Settings page' }).click();
      const image = '#a > .void-lightbox-viewer';
      await expect(page.locator(image)).toHaveCSS('opacity', '1');
      await expectDrawn(page, [
        ['zoom in', `${image} .void-lightbox-viewer-zoom-in:not([aria-disabled])`, 'before', 'ButtonText'],
        ['disabled zoom out', `${image} .void-lightbox-viewer-zoom-out[aria-disabled]`, 'before', 'GrayText'],
      ]);
    });
  });
}
