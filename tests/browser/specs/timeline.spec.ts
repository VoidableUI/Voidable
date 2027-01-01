// SPDX-License-Identifier: MIT
//
// void-timeline (a native ol): the line runs from one avatar to just before the
// next, however long the entry is and whenever its picture arrives; the names
// start on one line; nothing leaves a phone's page; the list stays a list.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, load, settle, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';

async function show(page: Page, html: string) {
  await load(page, 'blank');
  await page.evaluate((h) => {
    document.documentElement.dataset.animSpeed = 'off';
    document.body.innerHTML = h;
  }, html);
  await settle(page);
}

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const avatar = (attrs = '') => `<void-avatar ${attrs} initials="AO" aria-hidden="true"></void-avatar>`;
const entry = (content = '', marker = avatar(), name = 'Ada Okafor') =>
  `<li>${marker}<p><strong>${name}</strong> <time datetime="2027-01-01T10:42Z">10:42</time></p>${content}</li>`;
const timeline = (...entries: string[]) => `<void-timeline><ol>${entries.join('')}</ol></void-timeline>`;
const lines = (n: number) => `<p>${Array.from({ length: n }, (_, i) => `Line ${i + 1}`).join('<br>')}</p>`;

/** Per entry: its marker, its line (null when none is drawn) and the start of its head, from the entry's start edge. */
const measure = (page: Page) => page.evaluate(() => [...document.querySelectorAll('void-timeline > ol > li')].map((li) => {
  const box = li.getBoundingClientRect();
  const rtl = getComputedStyle(li).direction === 'rtl';
  const fromStart = (r: DOMRect) => (rtl ? box.right - r.right : r.left - box.left);
  const marker = li.children[0].getBoundingClientRect();
  const s = getComputedStyle(li, '::before');
  const width = parseFloat(s.borderInlineEndWidth);
  return {
    marker: { top: marker.top, bottom: marker.bottom, centre: fromStart(marker) + marker.width / 2 },
    line: s.content === 'none' ? null : {
      top: box.top + parseFloat(s.top),
      bottom: box.bottom - parseFloat(s.bottom),
      height: parseFloat(s.height),
      centre: parseFloat(s.insetInlineStart) + parseFloat(s.width) - (s.boxSizing === 'border-box' ? width / 2 : -width / 2),
      style: s.borderInlineEndStyle,
      width,
    },
    head: fromStart(li.children[1].getBoundingClientRect()),
  };
}));

async function expectJoined(page: Page) {
  const entries = await measure(page);
  entries.forEach(({ marker, line }, i) => {
    const next = entries[i + 1];
    if (!next) {
      expect(line, 'no line after the last entry').toBeNull();
      return;
    }
    expect(line, `entry ${i} has a line`).not.toBeNull();
    expect(line!.style).toBe('solid');
    expect(line!.width).toBeGreaterThanOrEqual(1);
    expect(line!.height, `line ${i} can be seen`).toBeGreaterThan(8);
    expect(line!.top - marker.bottom, `gap above line ${i}`).toBeCloseTo(4, 0);
    expect(next.marker.top - line!.bottom, `gap below line ${i}`).toBeCloseTo(4, 0);
    expect(Math.abs(line!.centre - marker.centre), `line ${i} is under the middle of its marker`).toBeLessThanOrEqual(1);
  });
  return entries;
}

for (const dir of ['ltr', 'rtl']) {
  test(`the line ends just before the next avatar, for any length of text (${dir})`, async ({ page }) => {
    await show(page, `<div dir="${dir}">${timeline(entry(), entry(lines(1)), entry(lines(10)), entry(lines(1), ICON), entry(lines(1)))}</div>`);
    const entries = (await expectJoined(page))!;
    expect(new Set(entries.map((e) => Math.round(e.head))), 'all names start on one line').toEqual(new Set([52]));
  });
}

test('the line grows with a picture that loads late', async ({ page }) => {
  await show(page, timeline(entry('<img alt="A grey square">'), entry(lines(1))));
  const before = (await expectJoined(page))!;
  await page.locator('img').evaluate(async (img: HTMLImageElement) => {
    img.src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="grey"/></svg>')}`;
    await img.decode();
  });
  await settle(page);
  const after = (await expectJoined(page))!;
  expect(after[0].line!.height - before[0].line!.height).toBeGreaterThan(250);
});

test('avatars of other sizes stand on the line, and the names stay on one line', async ({ page }) => {
  const sized = (...sizes: string[]) => timeline(...sizes.map((s) => entry(lines(2), avatar(s && `size="${s}"`))));
  for (const [sizes, head] of [[['sm', 'sm'], 40], [['sm', '', 'sm'], 52], [['lg', 'sm', ''], 68]] as const) {
    await show(page, sized(...sizes));
    const entries = (await expectJoined(page))!;
    expect(new Set(entries.map((e) => Math.round(e.head))), sizes.join()).toEqual(new Set([head]));
  }
});

