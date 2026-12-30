// SPDX-License-Identifier: MIT
//
// The `hidden` attribute hides (#104): every tag in the custom-elements manifest, with the attribute set,
// is not rendered, whatever `display` its component sets and wherever it sits (alone, inside a plain
// element, inside another void-* element, with and without its component's own parent).
import { createRequire } from 'node:module';
import { test, expect, load } from '../helpers/test';

const require = createRequire(import.meta.url);
const manifest = require('@voidable/ui/custom-elements.json');
const tags: string[] = manifest.modules.flatMap((m: any) => (m.declarations ?? []).map((d: any) => d.tagName).filter(Boolean));

test.beforeEach(async ({ page }) => {
  await load(page, '/blank');
});

test('the manifest lists tags to walk', () => {
  expect(tags.length).toBeGreaterThan(50);
});

test('every tag in the manifest is not rendered with the hidden attribute', async ({ page }) => {
  const result = await page.evaluate(async (tags) => {
    const failures: string[] = [];
    const probe = (el: Element, where: string) => {
      const cs = getComputedStyle(el);
      if (cs.display !== 'none' || el.getClientRects().length !== 0) failures.push(`${el.localName} ${where}: display ${cs.display}`);
    };
    const host = document.createElement('div');
    document.body.append(host);
    const make = (tag: string) => {
      const el = document.createElement(tag);
      // A toast takes itself away after a few seconds, which can be before it is looked at.
      if (tag === 'void-toast') el.setAttribute('duration', '0');
      el.textContent = 'x';
      return el;
    };
    // Every tag on one page, settled together: settling waits for painted frames, and once per tag took longer than the
    // test may on a busy machine.
    const placed = tags.map((tag) => {
      // Alone, in a plain element.
      const alone = make(tag);
      alone.setAttribute('hidden', '');
      host.append(alone);
      // Inside another void-* element that is not its parent (a part with no component around it).
      const outer = document.createElement('void-panel');
      const inner = make(tag);
      inner.setAttribute('hidden', '');
      outer.append(inner);
      host.append(outer);
      // Hidden below, after it was connected and upgraded.
      const late = make(tag);
      host.append(late);
      return { alone, inner, late };
    });
    await (window as any).__settle(host);
    for (const { late } of placed) late.setAttribute('hidden', '');
    await (window as any).__settle(host);
    for (const { alone, inner, late } of placed) {
      probe(alone, 'alone');
      probe(inner, 'inside a panel');
      probe(late, 'hidden after upgrade');
    }
    return failures;
  }, tags);
  expect(result).toEqual([]);
});

