// SPDX-License-Identifier: MIT
//
// `@voidable/a2ui`: a Button's label is arbitrary text (a sentence, a URL), so inside a surface
// void-button wraps and stays inside its card, while a short label keeps the control height.
// Both stylesheet orders (the A2UI rules sit in the theme's components layer either way), both
// schemes, both directions, at three widths.
import { createRequire } from 'node:module';
import { test, expect, settle, type Locator, type Page } from '../helpers/test';

const require = createRequire(import.meta.url);

const ORDERS = ['theme-first', 'a2ui-first'] as const;
const SCHEMES = ['dark', 'light'] as const;
const DIRS = ['ltr', 'rtl'] as const;
const WIDTHS = [1280, 700, 375] as const;

async function open(page: Page, order: string, scheme: string, dir: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/a2ui?order=${order}&theme=${scheme}&dir=${dir}`);
  // Three surfaces: 2 buttons, 3 buttons and 1 button.
  await expect(page.locator('void-a2ui-surface void-button')).toHaveCount(6);
  await page.waitForFunction(() => typeof (window as any).__settle === 'function', undefined, { polling: 50 });
  await settle(page);
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode().catch(() => undefined))));
  await settle(page);
}

interface Box { text: string; overflowStart: number; overflowEnd: number; scrollOverflow: number; height: number; controlHeight: number; lines: number; whiteSpace: string }

function measure(page: Page): Promise<{ buttons: Box[]; cards: number[] }> {
  return page.evaluate(() => {
    const buttons = [...document.querySelectorAll('void-a2ui-surface void-button')].map((el) => {
      const card = el.closest('void-card')!.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const label = el.querySelector('.void-a2ui-text')!;
      return {
        text: (el.textContent ?? '').trim().slice(0, 40),
        overflowStart: card.left - r.left,
        overflowEnd: r.right - card.right,
        scrollOverflow: el.scrollWidth - el.clientWidth,
        height: r.height,
        controlHeight: parseFloat(style.minHeight),
        lines: Math.round(label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight)),
        whiteSpace: style.whiteSpace,
      };
    });
    const cards = [...document.querySelectorAll('void-a2ui-surface void-card')].map((el) => el.scrollWidth - el.clientWidth);
    return { buttons, cards };
  });
}

for (const order of ORDERS) {
  for (const scheme of SCHEMES) {
    for (const dir of DIRS) {
      for (const width of WIDTHS) {
        test(`buttons wrap inside their card (${order}, ${scheme}, ${dir}, ${width}px)`, async ({ page }) => {
          await open(page, order, scheme, dir, width);
          const { buttons, cards } = await measure(page);
          for (const b of buttons) {
            expect(b.whiteSpace, b.text).toBe('normal');
            expect(b.overflowStart, `${b.text} starts outside its card`).toBeLessThanOrEqual(1);
            expect(b.overflowEnd, `${b.text} ends outside its card`).toBeLessThanOrEqual(1);
            expect(b.scrollOverflow, `${b.text} overflows itself`).toBeLessThanOrEqual(0);
          }
          for (const overflow of cards) expect(overflow, 'a card scrolls sideways').toBeLessThanOrEqual(0);

          const [short, long] = buttons;
          // A short label keeps the control height; a long one wraps onto several lines.
          expect(Math.abs(short.height - short.controlHeight), 'short button height').toBeLessThanOrEqual(1);
          expect(short.lines).toBe(1);
          expect(long.lines).toBeGreaterThan(1);
          expect(long.height).toBeGreaterThan(short.height);
          // The options in the wrapping row, and the unbroken token, wrap too.
          for (const b of buttons.slice(2)) {
            expect(b.lines, b.text).toBeGreaterThan(1);
            expect(b.height, b.text).toBeGreaterThan(short.height);
          }
          // No horizontal scrolling on the page.
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        });
      }
    }
  }
}

test('ordinary void-button outside a surface keeps nowrap', async ({ page }) => {
  await open(page, 'theme-first', 'dark', 'ltr', 1280);
  const whiteSpace = await page.evaluate(() => {
    const b = document.createElement('void-button');
    b.textContent = 'Save';
    document.querySelector('main')!.append(b);
    return getComputedStyle(b).whiteSpace;
  });
  expect(whiteSpace).toBe('nowrap');
});

test('the A2UI rules sit in the theme components layer', async ({ page }) => {
  await open(page, 'a2ui-first', 'dark', 'ltr', 1280);
  const layers = await page.evaluate(() => {
    const sheet = [...document.styleSheets].find((s) => s.href?.endsWith('/build/a2ui.css'))!;
    return [...sheet.cssRules].filter((r) => r instanceof CSSLayerBlockRule).map((r) => (r as CSSLayerBlockRule).name);
  });
  expect(layers).toEqual(['components.void.components']);
});

// void-a2ui-submit: unmodified Enter in a single-line TextField submits the live text, with the
// binding already written into the data model; Enter in longText and Shift+Enter do not.
type Submit = { surfaceId: string; sourceComponentId: string; value: string; timestamp: string; dataModel?: Record<string, unknown> };
const submits = (page: Page) => page.evaluate(() => (window as any).__submits as Submit[]);

test('Enter in a single-line TextField fires void-a2ui-submit with the live value', async ({ page }) => {
  await open(page, 'theme-first', 'dark', 'ltr', 1280);
  const input = page.getByRole('textbox', { name: 'Query' });
  await input.click();
  await input.pressSequentially('find me');
  await input.press('Enter');
  await expect.poll(() => submits(page)).toHaveLength(1);
  const [detail] = await submits(page);
  expect(detail.surfaceId).toBe('form');
  expect(detail.sourceComponentId).toBe('query');
  expect(detail.value).toBe('find me');
  expect(Number.isNaN(Date.parse(detail.timestamp))).toBe(false);
  expect(JSON.stringify(detail.dataModel)).toContain('"query":"find me"');
  await expect(input).toBeFocused();
});

test('Shift+Enter in a single-line TextField does not submit', async ({ page }) => {
  await open(page, 'theme-first', 'dark', 'ltr', 1280);
  const input = page.getByRole('textbox', { name: 'Query' });
  await input.click();
  await input.pressSequentially('abc');
  await input.press('Shift+Enter');
  await settle(page);
  expect(await submits(page)).toHaveLength(0);
  await input.press('Enter');
  await expect.poll(() => submits(page)).toHaveLength(1);
});

test('Enter in a longText TextField inserts a newline and does not submit', async ({ page }) => {
  await open(page, 'theme-first', 'dark', 'ltr', 1280);
  const notes = page.getByRole('textbox', { name: 'Notes' });
  await notes.click();
  await notes.pressSequentially('one');
  await notes.press('Enter');
  await notes.pressSequentially('two');
  await expect(notes).toHaveValue('one\ntwo');
  await settle(page);
  expect(await submits(page)).toHaveLength(0);
});

/** Height of a textarea in lines of its text. */
const linesOf = (box: Locator) => box.evaluate((el) => {
  const s = getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  return Math.round((el.getBoundingClientRect().height - px(s.paddingTop) - px(s.paddingBottom) - px(s.borderTopWidth) - px(s.borderBottomWidth)) / px(s.lineHeight));
});
const scrolls = (box: Locator) => box.evaluate((el) => el.scrollHeight > el.clientHeight + 1);

for (const { name, label, min, mid, max } of [
  { name: 'a longText TextField', label: 'Notes', min: 3, mid: 7, max: 12 },
  { name: 'a longText TextField under long-text-rows="2" long-text-max-rows="6"', label: 'Remark', min: 2, mid: 4, max: 6 },
]) {
  test(`${name} grows with its text from ${min} up to ${max} lines, then scrolls`, async ({ page }) => {
    await open(page, 'theme-first', 'dark', 'ltr', 1280);
    const box = page.getByRole('textbox', { name: label });
    const text = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n');
    expect(await linesOf(box)).toBe(min);
    await box.fill(text(mid));
    await expect.poll(() => linesOf(box)).toBe(mid);
    expect(await scrolls(box)).toBe(false);
    await box.fill(text(30));
    await expect.poll(() => linesOf(box)).toBe(max);
    expect(await scrolls(box)).toBe(true);
    await box.fill('');
    await expect.poll(() => linesOf(box)).toBe(min);
  });
}

test('an app opts a longText TextField into submit on Enter through the renderer hook', async ({ page }) => {
  await open(page, 'theme-first', 'dark', 'ltr', 1280);
  const message = page.getByRole('textbox', { name: 'Message' });
  await message.click();
  await message.pressSequentially('one');
  await message.press('Shift+Enter');
  await message.pressSequentially('two');
  await settle(page);
  expect(await submits(page)).toHaveLength(0);
  await message.press('Enter');
  await expect.poll(() => submits(page)).toHaveLength(1);
  expect((await submits(page))[0]).toMatchObject({ surfaceId: 'hooked', sourceComponentId: 'message', value: 'one\ntwo' });
  await expect(message).toHaveValue('one\ntwo');
});

// Muted text: a caption, a Markdown caption and the notice for a refused password field are drawn
// in the theme's muted ink at 4.5:1; a caption that labels a button takes the button's ink.
for (const scheme of SCHEMES) {
  test(`captions and notices are muted and readable (${scheme})`, async ({ page }) => {
    await open(page, 'theme-first', scheme, 'ltr', 1280);
    await page.evaluate(() => {
      const button = (id: string, variant: string) => [
        { id, component: 'Button', child: `${id}Text`, variant, action: { event: { name: 'pick' } } },
        { id: `${id}Text`, component: 'Text', variant: 'caption', text: `Caption in a ${variant} button` },
      ];
      const surface = document.createElement('void-a2ui-surface') as any;
      surface.id = 'muted';
      document.querySelector('main')!.append(surface);
      surface.payload = [{ version: '1.0', createSurface: {
        surfaceId: 'muted',
        catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
        components: [
          { id: 'root', component: 'Card', child: 'col' },
          { id: 'col', component: 'Column', children: ['body', 'caption', 'list', 'secret', 'primary', 'default'] },
          { id: 'body', component: 'Text', text: 'Body text' },
          { id: 'caption', component: 'Text', variant: 'caption', text: 'Updated a moment ago' },
          { id: 'list', component: 'Text', variant: 'caption', text: '- One note\n- Another note' },
          { id: 'secret', component: 'TextField', variant: 'obscured', label: 'Password', value: '' },
          ...button('primary', 'primary'),
          ...button('default', 'default'),
        ],
      } }];
    });
    const surface = page.locator('#muted');
    await expect(surface.locator('.void-a2ui-notice')).toBeVisible();
    await expect(surface.locator('void-button .void-a2ui-caption')).toHaveCount(2);
    await settle(page);

    const colors = await surface.evaluate((el) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--void-color-text-muted)';
      el.append(probe);
      const muted = getComputedStyle(probe).color;
      probe.remove();
      const color = (e: Element) => getComputedStyle(e).color;
      return {
        muted,
        body: color(el.querySelector('p.void-a2ui-text')!),
        texts: [...el.querySelectorAll('.void-a2ui-caption, .void-a2ui-notice')].filter((e) => !e.closest('void-button')).map(color),
        buttons: [...el.querySelectorAll('void-button .void-a2ui-caption')].map((e) => [color(e), color(e.parentElement!)]),
      };
    });
    expect(colors.muted).not.toBe(colors.body);
    expect(colors.texts).toEqual([colors.muted, colors.muted, colors.muted]);
    for (const [caption, button] of colors.buttons) expect(caption).toBe(button);

    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const contrast = await page.evaluate(async () => {
      const r = await (window as any).axe.run('#muted', { runOnly: ['color-contrast'] });
      const targets = (list: any[]) => list.flatMap((v) => v.nodes.map((n: any) => n.target.join(' ')));
      return { bad: targets([...r.violations, ...r.incomplete]), checked: targets(r.passes).length };
    });
    expect(contrast.bad).toEqual([]);
    expect(contrast.checked).toBeGreaterThanOrEqual(6);
  });
}
