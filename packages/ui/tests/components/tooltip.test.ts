// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidTooltip } from '../../src/components/tooltip.js';

const TAG = 'void-tooltip';

function createElement(): VoidTooltip {
  return document.createElement(TAG) as VoidTooltip;
}

/** A tooltip in the explicit-parts form (#52): a trigger wrapping one button, and the hint content. */
async function mount(hint = 'Copy to clipboard'): Promise<{ el: VoidTooltip; button: HTMLButtonElement; content: HTMLElement }> {
  const el = createElement();
  el.innerHTML = `<void-tooltip-trigger><button>Copy</button></void-tooltip-trigger><void-tooltip-content>${hint}</void-tooltip-content>`;
  document.body.appendChild(el);
  await el.updateComplete;
  return { el, button: el.querySelector('button')!, content: el.querySelector('void-tooltip-content')! };
}

const over = (target: Element, related: Element | null = null) =>
  target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: related }));
const out = (target: Element, related: Element | null = null) =>
  target.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: related }));

describe('VoidTooltip', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  describe('class', () => {
    it('extends VoidElement', () => {
      expect(Object.getPrototypeOf(VoidTooltip)).toBe(VoidElement);
    });

    it('is registered as void-tooltip', () => {
      expect(customElements.get(TAG)).toBe(VoidTooltip);
    });

    it('createRenderRoot returns the element itself', () => {
      const el = createElement();
      expect(el.createRenderRoot()).toBe(el);
    });
  });

  describe('default property values', () => {
    let el: VoidTooltip;

    beforeEach(() => {
      el = createElement();
    });

    it('has no text property (the hint is the content part)', () => {
      expect('text' in el).toBe(false);
    });

    it('align defaults to center and open to false', () => {
      expect(el.align).toBe('center');
      expect(el.open).toBe(false);
    });

    it('side defaults to top and delay to 200', () => {
      expect(el.side).toBe('top');
      expect(el.delay).toBe(200);
    });
  });

  describe('attribute reflection', () => {
    it('reflects side to attribute', async () => {
      const { el } = await mount();
      el.side = 'bottom';
      await el.updateComplete;
      expect(el.getAttribute('side')).toBe('bottom');
    });
  });

  describe('explicit parts (#52)', () => {
    it('moves and renders nothing: the parts stay as written', async () => {
      const el = createElement();
      el.innerHTML = '<void-tooltip-trigger><button>Copy</button></void-tooltip-trigger><void-tooltip-content>Hint</void-tooltip-content>';
      const before = [...el.querySelectorAll('*')];
      document.body.appendChild(el);
      await el.updateComplete;
      expect([...el.querySelectorAll('*')]).toEqual(before);
    });

    it('makes the content a role="tooltip" with an id, and describes the control by it', async () => {
      const { button, content } = await mount();
      expect(content.getAttribute('role')).toBe('tooltip');
      expect(content.id).not.toBe('');
      expect(button.getAttribute('aria-describedby')).toBe(content.id);
      expect(content.hasAttribute('aria-label')).toBe(false);
    });

    it('keeps a server id on the content and adds to an existing aria-describedby', async () => {
      const el = createElement();
      el.innerHTML = '<void-tooltip-trigger><button aria-describedby="help">Copy</button></void-tooltip-trigger><void-tooltip-content id="srv">Hint</void-tooltip-content>';
      document.body.appendChild(el);
      await el.updateComplete;
      expect(el.querySelector('void-tooltip-content')!.id).toBe('srv');
      expect(el.querySelector('button')!.getAttribute('aria-describedby')).toBe('help srv');
    });

    it('takes its token back when the content part is removed', async () => {
      const { el, button, content } = await mount();
      content.remove();
      await new Promise((r) => setTimeout(r, 0));
      await el.updateComplete;
      expect(button.hasAttribute('aria-describedby')).toBe(false);
      expect(content.hasAttribute('role')).toBe(false);
    });

    it('updates the hint text in place', async () => {
      const { el, content } = await mount('Copy');
      content.textContent = 'Copied';
      await el.updateComplete;
      expect(el.querySelector('void-tooltip-content')).toBe(content);
      expect(content.textContent).toBe('Copied');
    });
  });

  describe('content that repeats the name of the control', () => {
    const tip = async (trigger: string, hint: string) => {
      const el = createElement();
      el.innerHTML = `<void-tooltip-trigger>${trigger}</void-tooltip-trigger><void-tooltip-content id="hint">${hint}</void-tooltip-content>`;
      document.body.appendChild(el);
      await el.updateComplete;
      return { el, control: el.querySelector('void-tooltip-trigger')!.firstElementChild!, content: el.querySelector('#hint')! };
    };
    const tick = () => new Promise((r) => setTimeout(r, 0));

    it.each([
      ['aria-label', '<button aria-label="Copy link"><svg></svg></button>'],
      ['its text', '<button>Copy\n  link</button>'],
      ['case and hidden parts aside', '<button><span aria-hidden="true">#</span> copy link</button>'],
      ['the alt of an image', '<a href="#"><img alt="Copy link"></a>'],
      ['title', '<button title="Copy link"><svg></svg></button>'],
      ['aria-labelledby', '<button aria-labelledby="l">x<span id="l">Copy link</span></button>'],
    ])('does not describe it: %s', async (_, trigger) => {
      const { control } = await tip(trigger, 'Copy link');
      expect(control.hasAttribute('aria-describedby')).toBe(false);
    });

    it('aria-labelledby comes before aria-label and the text', async () => {
      const { control } = await tip('<button aria-label="Copy" aria-labelledby="l">Copy<span id="l">Duplicate</span></button>', 'Copy');
      expect(control.getAttribute('aria-describedby')).toBe('hint');
    });

    it('keeps the other descriptions', async () => {
      const { control } = await tip('<button aria-label="Copy" aria-describedby="help"></button>', 'Copy');
      expect(control.getAttribute('aria-describedby')).toBe('help');
    });

    it('describes a control without a name', async () => {
      const { control } = await tip('<button><svg></svg></button>', 'Copy');
      expect(control.getAttribute('aria-describedby')).toBe('hint');
    });

    it('follows the text and the name as they change', async () => {
      const { control, content } = await tip('<button aria-label="Copy"></button>', 'Copy');
      content.firstChild!.nodeValue = 'Copied';
      await tick();
      expect(control.getAttribute('aria-describedby')).toBe('hint');
      control.setAttribute('aria-label', 'Copied');
      await tick();
      expect(control.hasAttribute('aria-describedby')).toBe(false);
      content.textContent = 'Copied to the clipboard';
      await tick();
      expect(control.getAttribute('aria-describedby')).toBe('hint');
    });
  });

  describe('visibility', () => {
    it('is closed by default', async () => {
      const { el } = await mount();
      expect(el.hasAttribute('open')).toBe(false);
    });

    it('the pointer entering the trigger opens it after the delay', async () => {
      const { el, button } = await mount();
      vi.useFakeTimers();
      over(button);
      expect(el.open).toBe(false);
      vi.runAllTimers();
      await el.updateComplete;
      expect(el.hasAttribute('open')).toBe(true);
    });

    it('the pointer leaving the trigger closes it after a grace period', async () => {
      const { el, button } = await mount();
      vi.useFakeTimers();
      over(button);
      vi.runAllTimers();
      await el.updateComplete;
      out(button, document.body);
      expect(el.open).toBe(true);
      vi.runAllTimers();
      await el.updateComplete;
      expect(el.hasAttribute('open')).toBe(false);
    });

    it('stays open while the pointer is on the content, and closes once it has left that too', async () => {
      const { el, button, content } = await mount();
      vi.useFakeTimers();
      over(button);
      vi.runAllTimers();
      await el.updateComplete;
      out(button, document.body);
      over(content, document.body);
      vi.runAllTimers();
      expect(el.open).toBe(true);
      out(content, button);
      over(button, content);
      vi.runAllTimers();
      expect(el.open).toBe(true);
      out(button, document.body);
      vi.runAllTimers();
      expect(el.open).toBe(false);
    });

    it('a pointer that only crosses the trigger opens nothing', async () => {
      const { el, button } = await mount();
      vi.useFakeTimers();
      over(button);
      out(button, document.body);
      vi.runAllTimers();
      expect(el.open).toBe(false);
    });

    it('Escape during the grace period closes it once, and it stays closed', async () => {
      const { el, button } = await mount();
      const reasons: string[] = [];
      el.addEventListener('void-close', (e) => reasons.push((e as CustomEvent).detail.reason));
      vi.useFakeTimers();
      over(button);
      vi.runAllTimers();
      await el.updateComplete;
      out(button, document.body);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      vi.runAllTimers();
      await el.updateComplete;
      expect(el.open).toBe(false);
      expect(reasons).toEqual(['escape']);
    });

    it('moving between elements inside the trigger does not close it', async () => {
      const el = createElement();
      el.innerHTML = '<void-tooltip-trigger><button><span id="icon">i</span> Copy</button></void-tooltip-trigger><void-tooltip-content>Hint</void-tooltip-content>';
      document.body.appendChild(el);
      await el.updateComplete;
      const button = el.querySelector('button')!;
      const icon = el.querySelector('#icon')!;
      vi.useFakeTimers();
      over(button);
      vi.runAllTimers();
      await el.updateComplete;
      out(button, icon);
      over(icon, button);
      await el.updateComplete;
      expect(el.open).toBe(true);
    });

    it('hovering the content alone does not open it', async () => {
      const { el, content } = await mount();
      vi.useFakeTimers();
      over(content);
      vi.runAllTimers();
      await el.updateComplete;
      expect(el.open).toBe(false);
    });

    it('focus moving away hides it', async () => {
      const { el, button } = await mount();
      el.open = true;
      await el.updateComplete;
      button.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await el.updateComplete;
      expect(el.hasAttribute('open')).toBe(false);
    });

    it('Escape dismisses an open tooltip', async () => {
      const { el } = await mount();
      el.open = true;
      await el.updateComplete;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await el.updateComplete;
      await el.updateComplete;
      expect(el.hasAttribute('open')).toBe(false);
    });

    it('other keys do not dismiss it', async () => {
      const { el, button } = await mount();
      el.open = true;
      await el.updateComplete;
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      await el.updateComplete;
      expect(el.hasAttribute('open')).toBe(true);
    });

    it('the description stays on the control while the tooltip is closed', async () => {
      const { el, button, content } = await mount();
      el.open = true;
      await el.updateComplete;
      el.open = false;
      await el.updateComplete;
      expect(button.getAttribute('aria-describedby')).toBe(content.id);
    });
  });
});
