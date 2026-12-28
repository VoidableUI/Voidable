// SPDX-License-Identifier: MIT
//
// `@voidable/highlight` in a real browser, on a page with a strict Content-Security-Policy and Trusted Types
// (pages/highlight.html). The page loads no script of its own, so a test can compare it before and after.
import { test, expect, settle, type Page } from '../helpers/test';

const HOSTILE = `<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>\n<a href="javascript:window.hacked=1" style="color:red">&lt;b&gt;</a>`;

async function open(page: Page): Promise<string[]> {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await page.addInitScript(() => {
    (window as any).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as any).__csp.push(`${e.violatedDirective}: ${e.blockedURI}`));
  });
  await page.goto('/highlight');
  await page.waitForFunction(() => typeof (window as any).__settle === 'function', undefined, { polling: 50 });
  await page.evaluate(() => {
    for (const el of document.querySelectorAll<HTMLElement>('void-code')) el.style.width = '420px';
  });
  return requests;
}

/** Loads a script of the suite (`addScriptTag` sets a plain string, which Trusted Types refuse). */
const load = (page: Page, url: string, type = '') =>
  page.evaluate(
    ([src, kind]) =>
      new Promise<void>((resolve, reject) => {
        const w = window as any;
        w.__policy ??= w.trustedTypes?.createPolicy('suite', { createScriptURL: (x: string) => x }) ?? { createScriptURL: (x: string) => x };
        const script = document.createElement('script');
        script.type = kind!;
        script.src = w.__policy.createScriptURL(src);
        script.onload = () => resolve();
        script.onerror = () => reject(new Error(`${src} did not load`));
        document.head.append(script);
      }),
    [url, type],
  );

const highlighter = (page: Page) => load(page, '/build/highlight/highlight.js', 'module');

/** Every block of the page that is going to be coloured is. */
async function coloured(page: Page): Promise<void> {
  for (const id of ['bash', 'zsh', 'fish', 'python', 'named', 'titled']) {
    await expect(page.locator(`#${id} [class^="void-tok-"]`).first()).toBeAttached();
  }
  await settle(page);
}

async function ready(page: Page): Promise<string[]> {
  const requests = await open(page);
  await highlighter(page);
  await coloured(page);
  return requests;
}

/** Adds a block with this text and returns its id. */
const add = (page: Page, source: string, language: string) =>
  page.evaluate(
    ([text, lang]) => {
      const el = document.createElement('void-code');
      el.id = `x${document.querySelectorAll('#extra > *').length}`;
      el.setAttribute('language', lang!);
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = text!;
      pre.append(code);
      el.append(pre);
      document.getElementById('extra')!.append(el);
      return el.id;
    },
    [source, language],
  );

/** The tokens of one kind in a block. */
const tokens = (page: Page, id: string, kind: string) => page.locator(`#${id} .void-tok-${kind}`).allTextContents();

/** Where every character of the code is drawn, and the boxes around it: the names, and four numbers for each. */
const layout = (page: Page) =>
  page.evaluate(() => {
    const names: string[] = [];
    const numbers: number[] = [];
    const add = (name: string, { x, y, width, height }: DOMRect) => {
      names.push(name);
      numbers.push(x, y, width, height);
    };
    for (const host of document.querySelectorAll('main void-code')) {
      for (const el of [host, ...host.querySelectorAll('pre, code, void-code-line')]) add(`${host.id} ${el.localName}`, el.getBoundingClientRect());
      const walker = document.createTreeWalker(host.querySelector('code')!, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        for (let i = 0; i < node.length; i++) {
          if (/\s/.test(node.data[i]!)) continue;
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          add(`${host.id} ${node.data[i]}`, range.getBoundingClientRect());
        }
      }
    }
    return { names, numbers };
  });

test('scripts are coloured from their #! line alone, with the colours of the theme', async ({ page }) => {
  await ready(page);
  for (const id of ['bash', 'zsh', 'fish']) {
    expect(await tokens(page, id, 'keyword'), id).toContain('for');
    expect(await tokens(page, id, 'comment'), id).toContain('# Greets.');
    expect(await tokens(page, id, 'function'), id).toContain('echo');
    expect((await tokens(page, id, 'string')).join(''), id).toContain('Hello, ');
  }
  expect(await tokens(page, 'python', 'keyword')).toContain('for');
  // A string that is open at the end of a line goes on in the next.
  expect(await tokens(page, 'python', 'string')).toContain('politely."""');
  expect(await tokens(page, 'named', 'type')).toContain('Promise');
  expect(await tokens(page, 'titled', 'comment')).toEqual(['/* c */']);

  const colours = () =>
    page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'));
      const out = ['keyword', 'comment', 'string', 'function'].map((kind) => {
        probe.style.color = `var(--void-color-syntax-${kind})`;
        return [getComputedStyle(document.querySelector(`#bash .void-tok-${kind}`)!).color, getComputedStyle(probe).color];
      });
      probe.remove();
      return out;
    });
  const dark = await colours();
  for (const [shown, token] of dark) expect(shown).toBe(token);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  const light = await colours();
  for (const [shown, token] of light) expect(shown).toBe(token);
  expect(light).not.toEqual(dark);
});

