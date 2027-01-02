// SPDX-License-Identifier: MIT
//
// What the files of the gem's install generator do without browser storage (every page of the suite is watched
// for it): the theme is saved with the signed-in person and written into the page by the server, and the page
// to go back to after a dialog travels in the address, where only a path of this site is accepted.
import { test, expect, settle, type Page } from '../shared';
import { createCategory, destroyCategory, open, signOut, signUp } from './account';

const theme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
const scheme = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--void-color-scheme').trim());
/** Presses the switch in the settings menu. */
const press = async (page: Page) => {
  await page.locator('.settings-btn').click();
  await page.locator('#theme-toggle').click();
  await page.keyboard.press('Escape');
};
const saved = (page: Page) => page.waitForResponse((r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname === '/theme');
/** What the server writes, without any script of the page. */
const served = async (page: Page) => (await (await page.request.get('/categories')).text()).match(/<html[^>]*>/)![0];
const toast = (page: Page) => page.locator('void-toast', { hasText: 'Your theme was not saved.' });

test.describe('theme', () => {
  test('without a saved theme the page follows the system, also when it changes later', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await open(page, '/categories');
    expect(await theme(page)).toBeNull();
    expect(await scheme(page)).toBe('light');
    await expect(page.locator('#theme-toggle')).not.toHaveAttribute('checked');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => scheme(page)).toBe('dark');
    await expect(page.locator('#theme-toggle')).toHaveAttribute('checked');
  });

  test('a choice of nobody signed in asks the server for nothing and lasts until the page is closed', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    const patches: string[] = [];
    page.on('request', (r) => r.method() === 'PATCH' && patches.push(r.url()));
    await open(page, '/categories');
    await press(page);
    expect(await theme(page)).toBe('dark');
    await page.evaluate(() => (window as any).Turbo.visit('/samples'));
    await expect(page).toHaveURL(/\/samples$/);
    await settle(page);
    expect(await theme(page)).toBe('dark');
    await expect(page.locator('#theme-toggle')).toHaveAttribute('checked');
    expect(patches).toEqual([]);
    await open(page, '/categories');
    expect(await theme(page)).toBeNull();
  });

  test('the choice of a signed-in person is in the page the server writes, and goes with them', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await signUp(page);
    await open(page, '/categories');
    expect(await served(page)).toBe('<html lang="en">');
    let response = saved(page);
    await press(page);
    expect((await response).status()).toBe(204);
    expect(await served(page)).toBe('<html lang="en" data-theme="dark">');
    response = saved(page);
    await press(page);
    expect((await response).status()).toBe(204);
    expect(await served(page)).toBe('<html lang="en" data-theme="light">');
    await page.emulateMedia({ colorScheme: 'dark' });
    await open(page, '/categories');
    expect(await scheme(page)).toBe('light');
    // Turbo keeps <html> when it goes to the page of somebody signed out.
    await signOut(page);
    await page.evaluate(() => (window as any).Turbo.visit('/samples'));
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect.poll(() => theme(page)).toBeNull();
    expect(await scheme(page)).toBe('dark');
  });

  test('only light and dark are saved, and only for the person who is signed in', async ({ page, allowErrors }) => {
    allowErrors.push('Failed to load resource');
    const patch = (body: Record<string, string>) =>
      page.evaluate(async (body) => {
        const token = document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')!.content;
        return (await fetch('/theme', { method: 'PATCH', headers: { 'X-CSRF-Token': token, Accept: 'application/json' }, body: new URLSearchParams(body) })).status;
      }, body);
    await open(page, '/categories');
    expect(await patch({ theme: 'dark' })).toBe(401);
    await signUp(page);
    await open(page, '/categories');
    for (const body of [{ theme: 'system' }, { theme: '"><script>' }, {}] as Record<string, string>[]) expect(await patch(body), JSON.stringify(body)).toBe(422);
    expect(await served(page)).toBe('<html lang="en">');
    expect(await patch({ theme: 'dark', id: '1', user_id: '1' })).toBe(204);
    expect(await served(page)).toBe('<html lang="en" data-theme="dark">');
  });

  for (const [what, answer] of [
    ['the server answers with an error', { status: 500, body: '' }],
    ['the person was signed out in the meantime', { status: 401, body: '{}' }],
    ['there is no connection', null],
  ] as const) {
    test(`when ${what}, the look stays and a toast says that it was not saved`, async ({ page, allowErrors }) => {
      allowErrors.push('Failed to load resource');
      await page.emulateMedia({ colorScheme: 'light' });
      await signUp(page);
      await open(page, '/categories');
      await page.route('**/theme', (route) => (answer ? route.fulfill(answer) : route.abort('internetdisconnected')));
      await press(page);
      await expect(toast(page)).toBeVisible();
      await expect(toast(page)).toHaveCount(1);
      expect(await theme(page)).toBe('dark');
      await toast(page).getByRole('button', { name: 'Dismiss' }).click();
      await expect(toast(page)).toHaveCount(0);
    });
  }
});

