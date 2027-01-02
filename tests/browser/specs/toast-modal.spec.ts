// SPDX-License-Identifier: MIT
//
// Toasts over an open modal: what can be seen can be pressed. `showModal()` makes the page inert, so the container is
// in the modal on top while it holds toasts, and the application goes on treating it as being where it put it.
// Presses go to coordinates, through the browser's own hit test, never to an element.
import { test, expect, load, settle, focusedId, type Page } from '../helpers/test';

const MODALS = ['dialog', 'drawer', 'image', 'lightbox', 'player', 'native'] as const;
type Modal = (typeof MODALS)[number];
const WITH_INPUT = ['dialog', 'drawer', 'lightbox', 'native'] as const;

const add = async (page: Page, id: string, o: object = {}) => {
  await page.evaluate(([i, opts]) => void (window as any).addToast(i, opts), [id, o] as const);
  await settle(page);
};
const open = async (page: Page, id: string, want = true) => {
  await page.evaluate(([i, w]) => (window as any).setOpen(i, w), [id, want] as const);
  await settle(page);
};
const isOpen = (page: Page, id: string) => page.evaluate((i) => (window as any).isOpen(i) as boolean, id);
const pressed = (page: Page) => page.evaluate(() => ((window as any).pressed ?? []) as string[]);
/** The middle of an element, once it has stopped moving. */
async function middle(page: Page, id: string): Promise<[number, number]> {
  const box = (await page.locator(`#${id}`).boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
}
const click = async (page: Page, id: string) => page.mouse.click(...(await middle(page, id)));
const tap = async (page: Page, id: string) => page.touchscreen.tap(...(await middle(page, id)));
const atHome = (page: Page, id = 'alerts', home = 'home') =>
  page.evaluate(([c, h]) => {
    const el = document.getElementById(c)!;
    const own = ['parentNode', 'nextSibling', 'previousSibling'].some((n) => Object.hasOwn(el, n));
    const parent = document.getElementById(h)!;
    const comments = [...parent.childNodes].filter((n) => n.nodeType === 8).length;
    return el.parentElement === parent && !own && !Object.hasOwn(parent, 'removeChild') && !comments;
  }, [id, home] as const);
const shownAsPopover = (page: Page, id = 'alerts') => page.evaluate((i) => document.getElementById(i)!.matches(':popover-open'), id);

test.beforeEach(async ({ page }) => {
  await load(page, '/toast-modal');
});

for (const modal of MODALS) {
  test.describe(modal, () => {
    for (const order of ['before', 'after'] as const) {
      test(`the buttons of a toast that came ${order} it work, and only the toast closes`, async ({ page }) => {
        await page.locator('#opener').focus();
        if (order === 'before') await add(page, 'a');
        await open(page, modal);
        if (order === 'after') await add(page, 'a');
        await click(page, 'a-do');
        expect(await pressed(page)).toEqual(['a']);
        expect(await isOpen(page, modal)).toBe(true);
        await click(page, 'a-text');
        expect(await isOpen(page, modal)).toBe(true);
        await click(page, 'a-x');
        await expect(page.locator('#a')).toHaveCount(0);
        await settle(page);
        expect(await isOpen(page, modal)).toBe(true);
        expect(await atHome(page)).toBe(true);
        // The next one works as well, and is back on the page when the modal has closed.
        await add(page, 'b');
        await click(page, 'b-do');
        await open(page, modal, false);
        expect(await atHome(page)).toBe(true);
        expect(await shownAsPopover(page)).toBe(true);
        await click(page, 'b-do');
        expect(await pressed(page)).toEqual(['a', 'b', 'b']);
      });
    }

    test('its text can be selected with the mouse', async ({ page }) => {
      await open(page, modal);
      await add(page, 'a');
      const box = (await page.locator('#a-text').boundingBox())!;
      await page.mouse.move(box.x + 1, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + 60, box.y + box.height / 2, { steps: 5 });
      await page.mouse.up();
      expect('Some words to select').toContain(await page.evaluate(() => getSelection()!.toString()));
      expect(await page.evaluate(() => getSelection()!.toString().length)).toBeGreaterThan(3);
      expect(await isOpen(page, modal)).toBe(true);
    });

    test('a new toast leaves the focus alone; Tab reaches its buttons and goes back; Escape closes the modal', async ({ page }) => {
      await page.locator('#opener').focus();
      await open(page, modal);
      const before = await page.evaluate(() => (document.activeElement as HTMLElement).outerHTML.slice(0, 200));
      await add(page, 'a');
      expect(await page.evaluate(() => (document.activeElement as HTMLElement).outerHTML.slice(0, 200))).toBe(before);
      const visited: (string | null)[] = [];
      for (let i = 0; i < 14; i++) {
        await page.keyboard.press('Tab');
        visited.push(await page.evaluate((m) => {
          const a = document.activeElement!;
          return a.closest('#a') ? 'toast' : a.closest(`#${m}`) ? 'modal' : a === document.body ? null : a.id;
        }, modal));
      }
      const seen = visited.filter(Boolean);
      expect(new Set(seen)).toEqual(new Set(['toast', 'modal']));
      expect(seen.indexOf('modal', seen.indexOf('toast')), 'back into the modal').toBeGreaterThan(-1);
      await page.locator('#a-x').focus();
      await page.keyboard.press('Escape');
      await settle(page);
      expect(await isOpen(page, modal)).toBe(false);
      await expect(page.locator('#a')).toHaveCount(1);
      expect(await atHome(page)).toBe(true);
      await expect(page.locator('#opener')).toBeFocused();
    });

    test('a toast looks the same over it as on the page', async ({ page }) => {
      await add(page, 'a', { color: 'error' });
      const look = () => page.evaluate(() => {
        const all = [...document.querySelectorAll('#a, #a *')];
        // How Chromium says that text in a modal can be selected whatever the page says; nothing that is seen.
        const unseen = ['user-select', '-webkit-user-select'];
        return all.map((el) => {
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return [el.localName, r.x, r.y, r.width, r.height, ...[...cs].filter((p) => !p.startsWith('--') && !unseen.includes(p)).map((p) => `${p}: ${cs.getPropertyValue(p)}`)];
        });
      });
      const before = await look();
      await open(page, modal);
      expect(await page.evaluate(() => document.getElementById('alerts')!.parentElement!.id)).not.toBe('home');
      const after = await look();
      after.forEach((values, i) => expect(values.filter((v, j) => v !== before[i][j]), String(values[0])).toEqual([]));
    });
  });
}

for (const modal of WITH_INPUT) {
  test(`${modal}: what was typed stays and the focus returns into it, with the mouse and the keyboard`, async ({ page }) => {
    await open(page, modal);
    const input = page.locator(`#${modal}-input`);
    await input.focus();
    await page.keyboard.press('End');
    await page.keyboard.type(' more');
    await add(page, 'a');
    await expect(input).toBeFocused();
    await click(page, 'a-x');
    await expect(page.locator('#a')).toHaveCount(0);
    await expect(input).toBeFocused();
    await page.keyboard.type('!');
    await expect(input).toHaveValue('typed more!');
    await add(page, 'b');
    await page.locator('#b-x').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#b')).toHaveCount(0);
    await expect(input).toBeFocused();
  });
}

test('the focus returns to the close button of a dialog, which is in its shadow root', async ({ page }) => {
  await open(page, 'plain');
  await add(page, 'a');
  await click(page, 'a-x');
  await expect(page.locator('#a')).toHaveCount(0);
  expect(await page.evaluate(() => document.getElementById('plain')!.shadowRoot!.activeElement?.getAttribute('part'))).toBe('close');
});

test('a toast that had the focus from the page hands it to the modal, not to the page behind it', async ({ page }) => {
  await add(page, 'a');
  await page.locator('#opener').focus();
  await page.locator('#a-do').focus();
  await open(page, 'dialog');
  await page.locator('#a-x').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#a')).toHaveCount(0);
  expect(await page.evaluate(() => !!document.activeElement!.closest('#dialog'))).toBe(true);
});

test('a picture keeps its zoom, and the arrow keys on a toast are not for the viewer', async ({ page }) => {
  await open(page, 'image');
  await page.keyboard.press('+');
  await settle(page);
  const zoom = () => page.evaluate(() => (document.querySelector('.void-lightbox-viewer-stage > img') as HTMLElement).style.cssText);
  const before = await zoom();
  expect(before).not.toBe('');
  await add(page, 'a');
  await click(page, 'a-do');
  await page.keyboard.press('ArrowRight');
  expect(await zoom()).toBe(before);
  await click(page, 'a-x');
  await expect(page.locator('#a')).toHaveCount(0);
  expect(await zoom()).toBe(before);
  expect(await isOpen(page, 'image')).toBe(true);
});

test.describe('touch', () => {
  test.use({ hasTouch: true });
  for (const modal of MODALS) {
    test(`${modal}: a tap presses a button of the toast and closes only the toast`, async ({ page }) => {
      await open(page, modal);
      await add(page, 'a');
      await tap(page, 'a-do');
      await expect.poll(() => pressed(page)).toEqual(['a']);
      await tap(page, 'a-x');
      await expect(page.locator('#a')).toHaveCount(0);
      expect(await isOpen(page, modal)).toBe(true);
    });
  }

  // The finger of the DevTools protocol goes through Chromium's own input pipeline; the others get touch events.
  const swipe = async (page: Page, browserName: string, id: string, dx: number) => {
    const [x, y] = await middle(page, id);
    if (browserName === 'chromium') {
      const cdp = await page.context().newCDPSession(page);
      const send = (type: string, at?: number) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: at === undefined ? [] : [{ x: at, y }] });
      await send('touchStart', x);
      for (let i = 1; i <= 8; i++) await send('touchMove', x + (dx * i) / 8);
      await send('touchEnd');
      return;
    }
    const supported = await page.evaluate(async ([px, py, by]) => {
      const target = document.elementFromPoint(px, py)!;
      const fire = (type: string, at: number, end = false) => {
        const t = new Touch({ identifier: 1, target, clientX: at, clientY: py });
        target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: end ? [] : [t], targetTouches: end ? [] : [t], changedTouches: [t] }));
      };
      try {
        fire('touchstart', px);
      } catch {
        return false;
      }
      for (let i = 1; i <= 8; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        fire('touchmove', px + (by * i) / 8);
      }
      fire('touchend', px + by, true);
      return true;
    }, [x, y, dx] as const);
    test.skip(!supported, 'this engine makes no TouchEvent from a script');
  };

  for (const modal of ['dialog', 'drawer', 'image', 'native'] as Modal[]) {
    test(`${modal}: a swipe closes the toast and nothing else`, async ({ page, browserName }) => {
      await open(page, modal);
      await add(page, 'a', { attrs: 'close-on-swipe' });
      await swipe(page, browserName, 'a-text', 160);
      await expect(page.locator('#a')).toHaveCount(0);
      expect(await isOpen(page, modal)).toBe(true);
    });
  }

  test('a swipe over a toast that does not close on one leaves the drawer under it alone', async ({ page, browserName }) => {
    await open(page, 'drawer');
    await add(page, 'a');
    await swipe(page, browserName, 'a-text', 300);
    await settle(page);
    expect(await isOpen(page, 'drawer')).toBe(true);
    await expect(page.locator('#a')).toHaveCount(1);
  });
});

