// SPDX-License-Identifier: MIT
//
// The component-authoring guides of Modern Web Guidance (custom-elements,
// form-associated-custom-elements, accessible-web-components, web-components)
// on the elements of @voidable/ui. A test is named after the id of its
// recommendation in ../manifest.json, which holds the full text. Where a rule
// is about every element, the test walks the Custom Elements Manifest.
import { createRequire } from 'node:module';
import { test, expect, load, settle, type Page } from '../../helpers/test';

const require = createRequire(import.meta.url);
type Member = { name: string; kind: string; attribute?: string; reflects?: boolean; type?: { text: string } };
const elements: { tag: string; members: Member[] }[] = require('@voidable/ui/custom-elements.json').modules.flatMap((m: any) =>
  (m.declarations ?? []).filter((d: any) => d.tagName).map((d: any) => ({ tag: d.tagName, members: d.members ?? [] })),
);
const tags = elements.map((e) => e.tag);
/** Every public property with an attribute whose type is `type` (or that and undefined or null). */
const properties = (type: 'number' | 'boolean', reflectedOnly = false) =>
  elements.flatMap(({ tag, members }) =>
    members
      .filter((m) => m.kind === 'field' && m.attribute && (!reflectedOnly || m.reflects) && new RegExp(`^${type}( \\| (undefined|null))*$`).test(m.type?.text ?? ''))
      .map((m) => ({ tag, name: m.name, attribute: m.attribute! })),
  );

/** Records every customElements.define() and attachShadow() from before the first script. */
async function recordPlatformCalls(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as any;
    w.__defined = [];
    w.__shadows = [];
    const define = customElements.define;
    customElements.define = function (name, ctor, options) {
      w.__defined.push({ name, extends: options?.extends ?? null });
      return define.call(this, name, ctor, options);
    };
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) {
      w.__shadows.push({ tag: this.localName, mode: init.mode });
      return attach.call(this, init);
    };
  });
}

