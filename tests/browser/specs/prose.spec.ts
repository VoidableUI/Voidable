// SPDX-License-Identifier: MIT
//
// Real-browser checks for <void-prose> (#147):
// default measure cap + width="full", compact scale/rhythm, preserve mode,
// wrapped pre matching container tokens, task-list checkboxes (disabled or interactive),
// responsive images, and strict isolation from nested Voidable components.
import { test, expect, load, settle, type Page } from '../helpers/test';

async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate((markup) => {
    const main = document.querySelector('main') ?? document.body;
    main.innerHTML = markup;
  }, html);
  await settle(page);
}

test.beforeEach(async ({ page }) => load(page, '/blank'));

test('void-prose caps measure at --void-measure by default and fills with width="full"', async ({ page }) => {
  await mount(page, `
    <div style="width: 800px;">
      <void-prose id="capped"><p>Default measure prose block inside a wider parent column.</p></void-prose>
      <void-prose id="wide" width="full"><p>Full-width prose block opts out of the default measure cap.</p></void-prose>
    </div>
  `);

  const capped = await page.locator('#capped').boundingBox();
  const wide = await page.locator('#wide').boundingBox();
  expect(capped && wide).toBeTruthy();
  expect(capped!.width).toBeLessThan(600);
  expect(capped!.width).toBeGreaterThan(500);
  expect(wide!.width).toBeGreaterThan(790);
});

test('void-prose compact scales down headings and tightens vertical spacing', async ({ page }) => {
  await mount(page, `
    <void-prose id="normal">
      <h1>Heading</h1>
      <p>Paragraph</p>
    </void-prose>
    <void-prose id="compact" compact>
      <h1>Heading</h1>
      <p>Paragraph</p>
    </void-prose>
  `);

  const metrics = await page.evaluate(() => {
    const read = (sel: string) => {
      const h1 = document.querySelector(`${sel} h1`)!;
      const p = document.querySelector(`${sel} p`)!;
      return {
        h1Size: parseFloat(getComputedStyle(h1).fontSize),
        gap: parseFloat(getComputedStyle(p).marginTop),
      };
    };
    return { normal: read('#normal'), compact: read('#compact') };
  });

  expect(metrics.compact.h1Size).toBeLessThan(metrics.normal.h1Size);
  expect(metrics.compact.gap).toBeLessThan(metrics.normal.gap);
});

test('void-prose preserve keeps newlines in the body font and wraps long URLs without overflow', async ({ page }) => {
  await mount(page, `
    <div style="width: 240px;">
      <void-prose id="pres" preserve>Line 1
Line 2
https://example.invalid/extremely/long/unbroken/path/without/any/spaces/at/all</void-prose>
    </div>
  `);

  const info = await page.evaluate(() => {
    const el = document.getElementById('pres')!;
    const cs = getComputedStyle(el);
    const bodyFamily = getComputedStyle(document.body).fontFamily;
    return {
      whiteSpace: cs.whiteSpace,
      fontFamily: cs.fontFamily,
      bodyFamily,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    };
  });

  expect(info.whiteSpace).toBe('pre-wrap');
  expect(info.fontFamily).toBe(info.bodyFamily);
  expect(info.scrollWidth).toBeLessThanOrEqual(info.clientWidth + 1);
});

test('void-prose wraps pre lines, matches container tokens, and strips bullets from task lists', async ({ page }) => {
  await mount(page, `
    <div style="width: 260px;">
      <void-prose id="prose">
        <pre id="block"><code>const veryLongConfigurationIdentifierNameThatWouldNormallyOverflowAContainer = "value";</code></pre>
        <ul id="tasks-disabled">
          <li><input type="checkbox" checked disabled /> Done</li>
        </ul>
        <ul id="tasks-interactive">
          <li><input type="checkbox" /> Todo</li>
        </ul>
      </void-prose>
      <void-code id="ref-code"><pre><code>sample</code></pre></void-code>
    </div>
  `);

  const res = await page.evaluate(() => {
    const pre = document.getElementById('block')!;
    const preStyle = getComputedStyle(pre);
    const codeRefStyle = getComputedStyle(document.getElementById('ref-code')!);
    const ulDisabled = getComputedStyle(document.getElementById('tasks-disabled')!);
    const ulInteractive = getComputedStyle(document.getElementById('tasks-interactive')!);
    return {
      preWhiteSpace: preStyle.whiteSpace,
      preOverflowX: pre.scrollWidth <= pre.clientWidth + 1,
      preBg: preStyle.backgroundColor,
      codeRefBg: codeRefStyle.backgroundColor,
      disabledListStyle: ulDisabled.listStyleType,
      interactiveListStyle: ulInteractive.listStyleType,
    };
  });

  expect(res.preWhiteSpace).toBe('pre-wrap');
  expect(res.preOverflowX).toBe(true);
  expect(res.preBg).toBe(res.codeRefBg);
  expect(res.disabledListStyle).toBe('none');
  expect(res.interactiveListStyle).toBe('none');
});