test.describe('layers', () => {
  const PAIRS: [Modal, Modal][] = [['image', 'dialog'], ['native', 'dialog'], ['dialog', 'native'], ['lightbox', 'drawer'], ['drawer', 'image']];
  for (const [lower, upper] of PAIRS) {
    test(`${upper} over ${lower}: the toast works over each in turn`, async ({ page }) => {
      await add(page, 'a');
      for (const step of [() => open(page, lower), () => open(page, upper), () => open(page, upper, false), () => open(page, upper), () => open(page, lower, false), () => open(page, upper, false)]) {
        await page.evaluate(() => ((window as any).pressed = []));
        await step();
        await page.evaluate(() => (document.activeElement as HTMLElement).blur());
        await add(page, 'late');
        await click(page, 'a-do');
        await click(page, 'late-do');
        expect(await pressed(page)).toEqual(['a', 'late']);
        await click(page, 'late-x');
        await expect(page.locator('#late')).toHaveCount(0);
      }
      expect(await atHome(page)).toBe(true);
    });
  }

  test('a modal that was already open when the container arrived, and two opened in one task', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('alerts')!.remove();
      document.getElementById('notes')!.remove();
      (window as any).setOpen('native', true);
      (window as any).setOpen('dialog', true);
    });
    await settle(page);
    await page.evaluate(() => document.getElementById('home')!.insertAdjacentHTML('beforeend', '<void-toast-container id="alerts"></void-toast-container>'));
    await add(page, 'a');
    await click(page, 'a-do');
    expect(await pressed(page)).toEqual(['a']);
    await open(page, 'dialog', false);
    await click(page, 'a-do');
    expect(await pressed(page)).toEqual(['a', 'a']);
  });

  for (const modal of ['dialog', 'native', 'image'] as const) {
    test(`${modal} taken out of the page without closing gives the toast back, which goes on`, async ({ page }) => {
      await add(page, 'a', { duration: 60_000 });
      await open(page, modal);
      await page.evaluate((m) => {
        (window as any).closes = 0;
        document.getElementById('a')!.addEventListener('void-close', () => (window as any).closes++);
        document.getElementById(m)!.remove();
      }, modal);
      await settle(page);
      expect(await atHome(page)).toBe(true);
      expect(await shownAsPopover(page)).toBe(true);
      await click(page, 'a-do');
      expect(await pressed(page)).toEqual(['a']);
    });
  }
});

