// SPDX-License-Identifier: MIT
//
// Form association in a real browser: every value-bearing control, inside
// and outside a <fieldset>, filled by real pointer and keyboard input, and
// the exact FormData the browser builds on submit.
import { test, expect, load, settle, type Page } from '../helpers/test';

type Entries = [string, string][];
// Only the data: a custom element cannot be a form's submitter, so e.submitter is null for void-button.
const submits = (page: Page) => page.evaluate(() => (window as any).submits.splice(0).map((s: any) => s.data) as Entries[]);
const formData = (page: Page) => page.evaluate(() => (window as any).formData() as Entries);

const DEFAULTS: Entries = [
  ['user[name]', ''],
  ['user[email]', ''],
  ['user[bio]', ''],
  ['volume', '50'],
  ['q', ''],
  ['seats', '2'],
  ['start', ''],
  ['pin', ''],
  ['color', '#ff0000'],
  ['view', 'list'],
  ['framework', ''],
  ['title', 'Untitled'],
  ['cal', '2026-11-10'],
];

/** Fills every control the way a user would and returns the date picked in the date-picker. */
async function fillEverything(page: Page): Promise<string> {
  await page.locator('#i-name input').click();
  await page.keyboard.type('Ada Lovelace');
  await page.locator('#i-email input').click();
  await page.keyboard.type('ada@example.com');
  await page.locator('#i-bio textarea').click();
  await page.keyboard.type('Line one');
  await page.locator('#i-country select').selectOption('au');
  await page.locator('#i-remember').click();
  await page.locator('#i-langs void-checkbox[value=en]').click();
  await page.locator('#i-langs void-checkbox[value=fr]').click();
  await page.locator('#i-plan void-radio[value=pro]').click();
  await page.locator('#i-vol input').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.locator('#i-search input').click();
  await page.keyboard.type('query');
  await page.locator('#i-news').click();
  await page.locator('#i-seats').getByRole('button', { name: 'Increase Seats' }).click();
  // The date-picker opens on the current month, so read back the day picked.
  await page.locator('#i-date input').click();
  const day = page.locator('#i-date [role=grid] button:not([disabled])').nth(9);
  const label = (await day.getAttribute('aria-label'))!;
  await day.click();
  const d = new Date(label.replace(/^\w+, /, ''));
  const picked = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await page.locator('#i-pin input').first().click();
  await page.keyboard.type('4321');
  await page.locator('#i-tags input').click();
  await page.keyboard.type('alpha');
  await page.keyboard.press('Enter');
  await page.keyboard.type('beta');
  await page.keyboard.press('Enter');
  await page.locator('#i-color input[type=text], #i-color input:not([type])').first().click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('#123456');
  await page.keyboard.press('Tab');
  await page.locator('#i-fmt void-toggle[value=bold]').click();
  await page.locator('#i-view void-segmented-control-item[value=grid]').click();
  await page.locator('#i-fw input').click();
  await page.locator('#i-fw').getByRole('option', { name: 'Vue' }).click();
  await page.locator('#i-skills .void-multiselect-trigger').click();
  await page.locator('#i-skills').getByRole('option', { name: 'JS' }).click();
  await page.locator('#i-skills').getByRole('option', { name: 'HTML' }).click();
  await page.locator('h1').click();
  await page.locator('#i-title .void-editable-preview').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Report');
  await page.keyboard.press('Enter');
  await page.locator('#i-file input[type=file]').setInputFiles({ name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
  await page.locator('#i-cal').getByRole('button', { name: 'Sunday, November 15, 2026' }).click();
  await settle(page);
  return picked;
}

const filled = (start: string): Entries => [
  ['user[name]', 'Ada Lovelace'],
  ['user[email]', 'ada@example.com'],
  ['user[bio]', 'Line one'],
  ['user[country]', 'au'],
  ['user[remember_me]', '1'],
  ['user[langs][]', 'en'],
  ['user[langs][]', 'fr'],
  ['user[plan]', 'pro'],
  ['volume', '60'],
  ['q', 'query'],
  ['newsletter', 'yes'],
  ['seats', '3'],
  ['start', start],
  ['pin', '4321'],
  ['tags', 'alpha'],
  ['tags', 'beta'],
  ['color', '#123456'],
  ['fmt', 'bold'],
  ['view', 'grid'],
  ['framework', 'vue'],
  ['skills', 'js'],
  ['skills', 'html'],
  ['title', 'Report'],
  ['doc', 'File(b.txt,2)'],
  ['cal', '2026-11-15'],
];

test.describe('form with every value-bearing control', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/form');
  });

  test('submits the defaults before any input', async ({ page }) => {
    await page.locator('#b-submit').click();
    expect(await submits(page)).toEqual([DEFAULTS]);
  });

  test('submits exactly what the user entered, by the submit button', async ({ page }) => {
    const start = await fillEverything(page);
    await page.locator('#b-submit').click();
    expect(await submits(page)).toEqual([filled(start)]);
  });

  test('a real GET submission carries the same values to the server', async ({ page }) => {
    const start = await fillEverything(page);
    await page.evaluate(() => ((window as any).letSubmit = true));
    await Promise.all([page.waitForURL(/\/echo\?/), page.locator('#b-submit').click()]);
    const echoed = JSON.parse((await page.locator('#echo').textContent())!) as Entries;
    // A GET submission sends a file's name only.
    expect(echoed).toEqual(filled(start).map(([k, v]) => [k, v.startsWith('File(') ? 'b.txt' : v]));
  });

  test('Enter in a text field submits the form (implicit submission)', async ({ page }) => {
    await page.locator('#i-name input').click();
    await page.keyboard.type('Grace');
    await page.keyboard.press('Enter');
    const sent = await submits(page);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual(DEFAULTS.map(([k, v]) => [k, k === 'user[name]' ? 'Grace' : v]));
  });

  test('Enter on the submit button submits once', async ({ page }) => {
    await page.locator('#b-submit').focus();
    await page.keyboard.press('Enter');
    expect(await submits(page)).toHaveLength(1);
  });

  test('the reset button restores every control to its initial value', async ({ page }) => {
    await fillEverything(page);
    await page.locator('#b-reset').click();
    await settle(page);
    expect(await formData(page)).toEqual(DEFAULTS);
    // And what the user sees follows.
    await expect(page.locator('#i-name input')).toHaveValue('');
    await expect(page.locator('#i-country select')).toHaveValue('');
    await expect(page.locator('#i-remember')).not.toHaveAttribute('checked', '');
    await expect(page.locator('#i-tags')).not.toContainText('alpha');
  });

  test('disabling the fieldset removes its controls from the submission', async ({ page }) => {
    await fillEverything(page);
    await page.evaluate(() => ((document.getElementById('fs') as HTMLFieldSetElement).disabled = true));
    await settle(page);
    const names = (await formData(page)).map(([k]) => k);
    for (const inside of ['newsletter', 'seats', 'start', 'pin', 'tags', 'color', 'fmt', 'view', 'framework', 'skills', 'title', 'doc']) {
      expect(names, `${inside} is inside the disabled fieldset`).not.toContain(inside);
    }
    expect(names).toEqual(['user[name]', 'user[email]', 'user[bio]', 'user[country]', 'user[remember_me]', 'user[langs][]', 'user[langs][]', 'user[plan]', 'volume', 'q', 'cal']);
  });

  test('nothing in a disabled fieldset can be reached with Tab', async ({ page }) => {
    await page.evaluate(() => ((document.getElementById('fs') as HTMLFieldSetElement).disabled = true));
    await settle(page);
    await page.locator('#i-search input').focus();
    const reached = new Set<string>();
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      const id = await page.evaluate(() => (document.activeElement?.closest('[id^=i-],[id^=b-]') as HTMLElement | null)?.id ?? '');
      if (id === 'i-cal') break;
      if (id !== 'i-search') reached.add(id);
    }
    expect([...reached]).toEqual([]);
  });

  test('a control in the disabled fieldset ignores pointer input', async ({ page }) => {
    await page.evaluate(() => ((document.getElementById('fs') as HTMLFieldSetElement).disabled = true));
    await settle(page);
    await page.locator('#i-news').click({ force: true });
    await page.locator('#i-view void-segmented-control-item[value=grid]').click({ force: true });
    await page.locator('#i-fmt void-toggle[value=bold]').click({ force: true });
    expect(await page.evaluate(() => [(document.getElementById('i-news') as any).checked, (document.getElementById('i-view') as any).value, (document.getElementById('i-fmt') as any).value])).toEqual([false, 'list', '']);
  });
});

