// SPDX-License-Identifier: MIT
//
// <void-tree> and <void-tree-item>: the WAI-ARIA tree view, in real engines. Roles and states, the roving tab
// stop, keyboard and pointer, selection, closed groups (hidden="until-found" where the engine has it), right to
// left, and how a row is drawn in both schemes.
import { test, expect, load, settle, type Page } from '../helpers/test';

const TREE = `
<void-tree id="tree" aria-label="Files" style="inline-size: 260px">
  <void-tree-item value="src" open>
    <void-tree-item-label>src</void-tree-item-label>
    <void-tree-item-meta>3</void-tree-item-meta>
    <void-tree-group>
      <void-tree-item value="src/app.ts"><void-tree-item-label>app.ts</void-tree-item-label></void-tree-item>
      <void-tree-item value="src/lib">
        <void-tree-item-label>lib</void-tree-item-label>
        <void-tree-group>
          <void-tree-item value="src/lib/deep.ts"><void-tree-item-label id="deep">deep-needle.ts</void-tree-item-label></void-tree-item>
        </void-tree-group>
      </void-tree-item>
      <void-tree-item value="src/long"><void-tree-item-label>a-file-name-long-enough-to-be-cut-off-at-the-end-of-the-row.ts</void-tree-item-label><void-tree-item-meta>+120 −4</void-tree-item-meta></void-tree-item>
    </void-tree-group>
  </void-tree-item>
  <void-tree-item value="off" disabled><void-tree-item-label>off</void-tree-item-label></void-tree-item>
  <void-tree-item value="readme"><void-tree-item-label>README.md</void-tree-item-label></void-tree-item>
</void-tree>`;

async function mount(page: Page, html = TREE): Promise<void> {
  await page.evaluate((markup) => {
    (document.querySelector('main') ?? document.body).innerHTML = markup;
  }, html);
  await settle(page);
}

const item = (page: Page, value: string) => page.locator(`void-tree-item[value="${value}"]`);
const focused = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('value') ?? null);

test.beforeEach(async ({ page }) => load(page, '/blank'));

test('exposes a tree of treeitems with groups, expanded state and names', async ({ page }) => {
  await mount(page);
  const tree = page.getByRole('tree', { name: 'Files' });
  await expect(tree).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'src 3', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(tree.getByRole('treeitem', { name: 'lib', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(tree.getByRole('treeitem', { name: 'README.md' })).not.toHaveAttribute('aria-expanded');
  await expect(tree.getByRole('treeitem', { name: 'off', exact: true })).toHaveAttribute('aria-disabled', 'true');
  await expect(item(page, 'src').locator('> void-tree-group')).toHaveAttribute('role', 'group');
  await expect(item(page, 'src/lib').locator('> void-tree-group')).toBeHidden(); // closed
  // The name of a branch is its own label and meta, not the text of everything nested in it.
  await expect(item(page, 'src')).toHaveAccessibleName('src 3');
  // A count that comes or goes later is in the name, or no longer.
  await item(page, 'src').evaluate((el) => el.querySelector(':scope > void-tree-item-meta')!.remove());
  await expect(item(page, 'src')).toHaveAccessibleName('src');
  await item(page, 'readme').evaluate((el) => el.insertAdjacentHTML('beforeend', '<void-tree-item-meta>new</void-tree-item-meta>'));
  await expect(item(page, 'readme')).toHaveAccessibleName('README.md new');
  await expect(page.locator('#deep')).toBeHidden();
});

test('one tab stop, and the arrow keys walk the visible items', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.textContent = 'before';
    document.querySelector('main')!.prepend(b);
    b.focus();
  });
  await page.keyboard.press('Tab');
  expect(await focused(page)).toBe('src');
  await expect(page.locator('void-tree-item[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  expect(await focused(page)).toBe('src/app.ts');
  await page.keyboard.press('ArrowDown');
  expect(await focused(page)).toBe('src/lib');
  await page.keyboard.press('ArrowDown'); // lib is closed: its child is skipped
  expect(await focused(page)).toBe('src/long');
  await page.keyboard.press('ArrowDown'); // the disabled item is skipped
  expect(await focused(page)).toBe('readme');
  await page.keyboard.press('Home');
  expect(await focused(page)).toBe('src');
  await page.keyboard.press('End');
  expect(await focused(page)).toBe('readme');
  await page.keyboard.press('ArrowUp');
  expect(await focused(page)).toBe('src/long');
  await expect(page.locator('void-tree-item[tabindex="0"]')).toHaveCount(1);
  await expect(item(page, 'src/long')).toHaveAttribute('tabindex', '0');
  // Shift+Tab leaves the tree from wherever focus is.
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.activeElement?.localName)).toBe('button');
});

