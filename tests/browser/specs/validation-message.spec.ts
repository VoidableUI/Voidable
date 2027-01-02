// SPDX-License-Identifier: MIT
//
// A void-field shows the browser's own message below a control the browser finds invalid: after a blocked submit
// or an edit, never on a fresh form, and no longer once it is right. The words differ between engines, so they
// are compared with `validationMessage`.
import { test, expect, load, settle, type Page } from '../helpers/test';

const OPTION = '<void-option value="a">Alpha</void-option>';
/** Each required control, and how a script gives it a valid value. */
const CONTROLS: Record<string, string> = {
  'void-input': '<void-input required></void-input>',
  'void-textarea': '<void-textarea required></void-textarea>',
  'void-select': '<void-select><select required><option value="">Choose</option><option value="a">A</option></select></void-select>',
  'void-number-input': '<void-number-input required></void-number-input>',
  'void-action-input': '<void-action-input required></void-action-input>',
  'void-compose-input': '<void-compose-input required></void-compose-input>',
  'void-combobox': `<void-combobox required><void-combobox-content>${OPTION}</void-combobox-content></void-combobox>`,
  'void-multiselect': `<void-multiselect required><void-multiselect-content>${OPTION}</void-multiselect-content></void-multiselect>`,
  'void-date-picker': '<void-date-picker required></void-date-picker>',
  'void-checkbox': '<void-checkbox required>Agree</void-checkbox>',
  'void-checkbox-group': '<void-checkbox-group required><void-checkbox value="a">A</void-checkbox><void-checkbox value="b">B</void-checkbox></void-checkbox-group>',
  'void-radio-group': '<void-radio-group required name="r"><void-radio value="a">A</void-radio><void-radio value="b">B</void-radio></void-radio-group>',
};

const mount = async (page: Page, fields: string, attrs = '') => {
  await load(page, '/blank');
  await page.evaluate(([fields, attrs]) => {
    document.getElementById('root')!.innerHTML = `<form ${attrs}>${fields}<void-button type="submit" variant="filled" id="go">Save</void-button></form>`;
    const form = document.querySelector('form')!;
    form.addEventListener('submit', (e) => { e.preventDefault(); form.dataset.sent = String(Number(form.dataset.sent ?? 0) + 1); });
    // What a live region is given to say.
    (window as any).__said = [];
    new MutationObserver((records) => {
      for (const r of records) {
        const live = (r.target as Element).closest?.('[aria-live]');
        if (live && r.addedNodes.length && live.textContent) (window as any).__said.push(live.textContent);
      }
    }).observe(form, { childList: true, subtree: true });
  }, [fields, attrs] as const);
  await settle(page);
};
const email = (id: string, value = '') =>
  `<void-field id="${id}" label="${id}"><void-input name="${id}" type="email" required value="${value}"></void-input></void-field>`;
const message = (page: Page, id: string) => page.locator(`#${id} .void-field-error`);
const native = (page: Page, id: string) => page.locator(`#${id} input`).evaluate((el) => (el as HTMLInputElement).validationMessage);
const said = (page: Page) => page.evaluate(() => (window as any).__said.splice(0) as string[]);
const submit = async (page: Page) => {
  await page.evaluate(() => document.querySelector('form')!.requestSubmit());
  await settle(page);
};

