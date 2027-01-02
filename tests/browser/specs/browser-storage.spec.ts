// SPDX-License-Identifier: MIT
//
// The guard every spec of the browser and server suites runs under (helpers/browser-storage.ts): a page that
// uses browser storage fails its test, with the name of what it used in the message.
import { test, expect, load } from '../helpers/test';
import { expectNoBrowserStorage, storageReported } from '../helpers/browser-storage';

/** Every way in, and whether an engine may lack it. */
const uses: { api: string; run: () => unknown; here: () => boolean }[] = [
  { api: 'localStorage', run: () => localStorage.setItem('a', 'b'), here: () => 'localStorage' in window },
  { api: 'sessionStorage', run: () => window.sessionStorage.getItem('a'), here: () => 'sessionStorage' in window },
  { api: 'indexedDB', run: () => void indexedDB.open('a'), here: () => 'indexedDB' in window },
  { api: 'openDatabase', run: () => void (window as any).openDatabase('a', '1', 'a', 1), here: () => 'openDatabase' in window },
  { api: 'cookieStore', run: () => void (window as any).cookieStore.get('a'), here: () => 'cookieStore' in window },
  { api: 'caches', run: () => void caches.keys(), here: () => 'caches' in window },
  { api: 'document.cookie (read)', run: () => document.cookie, here: () => true },
  { api: 'document.cookie (write)', run: () => (document.cookie = 'a=b'), here: () => true },
  { api: 'navigator.storage', run: () => void navigator.storage.persisted(), here: () => 'storage' in navigator },
  { api: 'navigator.serviceWorker.register', run: () => void navigator.serviceWorker.register('/none.js').catch(() => 0), here: () => 'serviceWorker' in navigator },
];
/** In every engine, so a test that skips one of these has lost its guard. */
const everywhere = ['localStorage', 'sessionStorage', 'indexedDB', 'caches', 'document.cookie (read)', 'document.cookie (write)', 'navigator.storage'];

for (const { api, run, here } of uses) {
  test(`${api} is recorded and fails the test`, async ({ page, context, browserStorage, allowPageErrors }) => {
    allowPageErrors.value = true;
    await load(page, '/blank');
    await storageReported(context);
    expect(browserStorage, 'a page of the suite uses none').toEqual([]);
    const exists = await page.evaluate(here);
    if (everywhere.includes(api)) expect(exists, `${api} exists in this engine`).toBe(true);
    test.skip(!exists, `this engine has no ${api}`);
    // WebKit still has openDatabase, which only throws: reaching for it is a use all the same.
    await page.evaluate(run).catch((e) => { if (api !== 'openDatabase') throw e; });
    await storageReported(context);
    expect(browserStorage.map((use) => use.split(' on ')[0])).toEqual([api]);
    expect(() => expectNoBrowserStorage(browserStorage)).toThrow(api);
    // Seen and expected: leave nothing for the guard itself.
    browserStorage.length = 0;
  });
}

test('a use while the page loads, and one in a frame, are recorded, and storage still works', async ({ page, context, browserStorage }) => {
  await page.route('**/storage-page', (route) =>
    route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>t</title><script>localStorage.setItem('k', 'kept')</script><iframe srcdoc="<script>sessionStorage.length</script>"></iframe>` }));
  await page.goto('/storage-page');
  await storageReported(context);
  expect(browserStorage.map((use) => use.split(' on ')[0]).sort()).toEqual(['localStorage', 'sessionStorage']);
  expect(await page.evaluate(() => localStorage.getItem('k'))).toBe('kept');
  await storageReported(context);
  browserStorage.length = 0;
});
