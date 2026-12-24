// SPDX-License-Identifier: MIT
//
// Modern Web Guidance on form controls (select, slider, switch, button group,
// validation feedback), on shadow roots and their styling, and on untrusted
// HTML and Trusted Types, on the elements of @voidable/ui. A test is named after
// the id of its recommendation in ../manifest.json, which holds the full text;
// what an existing spec already proves is mapped there and not repeated here.
import { createRequire } from 'node:module';
import { test, expect, load, settle, expectedFailure, type Locator, type Page } from '../../helpers/test';

const require = createRequire(import.meta.url);
const tags: string[] = require('@voidable/ui/custom-elements.json').modules.flatMap((m: any) => (m.declarations ?? []).flatMap((d: any) => d.tagName ?? []));

const mount = async (page: Page, html: string, path = '/blank') => {
  await load(page, path);
  await page.evaluate((html) => (document.getElementById('root')!.innerHTML = html), html);
  await settle(page);
};
/** Compares settled styles: a running transition would show a colour on its way. */
const still = (page: Page) => page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
/** The colour of the theme's `token`, as computed. */
const token = (page: Page, name: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('i');
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }, name);
const border = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).borderTopColor);
/** The colours painted at points of the viewport, and the contrast of each with the first. */
const painted = async (page: Page, points: [number, number][]) => {
  const png = (await page.screenshot({ scale: 'css' })).toString('base64');
  return page.evaluate(
    async ([png, points]) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const cx = canvas.getContext('2d')!;
      cx.drawImage(image, 0, 0);
      const colors = points.map(([x, y]) => [...cx.getImageData(Math.round(x), Math.round(y), 1, 1).data]);
      return colors.map((c) => (window as any).__color.ratio(c, colors[0]) as number);
    },
    [png, points] as const,
  );
};

