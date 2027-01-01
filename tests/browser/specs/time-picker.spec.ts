// SPDX-License-Identifier: MIT
//
// <void-time-picker>: what people type in both clocks, what is refused, the list, the keyboard, the form, a dialog,
// right-to-left pages, touch, and a server morph while somebody types.
import { test, expect, load, settle, expectPerceivable, type Page, type Locator } from '../helpers/test';
import { coarse } from '../helpers/pointers';

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate(async (h) => {
    const d = document.createElement('div');
    d.id = 'case';
    d.innerHTML = h;
    document.body.append(d);
    (window as any).log = [];
    for (const type of ['void-change', 'void-open', 'void-close']) {
      for (const el of d.querySelectorAll('void-time-picker')) {
        el.addEventListener(type, (e: any) => (window as any).log.push(type === 'void-change' ? e.detail : `${type}:${e.detail.reason}`));
      }
    }
    await (window as any).__settle(d);
  }, html);
}

const changes = (page: Page) => page.evaluate(() => (window as any).log.filter((x: any) => x.value !== undefined).map((x: any) => x.value));
const events = (page: Page) => page.evaluate(() => (window as any).log.filter((x: any) => typeof x === 'string'));
const picker = (page: Page) => page.locator('#t');
const field = (page: Page) => page.getByRole('combobox', { name: 'Start' });
const list = (page: Page) => page.locator('#t').getByRole('listbox');
const active = (page: Page) => field(page).evaluate((el) => document.getElementById(el.getAttribute('aria-activedescendant') ?? '')?.textContent ?? null);
/** The options that are in sight, from the first to the last. */
const inSight = (l: Locator) => l.evaluate((el) => {
  const box = el.getBoundingClientRect();
  return [...el.children].filter((o) => { const r = o.getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1; }).map((o) => (o as HTMLElement).dataset['time']);
});

const at = (attrs = '') => `<void-time-picker id="t" name="at" aria-label="Start" ${attrs}></void-time-picker>`;

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
});

