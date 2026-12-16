// SPDX-License-Identifier: MIT
//
// @voidable/theme/knobs.js in a real page: untrusted configuration parsed by
// parseKnobs and applied by applyKnobs re-colours and reshapes the region it
// is applied to, layers (an organisation's look, a user's choices inside
// it), replaces on reapply and clears, and leaves the rest of the page alone.
// The parsing itself is unit-tested in packages/theme/test/knobs-runtime.test.mjs.
import { test, expect, load, settle, type Page } from '../helpers/test';

type Look = { bg: string; radius: string; font: string };
const look = (page: Page, id: string): Promise<Look> =>
  page.evaluate((sel) => {
    const s = getComputedStyle(document.getElementById(sel)!);
    // One colour may serialise as oklab() in one place and color(srgb) in another: compare the painted sRGB pixel.
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.fillStyle = s.backgroundColor;
    ctx.fillRect(0, 0, 1, 1);
    const bg = ctx.getImageData(0, 0, 1, 1).data.join(',');
    return { bg, radius: s.borderTopLeftRadius, font: s.fontFamily };
  }, id);

const apply = (page: Page, id: string, input: unknown) =>
  page.evaluate(
    ([sel, value]) => {
      const w = window as any;
      const parsed = w.VoidKnobs.parseKnobs(value);
      w.VoidKnobs.applyKnobs(document.getElementById(sel as string), parsed);
      return parsed;
    },
    [id, input] as const,
  );

test('applyKnobs re-colours and reshapes only the region it is applied to', async ({ page }) => {
  await load(page, '/theme-knobs');
  const before = await look(page, 'in-org');
  const outside = await look(page, 'outside');
  expect(before).toEqual(outside);

  const parsed = await apply(page, 'org', 'https://voidable.dev/theme/?accent-hue=30&accent-chroma=0.2&radius=12&font-sans=serif&font-mono=x;}body{display:none');
  expect(parsed.rejected.map((r: { key: string }) => r.key)).toEqual(['font-mono']);
  await settle(page);

  const after = await look(page, 'in-org');
  expect(after.bg).not.toBe(before.bg);
  expect(after.radius).toBe('12px');
  expect(after.font).toContain('serif');
  expect(after.font).not.toBe(before.font);
  // the rejected value never reached the page
  await expect(page.locator('body')).toBeVisible();
  expect(await page.evaluate(() => document.getElementById('org')!.style.getPropertyValue('--void-font-mono'))).toBe('');
  expect(await page.evaluate(() => document.getElementById('org')!.getAttribute('data-void-theme'))).toBe('');
  // the rest of the page is untouched
  expect(await look(page, 'outside')).toEqual(outside);

  // a user's choices layered inside: their radius, the organisation's accent
  await apply(page, 'user', { knobs: { radius: 0 } });
  await settle(page);
  const user = await look(page, 'in-user');
  expect(user.radius).toBe('0px');
  expect(user.bg).not.toBe(before.bg);
  // (the accent is out of sRGB gamut here, and engines paint one such colour differently by how it serialises,
  // so the layering is read from the knob the user's region inherits)
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('user')!).getPropertyValue('--void-accent-hue').trim())).toBe('30');

  // reapplying replaces: a shipped theme, nothing of the earlier knobs left
  await apply(page, 'org', '?theme=console');
  await settle(page);
  const consoleLook = await look(page, 'in-org');
  expect(consoleLook.radius).toBe('0px');
  expect(consoleLook.font).toContain('JetBrains Mono');
  expect(await page.evaluate(() => document.getElementById('org')!.getAttribute('style'))).toBeNull();

  // an empty configuration clears it
  await apply(page, 'org', {});
  await apply(page, 'user', {});
  await settle(page);
  await expect.poll(() => look(page, 'in-org')).toEqual(before);
  expect(await page.evaluate(() => document.getElementById('org')!.hasAttribute('data-void-theme'))).toBe(false);
});

test('a skin from untrusted configuration applies to the region', async ({ page }) => {
  await load(page, '/theme-knobs');
  const before = await look(page, 'in-org');
  const parsed = await apply(page, 'org', { skin: 'loft', theme: 'mine', knobs: { 'accent-chroma': 0.15 } });
  expect(parsed.skin).toBe('loft');
  expect(parsed.theme).toBeUndefined();
  expect(parsed.rejected.map((r: { key: string }) => r.key)).toEqual(['theme']);
  await settle(page);
  expect(await page.evaluate(() => document.getElementById('org')!.getAttribute('data-void-skin'))).toBe('loft');
  expect((await look(page, 'in-org')).bg).not.toBe(before.bg);
});
