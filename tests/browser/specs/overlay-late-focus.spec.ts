// SPDX-License-Identifier: MIT
//
// Where focus goes when an overlay opens with content that has not drawn itself yet: its content and `open` arrive
// together, so the overlay opens before the controls in it had their first update. A control whose focusable element
// is part of what it draws must not be skipped for the next one.
import { test, expect, load, settle, type Page } from '../helpers/test';

/** Each is the first control of the overlay, before a native button that can take focus at once. */
const CONTROLS: Record<string, string> = {
  'void-file-upload': '<void-file-upload></void-file-upload>',
  'void-input': '<void-input aria-label="Name"></void-input>',
  'void-textarea': '<void-textarea aria-label="Notes"></void-textarea>',
  'void-number-input': '<void-number-input aria-label="Count"></void-number-input>',
  'void-action-input': '<void-action-input aria-label="Link"></void-action-input>',
  'void-compose-input': '<void-compose-input aria-label="Message"></void-compose-input>',
  'void-pin-input': '<void-pin-input aria-label="Code"></void-pin-input>',
  'void-tags-input': '<void-tags-input aria-label="Tags"></void-tags-input>',
  'void-editable': '<void-editable aria-label="Title" value="Title"></void-editable>',
  'void-select': '<void-select aria-label="Size"><select><option value="s">Small</option></select></void-select>',
  'void-combobox': '<void-combobox aria-label="City"><void-combobox-content><void-option value="a">A</void-option></void-combobox-content></void-combobox>',
  'void-multiselect': '<void-multiselect aria-label="Cities"><void-multiselect-content><void-option value="a">A</void-option></void-multiselect-content></void-multiselect>',
  'void-time-picker': '<void-time-picker aria-label="Time"></void-time-picker>',
  'void-date-picker': '<void-date-picker aria-label="Day"></void-date-picker>',
  'void-calendar': '<void-calendar></void-calendar>',
  'void-color-picker': '<void-color-picker aria-label="Colour"></void-color-picker>',
  'void-emoji-picker': '<void-emoji-picker></void-emoji-picker>',
  'void-slider': '<void-slider aria-label="Volume"></void-slider>',
  'void-checkbox': '<void-checkbox>Agree</void-checkbox>',
  'void-checkbox-group': '<void-checkbox-group label="Sizes"><void-checkbox value="s">Small</void-checkbox></void-checkbox-group>',
  'void-radio-group': '<void-radio-group label="Size"><void-radio value="s">Small</void-radio><void-radio value="m">Medium</void-radio></void-radio-group>',
  'void-switch': '<void-switch>Wi-Fi</void-switch>',
  'void-toggle': '<void-toggle>Bold</void-toggle>',
  'void-toggle-group': '<void-toggle-group aria-label="Style"><void-toggle value="b">Bold</void-toggle></void-toggle-group>',
  'void-segmented-control': '<void-segmented-control aria-label="View"><void-segmented-control-item value="a">A</void-segmented-control-item></void-segmented-control>',
  'void-button': '<void-button>Go</void-button>',
  'void-hamburger': '<void-hamburger></void-hamburger>',
  'void-tag': '<void-tag removable>Red</void-tag>',
  'void-file-chip': '<void-file-chip name="a.txt" removable></void-file-chip>',
  'void-pagination': '<void-pagination total="50" page="2"></void-pagination>',
  'void-tabs': '<void-tabs value="a"><void-tabs-list><void-tabs-trigger value="a">A</void-tabs-trigger></void-tabs-list><void-tabs-content value="a">Text</void-tabs-content></void-tabs>',
  'void-accordion': '<void-accordion><void-accordion-item value="a"><void-accordion-trigger>A</void-accordion-trigger><void-accordion-content>Text</void-accordion-content></void-accordion-item></void-accordion>',
  'void-collapsible': '<void-collapsible><void-collapsible-trigger>More</void-collapsible-trigger><void-collapsible-content>Text</void-collapsible-content></void-collapsible>',
  'void-field with a file upload': '<void-field label="Files"><void-file-upload></void-file-upload></void-field>',
  'void-field with an input': '<void-field label="Name"><void-input></void-input></void-field>',
};