test.describe('typing', () => {
  const typed: [string, string][] = [
    ['8:45', '08:45'], ['845', '08:45'], ['8.45', '08:45'], ['0845', '08:45'], ['08:45', '08:45'], ['8 45', '08:45'],
    ['8:45 pm', '20:45'], ['8:45PM', '20:45'], ['8:45 p.m.', '20:45'], ['845p', '20:45'], ['8p', '20:00'], ['8 am', '08:00'],
    ['20:45', '20:45'], ['2045', '20:45'], ['20:45 pm', '20:45'], ['8', '08:00'],
    // Midnight and noon.
    ['12 am', '00:00'], ['12:30am', '00:30'], ['0:00', '00:00'], ['00:30', '00:30'], ['12 pm', '12:00'], ['12:00', '12:00'], ['12:15', '12:15'],
  ];
  for (const [cycle, shown] of [['h12', { '08:45': '8:45 AM', '20:45': '8:45 PM', '00:00': '12:00 AM', '12:00': '12:00 PM' }], ['h23', { '08:45': '08:45', '20:45': '20:45', '00:00': '00:00', '12:00': '12:00' }]] as const) {
    test(`${cycle}: every way of writing a time is read on Enter, and the field shows it in its clock`, async ({ page }) => {
      await mount(page, at(`hour-cycle="${cycle}"`));
      for (const [text, value] of typed) {
        await page.evaluate(() => { (document.getElementById('t') as any).value = ''; });
        await settle(page);
        await field(page).fill(text);
        await field(page).press('Enter');
        await expect(picker(page), text).toHaveAttribute('value', value);
        const expected = (shown as Record<string, string>)[value];
        if (expected) await expect(field(page), text).toHaveValue(expected);
      }
      expect(await changes(page)).toEqual(typed.map(([, value]) => value));
    });

    test(`${cycle}: what is not a time is refused, kept and explained; a time clears it`, async ({ page }) => {
      await mount(page, at(`hour-cycle="${cycle}" value="09:00"`));
      for (const text of ['abc', '25:00', '24:00', '8:60', '8:5', '8:45 xm', '20:45 am', 'pm', '8:45:00']) {
        await field(page).fill(text);
        await page.keyboard.press('Tab');
        await expect(field(page), text).toHaveValue(text);
        await expect(field(page), text).toHaveAttribute('aria-invalid', 'true');
        await expect(field(page), text).toHaveAccessibleDescription(`Enter a time such as ${cycle === 'h12' ? '8:45 PM' : '20:45'}.`);
      }
      expect(await picker(page).evaluate((el: any) => [el.value, el.validity.badInput, el.checkValidity()])).toEqual(['09:00', true, false]);
      expect(await changes(page)).toEqual([]);
      await field(page).fill('10');
      await page.keyboard.press('Tab');
      await expect(field(page)).not.toHaveAttribute('aria-invalid', /.*/);
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(await changes(page)).toEqual(['10:00']);
    });
  }

  test('key by key: a space is typed, and Home and End move the caret', async ({ page }) => {
    await mount(page, at('hour-cycle="h12"'));
    await field(page).focus();
    await page.keyboard.type(':45 p');
    await page.keyboard.press('Home');
    await page.keyboard.type('8');
    await page.keyboard.press('End');
    await page.keyboard.type('m');
    await expect(field(page)).toHaveValue('8:45 pm');
    await expect(list(page)).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(picker(page)).toHaveAttribute('value', '20:45');
  });

  test('a minute outside the steps is taken, and the list opens beside it with nothing chosen', async ({ page }) => {
    await mount(page, at('hour-cycle="h23" step="60"'));
    await field(page).fill('14:07');
    await page.keyboard.press('Tab');
    await expect(picker(page)).toHaveAttribute('value', '14:07');
    await field(page).click();
    await expect(list(page).getByRole('option')).toHaveCount(24);
    await expect(list(page).getByRole('option', { selected: true })).toHaveCount(0);
    expect(await inSight(list(page))).toContain('14:00');
  });

  test('min and max: a typed time outside them is refused with the bound in the clock of the field', async ({ page }) => {
    await mount(page, at('hour-cycle="h12" min="09:00" max="17:30"'));
    await field(page).fill('8:59');
    await field(page).press('Enter');
    await expect(field(page)).toHaveAccessibleDescription('Choose 9:00 AM or a later time.');
    expect(await picker(page).evaluate((el: any) => el.validity.rangeUnderflow)).toBe(true);
    await field(page).fill('5:31p');
    await field(page).press('Enter');
    await expect(field(page)).toHaveAccessibleDescription('Choose 5:30 PM or an earlier time.');
    expect(await picker(page).evaluate((el: any) => el.validity.rangeOverflow)).toBe(true);
    // The other clock: the same refusal, written its way.
    await picker(page).evaluate((el) => el.setAttribute('hour-cycle', 'h23'));
    await expect(field(page)).toHaveAccessibleDescription('Choose 17:30 or an earlier time.');
    await expect(field(page)).toHaveValue('5:31p');
    for (const ok of ['9:00', '17:30']) {
      await field(page).fill(ok);
      await field(page).press('Enter');
    }
    expect(await changes(page)).toEqual(['09:00', '17:30']);
  });

  test('an emptied field clears the value', async ({ page }) => {
    await mount(page, at('value="09:00"'));
    await field(page).fill('');
    await page.keyboard.press('Tab');
    await expect(picker(page)).toHaveAttribute('value', '');
    expect(await changes(page)).toEqual(['']);
  });
});