test('ArrowRight opens and enters a branch, ArrowLeft closes it and goes to the parent', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    (window as any).__toggles = [];
    const lib = document.querySelector('void-tree-item[value="src/lib"]')!;
    for (const t of ['void-open', 'void-close']) lib.addEventListener(t, (e: any) => (window as any).__toggles.push(`${t}:${e.detail.reason}:${e.detail.value}`));
  });
  await item(page, 'src/lib').focus();
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'src/lib')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('treeitem', { name: 'deep-needle.ts' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  expect(await focused(page)).toBe('src/lib/deep.ts');
  await page.keyboard.press('ArrowLeft');
  expect(await focused(page)).toBe('src/lib');
  await page.keyboard.press('ArrowLeft');
  await expect(item(page, 'src/lib')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('treeitem', { name: 'deep-needle.ts' })).toBeHidden();
  await page.keyboard.press('ArrowLeft');
  expect(await focused(page)).toBe('src');
  expect(await page.evaluate(() => (window as any).__toggles)).toEqual(['void-open:keyboard:src/lib', 'void-close:keyboard:src/lib']);
});

test('in right-to-left text ArrowLeft opens and ArrowRight closes', async ({ page }) => {
  await mount(page, `<div dir="rtl">${TREE}</div>`);
  await item(page, 'src/lib').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(item(page, 'src/lib')).toHaveAttribute('open', '');
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'src/lib')).not.toHaveAttribute('open');
  // The chevron is on the right: the row starts at the inline end.
  const [row, label] = await item(page, 'readme').evaluate((el) => [el.getBoundingClientRect().right, el.querySelector('void-tree-item-label')!.getBoundingClientRect().right]);
  expect(label).toBeLessThan(row);
});

test('click and Enter select, firing void-select and void-change; the chevron only toggles', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    (window as any).__events = [];
    const tree = document.getElementById('tree')!;
    for (const t of ['void-select', 'void-change']) tree.addEventListener(t, (e: any) => (window as any).__events.push(`${t}:${e.detail.value}:${e.detail.item.localName}`));
  });
  await item(page, 'readme').locator('> void-tree-item-label').click();
  await expect(page.locator('#tree')).toHaveAttribute('value', 'readme');
  await expect(item(page, 'readme')).toHaveAttribute('selected', '');
  await expect(item(page, 'readme')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tree')).toHaveAttribute('value', 'src');
  await expect(item(page, 'readme')).toHaveAttribute('aria-selected', 'false');
  // The chevron is the item's own ::before, at the inline start of its row.
  const box = (await item(page, 'src/lib').boundingBox())!;
  const label = (await item(page, 'src/lib').locator('> void-tree-item-label').boundingBox())!;
  await page.mouse.click((box.x + label.x) / 2, label.y + label.height / 2);
  await expect(item(page, 'src/lib')).toHaveAttribute('open', '');
  await expect(page.locator('#tree')).toHaveAttribute('value', 'src');
  // The disabled item takes no selection.
  await item(page, 'off').locator('> void-tree-item-label').click({ force: true });
  await expect(page.locator('#tree')).toHaveAttribute('value', 'src');
  expect(await page.evaluate(() => (window as any).__events)).toEqual([
    'void-select:readme:void-tree-item',
    'void-change:readme:void-tree-item',
    'void-select:src:void-tree-item',
    'void-change:src:void-tree-item',
  ]);
});

test('selection="none": Enter and a click toggle branches and select nothing', async ({ page }) => {
  await mount(page, TREE.replace('aria-label="Files"', 'aria-label="Files" selection="none"'));
  await expect(item(page, 'readme')).not.toHaveAttribute('aria-selected');
  await item(page, 'src/lib').locator('> void-tree-item-label').click();
  await expect(item(page, 'src/lib')).toHaveAttribute('open', '');
  await page.keyboard.press('Enter');
  await expect(item(page, 'src/lib')).not.toHaveAttribute('open');
  expect(await page.locator('#tree').evaluate((el: any) => el.value)).toBe('');
});