test('a toast written in the markup of the page works, on the page and over a modal', async ({ page }) => {
  await page.route('**/toast-modal', async (route) => {
    const response = await route.fetch();
    const toast = '<void-toast id="flash" duration="0"><void-toast-description>Saved</void-toast-description><void-toast-close><button type="button" id="flash-x" aria-label="Dismiss"></button></void-toast-close></void-toast>';
    await route.fulfill({ response, body: (await response.text()).replace('placement="top-center">', `$&${toast}`) });
  });
  await load(page, '/toast-modal');
  await expect(page.locator('#flash')).toBeVisible();
  await open(page, 'dialog');
  await click(page, 'flash-x');
  await expect(page.locator('#flash')).toHaveCount(0);
  expect(await isOpen(page, 'dialog')).toBe(true);
});

test('two containers work over a modal, each back in its own place', async ({ page }) => {
  await add(page, 'a');
  await add(page, 'n', { into: 'notes' });
  await open(page, 'native');
  await click(page, 'a-do');
  await click(page, 'n-do');
  expect(await pressed(page)).toEqual(['a', 'n']);
  await click(page, 'n-x');
  await settle(page);
  expect(await atHome(page, 'notes', 'home2')).toBe(true);
  await click(page, 'a-do');
  await open(page, 'native', false);
  expect(await atHome(page)).toBe(true);
  expect(await page.evaluate(() => document.getElementById('native')!.children.length)).toBe(3);
});