for (const [tag, control] of Object.entries(CONTROLS)) {
  test(`${tag}: the message comes with a blocked submit and describes the control`, async ({ page }) => {
    await mount(page, `<void-field id="f" label="F">${control}<void-field-helper>Help</void-field-helper></void-field>`);
    await page.locator('#f').evaluate((f) => (f.querySelector('input:not([type=hidden]):not([aria-hidden=true]), select, textarea, [role=combobox], [tabindex="0"]') as HTMLElement).focus());
    await page.locator('#go button, #go').first().focus();
    await settle(page);
    await expect(message(page, 'f')).toHaveCount(0);

    await submit(page);
    await expect(message(page, 'f')).toHaveCount(1);
    const { text, expected, described } = await page.locator('#f').evaluate((f, tag) => {
      const host = f.querySelector(tag)! as any;
      const wrong = [host, ...f.querySelectorAll('input, select, textarea')].find((c: any) => c.validationMessage) as any;
      const error = f.querySelector('.void-field-error')!;
      return { text: error.textContent, expected: wrong.validationMessage, described: f.querySelectorAll(`[aria-describedby~="${error.id}"]`).length };
    }, tag);
    expect(text).toBe(expected);
    expect(text).not.toBe('');
    expect(described).toBe(1);
    // The helper stays: it can say what the browser does not, such as which format a pattern wants.
    const order = await page.locator('#f').evaluate((f) => {
      const top = (s: string) => f.querySelector(s)!.getBoundingClientRect().top;
      return [top('.void-field-control'), top('.void-field-error'), top('void-field-helper')];
    });
    expect(order).toEqual([...order].sort((a, b) => a - b));
    await expect(page.locator('#f void-field-helper')).toBeVisible();

    await page.evaluate(() => document.querySelector('form')!.reset());
    await settle(page);
    await expect(message(page, 'f')).toHaveCount(0);
    await expect(page.locator('#f [aria-invalid=true]')).toHaveCount(0);
  });
}

test('the message follows the value while the user types, and goes as soon as it is right', async ({ page }) => {
  await mount(page, email('a'));
  await submit(page);
  const empty = await native(page, 'a');
  await expect(message(page, 'a')).toHaveText(empty);
  await page.locator('#a input').pressSequentially('me');
  const noAt = await native(page, 'a');
  expect(noAt).not.toBe(empty);
  await expect(message(page, 'a')).toHaveText(noAt);
  await page.locator('#a input').pressSequentially('@example.com');
  await expect(message(page, 'a')).toHaveCount(0);
});

test('after an edit the message waits until the user leaves, and is announced once', async ({ page }) => {
  await mount(page, email('a') + email('b'));
  await page.locator('#a input').pressSequentially('me');
  await settle(page);
  await expect(message(page, 'a')).toHaveCount(0);
  await page.locator('#b input').focus();
  await settle(page);
  const text = await native(page, 'a');
  await expect(message(page, 'a')).toHaveText(text);
  expect(await said(page)).toEqual([text]);
  // Going there again reads it with the control, so leaving says nothing.
  await page.locator('#a input').focus();
  await expect(page.locator('#a input')).toHaveAccessibleDescription(text);
  await page.locator('#b input').focus();
  await settle(page);
  expect(await said(page)).toEqual([]);
  // Typing something else that is wrong is not announced while typing, only when left.
  await page.locator('#a input').fill('');
  await settle(page);
  const empty = await native(page, 'a');
  expect(await said(page)).toEqual([]);
  await page.locator('#b input').focus();
  await settle(page);
  expect(await said(page)).toEqual([empty]);
  // Put right and wrong again in one visit: the same words are news.
  await page.locator('#a input').fill('a@example.com');
  await page.locator('#a input').fill('');
  await settle(page);
  expect(await said(page)).toEqual([]);
  await page.locator('#b input').focus();
  await settle(page);
  expect(await said(page)).toEqual([empty]);
});

test('a blocked submit focuses the first wrong field, already described, and announces nothing', async ({ page }) => {
  await mount(page, email('ok', 'a@example.com') + email('a') + email('b') + email('c'));
  const atFocus = await page.evaluate(() => {
    let description: string | null = null;
    document.addEventListener('focusin', (e) => {
      const id = (e.target as Element).getAttribute('aria-describedby');
      description ??= (id && document.getElementById(id)?.textContent) || '';
    });
    document.querySelector('form')!.requestSubmit();
    return description;
  });
  await settle(page);
  await expect(page.locator('#a input')).toBeFocused();
  expect(atFocus).toBe(await native(page, 'a'));
  for (const id of ['a', 'b', 'c']) await expect(message(page, id)).toHaveText(await native(page, id));
  await expect(message(page, 'ok')).toHaveCount(0);
  expect(await said(page)).toEqual([]);
  // Read on arrival, so not again on leaving.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await settle(page);
  expect(await said(page)).toEqual([]);
});

