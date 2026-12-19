// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidPagination } from '../../src/components/pagination.js';

if (!customElements.get('void-pagination')) {
  customElements.define('void-pagination', VoidPagination);
}

function create(total: number, value: number, siblings = 1): VoidPagination {
  const el = document.createElement('void-pagination') as VoidPagination;
  el.total = total;
  el.value = value;
  el.siblings = siblings;
  return el;
}

describe('VoidPagination', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  describe('class', () => {
    it('extends VoidElement', () => {
      expect(Object.getPrototypeOf(VoidPagination)).toBe(VoidElement);
    });

    it('is registered as void-pagination', () => {
      expect(customElements.get('void-pagination')).toBe(VoidPagination);
    });
  });

  describe('default property values', () => {
    it('total defaults to 1', () => {
      const el = document.createElement('void-pagination') as VoidPagination;
      expect(el.total).toBe(1);
    });

    it('value defaults to 1', () => {
      const el = document.createElement('void-pagination') as VoidPagination;
      expect(el.value).toBe(1);
    });

    it('siblings defaults to 1', () => {
      const el = document.createElement('void-pagination') as VoidPagination;
      expect(el.siblings).toBe(1);
    });

    it('size defaults to "md"', () => {
      const el = document.createElement('void-pagination') as VoidPagination;
      expect(el.size).toBe('md');
    });
  });

  describe('rendering', () => {
    it('renders a nav element with role="navigation"', async () => {
      const el = create(10, 1);
      container.appendChild(el);
      await el.updateComplete;
      const nav = el.querySelector('nav');
      expect(nav).not.toBeNull();
      expect(nav?.getAttribute('role')).toBe('navigation');
      expect(nav?.getAttribute('aria-label')).toBe('Pagination');
    });

    it('renders prev and next buttons', async () => {
      const el = create(10, 5);
      container.appendChild(el);
      await el.updateComplete;
      const btns = el.querySelectorAll('.void-pagination-btn');
      expect(btns[0].getAttribute('aria-label')).toBe('Previous page');
      expect(btns[btns.length - 1].getAttribute('aria-label')).toBe('Next page');
    });

    it('prev button is disabled on page 1', async () => {
      const el = create(10, 1);
      container.appendChild(el);
      await el.updateComplete;
      const prev = el.querySelector<HTMLButtonElement>('[aria-label="Previous page"]');
      expect(prev?.disabled).toBe(true);
    });

    it('next button is disabled on last page', async () => {
      const el = create(10, 10);
      container.appendChild(el);
      await el.updateComplete;
      const next = el.querySelector<HTMLButtonElement>('[aria-label="Next page"]');
      expect(next?.disabled).toBe(true);
    });

    it('prev button is enabled when not on first page', async () => {
      const el = create(10, 5);
      container.appendChild(el);
      await el.updateComplete;
      const prev = el.querySelector<HTMLButtonElement>('[aria-label="Previous page"]');
      expect(prev?.disabled).toBe(false);
    });

    it('next button is enabled when not on last page', async () => {
      const el = create(10, 5);
      container.appendChild(el);
      await el.updateComplete;
      const next = el.querySelector<HTMLButtonElement>('[aria-label="Next page"]');
      expect(next?.disabled).toBe(false);
    });

    it('current page button has aria-current="page"', async () => {
      const el = create(10, 5);
      container.appendChild(el);
      await el.updateComplete;
      const current = el.querySelector('.void-pagination-btn[aria-current="page"]');
      expect(current).not.toBeNull();
      expect(current?.textContent?.trim()).toBe('5');
    });

    it('always shows first page', async () => {
      const el = create(20, 15);
      container.appendChild(el);
      await el.updateComplete;
      const btns = Array.from(el.querySelectorAll('.void-pagination-btn'))
        .filter(b => !b.getAttribute('aria-label'));
      expect(btns[0].textContent?.trim()).toBe('1');
    });

    it('always shows last page', async () => {
      const el = create(20, 5);
      container.appendChild(el);
      await el.updateComplete;
      const btns = Array.from(el.querySelectorAll('.void-pagination-btn'))
        .filter(b => !b.getAttribute('aria-label'));
      expect(btns[btns.length - 1].textContent?.trim()).toBe('20');
    });

    it('shows ellipsis when there is a gap after first page', async () => {
      const el = create(20, 10);
      container.appendChild(el);
      await el.updateComplete;
      const ellipses = el.querySelectorAll('.void-pagination-ellipsis');
      expect(ellipses.length).toBeGreaterThanOrEqual(1);
    });

    it('shows two ellipses when current page is in the middle', async () => {
      const el = create(20, 10);
      container.appendChild(el);
      await el.updateComplete;
      const ellipses = el.querySelectorAll('.void-pagination-ellipsis');
      expect(ellipses.length).toBe(2);
    });

    it('shows no ellipsis when total is small', async () => {
      const el = create(5, 3);
      container.appendChild(el);
      await el.updateComplete;
      const ellipses = el.querySelectorAll('.void-pagination-ellipsis');
      expect(ellipses.length).toBe(0);
    });

    it('renders sibling pages around current', async () => {
      const el = create(20, 10, 2);
      container.appendChild(el);
      await el.updateComplete;
      const btns = Array.from(el.querySelectorAll('.void-pagination-btn'))
        .filter(b => !b.getAttribute('aria-label'))
        .map(b => Number(b.textContent?.trim()));
      expect(btns).toContain(8);
      expect(btns).toContain(9);
      expect(btns).toContain(10);
      expect(btns).toContain(11);
      expect(btns).toContain(12);
    });
  });

  describe('size reflection', () => {
    it('reflects size attribute', async () => {
      const el = document.createElement('void-pagination') as VoidPagination;
      container.appendChild(el);
      el.size = 'lg';
      await el.updateComplete;
      expect(el.getAttribute('size')).toBe('lg');
    });

    it('reflects value attribute', async () => {
      const el = create(10, 5);
      container.appendChild(el);
      await el.updateComplete;
      expect(el.getAttribute('value')).toBe('5');
    });
  });

  describe('navigation', () => {
    it('clicking next page increments value', async () => {
      const el = create(10, 5);
      container.appendChild(el);
      await el.updateComplete;
      const next = el.querySelector<HTMLButtonElement>('[aria-label="Next page"]');
      next?.click();
      await el.updateComplete;
      expect(el.value).toBe(6);
    });

    it('clicking prev page decrements value', async () => {
      const el = create(10, 5);
      container.appendChild(el);
      await el.updateComplete;
      const prev = el.querySelector<HTMLButtonElement>('[aria-label="Previous page"]');
      prev?.click();
      await el.updateComplete;
      expect(el.value).toBe(4);
    });

    it('clicking a page number sets value', async () => {
      const el = create(10, 5);
      container.appendChild(el);
      await el.updateComplete;
      const btns = Array.from(el.querySelectorAll<HTMLButtonElement>('.void-pagination-btn'))
        .filter(b => !b.getAttribute('aria-label') && b.textContent?.trim() === '4');
      btns[0]?.click();
      await el.updateComplete;
      expect(el.value).toBe(4);
    });

    it('clicking prev does nothing on page 1', async () => {
      const el = create(10, 1);
      container.appendChild(el);
      await el.updateComplete;
      const prev = el.querySelector<HTMLButtonElement>('[aria-label="Previous page"]');
      prev?.click();
      await el.updateComplete;
      expect(el.value).toBe(1);
    });

    it('clicking next does nothing on last page', async () => {
      const el = create(10, 10);
      container.appendChild(el);
      await el.updateComplete;
      const next = el.querySelector<HTMLButtonElement>('[aria-label="Next page"]');
      next?.click();
      await el.updateComplete;
      expect(el.value).toBe(10);
    });
  });

  describe('void-change event', () => {
    it('dispatches void-change when clicking next', async () => {
      const el = create(10, 5);
      container.appendChild(el);
      await el.updateComplete;
      let fired = false;
      el.addEventListener('void-change', () => { fired = true; });
      const next = el.querySelector<HTMLButtonElement>('[aria-label="Next page"]');
      next?.click();
      await el.updateComplete;
      expect(fired).toBe(true);
    });

    it('void-change detail contains new value', async () => {
      const el = create(10, 5);
      container.appendChild(el);
      await el.updateComplete;
      let detail: { value: number } | null = null;
      el.addEventListener('void-change', (e) => { detail = (e as CustomEvent).detail; });
      const next = el.querySelector<HTMLButtonElement>('[aria-label="Next page"]');
      next?.click();
      await el.updateComplete;
      expect(detail?.value).toBe(6);
    });

    it('void-change bubbles', async () => {
      const el = create(10, 5);
      container.appendChild(el);
      await el.updateComplete;
      let firedOnParent = false;
      container.addEventListener('void-change', () => { firedOnParent = true; }, { once: true });
      const next = el.querySelector<HTMLButtonElement>('[aria-label="Next page"]');
      next?.click();
      await el.updateComplete;
      expect(firedOnParent).toBe(true);
    });

    it('does not dispatch void-change when clicking disabled prev', async () => {
      const el = create(10, 1);
      container.appendChild(el);
      await el.updateComplete;
      let fired = false;
      el.addEventListener('void-change', () => { fired = true; });
      const prev = el.querySelector<HTMLButtonElement>('[aria-label="Previous page"]');
      prev?.click();
      await el.updateComplete;
      expect(fired).toBe(false);
    });
  });

  describe('link mode', () => {
    async function mount(attrs: Record<string, string>, total = 10, value = 5): Promise<VoidPagination> {
      const el = create(total, value);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      container.appendChild(el);
      await el.updateComplete;
      return el;
    }

    it('default mode renders buttons and no links', async () => {
      const el = await mount({});
      expect(el.querySelectorAll('a').length).toBe(0);
      expect(el.querySelectorAll('button').length).toBeGreaterThan(0);
    });

    it('renders links with href-template', async () => {
      const el = await mount({ 'href-template': '/posts?page={page}' });
      expect(el.querySelectorAll('button').length).toBe(0);
      const hrefs = Array.from(el.querySelectorAll('a')).map(a => a.getAttribute('href'));
      expect(hrefs).toContain('/posts?page=1');
      expect(hrefs).toContain('/posts?page=4');
      expect(el.querySelector('[aria-label="Previous page"]')?.getAttribute('href')).toBe('/posts?page=4');
      expect(el.querySelector('[aria-label="Next page"]')?.getAttribute('href')).toBe('/posts?page=6');
    });

    it('param rewrites the query parameter and preserves others and the hash', async () => {
      window.history.pushState({}, '', '/list?q=a%20b&page=2&sort=asc#top');
      const el = await mount({ param: 'page' });
      const link = Array.from(el.querySelectorAll('a')).find(a => a.textContent?.trim() === '6');
      const url = new URL(link!.getAttribute('href')!, 'http://localhost');
      expect(url.pathname).toBe('/list');
      expect(url.searchParams.get('page')).toBe('6');
      expect(url.searchParams.get('q')).toBe('a b');
      expect(url.searchParams.get('sort')).toBe('asc');
      expect(url.hash).toBe('#top');
      window.history.pushState({}, '', '/');
    });

    it('current page keeps aria-current="page"', async () => {
      const el = await mount({ 'href-template': '?p={page}' });
      const current = el.querySelector('[aria-current="page"]');
      expect(current?.tagName).toBe('A');
      expect(current?.textContent?.trim()).toBe('5');
    });

    it('disabled previous and next are not links', async () => {
      const first = await mount({ 'href-template': '?p={page}' }, 10, 1);
      const prev = first.querySelector('[aria-label="Previous page"]')!;
      expect(prev.tagName).toBe('SPAN');
      expect(prev.hasAttribute('href')).toBe(false);
      expect(prev.getAttribute('aria-disabled')).toBe('true');
      const last = await mount({ 'href-template': '?p={page}' }, 10, 10);
      const next = last.querySelector('[aria-label="Next page"]')!;
      expect(next.tagName).toBe('SPAN');
      expect(next.hasAttribute('href')).toBe(false);
    });

    it('fires a cancelable void-change and lets the click proceed', async () => {
      const el = await mount({ 'href-template': '?p={page}' });
      let ev: CustomEvent | null = null;
      el.addEventListener('void-change', (e) => { ev = e as CustomEvent; });
      const link = el.querySelector<HTMLAnchorElement>('[aria-label="Next page"]')!;
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      link.dispatchEvent(click);
      expect(ev!.cancelable).toBe(true);
      expect(ev!.detail.value).toBe(6);
      expect(click.defaultPrevented).toBe(false);
      // Link mode must not mutate value (it would rewrite the href before the browser follows it).
      expect(el.value).toBe(5);
    });

    it('does not rewrite any href after a click that the browser will follow', async () => {
      const el = await mount({ 'href-template': '?p={page}' });
      const before = Array.from(el.querySelectorAll('a')).map(a => a.getAttribute('href'));
      const link = Array.from(el.querySelectorAll<HTMLAnchorElement>('a')).find(a => a.textContent?.trim() === '6')!;
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      await el.updateComplete;
      await new Promise(r => setTimeout(r, 10));
      expect(Array.from(el.querySelectorAll('a')).map(a => a.getAttribute('href'))).toEqual(before);
      expect(el.value).toBe(5);
    });

    it('catches value up after a router intercepts the click, but not in time to change the href', async () => {
      const el = await mount({ 'href-template': '?p={page}' });
      const link = Array.from(el.querySelectorAll<HTMLAnchorElement>('a')).find(a => a.textContent?.trim() === '6')!;
      const hrefAtClick: Array<string | null> = [];
      container.addEventListener('click', (e) => { e.preventDefault(); hrefAtClick.push(link.getAttribute('href')); });
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      await Promise.resolve();
      await el.updateComplete;
      expect(el.value).toBe(5);
      await new Promise(r => setTimeout(r, 10));
      await el.updateComplete;
      expect(hrefAtClick).toEqual(['?p=6']);
      expect(el.value).toBe(6);
      expect(el.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('6');
    });

    it('cancelling void-change prevents navigation and the value change', async () => {
      const el = await mount({ 'href-template': '?p={page}' });
      el.addEventListener('void-change', (e) => e.preventDefault());
      const link = el.querySelector<HTMLAnchorElement>('[aria-label="Next page"]')!;
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      link.dispatchEvent(click);
      expect(click.defaultPrevented).toBe(true);
      expect(el.value).toBe(5);
    });

    it('modified clicks are left to the browser', async () => {
      const el = await mount({ 'href-template': '?p={page}' });
      let fired = false;
      el.addEventListener('void-change', () => { fired = true; });
      const link = el.querySelector<HTMLAnchorElement>('[aria-label="Next page"]')!;
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true });
      link.dispatchEvent(click);
      expect(fired).toBe(false);
      expect(click.defaultPrevented).toBe(false);
    });

    it('clicking the current page does not navigate', async () => {
      const el = await mount({ 'href-template': '?p={page}' });
      const link = el.querySelector<HTMLAnchorElement>('[aria-current="page"]')!;
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      link.dispatchEvent(click);
      expect(click.defaultPrevented).toBe(true);
    });
  });

  describe('landmark (#118)', () => {
    async function mountIn(markup: string): Promise<VoidPagination> {
      container.innerHTML = markup;
      const el = container.querySelector('void-pagination') as VoidPagination;
      await el.updateComplete;
      return el;
    }

    it('is a navigation landmark by default, in both modes', async () => {
      let el = await mountIn('<void-pagination total="5" value="2"></void-pagination>');
      expect(el.querySelector('nav[role="navigation"]')?.getAttribute('aria-label')).toBe('Pagination');
      el = await mountIn('<void-pagination total="5" value="2" param="page"></void-pagination>');
      expect(el.querySelector('nav[role="navigation"]')).not.toBeNull();
    });

    it('landmark="none" renders a named group, not a landmark, in both modes', async () => {
      for (const extra of ['', ' param="page"']) {
        const el = await mountIn(`<void-pagination total="5" value="2" landmark="none"${extra}></void-pagination>`);
        expect(el.querySelector('nav, [role="navigation"]')).toBeNull();
        const group = el.querySelector('[role="group"]');
        expect(group?.getAttribute('aria-label')).toBe('Pagination');
        expect(group?.querySelectorAll('.void-pagination-btn').length).toBeGreaterThan(3);
      }
    });

    it('is not a landmark inside a nav or a role="navigation" ancestor', async () => {
      let el = await mountIn('<nav aria-label="Main"><void-pagination total="5" value="2"></void-pagination></nav>');
      expect(el.querySelector('nav')).toBeNull();
      expect(el.querySelector('[role="group"]')).not.toBeNull();
      el = await mountIn('<div role="navigation"><div><void-pagination total="5" value="2"></void-pagination></div></div>');
      expect(el.querySelector('nav')).toBeNull();
    });

    it('follows a move into and out of a nav', async () => {
      const el = await mountIn('<void-pagination total="5" value="2"></void-pagination><nav id="n"></nav>');
      expect(el.querySelector('nav')).not.toBeNull();
      container.querySelector('#n')!.append(el);
      await el.updateComplete;
      expect(el.querySelector('nav')).toBeNull();
      container.append(el);
      await el.updateComplete;
      expect(el.querySelector('nav')).not.toBeNull();
    });
  });
  describe('range caption (total-items, page-size)', () => {
    const DEV_KEY = Symbol.for('voidable.dev');
    const range = (el: Element) => el.querySelector('.void-pagination-range')?.textContent?.trim() ?? null;
    const mount = async (html: string) => {
      container.innerHTML = html;
      const el = container.querySelector('void-pagination') as VoidPagination;
      await el.updateComplete;
      return el;
    };
    afterEach(() => {
      delete (globalThis as Record<symbol, unknown>)[DEV_KEY];
      container.removeAttribute('lang');
    });

    it('writes no caption without both attributes', async () => {
      expect(range(await mount('<void-pagination total="5"></void-pagination>'))).toBeNull();
      expect(range(await mount('<void-pagination total-items="340"></void-pagination>'))).toBeNull();
      expect(range(await mount('<void-pagination page-size="25"></void-pagination>'))).toBeNull();
      expect(range(await mount('<void-pagination total-items="340" page-size="0"></void-pagination>'))).toBeNull();
    });

    it('writes the range of the current page and derives the number of pages', async () => {
      const el = await mount('<void-pagination total-items="340" page-size="25" value="2"></void-pagination>');
      expect(range(el)).toBe('26–50 of 340');
      expect(el.total).toBe(14);
      const pages = [...el.querySelectorAll('.void-pagination-btn:not([aria-label])')].map((b) => b.textContent?.trim());
      expect(pages.at(-1)).toBe('14');
    });

    it('clamps the last page and follows value', async () => {
      const el = await mount('<void-pagination total-items="340" page-size="25" value="14"></void-pagination>');
      expect(range(el)).toBe('326–340 of 340');
      el.value = 1;
      await el.updateComplete;
      expect(range(el)).toBe('1–25 of 340');
    });

    it('writes one number for a page of one item, and 0 of 0 for no items', async () => {
      expect(range(await mount('<void-pagination total-items="26" page-size="25" value="2"></void-pagination>'))).toBe('26 of 26');
      const empty = await mount('<void-pagination total-items="0" page-size="25"></void-pagination>');
      expect(range(empty)).toBe('0 of 0');
      expect(empty.total).toBe(1);
    });

    it('keeps the caption inside the navigation, in link mode too, and is not a live region', async () => {
      for (const extra of ['', ' param="page"']) {
        const el = await mount(`<void-pagination total-items="100" page-size="10" value="3"${extra}></void-pagination>`);
        const caption = el.querySelector('nav > .void-pagination-range');
        expect(caption?.textContent?.trim()).toBe('21–30 of 100');
        expect(caption?.hasAttribute('aria-live')).toBe(false);
        expect(caption?.closest('[aria-live]')).toBeNull();
      }
    });

    it('formats numbers in the element language and translates the words', async () => {
      await import('../../src/messages/fr.js');
      container.setAttribute('lang', 'fr');
      const el = await mount('<void-pagination total-items="12000" page-size="1000" value="2"></void-pagination>');
      const want = `${new Intl.NumberFormat('fr').format(1001)}–${new Intl.NumberFormat('fr').format(2000)} sur ${new Intl.NumberFormat('fr').format(12000)}`;
      expect(range(el)).toBe(want);
    });

    it('lets an explicit total win and reports the disagreement', async () => {
      const report = vi.fn();
      (globalThis as Record<symbol, unknown>)[DEV_KEY] = { report };
      const el = await mount('<void-pagination total="20" total-items="340" page-size="25"></void-pagination>');
      expect(el.total).toBe(20);
      expect(report).toHaveBeenCalledWith(expect.objectContaining({ kind: 'attribute-conflict', tag: 'void-pagination', subject: 'total' }));
      report.mockClear();
      await mount('<void-pagination total="14" total-items="340" page-size="25"></void-pagination>');
      expect(report).not.toHaveBeenCalled();
    });

    it('falls back to the derived total when total is removed', async () => {
      const el = await mount('<void-pagination total="3" total-items="340" page-size="25"></void-pagination>');
      el.removeAttribute('total');
      await el.updateComplete;
      expect(el.total).toBe(14);
    });
  });
});
