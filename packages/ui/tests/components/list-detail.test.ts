// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import '../../src/components/list-detail.js';
import type { VoidListDetail } from '../../src/components/list-detail.js';

// Layout, focus and scrolling need a real engine: tests/browser/specs/list-detail.spec.ts.
const MARKUP = `
<void-list-detail>
  <void-list-detail-list><a id="one" href="#one">One</a></void-list-detail-list>
  <void-list-detail-content>
    <void-list-detail-back><button id="back" type="button">Back</button></void-list-detail-back>
    <button id="other" type="button">Other</button>
  </void-list-detail-content>
</void-list-detail>`;

async function mount(markup = MARKUP): Promise<VoidListDetail> {
  document.body.innerHTML = markup;
  const el = document.querySelector('void-list-detail') as VoidListDetail;
  await el.updateComplete;
  return el;
}

const press = (id: string, init: MouseEventInit = {}): MouseEvent => {
  const e = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
  document.getElementById(id)!.dispatchEvent(e);
  return e;
};

describe('void-list-detail', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('reflects open, fires nothing for it, and leaves the parts as written', async () => {
    const el = await mount();
    const nodes = Array.from(el.querySelectorAll('*'));
    const heard = vi.fn();
    for (const t of ['void-open', 'void-close']) el.addEventListener(t, heard);
    el.open = true;
    await el.updateComplete;
    expect(el.hasAttribute('open')).toBe(true);
    el.open = false;
    await el.updateComplete;
    expect(el.hasAttribute('open')).toBe(false);
    expect(heard).not.toHaveBeenCalled();
    expect(Array.from(el.querySelectorAll('*'))).toEqual(nodes);
  });

  it('Back fires a non-bubbling void-close and removes open; other controls do not', async () => {
    const el = await mount(MARKUP.replace('<void-list-detail>', '<void-list-detail open>'));
    const heard: CustomEvent[] = [];
    el.addEventListener('void-close', e => heard.push(e as CustomEvent));
    const outside = vi.fn();
    document.body.addEventListener('void-close', outside);
    press('other');
    expect(el.open).toBe(true);
    press('back');
    expect(el.open).toBe(false);
    expect(heard.map(e => e.detail)).toEqual([{ reason: 'close-button' }]);
    expect(outside).not.toHaveBeenCalled();
    document.body.removeEventListener('void-close', outside);
  });

  it('a cancelled void-close keeps it open and stops a Back link', async () => {
    const el = await mount(MARKUP.replace('<void-list-detail>', '<void-list-detail open>').replace('<button id="back" type="button">Back</button>', '<a id="back" href="#list">Back</a>'));
    const stop = (e: Event): void => e.preventDefault();
    el.addEventListener('void-close', stop);
    expect(press('back').defaultPrevented).toBe(true);
    expect(el.open).toBe(true);
    el.removeEventListener('void-close', stop);
    expect(press('back').defaultPrevented).toBe(false);
    expect(el.open).toBe(false);
  });

  it('ignores a Back link opened in a new tab, a disabled control and a click something else took', async () => {
    const el = await mount(MARKUP.replace('<void-list-detail>', '<void-list-detail open>').replace('<button id="back" type="button">Back</button>', '<a id="back" href="#list">Back</a>'));
    press('back', { ctrlKey: true });
    press('back', { metaKey: true });
    expect(el.open).toBe(true);
    const back = document.getElementById('back')!;
    back.setAttribute('aria-disabled', 'true');
    press('back');
    expect(el.open).toBe(true);
    back.removeAttribute('aria-disabled');
    back.addEventListener('click', e => e.preventDefault(), { once: true });
    press('back');
    expect(el.open).toBe(true);
  });

  it('finds a Back part that arrives later, and not one of a nested element', async () => {
    const el = await mount(`<void-list-detail open><void-list-detail-list>L</void-list-detail-list><void-list-detail-content>
      <void-list-detail id="inner" open><void-list-detail-list>L</void-list-detail-list><void-list-detail-content><void-list-detail-back><button id="inner-back">Back</button></void-list-detail-back></void-list-detail-content></void-list-detail>
    </void-list-detail-content></void-list-detail>`);
    press('inner-back');
    expect((document.getElementById('inner') as VoidListDetail).open).toBe(false);
    expect(el.open).toBe(true);
    const back = document.createElement('void-list-detail-back');
    back.innerHTML = '<button id="late">Back</button>';
    el.querySelector(':scope > void-list-detail-content')!.prepend(back);
    press('late');
    expect(el.open).toBe(false);
  });
});
