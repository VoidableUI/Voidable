// SPDX-License-Identifier: MIT
//
// `@voidable/mermaid`: diagrams drawn by the real Mermaid, and the guarantees about untrusted source.
import { test, expect, type Page } from '../helpers/test';

const flow = '#flow';

async function open(page: Page, theme = 'dark'): Promise<void> {
  await page.goto(`/mermaid?theme=${theme}`);
  await expect(page.locator(`${flow}[state="rendered"]`)).toHaveCount(1);
  await expect(page.locator('#seq[state="rendered"]')).toHaveCount(1);
}

/** Adds a diagram with this source and waits until it is drawn or refused; returns its state. */
async function draw(page: Page, source: string): Promise<string | null> {
  const id = await page.evaluate((text) => {
    const el = document.createElement('void-mermaid');
    el.id = `x${document.querySelectorAll('#extra > *').length}`;
    const pre = document.createElement('pre');
    pre.textContent = text;
    el.append(pre);
    document.getElementById('extra')!.append(el);
    return el.id;
  }, source);
  const el = page.locator(`#${id}`);
  await expect(el).toHaveAttribute('state', /rendered|error/);
  return el.getAttribute('state');
}

test('draws diagrams with readable text, and toggles to the source', async ({ page }) => {
  await open(page);
  const diagram = page.getByRole('region', { name: 'Login flow' });
  await expect(diagram.locator('svg')).toBeVisible();
  await expect(diagram).toContainText('Signed in?');
  await expect(page.locator(`${flow} pre`)).toBeHidden();
  const source = page.locator(`${flow}`).getByRole('button', { name: 'Source' });
  await source.press('Enter');
  await expect(source).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`${flow} pre`)).toBeVisible();
  await expect(diagram).toBeHidden();
  await source.press('Space');
  await expect(diagram.locator('svg')).toBeVisible();
});

test('follows the theme of any ancestor', async ({ page }) => {
  await open(page);
  const fill = () => page.locator(`${flow} svg .node rect`).first().evaluate((el) => getComputedStyle(el).fill);
  const dark = await fill();
  await page.evaluate(() => document.querySelector('main')!.setAttribute('data-theme', 'light'));
  await expect.poll(fill).not.toBe(dark);
});

test('source that could load something is refused and nothing is requested', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('example.test')) external.push(r.url());
  });
  await open(page);
  for (const source of [
    'flowchart LR; A-->B; style A fill:u\\72l(https://example.test/a)',
    'flowchart LR\n  A@{ img: "https://example.test/b.png" }',
    '---\nconfig:\n  themeCSS: ".node{background:url(https://example.test/c)}"\n---\nflowchart LR\n  A-->B',
    'sequenceDiagram\n  participant A\n  links A: {"x": "https://example.test/d"}\n  A->>A: ![i](https://example.test/e)',
  ]) {
    expect(await draw(page, source), source).toBe('error');
  }
  expect(external).toEqual([]);
});

test('a diagram cannot turn on HTML labels, scripts or links', async ({ page }) => {
  await open(page);
  for (const source of [
    '%%{init: {"htmlLabels": true, "securityLevel": "loose"}}%%\nflowchart LR\n  A["<b onclick=alert(1)>x</b>"] --> B\n  click B "https://example.test/"',
    '%%{init: {"flowchart": {"htmlLabels": true}}}%%\nflowchart LR\n  A-->B',
  ]) {
    expect(await draw(page, source), source).toBe('rendered');
  }
  const unsafe = await page.locator('#extra svg').evaluateAll((svgs) =>
    svgs.flatMap((svg) =>
      Array.from(svg.querySelectorAll('*'))
        .filter(
          (n) =>
            ['foreignObject', 'script', 'image'].includes(n.localName) ||
            Array.from(n.attributes).some((a) => a.name.startsWith('on') || (a.localName === 'href' && !a.value.startsWith('#'))),
        )
        .map((n) => n.outerHTML),
    ),
  );
  expect(unsafe).toEqual([]);
});

test('a parse error shows the source and leaves nothing on <body>', async ({ page }) => {
  await open(page);
  const before = await page.evaluate(() => document.body.children.length);
  expect(await draw(page, 'flowchart LR\n  A -->')).toBe('error');
  await expect(page.locator('#x0 pre')).toBeVisible();
  await expect(page.locator('#x0').getByRole('status')).toHaveText('Could not render this diagram.');
  expect(await page.evaluate(() => document.body.children.length)).toBe(before);
});

test('has no axe violations in either scheme', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await open(page, theme);
    await page.addScriptTag({ url: '/build/axe.js' });
    const violations = await page.evaluate(async () => {
      const result = await (window as any).axe.run(document.querySelector('main'));
      return result.violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' ')}`);
    });
    expect(violations).toEqual([]);
  }
});