test.describe('custom-elements', () => {
  test('custom-elements/ec36db91: every tag is registered, and markup that was there first upgrades without an error', async ({ page }) => {
    await load(page, '/kitchen');
    const missing = await page.evaluate((tags) => tags.filter((t) => !customElements.get(t) || !/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(t)), tags);
    expect(missing).toEqual([]);
    const notUpgraded = await page.evaluate((tags) => tags.filter((t) => [...document.querySelectorAll(t)].some((el) => !el.matches(':defined'))), tags);
    expect(notUpgraded).toEqual([]);
    expect(await page.evaluate(() => (window as any).__errors)).toEqual([]);
  });

  test('custom-elements/0d77bd40: what is hidden before the upgrade is revealed when the script never arrives', async ({ page }) => {
    await page.route('**/build/ui.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
    await page.goto('/kitchen');
    const stillHidden = await page.evaluate(() => {
      // A delayed reveal is an animation: take every one to its end instead of waiting for it.
      // (A spinner's endless one has no end and reveals nothing.)
      for (const a of document.getAnimations()) if (Number.isFinite(a.effect!.getComputedTiming().endTime)) a.finish();
      const hidden = (el: Element) => getComputedStyle(el).display === 'none' || getComputedStyle(el).visibility === 'hidden';
      // The Back control of a list and detail belongs to the narrow layout: on this wide page both
      // columns are on screen, and it is hidden after the upgrade as well.
      return [...document.querySelectorAll('body *')]
        .filter((el) => el.localName.startsWith('void-') && el.localName !== 'void-list-detail-back' && !!el.textContent!.trim() && hidden(el))
        .map((el) => el.localName);
    });
    expect([...new Set(stillHidden)]).toEqual([]);
  });

  test('custom-elements/455b2813: attributes in the markup are the initial state', async ({ page }) => {
    // The markup is parsed first and the script runs after it, so each element upgrades with its attributes on it.
    await load(page, '/conformance-authoring');
    await expect(page.locator('#switch')).toBeChecked();
    await expect(page.locator('#progress')).toHaveAttribute('aria-valuenow', '40');
    await expect(page.locator('#input input')).toHaveValue('Ada');
    await expect(page.locator('#number input')).toHaveValue('3');
    await expect(page.locator('#tags .void-tags-input-tag')).toHaveCount(2);
    await expect(page.locator('#pagination [aria-current="page"]')).toHaveText('2');
  });

  test('custom-elements/0262a400: setAttribute() renders again, once, and setting a reflected property does not recurse', async ({ page }) => {
    await load(page, '/conformance-authoring');
    const unobserved = await page.evaluate(
      (list) => list.filter(({ tag, attribute }) => !(customElements.get(tag) as any).observedAttributes?.includes(attribute)),
      [...properties('number'), ...properties('boolean')],
    );
    expect(unobserved).toEqual([]);
    await page.evaluate(() => {
      document.querySelector('#progress')!.setAttribute('value', '55');
      document.querySelector('#input')!.setAttribute('value', 'Grace');
      document.querySelector('#switch')!.removeAttribute('checked');
    });
    await expect(page.locator('#progress')).toHaveAttribute('aria-valuenow', '55');
    await expect(page.locator('#input input')).toHaveValue('Grace');
    await expect(page.locator('#switch')).not.toBeChecked();
    // One change of a reflected property writes its attribute once, and then nothing is left to do.
    const after = await page.evaluate(async () => {
      const el = document.querySelector('#progress') as any;
      let records = 0;
      const observer = new MutationObserver((r) => (records += r.length));
      observer.observe(el, { attributeFilter: ['value'] });
      el.value = 70;
      await (window as any).__settle();
      records += observer.takeRecords().length;
      observer.disconnect();
      return { records, attribute: el.getAttribute('value'), pending: el.isUpdatePending };
    });
    expect(after).toEqual({ records: 1, attribute: '70', pending: false });
  });

  test('custom-elements/f627c555: a numeric property reads as a number after its attribute is set', async ({ page }) => {
    await load(page, '/blank');
    const list = properties('number');
    expect(list.length).toBeGreaterThan(20);
    const wrong = await page.evaluate(
      (list) =>
        list.flatMap(({ tag, name, attribute }) => {
          const el = document.createElement(tag) as any;
          el.setAttribute(attribute, '3');
          return el[name] === 3 ? [] : [`${tag}.${name}: ${typeof el[name]} ${el[name]}`];
        }),
      list,
    );
    expect(wrong).toEqual([]);
  });

  test('custom-elements/e86e7102: setting a boolean property to false removes the attribute', async ({ page }) => {
    await load(page, '/blank');
    const list = properties('boolean', true);
    expect(list.length).toBeGreaterThan(50);
    const wrong = await page.evaluate(async (list) => {
      const root = document.getElementById('root')!;
      const out: string[] = [];
      for (const { tag, name, attribute } of list) {
        const el = document.createElement(tag) as any;
        el.setAttribute(attribute, '');
        root.replaceChildren(el);
        await el.updateComplete;
        el[name] = false;
        await el.updateComplete;
        if (el.hasAttribute(attribute)) out.push(`${tag} ${attribute}="${el.getAttribute(attribute)}"`);
      }
      root.replaceChildren();
      return out;
    }, list);
    expect(wrong).toEqual([]);
  });

  test('custom-elements/f3def1c2: a reflected property and its attribute follow each other, and what is drawn follows both', async ({ page }) => {
    await load(page, '/conformance-authoring');
    const state = () => page.evaluate(() => [(document.querySelector('#progress') as any).value, document.querySelector('#progress')!.getAttribute('value')]);
    await page.evaluate(() => ((document.querySelector('#progress') as any).value = 60));
    await expect(page.locator('#progress')).toHaveAttribute('aria-valuenow', '60');
    expect(await state()).toEqual([60, '60']);
    await page.evaluate(() => document.querySelector('#progress')!.setAttribute('value', '80'));
    await expect(page.locator('#progress')).toHaveAttribute('aria-valuenow', '80');
    expect(await state()).toEqual([80, '80']);
    // Every reflected boolean, both ways.
    const wrong = await page.evaluate(async (list) => {
      const root = document.createElement('div');
      document.body.append(root);
      const out: string[] = [];
      for (const { tag, name, attribute } of list) {
        const el = document.createElement(tag) as any;
        root.replaceChildren(el);
        await el.updateComplete;
        el.setAttribute(attribute, '');
        if (el[name] !== true) out.push(`${tag}.${name} does not follow its attribute`);
        await el.updateComplete;
        el.removeAttribute(attribute);
        await el.updateComplete;
        if (el[name] !== false) out.push(`${tag}.${name} does not follow the removal of its attribute`);
      }
      root.remove();
      return out;
    }, properties('boolean', true));
    expect(wrong).toEqual([]);
  });
});

/** Form-associated controls: markup without a value, and a script that gives `el` one. */
const CONTROLS: { tag: string; html: string; set: string; value: unknown; empty: unknown; entries: string[] }[] = [
  { tag: 'void-switch', html: '<void-switch name="f" value="yes" required>S</void-switch>', set: 'el.checked = true', value: true, empty: false, entries: ['yes'] },
  { tag: 'void-number-input', html: '<void-number-input name="f" aria-label="N" required></void-number-input>', set: 'el.value = 7', value: 7, empty: null, entries: ['7'] },
  { tag: 'void-date-picker', html: '<void-date-picker name="f" aria-label="D" required></void-date-picker>', set: 'el.value = "2026-01-02"', value: '2026-01-02', empty: '', entries: ['2026-01-02'] },
  { tag: 'void-time-picker', html: '<void-time-picker name="f" aria-label="T" required></void-time-picker>', set: 'el.value = "20:45"', value: '20:45', empty: '', entries: ['20:45'] },
  { tag: 'void-pin-input', html: '<void-pin-input name="f" aria-label="P" length="4" required></void-pin-input>', set: 'el.value = "9876"', value: '9876', empty: '', entries: ['9876'] },
  { tag: 'void-tags-input', html: '<void-tags-input name="f" aria-label="T" required></void-tags-input>', set: 'el.value = ["a", "b"]', value: ['a', 'b'], empty: [], entries: ['a', 'b'] },
  { tag: 'void-toggle-group', html: '<void-toggle-group name="f" aria-label="G" required><void-toggle value="a">A</void-toggle><void-toggle value="b">B</void-toggle></void-toggle-group>', set: 'el.value = "a"', value: 'a', empty: '', entries: ['a'] },
  { tag: 'void-combobox', html: '<void-combobox name="f" aria-label="C" required><void-combobox-content><void-option value="a">A</void-option><void-option value="b">B</void-option></void-combobox-content></void-combobox>', set: 'el.value = "b"', value: 'b', empty: '', entries: ['b'] },
  { tag: 'void-multiselect', html: '<void-multiselect name="f" aria-label="M" required><void-multiselect-content><void-option value="a">A</void-option><void-option value="b">B</void-option></void-multiselect-content></void-multiselect>', set: 'el.value = ["b"]', value: ['b'], empty: [], entries: ['b'] },
];

/** Puts the control in a form and hands back what `run` returns; `el`, `form`, `set()` and `value()` are in scope there. */
function inForm<T>(page: Page, control: (typeof CONTROLS)[number], run: string): Promise<T> {
  return page.evaluate(
    async ({ html, set, run }) => {
      const form = document.createElement('form');
      form.innerHTML = `<fieldset>${html}</fieldset><button id="go">Go</button>`;
      document.getElementById('root')!.replaceChildren(form);
      form.addEventListener('submit', (e) => e.preventDefault());
      const settle = () => (window as any).__settle(form);
      await settle();
      const el = form.querySelector('[name=f]') as any;
      const value = () => (el.localName === 'void-switch' ? el.checked : el.value);
      const AsyncFunction = (async () => {}).constructor as any;
      return new AsyncFunction('el', 'form', 'set', 'value', 'settle', run)(el, form, () => new Function('el', set)(el), value, settle);
    },
    { html: control.html, set: control.set, run },
  );
}

test.describe('form-associated-custom-elements', () => {
  test.beforeEach(({ page }) => load(page, '/blank'));

  test('form-associated-custom-elements/8da396f4: controls take part through ElementInternals, with no hidden input', async ({ page }) => {
    for (const control of CONTROLS) {
      const r = await inForm(page, control, `
        set(); await settle();
        return { associated: customElements.get(el.localName).formAssociated === true, listed: [...form.elements].includes(el), named: el.querySelectorAll('[name]').length, hidden: el.querySelectorAll('input[type=hidden]').length };`);
      expect(r, control.tag).toEqual({ associated: true, listed: true, named: 0, hidden: 0 });
    }
  });

  test('form-associated-custom-elements/004287d3: reportValidity() on an empty required control is false and moves focus into it', async ({ page }) => {
    for (const control of CONTROLS) {
      const r = await inForm(page, control, `
        document.activeElement?.blur();
        const valid = form.reportValidity();
        return { valid, focused: el.contains(document.activeElement) };`);
      expect(r, control.tag).toEqual({ valid: false, focused: true });
    }
  });

  test('form-associated-custom-elements/730a03a9: a value updates the property and clears the validity errors', async ({ page }) => {
    for (const control of CONTROLS) {
      const r = await inForm(page, control, `
        const before = el.matches(':invalid');
        set(); await settle();
        return { before, value: value(), valid: el.matches(':valid'), form: form.checkValidity(), missing: el.validity.valueMissing };`);
      expect(r, control.tag).toEqual({ before: true, value: control.value, valid: true, form: true, missing: false });
    }
  });

  test('form-associated-custom-elements/f5f21048: a form reset restores the initial value and checks validity again', async ({ page }) => {
    for (const control of CONTROLS) {
      const r = await inForm(page, control, `
        set(); await settle();
        const filled = form.checkValidity();
        form.reset(); await settle();
        return { filled, value: value(), invalid: el.matches(':invalid'), form: form.checkValidity(), data: new FormData(form).getAll('f').filter(Boolean) };`);
      // An empty number field submits an empty string, as a native one does.
      expect(r, control.tag).toEqual({ filled: true, value: control.empty, invalid: true, form: false, data: [] });
    }
  });

  test('form-associated-custom-elements/f2c38008: a disabled control leaves the tab order and ignores clicks, and comes back with its fieldset', async ({ page }) => {
    // Every point a user could press or tab to inside the control.
    const probe = `
      const tabbable = () => [el, ...el.querySelectorAll('*')].filter((n) => n.tabIndex >= 0 && !n.matches(':disabled') && n.checkVisibility() && (n !== el || el.hasAttribute('tabindex'))).length;
      const press = async () => { for (const n of [el, ...el.querySelectorAll('button, input, void-toggle, void-option')]) n.click(); await settle(); };
      const fieldset = form.querySelector('fieldset');`;
    for (const control of CONTROLS) {
      const r = await inForm(page, control, `${probe}
        const enabled = tabbable() > 0;
        const start = JSON.stringify(value());
        fieldset.disabled = true; await settle();
        const byFieldset = { tabbable: tabbable(), disabled: el.matches(':disabled') };
        await press(); byFieldset.changed = JSON.stringify(value()) !== start;
        fieldset.disabled = false; await settle();
        const again = tabbable() > 0 && !el.matches(':disabled');
        el.disabled = true; await settle();
        const own = { tabbable: tabbable(), disabled: el.matches(':disabled') };
        await press(); own.changed = JSON.stringify(value()) !== start;
        fieldset.disabled = true; await settle(); fieldset.disabled = false; await settle();
        return { enabled, byFieldset, again, own, stillOwn: tabbable() === 0 && el.matches(':disabled') };`);
      const off = { tabbable: 0, disabled: true, changed: false };
      expect(r, control.tag).toEqual({ enabled: true, byFieldset: off, again: true, own: off, stillOwn: true });
    }
  });

  test('form-associated-custom-elements/9fbf76af: formStateRestoreCallback() restores the value the form saved', async ({ page }) => {
    for (const control of CONTROLS) {
      const r = await inForm<{ value: unknown; data: string[] }>(page, control, `
        // The state is what the control hands the browser as the second argument of setFormValue().
        let state;
        const original = ElementInternals.prototype.setFormValue;
        ElementInternals.prototype.setFormValue = function (v, s) { state = s ?? v; return original.apply(this, arguments); };
        set(); await settle();
        ElementInternals.prototype.setFormValue = original;
        form.reset(); await settle();
        el.formStateRestoreCallback(state, 'restore'); await settle();
        return { value: value(), data: new FormData(form).getAll('f') };`);
      expect(r, control.tag).toEqual({ value: control.value, data: control.entries });
    }
  });
});

test.describe('accessible-web-components', () => {
  test('accessible-web-components/bf70aa9d: a control whose host has the role is in the tab order and takes the focus; static elements are not', async ({ page }) => {
    await load(page, '/conformance-authoring');
    for (const [id, role] of [['switch', 'switch'], ['checkbox', 'checkbox'], ['toggle', 'button'], ['button', 'button']] as const) {
      await page.locator(`#before-${id}`).focus();
      await page.keyboard.press('Tab');
      await expect(page.locator(`#${id}`), id).toBeFocused();
      await expect(page.locator(`#${id}`), id).toHaveRole(role);
    }
    // The constructor adds nothing (createElement() would throw), and an element with no interaction gets no tab stop.
    const wrong = await page.evaluate(
      (tags) => tags.filter((t) => document.createElement(t).attributes.length > 0),
      tags,
    );
    expect(wrong).toEqual([]);
    for (const tag of ['void-badge', 'void-card', 'void-alert', 'void-stat', 'void-progress', 'void-divider', 'void-panel', 'void-spinner', 'void-avatar']) {
      await expect(page.locator(`main ${tag}`).first(), tag).not.toHaveAttribute('tabindex');
    }
  });

  for (const [rec, how] of [['cdfb831e', 'a click'], ['6ec2dc71', 'Space']] as const) {
    test(`accessible-web-components/${rec}: ${how} toggles the state in the accessibility tree`, async ({ page }) => {
      await load(page, '/conformance-authoring');
      const act = async (id: string) => {
        if (how === 'a click') return page.locator(`#${id}`).click();
        await page.locator(`#${id}`).focus();
        await page.keyboard.press('Space');
      };
      const states = [
        { id: 'switch', on: page.getByRole('switch', { name: 'Wi-Fi', checked: true }), off: page.getByRole('switch', { name: 'Wi-Fi', checked: false }) },
        { id: 'checkbox', on: page.getByRole('checkbox', { name: 'Agree', checked: true }), off: page.getByRole('checkbox', { name: 'Agree', checked: false }) },
        { id: 'toggle', on: page.getByRole('button', { name: 'Bold', pressed: true }), off: page.getByRole('button', { name: 'Bold', pressed: false }) },
        { id: 'trigger', on: page.getByRole('button', { name: 'More', expanded: true }), off: page.getByRole('button', { name: 'More', expanded: false }) },
      ];
      for (const { id, on, off } of states) {
        const wasOn = (await on.count()) === 1;
        await act(id);
        await expect(wasOn ? off : on, `${id}, first time`).toHaveCount(1);
        await act(id);
        await expect(wasOn ? on : off, `${id}, second time`).toHaveCount(1);
      }
    });
  }

  test('accessible-web-components/8b4fbf68: every control has a name, and every id an ARIA attribute points at is in the same tree', async ({ page }) => {
    await load(page, '/kitchen');
    const snapshot = await page.locator('body').ariaSnapshot();
    const NAMED = /^\s*- '?(button|checkbox|combobox|dialog|link|listbox|menuitem|option|radio|radiogroup|searchbox|slider|spinbutton|switch|tab|textbox|treeitem|progressbar|meter)\b(?! ")/;
    expect(snapshot).toMatch(/- button "/);
    expect(snapshot.split('\n').filter((l) => NAMED.test(l))).toEqual([]);
    const dangling = await page.evaluate(() => {
      const out: string[] = [];
      const walk = (root: Document | ShadowRoot) => {
        for (const el of root.querySelectorAll('*')) {
          for (const name of ['aria-labelledby', 'aria-describedby']) {
            for (const id of (el.getAttribute(name) ?? '').split(/\s+/).filter(Boolean)) if (!root.getElementById(id)) out.push(`${el.localName} ${name}="${id}"`);
          }
          if (el.shadowRoot) walk(el.shadowRoot);
        }
      };
      walk(document);
      return out;
    });
    expect(dangling).toEqual([]);
  });
});

test.describe('web-components', () => {
  test('web-components/5adddbce: every tag is lowercase kebab-case', async ({ page }) => {
    await recordPlatformCalls(page);
    await load(page, '/kitchen');
    const defined: { name: string }[] = await page.evaluate(() => (window as any).__defined);
    expect(defined.length).toBeGreaterThanOrEqual(tags.length);
    expect(defined.map((d) => d.name).filter((n) => !/^void(-[a-z0-9]+)+$/.test(n))).toEqual([]);
  });

  test('web-components/94d32a81: every element can be constructed', async ({ page }) => {
    await load(page, '/blank');
    const errors = await page.evaluate(
      (tags) =>
        tags.flatMap((t) => {
          try {
            const el = new (customElements.get(t)!)();
            return el.localName === t ? [] : [`${t}: ${el.localName}`];
          } catch (e) {
            return [`${t}: ${e}`];
          }
        }),
      tags,
    );
    expect(errors).toEqual([]);
  });

  /** What a user can operate inside the shadow roots of the page: the close buttons of dialogs and drawers. */
  const shadowControls = (page: Page) =>
    page.evaluate(() => {
      const out: { host: string; tag: string; native: boolean; name: string; dangling: string[] }[] = [];
      for (const host of document.querySelectorAll('*')) {
        const root = host.shadowRoot;
        if (!root) continue;
        for (const el of root.querySelectorAll<HTMLElement>('button, input, select, textarea, a, [tabindex], [role=button], [onclick]')) {
          // The scroll container of a dialog is focusable by script only.
          if (el.getAttribute('tabindex') === '-1' && !el.matches('button, input, select, textarea, a')) continue;
          const ids = ['aria-labelledby', 'aria-describedby'].flatMap((a) => (el.getAttribute(a) ?? '').split(/\s+/).filter(Boolean));
          out.push({
            host: host.localName,
            tag: el.localName,
            native: el.matches('button, input, select, textarea, a[href]'),
            name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim(),
            dangling: ids.filter((id) => !root.getElementById(id)),
          });
        }
      }
      return out;
    });

  test('web-components/274967cb: controls inside shadow roots are native elements', async ({ page }) => {
    await load(page, '/kitchen');
    const controls = await shadowControls(page);
    expect([...new Set(controls.map((c) => c.host))].sort()).toEqual(['void-dialog', 'void-drawer']);
    expect(controls.filter((c) => !c.native)).toEqual([]);
  });

  test('web-components/3da8a3c5: controls inside shadow roots have a name, from their own tree', async ({ page }) => {
    await load(page, '/kitchen');
    const controls = await shadowControls(page);
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.filter((c) => !c.name || c.dangling.length)).toEqual([]);
  });

  test('web-components/05779107: every shadow root is open', async ({ page }) => {
    await recordPlatformCalls(page);
    await load(page, '/kitchen');
    const shadows: { tag: string; mode: string }[] = await page.evaluate(() => (window as any).__shadows.filter((s: any) => s.tag.startsWith('void-')));
    expect(shadows.length).toBeGreaterThan(0);
    expect(shadows.filter((s) => s.mode !== 'open')).toEqual([]);
  });

  test('web-components/ea686874: every element is autonomous and extends HTMLElement', async ({ page }) => {
    await recordPlatformCalls(page);
    await load(page, '/kitchen');
    const customized: { name: string }[] = await page.evaluate(() => (window as any).__defined.filter((d: any) => d.extends));
    expect(customized).toEqual([]);
    // The prototype chain reaches HTMLElement without passing a more specific element class, and no markup uses `is`.
    const wrong = await page.evaluate(
      (tags) =>
        tags.filter((t) => {
          let p = Object.getPrototypeOf(customElements.get(t)!);
          while (p && !/^HTML\w*Element$/.test(p.name)) p = Object.getPrototypeOf(p);
          return p !== HTMLElement;
        }),
      tags,
    );
    expect(wrong).toEqual([]);
    await expect(page.locator('[is]')).toHaveCount(0);
  });
});