test.describe('auto-submit on void-change', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/form');
    await page.evaluate(() => document.getElementById('f')!.addEventListener('void-change', (e) => (e.currentTarget as HTMLFormElement).requestSubmit()));
  });

  // Each row: a user action, the field name, and the value the submission must carry.
  const cases: [string, (p: Page) => Promise<void>, string, string][] = [
    ['input', async (p) => { await p.locator('#i-name input').click(); await p.keyboard.type('Z'); await p.keyboard.press('Tab'); }, 'user[name]', 'Z'],
    ['select', (p) => p.locator('#i-country select').selectOption('fj').then(() => {}), 'user[country]', 'fj'],
    ['checkbox', (p) => p.locator('#i-remember').click(), 'user[remember_me]', '1'],
    ['checkbox-group', (p) => p.locator('#i-langs void-checkbox[value=mi]').click(), 'user[langs][]', 'mi'],
    ['radio-group', (p) => p.locator('#i-plan void-radio[value=team]').click(), 'user[plan]', 'team'],
    ['slider', async (p) => { await p.locator('#i-vol input').focus(); await p.keyboard.press('ArrowRight'); }, 'volume', '55'],
    ['switch', (p) => p.locator('#i-news').click(), 'newsletter', 'yes'],
    ['number-input', (p) => p.locator('#i-seats').getByRole('button', { name: 'Increase Seats' }).click(), 'seats', '3'],
    ['tags-input', async (p) => { await p.locator('#i-tags input').click(); await p.keyboard.type('t1'); await p.keyboard.press('Enter'); }, 'tags', 't1'],
    ['toggle-group', (p) => p.locator('#i-fmt void-toggle[value=italic]').click(), 'fmt', 'italic'],
    ['segmented-control', (p) => p.locator('#i-view void-segmented-control-item[value=grid]').click(), 'view', 'grid'],
    ['combobox', async (p) => { await p.locator('#i-fw input').click(); await p.locator('#i-fw').getByRole('option', { name: 'Lit' }).click(); }, 'framework', 'lit'],
    ['multiselect', async (p) => { await p.locator('#i-skills .void-multiselect-trigger').click(); await p.locator('#i-skills').getByRole('option', { name: 'CSS' }).click(); }, 'skills', 'css'],
    ['calendar', (p) => p.locator('#i-cal').getByRole('button', { name: 'Wednesday, November 18, 2026' }).click(), 'cal', '2026-11-18'],
    ['file-upload', (p) => p.locator('#i-file input[type=file]').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('abc') }), 'doc', 'File(a.txt,3)'],
    ['color-picker', async (p) => { await p.locator('#i-color input[type=text], #i-color input:not([type])').first().click(); await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.type('#00ff00'); await p.keyboard.press('Tab'); }, 'color', '#00ff00'],
    ['pin-input', async (p) => { await p.locator('#i-pin input').first().click(); await p.keyboard.type('1234'); await p.keyboard.press('Tab'); }, 'pin', '1234'],
  ];

  for (const [name, act, field, value] of cases) {
    test(`${name}: the submission triggered by void-change carries the new value`, async ({ page }) => {
      await act(page);
      await settle(page);
      const sent = await submits(page);
      expect(sent.length, 'at least one submission').toBeGreaterThan(0);
      expect(sent.at(-1)!.filter(([k]) => k === field).map(([, v]) => v)).toContain(value);
    });
  }
});

