// SPDX-License-Identifier: MIT
//
// A modal opened again at the exact end of its exit transition. In Chromium the surface then computes to its open
// `display` but has no box for two more frames, so nothing in it could take focus: it opened with focus on nothing.
//
// The exit is ended with `finish()` on its transitions and the modal reopened at once, before the page is restyled
// without them. Waiting for `transitionend` meets that moment only now and then. Where an engine closes the surface
// with no transition there is nothing to finish, and it reopens in the frame after it closed.
import { test, expect, load } from '../helpers/test';

const CASES = [
  { name: 'void-dialog with only actions to focus', page: '/dialog-scroll', host: '#text', focus: 'void-button' },
  { name: 'void-dialog with a field', page: '/overlays', host: '#dlg', focus: '#dlg-input' },
  { name: 'void-drawer', page: '/dialog-scroll', host: '#drawer', focus: 'void-button' },
  { name: 'void-lightbox', page: '/lightbox', host: '#solo', focus: '.void-lightbox-viewer *' },
];

for (const c of CASES) {
  for (const by of ['property', 'attribute'] as const) {
    test(`${c.name}: reopened by ${by} as its exit ends, it takes focus at once and still enters`, async ({ page, browserName }) => {
      await load(page, c.page);
      const results = await page.evaluate(
        async ({ c, by }) => {
          const host = document.querySelector(c.host) as HTMLElement & { open: boolean; updateComplete: Promise<unknown> };
          const surface = () => (host.shadowRoot?.querySelector('dialog') ?? host.querySelector('.void-lightbox-viewer')) as HTMLElement;
          const frame = () => new Promise((r) => requestAnimationFrame(r));
          const set = async (open: boolean) => {
            if (by === 'property') host.open = open;
            else host.toggleAttribute('open', open);
            await host.updateComplete;
          };
          const rest = async () => {
            await frame();
            await Promise.allSettled(surface().getAnimations().map((a) => a.finished));
            await frame();
          };
          const out: Array<{ box: boolean; focused: boolean; display: string; entering: boolean }> = [];
          for (let i = 0; i < 5; i++) {
            await set(true);
            await rest();
            const el = surface();
            await set(false);
            const exit = el.getAnimations();
            if (exit.length) exit.forEach((a) => a.finish());
            else await frame();
            await set(true);
            out.push({
              box: el.getClientRects().length > 0,
              focused: !!document.activeElement?.matches(c.focus) && host.contains(document.activeElement),
              display: el.style.display,
              entering: el.getAnimations().some((a) => (a as CSSTransition).transitionProperty === (c.host === '#drawer' ? 'translate' : 'opacity')),
            });
            await rest();
            await set(false);
            await rest();
          }
          return out;
        },
        { c, by },
      );
      // Only Chromium is held to the entry transition: it is the engine whose surface is styled a second time.
      const entering = browserName === 'chromium' ? true : expect.any(Boolean);
      expect(results).toEqual(Array(5).fill({ box: true, focused: true, display: '', entering }));
    });
  }
}