test.describe('page to go back to', () => {
  const close = (page: Page) => page.locator('#resource-modal').getByRole('button', { name: 'Close' }).click();
  let path: string;
  test.beforeEach(async ({ page }) => {
    await open(page, '/categories');
    path = await createCategory(page);
  });
  test.afterEach(async ({ page }) => destroyCategory(page, path));

  test('a row carries the page it was on through showing, editing and saving', async ({ page }) => {
    const list = '/categories?page=1&q=a%20b';
    await open(page, list);
    await page.locator(`tr[data-href="${path}"]`).click();
    await expect(page).toHaveURL((url) => url.pathname === path && url.searchParams.get('return_to') === list);
    await settle(page);
    await page.locator('#resource-modal').getByRole('link', { name: 'Edit' }).click();
    await expect(page).toHaveURL((url) => url.pathname === `${path}/edit` && url.searchParams.get('return_to') === list);
    await settle(page);
    // Closing the form goes back to showing, which still knows the list.
    await close(page);
    await expect(page).toHaveURL((url) => url.pathname === path && url.searchParams.get('return_to') === list);
    await settle(page);
    await page.locator('#resource-modal').getByRole('link', { name: 'Edit' }).click();
    await expect(page).toHaveURL(/\/edit/);
    await settle(page);
    await page.getByRole('button', { name: 'Update category' }).click();
    await expect(page).toHaveURL((url) => url.pathname === path && url.searchParams.get('return_to') === list);
    await settle(page);
    await close(page);
    await expect(page).toHaveURL((url) => url.pathname + url.search === list);
  });

  test('a return_to inside a return_to is dropped', async ({ page }) => {
    await open(page, `${path}?return_to=${encodeURIComponent('/samples?page=2&return_to=/categories')}`);
    expect(await page.locator('#resource-modal').getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe(`${path}/edit?return_to=%2Fsamples%3Fpage%3D2`);
    await close(page);
    await expect(page).toHaveURL((url) => url.pathname + url.search === '/samples?page=2');
  });

  for (const given of ['//evil.invalid/a', '/\\evil.invalid/a', '/\t/evil.invalid', 'https://evil.invalid/a', 'javascript:document.title="x"', '%2F%2Fevil.invalid', 'samples', '']) {
    test(`${JSON.stringify(given)} is no page to go back to, in the script and on the server`, async ({ page }) => {
      const query = `return_to=${encodeURIComponent(given)}`;
      await open(page, `${path}?${query}`);
      // The server passes none of it on.
      expect(await page.locator('#resource-modal').getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe(`${path}/edit`);
      const location = await page.evaluate(async ([path, given]) => {
        const token = document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')!.content;
        return (await fetch(path, { method: 'PATCH', headers: { 'X-CSRF-Token': token }, body: new URLSearchParams({ 'category[name]': 'Layout', return_to: given }) })).url;
      }, [path, given]);
      expect(new URL(location).pathname + new URL(location).search).toBe(path);
      // Nor does the script go there.
      await close(page);
      await expect(page).toHaveURL((url) => url.pathname + url.search === '/categories');
    });
  }

  test('a parameter that is no text is no page to go back to', async ({ page }) => {
    await open(page, `${path}?return_to[a]=/samples`);
    expect(await page.locator('#resource-modal').getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe(`${path}/edit`);
  });
});