test.describe('the clock', () => {
  test('changing it rewrites the text and the list, not the value, and fires nothing', async ({ page }) => {
    await mount(page, at('value="20:45" hour-cycle="h12"'));
    await expect(field(page)).toHaveValue('8:45 PM');
    await field(page).click();
    await expect(list(page).getByRole('option', { name: '9:00 PM', exact: true })).toBeVisible();
    await picker(page).evaluate((el) => el.setAttribute('hour-cycle', 'h23'));
    await expect(field(page)).toHaveValue('20:45');
    await expect(list(page).getByRole('option', { name: '21:00', exact: true })).toBeVisible();
    await expect(picker(page)).toHaveAttribute('value', '20:45');
    expect(await changes(page)).toEqual([]);
  });

  test('without it the locale decides: the language of the page, or `locale`', async ({ page }) => {
    await mount(page, at('value="20:45"') + `<p lang="de">${at('value="20:45"').replace('id="t"', 'id="de"')}</p>${at('value="20:45" locale="en-GB"').replace('id="t"', 'id="gb"')}${at('value="20:45" locale="ko-KR"').replace('id="t"', 'id="ko"')}${at('value="20:45:30" locale="nonsense!"').replace('id="t"', 'id="bad"')}`);
    const text = (id: string) => page.locator(`#${id} input`);
    await expect(text('t')).toHaveValue('8:45 PM');
    await expect(text('de')).toHaveValue('20:45');
    await expect(text('gb')).toHaveValue('20:45');
    // The word for the afternoon goes first, and is read there.
    await expect(text('ko')).toHaveValue('오후 8:45');
    await text('ko').fill('오전 9:10');
    await text('ko').press('Enter');
    await expect(page.locator('#ko')).toHaveAttribute('value', '09:10');
    await expect(text('bad')).toHaveValue('8:45 PM');
  });

  test('every language reads back the times it writes', async ({ page }) => {
    await mount(page, at());
    const wrong = await page.evaluate(async () => {
      const el = document.getElementById('t') as any;
      const input = () => el.querySelector('input') as HTMLInputElement;
      const out: string[] = [];
      for (const locale of ['en-US', 'en-GB', 'fr', 'fr-CA', 'de', 'es', 'es-MX', 'pt-BR', 'da', 'fi', 'bg', 'el', 'tr', 'ru', 'he', 'ar', 'ar-EG', 'fa', 'hi', 'bn', 'th', 'ja', 'ko', 'zh-CN', 'zh-TW', 'vi']) {
        for (const cycle of ['h12', 'h23']) {
          for (const time of ['00:00', '00:30', '05:05', '11:59', '12:00', '13:15', '18:40', '23:59']) {
            el.locale = locale; el.hourCycle = cycle; el.value = time;
            await el.updateComplete;
            const shown = input().value;
            el.value = '';
            await el.updateComplete;
            input().value = shown;
            input().dispatchEvent(new Event('input', { bubbles: true }));
            input().dispatchEvent(new Event('blur'));
            await el.updateComplete;
            if (el.value !== time) out.push(`${locale} ${cycle} ${time}: "${shown}" was read as "${el.value}"`);
          }
        }
      }
      return out;
    });
    expect(wrong).toEqual([]);
  });
});