// Each control built twice, once directly in the form and once in a fieldset,
// given a value by property and submitted in the same task.
const CONTROLS: { tag: string; html: string; set: string; expect: Entries }[] = [
  { tag: 'void-input', html: '<void-input name="f"></void-input>', set: 'el.value = "x"', expect: [['f', 'x']] },
  { tag: 'void-textarea', html: '<void-textarea name="f"></void-textarea>', set: 'el.value = "x"', expect: [['f', 'x']] },
  { tag: 'void-select', html: '<void-select><select name="f"><option value="a">A</option><option value="b">B</option></select></void-select>', set: 'el.value = "b"', expect: [['f', 'b']] },
  { tag: 'void-checkbox', html: '<void-checkbox name="f" value="on1">C</void-checkbox>', set: 'el.checked = true', expect: [['f', 'on1']] },
  { tag: 'void-switch', html: '<void-switch name="f" value="on1">S</void-switch>', set: 'el.checked = true', expect: [['f', 'on1']] },
  { tag: 'void-checkbox-group', html: '<void-checkbox-group name="f" label="G"><void-checkbox value="a">A</void-checkbox><void-checkbox value="b">B</void-checkbox></void-checkbox-group>', set: 'el.value = ["b"]', expect: [['f', 'b']] },
  { tag: 'void-radio-group', html: '<void-radio-group name="f" label="R"><void-radio value="a">A</void-radio><void-radio value="b">B</void-radio></void-radio-group>', set: 'el.value = "b"', expect: [['f', 'b']] },
  { tag: 'void-slider', html: '<void-slider name="f" min="0" max="10" value="1"></void-slider>', set: 'el.value = 7', expect: [['f', '7']] },
  { tag: 'void-number-input', html: '<void-number-input name="f" value="1"></void-number-input>', set: 'el.value = 7', expect: [['f', '7']] },
  { tag: 'void-time-picker', html: '<void-time-picker name="f"></void-time-picker>', set: 'el.value = "20:45"', expect: [['f', '20:45']] },
  { tag: 'void-date-picker', html: '<void-date-picker name="f"></void-date-picker>', set: 'el.value = "2026-01-02"', expect: [['f', '2026-01-02']] },
  { tag: 'void-calendar', html: '<void-calendar name="f"></void-calendar>', set: 'el.value = "2026-01-02"', expect: [['f', '2026-01-02']] },
  { tag: 'void-pin-input', html: '<void-pin-input name="f" length="4"></void-pin-input>', set: 'el.value = "9876"', expect: [['f', '9876']] },
  { tag: 'void-tags-input', html: '<void-tags-input name="f"></void-tags-input>', set: 'el.value = ["a", "b"]', expect: [['f', 'a'], ['f', 'b']] },
  { tag: 'void-color-picker', html: '<void-color-picker name="f" value="#000000"></void-color-picker>', set: 'el.value = "#abcdef"', expect: [['f', '#abcdef']] },
  { tag: 'void-toggle-group', html: '<void-toggle-group name="f" multiple aria-label="T"><void-toggle value="a">A</void-toggle><void-toggle value="b">B</void-toggle></void-toggle-group>', set: 'el.value = "a,b"', expect: [['f', 'a'], ['f', 'b']] },
  { tag: 'void-segmented-control', html: '<void-segmented-control name="f" value="a" aria-label="S"><void-segmented-control-item value="a">A</void-segmented-control-item><void-segmented-control-item value="b">B</void-segmented-control-item></void-segmented-control>', set: 'el.value = "b"', expect: [['f', 'b']] },
  { tag: 'void-combobox', html: '<void-combobox name="f"><void-combobox-content><void-option value="a">A</void-option><void-option value="b">B</void-option></void-combobox-content></void-combobox>', set: 'el.value = "b"', expect: [['f', 'b']] },
  { tag: 'void-multiselect', html: '<void-multiselect name="f"><void-multiselect-content><void-option value="a">A</void-option><void-option value="b">B</void-option></void-multiselect-content></void-multiselect>', set: 'el.value = ["a", "b"]', expect: [['f', 'a'], ['f', 'b']] },
  { tag: 'void-editable', html: '<void-editable name="f" value="a"></void-editable>', set: 'el.value = "b"', expect: [['f', 'b']] },
  { tag: 'void-action-input', html: '<void-action-input name="f" action-label="Go"></void-action-input>', set: 'el.value = "x"', expect: [['f', 'x']] },
];