test('Enter in the wrong field, where the focus does not move, announces that one message', async ({ page }) => {
  await mount(page, email('a') + email('b'));
  await page.locator('#a input').focus();
  await submit(page);
  await expect(page.locator('#a input')).toBeFocused();
  await expect.poll(() => said(page)).toEqual([await native(page, 'a')]);
});

test('pressing Save right after emptying a field saves: the button does not move under the pointer', async ({ page }) => {
  await mount(page, `${email('a', 'a@example.com')}<button type="button" id="other" style="height: 12px; padding: 0; display: block">Other</button>`);
  await page.evaluate(() => document.getElementById('other')!.addEventListener('click', () => { document.body.dataset.clicked = 'yes'; }));
  await page.locator('#a input').fill('');
  const box = (await page.locator('#other').boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 2);
  await page.mouse.down();
  await settle(page);
  await expect(message(page, 'a')).toHaveCount(0);
  await page.mouse.up();
  await expect(page.locator('body')).toHaveAttribute('data-clicked', 'yes');
  await expect(message(page, 'a')).toHaveText(await native(page, 'a'));
  expect((await page.locator('#other').boundingBox())!.y).toBeGreaterThan(box.y + 12);
});

for (const how of ['released elsewhere', 'cancelled'] as const) {
  test(`a press that is ${how} does not keep the message away`, async ({ page }) => {
    await mount(page, `${email('a', 'a@example.com')}<div id="far" style="height: 50px">Elsewhere</div>`);
    await page.locator('#a input').fill('');
    await page.locator('#go').hover();
    await page.mouse.down();
    await settle(page);
    await expect(message(page, 'a')).toHaveCount(0);
    if (how === 'released elsewhere') {
      await page.locator('#far').hover();
      await page.mouse.up();
    } else {
      await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointercancel')));
    }
    await expect(message(page, 'a')).toHaveText(await native(page, 'a'));
  });
}

test("an error of the application's wins, on the field and on the control, and the browser's comes back after it", async ({ page }) => {
  await mount(page, email('a'));
  await submit(page);
  const text = await native(page, 'a');
  for (const on of ['#a', '#a void-input']) {
    await page.locator(on).evaluate((el) => el.setAttribute('error', 'Taken'));
    await settle(page);
    await expect(page.locator('#a').getByText('Taken')).toHaveCount(1);
    await expect(page.locator('#a').getByText(text)).toHaveCount(0);
    await expect(page.locator('#a input')).toHaveAccessibleDescription('Taken');
    await page.locator(on).evaluate((el) => el.removeAttribute('error'));
    await settle(page);
    await expect(message(page, 'a')).toHaveText(text);
    await expect(page.locator('#a input')).toHaveAccessibleDescription(text);
  }
});

test('the words of setCustomValidity are shown', async ({ page }) => {
  await mount(page, email('a', 'a@example.com'));
  await page.locator('#a input').evaluate((el) => (el as HTMLInputElement).setCustomValidity('Use your work address'));
  await submit(page);
  await expect(message(page, 'a')).toHaveText('Use your work address');
});

