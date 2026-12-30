// SPDX-License-Identifier: MIT
//
// A <void-field> around a <void-file-upload> names, describes and marks the drop zone, which is what people see
// and focus, not the hidden file input beside it.
import { test, expect, load, settle, type Page } from '../helpers/test';

const PROMPT = 'Drop files here or browse';
const HELP = '<void-field-helper>Up to 5 MB</void-field-helper>';

async function put(page: Page, html: string): Promise<void> {
  await load(page, '/i18n');
  await page.evaluate((h) => { document.body.innerHTML = `<main>${h}</main>`; }, html);
  await settle(page);
}

const attr = async (page: Page, selector: string, name: string, value: string | null) => {
  await page.locator(selector).evaluate((el, [name, value]) => (value === null ? el.removeAttribute(name!) : el.setAttribute(name!, value)), [name, value]);
  await settle(page);
};

const zone = (page: Page, id = 'u') => page.locator(`#${id} .void-file-upload-dropzone`);

test('the label and the prompt name the drop zone, and follow the label and the language', async ({ page }) => {
  await put(page, `<void-field id="f" label="Receipts" required><void-file-upload id="u"></void-file-upload></void-field>`);
  await expect(page.getByRole('button', { name: `Receipts ${PROMPT}`, exact: true })).toHaveCount(1);
  await expect(zone(page)).toHaveAccessibleName(`Receipts ${PROMPT}`);
  await attr(page, '#f', 'label', 'Scans');
  await expect(zone(page)).toHaveAccessibleName(`Scans ${PROMPT}`);
  await attr(page, 'main', 'lang', 'fr');
  await expect(zone(page)).toHaveAccessibleName('Scans Déposez des fichiers ici ou parcourez votre appareil');
  await attr(page, 'main', 'lang', 'en');
  await attr(page, '#f', 'label', null);
  await expect(zone(page)).toHaveAccessibleName(PROMPT);
  await expect(zone(page)).not.toHaveAttribute('aria-labelledby');
});

test('the browser itself exposes the name, the description and the invalid state', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'reads the accessibility tree over CDP');
  await put(page, `<void-field label="Receipts" error="Choose a file"><void-file-upload></void-file-upload></void-field>`);
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as { nodes: any[] };
  const buttons = nodes.filter((n) => n.role?.value === 'button');
  expect(buttons.map((n) => [n.name.value, n.description?.value, n.properties.find((p: any) => p.name === 'invalid')?.value.value]))
    .toEqual([[`Receipts ${PROMPT}`, 'Choose a file', 'true']]);
});

test('the helper, then the error, describes the drop zone, and the error marks it invalid', async ({ page }) => {
  await put(page, `<void-field id="f" label="Receipts"><void-file-upload id="u"></void-file-upload>${HELP}</void-field>`);
  await expect(zone(page)).toHaveAccessibleDescription('Up to 5 MB');
  await expect(zone(page)).not.toHaveAttribute('aria-invalid');
  await attr(page, '#f', 'error', 'Choose a file');
  await expect(zone(page)).toHaveAccessibleDescription('Choose a file');
  await expect(zone(page)).toHaveAttribute('aria-invalid', 'true');
  // Rendering again takes nothing back.
  await attr(page, '#u', 'multiple', '');
  await expect(zone(page)).toHaveAttribute('aria-invalid', 'true');
  await attr(page, '#f', 'error', null);
  await expect(zone(page)).toHaveAccessibleDescription('Up to 5 MB');
  await expect(zone(page)).not.toHaveAttribute('aria-invalid');
  for (const name of ['aria-labelledby', 'aria-describedby', 'aria-invalid']) {
    await expect(page.locator('#u input[type=file]')).not.toHaveAttribute(name);
  }
});

for (const first of ['field', 'upload'] as const) {
  for (const cleared of ['field', 'upload'] as const) {
    test(`an error on both, first on the ${first}, cleared first on the ${cleared}: invalid until both are gone`, async ({ page }) => {
      await put(page, `<void-field id="f" label="Receipts"><void-file-upload id="u"></void-file-upload></void-field>`);
      const id = { field: '#f', upload: '#u' };
      const other = (k: 'field' | 'upload') => (k === 'field' ? 'upload' : 'field');
      await attr(page, id[first], 'error', `of the ${first}`);
      await attr(page, id[other(first)], 'error', `of the ${other(first)}`);
      await expect(zone(page)).toHaveAttribute('aria-invalid', 'true');
      await expect(zone(page)).toHaveAccessibleDescription(/of the field/);
      await expect(zone(page)).toHaveAccessibleDescription(/of the upload/);
      await attr(page, id[cleared], 'error', null);
      await expect(zone(page)).toHaveAttribute('aria-invalid', 'true');
      await expect(zone(page)).toHaveAccessibleDescription(`of the ${other(cleared)}`);
      await attr(page, id[other(cleared)], 'error', null);
      await expect(zone(page)).not.toHaveAttribute('aria-invalid');
      await expect(zone(page)).not.toHaveAttribute('aria-describedby');
    });
  }
}

