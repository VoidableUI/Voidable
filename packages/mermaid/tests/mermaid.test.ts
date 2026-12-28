// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const renderDiagram = vi.hoisted(() => vi.fn<(source: string, options: unknown) => Promise<DocumentFragment>>());
vi.mock('../src/render.js', () => ({ renderDiagram }));

import { registerMermaidMessages, type VoidMermaid } from '../src/index.js';
import { refusalReason } from '../src/limits.js';
import { inertCss } from '../src/sanitize.js';

/** What renderDiagram() resolves to: the SVG as nodes. */
const drawn = (svg: string): DocumentFragment => document.createRange().createContextualFragment(svg);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function mount(inner = '<pre><code>graph TD; A--&gt;B</code></pre>', attrs = ''): Promise<VoidMermaid> {
  document.body.innerHTML = `<void-mermaid ${attrs}>${inner}</void-mermaid>`;
  await settle();
  return document.querySelector('void-mermaid')!;
}

const controls = `
  <void-mermaid-source-trigger><button>Source</button></void-mermaid-source-trigger>
  <void-mermaid-copy><button></button></void-mermaid-copy>
  <pre><code>graph TD; A--&gt;B</code></pre>`;

const diagramOf = (el: Element) => el.querySelector<HTMLElement>('[data-void-mermaid="diagram"]')!;
const problemOf = (el: Element) => el.querySelector<HTMLElement>('[data-void-mermaid="problem"]')!;

beforeEach(() => {
  renderDiagram.mockReset();
  renderDiagram.mockImplementation(async () => drawn('<svg><text>A</text></svg>'));
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('drawing', () => {
  it('draws the source and hides the <pre> without moving it', async () => {
    document.body.innerHTML = '<void-mermaid><pre><code>graph TD; A--&gt;B\n</code></pre></void-mermaid>';
    const el = document.querySelector('void-mermaid')!;
    const pre = el.querySelector('pre')!;
    const rendered = vi.fn();
    el.addEventListener('void-render', (e) => rendered((e as CustomEvent).detail));
    await settle();
    expect(el.getAttribute('state')).toBe('rendered');
    expect(el.value).toBe('graph TD; A-->B');
    expect(rendered).toHaveBeenCalledExactlyOnceWith({ value: 'graph TD; A-->B' });
    expect(pre.parentElement).toBe(el);
    expect(pre.hidden).toBe(true);
    expect(diagramOf(el).hidden).toBe(false);
    expect(diagramOf(el).getAttribute('role')).toBe('region');
    expect(diagramOf(el).getAttribute('aria-label')).toBe('Diagram');
  });

  it('names the group and the diagram from aria-label', async () => {
    const el = await mount(undefined, 'aria-label="Login flow"');
    expect(el.getAttribute('role')).toBe('group');
    expect(diagramOf(el).getAttribute('aria-label')).toBe('Login flow');
  });

  it('draws again when the source changes, once', async () => {
    const el = await mount();
    el.querySelector('code')!.textContent = 'graph TD; B-->C';
    await settle();
    expect(renderDiagram).toHaveBeenCalledTimes(2);
    expect(renderDiagram.mock.calls[1]![0]).toBe('graph TD; B-->C');
  });

  it('does not draw again for a change that alters nothing it draws with', async () => {
    await mount();
    document.body.classList.add('x');
    await settle();
    expect(renderDiagram).toHaveBeenCalledTimes(1);
  });

  it('keeps only the latest result when renders overlap', async () => {
    let finish!: (svg: DocumentFragment) => void;
    renderDiagram.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const el = await mount();
    expect(el.getAttribute('state')).toBe('loading');
    expect(el.querySelector('pre')!.hidden).toBe(false);
    el.querySelector('code')!.textContent = 'graph TD; new';
    await settle();
    finish(drawn('<svg><text>old</text></svg>'));
    await settle();
    expect(diagramOf(el).textContent).toBe('A');
  });

  it('passes the limits on', async () => {
    await mount(undefined, 'max-chars="500" max-edges="7"');
    expect(renderDiagram.mock.calls[0]![1]).toMatchObject({ maxChars: 500, maxEdges: 7 });
  });
});

describe('failures show the source', () => {
  it.each([
    ['too-large', 'max-chars="5"', 'graph TD; A--&gt;B', 'Diagram is too large to render.'],
    ['unsafe', '', 'graph TD; A--&gt;B\n![x](https://e.example/x)', 'Diagrams that load images or external styles are not rendered.'],
  ])('%s', async (reason, attrs, source, message) => {
    const errors = vi.fn();
    document.body.addEventListener('void-error', errors, { once: true });
    const el = await mount(`<pre><code>${source}</code></pre>`, attrs);
    expect(el.getAttribute('state')).toBe('error');
    expect((errors.mock.calls[0]![0] as CustomEvent).detail.reason).toBe(reason);
    expect(problemOf(el).textContent).toBe(message);
    expect(problemOf(el).hidden).toBe(false);
    expect(el.querySelector('pre')!.hidden).toBe(false);
    expect(renderDiagram).not.toHaveBeenCalled();
  });

  it('reports a parse error once, and recovers when the source is fixed', async () => {
    renderDiagram.mockRejectedValueOnce(new Error('parse'));
    const errors = vi.fn();
    document.body.addEventListener('void-error', errors);
    const el = await mount();
    document.body.classList.add('y');
    await settle();
    expect(errors).toHaveBeenCalledTimes(1);
    expect(el.getAttribute('state')).toBe('error');
    el.querySelector('code')!.textContent = 'graph TD; fixed';
    await settle();
    expect(el.getAttribute('state')).toBe('rendered');
    expect(problemOf(el).hidden).toBe(true);
    document.body.removeEventListener('void-error', errors);
  });

  it('uses registered messages for the element locale', async () => {
    registerMermaidMessages('de', { unsafe: 'Nicht gezeichnet.' });
    const el = await mount('<pre><code>@import x</code></pre>', 'lang="de-AT"');
    expect(problemOf(el).textContent).toBe('Nicht gezeichnet.');
  });
});

describe('controls', () => {
  it('switches between diagram and source', async () => {
    const el = await mount(controls);
    const button = el.querySelector<HTMLButtonElement>('void-mermaid-source-trigger button')!;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    button.click();
    await settle();
    expect(el.hasAttribute('show-source')).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('pre')!.hidden).toBe(false);
    expect(diagramOf(el).hidden).toBe(true);
  });

  it('disables the source button while there is no diagram', async () => {
    const el = await mount(controls.replace('graph TD; A--&gt;B', '@import'));
    const button = el.querySelector<HTMLButtonElement>('void-mermaid-source-trigger button')!;
    expect(button.getAttribute('aria-disabled')).toBe('true');
    button.click();
    await settle();
    expect(el.hasAttribute('show-source')).toBe(false);
  });

  it('copies the source, names an empty button and announces it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const el = await mount(controls);
    const copied = vi.fn();
    el.addEventListener('void-copy', (e) => copied((e as CustomEvent).detail));
    const button = el.querySelector<HTMLButtonElement>('void-mermaid-copy button')!;
    expect(button.getAttribute('aria-label')).toBe('Copy code');
    button.click();
    await settle();
    expect(writeText).toHaveBeenCalledWith('graph TD; A-->B');
    expect(copied).toHaveBeenCalledWith({ value: 'graph TD; A-->B' });
    expect(el.querySelector('void-mermaid-copy')!.hasAttribute('copied')).toBe(true);
    expect(el.querySelector('[data-void-mermaid="live"]')!.textContent).toBe('Copied');
    vi.unstubAllGlobals();
  });

  it('shows and announces a copy the browser refused, and fires no event', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    const el = await mount(controls);
    const copied = vi.fn();
    el.addEventListener('void-copy', copied);
    expect(await el.copy()).toBe(false);
    expect(copied).not.toHaveBeenCalled();
    const part = el.querySelector('void-mermaid-copy')!;
    expect(part.hasAttribute('copied')).toBe(false);
    expect(part.hasAttribute('failed')).toBe(true);
    expect(el.querySelector('[data-void-mermaid="live"]')!.textContent).toBe('Could not copy');
    vi.unstubAllGlobals();
  });

  it('leaves a click the application cancelled', async () => {
    const el = await mount(controls);
    const button = el.querySelector<HTMLButtonElement>('void-mermaid-source-trigger button')!;
    button.addEventListener('click', (e) => e.preventDefault());
    button.click();
    await settle();
    expect(el.hasAttribute('show-source')).toBe(false);
  });
});

