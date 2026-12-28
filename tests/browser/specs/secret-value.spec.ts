// SPDX-License-Identifier: MIT
//
// A password (and a masked PIN) set through the property is in no attribute
// of the page, where scripts, DOM snapshots and session recorders read it,
// and the field still submits, resets and keeps what is typed across a morph.
import { test, expect, load, settle, type Page } from '../helpers/test';

const SECRET = '918273';
const FIELDS = [
  { tag: 'void-input', hide: { type: 'password' }, attr: 'type="password"' },
  { tag: 'void-action-input', hide: { type: 'password' }, attr: 'type="password"' },
  { tag: 'void-pin-input', hide: { mask: true }, attr: 'mask' },
] as const;

/** Mounts `<form><tag name=secret>` with the property steps applied before the first render. */
async function mount(page: Page, tag: string, steps: readonly object[]): Promise<void> {
  await load(page, '/blank');
  await page.evaluate(([tag, steps]) => {
    // Every value an attribute ever had, also one that was removed again.
    const seen: string[] = ((window as any).__seen = []);
    const original = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      seen.push(`${this.localName}[${name}]=${value}`);
      original.call(this, name, value);
    };
    const form = document.createElement('form');
    form.id = 'f';
    const el = document.createElement(tag as string);
    el.setAttribute('aria-label', 'Secret');
    Object.assign(el, { name: 'secret' });
    for (const step of steps as object[]) Object.assign(el, step);
    form.append(el);
    document.getElementById('root')!.append(form);
  }, [tag, steps] as const);
  await settle(page);
}

const html = (page: Page) => page.evaluate(() => document.documentElement.outerHTML);
const shown = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLInputElement>('#f input')].map((i) => i.value).join(''));
const submitted = (page: Page) => page.evaluate(() => new FormData(document.getElementById('f') as HTMLFormElement).get('secret'));
const set = async (page: Page, tag: string, props: object) => {
  await page.evaluate(([tag, props]) => { Object.assign(document.querySelector(tag as string)!, props); }, [tag, props] as const);
  await settle(page);
};
/** Resets the form with a real reset button and waits for the task in which the host follows. */
const reset = async (page: Page) => {
  await page.evaluate(async () => {
    const button = document.createElement('button');
    button.type = 'reset';
    document.getElementById('f')!.append(button);
    button.click();
    button.remove();
    await new Promise((r) => setTimeout(r));
  });
  await settle(page);
};

for (const { tag, hide, attr } of FIELDS) {
  test.describe(tag, () => {
    for (const [name, steps] of [
      ['the value set first', [{ value: SECRET }, hide]],
      [`${Object.keys(hide)[0]} set first`, [hide, { value: SECRET }]],
    ] as const) {
      test(`a secret set before the first render, ${name}, is in no attribute, submits and resets`, async ({ page }) => {
        await mount(page, tag, steps);
        expect(await html(page)).not.toContain(SECRET);
        expect(await shown(page)).toBe(SECRET);
        expect(await submitted(page)).toBe(SECRET);

        await set(page, tag, { value: '445566' });
        expect(await html(page)).not.toContain('445566');
        expect(await submitted(page)).toBe('445566');

        // The second reset changes nothing on the host.
        for (let i = 0; i < 2; i++) {
          await reset(page);
          expect(await shown(page)).toBe(SECRET);
          expect(await submitted(page)).toBe(SECRET);
          await expect(page.locator(tag)).toHaveJSProperty('value', SECRET);
          expect(await html(page)).not.toContain(SECRET);
        }
        const seen = await page.evaluate(() => (window as any).__seen as string[]);
        expect(seen.filter((a) => a.includes(SECRET) || a.includes('445566'))).toEqual([]);
      });
    }

    test('a field switched to hidden takes its value out of every attribute', async ({ page }) => {
      await mount(page, tag, [{ value: SECRET }]);
      expect(await html(page)).toContain(SECRET);
      await set(page, tag, hide);
      expect(await html(page)).not.toContain(SECRET);
      expect(await submitted(page)).toBe(SECRET);
      await set(page, tag, { value: '445566' });
      await reset(page);
      expect(await submitted(page)).toBe(SECRET);
      expect(await html(page)).not.toContain(SECRET);
    });

    test('a cancelled reset changes nothing', async ({ page }) => {
      await mount(page, tag, [hide, { value: SECRET }]);
      await set(page, tag, { value: '445566' });
      await page.evaluate(() => document.getElementById('f')!.addEventListener('reset', (e) => e.preventDefault()));
      await reset(page);
      expect(await shown(page)).toBe('445566');
      await expect(page.locator(tag)).toHaveJSProperty('value', '445566');
    });

    test('a value attribute in the markup stays on the host and is not copied inside', async ({ page }) => {
      await load(page, '/blank');
      await page.evaluate((h) => { document.getElementById('root')!.innerHTML = h; }, `<form id="f"><${tag} aria-label="Secret" name="secret" ${attr} value="${SECRET}"></${tag}></form>`);
      await settle(page);
      await expect(page.locator(tag)).toHaveAttribute('value', SECRET);
      expect(await page.evaluate((t) => document.querySelector(t)!.innerHTML, tag)).not.toContain(SECRET);
      expect(await submitted(page)).toBe(SECRET);
    });
  });
}

for (const engine of ['turbo', 'morphdom', 'alpine'] as const) {
  for (const { tag, hide, attr } of FIELDS) {
    test(`${engine} morph: ${tag} keeps what is typed, its focus and its reset target, and shows none of it`, async ({ page }) => {
      await load(page, `/morph-${engine}`);
      const markup = (text: string) => `<form id="f"><p>${text}</p><${tag} id="s" aria-label="Secret" name="secret" ${attr}></${tag}></form>`;
      const morph = (text: string) => page.evaluate((h) => (window as any).__morph.morph(h), markup(text));
      await page.evaluate(() => (window as any).__morph.render('')); // starts the adapter
      // The first value is set as an application does, before the element renders.
      await page.evaluate(([tag, hide, secret]) => {
        const form = document.createElement('form');
        form.id = 'f';
        form.innerHTML = '<p>one</p>';
        const el = document.createElement(tag as string);
        Object.assign(el, hide, { value: secret, name: 'secret', id: 's' });
        el.setAttribute('aria-label', 'Secret');
        form.append(el);
        document.getElementById('root')!.append(form);
      }, [tag, hide, SECRET] as const);
      await settle(page);
      const first = page.locator('#s input').first();
      await first.focus();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('445566');
      const focused = () => page.evaluate(() => document.getElementById('s')!.contains(document.activeElement));
      await morph('two');
      expect(await focused()).toBe(true);
      expect(await submitted(page)).toBe('445566');
      expect(await html(page)).not.toContain('445566');
      expect(await html(page)).not.toContain(SECRET);

      // A morph that loses the native input: it is built again, without the secret.
      await page.evaluate(async () => {
        const el = document.getElementById('s') as any;
        el.querySelectorAll('input').forEach((i: Element) => i.remove());
        el.innerHTML = '';
        el.requestUpdate();
        await el.updateComplete;
      });
      await settle(page);
      await morph('three');
      expect(await submitted(page)).toBe('445566');
      expect(await html(page)).not.toContain(SECRET);
      await reset(page);
      expect(await submitted(page)).toBe(SECRET);
      expect(await shown(page)).toBe(SECRET);
      expect(await html(page)).not.toContain(SECRET);
    });
  }
}
