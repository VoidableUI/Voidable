// SPDX-License-Identifier: MIT
//
// The suites load nothing from another host: an outage there would fail tests, and stop a release,
// though nothing in this repository is wrong. `watchOtherHosts` records every request of a browser
// context that leaves this machine; helpers/test.ts and server/shared.ts fail the test on one.
import { expect, type BrowserContext } from '@playwright/test';

const local = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Whether loading `url` asks a host other than this machine (data:, blob: and about: ask nobody). */
export function isOtherHost(url: string): boolean {
  const { protocol, hostname } = new URL(url);
  return /^(https?|wss?):$/.test(protocol) && !local.has(hostname);
}

/** Records the requests and WebSockets of every page of `context` that go to another host. */
export function watchOtherHosts(context: BrowserContext): string[] {
  const seen: string[] = [];
  const note = (what: string, url: string, from: string) => {
    if (isOtherHost(url)) seen.push(`${what} ${url} (asked for by ${from})`);
  };
  context.on('request', (r) => {
    // A service worker's request, and the first one of a new page, have no frame to name.
    let from = 'the page';
    try {
      from = r.frame().url() || from;
    } catch {}
    note(r.resourceType(), r.url(), from);
  });
  context.on('page', (page) => page.on('websocket', (ws) => note('websocket', ws.url(), page.url())));
  return seen;
}

export function expectNoOtherHosts(seen: string[]): void {
  expect([...new Set(seen)], 'a page asked another host for something. Tests must load everything from this machine: serve the file from the app or the test page itself').toEqual([]);
}

/** Chromium arguments that make every other host unreachable, so nothing can come to depend on one. */
export const blockOtherHosts = ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE [::1]'];