describe('morphs', () => {
  it('carries the drawn nodes onto the server markup', async () => {
    const el = await mount();
    const incoming = document.createElement('div');
    incoming.innerHTML = '<void-mermaid><pre><code>graph TD; A--&gt;B</code></pre></void-mermaid>';
    const next = incoming.firstElementChild!;
    el.voidBeforeMorph(next);
    el.voidBeforeMorph(next);
    expect(next.querySelectorAll(':scope > [data-void-mermaid="diagram"]')).toHaveLength(1);
    expect(diagramOf(next).textContent).toBe('A');
  });

  it('hides the <pre> again when something shows it', async () => {
    const el = await mount();
    el.querySelector('pre')!.removeAttribute('hidden');
    await settle();
    expect(el.querySelector('pre')!.hidden).toBe(true);
  });
});

describe('untrusted input', () => {
  it.each([
    'flowchart LR; style A fill:u\\72l(https://e.example/x)',
    'graph TD\n  classDef x fill:u\\72l(x)',
    'A@{ img: "https://e.example/x" }',
    '---\nconfig:\n  themeCSS: "*{}"\n---\ngraph TD',
    'graph TD; A["<img src=x>"]',
  ])('refuses %s', (source) => {
    expect(refusalReason(source)).toBe('unsafe');
  });

  it('makes CSS unable to load anything, keeping references inside the SVG', () => {
    const css = '@\\69mport "a"; a{b:u\\72l(https://e.example/x)} c{d:image-set("x" 1x)} e{f:url(#g)} h{i:url("#j")}';
    expect(inertCss(css)).toBe('@69mport "a"; a{b:u72l(https://e.example/x)} c{d:blocked("x" 1x)} e{f:url(#g)} h{i:url("#j")}');
    expect(inertCss('@import "a"; b{c:url("x")}')).toBe('@blocked "a"; b{c:blocked("x")}');
  });
});
