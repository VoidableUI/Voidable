// SPDX-License-Identifier: MIT
//
// expectAnimationsDone (helpers/test.ts): specs measure geometry right after it, so nothing may still be drawn off its place.
import { test, expect, load, expectAnimationsDone } from '../helpers/test';

// When a frame is late, WebKit already calls a transition finished while the element is still drawn where the last frame left it.
test('expectAnimationsDone waits until a transition that ended between two frames is drawn in its place', async ({ page }) => {
  await load(page, '/blank');
  await page.evaluate(async () => {
    const box = document.createElement('div');
    box.id = 'box';
    box.style.cssText = 'width: 10px; height: 10px; translate: 0 100px; transition: translate 1.5s linear';
    document.getElementById('root')!.replaceChildren(box);
    const offset = () => parseFloat(getComputedStyle(box).translate.split(' ')[1] ?? '0');
    offset();
    box.style.translate = '0 0';
    while (offset() === 100) await new Promise((r) => requestAnimationFrame(r));
    // The helper's first look at the animations comes after the transition's end and before the next frame;
    // every look records where the box is drawn, the last one being where the helper stopped waiting.
    const animations = box.getAnimations;
    const seen: number[] = ((window as any).__seen = []);
    box.getAnimations = (options) => {
      if (!seen.length) for (const end = performance.now() + 1600; performance.now() < end; );
      const list = animations.call(box, options);
      seen.push(offset());
      return list;
    };
  });
  await expectAnimationsDone(page.locator('#box'));
  const seen = await page.evaluate(() => (window as any).__seen as number[]);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.at(-1)).toBe(0);
});

test('expectAnimationsDone does not wait for an animation tied to a scroll position, which has no end', async ({ page }) => {
  await load(page, '/blank');
  await page.evaluate(() => {
    document.getElementById('root')!.innerHTML = `
      <style>@keyframes helper-fade { to { opacity: 0.5 } }</style>
      <div id="scroller" style="width: 100px; overflow-x: auto; animation: helper-fade linear both; animation-timeline: scroll(self inline)"><div style="width: 300px; height: 10px"></div></div>`;
  });
  await expectAnimationsDone(page.locator('#scroller'));
});