test.describe('validation feedback', () => {
  const FORM = `<form>
    <void-field label="Email"><void-input id="email" type="email" name="email" required></void-input></void-field>
    <void-field label="Country"><void-select id="country"><select name="country" required><option value="">Choose</option><option value="nz">New Zealand</option></select></void-select></void-field>
    <void-field label="Note"><void-input id="note" name="note"></void-input></void-field>
    <button id="go">Save</button></form>`;
  const email = (page: Page) => page.locator('#email input');
  const country = (page: Page) => page.locator('#country select');
  test.beforeEach(async ({ page }) => {
    await mount(page, FORM);
    await still(page);
    await page.evaluate(() => document.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault()));
  });

  test('validate-input-after-interaction/690975e3: required fields are neutral on load and after they are only visited', async ({ page }) => {
    const neutral = await border(page.locator('#note input'));
    expect(neutral).not.toBe(await token(page, '--void-color-error'));
    expect(await border(email(page))).toBe(neutral);
    expect(await border(country(page))).toBe(neutral);
    await email(page).focus();
    await country(page).focus();
    await page.locator('#go').focus();
    await settle(page);
    expect(await border(email(page))).toBe(neutral);
    expect(await border(country(page))).toBe(neutral);
  });

  test('required-field-feedback/f68716e4: a required field that was filled and emptied is drawn as an error when the user leaves it', async ({ page }) => {
    expectedFailure('untracked:native-invalid-not-drawn', 'aria-invalid is set and the border stays neutral');
    await email(page).focus();
    await page.keyboard.type('a');
    await page.keyboard.press('Backspace');
    await page.locator('#go').focus();
    await expect(email(page)).toHaveAttribute('aria-invalid', 'true');
    expect(await border(email(page))).toBe(await token(page, '--void-color-error'));
  });

  test('required-field-feedback/33972538: a blocked submit draws every empty required field as an error', async ({ page }) => {
    expectedFailure('untracked:native-invalid-not-drawn', 'the borders stay neutral');
    await page.locator('#go').click();
    await expect(email(page)).toBeFocused();
    await page.locator('#go').focus();
    const error = await token(page, '--void-color-error');
    expect([await border(email(page)), await border(country(page))]).toEqual([error, error]);
  });

  test('select-menu-interaction/e211d2da: a required select is drawn as an error after a blocked submit, until an option is chosen', async ({ page }) => {
    expectedFailure('untracked:native-invalid-not-drawn', 'the border of the select stays neutral');
    await email(page).fill('ada@example.com');
    await page.locator('#go').click();
    await expect(country(page)).toBeFocused();
    await page.locator('#go').focus();
    const error = await token(page, '--void-color-error');
    expect(await border(country(page))).toBe(error);
    await country(page).selectOption('nz');
    await settle(page);
    expect(await border(country(page))).not.toBe(error);
  });

  test('select-menu-interaction/27d5eee1: a select, a number input and a checkbox left empty by a blocked submit are exposed as invalid', async ({ page }) => {
    expectedFailure('untracked:native-validation-not-exposed', 'only the text controls and the form-associated ones write aria-invalid');
    await mount(page, `<form><void-select id="s"><select name="s" required aria-label="S"><option value="">Choose</option><option value="a">A</option></select></void-select>
      <void-number-input id="n" name="n" aria-label="N" required></void-number-input><void-checkbox id="c" name="c" required>C</void-checkbox><button id="go">Save</button></form>`);
    const controls = [page.getByRole('combobox', { name: 'S' }), page.getByRole('spinbutton', { name: 'N' }), page.getByRole('checkbox', { name: 'C' })];
    for (const control of controls) await expect(control).not.toHaveAttribute('aria-invalid', 'true');
    await page.locator('#go').click();
    await expect(controls[0]).toBeFocused();
    await settle(page);
    expect(await Promise.all(controls.map((c) => c.getAttribute('aria-invalid')))).toEqual(['true', 'true', 'true']);
  });

  test('select-menu-interaction/458da7f7: the theme draws nothing from :invalid, which matches before the user did anything', async ({ page }) => {
    const { count, offenders } = await page.evaluate(() => {
      const selectors: string[] = [];
      const walk = (list: CSSRuleList) => {
        for (const rule of list) {
          if (rule instanceof CSSStyleRule) selectors.push(rule.selectorText);
          if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
          if (rule instanceof CSSImportRule && rule.styleSheet) walk(rule.styleSheet.cssRules);
        }
      };
      for (const sheet of document.styleSheets) walk(sheet.cssRules);
      return { count: selectors.length, offenders: selectors.filter((s) => /:invalid\b/.test(s)) };
    });
    expect(count).toBeGreaterThan(1000);
    expect(offenders).toEqual([]);
  });

  test('select-menu-interaction/cd572c0d: a select in a field with an error is invalid and described by the message, and only then', async ({ page }) => {
    const setError = async (error: string) => {
      await page.evaluate((error) => ((document.querySelector('void-field[label="Country"]') as any).error = error), error);
      await settle(page);
    };
    await expect(country(page)).not.toHaveAttribute('aria-invalid', 'true');
    await expect(country(page)).toHaveAccessibleDescription('');
    await setError('Choose a country');
    await expect(country(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(country(page)).toHaveAccessibleDescription('Choose a country');
    await setError('');
    await expect(country(page)).not.toHaveAttribute('aria-invalid', 'true');
    await expect(country(page)).toHaveAccessibleDescription('');
  });

  test('required-field-feedback/09461bc8: an error is a visible sentence beside the error border, not a colour alone', async ({ page }) => {
    const field = page.locator('void-field[label="Email"]');
    await field.evaluate((el: any) => (el.error = 'Enter an e-mail address'));
    await settle(page);
    await expect(field.getByText('Enter an e-mail address')).toBeVisible();
    expect(await border(email(page))).toBe(await token(page, '--void-color-error'));
  });
});

test.describe('select', () => {
  const SELECT = `<form id="f"><void-field label="Country"><void-select id="s"><select name="country">
    <option value="au">Australia</option><option value="nz" selected>New Zealand</option><option value="fj">Fiji</option></select></void-select></void-field></form>`;
  const select = (page: Page) => page.locator('#s select');
  /** Whether this engine lets CSS draw the list. Where it does not, the list is the system's. */
  const drawn = (page: Page) => page.evaluate(() => CSS.supports('appearance', 'base-select'));

  for (const scheme of ['dark', 'light']) {
    test(`branded-select-styling/${scheme === 'dark' ? '59f75cb7' : '901c4f6e'}: the list is a panel of the theme with readable options (${scheme})`, async ({ page }) => {
      await mount(page, SELECT, `/blank?theme=${scheme}`);
      if (!(await drawn(page))) {
        await expect(select(page)).toHaveCSS('appearance', 'none');
        return;
      }
      await expect(select(page)).toHaveCSS('appearance', 'base-select');
      const look = await select(page).evaluate((el) => {
        const { rgba, over, bgOf, ratio } = (window as any).__color;
        const picker = getComputedStyle(el, '::picker(select)');
        const panel = over(rgba(picker.backgroundColor), bgOf(document.body));
        const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        const probe = document.createElement('i');
        probe.style.color = 'var(--void-float-surface)';
        document.body.append(probe);
        const surface = getComputedStyle(probe).color;
        probe.remove();
        return {
          appearance: picker.appearance,
          border: parseFloat(picker.borderTopWidth) > 0 && picker.borderTopStyle,
          shadow: picker.boxShadow !== 'none',
          surface: picker.backgroundColor === surface && token('--void-float-surface') !== '',
          text: Math.min(...[...el.querySelectorAll('option')].map((o) => ratio(over(rgba(getComputedStyle(o).color), panel), panel))),
        };
      });
      expect(look).toEqual({ appearance: 'base-select', border: 'solid', shadow: true, surface: true, text: expect.any(Number) });
      expect(look.text).toBeGreaterThanOrEqual(4.5);
    });
  }

  test('animated-select-picker/2286d5c7: the chosen option has a tick and a heavier weight', async ({ page }) => {
    await mount(page, SELECT);
    const option = (value: string) =>
      select(page).locator(`option[value="${value}"]`).evaluate((o) => ({ checked: o.matches(':checked'), weight: Number(getComputedStyle(o).fontWeight), tick: getComputedStyle(o, '::checkmark').display }));
    if (!(await drawn(page))) return expect((await option('nz')).checked).toBe(true); // The system marks it.
    const [chosen, other] = [await option('nz'), await option('au')];
    expect(chosen.checked).toBe(true);
    expect(chosen.weight).toBeGreaterThan(other.weight);
    expect(chosen.tick).not.toBe('none');
  });

  test('animated-select-picker/9eb5d49b: the select opens, chooses and is styled without the script of the library', async ({ page, allowPageErrors }) => {
    allowPageErrors.value = true; // The refused script is logged.
    await page.route('**/build/ui.js', (route) => route.abort());
    await page.route('**/blank', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(/<main[^>]*><\/main>/, `<main id="root">${SELECT}</main>`) });
    });
    await page.goto('/blank');
    expect(await page.evaluate(() => customElements.get('void-select'))).toBeUndefined();
    await expect(select(page)).toHaveCSS('appearance', (await drawn(page)) ? 'base-select' : 'none');
    if (await drawn(page)) {
      await select(page).click();
      await select(page).locator('option[value="fj"]').click();
    } else await select(page).selectOption('fj');
    await expect(select(page)).toHaveValue('fj');
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });
    test('animated-select-picker/007adbe9: opening the list runs no animation', async ({ page }) => {
      await mount(page, SELECT);
      await select(page).click();
      const slow = await page.evaluate(() =>
        document.getAnimations().filter((a) => Number(a.effect?.getComputedTiming().duration) > 50).map((a) => `${(a.effect as KeyframeEffect).target?.localName} ${(a as CSSTransition).transitionProperty}`),
      );
      expect(slow).toEqual([]);
      const css = await select(page).evaluate((el) => getComputedStyle(el).transitionDuration.split(',').map(parseFloat));
      expect(Math.max(...css)).toBeLessThanOrEqual(0.05);
      await page.keyboard.press('Escape');
    });
  });
});

