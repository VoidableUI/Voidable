// SPDX-License-Identifier: MIT
//
// Real-browser checks for <void-compose-input> explicit parts (#148):
// field labelling/error/description wiring, focusable disabled Send button
// with reason (#105), editable sending state with Stop action, and form submit.
import { test, expect, load, settle, type Page } from '../helpers/test';

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate((markup) => {
    const main = document.querySelector('main') ?? document.body;
    main.innerHTML = markup;
  }, html);
  await settle(page);
}

test.beforeEach(async ({ page }) => load(page, '/blank'));

test('void-field labels and describes the textarea alongside compose-input-description', async ({ page }) => {
  await mount(page, `
    <void-field label="Message" helper="Visible to team">
      <void-compose-input name="body" placeholder="Write a note...">
        <void-compose-input-description>Enter to send, Shift+Enter for a new line.</void-compose-input-description>
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </void-field>
  `);

  const ta = page.getByLabel('Message');
  await expect(ta).toBeVisible();
  const described = await ta.getAttribute('aria-describedby');
  const descId = await page.locator('void-compose-input-description').getAttribute('id');
  const helperId = await page.locator('.void-field-helper').getAttribute('id');
  expect(descId).toBeTruthy();
  expect(helperId).toBeTruthy();
  expect(described?.split(/\s+/)).toContain(descId);
  expect(described?.split(/\s+/)).toContain(helperId);
});

test('author aria-disabled="true" with reason keeps Send focusable while stopping Enter and click (#105)', async ({ page }) => {
  await mount(page, `
    <void-compose-input aria-label="Message" value="Queued note">
      <void-compose-input-description id="offline">Reconnect before sending.</void-compose-input-description>
      <void-compose-input-actions>
        <void-button variant="filled" size="sm" type="submit" aria-disabled="true" aria-describedby="offline">Send</void-button>
      </void-compose-input-actions>
    </void-compose-input>
  `);

  await page.evaluate(() => {
    (window as any).__submits = 0;
    document.querySelector('void-compose-input')!.addEventListener('void-submit', () => {
      (window as any).__submits++;
    });
  });

  const ta = page.getByLabel('Message');
  await ta.press('Enter');
  expect(await page.evaluate(() => (window as any).__submits)).toBe(0);

  const send = page.getByRole('button', { name: 'Send' });
  await expect(send).toHaveAttribute('aria-disabled', 'true');
  await expect(send).toHaveAttribute('aria-describedby', 'offline');
  await send.focus();
  await expect(send).toBeFocused();
  await send.press('Enter');
  await send.press('Space');
  await send.click({ force: true });
  expect(await page.evaluate(() => (window as any).__submits)).toBe(0);
});

test('sending keeps box editable and Stop clickable while blocking submit', async ({ page }) => {
  await mount(page, `
    <void-compose-input aria-label="Message" sending value="First">
      <void-compose-input-actions>
        <void-button variant="outline" size="sm" id="stop">Stop</void-button>
        <void-button variant="filled" size="sm" type="submit">Sending…</void-button>
      </void-compose-input-actions>
    </void-compose-input>
  `);

  await page.evaluate(() => {
    (window as any).__submits = 0;
    (window as any).__stops = 0;
    document.querySelector('void-compose-input')!.addEventListener('void-submit', () => {
      (window as any).__submits++;
    });
    document.getElementById('stop')!.addEventListener('click', () => {
      (window as any).__stops++;
    });
  });

  const ta = page.getByLabel('Message');
  await expect(ta).toBeEditable();
  await ta.fill('Follow up');
  await ta.press('Enter');
  expect(await page.evaluate(() => (window as any).__submits)).toBe(0);
  await expect(ta).toHaveValue('Follow up');

  await page.getByRole('button', { name: 'Stop' }).click();
  expect(await page.evaluate(() => (window as any).__stops)).toBe(1);
});

test('submits draft inside a form on Send click and Enter', async ({ page }) => {
  await mount(page, `
    <form id="f">
      <void-field label="Comment">
        <void-compose-input name="comment">
          <void-compose-input-actions>
            <void-button variant="filled" size="sm" type="submit">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      </void-field>
    </form>
  `);

  await page.evaluate(() => {
    (window as any).__sent = [];
    document.getElementById('f')!.addEventListener('submit', (e) => {
      e.preventDefault();
      (window as any).__sent.push(new FormData(e.currentTarget as HTMLFormElement).get('comment'));
    });
  });

  const ta = page.getByLabel('Comment');
  await ta.fill('First post');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(ta).toHaveValue('');

  await ta.fill('Second post');
  await ta.press('Enter');
  await expect(ta).toHaveValue('');

  expect(await page.evaluate(() => (window as any).__sent)).toEqual(['First post', 'Second post']);
});
