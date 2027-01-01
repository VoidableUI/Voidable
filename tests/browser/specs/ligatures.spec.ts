// SPDX-License-Identifier: MIT
//
// The page's ligature setting, data-void-ligatures on <html>: off without it, in the text of every component, and the
// font's own with "on". Code blocks, inline code, diffs and logs are in code-diff.spec.ts.
//
// Inter joins => into an arrow and JetBrains Mono != into one sign. Drawn in one element and in two, a sign gives the
// same pixels only when the font joins nothing.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, load, settle, type Page } from '../helpers/test';
import { differ, loadFonts } from '../helpers/pixels';

const DIST = join(import.meta.dirname, '../../../packages/theme/dist');

const setting = (page: Page, value: string | null) =>
  page.evaluate((v) => (v === null ? document.documentElement.removeAttribute('data-void-ligatures') : document.documentElement.setAttribute('data-void-ligatures', v)), value);

async function mount(page: Page, html: string): Promise<void> {
  await load(page, '/blank');
  await page.evaluate((markup) => (document.body.innerHTML = markup), html);
  await settle(page);
}

const SIGN = '=&gt;';
/** Where the sign is, with the element whose text is rewritten. The box is fixed, so that only the sign can differ. */
const TEXT: Record<string, [html: string, text: string]> = {
  'a paragraph of the page': [`<p id="box">${SIGN}</p>`, '#box'],
  'running text in prose': [`<void-prose id="box"><p>${SIGN}</p></void-prose>`, '#box p'],
  'a button': [`<void-button id="box">${SIGN}</void-button>`, '#box'],
  'a native button of the page': [`<button id="box" style="font-family: Inter">${SIGN}</button>`, '#box'],
  'a card': [`<void-card id="box"><void-card-body><p>${SIGN}</p></void-card-body></void-card>`, '#box p'],
  'a type role': [`<span id="box" data-void-type="body">${SIGN}</span>`, '#box'],
  'a detail grid': [`<dl id="box" class="detail-grid"><dt class="detail-label">${SIGN}</dt></dl>`, '#box dt'],
};

test.describe('=> in the text font', () => {
  for (const [name, [html, text]] of Object.entries(TEXT)) {
    test(name, async ({ page }) => {
      await mount(page, `<main style="padding: 1rem">${html}</main>`);
      await loadFonts(page, 'Inter');
      await page.locator('#box').evaluate((el: HTMLElement) => Object.assign(el.style, { display: 'block', inlineSize: '200px', textAlign: 'start' }));
      const write = (...parts: string[]) =>
        page.locator(text).evaluate((el, texts) => el.replaceChildren(...texts.map((t) => Object.assign(document.createElement('span'), { textContent: t }))), parts);
      const shot = async () => (await page.locator('#box').screenshot()).toString('base64');
      await write('=>');
      const off = await shot();
      await write('=', '>');
      expect(await differ(page, await shot(), off), 'in one element and in two').toBe(0);
      await write('=>');
      await setting(page, 'on');
      expect(await differ(page, await shot(), off), 'with the setting on').toBeGreaterThan(5);
      // Any other value is off, and the page follows the attribute without a reload.
      await setting(page, 'yes');
      expect(await differ(page, await shot(), off), 'with a value it does not know').toBe(0);
      await setting(page, 'on');
      await setting(page, null);
      expect(await differ(page, await shot(), off), 'with the attribute removed').toBe(0);
    });
  }

  test('in fields, whose text cannot be split: as wide as its two signs', async ({ page }) => {
    await mount(page, `<main style="padding: 1rem"><void-input id="a" value="=>"></void-input><void-textarea id="b" value="=>"></void-textarea></main>`);
    await loadFonts(page, 'Inter');
    for (const id of ['#a input', '#b textarea']) {
      const shot = async () => (await page.locator(id).screenshot()).toString('base64');
      const off = await shot();
      await setting(page, 'on');
      expect(await differ(page, await shot(), off), `${id} with the setting on`).toBeGreaterThan(5);
      await setting(page, null);
      expect(await differ(page, await shot(), off), `${id} off again`).toBe(0);
    }
  });
});

