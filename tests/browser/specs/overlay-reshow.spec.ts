// SPDX-License-Identifier: MIT
//
// An open overlay moved in the document (a container reparents it, a morph without Element.moveBefore) loses
// its top-layer state and is shown again by the controller. It must stay as it was: no replay of the entry
// fade, slide or scale, of the surface or of the ::backdrop. Opening still transitions, and closing after
// such a move still runs the exit transition and ends hidden. Animations stay on (--void-anim-scale: 1).
import { test, expect, expectedFailure, load, settle, expectAnimationsDone, type Page } from '../helpers/test';

type Case = {
  name: string;
  page: string;
  host: string;
  /** Finds the surface from the host, in the page. */
  surface: string;
  modal: boolean;
};

const CASES: Case[] = [
  { name: 'void-image lightbox', page: '/lightbox', host: '#a', surface: ':scope > .void-lightbox-viewer', modal: true },
  { name: 'void-lightbox', page: '/lightbox', host: '#solo', surface: ':scope > .void-lightbox-viewer', modal: true },
  { name: 'void-dialog', page: '/overlays', host: '#dlg', surface: 'shadow:dialog', modal: true },
  { name: 'void-drawer', page: '/overlays', host: '#drw', surface: 'shadow:dialog', modal: true },
  { name: 'void-popover', page: '/overlays', host: '#pop-default', surface: ':scope > void-popover-content', modal: false },
];

/** Installs the sampler in the page: it reads the surface (and the backdrop) on every frame. */
async function install(page: Page, c: Case): Promise<void> {
  await page.evaluate(({ host, surface }) => {
    const el = document.querySelector(host) as HTMLElement & { open: boolean };
    const find = (): HTMLElement | null =>
      surface.startsWith('shadow:') ? el.shadowRoot!.querySelector(surface.slice(7)) : el.querySelector(surface);
    const read = () => {
      const s = find();
      // Not rendered yet (the lightbox draws its viewer on first open): nothing is seen.
      if (!s) return { opacity: 0, translate: '', scale: '', backdrop: 0 };
      const cs = getComputedStyle(s);
      const bd = getComputedStyle(s, '::backdrop');
      return { opacity: Number(cs.opacity), translate: cs.translate, scale: cs.scale, backdrop: Number(bd.opacity) };
    };
    // The entry and exit transitions of the surface and its ::backdrop (shadow trees included), not of what is inside.
    const MOTION = new Set(['opacity', 'filter', 'translate', 'scale', 'display', 'overlay']);
    const running = () => {
      const s = find();
      const all = new Set([...document.getAnimations(), ...(s ? s.getAnimations({ subtree: true }) : [])]);
      return [...all]
        .filter((a) => a.playState === 'running' && (a.effect as KeyframeEffect | null)?.target === s && MOTION.has((a as CSSTransition).transitionProperty))
        .map((a) => `${(a as CSSTransition).transitionProperty}${(a.effect as KeyframeEffect | null)?.pseudoElement ?? ''}`);
    };
    (window as any).__reshow = {
      el,
      read,
      running,
      /** Samples `frames` frames, starting synchronously. */
      async sample(frames: number) {
        const out: Array<ReturnType<typeof read> & { running: string[] }> = [];
        for (let i = 0; i < frames; i++) {
          out.push({ ...read(), running: running() });
          await new Promise((r) => requestAnimationFrame(r));
        }
        return out;
      },
    };
  }, c);
}

async function openFully(page: Page, c: Case): Promise<void> {
  await page.evaluate(() => ((window as any).__reshow.el.open = true));
  // Open and at rest: full opacity, no transform left, nothing transitioning.
  await expect
    .poll(() =>
      page.evaluate((modal) => {
        const r = (window as any).__reshow;
        const f = r.read();
        return f.opacity === 1 && (!modal || f.backdrop === 1) && ['none', '0px', '0%'].includes(f.translate) && r.running().length === 0;
      }, c.modal),
    )
    .toBe(true);
  await expectAnimationsDone(page.locator(c.host));
  await settle(page);
}