test('hide-validation-message leaves out the message and nothing else', async ({ page }) => {
  await mount(page, email('a').replace('<void-field', '<void-field hide-validation-message'));
  await submit(page);
  await expect(message(page, 'a')).toHaveCount(0);
  await expect(page.locator('#a input')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#a input')).toBeFocused();
  await page.locator('#a').evaluate((f) => f.removeAttribute('hide-validation-message'));
  await settle(page);
  await expect(message(page, 'a')).toHaveText(await native(page, 'a'));
});

test('in a field with two controls the message describes the wrong one', async ({ page }) => {
  await mount(page, '<void-field id="a" label="Amount"><void-input name="n" value="5" required></void-input><void-input name="unit" required></void-input></void-field>');
  await submit(page);
  const [first, second] = [page.locator('#a input').nth(0), page.locator('#a input').nth(1)];
  await expect(message(page, 'a')).toHaveCount(1);
  await expect(second).toHaveAccessibleDescription((await message(page, 'a').textContent())!);
  await expect(first).toHaveAccessibleDescription('');
  await second.fill('kg');
  await expect(second).not.toHaveAttribute('aria-describedby');
});

// What a page does to the controls of a field that stays (a stream of the server's, a condition in a framework).
const SELECT = (required: string) => `<void-select><select ${required}><option value="">Choose</option><option value="a">A</option></select></void-select>`;
const replaced: [string, string, string, string][] = [
  ['a fresh empty control', '<void-input required></void-input>', 'void-input', '<void-input required></void-input>'],
  ['a control with a value', '<void-input required></void-input>', 'void-input', '<void-input required value="x"></void-input>'],
  ['a select that is not required', SELECT('required'), 'void-select', SELECT('')],
  ['a native select that is not required', SELECT('required'), 'select', '<select><option value="">Choose</option></select>'],
];
for (const [what, before, tag, after] of replaced) {
  test(`the message goes when the wrong control is replaced by ${what}`, async ({ page }) => {
    await mount(page, `<void-field id="a" label="A">${before}</void-field>`);
    await submit(page);
    await expect(message(page, 'a')).toHaveCount(1);
    await page.locator(`#a ${tag}`).evaluate((el, html) => {
      const box = document.createElement('div');
      box.innerHTML = html;
      el.replaceWith(box.firstElementChild!);
    }, after);
    await settle(page);
    await expect(message(page, 'a')).toHaveCount(0);
    const control = page.locator('#a input, #a select');
    await expect(control).toHaveAccessibleDescription('');
    await expect(control).not.toHaveAttribute('aria-invalid', 'true');
    expect(await said(page)).toEqual([]);
    // The new control reports as the old one did.
    if (what !== 'a fresh empty control') return;
    await submit(page);
    await expect(message(page, 'a')).toHaveText(await native(page, 'a'));
  });
}

test('the message goes with the second of two controls, and the right one is not described by it', async ({ page }) => {
  await mount(page, '<void-field id="a" label="Amount"><void-input name="n" value="5" required></void-input><void-input name="unit" required></void-input></void-field>');
  await submit(page);
  await expect(message(page, 'a')).toHaveCount(1);
  await page.locator('#a void-input').nth(1).evaluate((el) => el.remove());
  await settle(page);
  await expect(message(page, 'a')).toHaveCount(0);
  await expect(page.locator('#a input')).not.toHaveAttribute('aria-describedby');
  expect(await said(page)).toEqual([]);
});

test('when the first of two wrong controls goes, the message of the other one is shown and not announced', async ({ page }) => {
  await mount(page, '<void-field id="a" label="Two"><void-input name="one" required></void-input><void-input name="two" type="email" required value="me"></void-input></void-field>');
  await submit(page);
  await page.locator('#go button, #go').first().focus();
  await settle(page);
  await said(page);
  await page.locator('#a void-input').first().evaluate((el) => el.remove());
  await settle(page);
  const text = await native(page, 'a');
  await expect(message(page, 'a')).toHaveText(text);
  await expect(page.locator('#a input')).toHaveAccessibleDescription(text);
  expect(await said(page)).toEqual([]);
});

for (const how of ['appendChild', 'moveBefore'] as const) {
  test(`a control moved to another field with ${how} takes its message along`, async ({ page }) => {
    await mount(page, `${email('a')}<void-field id="b" label="b"></void-field>`);
    test.skip(how === 'moveBefore' && !(await page.evaluate(() => 'moveBefore' in Element.prototype)), 'no moveBefore in this browser');
    await submit(page);
    const text = await native(page, 'a');
    await page.locator('#go button, #go').first().focus();
    await settle(page);
    await said(page);
    await page.evaluate((how) => {
      const control = document.querySelector('#a void-input')!;
      const to = document.getElementById('b')! as any;
      if (how === 'moveBefore') to.moveBefore(control, null);
      else to.appendChild(control);
    }, how);
    await settle(page);
    await expect(message(page, 'a')).toHaveCount(0);
    await expect(message(page, 'b')).toHaveText(text);
    await expect(page.locator('#b input')).toHaveAccessibleDescription(text);
    expect(await said(page)).toEqual([]);
    await page.locator('#b input').fill('a@example.com');
    await expect(message(page, 'b')).toHaveCount(0);
  });
}

// A person submits: the message stands in for the browser's bubble, which goes with the cancelled `invalid` event.
const BUTTONS = {
  'void-button': '<void-button type="submit" id="press">Send</void-button>',
  'a native button': '<button id="press">Send</button>',
};
/** Which controls the browser was kept from reporting, and which it reports (a bubble at the first of them). */
const watchInvalid = (page: Page) => page.evaluate(() => {
  const events: Event[] = ((window as any).__events = []);
  window.addEventListener('invalid', (e) => events.push(e), true);
});
const verdicts = (page: Page) => page.evaluate(() => ((window as any).__events.splice(0) as Event[]).map((e) => e.defaultPrevented));
const focusedField = (page: Page) => page.evaluate(() => document.activeElement!.closest('void-field')?.id ?? document.activeElement!.id);

for (const [name, button] of Object.entries(BUTTONS)) {
  test(`${name}: a press shows the messages without the bubble, and focuses and describes the first wrong field`, async ({ page }) => {
    await mount(page, email('ok', 'a@example.com') + email('a') + email('b') + button);
    await watchInvalid(page);
    await page.locator('#press').click();
    await settle(page);
    expect(await verdicts(page)).toEqual([true, true]);
    await expect(page.locator('#a input')).toBeFocused();
    await expect(page.locator('#a input')).toHaveAccessibleDescription(await native(page, 'a'));
    await expect(message(page, 'b')).toHaveText(await native(page, 'b'));
    expect(await said(page)).toEqual([]);
    await page.keyboard.press('Tab');
    await settle(page);
    expect(await said(page)).toEqual([]);
    expect(await page.locator('form').getAttribute('data-sent')).toBeNull();
  });

  test(`${name}: a first wrong field further up scrolls into view with its label and message`, async ({ page }) => {
    await mount(page, `${email('a')}<div style="height: 3000px"></div>${button}`);
    await page.locator('#press').click();
    await settle(page);
    await expect(page.locator('#a input')).toBeFocused();
    await expect(page.locator('#a .void-field-label')).toBeInViewport({ ratio: 1 });
    await expect(message(page, 'a')).toBeInViewport({ ratio: 1 });
  });

  test(`${name}: a first wrong field further down scrolls into view with its message`, async ({ page }) => {
    await mount(page, `${button}<div style="height: 3000px"></div>${email('a')}<div style="height: 3000px"></div>`);
    await page.locator('#press').click();
    await settle(page);
    await expect(page.locator('#a input')).toBeFocused();
    // Scroll positions are rounded to whole pixels in Chromium and WebKit.
    await expect(message(page, 'a')).toBeInViewport({ ratio: 0.95 });
  });

  for (const [what, first] of Object.entries({
    'without a void-field': '<void-input id="a" aria-label="A" required></void-input>',
    'with hide-validation-message': email('a').replace('<void-field', '<void-field hide-validation-message'),
    'with an error of its own': email('a').replace('<void-input', '<void-input error="Taken"'),
    'in a field with an error': email('a').replace('<void-field', '<void-field error="Taken"'),
  })) {
    test(`${name}: a first wrong control ${what} is left to the browser`, async ({ page }) => {
      await mount(page, first + email('b') + button);
      await watchInvalid(page);
      await page.locator('#press').click();
      await settle(page);
      expect(await verdicts(page)).toEqual([false, false]);
      await expect(page.locator('#a input')).toBeFocused();
      await expect(message(page, 'b')).toHaveCount(1);
    });
  }

  test(`${name}: an application that cancels the events keeps the focus where it is`, async ({ page }) => {
    await mount(page, email('a') + email('b') + button);
    await page.evaluate(() => {
      document.querySelector('form')!.addEventListener('invalid', (e) => e.preventDefault(), true);
      document.addEventListener('focusin', () => { document.body.dataset.moved = 'yes'; });
    });
    await page.locator('#press').focus();
    await page.evaluate(() => { delete document.body.dataset.moved; });
    await page.keyboard.press('Enter');
    await settle(page);
    await expect(message(page, 'a')).toHaveCount(1);
    await expect(page.locator('body')).not.toHaveAttribute('data-moved');
  });

  test(`${name}: a click listener that only asks with checkValidity() does not move the focus`, async ({ page }) => {
    await mount(page, `${email('a')}<input id="other" aria-label="Other">${button}`);
    await watchInvalid(page);
    await page.evaluate(() => document.getElementById('press')!.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      document.getElementById('other')!.focus();
      document.querySelector('form')!.checkValidity();
    }, true));
    await page.locator('#press').click();
    await settle(page);
    expect(await verdicts(page)).toEqual([false]);
    await expect(page.locator('#other')).toBeFocused();
  });
}

