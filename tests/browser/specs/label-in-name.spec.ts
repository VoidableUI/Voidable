// SPDX-License-Identifier: MIT
//
// A control that shows text has that text in its accessible name (WCAG 2.5.3): someone using speech input says what they see.
import { test, expect, load, settle, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

async function put(page: Page, html: string): Promise<void> {
  await load(page, '/i18n');
  await page.evaluate((h) => { document.body.innerHTML = `<main>${h}</main>`; }, html);
  await settle(page);
}

const PROMPT = 'Drop files here or browse';

test('void-file-upload: the name of the host goes before the prompt', async ({ page }) => {
  await put(page, `
    <p id="p">Receipts</p>
    <void-file-upload id="none"></void-file-upload>
    <void-file-upload id="label" aria-label="Photo"></void-file-upload>
    <void-file-upload id="by" aria-labelledby="p"></void-file-upload>
    <void-file-upload id="same" aria-label="Photo: drop files here or browse"></void-file-upload>`);
  const zone = (id: string) => page.locator(`#${id}`).getByRole('button');
  await expect(zone('none')).toHaveAccessibleName(PROMPT);
  await expect(zone('label')).toHaveAccessibleName(`Photo, ${PROMPT}`);
  await expect(zone('by')).toHaveAccessibleName(`Receipts ${PROMPT}`);
  await expect(zone('same')).toHaveAccessibleName('Photo: drop files here or browse');
  // A new name replaces the old one, and an empty one leaves the prompt.
  await page.evaluate(() => document.getElementById('label')!.setAttribute('aria-label', 'Scan'));
  await expect(zone('label')).toHaveAccessibleName(`Scan, ${PROMPT}`);
  await page.evaluate(() => {
    document.getElementById('label')!.setAttribute('aria-label', '');
    document.getElementById('by')!.setAttribute('aria-labelledby', '');
  });
  await expect(zone('label')).toHaveAccessibleName(PROMPT);
  await expect(zone('by')).toHaveAccessibleName(PROMPT);
});

test('void-file-upload: the prompt in the name follows the language', async ({ page }) => {
  await put(page, '<void-file-upload aria-label="Photo"></void-file-upload>');
  await page.evaluate(() => { document.querySelector('main')!.lang = 'fr'; });
  await expect(page.locator('void-file-upload').getByRole('button')).toHaveAccessibleName('Photo, Déposez des fichiers ici ou parcourez votre appareil');
});

test('void-calendar: the title button is named by the month or year it shows, then by what it does', async ({ page }) => {
  await put(page, '<void-calendar value="2026-11-10"></void-calendar>');
  const title = page.locator('.void-calendar-title');
  await expect(title).toHaveText('November 2026');
  await expect(title).toHaveAccessibleName('November 2026, Switch to month picker');
  await title.click();
  await expect(title).toHaveText('2026');
  await expect(title).toHaveAccessibleName('2026, Switch to year picker');
});

test('void-tree-item: the badge or count at its end is in the name', async ({ page }) => {
  // A space between the parts: axe 4.14.1 reads "app.ts+4" without one (https://github.com/dequelabs/axe-core/pull/5460).
  await put(page, `<void-tree aria-label="Files">
    <void-tree-item value="a"><void-tree-item-label>app.ts</void-tree-item-label> <void-tree-item-meta>+4</void-tree-item-meta></void-tree-item>
    <void-tree-item value="b"><void-tree-item-label>tree.ts</void-tree-item-label> <void-tree-item-meta><void-badge>new</void-badge></void-tree-item-meta></void-tree-item>
  </void-tree>`);
  await expect(page.locator('void-tree-item').first()).toHaveAccessibleName('app.ts +4');
  await expect(page.locator('void-tree-item').last()).toHaveAccessibleName('tree.ts new');
  await addAxe(page);
  const found = await page.evaluate(async () => {
    const { violations, passes } = await (window as any).axe.run(document, { runOnly: ['label-content-name-mismatch'] });
    return { violations: violations.length, passes: passes.flatMap((r: any) => r.nodes).length };
  });
  expect(found).toEqual({ violations: 0, passes: 2 });
});
