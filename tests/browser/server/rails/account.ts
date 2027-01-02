// SPDX-License-Identifier: MIT
//
// The Rails demo's people and categories, for the specs of the generated layouts.
import { settle, type Page } from '../shared';

export const open = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForFunction(() => !!customElements.get('void-dialog') && !!customElements.get('void-action-input'));
  await settle(page);
};

/** Sends a form of the application as the open page would, and returns the path it ends on. */
const send = (page: Page, path: string, method: string, body: Record<string, string>) =>
  page.evaluate(
    async ([path, method, body]) => {
      const token = document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')!.content;
      const response = await fetch(path, { method, headers: { 'X-CSRF-Token': token }, body: new URLSearchParams(body), redirect: method === 'DELETE' ? 'manual' : 'follow' });
      return response.url ? new URL(response.url).pathname : '';
    },
    [path, method, body] as const,
  );

/** Creates a category, so that the list has a row, and returns its path. */
export const createCategory = (page: Page) => send(page, '/categories', 'POST', { 'category[name]': 'Layout' });
export const destroyCategory = (page: Page, path: string) => send(page, path, 'DELETE', {});

/** Signs a new person up. The next page that opens is theirs. */
export async function signUp(page: Page): Promise<void> {
  await open(page, '/users/sign_up');
  const password = crypto.randomUUID();
  await send(page, '/users', 'POST', { 'user[email]': `${crypto.randomUUID()}@example.com`, 'user[password]': password, 'user[password_confirmation]': password });
}

/** Ends the session on the server; the open page stays. */
export const signOut = (page: Page) => send(page, '/users/sign_out', 'DELETE', {});

/** Saves the other layout for the signed-in person: the sidebar for somebody new. */
export const toggleLayout = (page: Page) => send(page, '/toggle_layout', 'POST', {});