test('a button outside the form, with form="...", keeps the bubble away too', async ({ page }) => {
  await mount(page, email('a'), 'id="outer"');
  await page.evaluate(() => document.getElementById('root')!.insertAdjacentHTML('beforeend', '<button id="press" form="outer">Send</button>'));
  await watchInvalid(page);
  await page.locator('#press').click();
  await settle(page);
  expect(await verdicts(page)).toEqual([true]);
  await expect(page.locator('#a input')).toBeFocused();
});

// Enter: the browser presses a native button, void-input a void-button, and a form of one field is sent without one.
for (const [what, button, fields] of [
  ['a native button', BUTTONS['a native button'], email('a') + email('b')],
  ['a void-button', BUTTONS['void-button'], email('a') + email('b')],
  ['no button', '', email('a')],
] as const) {
  test(`Enter in a field of a form with ${what}: no bubble, the focus goes to the first wrong field`, async ({ page }) => {
    await mount(page, fields);
    await page.evaluate((html) => {
      document.getElementById('go')!.remove();
      document.querySelector('form')!.insertAdjacentHTML('beforeend', html);
    }, button);
    await settle(page);
    await watchInvalid(page);
    const last = button ? 'b' : 'a';
    await page.locator(`#${last} input`).focus();
    await page.keyboard.press('Enter');
    await settle(page);
    expect(await verdicts(page)).toEqual(button ? [true, true] : [true]);
    await expect(page.locator('#a input')).toBeFocused();
    // Where the focus was there already, nothing else reads the message.
    const text = await native(page, 'a');
    await expect.poll(() => said(page)).toEqual(button ? [] : [text]);
  });
}