const OVERLAYS = ['void-dialog', 'void-drawer'] as const;

interface Result {
  /** The focused element is in `#first`. */
  first: boolean;
  /** What has focus, for a readable failure. */
  active: string;
  /** What else had focus on the way there, the close button and the panel included. */
  passed: string[];
}

/** Adds an open overlay with `content` in one go, and says where focus is once everything has drawn itself. */
async function openWith(page: Page, overlay: string, content: string, attrs = ''): Promise<Result> {
  await page.evaluate(
    ({ overlay, content, attrs }) => {
      const log: Element[] = ((window as any).__focused = []);
      const root = document.getElementById('root')!;
      // On the overlay itself: an event inside its shadow root is seen from here with its real target.
      root.addEventListener('focusin', (e) => log.push(e.composedPath()[0] as Element));
      root.innerHTML = `<${overlay} open ${attrs}><${overlay}-title>Title</${overlay}-title><${overlay}-body>${content}<button id="next">Next</button></${overlay}-body></${overlay}>`;
    },
    { overlay, content, attrs },
  );
  await settle(page);
  return page.evaluate(() => {
    const name = (el: Element | null) => (el ? `${el.localName}${el.id && `#${el.id}`}` : 'none');
    const active = document.activeElement;
    return {
      first: !!active?.closest('#first'),
      active: name(active),
      passed: ((window as any).__focused as Element[]).filter((el) => el !== active).map(name),
    };
  });
}

/** The ids of the elements in the content that had focus, in order. */
const focused = (page: Page) => page.evaluate(() => ((window as any).__focused as Element[]).map((el) => el.id || el.localName));

for (const overlay of OVERLAYS) {
  test.describe(`${overlay} that opens with content that is not drawn yet`, () => {
    test('focuses the drop zone of a file upload that comes first', async ({ page }) => {
      await load(page, '/blank');
      const result = await openWith(page, overlay, `<div id="first">${CONTROLS['void-file-upload']}</div><void-select aria-label="Size"><select><option>Small</option></select></void-select>`);
      expect(result).toEqual({ first: true, active: 'div', passed: [] });
      await expect(page.locator('#first void-file-upload [tabindex="0"]')).toBeFocused();
    });

    for (const attrs of ['', 'hide-close']) {
      test(`focuses the first control, whichever it is${attrs && ', without a close button'}`, async ({ page }) => {
        await load(page, '/blank');
        for (const [name, markup] of Object.entries(CONTROLS)) {
          const result = await openWith(page, overlay, `<div id="first">${markup}</div>`, attrs);
          expect.soft(result, name).toEqual({ first: true, active: expect.any(String), passed: [] });
        }
      });
    }

    test('focuses an upload added in the same task as it is opened', async ({ page }) => {
      await load(page, '/blank');
      for (const order of ['content first', 'open first']) {
        await page.evaluate(
          async ({ overlay, order }) => {
            const root = document.getElementById('root')!;
            root.innerHTML = `<${overlay}><${overlay}-title>Title</${overlay}-title><${overlay}-body></${overlay}-body></${overlay}>`;
            await (window as any).__settle(document);
            const host = root.firstElementChild as HTMLElement & { open: boolean };
            if (order === 'open first') host.open = true;
            host.querySelector(`${overlay}-body`)!.innerHTML = '<void-file-upload></void-file-upload><button id="next">Next</button>';
            host.open = true;
          },
          { overlay, order },
        );
        await settle(page);
        await expect(page.locator('void-file-upload [tabindex="0"]'), order).toBeFocused();
      }
    });

    test('focuses an upload in a copied template', async ({ page }) => {
      await load(page, '/blank');
      await page.evaluate((overlay) => {
        const template = document.createElement('template');
        template.innerHTML = `<${overlay} open><${overlay}-title>Title</${overlay}-title><${overlay}-body><void-file-upload></void-file-upload><button id="next">Next</button></${overlay}-body></${overlay}>`;
        // As a framework does: the elements are all created before any of them is connected.
        document.getElementById('root')!.append(document.importNode(template.content, true));
      }, overlay);
      await settle(page);
      await expect(page.locator('void-file-upload [tabindex="0"]')).toBeFocused();
    });

    test('focuses the control of an [autofocus] component that is not drawn yet', async ({ page }) => {
      await load(page, '/blank');
      for (const markup of [
        '<void-input id="auto" aria-label="Name" autofocus></void-input>',
        '<void-file-upload id="auto" autofocus></void-file-upload>',
        '<void-field label="Files"><void-file-upload id="auto" autofocus></void-file-upload></void-field>',
        '<void-checkbox id="auto" autofocus>Agree</void-checkbox>',
      ]) {
        const result = await openWith(page, overlay, `<void-input aria-label="Before"></void-input>${markup}`);
        expect.soft(result.passed, markup).toEqual([]);
        expect.soft(await page.evaluate(() => !!document.activeElement?.closest('#auto')), markup).toBe(true);
      }
    });

    test('does not wait for an element that is not defined', async ({ page }) => {
      await load(page, '/blank');
      const result = await openWith(page, overlay, '<x-later autofocus></x-later>');
      expect(result).toEqual({ first: false, active: 'button#next', passed: [] });
      // Defined at last, it does not take the focus from where the user is by now.
      await page.evaluate(() => {
        customElements.define('x-later', class extends HTMLElement {
          connectedCallback() { this.innerHTML = '<button>Later</button>'; }
        });
      });
      await settle(page);
      await expect(page.locator('#next')).toBeFocused();
    });

    test('leaves the focus where the application or the user moved it', async ({ page }) => {
      await load(page, '/blank');
      // By the application, as the overlay says that it is open.
      await page.evaluate((overlay) => {
        const host = document.createElement(overlay);
        host.innerHTML = `<${overlay}-title>Title</${overlay}-title><${overlay}-body><void-file-upload></void-file-upload><button id="next">Next</button></${overlay}-body>`;
        host.addEventListener('void-open', () => document.getElementById('next')!.focus());
        host.toggleAttribute('open', true);
        document.getElementById('root')!.append(host);
      }, overlay);
      await settle(page);
      await expect(page.locator('#next')).toBeFocused();
      // By the user.
      await openWith(page, overlay, '<void-file-upload></void-file-upload>');
      await page.locator('#next').focus();
      await settle(page);
      await expect(page.locator('#next')).toBeFocused();
      expect((await focused(page)).at(-1)).toBe('next');
    });

    test('leaves the focus to an element that takes it as it draws itself', async ({ page }) => {
      await load(page, '/blank');
      await page.evaluate(() => {
        const VoidElement: typeof HTMLElement = (window as any).VoidUI.VoidElement;
        customElements.define('x-greedy', class extends VoidElement {
          firstUpdated() {
            this.innerHTML = '<button>One</button><button id="mine">Two</button>';
            this.querySelector<HTMLElement>('#mine')!.focus();
          }
        });
      });
      await openWith(page, overlay, '<x-greedy></x-greedy>');
      await expect(page.locator('#mine')).toBeFocused();
    });
  });
}

test('a popover the user opens focuses an upload that is not drawn yet', async ({ page }) => {
  await load(page, '/blank');
  await page.evaluate(async () => {
    const root = document.getElementById('root')!;
    root.innerHTML = '<void-popover><void-popover-trigger><button id="open">Open</button></void-popover-trigger><void-popover-content></void-popover-content></void-popover>';
    await (window as any).__settle(document);
    // The application fills it as the user opens it.
    document.getElementById('open')!.addEventListener('click', () => {
      root.querySelector('void-popover-content')!.innerHTML = '<void-file-upload></void-file-upload><button id="next">Next</button>';
    });
  });
  await page.locator('#open').click();
  await settle(page);
  await expect(page.locator('void-file-upload [tabindex="0"]')).toBeFocused();
});

test('a modal that arrives open inside an open modal keeps the focus', async ({ page }) => {
  await load(page, '/blank');
  await openWith(page, 'void-dialog', '<void-file-upload></void-file-upload><void-dialog open><void-dialog-title>Inner</void-dialog-title><void-dialog-body><void-input id="inner" aria-label="Name"></void-input></void-dialog-body></void-dialog>');
  await expect(page.locator('#inner input')).toBeFocused();
});
