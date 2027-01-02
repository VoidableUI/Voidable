// SPDX-License-Identifier: MIT
//
// A native <label> names a Void form control as it names a native one: `for` with the id of the host, or around it.
// The host is not what a screen reader reads, so the component hands the label's text to the control inside it.
import { test, expect, load, settle, type Page } from '../helpers/test';

async function put(page: Page, html: string): Promise<void> {
  await load(page, '/i18n');
  await page.evaluate((h) => { document.body.innerHTML = `<main>${h}</main>`; }, html);
  await settle(page);
}

const option = (tag: string) => `<${tag}-content><void-option value="a">A</void-option></${tag}-content>`;

/** [tag, role of the named element, content, the control's own visible text, which follows the label in its name] */
const INNER = [
  ['void-number-input', 'spinbutton', ''],
  ['void-select', 'combobox', '<select><option>A</option></select>'],
  ['void-input', 'textbox', ''],
  ['void-textarea', 'textbox', ''],
  ['void-combobox', 'combobox', option('void-combobox')],
  ['void-multiselect', 'combobox', option('void-multiselect')],
  ['void-date-picker', 'combobox', ''],
  ['void-time-picker', 'combobox', ''],
  ['void-slider', 'slider', ''],
  ['void-tags-input', 'textbox', ''],
  ['void-action-input', 'textbox', ''],
  ['void-compose-input', 'textbox', ''],
  ['void-color-picker', 'textbox', ''],
  ['void-file-upload', 'button', '', ', Drop files here or browse'],
] as const;

/** The host itself has the role. */
const HOSTS = [
  ['void-switch', 'switch', ''],
  ['void-checkbox', 'checkbox', ''],
  ['void-radio', 'radio', ''],
  ['void-pin-input', 'group', ''],
  ['void-calendar', 'group', ''],
  ['void-toggle-group', 'group', '<void-toggle value="l">L</void-toggle>'],
  ['void-segmented-control', 'radiogroup', '<void-segmented-control-item value="a">A</void-segmented-control-item>'],
  ['void-radio-group', 'radiogroup', '<void-radio value="a">A</void-radio>'],
  ['void-checkbox-group', 'group', '<void-checkbox value="a">A</void-checkbox>'],
] as const;

