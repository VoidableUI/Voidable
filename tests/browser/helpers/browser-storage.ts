// SPDX-License-Identifier: MIT
//
// Applications built with this library keep nothing in the browser: what has to last is in their database. So
// nothing of ours may use browser storage, and every page of the suites is watched: `watchBrowserStorage`
// replaces each way in with one that records the use and then does what it did, and helpers/test.ts and
// server/shared.ts fail the test of a page that used one. scripts/lint/browser-storage.mjs looks for the
// same names in the files.
//
// Not watched:
//   - Workers. Init scripts run in pages and frames only; the search over the files covers ours.
//   - Pages that are not ours: the interface of Storybook and the docs website's own light and dark menu
//     (Starlight) keep settings in the browser. No spec opens either; one that does has to leave it out by name.
//   - What the server sets itself (the cookie of a session, which a page cannot read).
import { expect, type BrowserContext } from '@playwright/test';

const BINDING = '__voidBrowserStorage';

/** Code of a framework that looks into the browser by itself. Each: which API, the file that calls it, and why. */
export type Allowed = { api: string; from: RegExp; why: string };

/** The line of the stack that used the API: the first one that is in a file, after the lines of `instrument`. */
const caller = (stack: string) => stack.split('\n').find((line) => /https?:\/\//.test(line)) ?? '';

/** Runs in the page, before any of its scripts. Self-contained: Playwright sends its source. */
function instrument(binding: string) {
  const w = window as any;
  const report = w[binding] as (use: { api: string; page: string; stack: string }) => void;
  const note = (api: string) => void report({ api, page: location.href, stack: (new Error().stack ?? '').split('\n').slice(1).join('\n') });

  // The object that holds `name`: in some engines the window itself, in others its prototype.
  const holder = (object: any, name: string) => {
    while (object && !Object.getOwnPropertyDescriptor(object, name)) object = Object.getPrototypeOf(object);
    return object;
  };
  const accessor = (object: any, name: string, api: string, api2 = api) => {
    const on = holder(object, name);
    if (!on) return;
    const was = Object.getOwnPropertyDescriptor(on, name)!;
    Object.defineProperty(on, name, {
      configurable: true,
      enumerable: was.enumerable,
      get(this: any) { note(api); return was.get ? was.get.call(this ?? window) : was.value; },
      ...(was.set && { set(this: any, value: unknown) { note(api2); was.set!.call(this ?? window, value); } }),
    });
  };
  const method = (object: any, name: string, api: string) => {
    const on = object && holder(object, name);
    if (!on) return;
    const was = on[name];
    on[name] = function (this: any, ...args: unknown[]) { note(api); return was.apply(this, args); };
  };

  for (const name of ['localStorage', 'sessionStorage', 'indexedDB', 'cookieStore', 'caches']) accessor(w, name, name);
  method(w, 'openDatabase', 'openDatabase');
  accessor(Document.prototype, 'cookie', 'document.cookie (read)', 'document.cookie (write)');
  accessor(navigator, 'storage', 'navigator.storage');
  method(w.ServiceWorkerContainer?.prototype, 'register', 'navigator.serviceWorker.register');
}

/** Records every use of browser storage in the pages and frames of `context`, except the `allowed` ones. */
export async function watchBrowserStorage(context: BrowserContext, allowed: Allowed[] = []): Promise<string[]> {
  const seen: string[] = [];
  await context.exposeBinding(BINDING, (_source, use: { api: string; page: string; stack: string }) => {
    if (allowed.some((a) => a.api === use.api && a.from.test(caller(use.stack)))) return;
    seen.push(`${use.api} on ${use.page}\n${use.stack}`);
  });
  await context.addInitScript(instrument, BINDING);
  return seen;
}

/** Waits for what the pages have reported so far: a report and an answer arrive in the order they were sent. */
export async function storageReported(context: BrowserContext): Promise<void> {
  const answer = Promise.all(context.pages().map((page) => page.evaluate(() => 0).catch(() => 0)));
  // A page that waits for its script, or shows an alert, does not answer.
  await Promise.race([answer, new Promise((done) => setTimeout(done, 1000))]);
}

export function expectNoBrowserStorage(seen: string[]): void {
  expect([...new Set(seen)], 'a page used browser storage. Applications keep nothing in the browser: save it in the database and let the server write it into the page').toEqual([]);
}