test.describe('slider', () => {
  const SLIDER = (attrs: string, dir = 'ltr') => `<div dir="${dir}" style="width: 400px; padding: 40px"><void-slider id="s" aria-label="Volume" ${attrs}></void-slider></div>`;
  const track = async (page: Page) => (await page.locator('#s input').boundingBox())!;

  test('slider/230963e8: the slider is one native range input and nothing else that takes input', async ({ page }) => {
    await mount(page, SLIDER('value="40" show-value'));
    const found = await page.locator('#s').evaluate((el) => ({
      native: [...el.querySelectorAll('input')].map((i) => i.type),
      others: [el, ...el.querySelectorAll('*')].filter((n) => n.localName !== 'input' && (n.hasAttribute('role') || n.hasAttribute('tabindex') || n.matches('button, a, select'))).length,
    }));
    expect(found).toEqual({ native: ['range'], others: 0 });
    await page.locator('#s input').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#s')).toHaveJSProperty('value', 41);
  });

  test('slider/8e0457f0: thumb and track are drawn through the pseudo-elements of the engine, and hold no content', async ({ page }) => {
    await mount(page, SLIDER('value="40"'));
    await expect(page.locator('#s input')).toHaveCSS('appearance', 'none');
    const rules = await page.evaluate(() => {
      const out: { selector: string; content: string; width: string }[] = [];
      const walk = (list: CSSRuleList) => {
        for (const rule of list) {
          if (rule instanceof CSSStyleRule && /void-slider.*::-(webkit-slider|moz-range)/.test(rule.selectorText)) out.push({ selector: rule.selectorText, content: rule.style.content, width: rule.style.width });
          if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
        }
      };
      for (const sheet of document.styleSheets) walk(sheet.cssRules);
      return out;
    });
    // An engine drops a rule whose pseudo-element it does not know: these are the ones it uses.
    expect(rules.some((r) => /(slider|range)-thumb$/.test(r.selector) && r.width)).toBe(true);
    expect(rules.filter((r) => r.content)).toEqual([]);
  });

  test('slider/1f95f45f: the whole track is visible against the page, dark and light', async ({ page }) => {
    expectedFailure('untracked:slider-track-contrast', 'the part of the track after the thumb is drawn with the divider colour');
    const rest: number[] = [];
    for (const scheme of ['dark', 'light']) {
      await mount(page, SLIDER('value="20"'), `/blank?theme=${scheme}`);
      const { x, y, width, height } = await track(page);
      rest.push((await painted(page, [[x + width * 0.7, y - 20], [x + width * 0.7, y + height / 2]]))[1]);
    }
    expect(Math.min(...rest), `contrast ${rest}`).toBeGreaterThanOrEqual(3);
  });

  test('slider/00a03e27: keyboard focus draws a ring of 3:1 around the thumb', async ({ page }) => {
    await mount(page, SLIDER('value="50"'));
    await still(page);
    const { x, y, width, height } = await track(page);
    // Above the centred thumb: 8px of thumb, 2px of offset, then the ring.
    const cy = y + height / 2;
    const ring = async () => {
      const at = [9, 10, 11, 12].map((d): [number, number] => [x + width / 2, cy - d]);
      const [, ...ratios] = await painted(page, [[x + width / 2, y - 30], ...at]);
      return Math.max(...ratios);
    };
    expect(await ring()).toBeLessThan(1.5);
    await page.keyboard.press('Tab');
    await expect(page.locator('#s input')).toBeFocused();
    await expect.poll(ring).toBeGreaterThanOrEqual(3);
  });

  for (const dir of ['ltr', 'rtl']) {
    test(`slider/${dir === 'ltr' ? '701eaea2' : '850ea531'}: the filled part runs from the start edge to the thumb (${dir})`, async ({ page }) => {
      await mount(page, SLIDER('min="100" max="300" value="150"', dir));
      const { x, y, width, height } = await track(page);
      const at = (part: number): [number, number] => [x + width * (dir === 'ltr' ? part : 1 - part), y + height / 2];
      const [, filled, rest] = await painted(page, [[x + width / 2, y - 20], at(0.12), at(0.4)]);
      expect(filled).toBeGreaterThan(3);
      expect(filled).toBeGreaterThan(rest * 2);
    });
  }
});