test.describe('the list', () => {
  test('opens at the chosen time, holds a time every 30 minutes, and choosing one closes it', async ({ page }) => {
    await mount(page, at('hour-cycle="h12" value="15:00"'));
    await picker(page).getByRole('button').click();
    await expectPerceivable(list(page));
    await expect(list(page).getByRole('option')).toHaveCount(48);
    await expect(list(page).getByRole('option', { selected: true })).toHaveText('3:00 PM');
    const seen = await inSight(list(page));
    expect(seen).toContain('15:00');
    // In the middle, so that the times before and after it are in sight.
    expect(seen).toContain('14:00');
    expect(seen).toContain('16:00');
    await expect(field(page)).toBeFocused();
    await list(page).getByRole('option', { name: '4:00 PM', exact: true }).click();
    await expect(list(page)).toHaveCount(0);
    await expect(field(page)).toHaveValue('4:00 PM');
    await expect(field(page)).toBeFocused();
    expect(await changes(page)).toEqual(['16:00']);
    expect(await events(page)).toEqual(['void-open:trigger', 'void-close:select']);
  });

  for (const dir of ['ltr', 'rtl']) {
    test(`${dir}: only the chosen time has a check, drawn at the end of its row, and the list keeps its width`, async ({ page }) => {
      await page.evaluate((d) => { document.documentElement.dir = d; }, dir);
      await mount(page, at('hour-cycle="h12" value="15:00" locale="en-US"'));
      await field(page).click();
      const checked = () => list(page).getByRole('option').evaluateAll((rows) => rows.filter((o) => getComputedStyle(o, '::after').visibility === 'visible').map((o) => (o as HTMLElement).dataset['time']));
      expect(await checked()).toEqual(['15:00']);
      const width = (await list(page).boundingBox())!.width;
      const row = list(page).getByRole('option', { selected: true });
      // What differs between the row with its check and without it: where that is, as a share of the row's width.
      const shot = async () => (await row.screenshot({ animations: 'disabled' })).toString('base64');
      const [drawn, plain] = [await shot(), await (async () => {
        await page.addStyleTag({ content: '.void-time-picker-option::after { visibility: hidden !important; }' });
        return shot();
      })()];
      const [from, to] = await page.evaluate(async (shots) => {
        const [a, b] = await Promise.all(shots.map(async (b64) => {
          const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
          const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
          ctx.drawImage(bitmap, 0, 0);
          return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        }));
        const xs: number[] = [];
        for (let i = 0; i < a!.data.length; i += 4) if (Math.abs(a!.data[i]! - b!.data[i]!) > 40) xs.push((i / 4) % a!.width);
        return [Math.min(...xs) / a!.width, Math.max(...xs) / a!.width];
      }, [drawn, plain]);
      if (dir === 'ltr') expect(from).toBeGreaterThan(0.7);
      else expect(to).toBeLessThan(0.3);
      await picker(page).evaluate((el: any) => { el.value = '15:10'; });
      await settle(page);
      await expect(list(page).getByRole('option', { selected: true })).toHaveCount(0);
      expect((await list(page).boundingBox())!.width).toBe(width);
    });
  }

  test('without a time it opens at the one nearest to now', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 5, 15, 16, 50));
    await mount(page, at('hour-cycle="h23"'));
    await field(page).press('ArrowDown');
    expect(await active(page)).toBe('17:00');
    expect(await inSight(list(page))).toContain('17:00');
  });

  test('has no time before min or after max, and follows step', async ({ page }) => {
    await mount(page, at('hour-cycle="h23" min="09:10" max="11:00" step="15"'));
    await field(page).click();
    await expect(list(page).getByRole('option')).toHaveText(['09:15', '09:30', '09:45', '10:00', '10:15', '10:30', '10:45', '11:00']);
  });

  test('does not open when min and max leave no time to list; a time can still be typed', async ({ page }) => {
    await mount(page, at('hour-cycle="h23" min="09:05" max="09:20"'));
    await field(page).click();
    await expect(list(page)).toHaveCount(0);
    await field(page).fill('9:10');
    await field(page).press('Enter');
    await expect(picker(page)).toHaveAttribute('value', '09:10');
  });

  test('is whole in a dialog that clips, and Escape closes the list before the dialog', async ({ page }) => {
    await mount(page, `<void-dialog id="d"><void-dialog-title>Move</void-dialog-title><void-dialog-body>${at('hour-cycle="h12" value="09:00"')}</void-dialog-body></void-dialog>`);
    await page.locator('#d').evaluate((d: any) => { d.open = true; });
    await settle(page);
    await field(page).click();
    await expectPerceivable(list(page));
    const box = (await list(page).boundingBox())!;
    const dialog = (await page.locator('#d [part=surface]').boundingBox())!;
    expect(box.y + box.height, 'the list goes past the dialog').toBeGreaterThan(dialog.y + dialog.height);
    const last = list(page).getByRole('option').filter({ hasText: (await inSight(list(page))).at(-1)!.replace(/^0?(\d+):(\d+)$/, '$1:$2') }).first();
    await expectPerceivable(last);
    await page.keyboard.press('Escape');
    await expect(list(page)).toHaveCount(0);
    await expect(page.locator('#d')).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(page.locator('#d')).not.toHaveAttribute('open', /.*/);
  });

  test('on a right-to-left page the field keeps AM and PM after the time, and the button is on the left', async ({ page }) => {
    await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
    await mount(page, `<div style="width: 14rem">${at('hour-cycle="h12" value="20:45" locale="en-US"')}</div>`);
    const input = (await field(page).boundingBox())!;
    const button = (await picker(page).getByRole('button').boundingBox())!;
    expect(button.x + button.width / 2).toBeLessThan(input.x + input.width / 2);
    await expect(field(page)).toHaveCSS('text-align', 'right');
    await expect(field(page)).toHaveCSS('unicode-bidi', 'plaintext');
    await field(page).click();
    await expectPerceivable(list(page));
    const l = (await list(page).boundingBox())!;
    expect(Math.abs(l.x + l.width - (input.x + input.width))).toBeLessThanOrEqual(1);
    // `8:45 PM` reads from left to right in the row too: the digits stand before the letters.
    const [time, word] = await list(page).getByRole('option', { name: '9:00 PM', exact: true }).evaluate((o) => {
      const text = o.querySelector('bdi')!.firstElementChild?.firstChild ?? [...o.querySelector('bdi')!.childNodes].find((n) => n.nodeType === 3 && n.textContent!.trim())!;
      const x = (from: number, to: number) => { const r = document.createRange(); r.setStart(text, from); r.setEnd(text, to); return r.getBoundingClientRect().x; };
      return [x(0, 4), x(5, 7)];
    });
    expect(time).toBeLessThan(word);
  });
});