for (const tag of Object.keys(CONTROLS)) {
  test(`${tag} as the first wrong field gets the focus that the browser would give it`, async ({ page }) => {
    await mount(page, `<void-field id="a" label="A">${CONTROLS[tag]}</void-field>${email('b')}${BUTTONS['a native button']}`);
    await watchInvalid(page);
    const focused = () => page.evaluate(() => [...document.querySelectorAll('#a, #a *')].indexOf(document.activeElement!));
    await submit(page);
    const browsers = await focused();
    expect((await verdicts(page)).every((v) => !v)).toBe(true);
    await page.evaluate(() => { (document.activeElement as HTMLElement).blur(); document.querySelector('form')!.reset(); });
    await settle(page);
    // By script: the bubble takes the first press in Firefox and WebKit.
    await page.evaluate(() => document.getElementById('press')!.click());
    await settle(page);
    expect((await verdicts(page)).every((v) => v)).toBe(true);
    expect(await focusedField(page)).toBe('a');
    expect(await focused()).toBe(browsers);
    await expect(message(page, 'a')).toHaveCount(1);
  });
}

for (const ask of ['checkValidity', 'reportValidity', 'requestSubmit'] as const) {
  test(`${ask}() by the application cancels nothing`, async ({ page }) => {
    await mount(page, `${email('a')}<input id="other" aria-label="Other">`);
    await watchInvalid(page);
    await page.locator('#other').focus();
    await page.evaluate((ask) => { document.querySelector('form')![ask](); }, ask);
    await settle(page);
    expect(await verdicts(page)).toEqual([false]);
    await expect(page.locator(ask === 'checkValidity' ? '#other' : '#a input')).toBeFocused();
  });
}

