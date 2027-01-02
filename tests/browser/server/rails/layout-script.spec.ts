// SPDX-License-Identifier: MIT
//
// voidable-layout.js, which the gem's install generator copies into an application, adds its listeners to the
// document. Turbo keeps the document between pages, so the script runs once per page load, not once per visit.
import { test, expect, settle, type Page } from '../shared';
import { open, signUp, toggleLayout } from './account';

/** Marks the document, so that `sameDocument` tells a visit of Turbo from a page load. */
const markDocument = (page: Page) => page.evaluate(() => void ((window as any).__document = 'same'));
const sameDocument = (page: Page) => page.evaluate(() => (window as any).__document === 'same');
const visit = async (page: Page, path: string) => {
  await page.evaluate((path) => (window as any).Turbo.visit(path), path);
  await arrived(page, path);
};
const arrived = async (page: Page, path: string) => {
  await expect(page).toHaveURL((url) => url.pathname === path);
  await expect(page.locator('html')).not.toHaveAttribute('aria-busy');
  await settle(page);
};
const theme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
const pressSwitch = async (page: Page) => {
  await page.getByRole('button', { name: 'View Settings' }).click();
  await page.locator('#theme-toggle').click();
  await page.keyboard.press('Escape');
};

test('show password shows the password after following a link, and hides it again', async ({ page }) => {
  await open(page, '/categories');
  await markDocument(page);
  await page.getByRole('link', { name: 'Sign in' }).click();
  await arrived(page, '/users/sign_in');
  const password = page.locator('void-action-input[name="user[password]"]');
  await password.locator('input').fill('correct horse');
  await password.getByRole('button', { name: 'Toggle visibility' }).click();
  await expect(password.locator('input')).toHaveAttribute('type', 'text');
  await password.getByRole('button', { name: 'Toggle visibility' }).click();
  await expect(password.locator('input')).toHaveAttribute('type', 'password');
  expect(await sameDocument(page), 'Turbo made the visit').toBe(true);
});

for (const layout of ['topbar', 'sidebar']) {
  test(`${layout} layout: one press of the theme switch sends one request after two visits`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await signUp(page);
    await open(page, '/categories');
    if (layout === 'sidebar') {
      await toggleLayout(page);
      await open(page, '/categories');
    }
    await expect(page.locator(layout === 'sidebar' ? '.app-shell' : '.app-nav')).toHaveCount(1);
    await markDocument(page);
    await visit(page, '/samples');
    await visit(page, '/categories');
    const sent: string[] = [];
    page.on('request', (r) => r.method() === 'PATCH' && sent.push(new URL(r.url()).pathname));
    await pressSwitch(page);
    await page.waitForLoadState('networkidle');
    expect(sent).toEqual(['/theme']);
    expect(await theme(page)).toBe('dark');
    expect(await sameDocument(page), 'Turbo made the visits').toBe(true);
  });
}

test('a theme chosen on a page stays when going back to that page', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await signUp(page);
  await open(page, '/categories');
  await markDocument(page);
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH');
  await pressSwitch(page);
  await saved;
  await visit(page, '/samples');
  expect(await theme(page)).toBe('dark');
  await page.goBack();
  await arrived(page, '/categories');
  expect(await sameDocument(page), 'Turbo went back').toBe(true);
  expect(await theme(page)).toBe('dark');
  await expect(page.locator('#theme-toggle')).toHaveAttribute('checked');
});