test.describe('same-tick requestSubmit() after setting a value', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/blank');
  });

  for (const c of CONTROLS) {
    for (const inFieldset of [false, true]) {
      test(`${c.tag}${inFieldset ? ' in a fieldset' : ''}`, async ({ page }) => {
        const result = await page.evaluate(
          async ({ html, set, inFieldset }) => {
            const form = document.createElement('form');
            form.innerHTML = inFieldset ? `<fieldset>${html}</fieldset>` : html;
            document.body.append(form);
            await (window as any).__settle(form);
            const el = form.querySelector('[name=f]') as any;
            let data: [string, string][] | null = null;
            form.addEventListener('submit', (e) => {
              e.preventDefault();
              data = [...new FormData(form)].map(([k, v]) => [k, String(v)]);
            });
            new Function('el', set)(el);
            form.requestSubmit();
            return data;
          },
          { html: c.html, set: c.set, inFieldset },
        );
        expect(result).toEqual(c.expect);
      });
    }
  }
});

test.describe('required controls block submission until filled', () => {
  test.beforeEach(async ({ page }) => {
    await load(page, '/blank');
  });

  // Controls that always hold a value (slider, colour, segmented, editable, calendar) cannot be empty.
  const REQUIRED = [
    ...CONTROLS.filter((c) => !['void-slider', 'void-color-picker', 'void-segmented-control', 'void-editable', 'void-calendar'].includes(c.tag)).map((c) =>
      // A select without a placeholder selects its first option, which is valid, as a native select does.
      c.tag === 'void-select' ? { ...c, html: c.html.replace('<select name="f">', '<select name="f"><option value="" disabled selected hidden>Pick</option>') }
        // A number-input without a value is empty.
        : c.tag === 'void-number-input' ? { ...c, html: '<void-number-input name="f"></void-number-input>' }
          : c,
    ),
    {
      tag: 'void-file-upload',
      html: '<void-file-upload name="f"></void-file-upload>',
      set: 'const dt = new DataTransfer(); dt.items.add(new File(["abc"], "a.txt", { type: "text/plain" })); const i = el.querySelector("input[type=file]"); i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true }))',
      expect: [],
    },
  ];

  for (const c of REQUIRED) {
    test(`${c.tag}`, async ({ page, pageErrors }) => {
      const r = await page.evaluate(
        async ({ html, set }) => {
          const form = document.createElement('form');
          form.innerHTML = html.replace(' name="f"', ' name="f" required') + '<button id="go">Go</button>';
          document.body.append(form);
          await (window as any).__settle(form);
          const el = form.querySelector('[name=f]') as any;
          let submitted = 0;
          const invalid: boolean[] = [];
          form.addEventListener('submit', (e) => { e.preventDefault(); submitted++; });
          form.addEventListener('invalid', (e) => invalid.push(el.contains(e.target as Node)), true);
          const isInvalid = () => el.matches(':invalid') || !!el.querySelector(':invalid');
          const empty = { formValid: form.checkValidity(), controlInvalid: isInvalid() };
          invalid.length = 0;
          form.querySelector<HTMLButtonElement>('#go')!.click();
          const blocked = { submitted, invalidEventOnControl: invalid.length > 0 && invalid.every(Boolean), focusMovedToControl: el.contains(document.activeElement) };
          new Function('el', set)(el);
          await (window as any).__settle(form);
          form.querySelector<HTMLButtonElement>('#go')!.click();
          return { empty, blocked, filled: { formValid: form.checkValidity(), controlInvalid: isInvalid(), submitted } };
        },
        { html: c.html, set: c.set },
      );
      expect(r.empty).toEqual({ formValid: false, controlInvalid: true });
      expect(r.blocked).toEqual({ submitted: 0, invalidEventOnControl: true, focusMovedToControl: true });
      expect(r.filled).toEqual({ formValid: true, controlInvalid: false, submitted: 1 });
      // The browser logs when it cannot focus an invalid control to show its message.
      expect(pageErrors).toEqual([]);
    });
  }
});