test('a cancelled key does nothing, a rebound key works, type-ahead finds a label', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    document.getElementById('tree')!.addEventListener('keydown', (e) => { if (e.key === 'End') e.preventDefault(); }, { capture: true });
  });
  await item(page, 'src').focus();
  await page.keyboard.press('End');
  expect(await focused(page)).toBe('src');
  await page.locator('#tree').evaluate((el) => el.setAttribute('keys', '{"next":["j"]}'));
  await page.keyboard.press('ArrowDown');
  expect(await focused(page)).toBe('src');
  await page.keyboard.press('j');
  expect(await focused(page)).toBe('src/app.ts');
  await page.keyboard.press('r');
  expect(await focused(page)).toBe('readme');
});

test('a closed group is hidden until found, and finding text in it opens every branch above', async ({ page }) => {
  await mount(page, TREE.replace('<void-tree-item value="src" open>', '<void-tree-item value="src">'));
  const untilFound = await page.evaluate(() => 'onbeforematch' in HTMLElement.prototype);
  const group = item(page, 'src').locator('> void-tree-group');
  await expect(group).toBeHidden();
  if (!untilFound) {
    // Without hidden="until-found" the theme hides it from the item's open attribute alone.
    await expect(group).not.toHaveAttribute('hidden');
    return;
  }
  await expect(group).toHaveAttribute('hidden', 'until-found');
  await expect(item(page, 'src/lib').locator('> void-tree-group')).toHaveAttribute('hidden', 'until-found');
  await page.evaluate(() => {
    (window as any).__reasons = [];
    for (const v of ['src', 'src/lib']) document.querySelector(`void-tree-item[value="${v}"]`)!.addEventListener('void-open', (e: any) => (window as any).__reasons.push(`${v}:${e.detail.reason}`));
    location.hash = '#deep';
  });
  await expect(item(page, 'src')).toHaveAttribute('open', '');
  await expect(item(page, 'src/lib')).toHaveAttribute('open', '');
  await expect(page.locator('#deep')).toBeVisible();
  await expect(group).not.toHaveAttribute('hidden');
  expect((await page.evaluate(() => (window as any).__reasons)).sort()).toEqual(['src/lib:find', 'src:find']);
});

test('children added to an expandable item on void-open are wired', async ({ page }) => {
  await mount(page, `<void-tree aria-label="Remote"><void-tree-item value="r" expandable><void-tree-item-label>remote</void-tree-item-label></void-tree-item></void-tree>`);
  await expect(item(page, 'r')).toHaveAttribute('aria-expanded', 'false');
  await page.evaluate(() => {
    const r = document.querySelector('void-tree-item[value="r"]')!;
    r.addEventListener('void-open', () => r.insertAdjacentHTML('beforeend', '<void-tree-group><void-tree-item value="r/a"><void-tree-item-label>a.txt</void-tree-item-label></void-tree-item></void-tree-group>'));
  });
  await item(page, 'r').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('treeitem', { name: 'a.txt' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  expect(await focused(page)).toBe('r/a');
});

for (const scheme of ['dark', 'light'] as const) {
  test(`rows are drawn from the tokens in ${scheme}: height, selection bar, truncation`, async ({ page }) => {
    await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), scheme);
    await mount(page, TREE.replace('aria-label="Files"', 'aria-label="Files" value="readme"'));
    const m = await page.evaluate(() => {
      const q = (v: string) => document.querySelector(`void-tree-item[value="${v}"]`)!;
      const readme = q('readme');
      const after = getComputedStyle(readme, '::after');
      const plain = getComputedStyle(q('src/app.ts'), '::after');
      const long = q('src/long');
      const label = long.querySelector('void-tree-item-label')! as HTMLElement;
      const meta = long.querySelector('void-tree-item-meta')!.getBoundingClientRect();
      const tree = document.getElementById('tree')!.getBoundingClientRect();
      return {
        row: readme.querySelector('void-tree-item-label')!.getBoundingClientRect().height,
        bar: parseFloat(after.borderInlineStartWidth),
        selectedBg: after.backgroundColor,
        plainBg: plain.backgroundColor,
        truncated: label.scrollWidth > label.clientWidth && getComputedStyle(label).textOverflow === 'ellipsis',
        metaInside: meta.right <= tree.right + 0.5 && meta.width > 0,
      };
    });
    expect(m.row).toBeCloseTo(28, 0);
    expect(m.bar).toBeGreaterThanOrEqual(2);
    expect(m.selectedBg).not.toBe(m.plainBg);
    expect(m.truncated).toBe(true);
    expect(m.metaInside).toBe(true);
  });
}