test('no block without a known language, or with markup of its own, is touched', async ({ page }) => {
  await ready(page);
  await expect(page.locator('#unknown [class], #unsaid [class]')).toHaveCount(0);
  expect(await page.locator('#authored code').innerHTML()).toBe('<span class="mine">const</span> a = 1;');
});

test('nothing moves, and the policy is kept', async ({ page }) => {
  await open(page);
  await load(page, '/build/ui.js');
  await page.waitForFunction(() => !!customElements.get('void-code'), undefined, { polling: 50 });
  await settle(page);
  const before = await layout(page);
  // The page's <void-code> is ui.js's, not the copy the highlighter brings.
  await highlighter(page);
  await coloured(page);
  const after = await layout(page);
  expect(after.names).toEqual(before.names);
  // Engines round where an inline box starts, and WebKit the box of a range to whole pixels: never a visible step.
  const moved = after.names.filter((_, i) => [0, 1, 2, 3].some((k) => Math.abs(after.numbers[4 * i + k]! - before.numbers[4 * i + k]!) >= 1.5));
  expect(moved).toEqual([]);
  expect(await page.evaluate(() => (window as any).__csp)).toEqual([]);
  await expect(page.locator('main void-code code [style]')).toHaveCount(0);
});

test('a grammar is loaded when it is first used, and nothing without the package', async ({ page }) => {
  const requests = await open(page);
  await load(page, '/build/ui.js');
  await settle(page);
  expect(requests.filter((p) => p.startsWith('/build/highlight/') && !p.endsWith('.css'))).toEqual([]);
  await expect(page.locator('[class^="void-tok-"]')).toHaveCount(0);

  const grammars = () => requests.flatMap((p) => /\/([\w-]+)\.grammar-/.exec(p)?.[1] ?? []).sort();
  await highlighter(page);
  await coloured(page);
  // bash and zsh share one.
  expect(grammars()).toEqual(['css', 'fish', 'python', 'shellscript', 'typescript']);
  const id = await add(page, 'package main', 'go');
  await expect(page.locator(`#${id} .void-tok-keyword`)).toHaveText('package');
  expect(grammars()).toEqual(['css', 'fish', 'go', 'python', 'shellscript', 'typescript']);
});

test('a grammar that does not load leaves the code plain', async ({ page, allowPageErrors }) => {
  // The browser reports the request.
  allowPageErrors.value = true;
  await page.route(/ruby\.grammar-/, (route) => route.abort());
  await ready(page);
  const warned = page.waitForEvent('console', (m) => m.type() === 'warning' && m.text().includes('ruby'));
  const first = await add(page, 'puts "a"', 'ruby');
  await warned;
  expect(await page.locator(`#${first} code`).innerHTML()).toBe('puts "a"');
});

test('hostile source stays text', async ({ page }) => {
  await ready(page);
  for (const language of ['html', 'markdown', 'php', 'js', 'bash', 'yaml']) {
    const source = (language === 'markdown' ? '# Title\n' : '') + HOSTILE;
    const id = await add(page, source, language);
    await expect(page.locator(`#${id} [class^="void-tok-"]`).first()).toBeAttached();
    const found = await page.evaluate((x) => {
      const code = document.querySelector(`#${x} code`)!;
      return {
        text: code.textContent,
        others: Array.from(code.querySelectorAll('*')).filter((el) => el.localName !== 'span' || el.getAttributeNames().join() !== 'class').length,
      };
    }, id);
    expect(found, language).toEqual({ text: source, others: 0 });
  }
  expect(await page.evaluate(() => (window as any).hacked)).toBeUndefined();
  expect(await page.evaluate(() => (window as any).__csp)).toEqual([]);
});

test('copying gives the source: the button, and a selection', async ({ page }) => {
  await open(page);
  const read = () =>
    page.evaluate(() => Array.from(document.querySelectorAll('void-code'), (el) => {
      getSelection()!.selectAllChildren(el.querySelector('pre')!);
      return [(el as any).text, getSelection()!.toString()];
    }));
  await load(page, '/build/ui.js');
  await settle(page);
  const before = await read();
  await highlighter(page);
  await coloured(page);
  expect(await read()).toEqual(before);
  const copied = page.evaluate(() => new Promise((resolve) => document.addEventListener('void-copy', (e) => resolve((e as CustomEvent).detail.value))));
  await page.locator('#python').getByRole('button').click();
  expect(await copied).toBe(before[3]![0]);
});