test('a name or a description the author wrote stays', async ({ page }) => {
  await put(page, `
    <p id="p">By</p><p id="d">Written by the author</p>
    <void-field label="Field"><void-file-upload id="label" aria-label="Own"></void-file-upload></void-field>
    <void-field label="Field"><void-file-upload id="by" aria-labelledby="p"></void-file-upload></void-field>
    <void-field label="Field"><void-file-upload id="native"></void-file-upload></void-field><label for="native">Label</label>
    <void-field id="f" label="Field"><void-file-upload id="u"></void-file-upload>${HELP}</void-field>`);
  await expect(zone(page, 'label')).toHaveAccessibleName(`Own, ${PROMPT}`);
  await expect(zone(page, 'by')).toHaveAccessibleName(`By ${PROMPT}`);
  // As on the other controls, the field goes before a native label.
  await expect(zone(page, 'native')).toHaveAccessibleName(`Field ${PROMPT}`);

  // Written later, and taken away again.
  await attr(page, '#u', 'aria-label', 'Later');
  await expect(zone(page)).toHaveAccessibleName(`Later, ${PROMPT}`);
  await attr(page, '#u', 'aria-label', '');
  await expect(zone(page)).toHaveAccessibleName(`Field ${PROMPT}`);

  // On the drop zone itself.
  await zone(page).evaluate((z) => z.setAttribute('aria-describedby', 'd'));
  await attr(page, '#f', 'error', 'Wrong');
  await expect(zone(page)).toHaveAccessibleDescription('Written by the author Wrong');
  await attr(page, '#f', 'error', null);
  await expect(zone(page)).toHaveAccessibleDescription('Written by the author Up to 5 MB');
  await zone(page).evaluate((z) => z.setAttribute('aria-labelledby', 'p'));
  await attr(page, '#f', 'label', 'Changed');
  await expect(zone(page)).toHaveAccessibleName('By');
});

test('a press on the label opens the file chooser, as on a native file input', async ({ page }) => {
  await put(page, `<void-field label="Receipts"><void-file-upload id="u"></void-file-upload></void-field>`);
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.void-field-label').click();
  await (await chooser).setFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') });
  await expect(page.locator('#u .void-file-upload-filename')).toHaveText('a.txt');
  await expect(zone(page)).toHaveAccessibleName(`Receipts ${PROMPT}`);
});

test('an upload that moves to another field, or out of one, takes the name from where it is', async ({ page }) => {
  await put(page, `<void-field id="a" label="One" error="Wrong"><void-file-upload id="u"></void-file-upload></void-field><void-field id="b" label="Two"></void-field><div id="out"></div>`);
  await expect(zone(page)).toHaveAccessibleName(`One ${PROMPT}`);
  await page.evaluate(() => document.getElementById('b')!.append(document.getElementById('u')!));
  await settle(page);
  await expect(zone(page)).toHaveAccessibleName(`Two ${PROMPT}`);
  await expect(zone(page)).not.toHaveAttribute('aria-invalid');
  await page.evaluate(() => document.getElementById('out')!.append(document.getElementById('u')!));
  await settle(page);
  await expect(zone(page)).toHaveAccessibleName(PROMPT);
  await expect(zone(page)).not.toHaveAttribute('aria-describedby');
});

test('a copy of a field is named and described by its own label and error', async ({ page }) => {
  await put(page, `<void-field id="f" label="One" error="First"><void-file-upload></void-file-upload></void-field>`);
  await page.evaluate(() => {
    const copy = document.getElementById('f')!.cloneNode(true) as HTMLElement;
    copy.id = 'copy';
    copy.setAttribute('label', 'Two');
    copy.setAttribute('error', 'Second');
    document.getElementById('f')!.after(copy);
  });
  await settle(page);
  for (const [id, name, error] of [['f', 'One', 'First'], ['copy', 'Two', 'Second']]) {
    await expect(zone(page, id)).toHaveCount(1);
    await expect(zone(page, id)).toHaveAccessibleName(`${name} ${PROMPT}`);
    await expect(zone(page, id)).toHaveAccessibleDescription(error);
  }
});

for (const engine of ['turbo', 'morphdom', 'alpine'] as const) {
  test(`${engine}: name, description and invalid state follow the server over a morph`, async ({ page }) => {
    const markup = (label: string, error: string) => `<void-field label="${label}" ${error && `error="${error}"`}><void-file-upload id="u" name="doc"></void-file-upload>${HELP}</void-field>`;
    await load(page, `/morph-${engine}`);
    await page.evaluate((h) => (window as any).__morph.render(h), markup('One', ''));
    await settle(page);
    for (const [label, error] of [['One', 'Wrong'], ['Two', 'Still wrong'], ['Two', '']]) {
      await page.evaluate((h) => (window as any).__morph.morph(h), markup(label, error));
      await settle(page);
      await expect(zone(page)).toHaveAccessibleName(`${label} ${PROMPT}`);
      await expect(zone(page)).toHaveAccessibleDescription(error || 'Up to 5 MB');
      if (error) await expect(zone(page)).toHaveAttribute('aria-invalid', 'true');
      else await expect(zone(page)).not.toHaveAttribute('aria-invalid');
    }
  });
}

test('void-dropzone: a field wires the control inside the zone; the zone puts no file input in the page', async ({ page }) => {
  await put(page, `<void-field label="Message" error="Wrong"><void-dropzone multiple>
    <void-dropzone-trigger><button type="button">Attach</button></void-dropzone-trigger><void-textarea id="t"></void-textarea></void-dropzone></void-field>`);
  await expect(page.locator('#t textarea')).toHaveAccessibleName('Message');
  await expect(page.locator('#t textarea')).toHaveAccessibleDescription('Wrong');
  await expect(page.locator('#t textarea')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('button')).toHaveAccessibleName('Attach');
  await expect(page.locator('input[type=file]')).toHaveCount(0);
});