test('a toast closed before it was said leaves nothing in the modal', async ({ page }) => {
  const children = await page.evaluate(async () => {
    const frames = async () => { for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r)); };
    const native = document.getElementById('native') as HTMLDialogElement;
    native.showModal();
    const toast = (window as any).addToast('a') as HTMLElement;
    await frames();
    toast.remove();
    await frames();
    return [...native.children].map((el) => el.localName);
  });
  expect(children).toEqual(['p', 'input', 'button']);
  expect(await atHome(page)).toBe(true);
});

test('a container written in the modal stays where it is', async ({ page }) => {
  await page.evaluate(() => document.querySelector('#dialog void-dialog-body')!.append(document.getElementById('alerts')!));
  await add(page, 'a');
  await open(page, 'dialog');
  expect(await page.evaluate(() => document.getElementById('alerts')!.parentElement!.localName)).toBe('void-dialog-body');
  await click(page, 'a-do');
  expect(await pressed(page)).toEqual(['a']);
});

test('an inline container stays in the page', async ({ page }) => {
  await page.evaluate(() => document.getElementById('alerts')!.setAttribute('placement', 'inline'));
  await open(page, 'dialog');
  await add(page, 'a');
  expect(await page.evaluate(() => document.getElementById('alerts')!.parentElement!.id)).toBe('home');
  await open(page, 'dialog', false);
  await click(page, 'a-do');
  expect(await pressed(page)).toEqual(['a']);
});

