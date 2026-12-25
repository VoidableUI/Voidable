// SPDX-License-Identifier: MIT
//
// The text controls forward `spellcheck` to their native field. The native
// property is a boolean, so a framework that sets properties and passes the
// string "false" would turn spell checking on.
import { test, expect, load, settle, type Page } from '../helpers/test';

const TAGS = ['void-input', 'void-textarea', 'void-action-input', 'void-compose-input'] as const;
const written = (page: Page) =>
  page.evaluate((tags) => tags.map((t) => document.querySelector(t)!.querySelector('input, textarea')!.getAttribute('spellcheck')), TAGS);
const mount = async (page: Page, html: string) => {
  await load(page, '/blank');
  await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, html);
  await settle(page);
};
const all = (value: string | null) => TAGS.map(() => value);

test('spellcheck="false" as an attribute reaches the native field, and unset writes nothing', async ({ page }) => {
  await mount(page, TAGS.map((t) => `<${t} aria-label="${t}" spellcheck="false"></${t}>`).join(''));
  expect(await written(page)).toEqual(all('false'));
  await mount(page, TAGS.map((t) => `<${t} aria-label="${t}"></${t}>`).join(''));
  expect(await written(page)).toEqual(all(null));
});

test('the spellcheck property takes the words of the attribute and the native booleans', async ({ page }) => {
  await mount(page, TAGS.map((t) => `<${t} aria-label="${t}"></${t}>`).join(''));
  for (const [value, want] of [['false', 'false'], ['true', 'true'], [false, 'false'], [true, 'true'], ['', ''], ['false', 'false']] as const) {
    // Reading stays native: what a plain element with the same attribute says (engines differ on the empty value).
    const [read, plain] = await page.evaluate(([tags, v]) => {
      const div = document.createElement('div');
      div.setAttribute('spellcheck', String(v));
      document.body.append(div);
      const plain = div.spellcheck;
      div.remove();
      return [tags.map((t) => {
        const el = document.querySelector(t) as any;
        el.spellcheck = v;
        return el.spellcheck as boolean;
      }), plain] as const;
    }, [TAGS, value] as const);
    await settle(page);
    expect(await written(page), JSON.stringify(value)).toEqual(all(want));
    expect(read, `read back ${JSON.stringify(value)}`).toEqual(TAGS.map(() => plain));
    if (value !== '') expect(plain).toBe(want === 'true');
  }
  for (const value of [undefined, null]) {
    await page.evaluate(([tags, v]) => { for (const t of tags) (document.querySelector(t) as any).spellcheck = v; }, [TAGS, value] as const);
    await settle(page);
    expect(await written(page), String(value)).toEqual(all(null));
    await page.evaluate((tags) => { for (const t of tags) (document.querySelector(t) as any).spellcheck = false; }, TAGS);
    await settle(page);
  }
});

test('React 19 on the plain elements: "false" and false turn spell checking off, unset writes nothing', async ({ page }) => {
  await load(page, '/react-plain-fields');
  const set = async (value: unknown) => {
    await page.evaluate((v) => (window as any).api.setSpellcheck(v), value);
    await page.evaluate(() => new Promise((r) => setTimeout(r)));
    await settle(page);
  };
  expect(await written(page)).toEqual(all('false'));
  await set(true);
  expect(await written(page)).toEqual(all('true'));
  await set(false);
  expect(await written(page)).toEqual(all('false'));
  // The prop is gone: the browser's default again.
  await set(undefined);
  expect(await written(page)).toEqual(all(null));
  await set('false');
  expect(await written(page)).toEqual(all('false'));
});