test('a click in the indent beside an open branch\'s child does not close the branch', async ({ page }) => {
  await mount(page);
  const child = item(page, 'src/app.ts');
  const label = (await child.locator('> void-tree-item-label').boundingBox())!;
  const parent = (await item(page, 'src').boundingBox())!;
  // The strip between the parent's inline start and its group's guide line, level with the child's row.
  const hit = await page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y);
    return el?.localName === 'void-tree-item' ? el.getAttribute('value') : el?.localName;
  }, [parent.x + 2, label.y + label.height / 2] as const);
  expect(hit).toBe('src');
  await page.mouse.click(parent.x + 2, label.y + label.height / 2);
  await expect(item(page, 'src')).toHaveAttribute('open', '');
  await expect(child).toBeVisible();
  // A click on the parent's own chevron still closes it.
  const own = (await item(page, 'src').locator('> void-tree-item-label').boundingBox())!;
  await page.mouse.click((parent.x + own.x) / 2, own.y + own.height / 2);
  await expect(item(page, 'src')).not.toHaveAttribute('open', '');
});

test('under Slab a selected row draws label, meta and chevron in the selected ink, hovered or not', async ({ page }) => {
  await page.addStyleTag({ url: '/build/slab.css' });
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.setAttribute('data-void-skin', 'slab');
    document.documentElement.setAttribute('data-anim-speed', 'off'); // read end colours, not a transition
  });
  await mount(page, TREE.replace('aria-label="Files"', 'aria-label="Files" value="src"'));
  const read = () =>
    page.evaluate(() => {
      const src = document.querySelector('void-tree-item[value="src"]')!;
      const plain = document.querySelector('void-tree-item[value="readme"]')!;
      return {
        label: getComputedStyle(src.querySelector(':scope > void-tree-item-label')!).color,
        meta: getComputedStyle(src.querySelector(':scope > void-tree-item-meta')!).color,
        chevron: getComputedStyle(src, '::before').backgroundColor,
        surface: getComputedStyle(src, '::after').backgroundColor,
        plainSurface: getComputedStyle(plain, '::after').backgroundColor,
        plainLabel: getComputedStyle(plain.querySelector(':scope > void-tree-item-label')!).color,
      };
    });
  const rest = await read();
  expect(rest.meta).toBe(rest.label);
  expect(rest.chevron).toBe(rest.label);
  // Slab inverts the selected row: a filled surface and an ink unlike an unselected row's text.
  expect(rest.surface).not.toBe(rest.plainSurface);
  expect(rest.label).not.toBe(rest.plainLabel);
  await item(page, 'src').locator('> void-tree-item-label').hover();
  await settle(page);
  const hovered = await read();
  expect(hovered.surface).toBe(rest.surface);
  expect(hovered.label).toBe(rest.label);
  expect(hovered.meta).toBe(rest.meta);
});

// A second line: <void-tree-item-description>.
const TEAM = `
<void-tree id="tree" aria-label="Team" style="inline-size: 220px">
  <void-tree-item value="design" open>
    <void-tree-item-label>Design</void-tree-item-label>
    <void-tree-item-description>Brand, product and research for every team in the company</void-tree-item-description>
    <void-tree-item-meta>12</void-tree-item-meta>
    <void-tree-group>
      <void-tree-item value="ada"><void-tree-item-label>Ada with a name too long to fit on the one line it has</void-tree-item-label><void-tree-item-description>Lead</void-tree-item-description></void-tree-item>
      <void-tree-item value="one"><void-tree-item-label>One line</void-tree-item-label></void-tree-item>
    </void-tree-group>
  </void-tree-item>
  <void-tree-item value="off" disabled><void-tree-item-label>Off</void-tree-item-label><void-tree-item-description>Away</void-tree-item-description></void-tree-item>
</void-tree>`;

/** What is drawn for the item `value`: its parts' boxes and the box of its fill (::after), relative to the item. */
const rowOf = (page: Page, value: string) =>
  item(page, value).evaluate((el) => {
    const top = el.getBoundingClientRect().top;
    const part = (name: string) => {
      const p = el.querySelector(`:scope > void-tree-${name}`) as HTMLElement | null;
      if (!p) return null;
      const r = p.getBoundingClientRect();
      const cs = getComputedStyle(p);
      return { top: r.top - top, bottom: r.bottom - top, left: r.left, right: r.right, cut: p.scrollWidth > p.clientWidth && cs.textOverflow === 'ellipsis', size: parseFloat(cs.fontSize), color: cs.color };
    };
    const after = getComputedStyle(el, '::after');
    return { label: part('item-label')!, description: part('item-description'), meta: part('item-meta'), group: part('group'), fillTop: parseFloat(after.top), fill: parseFloat(after.height) };
  });