test.describe('switch and segments', () => {
  test('switch/583f46c6: toggling changes the state and the fill of the track', async ({ page }) => {
    await mount(page, '<void-switch id="s">Alerts</void-switch>');
    await still(page);
    const control = page.getByRole('switch', { name: 'Alerts' });
    const fill = () => page.locator('#s .void-switch-track').evaluate((el) => getComputedStyle(el).backgroundColor);
    const off = await fill();
    await expect(control).not.toBeChecked();
    await control.click();
    await expect(control).toBeChecked();
    expect(await fill()).not.toBe(off);
    await control.click();
    await expect(control).not.toBeChecked();
    expect(await fill()).toBe(off);
  });

  for (const scheme of ['dark', 'light']) {
    test(`switch/${scheme === 'dark' ? 'c3edf6f2' : '8f859041'}: keyboard focus draws an outline of 3:1 around the track (${scheme})`, async ({ page }) => {
      await mount(page, '<void-switch id="s">Alerts</void-switch>', `/blank?theme=${scheme}`);
      const outline = () =>
        page.locator('#s .void-switch-track').evaluate((el) => {
          const cs = getComputedStyle(el);
          const { rgba, over, bgOf, ratio } = (window as any).__color;
          const behind = bgOf(document.getElementById('s'));
          return cs.outlineStyle === 'none' || !parseFloat(cs.outlineWidth) ? 0 : (ratio(over(rgba(cs.outlineColor), behind), behind) as number);
        });
      expect(await outline()).toBe(0);
      await page.keyboard.press('Tab');
      await expect(page.locator('#s')).toBeFocused();
      expect(await outline()).toBeGreaterThanOrEqual(3);
    });
  }

  test('button-group/aa554436: the chosen, the hovered and the focused segment each look different', async ({ page }) => {
    await mount(page, `<void-segmented-control value="a" aria-label="View">${['a', 'b', 'c'].map((v) => `<void-segmented-control-item value="${v}">${v}</void-segmented-control-item>`).join('')}</void-segmented-control>`);
    await still(page);
    const look = (value: string) =>
      page.locator(`void-segmented-control-item[value="${value}"]`).evaluate((el) => {
        const cs = getComputedStyle(el);
        return { paint: [cs.backgroundColor, cs.color, cs.boxShadow].join(' '), ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 };
      });
    const rest = await look('b');
    expect(await look('c')).toEqual(rest);
    expect((await look('a')).paint).not.toBe(rest.paint);
    await page.locator('void-segmented-control-item[value="b"]').hover();
    expect((await look('b')).paint).not.toBe(rest.paint);
    await page.mouse.move(0, 0);
    await page.keyboard.press('Tab');
    await expect(page.locator('void-segmented-control-item[value="a"]')).toBeFocused();
    expect((await look('a')).ring).toBe(true);
    expect((await look('b')).ring).toBe(false);
  });

  test('brand-consistent-forms/c4cfad4b: native controls and scrollbars follow the colour scheme of the page', async ({ page }) => {
    const scheme = () => page.locator('#s select').evaluate((el) => getComputedStyle(el).colorScheme);
    const html = '<void-select id="s"><select aria-label="S"><option>A</option></select></void-select>';
    for (const system of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: system });
      await mount(page, html, '/blank?theme=none');
      expect(await scheme(), `the system prefers ${system}`).toBe(system);
    }
    await mount(page, html, '/blank?theme=light');
    expect(await scheme(), 'data-theme="light" on a dark system').toBe('light');
  });
});

