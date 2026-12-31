// SPDX-License-Identifier: MIT
//
// A ghost button has the outline box when it shows a word, and only then: owner decision. An icon with a count, a
// wrapped icon, a symbol or one letter used as a glyph stays plain, however it is written. What a button with a word
// looks like is in word-button-border.spec.ts, and one with a single icon in ghost-button.spec.ts.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist');
const { themes, skins } = JSON.parse(readFileSync(join(DIST, 'exports.json'), 'utf8')) as { themes: string[]; skins: string[] };
const ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8h12"/></svg>';
const SR_ONLY = 'position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap';

const PLAIN: Record<string, string> = {
  'icon and count': `${ICON}<span>3</span>`,
  'icon and capped count': `${ICON}<span>99+</span>`,
  'icon and bare count': `${ICON} 3`,
  'icon and badge': `${ICON}<void-badge>12%</void-badge>`,
  'wrapped icon': `<span>${ICON}</span>`,
  'two icons, one hidden': `${ICON}<svg viewBox="0 0 16 16" width="16" height="16" style="display: none"><path d="M8 2v12"/></svg>`,
  times: '×',
  minus: '−',
  plus: '+',
  up: '↑',
  down: '↓',
  emoji: '👍🏽',
  'B as a glyph': '<span>B</span>',
  'I as a glyph': '<span>I</span>',
  'symbol in a link': '<a href="#a">×</a>',
  'hidden attribute': `${ICON}<span hidden>Notifications</span>`,
  'display none': `${ICON}<span style="display: none">Notifications</span>`,
  'display none, deeper': `${ICON}<span class="gone"><b>Notifications</b></span>`,
  'visually hidden': `${ICON}<span style="${SR_ONLY}">Notifications</span>`,
  'visually hidden, by class': `<span>3</span><span class="sr-only">unread</span>`,
};
const WORDS: Record<string, string> = {
  word: 'Copy',
  'two letters': 'OK',
  'word in an element': '<span>Copy</span>',
  'icon and word': `${ICON}<span>Copy</span>`,
  'word and count': '<span>Inbox</span><span>3</span>',
  'word in a link': '<a href="#a"><span>Open</span></a>',
  Han: '開',
  'Han in an element': '<span>開</span>',
  Hebrew: 'פתח',
  'invisible label under a spinner': '<span style="visibility: hidden">Save</span>',
};
const CSS = `.gone { display: none } .sr-only { ${SR_ONLY} } @media (max-width: 600px) { .wide { display: none } }`;

const button = (name: string, html: string, attrs = '') => `<void-button data-name="${name}" variant="ghost" aria-label="Notifications" ${attrs}>${html}</void-button>`;
const all = (set: Record<string, string>, attrs = '') => Object.entries(set).map(([name, html]) => button(name, html, attrs)).join('');

async function put(page: Page, html: string, css = CSS): Promise<void> {
  await page.evaluate(({ html, css }) => {
    document.documentElement.setAttribute('data-anim-speed', 'off');
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    document.getElementById('root')!.innerHTML = `<div style="display: flex; flex-wrap: wrap; gap: 8px">${html}</div>`;
  }, { html, css });
  await settle(page);
}

/** The names of the buttons that draw a box: a border, a fill or a shadow. */
const boxed = (page: Page) =>
  page.evaluate(() => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const seen = (colour: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[3]! > 0;
    };
    return [...document.querySelectorAll<HTMLElement>('void-button[data-name]')]
      .filter((b) => { const s = getComputedStyle(b); return seen(s.borderTopColor) || seen(s.backgroundColor) || s.boxShadow !== 'none'; })
      .map((b) => b.dataset.name);
  });

test('SymbolButtonStaysPlain: no word, no box; a word, a box', async ({ page }) => {
  await load(page, '/blank');
  await put(page, all(PLAIN) + all(WORDS));
  await expect.poll(() => boxed(page)).toEqual(Object.keys(WORDS));
  // `icon-only` keeps its meaning: one icon and nothing else.
  expect(await page.locator('void-button[icon-only]').count()).toBe(0);
});

test('SymbolButtonStaysPlain: in every theme and skin', async ({ page }) => {
  await load(page, '/blank');
  for (const file of [...themes.map((t) => `themes/${t}.css`), ...skins.map((s) => `skins/${s}.css`)]) await page.addStyleTag({ content: readFileSync(join(DIST, file), 'utf8') });
  await put(page, all(PLAIN) + all(PLAIN, 'color="error"') + all(PLAIN, 'aria-disabled="true"'));
  for (const [attr, value] of [...themes.map((t) => ['data-void-theme', t]), ...skins.map((s) => ['data-void-skin', s])] as [string, string][]) {
    await page.evaluate(([attr, value]) => {
      const root = document.documentElement;
      for (const a of ['data-void-theme', 'data-void-skin']) root.removeAttribute(a);
      root.setAttribute(attr, value);
    }, [attr, value] as const);
    await expect.poll(() => boxed(page), { message: `${attr} ${value}` }).toEqual([]);
  }
});

