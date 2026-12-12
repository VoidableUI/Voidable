// SPDX-License-Identifier: MIT
//
// Real-browser checks for <void-compose-input> explicit parts (#148):
// field labelling/error/description wiring, focusable disabled Send button
// with reason (#105), editable sending state with Stop action, and form submit.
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

test('caret-anchored autocomplete tracks multiline caret/scroll and keeps focus on mousedown', async ({ page }) => {
  await mount(page, `
    <void-field label="Composer">
      <void-compose-input id="ci" rows="2" max-rows="3">
        <void-compose-input-description>Type @ to mention</void-compose-input-description>
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
        <void-compose-input-suggestions>
          <void-option value="ada">Ada Lovelace</void-option>
          <void-option value="alan">Alan Turing</void-option>
          <void-option value="grace">Grace Hopper</void-option>
        </void-compose-input-suggestions>
      </void-compose-input>
    </void-field>
  `);

  const ta = page.getByRole('textbox', { name: 'Composer' });
  const suggestions = page.locator('void-compose-input-suggestions');
  await ta.click();
  await ta.fill('Line 1\nLine 2 longer text here\n@a');
  await settle(page);

  await page.evaluate(() => {
    const el = document.getElementById('ci') as any;
    el.open = true;
  });
  await settle(page);

  await expect(suggestions).toBeVisible();
  const rect1 = await page.evaluate(() => (document.getElementById('ci') as any).getCaretRect());
  const box1 = await suggestions.boundingBox();
  expect(rect1).not.toBeNull();
  expect(box1).not.toBeNull();
  expect(Math.abs(box1!.x - rect1.left)).toBeLessThanOrEqual(24);
  expect(box1!.y).toBeGreaterThanOrEqual(rect1.bottom - 2);

  // Move caret back to line 1: popover tracks the moved caret upward.
  await page.evaluate(() => {
    const el = document.getElementById('ci') as any;
    el.setSelectionRange(2, 2);
  });
  await settle(page);
  const rect2 = await page.evaluate(() => (document.getElementById('ci') as any).getCaretRect());
  expect(rect2.top).toBeLessThan(rect1.top);

  // Scrolled multiline content: scrollTop shifts the caret rect inside the textarea viewport.
  await ta.fill('1\n2\n3\n4\n5\n6\n@');
  await page.evaluate(() => {
    const t = document.querySelector('void-compose-input textarea') as HTMLTextAreaElement;
    t.scrollTop = t.scrollHeight;
  });
  await settle(page);
  const scrolledRect = await page.evaluate(() => (document.getElementById('ci') as any).getCaretRect());
  const taBox = await ta.boundingBox();
  expect(scrolledRect.top).toBeGreaterThanOrEqual(taBox!.y);
  expect(scrolledRect.bottom).toBeLessThanOrEqual(taBox!.y + taBox!.height + 4);

  // Keyboard navigate & click selection without blurring textarea.
  await ta.press('ArrowDown');
  await expect(suggestions.locator('void-option[value="alan"]')).toHaveAttribute('active', '');
  await expect(ta).toHaveAttribute('aria-activedescendant', await suggestions.locator('void-option[value="alan"]').getAttribute('id') || '');
  await expect(ta).not.toHaveAttribute('role');
  await expect(ta).not.toHaveAttribute('aria-expanded');

  await page.evaluate(() => {
    (window as any).__selected = null;
    document.getElementById('ci')!.addEventListener('void-select', (e: any) => {
      (window as any).__selected = e.detail.value;
    });
  });

  await suggestions.locator('void-option[value="grace"]').click();
  await settle(page);
  expect(await page.evaluate(() => (window as any).__selected)).toBe('grace');
  await expect(suggestions).toBeHidden();
  await expect(ta).toBeFocused();
});

test('replaceRange preserves native undo stack with single void-input and loading blocks Enter send', async ({ page }) => {
  await mount(page, `
    <void-field label="Draft">
      <void-compose-input id="ci" value="Hello @al">
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
        <void-compose-input-suggestions loading></void-compose-input-suggestions>
      </void-compose-input>
    </void-field>
  `);

  const ta = page.getByRole('textbox', { name: 'Draft' });
  await ta.click();

  await page.evaluate(() => {
    const el = document.getElementById('ci') as any;
    (window as any).__inputs = [];
    (window as any).__submits = 0;
    el.addEventListener('void-input', (e: any) => (window as any).__inputs.push(e.detail));
    el.addEventListener('void-submit', () => (window as any).__submits++);
    el.open = true;
  });
  await settle(page);

  await ta.press('Enter');
  expect(await page.evaluate(() => (window as any).__submits)).toBe(0);

  await page.evaluate(() => {
    const el = document.getElementById('ci') as any;
    el.replaceRange(6, 9, '@alice ');
  });
  await settle(page);

  expect(await page.evaluate(() => (window as any).__inputs)).toEqual([{ value: 'Hello @alice ', composing: false }]);
  await expect(ta).toHaveValue('Hello @alice ');

  // Browser Undo reverses the replaceRange edit cleanly.
  const undoKey = process.platform === 'darwin' ? 'Meta+z' : 'Control+z';
  await ta.press(undoKey);
  await expect(ta).toHaveValue('Hello @al');
});

test('autocomplete suggestions pass strict CSP checks while open', async ({ page }) => {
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
    <void-field label="Message">
      <void-compose-input id="ci" value="Ping @a" open>
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
        <void-compose-input-suggestions>
          <void-option value="ada">Ada Lovelace</void-option>
          <void-option value="alan">Alan Turing</void-option>
        </void-compose-input-suggestions>
      </void-compose-input>
    </void-field>
  `);

  await expect(page.locator('void-compose-input-suggestions')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__violations)).toEqual([]);
});

test('autocomplete suggestions pass axe-core checks while open', async ({ page }) => {
  await mount(page, `
    <h1>Compose</h1>
    <void-field label="Message">
      <void-compose-input id="ci" value="Ping @a" open>
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
        <void-compose-input-suggestions>
          <void-option value="ada">Ada Lovelace</void-option>
          <void-option value="alan">Alan Turing</void-option>
        </void-compose-input-suggestions>
      </void-compose-input>
    </void-field>
  `);

  await expect(page.locator('void-compose-input-suggestions')).toBeVisible();
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const violations = await page.evaluate(async () => {
    const result = await (window as any).axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      resultTypes: ['violations'],
    });
    return result.violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.html).join(', ')}`);
  });
  expect(violations).toEqual([]);
});