test.describe("the browser's own validation is exposed as aria-invalid", () => {
  const mount = async (page: Page, html: string) => {
    await load(page, '/blank');
    await page.evaluate((html) => {
      document.getElementById('root')!.innerHTML = `<form>${html}<button id="go">Save</button><button id="reset" type="reset">Reset</button></form>`;
      document.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault());
    }, html);
    await settle(page);
  };
  const box = (page: Page) => page.locator('#c input, #c textarea').first();
  const invalid = (page: Page) => expect(box(page)).toHaveAttribute('aria-invalid', 'true');
  const valid = (page: Page) => expect(box(page)).not.toHaveAttribute('aria-invalid', 'true');

  for (const [tag, html] of [
    ['void-input', '<void-input id="c" name="c" aria-label="C" required></void-input>'],
    ['void-textarea', '<void-textarea id="c" name="c" aria-label="C" required></void-textarea>'],
    ['void-action-input', '<void-action-input id="c" name="c" aria-label="C" required></void-action-input>'],
    ['void-compose-input', '<void-compose-input id="c" name="c" aria-label="C" required></void-compose-input>'],
  ] as const) {
    test(`${tag}: untouched, tabbed through, emptied, corrected, reset, blocked submit`, async ({ page }) => {
      await mount(page, html);
      await valid(page);
      await box(page).focus();
      await box(page).blur();
      await settle(page);
      await valid(page);

      await box(page).focus();
      await page.keyboard.type('a');
      await page.keyboard.press('Backspace');
      await settle(page);
      await valid(page); // not while the first edit is still going on
      await box(page).blur();
      await invalid(page);
      await box(page).focus();
      await page.keyboard.type('a');
      await valid(page);
      await page.keyboard.press('Backspace');
      await invalid(page);

      await page.locator('#reset').click();
      await valid(page);
      await page.locator('#go').click();
      await invalid(page);
    });
  }

  test('a number field with text the browser cannot read, whose value stays empty', async ({ page }) => {
    await mount(page, '<void-input id="c" name="c" type="number" aria-label="C"></void-input>');
    await box(page).focus();
    await page.keyboard.type('1e');
    await box(page).blur();
    await invalid(page);
    await box(page).focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await valid(page);
  });

  test('a cancelled reset leaves the state alone', async ({ page }) => {
    await mount(page, '<void-input id="c" name="c" aria-label="C" required></void-input>');
    await page.locator('#go').click();
    await invalid(page);
    await page.evaluate(() => document.querySelector('form')!.addEventListener('reset', (e) => e.preventDefault()));
    await page.locator('#reset').click();
    await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
    await settle(page);
    await invalid(page);
  });

  test('disabling a control or lifting the rule clears it', async ({ page }) => {
    await mount(page, '<void-input id="c" name="c" aria-label="C" required></void-input>');
    await page.locator('#go').click();
    await invalid(page);
    await page.evaluate(() => ((document.getElementById('c') as any).disabled = true));
    await valid(page);
    await page.evaluate(() => ((document.getElementById('c') as any).disabled = false));
    await invalid(page);
    await page.evaluate(() => ((document.getElementById('c') as any).required = false));
    await valid(page);
  });

  test('the error of a void-field and the browser each keep their own say', async ({ page }) => {
    await mount(page, '<void-field id="f" label="C"><void-input id="c" name="c" type="email" required></void-input></void-field>');
    const setError = async (error: string) => {
      await page.evaluate((error) => ((document.getElementById('f') as any).error = error), error);
      await settle(page);
    };
    await setError('Taken');
    // Turns invalid for the browser while the field shows its error: still invalid once that goes.
    await page.locator('#go').click();
    await setError('');
    await invalid(page);
    // Turns valid for the browser meanwhile: the field's error keeps it marked, and nothing is left behind.
    await setError('Taken');
    await box(page).fill('ada@example.com');
    await settle(page);
    await invalid(page);
    await setError('');
    await valid(page);
  });

  test('a required composer emptied by sending is not invalid', async ({ page }) => {
    await mount(page, '<void-compose-input id="c" name="c" aria-label="C" required></void-compose-input>');
    await page.evaluate(() => {
      const c = document.getElementById('c') as any;
      c.addEventListener('void-submit', (e: Event) => { e.preventDefault(); c.clear(); });
    });
    await box(page).focus();
    await page.keyboard.type('hello');
    await page.keyboard.press('Enter');
    await expect(box(page)).toHaveValue('');
    await box(page).blur();
    await settle(page);
    await valid(page);
  });
});