test.describe('shadow roots', () => {
  const DIALOG = `<void-dialog id="d"><void-dialog-title>Profile</void-dialog-title><void-dialog-body><p id="text">Body</p></void-dialog-body></void-dialog>`;

  test('shadow-dom/b31ab756: what the author writes stays a light child and is shown through the slot', async ({ page }) => {
    await mount(page, DIALOG);
    const found = await page.locator('#d').evaluate((d: any) => ({
      children: [...d.children].map((c: Element) => `${c.localName} ${c.assignedSlot?.getRootNode() === d.shadowRoot}`),
      copied: d.shadowRoot.textContent.includes('Body'),
    }));
    expect(found).toEqual({ children: ['void-dialog-title true', 'void-dialog-body true'], copied: false });
    await page.evaluate(() => ((document.getElementById('d') as any).open = true));
    await expect(page.locator('#text')).toBeVisible();
  });

  test('shadow-dom/c3176cde: a part added or removed after the upgrade changes the name of the dialog', async ({ page }) => {
    await mount(page, '<void-dialog id="d" open aria-label="Fallback"><void-dialog-body>Body</void-dialog-body></void-dialog>');
    await expect(page.getByRole('dialog', { name: 'Fallback', exact: true })).toBeVisible();
    await page.evaluate(() => {
      const d = document.getElementById('d')!;
      d.removeAttribute('aria-label');
      const title = document.createElement('void-dialog-title');
      title.textContent = 'Late title';
      d.prepend('\n  ', title);
    });
    await expect(page.getByRole('dialog', { name: 'Late title', exact: true })).toBeVisible();
    await page.evaluate(() => {
      document.querySelector('void-dialog-title')!.remove();
      document.getElementById('d')!.setAttribute('aria-label', 'Again');
    });
    await expect(page.getByRole('dialog', { name: 'Again', exact: true })).toBeVisible();
  });

  test('prerendering-custom-elements/ac83e32b: a dialog upgrades around an existing shadow root, and after a move one click closes it once', async ({ page }) => {
    await load(page, '/blank');
    const kept = await page.evaluate(async () => {
      // The host is created in a document without the definition, as a parsed page has it before the script.
      const inert = document.implementation.createHTMLDocument('');
      const host = inert.createElement('void-dialog');
      host.id = 'd';
      host.innerHTML = '<void-dialog-title>Profile</void-dialog-title><void-dialog-body>Body</void-dialog-body>';
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = '<dialog part="surface"><button type="button" part="close">&times;</button><slot></slot></dialog>';
      const native = root.querySelector('dialog');
      document.getElementById('root')!.append(host);
      await (window as any).__settle();
      const w = window as any;
      w.closes = 0;
      host.addEventListener('void-close', () => w.closes++);
      const elsewhere = document.createElement('div');
      document.body.append(elsewhere);
      elsewhere.append(host);
      return { upgraded: host instanceof customElements.get('void-dialog')!, same: host.shadowRoot === root && root.querySelector('dialog') === native, dialogs: root.querySelectorAll('dialog').length };
    });
    expect(kept).toEqual({ upgraded: true, same: true, dialogs: 1 });
    await page.evaluate(() => ((document.getElementById('d') as any).open = true));
    await page.locator('#d').getByRole('button').click();
    await expect(page.locator('#d')).toHaveJSProperty('open', false);
    expect(await page.evaluate(() => (window as any).closes)).toBe(1);
  });

  test('styling-web-components/deb07d5a: no shadow stylesheet uses :host-context()', async ({ page }) => {
    await load(page, '/kitchen');
    const css = await page.evaluate(() =>
      [...document.querySelectorAll('*')].flatMap((el) =>
        el.shadowRoot ? [...el.shadowRoot.adoptedStyleSheets, ...el.shadowRoot.styleSheets].map((s) => [...s.cssRules].map((r) => r.cssText).join('\n')) : [],
      ),
    );
    expect(css.length).toBeGreaterThan(0);
    expect(css.filter((c) => c.includes(':host-context'))).toEqual([]);
  });

  test('styling-web-components/3089969c: a component token set on an ancestor changes the element and its shadow part', async ({ page }) => {
    await mount(page, `<div id="scope"><void-card id="c"><void-card-body>Card</void-card-body></void-card>${DIALOG}</div>`);
    const radii = () => page.evaluate(() => [document.getElementById('c')!, document.getElementById('d')!.shadowRoot!.querySelector('dialog')!].map((el) => getComputedStyle(el).borderTopLeftRadius));
    const before = await radii();
    expect(before).not.toContain('23px');
    await page.evaluate(() => {
      const { style } = document.getElementById('scope')!;
      style.setProperty('--void-card-radius', '23px');
      style.setProperty('--void-dialog-radius', '23px');
    });
    expect(await radii()).toEqual(['23px', '23px']);
  });

  test('styling-web-components/ce6ec7a8: a rule of the page styles the surface and the close button through ::part()', async ({ page }) => {
    await mount(page, DIALOG);
    await still(page);
    await page.addStyleTag({ content: 'void-dialog::part(surface) { background-color: rgb(1, 2, 3); } void-dialog::part(close) { color: rgb(4, 5, 6); }' });
    const found = await page.locator('#d').evaluate((d) => [getComputedStyle(d.shadowRoot!.querySelector('dialog')!).backgroundColor, getComputedStyle(d.shadowRoot!.querySelector('button')!).color]);
    expect(found).toEqual(['rgb(1, 2, 3)', 'rgb(4, 5, 6)']);
  });
});