test('a move does not blink, replay an entry, restart a timer, or lose the focus and the scroll position', async ({ page }) => {
  await page.evaluate(() => {
    const style = new CSSStyleSheet();
    style.replaceSync('@keyframes in { from { opacity: 0 } } #alerts void-toast { animation: in 300ms linear; max-height: 5rem; overflow: auto } @keyframes turn { to { rotate: 1turn } } #a-title { animation: turn 100s linear infinite }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, style];
  });
  await add(page, 'a', { duration: 2500 });
  const added = Date.now();
  await page.evaluate(async () => {
    const t = document.getElementById('a')!;
    await Promise.all(t.getAnimations().map((a) => a.finished));
    t.append(Object.assign(document.createElement('p'), { style: 'height: 20rem', textContent: 'long' }));
    t.scrollTop = 40;
    // Every frame: how opaque the toast is, and whether the container is shown.
    const seen: string[] = ((window as any).frames_ = []);
    const turn = () => t.querySelector('#a-title')!.getAnimations()[0]?.currentTime as number;
    let last = turn();
    const look = () => {
      if (!t.isConnected) return;
      const at = turn();
      const r = t.getBoundingClientRect();
      seen.push(`${getComputedStyle(t).opacity} ${document.getElementById('alerts')!.matches(':popover-open')} ${r.width > 0} ${at >= last} ${t.scrollTop}`);
      last = at;
      requestAnimationFrame(look);
    };
    look();
    // Focus in the toast as the modal goes away and the native one opens under no focus change of ours.
  });
  for (const modal of ['dialog', 'native'] as const) {
    await open(page, modal);
    await open(page, modal, false);
  }
  await expect(page.locator('#a')).toHaveCount(0, { timeout: 4000 });
  expect(Date.now() - added, 'the timer went on').toBeLessThan(3600);
  expect(new Set(await page.evaluate(() => (window as any).frames_))).toEqual(new Set(['1 true true true 40']));
});

test('a field in a toast keeps the focus and what is typed while the modal under it is removed', async ({ page }) => {
  await add(page, 'a');
  await open(page, 'dialog');
  await page.evaluate(() => {
    document.querySelector('#a-text')!.insertAdjacentHTML('afterend', '<input id="reply" aria-label="Reply" value="hello">');
    const i = document.getElementById('reply') as HTMLInputElement;
    i.focus();
    i.setSelectionRange(1, 3);
  });
  await open(page, 'native');
  await page.evaluate(() => (document.getElementById('reply') as HTMLInputElement).focus());
  // The modal below closes: nothing moves, and the focus stays in the toast.
  await open(page, 'dialog', false);
  expect(await focusedId(page)).toBe('reply');
  expect(await page.evaluate(() => [(document.getElementById('reply') as HTMLInputElement).selectionStart, (document.getElementById('reply') as HTMLInputElement).selectionEnd])).toEqual([1, 3]);
});

test('each toast is spoken once, wherever it is moved', async ({ page }) => {
  await page.evaluate(() => {
    const heard: string[] = ((window as any).heard = []);
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if ((r.target as Element).hasAttribute?.('data-void-announcer')) heard.push(n.textContent!);
    }).observe(document.getElementById('alerts')!.shadowRoot!, { childList: true, subtree: true });
  });
  await add(page, 'a');
  await expect.poll(() => page.evaluate(() => (window as any).heard)).toEqual(['Message a. Some words to select']);
  await open(page, 'dialog');
  // Nothing of it is carried along into the modal.
  expect(await page.evaluate(() => [...document.getElementById('alerts')!.shadowRoot!.querySelectorAll('[data-void-announcer]')].map((r) => r.childElementCount))).toEqual([0, 0]);
  await add(page, 'b');
  await open(page, 'native');
  await open(page, 'native', false);
  await open(page, 'dialog', false);
  await expect.poll(() => page.evaluate(() => (window as any).heard)).toEqual(['Message a. Some words to select', 'Message b. Some words to select']);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));
  expect(await page.evaluate(() => (window as any).heard.length)).toBe(2);
});

