// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidTree, VoidTreeItem } from '../../src/components/tree.js';

const MARKUP = `
<void-tree aria-label="Files">
  <void-tree-item value="src" open>
    <void-tree-item-label>src</void-tree-item-label>
    <void-tree-item-meta>2</void-tree-item-meta>
    <void-tree-group>
      <void-tree-item value="src/app.ts"><void-tree-item-label>app.ts</void-tree-item-label></void-tree-item>
      <void-tree-item value="src/lib" >
        <void-tree-item-label>lib</void-tree-item-label>
        <void-tree-group>
          <void-tree-item value="src/lib/a.ts"><void-tree-item-label>a.ts</void-tree-item-label></void-tree-item>
        </void-tree-group>
      </void-tree-item>
    </void-tree-group>
  </void-tree-item>
  <void-tree-item value="docs" expandable><void-tree-item-label>docs</void-tree-item-label></void-tree-item>
  <void-tree-item value="off" disabled><void-tree-item-label>off</void-tree-item-label></void-tree-item>
  <void-tree-item value="readme"><void-tree-item-label>README.md</void-tree-item-label></void-tree-item>
</void-tree>`;

const flush = async (tree: VoidTree): Promise<void> => {
  for (let i = 0; i < 4; i++) {
    await Promise.resolve();
    await tree.updateComplete;
    await Promise.all(tree.items().map(i => i.updateComplete));
  }
};

async function mount(markup = MARKUP): Promise<VoidTree> {
  document.body.innerHTML = markup;
  const tree = document.querySelector('void-tree') as VoidTree;
  await flush(tree);
  return tree;
}

const item = (value: string): VoidTreeItem => document.querySelector(`void-tree-item[value="${value}"]`) as VoidTreeItem;

