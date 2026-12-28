// SPDX-License-Identifier: MIT
//
// The guard every spec of the browser and server suites runs under (helpers/other-hosts.ts): a page that asks
// another host for anything fails its test, with the address in the message.
import { test, expect, load } from '../helpers/test';
import { expectNoOtherHosts, isOtherHost } from '../helpers/other-hosts';

// `.invalid` never resolves, so these requests reach nobody.
const image = 'https://cdn.invalid/icon.png';
const socket = 'wss://live.invalid/socket';

test('only addresses that leave this machine are other hosts', () => {
  for (const url of ['http://127.0.0.1:4417/a.css', 'http://localhost/a', 'ws://127.0.0.1:4530/live', 'http://[::1]:80/', 'data:text/css,a', 'blob:http://127.0.0.1/1', 'about:blank']) {
    expect(isOtherHost(url), url).toBe(false);
  }
  for (const url of [image, socket, 'http://127.0.0.1.example.test/', 'http://192.0.2.1/']) expect(isOtherHost(url), url).toBe(true);
});

test('a request or a WebSocket to another host is reported by its address', async ({ page, otherHosts, allowPageErrors }) => {
  allowPageErrors.value = true;
  await load(page, '/blank');
  expect(otherHosts, 'a page of the suite asks nobody else').toEqual([]);
  await page.evaluate(([src, ws]) => {
    new Image().src = src;
    new WebSocket(ws);
  }, [image, socket]);
  await expect.poll(() => otherHosts.join('\n')).toContain(image);
  await expect.poll(() => otherHosts.join('\n')).toContain(socket);
  expect(() => expectNoOtherHosts(otherHosts)).toThrow(image);
  // Seen and expected: leave nothing for the guard itself.
  otherHosts.length = 0;
});