test.describe('an action that opens something else (the example of the overlays page)', () => {
  test.beforeEach(async ({ page }) => {
    await page.evaluate(() => {
      const { openOverlayCount, dismissTopOverlay, onOverlayStackChange } = (window as any).VoidUI;
      const settled = () => new Promise((resolve) => setTimeout(resolve, 50));
      const countDownTo = (count: number) => new Promise<void>((resolve) => {
        const stop = onOverlayStackChange((now: number) => {
          if (now <= count) { stop(); resolve(); }
        });
      });
      async function closeOverlays() {
        for (let before; (before = openOverlayCount()); ) {
          dismissTopOverlay();
          await settled();
          if (openOverlayCount() > before) {
            await countDownTo(before);
            await settled();
          }
          if (openOverlayCount() >= before) return false;
        }
        return true;
      }
      const byId = (id: string) => document.getElementById(id) as any;
      byId('dialog').addEventListener('void-close', (e: CustomEvent) => {
        if (e.target !== byId('dialog') || e.detail.reason === 'api') return;
        e.preventDefault();
        byId('question').open = true;
      });
      byId('keep').addEventListener('click', () => { byId('question').open = false; });
      byId('discard').addEventListener('click', () => { byId('question').open = false; byId('dialog').open = false; });
      (window as any).addToast('a');
      byId('a-do').addEventListener('click', async () => { (window as any).answer = await closeOverlays(); });
    });
    await settle(page);
  });
  const answer = (page: Page) => expect.poll(() => page.evaluate(() => (window as any).answer as boolean | undefined));

  for (const [button, want] of [['discard', true], ['keep', false]] as const) {
    test(`the question about unsaved text is asked; ${button}`, async ({ page }) => {
      await open(page, 'dialog');
      await open(page, 'image');
      await click(page, 'a-do');
      await expect(page.locator('#question')).toHaveJSProperty('open', true);
      expect(await isOpen(page, 'image')).toBe(false);
      await settle(page);
      await click(page, button);
      await answer(page).toBe(want);
      expect(await isOpen(page, 'dialog')).toBe(!want);
      await expect(page.locator('#dialog-input')).toHaveValue('typed');
      await expect(page.locator('#a')).toHaveCount(1);
    });
  }

  test('with nothing open it goes on at once', async ({ page }) => {
    await click(page, 'a-do');
    await answer(page).toBe(true);
  });
});