function key(target: Element, k: string): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  target.dispatchEvent(e);
  return e;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('void-tree', () => {
  it('registers both classes on VoidElement', () => {
    expect(customElements.get('void-tree')).toBe(VoidTree);
    expect(customElements.get('void-tree-item')).toBe(VoidTreeItem);
    expect(Object.getPrototypeOf(VoidTree)).toBe(VoidElement);
  });

  it('writes the tree roles and ARIA and moves no node', async () => {
    document.body.innerHTML = MARKUP;
    const label = document.querySelector('void-tree-item-label');
    const tree = document.querySelector('void-tree') as VoidTree;
    await flush(tree);
    expect(document.querySelector('void-tree-item-label')).toBe(label);
    expect(tree.getAttribute('role')).toBe('tree');
    const src = item('src');
    expect(src.getAttribute('role')).toBe('treeitem');
    expect(src.getAttribute('aria-expanded')).toBe('true');
    expect(src.getAttribute('aria-labelledby')).toBe(`${src.querySelector('void-tree-item-label')!.id} ${src.querySelector('void-tree-item-meta')!.id}`);
    expect(src.querySelector('void-tree-group')!.getAttribute('role')).toBe('group');
    expect(item('src/lib').getAttribute('aria-expanded')).toBe('false');
    expect(item('docs').getAttribute('aria-expanded')).toBe('false');
    expect(item('readme').hasAttribute('aria-expanded')).toBe(false);
    expect(item('off').getAttribute('aria-disabled')).toBe('true');
    expect(item('readme').getAttribute('aria-selected')).toBe('false');
  });

  it('keeps one tab stop: the first visible item when nothing is selected', async () => {
    const tree = await mount();
    const stops = tree.items().filter(i => i.getAttribute('tabindex') === '0');
    expect(stops).toEqual([item('src')]);
  });

  it('takes the initial selection from the value or from selected on an item', async () => {
    let tree = await mount(MARKUP.replace('<void-tree aria-label="Files">', '<void-tree aria-label="Files" value="src/app.ts">'));
    expect(item('src/app.ts').selected).toBe(true);
    expect(item('src/app.ts').getAttribute('aria-selected')).toBe('true');
    expect(item('src/app.ts').getAttribute('tabindex')).toBe('0');
    tree = await mount(MARKUP.replace('<void-tree-item value="readme">', '<void-tree-item value="readme" selected>'));
    expect(tree.value).toBe('readme');
  });

  it('selects on click and Enter, firing void-select and void-change', async () => {
    const tree = await mount();
    const seen: string[] = [];
    tree.addEventListener('void-select', e => seen.push(`select:${(e as CustomEvent).detail.value}`));
    tree.addEventListener('void-change', e => {
      seen.push(`change:${(e as CustomEvent).detail.value}`);
      expect((e as CustomEvent).detail.item).toBe(item('readme'));
    });
    item('readme').querySelector('void-tree-item-label')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flush(tree);
    expect(tree.value).toBe('readme');
    expect(tree.getAttribute('value')).toBe('readme');
    expect(item('readme').hasAttribute('selected')).toBe(true);
    key(item('readme'), 'Enter');
    expect(seen).toEqual(['select:readme', 'change:readme', 'select:readme']);
  });

  it('a click on the item box (the chevron) toggles a branch and keeps the selection', async () => {
    const tree = await mount();
    tree.value = 'readme';
    await flush(tree);
    item('src').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flush(tree);
    expect(item('src').open).toBe(false);
    expect(tree.value).toBe('readme');
  });

  it('does not select a disabled item', async () => {
    const tree = await mount();
    item('off').querySelector('void-tree-item-label')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(tree.value).toBe('');
  });

  it('moves through visible items with the arrow keys, Home and End', async () => {
    const tree = await mount();
    const src = item('src');
    src.focus();
    key(src, 'ArrowDown');
    expect(document.activeElement).toBe(item('src/app.ts'));
    key(item('src/app.ts'), 'ArrowDown');
    expect(document.activeElement).toBe(item('src/lib'));
    // src/lib is closed: its child is skipped.
    key(item('src/lib'), 'ArrowDown');
    expect(document.activeElement).toBe(item('docs'));
    // The disabled item is skipped.
    key(item('docs'), 'ArrowDown');
    expect(document.activeElement).toBe(item('readme'));
    key(item('readme'), 'Home');
    expect(document.activeElement).toBe(src);
    key(src, 'End');
    expect(document.activeElement).toBe(item('readme'));
    await flush(tree);
    expect(item('readme').getAttribute('tabindex')).toBe('0');
    expect(src.getAttribute('tabindex')).toBe('-1');
  });

  it('ArrowRight opens, then enters; ArrowLeft closes, then goes to the parent', async () => {
    const tree = await mount();
    const lib = item('src/lib');
    const opened: string[] = [];
    lib.addEventListener('void-open', e => opened.push((e as CustomEvent).detail.reason));
    lib.focus();
    key(lib, 'ArrowRight');
    expect(lib.open).toBe(true);
    expect(opened).toEqual(['keyboard']);
    key(lib, 'ArrowRight');
    expect(document.activeElement).toBe(item('src/lib/a.ts'));
    key(item('src/lib/a.ts'), 'ArrowRight');
    expect(document.activeElement).toBe(item('src/lib/a.ts'));
    key(item('src/lib/a.ts'), 'ArrowLeft');
    expect(document.activeElement).toBe(lib);
    key(lib, 'ArrowLeft');
    expect(lib.open).toBe(false);
    key(lib, 'ArrowLeft');
    expect(document.activeElement).toBe(item('src'));
    await flush(tree);
  });

  it('void-close is cancelable', async () => {
    await mount();
    const src = item('src');
    src.addEventListener('void-close', e => e.preventDefault());
    src.focus();
    key(src, 'ArrowLeft');
    expect(src.open).toBe(true);
  });

  it('opens an expandable item with no group and reports it', async () => {
    await mount();
    const docs = item('docs');
    let detail: { value: string; item: VoidTreeItem; reason: string } | undefined;
    docs.addEventListener('void-open', e => { detail = (e as CustomEvent).detail; });
    docs.focus();
    key(docs, 'ArrowRight');
    expect(detail).toEqual({ value: 'docs', item: docs, reason: 'keyboard' });
    await docs.updateComplete;
    expect(docs.getAttribute('aria-expanded')).toBe('true');
  });

  it('with selection="none", Enter toggles a branch and nothing is selected', async () => {
    const tree = await mount(MARKUP.replace('<void-tree aria-label="Files">', '<void-tree aria-label="Files" selection="none">'));
    const src = item('src');
    expect(src.hasAttribute('aria-selected')).toBe(false);
    src.focus();
    key(src, 'Enter');
    expect(src.open).toBe(false);
    expect(tree.value).toBe('');
  });

  it('a key cancelled by the application does nothing, and keys can be rebound', async () => {
    const tree = await mount();
    const src = item('src');
    src.focus();
    tree.addEventListener('keydown', e => e.preventDefault(), { capture: true, once: true });
    key(src, 'ArrowDown');
    expect(document.activeElement).toBe(src);
    tree.setAttribute('keys', '{"next":["j"]}');
    await flush(tree);
    key(src, 'ArrowDown');
    expect(document.activeElement).toBe(src);
    key(src, 'j');
    expect(document.activeElement).toBe(item('src/app.ts'));
  });

  it('type-ahead moves to the next visible item whose label starts with the letter', async () => {
    await mount();
    const src = item('src');
    src.focus();
    key(src, 'r');
    expect(document.activeElement).toBe(item('readme'));
  });

  it('keeps focus on a branch whose group closes around the focused item', async () => {
    const tree = await mount();
    item('src/app.ts').focus();
    item('src')._toggle('trigger');
    await flush(tree);
    expect(document.activeElement).toBe(item('src'));
  });

  it('wires items added later and an application setting selected', async () => {
    const tree = await mount();
    const docs = item('docs');
    docs.insertAdjacentHTML(
      'beforeend',
      '<void-tree-group><void-tree-item value="docs/a.md"><void-tree-item-label>a.md</void-tree-item-label></void-tree-item></void-tree-group>',
    );
    await flush(tree);
    expect(docs.querySelector('void-tree-group')!.getAttribute('role')).toBe('group');
    expect(item('docs/a.md').getAttribute('role')).toBe('treeitem');
    item('docs/a.md').selected = true;
    await flush(tree);
    expect(tree.value).toBe('docs/a.md');
  });

  it('carries what it wrote onto server markup in a morph', async () => {
    const tree = await mount();
    const src = item('src');
    const incoming = src.cloneNode(false) as Element;
    for (const a of Array.from(incoming.attributes)) if (a.name !== 'value' && a.name !== 'open') incoming.removeAttribute(a.name);
    src.voidBeforeMorph(incoming);
    expect(incoming.getAttribute('role')).toBe('treeitem');
    expect(incoming.getAttribute('aria-expanded')).toBe('true');
    await flush(tree);
  });

  describe('with a description', () => {
    const TWO = `
<void-tree aria-label="Team">
  <void-tree-item value="ada" open>
    <void-tree-item-label>Ada</void-tree-item-label>
    <void-tree-item-description>Design lead</void-tree-item-description>
    <void-tree-group><void-tree-item value="ines"><void-tree-item-label>Inês</void-tree-item-label></void-tree-item></void-tree-group>
  </void-tree-item>
  <void-tree-item value="zoe"><void-tree-item-label>Zoe</void-tree-item-label><void-tree-item-description id="own">Engineer</void-tree-item-description></void-tree-item>
</void-tree>`;

    it('describes the item, leaves its name to the label, and moves no node', async () => {
      document.body.innerHTML = TWO;
      const part = document.querySelector('void-tree-item-description')!;
      const next = part.nextElementSibling;
      await flush(document.querySelector('void-tree') as VoidTree);
      expect(document.querySelector('void-tree-item-description')).toBe(part);
      expect(part.nextElementSibling).toBe(next);
      expect(part.id).not.toBe('');
      expect(item('ada').getAttribute('aria-describedby')).toBe(part.id);
      expect(item('ada').getAttribute('aria-labelledby')).toBe(item('ada').querySelector('void-tree-item-label')!.id);
      expect(item('ada').label).toBe('Ada');
      // An author's id is kept, and an item without a description (nested in one that has it) gets nothing.
      expect(item('zoe').getAttribute('aria-describedby')).toBe('own');
      expect(item('ines').hasAttribute('aria-describedby')).toBe(false);
    });

    it('is wired when added late and unwired when removed, keeping the author\'s own describedby', async () => {
      const tree = await mount();
      const readme = item('readme');
      readme.setAttribute('aria-describedby', 'hint');
      readme.insertAdjacentHTML('beforeend', '<void-tree-item-description id="late">Read first</void-tree-item-description>');
      await flush(tree);
      expect(readme.getAttribute('aria-describedby')).toBe('hint late');
      readme.querySelector('void-tree-item-description')!.remove();
      await flush(tree);
      expect(readme.getAttribute('aria-describedby')).toBe('hint');
    });

    it('selects the item when clicked, and type-ahead does not read it', async () => {
      const tree = await mount(TWO);
      item('zoe').querySelector('void-tree-item-description')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flush(tree);
      expect(tree.value).toBe('zoe');
      item('ada').focus();
      key(item('ada'), 'e'); // "Engineer" is a description
      expect(document.activeElement).toBe(item('ada'));
    });

    it('carries the generated id and the reference onto server markup in a morph', async () => {
      const tree = await mount(TWO);
      const ada = item('ada');
      const id = ada.querySelector('void-tree-item-description')!.id;
      const incoming = new DOMParser().parseFromString(TWO, 'text/html').querySelector('void-tree-item[value="ada"]')!;
      ada.voidBeforeMorph(incoming);
      expect(incoming.getAttribute('aria-describedby')).toBe(id);
      expect(incoming.querySelector('void-tree-item-description')!.id).toBe(id);
      await flush(tree);
    });
  });
});
