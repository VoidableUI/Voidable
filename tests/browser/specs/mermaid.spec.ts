// SPDX-License-Identifier: MIT
//
// `@voidable/mermaid`: diagrams drawn by the real Mermaid, and the guarantees about untrusted source.
import { test, expect, type Page } from '../helpers/test';
import { addAxe } from '../helpers/axe';
import { loadFonts } from '../helpers/pixels';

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
  // Every character of the source as it is written: `-->` is three.
  await expect(page.locator(`${flow} pre`)).toHaveCSS('font-variant-ligatures', 'none');
  await expect(diagram).toBeHidden();
  await source.press('Space');
  await expect(diagram.locator('svg')).toBeVisible();
});

test('a label is measured with the ligatures it is drawn with, and the diagram follows the setting of the page', async ({ page }) => {
  await open(page);
  await loadFonts(page, 'Inter');
  // Mermaid measures in <body>, which the application styles when it leaves the theme's base out.
  await page.addStyleTag({ content: 'body { font-variant-ligatures: normal; }' });
  // Inter draws the x between numbers as a multiplication sign, of another width. The box behind this label fits it.
  await draw(page, 'flowchart LR\n  A -->|10x10x10x10x10| B');
  const label = page.locator('#extra .edgeLabel').first();
  /** The width of the label, and the room beside it in its box. */
  const sizes = () =>
    label.evaluate((el) => {
      const text = el.querySelector('text')!.getBoundingClientRect().width;
      return { text, room: el.querySelector('rect')!.getBoundingClientRect().width - text };
    });
  await expect(label.locator('text')).toHaveCSS('font-variant-ligatures', 'none');
  const off = await sizes();
  await page.evaluate(() => document.documentElement.setAttribute('data-void-ligatures', 'on'));
  await expect(label.locator('text')).toHaveCSS('font-variant-ligatures', 'normal');
  await expect.poll(async () => Math.abs((await sizes()).room - off.room)).toBeLessThan(1.5);
  expect(Math.abs((await sizes()).text - off.text)).toBeGreaterThan(4);
  expect(off.room).toBeLessThan(6);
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

test.describe('sanitizeSvg()', () => {
  /** Sanitizes `svg` in the page and returns the result parsed into a detached <div>'s markup, as JSON facts. */
  async function sanitize(page: Page, svg: string): Promise<string> {
    await page.goto('/mermaid');
    await page.addScriptTag({ url: '/build/mermaid-sanitize.js' });
    return page.evaluate((input) => (window as any).voidSanitizeSvg(input) as string, svg);
  }
  const query = (page: Page, html: string, fn: string) =>
    page.evaluate(
      ([markup, body]) => {
        const host = document.createElement('div');
        host.innerHTML = markup;
        return new Function('host', body)(host);
      },
      [html, fn],
    );

  test('keeps an ordinary diagram and references inside it', async ({ page }) => {
    const out = await sanitize(
      page,
      '<svg xmlns="http://www.w3.org/2000/svg"><defs><marker id="m"><path d="M0 0"/></marker></defs><g><rect fill="#fff" marker-end="url(#m)"/><text>A</text><use href="#m"/></g></svg>',
    );
    expect(await query(page, out, "return [host.querySelector('rect').getAttribute('marker-end'), host.querySelector('use').getAttribute('href'), host.querySelector('text').textContent]")).toEqual([
      'url(#m)',
      '#m',
      'A',
    ]);
  });

  test('removes scripts, foreignObject, images and event handlers', async ({ page }) => {
    const out = await sanitize(
      page,
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><foreignObject><div>x</div></foreignObject><image href="https://example.test/a.png"/><filter><feImage href="https://example.test/b.png"/></filter><rect id="r" onclick="alert(1)" onload="alert(1)"/></svg>',
    );
    expect(
      await query(page, out, "return [host.querySelectorAll('script, foreignObject, image, feImage').length, host.querySelector('#r').getAttributeNames().filter((n) => n.startsWith('on'))]"),
    ).toEqual([0, []]);
  });

  test('drops links that leave the SVG', async ({ page }) => {
    const out = await sanitize(
      page,
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><a href="https://example.test"><text>t</text></a><a xlink:href="javascript:alert(1)"><text>u</text></a><use href="https://example.test/s.svg#a"/></svg>',
    );
    expect(
      await query(page, out, "return [...host.querySelectorAll('a, use')].flatMap((el) => [...el.attributes].filter((a) => a.localName === 'href').map((a) => a.value))"),
    ).toEqual([]);
  });

  test('drops presentation attributes that load through url() or image-set(), escaped or not', async ({ page }) => {
    const out = await sanitize(
      page,
      '<svg xmlns="http://www.w3.org/2000/svg"><rect id="a" fill="url(https://example.test/a)"/><rect id="b" filter="image-set(&quot;https://example.test/b.png&quot; 1x)"/><rect id="c" fill="u\\rl(https://example.test/c)"/><rect id="d" mask="IMAGE-SET(&quot;x.png&quot; 1x)"/><rect id="e" fill="url(#ok)"/></svg>',
    );
    expect(
      await query(page, out, "return ['a', 'b', 'c', 'd', 'e'].map((id) => host.querySelector('#' + id).getAttributeNames().filter((n) => n !== 'id').join())"),
    ).toEqual(['', '', '', '', 'fill']);
  });

  test('makes inline style and <style> inert', async ({ page }) => {
    const out = await sanitize(
      page,
      '<svg xmlns="http://www.w3.org/2000/svg"><style>@import "https://example.test/a.css"; .n{background:u\\72l(https://example.test/b)} .m{fill:url(#ok)}</style><rect style="fill:url(https://example.test/c); background:image-set(\'d.png\' 1x)"/></svg>',
    );
    const [css, style] = (await query(page, out, "return [host.querySelector('style').textContent, host.querySelector('rect').getAttribute('style')]")) as string[];
    expect(css).not.toMatch(/@import|url\(https|\\/i);
    expect(css).toContain('url(#ok)');
    expect(style).not.toMatch(/url\(|image-set\(/i);
  });
});

test.describe('on a page that enforces Trusted Types', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/mermaid', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': "require-trusted-types-for 'script'" } });
    });
  });

  test('draws when the default policy lets the stylesheet of Mermaid through, the only string written', async ({ page }) => {
    await page.addInitScript(() => {
      (window as any).__refused = [];
      (window as any).trustedTypes?.createPolicy('default', {
        createHTML: (html: string) => {
          // Mermaid writes the rules of a diagram into its <style> as a string.
          if (/^#void-mermaid-svg-[\w-]+\{[^<]*$/.test(html)) return html;
          (window as any).__refused.push(html);
          return null;
        },
      });
    });
    await page.goto('/mermaid');
    await expect(page.locator(`${flow}[state="rendered"]`)).toHaveCount(1);
    await expect(page.locator('#seq[state="rendered"]')).toHaveCount(1);
    await expect(page.locator(`${flow} [data-void-mermaid="diagram"] > svg`)).toBeVisible();
    expect(await page.evaluate(() => (window as any).__refused)).toEqual([]);
  });

  test('shows the source when there is no such policy', async ({ page, allowPageErrors }) => {
    allowPageErrors.value = true; // The browser logs what it refused.
    await page.goto('/mermaid');
    test.skip(!(await page.evaluate(() => 'trustedTypes' in window)), 'no Trusted Types in this browser');
    await expect(page.locator(`${flow}[state="error"]`)).toHaveCount(1);
    await expect(page.locator(`${flow} pre`)).toBeVisible();
  });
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
    await addAxe(page);
    const violations = await page.evaluate(async () => {
      const result = await (window as any).axe.run(document.querySelector('main'));
      return result.violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' ')}`);
    });
    expect(violations).toEqual([]);
  }
});

// Touch targets: on a coarse pointer each control's hit area grows past its drawn box (to 44px across, and
// along the row only to half the gap between the two), as in specs/touch-targets.spec.ts.
const coarse = test.extend({
  context: async ({ browser, browserName, playwright, baseURL }, use) => {
    const options = { baseURL, hasTouch: true, viewport: { width: 1000, height: 800 }, ...(browserName === 'firefox' ? {} : { isMobile: true }) };
    if (browserName === 'firefox') {
      const own = await playwright.firefox.launch({ firefoxUserPrefs: { 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 1 } });
      const context = await own.newContext(options);
      await use(context);
      await context.close();
      await own.close();
      return;
    }
    const context = await browser.newContext(options);
    await use(context);
    await context.close();
  },
});

coarse.describe('coarse pointer', () => {
  const controls: Array<[string, string, Array<'top' | 'bottom' | 'left' | 'right'>]> = [
    ['source button', `${flow} void-mermaid-source-trigger > button`, ['bottom', 'top']], // wider than 44px: it grows only in height
    ['copy button', `${flow} void-mermaid-copy > button`, ['bottom', 'top', 'left']],
  ];
  for (const [name, selector, sides] of controls) {
    for (const side of sides) {
      coarse(`${name}: a tap 2px outside its ${side} edge reaches it`, async ({ page }) => {
        await open(page);
        expect(await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)).toBe(true);
        // Drawn as for a mouse, so that the area lies outside the box.
        await page.evaluate(() => document.documentElement.style.setProperty('--void-touch-height', '0px'));
        const r = await page.locator(selector).boundingBox();
        expect(r).not.toBeNull();
        const point =
          side === 'bottom' ? { x: r!.x + r!.width / 2, y: r!.y + r!.height + 2 }
          : side === 'top' ? { x: r!.x + r!.width / 2, y: r!.y - 2 }
          : side === 'right' ? { x: r!.x + r!.width + 2, y: r!.y + r!.height / 2 }
          : { x: r!.x - 2, y: r!.y + r!.height / 2 };
        const hit = await page.evaluate(
          ([sel, x, y]) => {
            const target = document.querySelector(sel as string)!;
            const at = document.elementFromPoint(x as number, y as number);
            return !!at && (at === target || target.contains(at));
          },
          [selector, point.x, point.y] as const,
        );
        expect(hit, `${name}: ${side}`).toBe(true);
      });
    }
  }
});