test('void-prose does not leak styles into nested Voidable components', async ({ page }) => {
  await mount(page, `
    <void-prose id="wrap">
      <void-card id="card">
        <void-card-header><void-card-title><a id="card-link" href="/docs">Destination</a></void-card-title></void-card-header>
        <void-card-body><p id="card-p">Body text</p></void-card-body>
      </void-card>
      <void-code id="vc"><pre id="vc-pre"><code>line one with no wrapping unless wrap attribute is set</code></pre></void-code>
      <void-button id="btn"><a id="btn-link" href="/go">Action</a></void-button>
      <void-checkbox id="cb">Accept</void-checkbox>
    </void-prose>
    <void-code id="outside-vc"><pre id="outside-pre"><code>line one with no wrapping unless wrap attribute is set</code></pre></void-code>
    <void-button id="outside-btn"><a id="outside-btn-link" href="/go">Action</a></void-button>
  `);

  const isolation = await page.evaluate(() => ({
    cardMarginTop: getComputedStyle(document.getElementById('card')!).marginTop,
    btnLinkDeco: getComputedStyle(document.getElementById('btn-link')!).textDecorationLine,
    outsideBtnLinkDeco: getComputedStyle(document.getElementById('outside-btn-link')!).textDecorationLine,
    cardLinkDeco: getComputedStyle(document.getElementById('card-link')!).textDecorationLine,
    vcPreWhiteSpace: getComputedStyle(document.getElementById('vc-pre')!).whiteSpace,
    outsidePreWhiteSpace: getComputedStyle(document.getElementById('outside-pre')!).whiteSpace,
    cbInputMarginEnd: getComputedStyle(document.querySelector('#cb input[type="checkbox"]')!).marginInlineEnd,
  }));

  expect(isolation.cardMarginTop).toBe('0px');
  expect(isolation.btnLinkDeco).toBe(isolation.outsideBtnLinkDeco);
  expect(isolation.cardLinkDeco).toBe('none');
  expect(isolation.vcPreWhiteSpace).toBe(isolation.outsidePreWhiteSpace);
  expect(isolation.cbInputMarginEnd).toBe('0px');
});

test('void-prose constrains images within narrow containers', async ({ page }) => {
  await mount(page, `
    <div style="width: 240px;">
      <void-prose>
        <img id="img" width="600" height="200" alt="Wide sample"
          src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='200'%3E%3Crect width='600' height='200' fill='%23888'/%3E%3C/svg%3E" />
      </void-prose>
    </div>
  `);

  const imgBox = await page.locator('#img').boundingBox();
  expect(imgBox).toBeTruthy();
  expect(imgBox!.width).toBeLessThanOrEqual(240);
});

test('void-prose closes the box of inline code on every line it wraps onto', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mount(page, `
    <void-prose>
      <p>Start the server with <code id="wrapped">server start --port 8080 --host localhost --log-level debug --watch</code> and open the page.</p>
      <p>Run <code id="single">build</code> first.</p>
      <p>Run <code id="sliced" style="-webkit-box-decoration-break: slice; box-decoration-break: slice">build</code> first.</p>
      <pre><code id="block">server start --port 8080</code></pre>
    </void-prose>
  `);

  const result = await page.evaluate(() => {
    // The distance from the text to the edge of the box, at both ends of each line.
    const wrapped = document.getElementById('wrapped')!;
    const text = wrapped.firstChild as Text;
    const chars = [...text.data].flatMap((char, i) => {
      if (char === ' ') return [];
      const range = document.createRange();
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      return [range.getBoundingClientRect()];
    });
    const lines = [...wrapped.getClientRects()].map((box) => {
      const inside = chars.filter((c) => (c.top + c.bottom) / 2 > box.top && (c.top + c.bottom) / 2 < box.bottom);
      return {
        start: Math.min(...inside.map((c) => c.left)) - box.left,
        end: box.right - Math.max(...inside.map((c) => c.right)),
      };
    });
    const cs = getComputedStyle(wrapped);

    // Code on one line has the same box as when it is not cloned.
    const box = (id: string) => [...document.getElementById(id)!.getClientRects()].map((r) => [r.left, r.width, r.height]);

    const block = getComputedStyle(document.getElementById('block')!);
    return {
      lines,
      inset: parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth),
      single: box('single'),
      sliced: box('sliced'),
      block: block.getPropertyValue('box-decoration-break') || block.getPropertyValue('-webkit-box-decoration-break'),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

  expect(result.lines.length).toBeGreaterThan(1);
  expect(result.inset).toBeGreaterThan(1);
  // A cut end measures 0. WebKit rounds the box of a character to whole pixels, hence the 1.
  for (const line of result.lines) {
    expect(line.start).toBeGreaterThan(result.inset - 1);
    expect(line.end).toBeGreaterThan(result.inset - 1);
  }
  expect(result.single).toHaveLength(1);
  expect(result.single).toEqual(result.sliced);
  expect(result.block).toBe('slice');
  expect(result.overflow).toBeLessThanOrEqual(0);
});