test.describe('keyboard and screen reader', () => {
  test('arrow keys walk the list from the chosen time and wrap; Enter chooses; focus stays in the field', async ({ page }) => {
    await mount(page, at('hour-cycle="h23" value="23:00"'));
    await field(page).focus();
    await page.keyboard.press('ArrowDown');
    await expect(field(page)).toHaveAttribute('aria-expanded', 'true');
    expect(await active(page)).toBe('23:00');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => active(page)).toBe('00:00');
    expect(await inSight(list(page))).toContain('00:00');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect.poll(() => active(page)).toBe('22:30');
    await expect(field(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(field(page)).toHaveValue('22:30');
    await expect(list(page)).toHaveCount(0);
    expect(await changes(page)).toEqual(['22:30']);
  });

  test('the time the arrow keys are on has the fill of a hovered one, with the focus ring, and no check', async ({ page }) => {
    await mount(page, at('hour-cycle="h23" value="09:00"'));
    await field(page).press('ArrowDown');
    await field(page).press('ArrowDown');
    const row = list(page).getByRole('option', { name: '09:30', exact: true });
    await expect(row).toHaveAttribute('data-active', '');
    await expect(row).toHaveCSS('outline-style', 'solid');
    const fill = async (l: Locator) => { await expect.poll(() => l.evaluate((el) => el.getAnimations().length)).toBe(0); return l.evaluate((el) => getComputedStyle(el).backgroundColor); };
    const active = await fill(row);
    const hovered = list(page).getByRole('option', { name: '10:00', exact: true });
    await hovered.hover();
    expect(await fill(hovered)).toBe(active);
    await expect(hovered).toHaveCSS('outline-style', 'none');
    expect(await row.evaluate((el) => getComputedStyle(el, '::after').visibility)).toBe('hidden');
  });

  test('typing after the arrow keys: Enter takes the text and closes the list', async ({ page }) => {
    await mount(page, at('hour-cycle="h23" value="10:00"'));
    await field(page).focus();
    await page.keyboard.press('ArrowDown');
    await field(page).fill('13:20');
    expect(await active(page)).toBeNull();
    await page.keyboard.press('Enter');
    await expect(picker(page)).toHaveAttribute('value', '13:20');
    await expect(list(page)).toHaveCount(0);
  });

  test('Alt with the arrow keys opens and closes; Enter opens; Tab takes the text and closes', async ({ page }) => {
    await mount(page, at('hour-cycle="h23"') + '<button id="after">After</button>');
    await field(page).focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expect(list(page)).toBeVisible();
    expect(await active(page)).toBeNull();
    await page.keyboard.press('Alt+ArrowUp');
    await expect(list(page)).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(list(page)).toBeVisible();
    await page.keyboard.type('7:15');
    await page.keyboard.press('Tab');
    await expect(page.locator('#after')).toBeFocused();
    await expect(list(page)).toHaveCount(0);
    await expect(picker(page)).toHaveAttribute('value', '07:15');
  });

  test('the accessibility tree: a combobox named by its void-field, with a named list of options', async ({ page }) => {
    await mount(page, `<void-field label="Start"><void-time-picker id="t" hour-cycle="h12" value="09:00" min="08:30" max="09:30" required></void-time-picker><void-field-helper>Local time</void-field-helper></void-field>`);
    await expect(field(page)).toHaveAccessibleDescription(/Local time/);
    await field(page).click();
    await expect(page.locator('#t')).toMatchAriaSnapshot(`
      - combobox "Start" [expanded]: 9:00 AM
      - button "Toggle list of times"
      - listbox "Choose time":
        - option "8:30 AM"
        - option "9:00 AM" [selected]
        - option "9:30 AM"
    `);
  });

  test('keys can be rebound', async ({ page }) => {
    await mount(page, at(`hour-cycle="h23" value="10:00" keys='{"next":["Control+j"]}'`));
    await field(page).focus();
    await page.keyboard.press('ArrowDown');
    await expect(list(page)).toHaveCount(0);
    await page.keyboard.press('Control+j');
    await expect(list(page)).toBeVisible();
  });
});

test.describe('form', () => {
  test('submits HH:MM in 24 hours, resets to what the markup says, and blocks a refused or missing time', async ({ page }) => {
    await mount(page, `<form id="f">${at('hour-cycle="h12" value="20:45" required')}</form>`);
    const data = () => page.evaluate(() => new FormData(document.getElementById('f') as HTMLFormElement).getAll('at'));
    const valid = () => page.evaluate(() => (document.getElementById('f') as HTMLFormElement).checkValidity());
    expect(await data()).toEqual(['20:45']);
    await field(page).fill('9:30');
    await page.keyboard.press('Tab');
    expect(await data()).toEqual(['09:30']);
    await field(page).fill('nine');
    await page.keyboard.press('Tab');
    expect(await valid()).toBe(false);
    await page.evaluate(() => (document.getElementById('f') as HTMLFormElement).reset());
    await expect(field(page)).toHaveValue('8:45 PM');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(await data()).toEqual(['20:45']);
    expect(await valid()).toBe(true);
    await field(page).fill('');
    await page.keyboard.press('Tab');
    expect(await valid()).toBe(false);
  });

  test('an error the author wrote is left alone', async ({ page }) => {
    await mount(page, at('value="09:00" error="Taken"'));
    await expect(field(page)).toHaveAccessibleDescription('Taken');
    await field(page).fill('10:00');
    await field(page).press('Enter');
    await expect(picker(page)).toHaveAttribute('error', 'Taken');
  });

  test('disabled: does not open and submits nothing', async ({ page }) => {
    await mount(page, `<form id="f">${at('value="09:00" disabled')}</form>`);
    await field(page).click({ force: true });
    await picker(page).getByRole('button').click({ force: true });
    await expect(list(page)).toHaveCount(0);
    expect(await page.evaluate(() => [...new FormData(document.getElementById('f') as HTMLFormElement)])).toEqual([]);
  });
});

for (const engine of ['turbo', 'morphdom', 'alpine']) {
  test(`${engine}: a server morph while somebody types keeps the text, and the open list`, async ({ page }) => {
    await load(page, `/morph-${engine}`);
    const html = (value: string, note: string) => `<p>${note}</p><void-field label="Start"><void-time-picker id="t" hour-cycle="h12" value="${value}"></void-time-picker></void-field>`;
    await page.evaluate((h) => (window as any).__morph.render(h), html('09:00', 'one'));
    await settle(page);
    await field(page).click();
    await field(page).fill('');
    await page.keyboard.type('8:4');
    await page.evaluate((h) => (window as any).__morph.morph(h), html('09:30', 'two'));
    await settle(page);
    await expect(page.locator('#root p')).toHaveText('two');
    await expect(field(page)).toHaveValue('8:4');
    await expect(field(page)).toBeFocused();
    await expect(list(page)).toBeVisible();
    await page.keyboard.type('5 pm');
    await page.keyboard.press('Enter');
    await expect(field(page)).toHaveValue('8:45 PM');
    await expect(picker(page)).toHaveAttribute('value', '20:45');
  });
}

coarse('touch: the button opens the list without the on-screen keyboard, rows are 44px high, and a tap chooses', async ({ page }) => {
  await load(page, '/blank');
  await mount(page, at('hour-cycle="h23" value="09:00"'));
  await picker(page).getByRole('button').tap();
  await expectPerceivable(list(page));
  await expect(field(page)).not.toBeFocused();
  const row = list(page).getByRole('option', { name: '10:00', exact: true });
  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await row.tap();
  await expect(picker(page)).toHaveAttribute('value', '10:00');
  await expect(list(page)).toHaveCount(0);
});