test.describe('the application that owns the container', () => {
  test('finds it in its place, and can insert around it, replace it and remove it', async ({ page }) => {
    await add(page, 'a');
    await open(page, 'dialog');
    const result = await page.evaluate(() => {
      const c = document.getElementById('alerts')!;
      const home = document.getElementById('home')!;
      const out: unknown[] = [c.parentNode === home, (c.previousElementSibling as Element | null)?.id ?? null];
      const mark = document.createElement('b');
      c.parentNode!.insertBefore(mark, c);
      out.push(c.previousSibling === mark);
      home.removeChild(c);
      out.push(c.isConnected, Object.hasOwn(c, 'parentNode'), Object.hasOwn(home, 'removeChild'), [...home.childNodes].some((n) => n.nodeType === 8));
      home.insertBefore(c, document.getElementById('last'));
      return out;
    });
    expect(result.filter((_, i) => i !== 1)).toEqual([true, true, false, false, false, false]);
    await settle(page);
    await click(page, 'a-do');
    expect(await pressed(page)).toEqual(['a']);
    await page.evaluate(() => {
      const c = document.getElementById('alerts')!;
      document.getElementById('home')!.replaceChild(document.createElement('i'), c);
    });
    await settle(page);
    expect(await page.evaluate(() => [document.getElementById('alerts'), [...document.getElementById('home')!.children].map((e) => e.localName)])).toEqual([null, ['span', 'b', 'i', 'span']]);
  });

  test('takes it along when it clears or removes what it is in', async ({ page }) => {
    await add(page, 'a');
    await add(page, 'n', { into: 'notes' });
    await open(page, 'native');
    await page.evaluate(() => {
      document.getElementById('home')!.replaceChildren();
      (window as any).home2 = document.getElementById('home2');
      (window as any).home2.remove();
    });
    await settle(page);
    await expect(page.locator('void-toast-container')).toHaveCount(0);
    // The parent it kept has it again.
    await page.evaluate(() => document.querySelector('main')!.append((window as any).home2));
    await settle(page);
    await click(page, 'n-do');
    expect(await pressed(page)).toEqual(['n']);
  });

  for (const app of ['solid', 'react', 'vue', 'svelte']) {
    test(`${app} adds, removes and reorders toasts, and removes the container, with the modal open`, async ({ page }) => {
      await load(page, `/framework-lists?app=${app}`);
      await page.evaluate(() => {
        const w = window as any;
        w.ids = (s: string) => [...s].map((id) => ({ id }));
        w.pressed = [];
        document.addEventListener('pressed', (e: any) => w.pressed.push(e.detail));
        w.list = w.mountList(document.getElementById('app'), 'toasts', w.ids('ab'));
      });
      await settle(page);
      await page.evaluate(() => ((document.getElementById('d') as any).open = true));
      await settle(page);
      const shown = () => page.evaluate(() => [...document.querySelectorAll('void-toast')].map((t) => t.getAttribute('data-id')));
      const where = () => page.evaluate(() => document.querySelector('void-toast-container')?.parentElement?.id);
      for (const ids of ['abc', 'ca', 'xca', 'acx', 'x', '', 'pq']) {
        await page.evaluate(async (s) => (window as any).list.set((window as any).ids(s)), ids);
        await settle(page);
        expect(await shown()).toEqual([...ids]);
        expect(await where()).toBe(ids ? 'd' : 'host');
        if (ids) {
          const x = (await page.locator(`void-toast[data-id=${ids[0]}] button`).boundingBox())!;
          await page.evaluate(() => ((window as any).pressed = []));
          await page.mouse.click(x.x + x.width / 2, x.y + x.height / 2);
          expect(await page.evaluate(() => (window as any).pressed)).toEqual([ids[0]]);
        }
      }
      // 'z' alone takes the container away, and the next list brings it back, between the same siblings.
      await page.evaluate(async () => (window as any).list.set((window as any).ids('z')));
      await settle(page);
      await expect(page.locator('void-toast-container')).toHaveCount(0);
      await page.evaluate(async () => (window as any).list.set((window as any).ids('ab')));
      await settle(page);
      expect(await shown()).toEqual(['a', 'b']);
      expect(await where()).toBe('d');
      await page.evaluate(() => (window as any).list.dispose());
      await settle(page);
      await expect(page.locator('void-toast-container')).toHaveCount(0);
    });
  }

  for (const engine of ['turbo', 'morphdom', 'alpine']) {
    test(`a ${engine} morph changes the toasts with the modal open, and the container stays one`, async ({ page }) => {
      await load(page, `/morph-${engine}`);
      const toast = (id: string, text = id) => `<void-toast id="t-${id}" duration="0"><void-toast-description>${text}</void-toast-description><void-toast-close><button type="button" id="x-${id}" aria-label="Dismiss"></button></void-toast-close></void-toast>`;
      // With and without an id, before and after the dialog in the page.
      const markup = (one: string, two: string) =>
        `<void-toast-container placement="top-center">${one}</void-toast-container><void-dialog id="d"><void-dialog-title>Title</void-dialog-title><void-dialog-body><input id="i" aria-label="Name"></void-dialog-body></void-dialog><p>text</p><void-toast-container id="two" placement="top-left">${two}</void-toast-container><p>end</p>`;
      await page.evaluate((h) => (window as any).__morph.render(h), markup(toast('a') + toast('b'), toast('c')));
      await page.evaluate(() => ((document.getElementById('d') as any).open = true));
      await settle(page);
      await page.evaluate(() => {
        (window as any).kept = [...document.querySelectorAll('void-toast-container')];
        (document.getElementById('i') as HTMLInputElement).focus();
      });
      const texts = () => page.evaluate(() => (window as any).kept.map((c: Element) => [...c.querySelectorAll('void-toast-description')].map((d) => d.textContent)));
      for (const [one, two, want] of [
        [toast('a', 'new a') + toast('b') + toast('e'), toast('c'), [['new a', 'b', 'e'], ['c']]],
        [toast('b'), '', [['b'], []]],
        ['', toast('f'), [[], ['f']]],
        [toast('a'), toast('c'), [['a'], ['c']]],
      ] as const) {
        await page.evaluate((h) => (window as any).__morph.morph(h), markup(one, two));
        await settle(page);
        expect(await texts()).toEqual(want);
        expect(await page.evaluate(() => document.querySelectorAll('void-toast-container').length)).toBe(2);
        expect(await page.evaluate(() => (document.getElementById('d') as any).open)).toBe(true);
        expect(await focusedId(page)).toBe('i');
      }
      for (const id of ['x-a', 'x-c']) {
        await click(page, id);
        await expect(page.locator(`#${id}`)).toHaveCount(0);
      }
      await settle(page);
      expect(await page.evaluate(() => [...document.getElementById('root')!.childNodes].map((n) => n.nodeName.toLowerCase()))).toEqual(['void-toast-container', 'void-dialog', 'p', 'void-toast-container', 'p']);
      // The server stops sending one of them while a toast of it is in the dialog.
      await page.evaluate((h) => (window as any).__morph.morph(h), markup(toast('g'), toast('h')));
      await settle(page);
      await expect(page.locator('#d void-toast-container')).toHaveCount(2);
      await page.evaluate((h) => (window as any).__morph.morph(h), markup(toast('g'), toast('h')).replace(/<void-toast-container id="two".*?<\/void-toast-container>/, ''));
      await settle(page);
      await expect(page.locator('void-toast-container')).toHaveCount(1);
      await click(page, 'x-g');
      await expect(page.locator('void-toast')).toHaveCount(0);
    });
  }

  test('a copy of the page for the cache of Turbo has the container in its place', async ({ page }) => {
    await load(page, '/morph-turbo');
    await page.evaluate(() => (window as any).__morph.render('<void-dialog id="d"><void-dialog-title>Title</void-dialog-title></void-dialog><div id="h"><void-toast-container><void-toast duration="0">Hi</void-toast></void-toast-container></div>'));
    await page.evaluate(() => ((document.getElementById('d') as any).open = true));
    await settle(page);
    expect(await page.locator('#d void-toast-container').count()).toBe(1);
    const copied = await page.evaluate(async () => {
      document.dispatchEvent(new CustomEvent('turbo:before-cache', { bubbles: true }));
      await new Promise((r) => setTimeout(r));
      return (document.body.cloneNode(true) as Element).querySelectorAll('#h void-toast-container').length;
    });
    expect(copied).toBe(1);
    await expect(page.locator('#d void-toast-container')).toHaveCount(1);
  });
});