for (const c of CASES) {
  test.describe(`${c.name}: moved while open`, () => {
    test.beforeEach(async ({ page }) => {
      await load(page, c.page);
      await install(page, c);
    });

    test('opening transitions in', async ({ page }) => {
      const frames = await page.evaluate(async () => {
        const r = (window as any).__reshow;
        r.el.open = true;
        return r.sample(4);
      });
      const faded = frames.some((f: any) => f.opacity < 1 || f.running.length > 0 || (c.modal && f.backdrop < 1));
      expect(faded, JSON.stringify(frames)).toBe(true);
    });

    for (const how of ['into a new parent', 'back into the same parent', 'into a new parent with moveBefore'] as const) {
      test(`moved ${how}, it stays shown at full opacity and in place on every frame`, async ({ page }) => {
        await openFully(page, c);
        const before = await page.evaluate(() => (window as any).__reshow.read());
        const frames = await page.evaluate(async (into) => {
          const r = (window as any).__reshow;
          const el = r.el as HTMLElement;
          if (into !== 'back into the same parent') {
            const box = document.createElement('div') as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void };
            box.id = 'reshow-box';
            el.parentElement!.append(box);
            if (into === 'into a new parent with moveBefore' && box.moveBefore) box.moveBefore(el, null);
            else box.append(el);
          } else {
            el.parentElement!.append(el);
          }
          return r.sample(12);
        }, how);
        for (const f of frames) {
          expect(f.opacity, JSON.stringify(frames)).toBe(1);
          expect(f.translate, JSON.stringify(frames)).toBe(before.translate);
          expect(f.scale, JSON.stringify(frames)).toBe(before.scale);
          if (c.modal) expect(f.backdrop, JSON.stringify(frames)).toBe(before.backdrop);
          expect(f.running, JSON.stringify(frames)).toEqual([]);
        }
        // Still open as a modal or popover.
        const shown = await page.evaluate((modal) => {
          const r = (window as any).__reshow;
          const s = r.el.shadowRoot?.querySelector('dialog') ?? r.el.querySelector('.void-lightbox-viewer, void-popover-content');
          return modal ? s.matches(':modal') : s.matches(':popover-open');
        }, c.modal);
        expect(shown).toBe(true);
      });
    }

    /** Moves the open element back into its parent, waits a frame and closes it; samples the frames after. */
    const moveThenClose = (page: Page) =>
      page.evaluate(async () => {
        const r = (window as any).__reshow;
        const el = r.el as HTMLElement & { open: boolean; updateComplete: Promise<unknown> };
        el.parentElement!.append(el);
        await new Promise((res) => requestAnimationFrame(res));
        el.open = false;
        await el.updateComplete;
        return r.sample(4);
      });

    test('closing right after a move runs the exit transition', async ({ page }) => {
      if (c.name === 'void-drawer') {
        expectedFailure('untracked:drawer-exit-transition', 'the drawer closes without its exit slide, moved or not', { browsers: ['firefox', 'webkit'] });
      }
      await openFully(page, c);
      const frames = await moveThenClose(page);
      const exiting = frames.some((f: any) => f.running.length > 0 || f.opacity < 1);
      expect(exiting, JSON.stringify(frames)).toBe(true);
    });

    test('closing right after a move ends hidden, and it opens again with its entry transition', async ({ page }) => {
      await openFully(page, c);
      await moveThenClose(page);
      await expect
        .poll(() =>
          page.evaluate(() => {
            const r = (window as any).__reshow;
            const s = r.el.shadowRoot?.querySelector('dialog') ?? r.el.querySelector('.void-lightbox-viewer, void-popover-content');
            return s.matches(':modal, :popover-open') || s.checkVisibility();
          }),
        )
        .toBe(false);
      const reopened = await page.evaluate(async () => {
        const r = (window as any).__reshow;
        r.el.open = true;
        return r.sample(4);
      });
      expect(reopened.some((f: any) => f.opacity < 1 || f.running.length > 0), JSON.stringify(reopened)).toBe(true);
    });
  });
}