test.describe('scripts that join their letters', () => {
  // Lam-alef, the name of God and final forms; conjuncts, a reph and vowel signs before and after.
  for (const [family, dir, sample] of [
    ['Noto Naskh Arabic', 'rtl', 'السلام عليكم ورحمة الله لا إله محمد المستخدمين الإعدادات'],
    ['Noto Sans Devanagari', 'ltr', 'क्षत्रिय ज्ञान श्री द्वितीय प्रार्थना हिन्दी विद्यार्थी'],
  ] as const) {
    test(`${family} is drawn the same with the setting off and on`, async ({ page }) => {
      await mount(page, `<main style="padding: 1rem"><void-card id="box" dir="${dir}" style="inline-size: 700px"><void-card-body><p style="font-family: '${family}'; font-size: 30px; line-height: 2; letter-spacing: normal"></p></void-card-body></void-card></main>`);
      await loadFonts(page, family);
      const p = page.locator('#box p');
      await p.evaluate((el, t) => (el.textContent = t), sample);
      await expect(p).toHaveCSS('font-variant-ligatures', 'none');
      const shot = async () => (await page.locator('#box').screenshot()).toString('base64');
      const off = await shot();
      await setting(page, 'on');
      await expect(p).toHaveCSS('font-variant-ligatures', 'normal');
      expect(await differ(page, await shot(), off)).toBe(0);
      // The letters are joined at all: apart, they look different.
      await p.evaluate((el) => (el.textContent = [...el.textContent!].join('\u200c')));
      expect(await differ(page, await shot(), off)).toBeGreaterThan(100);
    });
  }
});

test('an application in a shadow root follows the setting of its page', async ({ page }) => {
  await mount(page, '<div id="app"></div>');
  const css = readFileSync(join(DIST, 'core.css'), 'utf8');
  await page.evaluate((text) => {
    const root = document.getElementById('app')!.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(text);
    root.adoptedStyleSheets = [sheet];
    root.innerHTML = '<void-card><void-card-body><p>=&gt;</p></void-card-body></void-card><span data-void-type="code">!=</span>';
  }, css);
  for (const [value, drawn] of [[null, 'none'], ['on', 'normal'], ['off', 'none']] as const) {
    await setting(page, value);
    for (const el of ['#app p', '#app span']) await expect(page.locator(el)).toHaveCSS('font-variant-ligatures', drawn);
  }
});

test('without the base, text outside the components is the application\'s', async ({ page }) => {
  await page.goto('/blank');
  await page.evaluate((css) => {
    document.querySelectorAll('link[rel="stylesheet"], style').forEach((el) => el.remove());
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    document.body.innerHTML = '<p id="own">=&gt;</p><void-card><p id="in">=&gt;</p></void-card>';
  }, readFileSync(join(DIST, 'core.css'), 'utf8'));
  await expect(page.locator('#own')).toHaveCSS('font-variant-ligatures', 'normal');
  await expect(page.locator('#in')).toHaveCSS('font-variant-ligatures', 'none');
  // What the theming guide says to write.
  await page.addStyleTag({ content: 'body { font-variant-ligatures: var(--void-ligatures); }' });
  await expect(page.locator('#own')).toHaveCSS('font-variant-ligatures', 'none');
  await setting(page, 'on');
  await expect(page.locator('#own')).toHaveCSS('font-variant-ligatures', 'normal');
});

test.describe('every text of the components', () => {
  for (const path of ['/kitchen', '/widgets', '/charts', '/overlays', '/pickers', '/log-view', '/table-data', '/a2ui', '/mermaid', '/player', '/image', '/model-viewer']) {
    test(`on ${path}`, async ({ page, allowPageErrors }) => {
      allowPageErrors.value = true; // Of no interest here: the specs of these pages check them.
      await page.goto(path);
      await page.waitForFunction(() => typeof (window as any).__settle === 'function');
      await settle(page);
      /** What draws text in or as a theme element and is not drawn with `want`. */
      const wrong = (want: string, hidden: boolean) =>
        page.evaluate(([want, hidden]) => {
          let seen = 0;
          const out = new Set<string>();
          const walk = (root: Document | ShadowRoot, inside: boolean) => {
            for (const el of root.querySelectorAll('*')) {
              if (el.shadowRoot) walk(el.shadowRoot, true);
              const host = el.closest('[class*="void-"]') ?? (() => { for (let n: Element | null = el; n; n = n.parentElement) if (n.localName.startsWith('void-')) return n; return null; })();
              if ((!host && !inside) || /^(style|script|title|desc|option|optgroup)$/.test(el.localName)) continue;
              if (el.getAttribute('part') !== null && el.textContent === '×') continue; // A close button: one sign.
              if (!hidden && !el.getClientRects().length) continue;
              const check = (pseudo?: string) => {
                seen++;
                const got = getComputedStyle(el, pseudo).fontVariantLigatures;
                if (got !== want) out.add(`${host?.localName ?? 'shadow'} ${el.localName}${pseudo ?? ''}: ${got}`);
              };
              if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) || el.matches('input, textarea, select')) check();
              for (const pseudo of ['::before', '::after']) if (!['', 'none', 'normal', '""'].includes(getComputedStyle(el, pseudo).content)) check(pseudo);
            }
          };
          walk(document, false);
          return { seen, wrong: [...out] };
        }, [want, hidden] as const);
      const off = await wrong('none', true);
      expect(off.seen, 'the page shows text').toBeGreaterThan(0);
      expect(off.wrong).toEqual([]);
      await setting(page, 'on');
      // WebKit computes the style of what is hidden again only when it is shown.
      expect((await wrong('normal', false)).wrong).toEqual([]);
    });
  }
});