test.describe('a blocked submit is exposed on checkboxes, radio groups, selects, number inputs and pickers', () => {
  const mount = async (page: Page, html: string) => {
    await load(page, '/blank');
    await page.evaluate((html) => {
      // The space keeps the buttons clear of Firefox's validation popup, which stays up and takes their clicks.
      document.getElementById('root')!.innerHTML = `<form>${html}<div style="height: 300px"></div><button id="go">Save</button><button id="reset" type="reset">Reset</button></form>`;
      document.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault());
    }, html);
    await settle(page);
  };
  /** Runs `code` with `el` (the component, `#c`) and settles. */
  const run = async (page: Page, code: string) => {
    await page.evaluate((code) => new Function('el', code)(document.getElementById('c')), code);
    await settle(page);
  };
  const submit = (page: Page) => page.locator('#go').click();
  const invalid = (page: Page, sel: string) => expect(page.locator(sel)).toHaveAttribute('aria-invalid', 'true');
  const unmarked = (page: Page, sel: string) => expect(page.locator(sel)).not.toHaveAttribute('aria-invalid');

  const OPTIONS = '<option value="">None</option><option value="a">A</option><option value="b">B</option>';
  const CASES = [
    {
      tag: 'void-checkbox', on: '#c', focus: '#c',
      html: '<void-checkbox id="c" name="c" required>Terms</void-checkbox>',
      choose: (page: Page) => page.locator('#c').click(),
    },
    {
      tag: 'void-radio-group', on: '#c', focus: '#c void-radio >> nth=0',
      html: '<void-radio-group id="c" name="c" label="C" required><void-radio value="a">A</void-radio><void-radio value="b">B</void-radio></void-radio-group>',
      choose: (page: Page) => page.locator('#c void-radio').nth(1).click(),
    },
    {
      tag: 'void-select', on: '#c select', focus: '#c select',
      html: `<void-select id="c" aria-label="C"><select name="c" required>${OPTIONS}</select></void-select>`,
      choose: (page: Page) => page.locator('#c select').selectOption('a'),
    },
    {
      tag: 'void-number-input', on: '#c input', focus: '#c input',
      html: '<void-number-input id="c" name="c" aria-label="C" required></void-number-input>',
      // Committed with the change event, as when the user leaves the field.
      choose: async (page: Page) => { await page.locator('#c input').fill('4'); await page.locator('#c input').blur(); },
    },
    {
      tag: 'void-combobox', on: '#c input', focus: '#c input',
      html: '<void-combobox id="c" name="c" aria-label="C" required><void-combobox-content><void-option value="a">A</void-option></void-combobox-content></void-combobox>',
      choose: async (page: Page) => { await page.locator('#c input').fill('A'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); },
    },
    {
      tag: 'void-multiselect', on: '#c .void-multiselect-trigger', focus: '#c .void-multiselect-trigger',
      html: '<void-multiselect id="c" name="c" aria-label="C" required><void-multiselect-content><void-option value="a">A</void-option></void-multiselect-content></void-multiselect>',
      choose: async (page: Page) => { await page.locator('#c .void-multiselect-trigger').focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); },
    },
    {
      tag: 'void-date-picker', on: '#c .void-date-picker-input', focus: '#c .void-date-picker-input',
      html: '<void-date-picker id="c" name="c" aria-label="C" required></void-date-picker>',
      choose: async (page: Page) => { await page.locator('#c .void-date-picker-input').fill('11/03/2026'); await page.keyboard.press('Enter'); },
    },
  ];

  // Firefox's message stays up after the submit. It hangs below the control, so that a click on
  // any part of the control still answers it.
  for (const size of ['sm', 'md', 'lg']) {
    for (const [tag, html] of [
      ['void-checkbox', `<void-checkbox id="c" name="c" size="${size}" required>Terms</void-checkbox>`],
      ['void-radio', `<void-radio-group name="c" label="C" required><void-radio id="c" value="a" size="${size}">Terms</void-radio></void-radio-group>`],
    ]) {
      test(`${tag} ${size}: the browser's message does not cover the control`, async ({ page }) => {
        await mount(page, html);
        await submit(page);
        await expect(page.locator('#c')).toBeFocused();
        const { height } = (await page.locator('#c').boundingBox())!;
        // The lower edge of the label, clear of the start edge the message hangs from.
        await page.locator('#c').click({ position: { x: 40, y: height - 2 } });
        await expect(page.locator('#c')).toHaveAttribute('checked', '');
      });
    }
  }

  for (const c of CASES) {
    test(`${c.tag}: untouched, tabbed through, blocked, corrected, reset`, async ({ page }) => {
      await mount(page, c.html);
      await unmarked(page, c.on);
      await page.locator(c.focus).focus();
      await page.keyboard.press('Tab');
      await settle(page);
      await unmarked(page, c.on);

      await submit(page);
      await invalid(page, c.on);
      await c.choose(page);
      await unmarked(page, c.on);

      await page.locator('#reset').click();
      await settle(page);
      await unmarked(page, c.on);
      await submit(page);
      await invalid(page, c.on);
      await page.locator('#reset').click();
      await unmarked(page, c.on);
      // Starting over: tabbing through does not mark it again.
      await page.locator(c.focus).focus();
      await page.keyboard.press('Tab');
      await settle(page);
      await unmarked(page, c.on);
    });

    test(`${c.tag}: the state is gone when void-change fires`, async ({ page }) => {
      await mount(page, c.html);
      await submit(page);
      await invalid(page, c.on);
      await run(page, `document.addEventListener('void-change', () => {
        window.seen = (el.querySelector('select, [role=spinbutton], [role=combobox]') ?? el).getAttribute('aria-invalid');
      })`);
      await c.choose(page);
      expect(await page.evaluate(() => (window as any).seen)).toBeNull();
    });

    test(`${c.tag}: disabled, in a disabled fieldset, no longer required`, async ({ page }) => {
      await mount(page, `<fieldset id="set">${c.html}</fieldset>`);
      await submit(page);
      await invalid(page, c.on);
      await run(page, '(el.querySelector("select") ?? el).disabled = true');
      await unmarked(page, c.on);
      await run(page, '(el.querySelector("select") ?? el).disabled = false');
      await invalid(page, c.on);
      await run(page, 'document.getElementById("set").disabled = true');
      await unmarked(page, c.on);
      await run(page, 'document.getElementById("set").disabled = false');
      await invalid(page, c.on);
      await run(page, '(el.querySelector("select") ?? el).required = false');
      await unmarked(page, c.on);
    });

    test(`${c.tag}: the error of a void-field wins while it is shown`, async ({ page }) => {
      await mount(page, `<void-field id="f" label="C">${c.html}</void-field>`);
      const setError = (error: string) => run(page, `document.getElementById('f').error = ${JSON.stringify(error)}`);
      await setError('Taken');
      await invalid(page, c.on);
      // Turns invalid for the browser meanwhile: still invalid once the error goes.
      await submit(page);
      await setError('');
      await invalid(page, c.on);
      // Turns valid meanwhile: the error keeps it marked, and nothing is left behind.
      await setError('Taken');
      await c.choose(page);
      await settle(page);
      await invalid(page, c.on);
      await setError('');
      await unmarked(page, c.on);
      expect(await page.locator(c.on).evaluate((el) => el.getAttributeNames().filter((n) => /^data-void-.*invalid$/.test(n)))).toEqual([]);
    });

    test(`${c.tag}: an aria-invalid somebody else wrote stays`, async ({ page }) => {
      await mount(page, c.html);
      const write = (value: string | null) =>
        run(page, `const t = el.querySelector('select, [role=spinbutton], [role=combobox]') ?? el; ${value === null ? "t.removeAttribute('aria-invalid')" : `t.setAttribute('aria-invalid', '${value}')`}`);
      // Written before the check: not overwritten, and not taken away with a valid choice.
      await write('false');
      await submit(page);
      await settle(page);
      await expect(page.locator(c.on)).toHaveAttribute('aria-invalid', 'false');
      // Taken back while the choice is still missing: the browser's verdict shows.
      await write(null);
      await invalid(page, c.on);
      // Written over ours with the same value (a server-side error).
      await write('true');
      await c.choose(page);
      await settle(page);
      await invalid(page, c.on);
    });
  }

  test('the group carries the state, not its radios', async ({ page }) => {
    await mount(page, CASES[1]!.html);
    await submit(page);
    await invalid(page, '#c');
    await expect(page.locator('#c void-radio[aria-invalid]')).toHaveCount(0);
    // Chosen in code, and the chosen radio removed again.
    await run(page, 'el.value = "a"');
    await unmarked(page, '#c');
    await run(page, 'el.querySelector("void-radio").remove()');
    await invalid(page, '#c');
  });

  test('a required checkbox group marks the box the browser stops at, until any box is checked', async ({ page }) => {
    await mount(page, '<void-checkbox-group id="c" name="c" label="C" required><void-checkbox value="a">A</void-checkbox><void-checkbox value="b">B</void-checkbox></void-checkbox-group>');
    await expect(page.locator('#root [aria-invalid]')).toHaveCount(0);
    await submit(page);
    await invalid(page, '#c void-checkbox >> nth=0');
    await expect(page.locator('#root [aria-invalid]')).toHaveCount(1);
    await page.locator('#c void-checkbox').nth(1).click();
    await expect(page.locator('#root [aria-invalid]')).toHaveCount(0);
  });

  test('a required number input is marked on its spinbutton, and follows the typed text', async ({ page }) => {
    await mount(page, CASES[3]!.html);
    const field = page.getByRole('spinbutton', { name: 'C' });
    await submit(page);
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#root [aria-invalid]')).toHaveCount(1);
    // Before the value is committed.
    await field.focus();
    await page.keyboard.type('x');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('4');
    await expect(field).not.toHaveAttribute('aria-invalid');
    await page.keyboard.press('Backspace');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await page.getByRole('button', { name: 'Increase C' }).click();
    await expect(field).not.toHaveAttribute('aria-invalid');
    await run(page, 'el.value = null');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
  });

  test('a required number input is marked when the user empties it and leaves', async ({ page }) => {
    await mount(page, CASES[3]!.html.replace('required', 'required value="4"'));
    await page.locator('#c input').fill('');
    await unmarked(page, '#c input');
    await page.locator('#c input').blur();
    await invalid(page, '#c input');
  });

  test('a number input rebuilt or stripped by a morph is marked again', async ({ page }) => {
    await mount(page, CASES[3]!.html);
    await submit(page);
    await invalid(page, '#c input');
    await run(page, `const i = el.querySelector('input'); i.removeAttribute('aria-invalid'); i.removeAttribute('data-void-invalid');`);
    await invalid(page, '#c input');
    // A morph without the pre-morph hook drops what the component rendered; it renders a new field.
    await run(page, 'el.replaceChildren(); el.requestUpdate()');
    await invalid(page, '#c input');
    await page.locator('#c input').fill('4');
    await unmarked(page, '#c input');
  });

  test("a select's own error gives the author's aria-invalid back", async ({ page }) => {
    await mount(page, `<void-select id="c" aria-label="C" error="Taken"><select name="c" aria-invalid="false">${OPTIONS}</select></void-select>`);
    await invalid(page, '#c select');
    await run(page, 'el.error = ""');
    await expect(page.locator('#c select')).toHaveAttribute('aria-invalid', 'false');
  });

  test('a cancelled reset leaves the state alone', async ({ page }) => {
    await mount(page, CASES.map((c) => c.html.replace('id="c"', `id="${c.tag}"`).replace('name="c"', `name="${c.tag}"`)).join(''));
    await submit(page);
    await expect(page.locator('#root [aria-invalid="true"]')).toHaveCount(CASES.length);
    await page.evaluate(() => document.querySelector('form')!.addEventListener('reset', (e) => e.preventDefault()));
    await page.locator('#reset').click();
    await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
    await settle(page);
    await expect(page.locator('#root [aria-invalid="true"]')).toHaveCount(CASES.length);
  });

  test('a morph to the server markup keeps the state, and an aria-invalid the server sends is its own', async ({ page }) => {
    await mount(page, CASES[2]!.html);
    await submit(page);
    await invalid(page, '#c select');
    // What a morph library does: attributes the server did not send go, the ones it sent stay.
    const morph = (attrs: string[]) => run(page, `const s = el.querySelector('select');
      const next = document.createElement('div'); next.innerHTML = el.outerHTML;
      for (const n of ['aria-invalid', 'data-void-invalid']) if (!${JSON.stringify(attrs)}.includes(n)) next.querySelector('select').removeAttribute(n);
      el.voidBeforeMorph(next.firstElementChild);
      for (const n of ['aria-invalid', 'data-void-invalid']) if (!${JSON.stringify(attrs)}.includes(n)) s.removeAttribute(n);`);
    await morph([]);
    await invalid(page, '#c select');
    await morph(['aria-invalid']);
    await page.locator('#c select').selectOption('a');
    await settle(page);
    await invalid(page, '#c select');
  });
});