for (const dir of ['ltr', 'rtl'] as const) {
  test(`a description grows the row to two lines, each with its own ellipsis (${dir})`, async ({ page }) => {
    await mount(page, `<div dir="${dir}">${TEAM}</div>`);
    const design = await rowOf(page, 'design');
    const d = design.description!;
    expect(d.top).toBeCloseTo(design.label.bottom, 0);
    expect(d.size).toBeLessThan(design.label.size);
    expect(d.cut).toBe(true);
    expect(design.label.cut).toBe(false);
    if (dir === 'ltr') expect(d.right).toBeLessThanOrEqual(design.meta!.left + 0.5);
    else expect(d.left).toBeGreaterThanOrEqual(design.meta!.right - 0.5);
    // The fill, the meta and the parts that take the click cover the same two-line row, and the group starts under it.
    expect(design.fillTop).toBeCloseTo(0, 0);
    expect(design.fill).toBeCloseTo(d.bottom, 0);
    expect(design.fill).toBeGreaterThan(36);
    expect(design.meta!.bottom).toBeCloseTo(d.bottom, 0);
    expect(design.group!.top).toBeCloseTo(d.bottom, 0);
    const ada = await rowOf(page, 'ada');
    expect(ada.label.cut).toBe(true);
    expect(ada.description!.cut).toBe(false);
    // A one-line item nested in a two-line one keeps the one-line row.
    const one = await rowOf(page, 'one');
    expect(one.label.bottom - one.label.top).toBeCloseTo(28, 0);
    expect(one.fill).toBeCloseTo(28, 0);
  });
}

test('a one-line tree is laid out as before beside a two-line item', async ({ page }) => {
  await mount(page);
  const before = await Promise.all(['src', 'src/app.ts', 'src/long'].map((v) => rowOf(page, v)));
  await item(page, 'readme').evaluate((el) => el.insertAdjacentHTML('beforeend', '<void-tree-item-description>Second line</void-tree-item-description>'));
  await settle(page);
  expect((await rowOf(page, 'readme')).fill).toBeGreaterThan(36);
  expect(await Promise.all(['src', 'src/app.ts', 'src/long'].map((v) => rowOf(page, v)))).toEqual(before);
});

test('--void-tree-item-height is the least height of a two-line row', async ({ page }) => {
  await mount(page, TEAM.replace('inline-size: 220px', 'inline-size: 220px; --void-tree-item-height: 64px'));
  const ada = await rowOf(page, 'ada');
  expect(ada.fill).toBeCloseTo(64, 0);
  expect(ada.description!.top).toBeCloseTo(32, 0);
  expect((await rowOf(page, 'one')).fill).toBeCloseTo(64, 0);
});

test('a description describes the item; a click on it selects, and one level with it on the chevron toggles', async ({ page }) => {
  await mount(page, TEAM);
  const design = page.getByRole('treeitem', { name: 'Design 12', exact: true });
  await expect(design).toHaveAccessibleDescription('Brand, product and research for every team in the company');
  const line = design.locator('> void-tree-item-description');
  await line.click();
  await expect(page.locator('#tree')).toHaveAttribute('value', 'design');
  await expect(design).toHaveAttribute('open', '');
  // The chevron's column beside the second line belongs to the row as well.
  const box = (await design.boundingBox())!;
  const second = (await line.boundingBox())!;
  await page.mouse.click((box.x + second.x) / 2, second.y + second.height / 2);
  await expect(design).not.toHaveAttribute('open');
  await item(page, 'off').locator('> void-tree-item-description').click({ force: true });
  await expect(page.locator('#tree')).toHaveAttribute('value', 'design');
});

test('the description is in the secondary ink, and in the selected ink on a selected row under Slab', async ({ page }) => {
  await page.addStyleTag({ url: '/build/slab.css' });
  await page.evaluate(() => document.documentElement.setAttribute('data-anim-speed', 'off'));
  await mount(page, TEAM);
  const secondary = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--void-color-text-secondary)';
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  expect((await rowOf(page, 'ada')).description!.color).toBe(secondary);
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.setAttribute('data-void-skin', 'slab');
    document.getElementById('tree')!.setAttribute('value', 'ada');
  });
  await settle(page);
  const ada = await rowOf(page, 'ada');
  expect(ada.description!.color).toBe(ada.label.color);
  expect(ada.description!.color).not.toBe((await rowOf(page, 'design')).description!.color);
});