test('a wrong control removed during a press keeps its message until the click', async ({ page }) => {
  await mount(page, `${email('a')}<button type="button" id="other" style="height: 12px; padding: 0; display: block">Other</button>`);
  // By an edit: the bubble of a blocked submit takes the first press in Firefox and WebKit.
  await page.locator('#a input').fill('me');
  await page.locator('#go button, #go').first().focus();
  await expect(message(page, 'a')).toHaveCount(1);
  await page.evaluate(() => document.getElementById('other')!.addEventListener('click', () => { document.body.dataset.clicked = 'yes'; }));
  const box = (await page.locator('#other').boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 2);
  await page.mouse.down();
  await page.locator('#a void-input').evaluate((el) => {
    const next = document.createElement('void-input');
    next.setAttribute('value', 'x');
    el.replaceWith(next);
  });
  await settle(page);
  await expect(message(page, 'a')).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator('body')).toHaveAttribute('data-clicked', 'yes');
  await expect(message(page, 'a')).toHaveCount(0);
});

test('a control that is replaced does not make the field update again and again', async ({ page }) => {
  await mount(page, email('a'));
  await submit(page);
  const updates = await page.locator('#a').evaluate(async (f: any) => {
    let n = 0;
    const update = f.performUpdate;
    f.performUpdate = function () { n++; return update.call(this); };
    const next = document.createElement('void-input');
    next.setAttribute('value', 'x');
    f.querySelector('void-input').replaceWith(next);
    await new Promise((r) => setTimeout(r, 300));
    return n;
  });
  expect(updates).toBeLessThanOrEqual(4);
});

test('without a void-field there is the red edge and no message', async ({ page }) => {
  await mount(page, '<void-input aria-label="A" name="a" required></void-input>');
  await submit(page);
  await expect(page.locator('input')).toHaveAttribute('aria-invalid', 'true');
  expect(await page.locator('form').innerText()).toBe('Save');
});

for (const engine of ['turbo', 'morphdom', 'alpine'] as const) {
  test(`${engine}: a morph neither loses the message nor brings it back`, async ({ page }) => {
    await load(page, `/morph-${engine}`);
    const markup = (label: string) =>
      `<form id="form"><void-field id="a" label="${label}"><void-input name="a" type="email" required></void-input><void-field-helper>Help</void-field-helper></void-field></form>`;
    const morph = async (label: string) => {
      await page.evaluate((h) => (window as any).__morph.morph(h), markup(label));
      await settle(page);
      await expect(page.locator('#a .void-field-label')).toHaveText(label);
    };
    await page.evaluate((h) => (window as any).__morph.render(h), markup('One'));
    await settle(page);
    await morph('Two');
    await expect(message(page, 'a')).toHaveCount(0);

    await page.evaluate(() => document.querySelector('form')!.reportValidity());
    await settle(page);
    const text = await native(page, 'a');
    await morph('Three');
    await expect(message(page, 'a')).toHaveText(text);
    await expect(page.locator('#a input')).toHaveAccessibleDescription(`${text} Help`);
    await expect(page.locator('#a void-field-helper')).toBeVisible();

    await page.locator('#a input').fill('a@example.com');
    await settle(page);
    await morph('Four');
    await expect(message(page, 'a')).toHaveCount(0);
    await expect(page.locator('#a input')).toHaveAccessibleDescription('Help');
  });
}