test('follows its text, language and title, however they are changed', async ({ page }) => {
  await ready(page);
  const comment = page.locator('#titled .void-tok-comment');
  const code = page.locator('#titled code');

  // The way Lit, Vue, Svelte and Solid do: into the text node they made.
  await page.evaluate(() => {
    (window as any).node = document.querySelector('#titled code')!.firstChild;
    (window as any).node.data = '/* one */ .b {}';
  });
  await expect(comment).toHaveText('/* one */');
  await expect(code).toHaveText('/* one */ .b {}');
  // A second time, to a text shorter than what is shown, and to nothing.
  await page.evaluate(() => ((window as any).node.data = '/* 2 */'));
  await expect(code).toHaveText('/* 2 */');
  await expect(comment).toHaveText('/* 2 */');
  await page.evaluate(() => ((window as any).node.data = ''));
  await expect(code).toBeEmpty();
  // The way React does.
  await page.evaluate(() => (document.querySelector('#titled code')!.textContent = '/* 3 */ a {}'));
  await expect(comment).toHaveText('/* 3 */');
  await expect(code).toHaveText('/* 3 */ a {}');

  // The title names another language, then the attribute does.
  await page.evaluate(() => (document.querySelector('#titled void-code-title')!.textContent = 'a.py'));
  await expect(comment).toHaveCount(0);
  await page.evaluate(() => document.querySelector('#titled')!.setAttribute('language', 'css'));
  await expect(comment).toHaveText('/* 3 */');
  await page.evaluate(() => document.querySelector('#titled')!.setAttribute('language', 'text'));
  await expect(page.locator('#titled [class^="void-tok-"]')).toHaveCount(0);
  await expect(code).toHaveText('/* 3 */ a {}');

  // Code that is taken out has its text, and is coloured again when it is put back.
  const out = await page.evaluate(async () => {
    const w = window as any;
    w.code = document.querySelector('#bash code');
    w.pre = w.code.parentNode;
    w.code.remove();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    return [w.code.textContent, w.code.childElementCount];
  });
  expect(out).toEqual([expect.stringContaining('greet() { echo "Hello, $1"; }'), 0]);
  await page.evaluate(() => (window as any).pre.append((window as any).code));
  await expect(page.locator('#bash .void-tok-comment').last()).toHaveText('# Greets.');

  // A line more.
  await page.evaluate(() => {
    const line = document.createElement('void-code-line');
    line.textContent = '# more';
    document.querySelector('#python code')!.append(line);
  });
  await expect(page.locator('#python void-code-line').last().locator('.void-tok-comment')).toHaveText('# more');
});

test('a morph to the plain markup of the server keeps the text once, and colours it', async ({ page }) => {
  await ready(page);
  await load(page, '/build/morphdom.js');
  for (const text of ['#!/bin/bash\necho "new"', '#!/bin/bash\necho "new"', '#!/bin/bash\nls']) {
    await page.evaluate((source) => {
      const next = document.querySelector('#bash code')!.cloneNode() as HTMLElement;
      next.textContent = source;
      (window as any).morphdom(document.querySelector('#bash code'), next);
    }, text);
    await expect(page.locator('#bash code')).toHaveText(text);
    await expect(page.locator('#bash .void-tok-function')).toHaveText(text.split('\n')[1]!.slice(0, text.endsWith('ls') ? 2 : 4));
  }
});

test('a text that is being written is never painted plain', async ({ page }) => {
  await ready(page);
  const id = await add(page, '# a', 'python');
  await expect(page.locator(`#${id} .void-tok-comment`)).toBeAttached();
  const [plain, kept] = await page.evaluate(async (x) => {
    const code = document.querySelector(`#${x} code`)!;
    const first = code.querySelector('.void-tok-comment');
    const node = code.firstChild as Text;
    let source = '# a';
    let count = 0;
    for (let i = 0; i < 40; i++) {
      source += `\nprint("line ${i}")`;
      node.data = source;
      // After the observers, before the paint.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (!code.querySelector('.void-tok-comment') || code.textContent !== source) count++;
    }
    return [count, first === code.querySelector('.void-tok-comment')];
  }, id);
  expect(plain).toBe(0);
  // What is shown already is not made again.
  expect(kept).toBe(true);
});

test('a block over the limit stays plain, and one just under it is coloured whole', async ({ page }) => {
  await ready(page);
  const line = 'const value = compute("a string", 42); // a comment\n';
  const over = await add(page, line.repeat(2_000), 'js');
  const large = await add(page, line.repeat(1_900), 'js');
  await expect(page.locator(`#${large} .void-tok-keyword`)).toHaveCount(1_900);
  await expect(page.locator(`#${over} [class]`)).toHaveCount(0);
});