test('a head alone stands in the middle of its avatar', async ({ page }) => {
  await show(page, timeline(entry(), entry()));
  const off = await page.locator('li').first().evaluate((li) => {
    const mid = (r: DOMRect) => r.top + r.height / 2;
    return Math.abs(mid(li.querySelector('strong')!.getBoundingClientRect()) - mid(li.children[0].getBoundingClientRect()));
  });
  expect(off).toBeLessThanOrEqual(1.5);
});

test('a time on a line of its own starts where the name does', async ({ page }) => {
  await show(page, `<div style="width: 150px">${timeline(entry())}</div>`);
  const [name, time] = await page.evaluate(() => ['strong', 'time'].map((t) => document.querySelector(`void-timeline ${t}`)!.getClientRects()[0]));
  expect(time.top).toBeGreaterThan(name.top + 10);
  expect(time.left).toBeCloseTo(name.left, 0);
});

const LONG = 'x'.repeat(120);
const RICH = `<p>${LONG}</p><p>Set <code>${LONG}</code></p>
  <ul><li>One</li><li>${LONG}</li></ul>
  <void-code><pre><code>const a = '${LONG}';</code></pre></void-code>
  <svg width="900" height="40" role="img" aria-label="A wide picture" viewBox="0 0 900 40"><rect width="900" height="40" fill="grey"/></svg>
  <void-actions><void-button size="sm">Reply</void-button><void-button size="sm">Open the whole schedule</void-button><void-button size="sm">Share</void-button></void-actions>`;

for (const width of [390, 360]) {
  for (const dir of ['ltr', 'rtl']) {
    test(`nothing leaves the page at ${width}px (${dir})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await show(page, `<main dir="${dir}"><void-page>${timeline(entry(RICH, avatar(), `Ada ${LONG}`), entry(lines(1)))}</void-page></main>`);
      await expectJoined(page);
      const out = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth - innerWidth,
        children: [...document.querySelectorAll('void-timeline > ol > li > *')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.left < 0 || r.right > innerWidth;
        }).map((e) => e.tagName),
      }));
      expect(out.page).toBeLessThanOrEqual(0);
      expect(out.children).toEqual([]);
    });
  }
}

test('text keeps the reading width of the theme', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await show(page, timeline(entry(`<p id="text">${'A sentence to read. '.repeat(40)}</p>`)));
  const [text, measureWidth] = await page.evaluate(() => {
    const probe = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'width: var(--void-measure)' }));
    return [document.getElementById('text')!, probe].map((e) => e.getBoundingClientRect().width);
  });
  expect(text).toBeCloseTo(measureWidth, 0);
});

test('it is a list of its entries, and axe finds nothing', async ({ page, browserName }) => {
  await show(page, `<main><h1>History</h1>${timeline(entry(lines(1)), entry(lines(1), ICON), entry('<ul><li>One</li></ul><void-button>Reply</void-button>'))}</main>`);
  await expect(page.getByRole('list').first()).toBeVisible();
  // `none` would take the role of a list away in Safari.
  expect(await page.locator('void-timeline > ol').evaluate((e) => getComputedStyle(e).listStyleType)).toBe('""');
  if (browserName !== 'chromium') return;
  await addAxe(page);
  for (const scheme of ['dark', 'light']) {
    await page.evaluate((s) => { document.documentElement.setAttribute('data-theme', s); }, scheme);
    await settle(page);
    const violations = await page.evaluate(async () => (await (window as any).axe.run(document.querySelector('main'))).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join()}`));
    expect(violations, scheme).toEqual([]);
  }
});

test('forced colours keep the line and the disc of an icon', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium emulates forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await show(page, timeline(entry(lines(1), ICON), entry(lines(1))));
  await expectJoined(page);
  const drawn = await page.locator('li').first().evaluate((li) => ({
    line: getComputedStyle(li, '::before').borderInlineEndColor,
    text: getComputedStyle(li).color,
    disc: getComputedStyle(li.querySelector('svg')!).outlineStyle,
    fill: getComputedStyle(li.querySelector('svg')!).backgroundColor,
    icon: getComputedStyle(li.querySelector('svg')!).color,
  }));
  expect(drawn.line).toBe(drawn.text);
  expect(drawn.disc).toBe('solid');
  expect(drawn.icon).toBe(drawn.text);
  expect(drawn.fill).not.toBe(drawn.icon);
});

const SKINS = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/theme/dist/skins');
for (const skin of ['loft', 'slab']) {
  test(`the line is drawn under ${skin}`, async ({ page }) => {
    await show(page, timeline(entry(lines(1)), entry(lines(10)), entry()));
    await page.addStyleTag({ content: readFileSync(join(SKINS, `${skin}.css`), 'utf8') });
    await page.evaluate((s) => { document.documentElement.dataset.voidSkin = s; }, skin);
    await settle(page);
    await expectJoined(page);
  });
}
