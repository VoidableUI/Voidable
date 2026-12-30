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
    <void-field label="Message">
      <void-compose-input name="body" placeholder="Write a note...">
        <void-compose-input-description>Enter to send, Shift+Enter for a new line.</void-compose-input-description>
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
      <void-field-helper>Visible to team</void-field-helper>
    </void-field>
  `);

  const ta = page.getByLabel('Message');
  await expect(ta).toBeVisible();
  const described = await ta.getAttribute('aria-describedby');
  const descId = await page.locator('void-compose-input-description').getAttribute('id');
  const helperId = await page.locator('void-field-helper').getAttribute('id');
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

for (const control of ['void-button', 'button'] as const) {
  for (const inForm of [false, true]) {
    test(`allow-empty sends with no text by Enter and click (${control}${inForm ? ', inside a form' : ''})`, async ({ page }) => {
      const submit = control === 'void-button'
        ? '<void-button variant="filled" size="sm" type="submit">Send</void-button>'
        : '<button type="submit">Send</button>';
      const composer = `
        <void-compose-input aria-label="Message" name="body">
          <void-compose-input-actions>${submit}</void-compose-input-actions>
        </void-compose-input>`;
      await mount(page, inForm ? `<form id="f">${composer}</form>` : composer);
      await page.evaluate(() => {
        const w = window as any;
        w.__submits = [];
        w.__forms = [];
        document.querySelector('void-compose-input')!.addEventListener('void-submit', (e) => {
          w.__submits.push((e as CustomEvent).detail.value);
        });
        document.getElementById('f')?.addEventListener('submit', (e) => {
          e.preventDefault();
          w.__forms.push(new FormData(e.currentTarget as HTMLFormElement).get('body'));
        });
      });

      const host = page.locator('void-compose-input');
      const ta = page.getByRole('textbox', { name: 'Message' });
      const send = page.getByRole('button', { name: 'Send' });
      const submits = () => page.evaluate(() => (window as any).__submits.length as number);

      // Without allow-empty an empty composer does not send.
      await expect(send).toHaveAttribute('aria-disabled', 'true');
      await ta.press('Enter');
      await send.click({ force: true });
      expect(await submits()).toBe(0);

      // Set at runtime: Send is enabled and both paths send ''.
      await host.evaluate((el) => el.toggleAttribute('allow-empty', true));
      await expect(send).not.toHaveAttribute('aria-disabled', /.*/);
      await expect(host).toHaveAttribute('empty', '');
      await ta.press('Enter');
      await expect.poll(submits).toBe(1);
      await send.click();
      await expect.poll(submits).toBe(2);
      expect(await page.evaluate(() => (window as any).__submits)).toEqual(['', '']);
      if (inForm) await expect.poll(() => page.evaluate(() => (window as any).__forms)).toEqual(['', '']);

      // Text still sends as before.
      await ta.fill('With text');
      await ta.press('Enter');
      await expect.poll(submits).toBe(3);
      await expect(ta).toHaveValue('');

      // Removed at runtime: blocked again.
      await host.evaluate((el) => ((el as any).allowEmpty = false));
      await expect(send).toHaveAttribute('aria-disabled', 'true');
      await ta.press('Enter');
      await send.click({ force: true });
      expect(await submits()).toBe(3);
      if (inForm) expect(await page.evaluate(() => (window as any).__forms.length)).toBe(3);
    });
  }
}

test('allow-empty does not override required, sending or disabled', async ({ page }) => {
  await mount(page, `
    <form id="f">
      <void-compose-input aria-label="Message" name="body" allow-empty required>
        <void-compose-input-actions><void-button type="submit">Send</void-button></void-compose-input-actions>
      </void-compose-input>
    </form>
  `);
  await page.evaluate(() => {
    const w = window as any;
    w.__submits = 0;
    document.querySelector('void-compose-input')!.addEventListener('void-submit', () => w.__submits++);
    document.getElementById('f')!.addEventListener('submit', (e) => { e.preventDefault(); w.__submits++; });
  });
  const host = page.locator('void-compose-input');
  const ta = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send' });
  for (const [remove, add] of [[null, null], ['required', 'sending'], ['sending', 'disabled']] as const) {
    if (remove) await host.evaluate((el, a) => el.removeAttribute(a), remove);
    if (add) await host.evaluate((el, a) => el.setAttribute(a, ''), add);
    await settle(page);
    await expect(send).toHaveAttribute('aria-disabled', 'true');
    if (add !== 'disabled') await ta.press('Enter');
    await send.click({ force: true });
    expect(await page.evaluate(() => (window as any).__submits)).toBe(0);
  }
});

// The void-submit handler runs before the click reaches the Send control, and a real click (unlike el.click())
// lets the composer update in between: what the handler changes must not stop the send it answers.
const CHANGES = {
  'clears allow-empty': { text: '', change: (host: any) => { host.allowEmpty = false; } },
  'sets sending': { text: 'Hello', change: (host: any) => { host.sending = true; } },
  'clears the draft': { text: 'Hello', change: (host: any) => { host.clear(); } },
  'disables Send': { text: 'Hello', change: (host: any) => { host.querySelector('[type="submit"]').setAttribute('disabled', ''); } },
} as const;

for (const control of ['void-button', 'button'] as const) {
  for (const [name, { text, change }] of Object.entries(CHANGES)) {
    for (const how of ['click', 'Enter'] as const) {
      for (const cancel of [false, true]) {
        test(`a send whose void-submit handler ${name} ${cancel ? 'and cancels stops the form' : 'completes'} (${control}, ${how})`, async ({ page }) => {
          await mount(page, `
            <form id="f">
              <void-compose-input aria-label="Message" name="body" ${text ? '' : 'allow-empty'}>
                <void-compose-input-actions><${control} type="submit">Send</${control}></void-compose-input-actions>
              </void-compose-input>
            </form>`);
          await page.evaluate(([source, cancels]) => {
            const w = window as any;
            w.__log = [];
            const apply = new Function('host', `(${source})(host)`);
            const host = document.querySelector('void-compose-input')!;
            host.addEventListener('void-submit', (e) => {
              w.__log.push('void-submit');
              apply(host);
              if (cancels) e.preventDefault();
            });
            document.getElementById('f')!.addEventListener('submit', (e) => {
              e.preventDefault();
              w.__log.push('submit');
            });
          }, [change.toString(), cancel] as const);

          const ta = page.getByRole('textbox', { name: 'Message' });
          const send = page.getByRole('button', { name: 'Send' });
          const log = () => page.evaluate(() => (window as any).__log as string[]);
          const expected = cancel ? ['void-submit'] : ['void-submit', 'submit'];
          if (text) await ta.fill(text);
          await settle(page);
          if (how === 'click') await send.click();
          else await ta.press('Enter');
          await expect.poll(log).toEqual(expected);

          // Send now says what the handler left behind, and a second attempt is blocked.
          if (name === 'disables Send') await expect(send).toBeDisabled();
          else await expect(send).toHaveAttribute('aria-disabled', 'true');
          await settle(page);
          await send.click({ force: true });
          await ta.press('Enter');
          await settle(page);
          expect(await log()).toEqual(expected);
        });
      }
    }
  }
}

test('a Send click whose propagation is stopped submits once and still marks Send as blocked afterwards', async ({ page }) => {
  await mount(page, `
    <form id="f">
      <void-compose-input aria-label="Message" name="body" value="Hello">
        <void-compose-input-actions><void-button type="submit">Send</void-button></void-compose-input-actions>
      </void-compose-input>
    </form>`);
  await page.evaluate(() => {
    const w = window as any;
    w.__log = [];
    const host = document.querySelector('void-compose-input') as any;
    host.addEventListener('void-submit', () => { w.__log.push('void-submit'); host.sending = true; });
    host.querySelector('void-button').addEventListener('click', (e: Event) => e.stopPropagation());
    document.getElementById('f')!.addEventListener('submit', (e) => { e.preventDefault(); w.__log.push('submit'); });
  });
  const send = page.getByRole('button', { name: 'Send' });
  await send.click();
  await expect(send).toHaveAttribute('aria-disabled', 'true');
  expect(await page.evaluate(() => (window as any).__log)).toEqual(['void-submit', 'submit']);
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
  const above = box1!.y + box1!.height <= rect1.top + 2;
  const below = box1!.y >= rect1.bottom - 2;
  expect(above || below).toBe(true);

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

test('inline composer places actions on row 1, grows up to max-rows, and supports optional description', async ({ page }) => {
  await mount(page, `
    <div style="width: 480px; display: grid; gap: 16px;">
      <void-compose-input id="stacked" aria-label="Stacked" rows="1" max-rows="5">
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>

      <void-compose-input id="inline" inline aria-label="Inline" rows="1" max-rows="5">
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>

      <void-compose-input id="with-desc" inline aria-label="With description" rows="1" max-rows="5">
        <void-compose-input-description>Enter to send</void-compose-input-description>
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </div>
  `);

  const stackedBox = (await page.locator('#stacked').boundingBox())!;
  const inlineHost = page.locator('#inline');
  const inlineBox1 = (await inlineHost.boundingBox())!;
  const inlineTa = inlineHost.getByLabel('Inline');
  const inlineActions = inlineHost.locator('void-compose-input-actions');
  const inlineTaBox1 = (await inlineTa.boundingBox())!;
  const inlineActionsBox1 = (await inlineActions.boundingBox())!;

  // Single-row inline avoids the second grid row and trailing row-gap.
  expect(inlineBox1.height).toBeLessThan(stackedBox.height - 20);
  // Actions sit to the right of the textarea on row 1.
  expect(inlineActionsBox1.x).toBeGreaterThanOrEqual(inlineTaBox1.x + inlineTaBox1.width - 1);
  expect(inlineActionsBox1.y).toBeLessThan(inlineTaBox1.y + inlineTaBox1.height);

  // Multiline growth increases height up to max-rows and anchors actions at bottom-end.
  await inlineTa.fill('Line 1\nLine 2\nLine 3');
  await settle(page);
  const inlineTaBox3 = (await inlineTa.boundingBox())!;
  const inlineActionsBox3 = (await inlineActions.boundingBox())!;
  expect(inlineTaBox3.height).toBeGreaterThan(inlineTaBox1.height + 24);
  expect(Math.abs((inlineActionsBox3.y + inlineActionsBox3.height) - (inlineTaBox3.y + inlineTaBox3.height))).toBeLessThanOrEqual(4);

  // Beyond max-rows="5", height stops growing and textarea scrolls.
  await inlineTa.fill('1\n2\n3\n4\n5');
  await settle(page);
  const inlineTaBox5 = (await inlineTa.boundingBox())!;
  await inlineTa.fill('1\n2\n3\n4\n5\n6\n7\n8');
  await settle(page);
  const inlineTaBox8 = (await inlineTa.boundingBox())!;
  expect(Math.abs(inlineTaBox8.height - inlineTaBox5.height)).toBeLessThanOrEqual(2);

  // Optional description renders below row 1 spanning cleanly beneath textarea and actions.
  const descHost = page.locator('#with-desc');
  const descTaBox = (await descHost.getByLabel('With description').boundingBox())!;
  const descActionsBox = (await descHost.locator('void-compose-input-actions').boundingBox())!;
  const descBox = (await descHost.locator('void-compose-input-description').boundingBox())!;
  expect(descActionsBox.x).toBeGreaterThanOrEqual(descTaBox.x + descTaBox.width - 1);
  expect(descBox.y).toBeGreaterThanOrEqual(Math.max(descTaBox.y + descTaBox.height, descActionsBox.y + descActionsBox.height) - 1);
  expect(descBox.width).toBeGreaterThan(descTaBox.width);
});

test('inline composer keeps textarea minimum width on narrow screens and sizes correctly without field-sizing', async ({ page }) => {
  await page.addInitScript(() => {
    const origSupports = CSS.supports.bind(CSS);
    CSS.supports = (prop: string, ...rest: string[]) =>
      prop === 'field-sizing' || prop.startsWith('field-sizing:') ? false : origSupports(prop, ...(rest as [string]));
  });
  await load(page, '/blank');

  await mount(page, `
    <div style="width: 240px;">
      <void-compose-input id="narrow" inline aria-label="Narrow" placeholder="Hi" rows="1" max-rows="3">
        <void-compose-input-actions>
          <void-button variant="outline" size="sm">Attach</void-button>
          <void-button variant="outline" size="sm">Emoji</void-button>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </div>
  `);

  const narrowHost = page.locator('#narrow');
  const narrowTa = narrowHost.getByLabel('Narrow');
  const narrowBox = (await narrowHost.boundingBox())!;
  const narrowTaBox = (await narrowTa.boundingBox())!;
  const sizerPos = await narrowHost.locator('.void-compose-input-sizer').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { position: cs.position, col: cs.gridColumnStart, row: cs.gridRowStart };
  });

  expect(sizerPos).toEqual({ position: 'static', col: '1', row: '1' });
  expect(narrowTaBox.width).toBeGreaterThanOrEqual(narrowBox.width * 0.45);
  expect(narrowTaBox.x + narrowTaBox.width).toBeLessThanOrEqual(narrowBox.x + narrowBox.width + 1);

  const taHeight1 = narrowTaBox.height;
  await narrowTa.fill('First line\nSecond line\nThird line');
  await settle(page);
  const taHeight3 = (await narrowTa.boundingBox())!.height;
  expect(taHeight3).toBeGreaterThan(taHeight1 + 14);
});

test('textarea has no native appearance and never overflows when empty, one line or several lines', async ({ page }) => {
  await mount(page, `
    <div style="width: 360px;">
      <void-compose-input id="stack" aria-label="Stacked" placeholder="Write..." max-rows="6">
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
      <void-compose-input id="inline" inline aria-label="Inline" placeholder="Write..." max-rows="6">
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </div>
  `);

  for (const label of ['Stacked', 'Inline']) {
    const ta = page.getByLabel(label);
    const style = await ta.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { appearance: cs.appearance, boxShadow: cs.boxShadow, overflowX: cs.overflowX };
    });
    expect(style).toEqual({ appearance: 'none', boxShadow: 'none', overflowX: 'hidden' });

    for (const value of ['', 'One line', 'First line\nSecond line\nThird line']) {
      await ta.fill(value);
      await settle(page);
      const m = await ta.evaluate((el: HTMLTextAreaElement) => ({
        sh: el.scrollHeight, ch: el.clientHeight, sw: el.scrollWidth, cw: el.clientWidth,
        // A visible scrollbar takes space between the border box and the client box.
        barX: el.offsetWidth - el.clientWidth - (parseFloat(getComputedStyle(el).borderLeftWidth) + parseFloat(getComputedStyle(el).borderRightWidth)),
        barY: el.offsetHeight - el.clientHeight - (parseFloat(getComputedStyle(el).borderTopWidth) + parseFloat(getComputedStyle(el).borderBottomWidth)),
      }));
      expect(m.sh, `${label} ${JSON.stringify(value)} vertical`).toBeLessThanOrEqual(m.ch);
      expect(m.sw, `${label} ${JSON.stringify(value)} horizontal`).toBeLessThanOrEqual(m.cw);
      expect(m.barX, `${label} ${JSON.stringify(value)} vertical scrollbar`).toBe(0);
      expect(m.barY, `${label} ${JSON.stringify(value)} horizontal scrollbar`).toBe(0);
    }
  }
});

test('dynamic option replacement + immediate Tab dispatches void-select before void-close', async ({ page }) => {
  await mount(page, `
    <void-field label="Message">
      <void-compose-input id="ci" value="@" open>
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
        <void-compose-input-suggestions>
          <void-option value="stale">Stale</void-option>
        </void-compose-input-suggestions>
      </void-compose-input>
    </void-field>
  `);

  const ta = page.getByRole('textbox', { name: 'Message' });
  await ta.click();

  await page.evaluate(() => {
    const el = document.getElementById('ci')!;
    const suggestions = el.querySelector('void-compose-input-suggestions')!;
    (window as any).__order = [];
    el.addEventListener('void-select', (e: any) => (window as any).__order.push(`select:${e.detail.value}`));
    el.addEventListener('void-close', (e: any) => (window as any).__order.push(`close:${e.detail.reason}`));

    suggestions.innerHTML = '<void-option value="alice">Alice</void-option><void-option value="bob">Bob</void-option>';
  });

  await ta.press('Tab');
  expect(await page.evaluate(() => (window as any).__order)).toEqual(['select:alice', 'close:select']);
});

test('open suggestions popover uses dark-theme overlay tokens and fixed popover positioning', async ({ page }) => {
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    document.documentElement.style.setProperty('--void-accent-chroma', '0');
  });

  await mount(page, `
    <void-compose-input id="ci" aria-label="Message" value="@a" open>
      <void-compose-input-actions>
        <void-button variant="filled" size="sm" type="submit">Send</void-button>
      </void-compose-input-actions>
      <void-compose-input-suggestions>
        <void-option value="ada">Ada Lovelace</void-option>
      </void-compose-input-suggestions>
    </void-compose-input>
  `);

  const suggestions = page.locator('void-compose-input-suggestions');
  await expect(suggestions).toBeVisible();
  await expect(suggestions).toHaveCSS('opacity', '1');

  const styles = await suggestions.evaluate((el) => {
    const cs = getComputedStyle(el);
    const root = getComputedStyle(document.documentElement);
    const activeOpt = el.querySelector('void-option[active]') as HTMLElement;
    const activeCs = getComputedStyle(activeOpt);

    const probe = (prop: 'backgroundColor' | 'color', val: string): string => {
      const span = document.createElement('span');
      span.style.setProperty(prop === 'backgroundColor' ? 'background-color' : 'color', val);
      document.body.appendChild(span);
      const resolved = getComputedStyle(span)[prop];
      span.remove();
      return resolved;
    };

    return {
      position: cs.position,
      margin: cs.margin,
      opacity: cs.opacity,
      backgroundColor: cs.backgroundColor,
      borderTopWidth: cs.borderTopWidth,
      borderTopStyle: cs.borderTopStyle,
      floatSurface: root.getPropertyValue('--void-float-surface').trim(),
      activeBg: activeCs.backgroundColor,
      activeColor: activeCs.color,
      expectedActiveBg: probe('backgroundColor', 'var(--void-item-surface-selected, var(--void-color-bg-hover))'),
      expectedActiveColor: probe('color', 'var(--void-item-ink-selected, var(--void-color-text))'),
      accentBg: probe('backgroundColor', 'var(--void-color-accent)'),
    };
  });

  expect(styles.position).toBe('fixed');
  expect(styles.margin).toBe('0px');
  expect(styles.opacity).toBe('1');
  expect(styles.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  expect(styles.backgroundColor).not.toBe('transparent');
  expect(styles.floatSurface).toBeTruthy();
  expect(parseFloat(styles.borderTopWidth)).toBeGreaterThan(0);
  expect(styles.borderTopStyle).toBe('solid');
  expect(styles.activeBg).toBe(styles.expectedActiveBg);
  expect(styles.activeColor).toBe(styles.expectedActiveColor);
  expect(styles.activeBg).not.toBe(styles.accentBg);
});

test('bottom-docked inline composer opens suggestions upward and stays flush above caret when filtered', async ({ page }) => {
  const options10 = Array.from({ length: 10 }, (_, i) => `<void-option value="u${i}">User ${i}</void-option>`).join('');
  await mount(page, `
    <div style="position: fixed; inset-inline: 16px; inset-block-end: 16px;">
      <void-compose-input id="docked" inline aria-label="Chat" value="@" open>
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
        <void-compose-input-suggestions>${options10}</void-compose-input-suggestions>
      </void-compose-input>
    </div>
  `);

  const suggestions = page.locator('#docked void-compose-input-suggestions');
  await expect(suggestions).toBeVisible();
  const rect10 = await page.evaluate(() => (document.getElementById('docked') as any).getCaretRect());
  const box10 = (await suggestions.boundingBox())!;
  expect(await suggestions.getAttribute('data-void-placed')).toBe('top');
  expect(box10.y + box10.height).toBeLessThanOrEqual(rect10.top + 2);

  await page.evaluate(() => {
    const s = document.querySelector('#docked void-compose-input-suggestions')!;
    s.innerHTML = '<void-option value="u0">User 0</void-option>';
  });
  await settle(page);

  const rect1 = await page.evaluate(() => (document.getElementById('docked') as any).getCaretRect());
  const box1 = (await suggestions.boundingBox())!;
  expect(await suggestions.getAttribute('data-void-placed')).toBe('top');
  expect(box1.y + box1.height).toBeLessThanOrEqual(rect1.top + 2);
  expect(rect1.top - (box1.y + box1.height)).toBeLessThanOrEqual(24);
});

test('open suggestions follow the caret when a webfont arrives after they opened', async ({ page }) => {
  // Held back until the list is open, as on a slow connection.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/late-face.woff2', async (route) => {
    await held;
    await route.fulfill({ contentType: 'font/woff2', path: require.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2') });
  });
  await mount(page, `
    <style>
      @font-face { font-family: 'Late Face'; src: url('/late-face.woff2') format('woff2'); font-display: swap; }
      #late .void-compose-input-textarea { font-family: 'Late Face', monospace; }
    </style>
    <void-compose-input id="late" aria-label="Message" value="Will it fill the list? @a" open>
      <void-compose-input-actions>
        <void-button variant="filled" size="sm" type="submit">Send</void-button>
      </void-compose-input-actions>
      <void-compose-input-suggestions>
        <void-option value="ada">Ada</void-option>
      </void-compose-input-suggestions>
    </void-compose-input>
  `);

  const suggestions = page.locator('#late void-compose-input-suggestions');
  await expect(suggestions).toBeVisible();
  const caretX = () => page.evaluate(() => (document.getElementById('late') as any).getCaretRect().left as number);
  const offset = async () => Math.abs((await suggestions.boundingBox())!.x - (await caretX()));
  const before = await caretX();
  expect(await offset()).toBeLessThanOrEqual(1);

  release();
  // The narrower face moves the caret; the list keeps its size, so only the font tells it to move.
  await expect.poll(caretX).toBeLessThan(before - 20);
  await expect.poll(offset).toBeLessThanOrEqual(1);
});

// ── <void-compose-input-toolbar>: a header band inside the one border ─────────────────────────────────────────

const toolbarComposer = (attrs = '', toolbarAttrs = '') => `
  <div style="inline-size: 32rem;">
    <void-compose-input id="ci" aria-label="Message" value="make this bold" ${attrs}>
      <void-compose-input-toolbar ${toolbarAttrs}>
        <void-toolbar label="Formatting">
          <void-button id="bold" variant="ghost" aria-label="Bold">B</void-button>
          <void-button id="italic" variant="ghost" aria-label="Italic">I</void-button>
          <void-divider orientation="vertical"></void-divider>
          <void-button id="big" variant="ghost" size="lg" aria-label="Large">L</void-button>
        </void-toolbar>
      </void-compose-input-toolbar>
      <void-compose-input-actions>
        <void-button variant="filled" size="sm" type="submit">Send</void-button>
      </void-compose-input-actions>
    </void-compose-input>
  </div>`;

const plainComposer = (attrs = '') => `
  <div style="inline-size: 32rem;">
    <void-compose-input id="ci" aria-label="Message" value="make this bold" ${attrs}>
      <void-compose-input-actions>
        <void-button variant="filled" size="sm" type="submit">Send</void-button>
      </void-compose-input-actions>
    </void-compose-input>
  </div>`;

/** Boxes of the composer, its toolbar band, textarea and actions, relative to the composer. */
async function composerLayout(page: Page) {
  return page.evaluate(() => {
    const host = document.getElementById('ci')!;
    const h = host.getBoundingClientRect();
    const box = (sel: string) => {
      const el = host.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x - h.x, y: r.y - h.y, w: r.width, h: r.height, bottom: r.bottom - h.y };
    };
    const cs = getComputedStyle(host);
    const band = host.querySelector('void-compose-input-toolbar');
    return {
      host: { w: h.width, h: h.height, border: parseFloat(cs.borderTopWidth) },
      toolbar: box('void-compose-input-toolbar'),
      rule: band ? getComputedStyle(band).borderBottomWidth : null,
      textarea: box('textarea')!,
      actions: box('void-compose-input-actions')!,
      first: host.firstElementChild!.localName,
      bold: (host.querySelector('#bold') as HTMLElement | null)?.getBoundingClientRect().height ?? null,
      big: (host.querySelector('#big') as HTMLElement | null)?.getBoundingClientRect().height ?? null,
      send: host.querySelector('void-compose-input-actions void-button')!.getBoundingClientRect().height,
    };
  });
}

for (const inline of [false, true]) {
  const mode = inline ? 'inline' : 'stacked';
  test(`${mode}: the toolbar band sits first inside the one border, full width, ruled off from the text`, async ({ page }) => {
    await mount(page, toolbarComposer(inline ? 'inline' : ''));
    const l = await composerLayout(page);
    // The textarea stays the first child (void-field finds it); the grid draws the band first.
    expect(l.first).toBe('textarea');
    const tb = l.toolbar!;
    expect(tb.y).toBeCloseTo(l.host.border, 0);
    expect(tb.x).toBeCloseTo(l.host.border, 0);
    expect(tb.w).toBeCloseTo(l.host.w - 2 * l.host.border, 0);
    expect(parseFloat(l.rule!)).toBeGreaterThan(0);
    expect(l.textarea.y).toBeGreaterThanOrEqual(tb.bottom);
    expect(l.actions.y).toBeGreaterThanOrEqual(tb.bottom);
    if (inline) expect(l.actions.y).toBeLessThan(l.textarea.bottom);
    else expect(l.actions.y).toBeGreaterThanOrEqual(l.textarea.bottom - 1);
    // Controls in the band are small, like Send; an explicit size="lg" is kept.
    expect(l.bold).toBeCloseTo(l.send, 0);
    expect(l.big!).toBeGreaterThan(l.bold!);
  });

  test(`${mode}: a hidden toolbar band leaves the composer exactly as one without it`, async ({ page }) => {
    await mount(page, plainComposer(inline ? 'inline' : ''));
    const without = await composerLayout(page);
    await mount(page, toolbarComposer(inline ? 'inline' : '', 'hidden'));
    const hidden = await composerLayout(page);
    expect(await page.locator('void-compose-input-toolbar').evaluate((el) => getComputedStyle(el).display)).toBe('none');
    expect(hidden.host).toEqual(without.host);
    expect(hidden.textarea).toEqual(without.textarea);
    expect(hidden.actions).toEqual(without.actions);
    // Showing it again adds the band; hiding it again restores the original box.
    await page.locator('void-compose-input-toolbar').evaluate((el) => el.removeAttribute('hidden'));
    await settle(page);
    const shown = await composerLayout(page);
    expect(shown.host.h).toBeGreaterThan(without.host.h);
    await page.locator('void-compose-input-toolbar').evaluate((el) => el.setAttribute('hidden', ''));
    await settle(page);
    expect((await composerLayout(page)).host).toEqual(without.host);
  });
}

test('inline toolbar band without field-sizing: the sizer moves to the text row and the box still grows', async ({ page }) => {
  await page.addInitScript(() => {
    const origSupports = CSS.supports.bind(CSS);
    CSS.supports = (prop: string, ...rest: string[]) =>
      prop === 'field-sizing' || prop.startsWith('field-sizing:') ? false : origSupports(prop, ...(rest as [string]));
  });
  await load(page, '/blank');
  await mount(page, toolbarComposer('inline rows="1" max-rows="4"'));
  const host = page.locator('#ci');
  const sizer = await host.locator('.void-compose-input-sizer').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { position: cs.position, col: cs.gridColumnStart, row: cs.gridRowStart };
  });
  expect(sizer).toEqual({ position: 'static', col: '1', row: '2' });
  const l = await composerLayout(page);
  const ta = host.locator('textarea');
  const before = (await ta.boundingBox())!.height;
  await ta.fill('One\nTwo\nThree');
  await settle(page);
  expect((await ta.boundingBox())!.height).toBeGreaterThan(before + 14);
  const after = await composerLayout(page);
  expect(after.textarea.y).toBeGreaterThanOrEqual(l.toolbar!.bottom);
});

test('a toolbar button that calls replaceRange returns focus to the text, fires one void-input and Undo reverts it', async ({ page }) => {
  await mount(page, toolbarComposer());
  await page.evaluate(() => {
    const el = document.getElementById('ci') as any;
    (window as any).__inputs = [];
    el.addEventListener('void-input', (e: any) => (window as any).__inputs.push(e.detail.value));
    document.getElementById('bold')!.addEventListener('click', () => {
      const s = el.selectionStart as number;
      const e = el.selectionEnd as number;
      el.replaceRange(s, e, `**${el.value.slice(s, e)}**`, 'select');
    });
  });
  const ta = page.getByRole('textbox', { name: 'Message' });
  await ta.click();
  await ta.press('End');
  await ta.pressSequentially(' now');
  await expect(ta).toHaveValue('make this bold now');
  await page.evaluate(() => (document.getElementById('ci') as any).setSelectionRange(10, 14));
  (await page.evaluate(() => ((window as any).__inputs = [])));

  await page.locator('#bold').click();
  await settle(page);
  await expect(ta).toBeFocused();
  await expect(ta).toHaveValue('make this **bold** now');
  expect(await page.evaluate(() => (window as any).__inputs)).toEqual(['make this **bold** now']);
  expect(await ta.evaluate((t: HTMLTextAreaElement) => [t.selectionStart, t.selectionEnd])).toEqual([10, 18]);

  await ta.press('ControlOrMeta+z');
  await expect(ta).toHaveValue('make this bold now');
  // The typing before it is still on the stack.
  await ta.press('ControlOrMeta+z');
  await expect(ta).not.toHaveValue('make this bold now');
});

test('a disabled composer is edited by replaceRange without taking focus', async ({ page }) => {
  await mount(page, toolbarComposer('disabled'));
  await page.locator('#bold').evaluate((b: HTMLElement) => b.focus());
  const active = await page.evaluate(() => {
    (document.getElementById('ci') as any).replaceRange(0, 4, 'take');
    return document.activeElement?.localName;
  });
  expect(active).not.toBe('textarea');
  await expect(page.locator('#ci textarea')).toHaveValue('take this bold');
});

/** Mounts a composer, records every event that says the user edited it, and types `first ’★` into it. */
async function typedDraft(page: Page): Promise<ReturnType<Page['getByRole']>> {
  await mount(page, `
    <button id="other" type="button">Other</button>
    <void-compose-input id="ci" aria-label="Message">
      <void-compose-input-actions><void-button size="sm" type="submit">Send</void-button></void-compose-input-actions>
    </void-compose-input>`);
  const ta = page.getByRole('textbox', { name: 'Message' });
  await ta.click();
  await ta.pressSequentially('first ’★');
  await ta.press('Shift+Enter');
  await ta.pressSequentially('b');
  await expect(ta).toHaveValue('first ’★\nb');
  await page.evaluate(() => {
    const w = window as any;
    const el = document.getElementById('ci')!;
    w.__events = [];
    w.__children = [...el.children];
    for (const type of ['void-input', 'void-change', 'beforeinput', 'input', 'change']) {
      document.addEventListener(type, () => w.__events.push(type));
    }
    w.__moved = 0;
    new MutationObserver((records) => (w.__moved += records.length)).observe(el, { childList: true, subtree: true });
  });
  return ta;
}

const editState = (page: Page) =>
  page.evaluate(() => {
    const w = window as any;
    const el = document.getElementById('ci')!;
    const ta = el.querySelector('textarea')!;
    return {
      events: w.__events,
      caret: [ta.selectionStart, ta.selectionEnd],
      focused: document.activeElement === ta,
      moved: w.__moved,
      sameChildren: [...el.children].every((c, i) => c === w.__children[i]) && el.children.length === w.__children.length,
    };
  });

test('setting value and clear() while focused are one undo step each, and look like no user edit', async ({ page }) => {
  const ta = await typedDraft(page);
  const draft = 'draft ’ 🎉\nsecond\n';

  await page.evaluate((v) => ((document.getElementById('ci') as any).value = v), draft);
  await settle(page);
  await expect(ta).toHaveValue(draft);
  const quiet = { events: [], focused: true, moved: 0, sameChildren: true };
  expect(await editState(page)).toEqual({ ...quiet, caret: [draft.length, draft.length] });

  await page.evaluate(() => (document.getElementById('ci') as any).clear());
  await settle(page);
  await expect(ta).toHaveValue('');
  expect(await editState(page)).toEqual({ ...quiet, caret: [0, 0] });

  // Undo is the user's own edit: it brings each text back in one step, and the composer follows.
  await ta.press('ControlOrMeta+z');
  await expect(ta).toHaveValue(draft);
  await ta.press('ControlOrMeta+z');
  await expect(ta).toHaveValue('first ’★\nb');
  await settle(page);
  expect(await page.evaluate(() => (document.getElementById('ci') as any).value)).toBe('first ’★\nb');
  expect(await page.evaluate(() => (window as any).__events.filter((t: string) => t === 'void-input').length)).toBe(2);
});

test('leaving the field after its text was set from script fires no change', async ({ page }) => {
  const ta = await typedDraft(page);
  await page.evaluate(() => ((document.getElementById('ci') as any).value = 'from script'));
  await page.locator('#other').focus();
  await settle(page);
  expect((await editState(page)).events).toEqual([]);

  // The user's next edit is committed as usual.
  await ta.click();
  await ta.press('End');
  await ta.pressSequentially('!');
  await page.locator('#other').focus();
  await expect.poll(async () => (await editState(page)).events).toContain('void-change');
});

test('a value with CRLF line breaks is written once, not on every update', async ({ page }) => {
  const ta = await typedDraft(page);
  await page.evaluate(() => ((document.getElementById('ci') as any).value = 'a\r\nb'));
  await settle(page);
  await ta.press('ArrowLeft');
  await page.evaluate(() => ((document.getElementById('ci') as any).placeholder = 'Changed'));
  await settle(page);
  expect((await editState(page)).caret).toEqual([2, 2]);
  await ta.press('ControlOrMeta+z');
  await expect(ta).toHaveValue('first ’★\nb');
});

test('setting value or clearing without focus does not focus the field', async ({ page }) => {
  const ta = await typedDraft(page);
  await page.locator('#other').focus();
  await page.evaluate(() => ((window as any).__events = []));
  await page.evaluate(() => ((document.getElementById('ci') as any).value = 'elsewhere'));
  await expect(ta).toHaveValue('elsewhere');
  await page.evaluate(() => (document.getElementById('ci') as any).clear());
  await expect(ta).toHaveValue('');
  await expect(page.locator('#other')).toBeFocused();
  expect((await editState(page)).events).toEqual([]);
});

// ── A suggestion list long enough to scroll ──

const LONG_LIST = `
  <h1>Compose</h1>
  <void-button id="before">Before</void-button>
  <void-field label="Message">
    <void-compose-input id="ci" value="Ping @a">
      <void-compose-input-actions>
        <void-button id="send" variant="filled" size="sm" type="submit">Send</void-button>
      </void-compose-input-actions>
      <void-compose-input-suggestions>
        ${Array.from({ length: 10 }, (_, i) => `<void-option value="p${i + 1}">Person ${i + 1}</void-option>`).join('')}
      </void-compose-input-suggestions>
    </void-compose-input>
  </void-field>
  <void-button id="after">After</void-button>`;

/** Mounts the composer with its list open, scrolling, and (unless `focus` is false) the text focused. */
async function openLongList(page: Page, { focus = true } = {}) {
  await mount(page, LONG_LIST);
  const ta = page.getByRole('textbox', { name: 'Message' });
  const list = page.locator('void-compose-input-suggestions');
  if (focus) await ta.focus();
  await page.evaluate(() => { (document.getElementById('ci') as any).open = true; });
  await settle(page);
  await expect(list).toBeVisible();
  expect(await list.evaluate(el => el.scrollHeight - el.clientHeight), 'the list scrolls').toBeGreaterThan(20);
  return { ta, list };
}

/** Whether the option is inside the visible part of its list. */
const optionInView = (page: Page, value: string) => page.evaluate((v) => {
  const list = document.querySelector('void-compose-input-suggestions')!.getBoundingClientRect();
  const opt = document.querySelector(`void-option[value="${v}"]`)!.getBoundingClientRect();
  return opt.top >= list.top - 1 && opt.bottom <= list.bottom + 1;
}, value);

test('a scrolling suggestion list has no scrollable-region-focusable violation', async ({ page }) => {
  await openLongList(page);
  // axe 4.14.1, because 4.11.4 (the rest of the suite) reports the list whatever tabindex the options have.
  await page.addScriptTag({ path: require.resolve('axe-core-4.14/axe.min.js') });
  // This rule alone: Firefox's content process crashes in this version's label-title-only on this page.
  const result = await page.evaluate(async () => {
    const { violations, incomplete } = await (window as any).axe.run(document, { runOnly: ['scrollable-region-focusable'] });
    const tags = (rules: any[]) => rules.flatMap(rule => rule.nodes.map((n: any) => n.html.match(/^<([\w-]+)/)[1]));
    return { violations: tags(violations), incomplete: tags(incomplete) };
  });
  // "Needs review" shows that axe looked at the list: one it skipped would be in neither.
  expect(result).toEqual({ violations: [], incomplete: ['void-compose-input-suggestions'] });
});

test('arrow keys bring the last option of a scrolling suggestion list into view', async ({ page }) => {
  const { ta, list } = await openLongList(page);
  expect(await optionInView(page, 'p10')).toBe(false);
  for (let i = 0; i < 9; i++) await ta.press('ArrowDown');
  await expect(list.locator('void-option[value="p10"]')).toHaveAttribute('active', '');
  await expect.poll(() => optionInView(page, 'p10')).toBe(true);
  await expect(ta).toBeFocused();
});

for (const how of ['mouse', 'touch'] as const) {
  test.describe(`${how} press in a scrolling suggestion list`, () => {
    test.use({ hasTouch: how === 'touch' });

    test('never takes focus from the text', async ({ page }) => {
      const { ta, list } = await openLongList(page);
      await page.evaluate(() => {
        const w = window as any;
        w.__log = [];
        document.addEventListener('focusin', e => w.__log.push(`focus ${(e.target as Element).localName}`));
        document.querySelector('textarea')!.addEventListener('blur', () => w.__log.push('blur'));
        // Stay open after a choice, so that the whole press lands on the option.
        const ci = document.getElementById('ci') as any;
        ci.addEventListener('void-close', (e: Event) => e.preventDefault());
        ci.addEventListener('void-select', (e: any) => w.__log.push(`select ${e.detail.value}`));
      });
      const option = list.locator('void-option[value="p2"]');
      if (how === 'touch') await option.tap();
      else await option.click();
      await settle(page);
      expect(await page.evaluate(() => (window as any).__log)).toEqual(['select p2']);
      await expect(ta).toBeFocused();
    });
  });
}

/** What has focus after each of `times` presses of `key`: its id, else its tag. */
async function tabStops(page: Page, key: 'Tab' | 'Shift+Tab', times: number): Promise<string[]> {
  const stops: string[] = [];
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(key);
    await settle(page);
    stops.push(await page.evaluate(() => document.activeElement?.id || document.activeElement?.localName || ''));
  }
  return stops;
}

test('Tab and Shift+Tab never land on a scrolling suggestion list', async ({ page }) => {
  // The keyboard starts beside an open list, walks past it and back.
  await openLongList(page, { focus: false });
  await page.evaluate(() => document.getElementById('ci')!.addEventListener('void-close', e => e.preventDefault()));
  const isList = (stop: string) => stop.startsWith('void-compose-input-suggestions') || stop.startsWith('void-option');
  const seen: Record<string, string[]> = {};
  // From the text itself: Tab is unbound, so that it moves focus instead of choosing the highlighted option.
  await page.evaluate(() => { (document.getElementById('ci') as any).keys = { activate: ['Enter'] }; });
  await settle(page);
  for (const [from, key] of [['before', 'Tab'], ['after', 'Shift+Tab'], ['text', 'Tab'], ['text', 'Shift+Tab']] as const) {
    if (from === 'text') await page.getByRole('textbox', { name: 'Message' }).focus();
    else await page.locator(`#${from}`).focus();
    seen[`${key} from ${from}`] = await tabStops(page, key, 3);
    await expect(page.locator('void-compose-input-suggestions')).toBeVisible();
  }
  expect(Object.entries(seen).filter(([, stops]) => stops.some(isList))).toEqual([]);
});