test.describe('untrusted HTML', () => {
  const HOSTILE = '<img src="data:," onerror="window.__ran = true"><script>window.__ran = true</script><b onclick="window.__ran = true">bold</b>';

  test('sanitize-untrusted-html/492653a0: markup in any attribute, or in a toast, is never parsed as HTML', async ({ page, allowPageErrors }) => {
    allowPageErrors.value = true; // Attributes that take a URL or JSON are given nonsense.
    await page.addInitScript(() => {
      // Neither the Sanitizer API nor Trusted Types is there to help.
      delete (Element.prototype as any).setHTML;
      delete (window as any).trustedTypes;
    });
    await load(page, '/blank');
    const shown = await page.evaluate(
      async ({ tags, hostile }) => {
        const root = document.getElementById('root')!;
        let attributes = 0;
        for (const tag of tags) {
          const el = document.createElement(tag);
          for (const name of (customElements.get(tag) as any)?.observedAttributes ?? []) {
            if (name === 'open') continue; // A modal would cover the rest.
            el.setAttribute(name, hostile);
            attributes++;
          }
          root.append(el);
        }
        (window as any).VoidUI.toast({ title: hostile, description: hostile, duration: 0 });
        await (window as any).__settle();
        return attributes;
      },
      { tags, hostile: HOSTILE },
    );
    expect(shown).toBeGreaterThan(400);
    // The text is shown as it was written, by a field, for example.
    await expect(page.locator('void-field').first()).toContainText('<b onclick=');
    await expect(page.locator('void-toast').last()).toContainText('<script>');
    const parsed = await page.evaluate(() => {
      const out: string[] = [];
      const walk = (root: Document | ShadowRoot) => {
        for (const el of root.querySelectorAll('body *, :host *')) {
          if (el.localName === 'script' || el.localName === 'b' || el.getAttributeNames().some((n) => n.startsWith('on'))) out.push(el.outerHTML.slice(0, 120));
          if (el.shadowRoot) walk(el.shadowRoot);
        }
      };
      walk(document);
      return out;
    });
    expect(parsed).toEqual([]);
    expect(await page.evaluate(() => (window as any).__ran)).toBeUndefined();
  });

  test('trusted-types/b736741f: dialogs, drawers and toasts work on a page that enforces Trusted Types', async ({ page, pageErrors }) => {
    await page.route('**/blank', async (route) => {
      const response = await route.fetch();
      const overlays = ['dialog', 'drawer'].map((name) => `<void-${name} id="${name}"><void-${name}-title>My ${name}</void-${name}-title></void-${name}>`).join('');
      await route.fulfill({
        response,
        body: (await response.text()).replace(/<main[^>]*><\/main>/, `<main id="root">${overlays}<void-toast-container></void-toast-container></main>`),
        headers: { ...response.headers(), 'content-security-policy': "require-trusted-types-for 'script'" },
      });
    });
    await page.goto('/blank');
    await page.waitForFunction(() => !!customElements.get('void-button'), undefined, { polling: 50 });
    // The policy is enforced where the browser has Trusted Types; elsewhere the test shows that nothing else broke.
    const refused = await page.evaluate(() => {
      try {
        document.createElement('div').innerHTML = '<b></b>';
        return false;
      } catch {
        return true;
      }
    });
    expect(refused).toBe(await page.evaluate(() => 'trustedTypes' in window));
    pageErrors.length = 0; // The browser logged that refusal.

    for (const name of ['dialog', 'drawer']) {
      await page.evaluate((id) => void ((document.getElementById(id) as any).open = true), name);
      const overlay = page.getByRole('dialog', { name: `My ${name}` });
      await expect(overlay).toBeVisible();
      const close = overlay.getByRole('button', { name: 'Close' });
      await expect(close).toHaveText('×');
      await close.click();
      await expect(overlay).toBeHidden();
    }

    await page.evaluate(() => void (window as any).VoidUI.toast({ title: 'Saved', duration: 0 }));
    const toast = page.locator('void-toast');
    await expect(toast).toContainText('Saved');
    const dismiss = toast.getByRole('button', { name: 'Dismiss' });
    await expect(dismiss).toHaveText('×');
    await dismiss.click();
    await expect(toast).toHaveCount(0);
  });
});