for (const [tag, role, inner, own = ''] of INNER) {
  test(`${tag}: a label for it and a label around it name and focus the control inside`, async ({ page }) => {
    await put(page, `
      <label for="x"><span id="t1">Seats</span></label> <${tag} id="x">${inner}</${tag}>
      <label><span id="t2">Rows</span> <${tag} id="y">${inner}</${tag}></label>`);
    for (const [id, text, name] of [['x', 't1', 'Seats'], ['y', 't2', 'Rows']]) {
      const control = page.locator(`#${id}`).getByRole(role, { name: name + own, exact: true });
      await expect(control).toHaveCount(1);
      await page.locator(`#${text}`).click();
      // Chromium opens a select from a label around it, and focuses the option.
      await expect.poll(() => control.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      await page.keyboard.press('Escape');
    }
  });
}

test('void-editable: a label names the preview, and a press on it starts editing the field of that name', async ({ page }) => {
  await put(page, `
    <label for="x"><span id="t1">Seats</span></label> <void-editable id="x"></void-editable>
    <label><span id="t2">Rows</span> <void-editable id="y"></void-editable></label>`);
  for (const [id, text, name] of [['x', 't1', 'Seats'], ['y', 't2', 'Rows']]) {
    const host = page.locator(`#${id}`);
    await expect(host.getByRole('button', { name, exact: true })).toHaveCount(1);
    await page.locator(`#${text}`).click();
    await expect(host.getByRole('textbox', { name, exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(host.getByRole('button', { name, exact: true })).toHaveCount(1);
  }
});

for (const [tag, role, inner] of HOSTS) {
  test(`${tag}: a label for it names it`, async ({ page }) => {
    await put(page, `<label for="x">Seats</label> <${tag} id="x">${inner}</${tag}>`);
    await expect(page.getByRole(role, { name: 'Seats', exact: true })).toHaveAttribute('id', 'x');
    await page.evaluate(() => document.querySelector('label')!.remove());
    await expect(page.getByRole(role, { name: 'Seats' })).toHaveCount(0);
  });
}

test('the browser itself exposes the name', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'reads the accessibility tree over CDP');
  await put(page, '<label for="x">Seats</label><void-number-input id="x"></void-number-input>');
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as { nodes: { role?: { value: string }; name?: { value: string } }[] };
  const names = nodes.filter((n) => /^(spinbutton|button)$/.test(n.role?.value ?? '')).map((n) => n.name?.value);
  expect(names).toEqual(['Decrease Seats', 'Seats', 'Increase Seats']);
});

test('number input: the stepper buttons take the name, and follow the label', async ({ page }) => {
  await put(page, `<label id="l" for="x">Seats <span aria-hidden="true">*</span></label><void-number-input id="x"></void-number-input>
    <label id="w">Rows <void-number-input id="y" value="3"></void-number-input></label>`);
  const expectName = async (id: string, name: string) => {
    const host = page.locator(`#${id}`);
    await expect(host.getByRole('spinbutton')).toHaveAccessibleName(name || 'Number input');
    await expect(host.locator('.void-number-input-btn-inc')).toHaveAccessibleName(`Increase ${name}`.trim());
    await expect(host.locator('.void-number-input-btn-dec')).toHaveAccessibleName(`Decrease ${name}`.trim());
  };
  await expectName('x', 'Seats');
  await expectName('y', 'Rows');
  // Edited text, in the label's own text node.
  await page.evaluate(() => {
    document.getElementById('l')!.firstChild!.nodeValue = 'Chairs ';
    document.getElementById('w')!.firstChild!.nodeValue = 'Lines ';
  });
  await expectName('x', 'Chairs');
  await expectName('y', 'Lines');
  // Pointed elsewhere, then back through the host's id.
  await page.evaluate(() => document.getElementById('l')!.setAttribute('for', 'z'));
  await expectName('x', '');
  await page.evaluate(() => { document.getElementById('x')!.id = 'z'; });
  await expectName('z', 'Chairs');
  // Removed, then a new one, with the others in the middle of the page.
  await page.evaluate(() => document.getElementById('l')!.remove());
  await expectName('z', '');
  await page.evaluate(() => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<p><label for="z">Places</label> <label for="z">left</label></p>'));
  await expectName('z', 'Places left');
});

test('a name the author wrote on the control wins, as on a native one', async ({ page }) => {
  await put(page, `
    <label for="a">Label</label><void-number-input id="a" aria-label="Own"></void-number-input>
    <p id="p">By</p><label for="b">Label</label><void-input id="b" aria-labelledby="p"></void-input>
    <label for="c">Label</label><void-checkbox-group id="c" aria-label="Own"><void-checkbox value="1">One</void-checkbox></void-checkbox-group>
    <label for="d">Label</label><void-select id="d"><select aria-label="Own"><option>A</option></select></void-select>
    <void-field label="Field"><void-number-input id="e"></void-number-input></void-field><label for="e">Label</label>`);
  await expect(page.locator('#a').getByRole('spinbutton')).toHaveAccessibleName('Own');
  await expect(page.locator('#b').getByRole('textbox')).toHaveAccessibleName('By');
  await expect(page.locator('#c')).toHaveAccessibleName('Own');
  await expect(page.locator('#d select')).toHaveAccessibleName('Own');
  await expect(page.locator('#e').getByRole('spinbutton')).toHaveAccessibleName('Field');
  // Taking the host's own name away leaves the label.
  await page.evaluate(() => document.getElementById('a')!.setAttribute('aria-label', ''));
  await expect(page.locator('#a').getByRole('spinbutton')).toHaveAccessibleName('Label');
});

test('a press on the label checks a checkbox, a radio and a switch once, and not a disabled one', async ({ page }) => {
  await put(page, `
    <label for="a">Box</label><void-checkbox id="a"></void-checkbox>
    <label for="b">Radio</label><void-radio id="b"></void-radio>
    <label for="c">Switch</label><void-switch id="c"></void-switch>
    <label for="d">Off</label><void-checkbox id="d" disabled></void-checkbox>
    <label><a href="#x">Link</a> <void-checkbox id="e"></void-checkbox></label>`);
  await page.evaluate(() => {
    (window as any).__changes = [];
    document.addEventListener('void-change', (e) => (window as any).__changes.push((e.target as Element).id));
  });
  for (const text of ['Box', 'Radio', 'Switch', 'Off', 'Link']) await page.getByText(text, { exact: true }).click({ force: true });
  expect(await page.evaluate(() => (window as any).__changes)).toEqual(['a', 'b', 'c']);
  await expect(page.locator('#a')).toHaveAttribute('checked', '');
});

test('a label around a checkbox, a radio or a switch: a press on the text, on the control or of Space toggles it once', async ({ page }) => {
  await put(page, `
    <label><span id="ta">Box</span> <void-checkbox id="a"></void-checkbox></label>
    <label><span id="tb">Radio</span> <void-radio id="b"></void-radio></label>
    <label><span id="tc">Switch</span> <void-switch id="c"></void-switch></label>
    <label><void-checkbox id="d">Own text</void-checkbox></label>
    <label><void-switch id="e">Own text</void-switch></label>`);
  await page.evaluate(() => {
    (window as any).__changes = [];
    document.addEventListener('void-change', (e) => (window as any).__changes.push((e.target as Element).id));
  });
  const changes = () => page.evaluate(() => (window as any).__changes.splice(0));
  // With the mouse: locator.click() waits for the label's native control, which is the inert input in the host.
  const press = async (selector: string) => {
    const box = (await page.locator(selector).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await settle(page);
  };
  for (const [id, role, name] of [['a', 'checkbox', 'Box'], ['b', 'radio', 'Radio'], ['c', 'switch', 'Switch']] as const) {
    await expect(page.getByRole(role, { name, exact: true })).toHaveAttribute('id', id);
    await press(`#t${id}`);
    expect(await changes(), `${role}: the text`).toEqual([id]);
    if (role === 'radio') continue; // a checked radio stays checked
    await press(`#${id}`);
    expect(await changes(), `${role}: the control`).toEqual([id]);
    await page.locator(`#${id}`).focus();
    await page.keyboard.press('Space');
    await settle(page);
    expect(await changes(), `${role}: Space`).toEqual([id]);
  }
  await press('#d');
  expect(await changes(), 'a checkbox with its own text').toEqual(['d']);
  await press('#e');
  expect(await changes(), 'a switch with its own text').toEqual(['e']);
});

for (const engine of ['turbo', 'morphdom', 'alpine'] as const) {
  test(`${engine}: the name is kept over a server morph, and follows the label the server sends`, async ({ page }) => {
    const markup = (text: string, n: number) => `<p>${n}</p>
      <label for="n">${text}</label><void-number-input id="n" value="1"></void-number-input>
      <label for="s">${text}</label><void-select id="s"><select><option>A ${n}</option></select></void-select>
      <label for="c">${text}</label><void-checkbox id="c"></void-checkbox>`;
    await load(page, `/morph-${engine}`);
    await page.evaluate((h) => (window as any).__morph.render(h), markup('Seats', 1));
    for (const [i, text] of ['Seats', 'Chairs'].entries()) {
      await page.evaluate((h) => (window as any).__morph.morph(h), markup(text, i + 2));
      await settle(page);
      await expect(page.getByRole('spinbutton')).toHaveAccessibleName(text);
      await expect(page.getByRole('combobox')).toHaveAccessibleName(text);
      await expect(page.getByRole('checkbox')).toHaveAccessibleName(text);
    }
  });
}
