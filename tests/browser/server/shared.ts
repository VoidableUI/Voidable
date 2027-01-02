// SPDX-License-Identifier: MIT
//
// What every server-backed spec needs: a test that fails on page and console
// errors, and a few helpers that wait on components rather than on time.
// Imported by server/<app>/*.spec.ts.
import { test as base, expect, type Page } from '@playwright/test';
import { expectNoBrowserStorage, storageReported, watchBrowserStorage, type Allowed } from '../helpers/browser-storage';
import { expectNoOtherHosts, watchOtherHosts } from '../helpers/other-hosts';

export { expect };
export { expectedFailure } from '../helpers/test';
export type { Page };

type Fixtures = {
  /** Page errors and console errors seen so far in this test. */
  errors: string[];
  /** Console errors a test expects (matched by substring) and does not want to fail on. */
  allowErrors: string[];
  /** Fails the test when a page asks another host for anything. `allowErrors` does not apply to it. */
  otherHosts: string[];
  /** Fails the test when a page uses browser storage, except what `frameworkStorage` names. */
  browserStorage: string[];
  /** VOID_CPU_THROTTLE=<rate>: Chromium runs the page that many times slower, as on a slow CI runner. Off by default. */
  cpuThrottle: void;
};

/** What the frameworks of the demos do by themselves. Ours, and the demos' own code, do none of it. */
const frameworkStorage: Allowed[] = [
  { api: 'document.cookie (read)', from: /\/turbo\.min[-\w]*\.js/, why: 'Turbo looks for a CSRF token in a cookie before it sends a form' },
  // By function, not by file: LiveView is in one bundle with the demo's own script.
  { api: 'sessionStorage', from: /\bnew (Live)?Socket \(/, why: 'LiveView keeps the position in the history, its debug switches and a fallback to long polling there' },
  { api: 'localStorage', from: /\bnew LiveSocket \(/, why: 'LiveView counts failed joins there, so that it does not reload a page for ever' },
  { api: 'document.cookie (write)', from: /\bObject\.(set|delete)Cookie \(/, why: 'LiveView passes the message of a redirect and the state of a reload to the server in a cookie' },
];

const throttle = Number(process.env.VOID_CPU_THROTTLE || 0);

export const test = base.extend<Fixtures>({
  cpuThrottle: [
    async ({ page }, use) => {
      if (throttle > 1) {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
      }
      await use();
    },
    { auto: true },
  ],
  otherHosts: [
    async ({ context }, use) => {
      const seen = watchOtherHosts(context);
      await use(seen);
      expectNoOtherHosts(seen);
    },
    { auto: true },
  ],
  browserStorage: [
    async ({ context }, use) => {
      const seen = await watchBrowserStorage(context, frameworkStorage);
      await use(seen);
      await storageReported(context);
      expectNoBrowserStorage(seen);
    },
    { auto: true },
  ],
  // A new array for every test: a test that pushes to it must not change the next one.
  allowErrors: async ({}, use) => use([]),
  errors: [
    async ({ page, allowErrors }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      await use(errors);
      const unexpected = errors.filter((e) => !allowErrors.some((a) => e.includes(a)));
      expect(unexpected, 'page and console errors').toEqual([]);
    },
    { auto: true },
  ],
});

/** Waits until every Voidable element has finished updating, charts have drawn in, and two frames have passed. */
export async function settle(page: Page) {
  await page.evaluate(async () => {
    const els = [...document.querySelectorAll('*')].filter((e) => e.tagName.startsWith('VOID-')) as any[];
    await Promise.all(els.map((e) => e.updateComplete));
    for (let i = 0; i < 120 && els.some((e) => e._phase === 'pre' || e._phase === 'animating'); i++) {
      await new Promise((r) => requestAnimationFrame(r));
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

/** Waits for the custom elements the page uses to be defined and updated. */
export async function ready(page: Page) {
  await page.waitForFunction(() => !!customElements.get('void-select') && !!customElements.get('void-input'));
  await settle(page);
}

/** What FormData the browser builds from a form, as [name, value] pairs. */
export const formEntries = (page: Page, selector: string) =>
  page.evaluate(
    (sel) => [...new FormData(document.querySelector(sel) as HTMLFormElement)].map(([k, v]) => [k, v instanceof File ? `File(${v.name},${v.size})` : String(v)] as [string, string]),
    selector,
  );

/**
 * Counts and tags what the page's components rendered, so a later check can tell
 * whether an update kept a node (`kept`) or duplicated what a component renders.
 */
export const mark = (page: Page, ids: string[]) =>
  page.evaluate((ids) => ids.forEach((id) => ((document.getElementById(id) as any).__mark = id)), ids);
export const kept = (page: Page, ids: string[]) =>
  page.evaluate((ids) => ids.filter((id) => (document.getElementById(id) as any)?.__mark === id), ids);

/**
 * A signature of the void-* elements under `selector`: tag, child count and visible text, in document order.
 * Two renders of the same markup (a fresh load, a restore from the page cache) give the same list.
 */
export const signature = (page: Page, selector: string) =>
  page.evaluate(
    (sel) =>
      [...document.querySelector(sel)!.querySelectorAll('*')]
        .filter((e) => e.tagName.startsWith('VOID-'))
        .map((e) => `${e.tagName.toLowerCase()}#${e.id} ${e.children.length} "${(e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60)}"`),
    selector,
  );

/**
 * Adds a tag with real typing. A server round trip can reset text typed into a field while its
 * patch lands (the liveview-typing-focus-lost defect), so the tag is typed again until its chip
 * renders; Enter is never pressed when the chip is already there, so it is added once.
 */
export async function addTag(page: Page, tag: string): Promise<void> {
  const chip = page.locator('#i-tags .void-tags-input-tag-text', { hasText: new RegExp(`^${tag}$`) });
  await expect(async () => {
    if (await chip.count()) return;
    await page.locator('#i-tags input').click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await page.keyboard.type(tag);
    await expect(page.locator('#i-tags input')).toHaveValue(tag, { timeout: 1000 });
    await page.keyboard.press('Enter');
    await expect(chip).toHaveCount(1, { timeout: 2000 });
  }).toPass({ timeout: 20_000 });
}

/**
 * The whole sequence a user would walk through on the lab form that every app carries
 * (ids i-name, i-email, i-bio, i-country, i-remember, i-plan, i-vol, i-news, i-seats, i-date,
 * i-tags, i-fw and i-skills): fills every control with real pointer and keyboard input.
 * Returns the date picked, as YYYY-MM-DD.
 */
export async function fillLabForm(page: Page, opts: { skip?: string[] } = {}): Promise<string> {
  const skip = new Set(opts.skip ?? []);
  const step = async (name: string, f: () => Promise<void>) => { if (!skip.has(name)) await f(); };
  await step('name', async () => { await page.locator('#i-name input').click(); await page.keyboard.type('Ada Lovelace'); });
  await step('email', async () => { await page.locator('#i-email input').click(); await page.keyboard.type('ada@example.com'); });
  await step('bio', async () => { await page.locator('#i-bio textarea').click(); await page.keyboard.type('Line one'); });
  await step('country', async () => { await page.locator('#i-country select').selectOption('au'); });
  await step('remember', async () => { await page.locator('#i-remember').click(); });
  await step('plan', async () => { await page.locator('#i-plan void-radio[value=pro]').click(); });
  await step('volume', async () => {
    await page.locator('#i-vol input').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
  });
  await step('news', async () => { await page.locator('#i-news').click(); });
  await step('seats', async () => { await page.locator('#i-seats').getByRole('button', { name: 'Increase Seats' }).click(); });
  let picked = '';
  await step('date', async () => {
    await page.locator('#i-date input').click();
    const day = page.locator('#i-date [role=grid] button:not([disabled])').nth(9);
    const label = (await day.getAttribute('aria-label'))!;
    await day.click();
    const d = new Date(label.replace(/^\w+, /, ''));
    picked = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  await step('tags', async () => {
    await expect(page.locator('#i-date [role=grid]')).toBeHidden();
    await addTag(page, 'alpha');
    await addTag(page, 'beta');
  });
  await step('framework', async () => {
    await page.locator('#i-fw input').click();
    await page.locator('#i-fw').getByRole('option', { name: 'Vue' }).click();
  });
  await step('skills', async () => {
    await page.locator('#i-skills .void-multiselect-trigger').click();
    await page.locator('#i-skills').getByRole('option', { name: 'JS' }).click();
    await page.locator('#i-skills').getByRole('option', { name: 'HTML' }).click();
    await page.locator('h1').click();
  });
  return picked;
}

/**
 * Types `text` into the control matched by `selector` one key at a time with
 * `delay` ms between keys (the pace of a fast typist, so server round trips
 * overlap) and reports what survived: the value before and after, and how
 * many keystrokes found focus somewhere else. Focus is checked after every key.
 */
export async function typeFast(page: Page, selector: string, text: string, delay = 30) {
  const control = page.locator(selector);
  await control.click();
  await control.press('End');
  const initial = await control.inputValue();
  let away = 0;
  for (const key of text) {
    await page.keyboard.type(key);
    if (!(await control.evaluate((el) => el === document.activeElement))) away++;
    await page.waitForTimeout(delay);
  }
  await settle(page);
  return { initial, value: await control.inputValue(), away };
}

/** Removes Element.prototype.moveBefore before any script runs, so parked nodes take the reinsert path (Safari's). */
export const withoutMoveBefore = (page: Page) =>
  page.addInitScript(() => {
    delete (Element.prototype as { moveBefore?: unknown }).moveBefore;
  });

/**
 * A gallery of two images, #im1 and #im2, and a <void-lightbox> #im3 around an iframe, whose header (a text and a button) and caption the server
 * renders with a number that grows, while its lightbox is open and the user moves in it. `grow` makes
 * the server render again, or waits until it has; the pages of every app carry the same ids.
 */
export async function lightboxUnderUpdates(page: Page, grow: () => Promise<unknown>) {
  const dialog = page.getByRole('dialog');
  const number = async (i: number) => Number((await page.locator(`#im${i}-text`).textContent())!.split(', ')[1]);
  const focused = () => page.evaluate(() => document.activeElement?.id);
  // Focus between two renders may be in flight, so every render is counted here, and the last look is after it.
  const through = async (i: number) => {
    for (let n = 0; n < 3; n++) {
      const before = await number(i);
      await grow();
      await expect.poll(() => number(i)).toBeGreaterThan(before);
    }
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(`#im${i}-sender`)).toBeVisible();
    await expect(dialog.locator(`#im${i}-text`)).toBeVisible();
    await expect.poll(focused).toBe(`im${i}-bump`);
    for (const id of ['im1-text', 'im2-text', 'im3-text', 'im1-bump', 'im2-bump', 'im3-bump']) await expect(page.locator(`#${id}`), id).toHaveCount(1);
  };
  await page.getByRole('button', { name: 'View image: First picture' }).click();
  await expect(dialog).toBeVisible();
  await page.locator('#im1-bump').focus();
  await through(1);
  await page.keyboard.press('ArrowRight');
  await expect(dialog.locator('#im2-text')).toBeVisible();
  await expect(page.locator('#im1-text')).toBeHidden();
  await page.locator('#im2-bump').focus();
  await through(2);
  // On to the <void-lightbox> of the gallery: its iframe is the application's and is not loaded again by the renders.
  const frameText = () => page.evaluate(() => (document.getElementById('im3-frame') as HTMLIFrameElement | null)?.contentDocument?.body?.textContent ?? '');
  await expect.poll(frameText).toContain('Page 1');
  await page.evaluate(() => (((document.getElementById('im3-frame') as HTMLIFrameElement).contentWindow as any).__mark = 'kept'));
  await page.keyboard.press('ArrowRight');
  await expect(dialog.locator('#im3-frame')).toBeVisible();
  await expect(dialog.locator('void-lightbox-content')).toHaveAttribute('active', '');
  await page.locator('#im3-bump').focus();
  await through(3);
  await expect(dialog.locator('#im3-frame')).toBeVisible();
  await expect(dialog.locator('void-lightbox-content')).toHaveAttribute('active', '');
  if (await page.evaluate(() => 'moveBefore' in Element.prototype)) {
    expect(await page.evaluate(() => ((document.getElementById('im3-frame') as HTMLIFrameElement).contentWindow as any)?.__mark)).toBe('kept');
  }
  await page.keyboard.press('ArrowLeft');
  await expect(dialog.locator('#im2-text')).toBeVisible();
  await page.locator('#im2-bump').focus();
  return {
    /** Closes the lightbox, and checks that every image has its own parts back, unseen. */
    close: async () => {
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await grow();
      await settle(page);
      for (const i of [1, 2]) {
        await expect(page.locator(`#im${i} > void-image-header > #im${i}-sender`)).toHaveCount(1);
        await expect(page.locator(`#im${i} > void-image-caption > #im${i}-text`)).toHaveCount(1);
        await expect(page.locator(`#im${i}-text`)).toBeHidden();
      }
      await expect(page.locator('#im3 > void-lightbox-header > #im3-sender')).toHaveCount(1);
      await expect(page.locator('#im3 > void-lightbox-content > #im3-frame')).toHaveCount(1);
      await expect(page.locator('#im3 > void-lightbox-content')).not.toHaveAttribute('active');
      await expect(page.locator('#im3-frame')).toBeHidden();
    },
  };
}