test('SymbolButtonStaysPlain: it follows its content', async ({ page }) => {
  await load(page, '/blank');
  await put(page, button('count', `${ICON}<span>9</span>`) + button('copy', '<span>Copy</span>') + button('swap', '<span>×</span>') + button('bare', '×'));
  // Every state the box had, not only the last: a count or a label that changes must not blink.
  await page.evaluate(() => {
    const log: string[] = ((window as unknown as { log: string[] }).log = []);
    new MutationObserver((records) => { for (const r of records) log.push((r.target as HTMLElement).dataset.name!); }).observe(document.getElementById('root')!, { subtree: true, attributes: true, attributeFilter: ['symbol-only', 'icon-only'] });
  });
  const width = () => page.locator('[data-name="swap"]').evaluate((b) => { const s = getComputedStyle(b); return [s.padding, s.borderWidth, s.height, s.minWidth]; });
  const say = async (name: string, text: string) => {
    await page.locator(`[data-name="${name}"]`).evaluate((b, text) => { const t = b.querySelector('span')?.firstChild ?? b.firstChild!; t.nodeValue = text; }, text);
    await settle(page);
  };
  await expect.poll(() => boxed(page)).toEqual(['copy']);
  for (const n of ['10', '99+']) await say('count', n);
  await say('copy', 'Copied');
  expect(await boxed(page)).toEqual(['copy']);
  expect(await page.evaluate(() => (window as unknown as { log: string[] }).log)).toEqual([]);

  const plain = await width();
  for (const name of ['swap', 'bare']) await say(name, 'Close');
  await expect.poll(() => boxed(page)).toEqual(['copy', 'swap', 'bare']);
  expect(await width(), 'the box moves nothing').toEqual(plain);
  for (const name of ['swap', 'bare']) await say(name, '×');
  await expect.poll(() => boxed(page)).toEqual(['copy']);
  await say('swap', '開');
  await expect.poll(() => boxed(page)).toEqual(['copy', 'swap']);

  // Children, not text: the label is replaced by an icon in a span, then by a word.
  const fill = (html: string) => page.locator('[data-name="copy"]').evaluate((b, html) => { b.innerHTML = html; }, html);
  await fill(`<span>${ICON}</span>`);
  await expect.poll(() => boxed(page)).toEqual(['swap']);
  await fill('<span><b>Copy</b></span>');
  await expect.poll(() => boxed(page)).toEqual(['copy', 'swap']);
});

test('SymbolButtonStaysPlain: it follows a label that is shown or hidden', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await load(page, '/blank');
  // The full-width one keeps its own size when its label goes.
  await put(page, button('media', `${ICON}<span class="wide">Share</span>`) + button('full', `<a href="#a">${ICON}<span class="wide">Share</span></a>`, 'style="width: 300px"') + button('attr', `${ICON}<span hidden>Share</span>`) + button('class', `${ICON}<span class="gone">Share</span>`));
  await expect.poll(() => boxed(page)).toEqual(['media', 'full']);
  await page.setViewportSize({ width: 500, height: 600 });
  await expect.poll(() => boxed(page)).toEqual([]);
  await page.setViewportSize({ width: 900, height: 600 });
  await expect.poll(() => boxed(page)).toEqual(['media', 'full']);
  const label = (name: string) => page.locator(`[data-name="${name}"] span`);
  await label('attr').evaluate((el) => el.removeAttribute('hidden'));
  await label('class').evaluate((el) => el.classList.remove('gone'));
  await expect.poll(() => boxed(page)).toEqual(['media', 'full', 'attr', 'class']);
  await label('attr').evaluate((el) => el.setAttribute('hidden', ''));
  await label('class').evaluate((el) => el.classList.add('sr-only'));
  await expect.poll(() => boxed(page)).toEqual(['media', 'full']);
});

test('SymbolButtonStaysPlain: a button drawn later than it was added, and one that becomes a ghost', async ({ page }) => {
  await load(page, '/blank');
  await put(page, `<div id="closed" style="display: none">${all(PLAIN)}${all(WORDS)}</div>${button('variant', '×')}`);
  const variant = page.locator('[data-name="variant"]');
  await variant.evaluate((b) => b.setAttribute('variant', 'outline'));
  await page.evaluate(() => document.getElementById('closed')!.removeAttribute('style'));
  await expect.poll(() => boxed(page)).toEqual([...Object.keys(WORDS), 'variant']);
  await variant.evaluate((b) => b.setAttribute('variant', 'ghost'));
  await expect.poll(() => boxed(page)).toEqual(Object.keys(WORDS));
});

test('SymbolButtonStaysPlain: before the component is defined a word has its border', async ({ page }) => {
  await page.route('**/*.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.goto('/blank');
  await page.evaluate((html) => { document.getElementById('root')!.innerHTML = html; }, all(WORDS));
  expect(await page.evaluate(() => customElements.get('void-button'))).toBeUndefined();
  // The one case CSS cannot tell from an icon by itself is bare text beside an icon in a button with an aria-label.
  expect(await boxed(page)).toEqual(Object.keys(WORDS));
});
