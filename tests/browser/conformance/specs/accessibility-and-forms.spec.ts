// SPDX-License-Identifier: MIT
//
// Modern Web Guidance on accessibility and on forms, on the elements of
// @voidable/ui. A test is named after the id of its recommendation in
// ../manifest.json, which holds the full text; what an existing spec already
// proves is mapped there and not repeated here. The structural checks run over
// /kitchen, the page with every component.
import { test, expect, load, settle, expectedFailure, type Page } from '../../helpers/test';
import { addAxe } from '../../helpers/axe';


const mount = async (page: Page, html: string) => {
  await load(page, '/blank');
  await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, html);
  await settle(page);
};

/** Runs over every style rule of the page, the rules inside layers, imports and media queries included. */
const rules = (page: Page) =>
  page.evaluate(() => {
    const out: { selector: string; text: string }[] = [];
    const walk = (list: CSSRuleList) => {
      for (const rule of list) {
        if (rule instanceof CSSStyleRule) out.push({ selector: rule.selectorText, text: rule.style.cssText });
        if (rule instanceof CSSImportRule && rule.styleSheet) walk(rule.styleSheet.cssRules);
        else if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
      }
    };
    for (const sheet of document.styleSheets) walk(sheet.cssRules);
    return out;
  });

test.describe('structure', () => {
  test('accessibility/3ef9703e: the tables behind the charts have a caption and scoped headers, and no table is without headers', async ({ page }) => {
    await load(page, '/kitchen');
    const tables = await page.evaluate(() =>
      [...document.querySelectorAll('table')].map((t) => ({
        owner: t.parentElement!.closest('void-table, void-gauge, void-bar-chart, void-line-chart, void-donut-chart')!.localName,
        caption: !!t.caption?.textContent!.trim(),
        headers: t.querySelectorAll('th').length,
        unscoped: t.querySelectorAll('th:not([scope="col"], [scope="row"])').length,
      })),
    );
    expect(tables.filter((t) => t.headers === 0)).toEqual([]);
    const charts = tables.filter((t) => t.owner !== 'void-table');
    expect(charts.length).toBeGreaterThanOrEqual(4);
    expect(charts.filter((t) => !t.caption || t.unscoped > 0)).toEqual([]);
  });

  test('accessibility/a657a96e: the title of a dialog is a heading in the accessibility tree', async ({ page }) => {
    await mount(page, '<void-dialog open><void-dialog-title>Rename</void-dialog-title><void-dialog-body>Text</void-dialog-body></void-dialog>');
    await expect(page.getByRole('heading', { name: 'Rename', level: 2 })).toBeVisible();
  });

  test('accessibility/f74f9dad: a native element gets no role or state it already has', async ({ page }) => {
    const found: string[] = [];
    for (const path of ['/kitchen', '/form']) {
      await load(page, path);
      found.push(...await page.evaluate(() => {
        const own: Record<string, string> = { button: 'button', nav: 'navigation', main: 'main', aside: 'complementary', a: 'link', textarea: 'textbox', dialog: 'dialog', form: 'form', h1: 'heading', h2: 'heading', h3: 'heading', hr: 'separator', table: 'table', output: 'status', img: 'img' };
        const field = (el: Element) => /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(el.tagName);
        return [...document.querySelectorAll('body *')]
          .filter((el) =>
            (el.hasAttribute('role') && own[el.localName] === el.getAttribute('role')) ||
            (field(el) && el.hasAttribute('required') && el.hasAttribute('aria-required')) ||
            (field(el) && el.hasAttribute('disabled') && el.hasAttribute('aria-disabled')))
          .map((el) => `${el.localName}[role=${el.getAttribute('role')}] in ${el.closest('void-pagination')?.localName}`);
      }));
    }
    // The one exception: see the note of the entry.
    expect(found.filter((f) => f !== 'nav[role=navigation] in void-pagination')).toEqual([]);
  });

  test('accessibility/9cf0996c: no <div> or <span> without a role has an ARIA name', async ({ page }) => {
    await load(page, '/kitchen');
    expect(await page.evaluate(() => [...document.querySelectorAll('div, span')].filter((el) => (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')) && !el.hasAttribute('role')).map((el) => el.className))).toEqual([]);
  });

  test('accessibility/75f24897: no name repeats the role of its element', async ({ page }) => {
    await load(page, '/kitchen');
    const lines = (await page.locator('body').ariaSnapshot()).split('\n');
    const named = lines.flatMap((l) => /^\s*- '?(\w+) "([^"]*)"/.exec(l)?.slice(1, 3).join('|') ?? []);
    expect(named.length).toBeGreaterThan(100);
    const words: Record<string, RegExp> = { button: /\bbutton\b/i, link: /\blink\b/i, navigation: /\bnavigation\b/i, dialog: /\bdialog\b/i, checkbox: /\bcheckbox\b/i, slider: /\bslider\b/i, switch: /\bswitch\b/i, tab: /\btab\b/i, table: /\btable\b/i, list: /\blist\b/i, region: /\bregion\b/i, menu: /\bmenu\b/i, img: /\b(image|graphic) of\b/i };
    // The kitchen page labels some of its samples with the name of the control: look at what the components write.
    const written = await page.evaluate(() => [...document.querySelectorAll('[data-void-chrome], [data-void-chrome] *')].map((el) => el.getAttribute('aria-label')).filter(Boolean));
    expect(written.length).toBeGreaterThan(10);
    expect(named.filter((n) => { const [role, name] = n.split('|'); return written.includes(name) && words[role]?.test(name); })).toEqual([]);
  });

  test('accessibility/792ee4e8: no element has a positive tabindex', async ({ page }) => {
    for (const path of ['/kitchen', '/form', '/overlays']) {
      await load(page, path);
      expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[tabindex]')].filter((el) => el.tabIndex > 0).map((el) => el.outerHTML.slice(0, 100))), path).toEqual([]);
    }
  });

  test('accessibility/bc27dafa: nothing focusable is hidden from assistive technology', async ({ page }) => {
    for (const path of ['/kitchen', '/form']) {
      await load(page, path);
      const wrong = await page.evaluate(() => {
        const focusable = (el: HTMLElement) => {
          if (!el.checkVisibility({ visibilityProperty: true }) || el.closest('[inert]')) return false;
          el.focus({ preventScroll: true });
          return document.activeElement === el;
        };
        return [...document.querySelectorAll<HTMLElement>('[aria-hidden="true"], [aria-hidden="true"] *, [role="presentation"], [role="none"]')].filter(focusable).map((el) => el.outerHTML.slice(0, 120));
      });
      expect(wrong, path).toEqual([]);
    }
  });

  test('accessibility/0ab649ad: every image has an alt attribute, without "image of"', async ({ page }) => {
    await load(page, '/kitchen');
    const alts = await page.evaluate(() => {
      // Pictures the components draw themselves.
      const root = document.querySelector('main')!;
      // One that loads: an avatar replaces a picture that does not.
      const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>')}`;
      root.insertAdjacentHTML('beforeend', `<void-avatar src="${src}" alt="Ada"></void-avatar><void-avatar src="${src}"></void-avatar>`);
      return (window as any).__settle(root).then(() => [...document.querySelectorAll('img')].map((i) => i.getAttribute('alt')));
    });
    expect(alts.length).toBeGreaterThan(2);
    expect(alts.filter((a: string | null) => a === null || /\b(image|picture|photo) of\b/i.test(a))).toEqual([]);
  });

  test('accessibility/e95c77b3: every drawing is hidden or a named image', async ({ page }) => {
    await load(page, '/kitchen');
    const exposed = await page.evaluate(() =>
      [...document.querySelectorAll('svg')]
        // A line chart's drawing is a control, not an image: a slider over its points, which has a name and says its value.
        .filter((svg) => !(svg.getAttribute('role') === 'slider' && svg.getAttribute('aria-label') && svg.getAttribute('aria-valuetext')))
        .filter((svg) => !svg.closest('[aria-hidden="true"]') && !(svg.getAttribute('role') === 'img' && (svg.hasAttribute('aria-label') || svg.hasAttribute('aria-labelledby') || svg.querySelector('title'))))
        .map((svg) => { let el: Element = svg; while (el.parentElement && !el.localName.startsWith('void-')) el = el.parentElement; return el.localName; }),
    );
    expect([...new Set(exposed)]).toEqual([]);
  });
});

test.describe('names and announcements', () => {
  test('accessibility/d572bbaf: the remove buttons of two tags have different names', async ({ page }) => {
    await mount(page, '<void-tag removable>Design</void-tag> <void-tag removable>Research</void-tag>');
    const buttons = page.locator('void-tag').getByRole('button');
    await expect(buttons).toHaveCount(2);
    const describe = (el: Element) => (el as any).ariaLabel + (el.getAttribute('aria-labelledby') ?? '') + (el.getAttribute('aria-describedby') ?? '');
    expect(await buttons.first().evaluate(describe)).not.toBe(await buttons.last().evaluate(describe));
    await expect(buttons.first()).toHaveAccessibleName('Remove Design');
    await expect(buttons.last()).toHaveAccessibleName('Remove Research');
    // The name follows text a framework edits in place.
    await page.locator('void-tag').first().evaluate((el) => {
      [...el.childNodes].find((n): n is Text => n instanceof Text && n.data === 'Design')!.data = 'Sales';
    });
    await expect(buttons.first()).toHaveAccessibleName('Remove Sales');
  });

  test('accessibility/f7978754: a visible label names a text field, whatever its placeholder says', async ({ page }) => {
    await mount(page, ['input', 'textarea', 'action-input', 'compose-input', 'tags-input', 'combobox', 'date-picker', 'number-input']
      .map((t) => `<void-field label="Label of ${t}"><void-${t} placeholder="Example">${t === 'combobox' ? '<void-combobox-content><void-option value="a">A</void-option></void-combobox-content>' : ''}</void-${t}></void-field>`).join(''));
    const fields = page.locator('void-field');
    for (let i = 0; i < await fields.count(); i++) {
      const label = fields.nth(i).locator('.void-field-label');
      await expect(label).toBeVisible();
      await expect(fields.nth(i).locator('input, textarea').first()).toHaveAccessibleName((await label.textContent())!);
    }
  });

  test('accessibility/441b2500: the label of a field points at its control with for and id', async ({ page }) => {
    await load(page, '/form');
    const labels = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLLabelElement>('label.void-field-label')].map((label) => ({
        text: label.textContent!.trim(),
        native: !!label.control && label.htmlFor === label.control.id && label.closest('void-field')!.contains(label.control),
        labelledby: !!label.closest('void-field')!.querySelector(`[role][aria-labelledby~="${label.id}"]`),
      })),
    );
    expect(labels.length).toBeGreaterThan(10);
    // A control that is not a native element cannot be the target of `for`: it is labelled by id.
    expect(labels.filter((l) => !l.native && !l.labelledby)).toEqual([]);
    expect(labels.filter((l) => l.native).length).toBeGreaterThan(8);
  });

  test('accessibility/821d08ed: the helper text of a field describes its control, and its error replaces it', async ({ page }) => {
    await mount(page, ['input', 'textarea', 'number-input', 'switch', 'slider', 'date-picker'].map((t) => `<void-field label="${t}"><void-${t}></void-${t}><void-field-helper>Hint of ${t}</void-field-helper></void-field>`).join(''));
    const control = (t: string) => page.locator(`void-field[label="${t}"]`).locator('input:not([aria-hidden]), textarea, [role="switch"]').first();
    for (const t of ['input', 'textarea', 'number-input', 'switch', 'slider', 'date-picker']) {
      await expect(control(t), t).toHaveAttribute('aria-describedby', /./);
      await expect(control(t), t).toHaveAccessibleDescription(`Hint of ${t}`);
    }
    await page.evaluate(() => ((document.querySelector('void-field') as any).error = 'Too short'));
    await expect(control('input')).toHaveAccessibleDescription('Too short');
  });

  test('accessibility/4628b9b3: only errors and warnings interrupt', async ({ page }) => {
    await load(page, '/sr-notices');
    const roles = await page.evaluate(async () => {
      const root = document.createElement('div');
      const colors = ['default', 'success', 'info', 'notice', 'highlight', 'caution', 'warning', 'error'];
      root.innerHTML = colors.map((c) => `<void-alert color="${c}">Text</void-alert><void-banner color="${c}">Text</void-banner>`).join('');
      document.body.append(root);
      await (window as any).__settle(root);
      return colors.map((c) => [c, ...[...root.querySelectorAll(`[color="${c}"]`)].map((el) => el.getAttribute('role'))]);
    });
    expect(roles).toEqual([
      ...['default', 'success', 'info', 'notice', 'highlight', 'caution'].map((c) => [c, 'status', 'status']),
      ...['warning', 'error'].map((c) => [c, 'alert', 'alert']),
    ]);
    // A toast is spoken by one of two regions, by the same rule.
    const region = (kind: string) => page.locator(`#flash [data-void-announcer="${kind}"]`);
    await page.evaluate(() => (window as any).VoidUI.toast({ description: 'Saved', duration: 0 }));
    await expect(region('polite')).toHaveText('Saved');
    await expect(region('assertive')).toHaveText('');
    await page.evaluate(() => (window as any).VoidUI.toast({ description: 'Not saved', color: 'error', duration: 0 }));
    await expect(region('assertive')).toHaveText('Not saved');
  });

  test('accessibility/c16e2b89: a toast shown while a modal dialog is open is announced outside the inert page', async ({ page }) => {
    await load(page, '/sr-notices');
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<void-dialog id="dlg" open><void-dialog-title>Modal</void-dialog-title><void-dialog-body>x</void-dialog-body></void-dialog>'));
    await settle(page);
    // Every live region that receives the text, and whether it is part of the modal dialog: all else is inert.
    const spoken = await page.evaluate(
      () =>
        new Promise<boolean[]>((resolve) => {
          const heard: boolean[] = [];
          const roots: (Document | ShadowRoot)[] = [document];
          for (const el of document.querySelectorAll('*')) if (el.shadowRoot) roots.push(el.shadowRoot);
          const modal = document.getElementById('dlg')!;
          const record = () => {
            for (const root of roots) {
              for (const region of root.querySelectorAll('[aria-live="polite"], [role="status"]')) {
                if (!region.textContent!.includes('Copied')) continue;
                const host = region.getRootNode() instanceof ShadowRoot ? (region.getRootNode() as ShadowRoot).host : region;
                heard.push(modal.contains(host));
              }
            }
            if (heard.length) resolve(heard);
          };
          for (const root of roots) new MutationObserver(record).observe(root, { childList: true, subtree: true, characterData: true });
          (window as any).VoidUI.toast({ description: 'Copied', duration: 0 });
        }),
    );
    expect(spoken).toContain(true);
  });
});

test.describe('focus and pointer', () => {
  test('accessibility/e21d7d7a: focus is styled with :focus-visible; :focus is left to text fields, which always show it', async ({ page }) => {
    await load(page, '/blank');
    const draws = (await rules(page)).filter((r) => /outline|box-shadow|border/.test(r.text));
    const selectors = (list: typeof draws) => list.flatMap((r) => r.selector.split(/,(?![^(]*\))/).map((s) => s.trim()));
    expect(selectors(draws).filter((s) => s.includes(':focus-visible')).length).toBeGreaterThan(20);
    // A browser matches :focus-visible on a text field however it was focused, so there the two are the same.
    const plain = selectors(draws).filter((s) => /:focus(?![-\w])/.test(s) && !s.includes(':not(:focus-visible)'));
    expect(plain.filter((s) => !/(^|[\s>(])(input|textarea|select|[\w-]*\.void-[\w-]*(input|field|cell|textarea))(\[[^\]]*\])*:focus/.test(s))).toEqual([]);
    // Every ring that is drawn as an outline says how far from the edge it is.
    const rings = draws.filter((r) => /:focus-visible/.test(r.selector) && /outline:[^;]*solid/.test(r.text));
    expect(rings.length).toBeGreaterThan(5);
    expect(rings.filter((r) => !/outline-offset/.test(r.text)).map((r) => r.selector)).toEqual([]);
  });

  test('accessibility/1d8dce69: every target is 24 by 24 pixels, or has that much room to itself', async ({ page }) => {
    expectedFailure('untracked:targets-under-24px', 'the carousel indicators and the compact colour field are smaller and too close to their neighbours');
    await load(page, '/kitchen');
    await addAxe(page);
    const small = await page.evaluate(async () => {
      const { violations } = await (window as any).axe.run(document, { runOnly: { type: 'rule', values: ['target-size'] }, resultTypes: ['violations'] });
      return violations.flatMap((v: any) => v.nodes.map((n: any) => n.html.slice(0, 120)));
    });
    expect(small).toEqual([]);
  });

  test('accessibility/5d91ee70: nothing that scrolls turns touch scrolling off', async ({ page }) => {
    await load(page, '/kitchen');
    const off = await page.evaluate(() =>
      [...document.querySelectorAll('body *')].filter((el) => {
        const cs = getComputedStyle(el);
        return cs.touchAction === 'none' && [cs.overflowX, cs.overflowY].some((o) => o === 'auto' || o === 'scroll');
      }).map((el) => `${el.localName}.${el.className}`),
    );
    expect(off).toEqual([]);
  });
});

test.describe('text fields', () => {
  const FIELDS = ['input', 'textarea', 'action-input', 'compose-input'] as const;
  const native = (page: Page, tag: string) => page.locator(`void-${tag}`).locator('input, textarea');

  test('forms/f2ba7e17: autocomplete, inputmode, enterkeyhint, autocapitalize and spellcheck reach the native field', async ({ page }) => {
    const hints = { autocomplete: 'email', inputmode: 'numeric', enterkeyhint: 'next', autocapitalize: 'none', spellcheck: 'false' };
    const attrs = Object.entries(hints).map(([k, v]) => `${k}="${v}"`).join(' ');
    await mount(page, FIELDS.map((t) => `<void-${t} aria-label="${t}" ${attrs}></void-${t}>`).join(''));
    for (const tag of FIELDS) for (const [name, value] of Object.entries(hints)) await expect(native(page, tag), tag).toHaveAttribute(name, value);
  });

  test('forms/924af082: autocorrect="off" reaches the native field', async ({ page }) => {
    await mount(page, FIELDS.map((t) => `<void-${t} aria-label="${t}" autocorrect="off"></void-${t}>`).join(''));
    for (const tag of FIELDS) await expect(native(page, tag), tag).toHaveAttribute('autocorrect', 'off');
    // The native property is a boolean, and a framework that sets properties passes the string: it must not become "on".
    for (const [value, written] of [['on', 'on'], [false, 'off'], [true, 'on'], ['off', 'off']] as const) {
      await page.evaluate(([tags, v]) => { for (const t of tags) (document.querySelector(`void-${t}`) as any).autocorrect = v; }, [FIELDS, value] as const);
      for (const tag of FIELDS) await expect(native(page, tag), `${tag} ${value}`).toHaveAttribute('autocorrect', written);
    }
  });

  test('forms/3cb6cb2e: required, minlength, maxlength and pattern are native constraints', async ({ page }) => {
    await mount(page, '<form><void-input aria-label="Code" required minlength="2" maxlength="4" pattern="[a-z]+"></void-input></form>');
    const field = native(page, 'input');
    const failing = () => field.evaluate((el) => { const v = (el as HTMLInputElement).validity; return ['valueMissing', 'tooShort', 'patternMismatch', 'valid'].filter((k) => (v as any)[k]); });
    expect(await failing()).toEqual(['valueMissing']);
    await field.click();
    await page.keyboard.type('a');
    expect(await failing()).toEqual(['tooShort']);
    await page.keyboard.type('1');
    expect(await failing()).toEqual(['patternMismatch']);
    await page.keyboard.press('Backspace');
    await page.keyboard.type('bcdef');
    await expect(field).toHaveValue('abcd');
    expect(await failing()).toEqual(['valid']);
  });

  test('forms/0f44cfbe: a field the browser finds invalid looks invalid once the user leaves it, not before', async ({ page }) => {
    expectedFailure('untracked:native-invalid-not-drawn', 'the border does not change');
    await mount(page, '<form><void-input id="a" aria-label="A" required></void-input><button id="next">Next</button></form>');
    await page.addStyleTag({ content: '* { transition: none !important }' });
    const field = native(page, 'input');
    const border = () => field.evaluate((el) => getComputedStyle(el).borderTopColor);
    const rest = await border();
    await field.focus();
    await page.keyboard.type('a');
    await page.keyboard.press('Backspace');
    await page.locator('#next').focus();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect.poll(border, { timeout: 1000 }).not.toBe(rest);
  });

  test('forms/934435db: on a touch screen the text of a field is at least 16px', async ({ browser, browserName, baseURL }) => {
    test.skip(browserName === 'firefox', 'Firefox cannot emulate a mobile device');
    expectedFailure('untracked:field-text-under-16px', 'it is 14px, and Safari on iOS zooms the page in when such a field takes the focus');
    const context = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await load(page, '/form');
    const sizes = await page.evaluate(() => ['#i-name input', '#i-bio textarea', '#i-country select'].map((s) => parseFloat(getComputedStyle(document.querySelector(s)!).fontSize)));
    await context.close();
    expect(sizes.filter((s) => s < 16)).toEqual([]);
  });

  test('forms/0005742a: a password can be pasted', async ({ page }) => {
    await mount(page, '<input id="from" value="correct horse"><void-input type="password" aria-label="Password"></void-input>');
    await page.locator('#from').focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+c');
    await native(page, 'input').focus();
    await page.keyboard.press('ControlOrMeta+v');
    await expect(native(page, 'input')).toHaveValue('correct horse');
    await expect(page.locator('void-input')).toHaveJSProperty('value', 'correct horse');
  });

  test('forms/9894fb52: the button of a password field can show and hide the password, which stays as typed', async ({ page }) => {
    await mount(page, '<void-action-input type="password" icon="eye" action-label="Show password" aria-label="Password"></void-action-input>');
    await page.evaluate(() => {
      document.querySelector('void-action-input')!.addEventListener('void-action', (e) => {
        const field = e.currentTarget as any;
        const show = field.type === 'password';
        Object.assign(field, { type: show ? 'text' : 'password', icon: show ? 'eye-off' : 'eye', actionLabel: show ? 'Hide password' : 'Show password' });
      });
    });
    const field = native(page, 'action-input');
    await field.fill('correct horse');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(field).toHaveAttribute('type', 'text');
    await expect(field).toHaveValue('correct horse');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(field).toHaveAttribute('type', 'password');
    await expect(field).toHaveValue('correct horse');
  });

  test('forms/db1e1efe: a textarea can be resized, or grows with its text', async ({ page }) => {
    await mount(page, '<void-textarea id="t" aria-label="T"></void-textarea><void-textarea id="g" aria-label="G" autosize></void-textarea><void-compose-input aria-label="C"></void-compose-input>');
    expect(await page.locator('#t textarea').evaluate((el) => getComputedStyle(el).resize)).toBe('vertical');
    for (const s of ['#g textarea', 'void-compose-input textarea']) {
      const height = () => page.locator(s).evaluate((el) => el.getBoundingClientRect().height);
      const before = await height();
      await page.locator(s).fill('1\n2\n3\n4\n5');
      await expect.poll(height, s).toBeGreaterThan(before);
    }
  });
});

test.describe('fields', () => {
  test('forms/ae95fd15: the label is above its control, and closer to it than the next field is', async ({ page }) => {
    await mount(page, '<void-stack>' + ['input', 'textarea', 'number-input', 'date-picker'].map((t) => `<void-field label="${t}"><void-${t}></void-${t}></void-field>`).join('') + '</void-stack>');
    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll('void-field')].map((f) => {
        const label = f.querySelector('.void-field-label')!.getBoundingClientRect();
        const control = f.querySelector('.void-field-control')!.getBoundingClientRect();
        const field = f.getBoundingClientRect();
        return { inside: control.top - label.bottom, top: field.top, bottom: field.bottom };
      }),
    );
    for (const [i, b] of boxes.entries()) {
      expect(b.inside).toBeGreaterThanOrEqual(0);
      if (i) expect(boxes[i].top - boxes[i - 1].bottom).toBeGreaterThan(b.inside);
    }
  });

  test('forms/6fc3d2b6: a required field is marked for the eye, and its control for assistive technology', async ({ page }) => {
    await mount(page, '<void-field label="Email" required><void-input required></void-input></void-field>');
    await expect(page.locator('.void-field-required')).toBeVisible();
    await expect(page.locator('.void-field-required')).toHaveText('*');
    await expect(page.getByRole('textbox', { name: 'Email' })).toHaveAttribute('required');
  });

  test('forms/d508d0fb: a select draws its own arrow and is still a native select', async ({ page }) => {
    await mount(page, '<void-select><select aria-label="Size"><option>S</option><option>M</option></select></void-select>');
    const select = page.getByRole('combobox', { name: 'Size' });
    expect(await select.evaluate((el) => [el.localName, getComputedStyle(el).appearance])).toEqual(['select', expect.stringMatching(/^(none|base-select)$/)]);
    await select.focus();
    await page.keyboard.type('M');
    await expect(select).toHaveValue('M');
  });
});
