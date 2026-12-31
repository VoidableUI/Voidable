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
    for (const el of document.querySelectorAll<HTMLElement>('void-code, void-diff')) el.style.width = '420px';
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
  for (const id of ['bash', 'zsh', 'fish', 'python', 'named', 'titled', 'unified', 'split']) {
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
    for (const host of document.querySelectorAll('main void-code, main void-diff')) {
      for (const el of [host, ...host.querySelectorAll('pre, code, void-code-line, void-diff-line, void-diff-cell, ins, del')]) add(`${host.id} ${el.localName}`, el.getBoundingClientRect());
      const walker = document.createTreeWalker(host.querySelector('code') ?? host, NodeFilter.SHOW_TEXT);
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
  // The room for a scrollbar that lies over the last line comes with a resize report, which may be after that.
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>('main void-code pre, main void-diff')).filter((el) => {
          if (el.scrollWidth - el.clientWidth <= 1) return false;
          const { borderTopWidth, borderBottomWidth, scrollbarWidth } = getComputedStyle(el);
          const bar = el.offsetHeight - el.clientHeight - parseFloat(borderTopWidth) - parseFloat(borderBottomWidth);
          return el.getAttribute('tabindex') !== '0' || el.hasAttribute('data-overlay-scrollbar') !== (bar < 2 && scrollbarWidth !== 'none');
        }).length,
      ),
    )
    .toBe(0);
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
  await expect(page.locator('main void-code code [style], main void-diff-hunk [style]')).toHaveCount(0);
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

const HEREDOC = `cat > a.go <<EOF\nEOF\ncat > a.rules <<'A'\ndef a\nA\nruby - <<'EOF' > a.php\ndef greet = "hi"\nx = "open\nEOF\necho "after"`;

test('a heredoc has the colours of its language, when its grammar comes', async ({ page }) => {
  const requests = await ready(page);
  const before = requests.length;
  let arrive = (): void => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route(/ruby\.grammar-/, async (route) => {
    await held;
    await route.continue();
  });
  const id = await add(page, HEREDOC, 'bash');
  // Until then, those of a string.
  await expect(page.locator(`#${id} .void-tok-string`).filter({ hasText: 'def greet' })).toHaveText(['def greet = "hi"']);
  await expect(page.locator(`#${id} .void-tok-keyword`)).toHaveCount(0);
  // It is never plain on the way.
  await page.evaluate((x) => {
    const w = window as any;
    w.plain = 0;
    const code = document.querySelector(`#${x} code`)!;
    new MutationObserver(() => (w.plain += code.querySelector('.void-tok-function') ? 0 : 1)).observe(code, { childList: true, subtree: true });
  }, id);
  arrive();
  await expect(page.locator(`#${id} .void-tok-keyword`)).toHaveText(['def']);
  expect(await tokens(page, id, 'string')).toEqual(expect.arrayContaining(['"hi"', '"open', 'def a', '"after"']));
  expect(await page.locator(`#${id} code`).evaluate((code) => code.textContent)).toBe(HEREDOC);
  expect(await page.evaluate(() => (window as any).plain)).toBe(0);
  // No other grammar was asked for: not that of the empty body, nor that of a file the body does not go to.
  const asked = requests.slice(before).flatMap((p) => /\/([\w-]+)\.grammar-/.exec(p)?.[1] ?? []);
  expect(asked).toEqual(['ruby']);
  expect(await page.evaluate(() => (window as any).__csp)).toEqual([]);
});

test('a heredoc whose grammar does not load looks like a string', async ({ page, allowPageErrors }) => {
  allowPageErrors.value = true;
  await page.route(/ruby\.grammar-/, (route) => route.abort());
  await ready(page);
  const warned = page.waitForEvent('console', (m) => m.type() === 'warning' && m.text().includes('ruby'));
  const id = await add(page, HEREDOC, 'bash');
  await warned;
  expect(await tokens(page, id, 'string')).toContain('def greet = "hi"');
  expect(await tokens(page, id, 'function')).toContain('echo');
});

test('a heredoc whose grammar is left out is asked for once, however often the text changes', async ({ page, allowPageErrors }) => {
  allowPageErrors.value = true;
  let asked = 0;
  await page.route(/ruby\.grammar-/, (route) => {
    asked++;
    return route.abort();
  });
  await ready(page);
  const warnings: string[] = [];
  page.on('console', (m) => m.type() === 'warning' && m.text().includes('[voidable]') && warnings.push(m.text()));
  const id = await add(page, 'ruby <<EOF\ndef a', 'bash');
  // Some of the changes come while it is loading, and most after it has failed.
  const write = (from: number) =>
    page.evaluate(async ([x, first]) => {
      const node = document.querySelector(`#${x} code`)!.firstChild as Text;
      let source = document.querySelector(`#${x} code`)!.textContent!;
      for (let i = 0; i < 30; i++) {
        source += `\ndef m${Number(first) + i}`;
        node.data = source;
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    }, [id, from] as const);
  await write(0);
  await expect.poll(() => warnings.length).toBe(1);
  await write(30);
  expect(asked).toBe(1);
  expect(warnings).toHaveLength(1);
  expect(warnings[0]).toContain('ruby');
  expect(await tokens(page, id, 'function')).toEqual(['ruby']);
  expect((await tokens(page, id, 'string')).join('')).toContain('def m59');
  // Another grammar that is needed later still comes.
  await page.evaluate((x) => {
    const code = document.querySelector(`#${x} code`)!;
    (code.firstChild as Text).data = `${code.textContent}\nEOF\ncat > a.go <<EOF\npackage main\nEOF\necho a`;
  }, id);
  await expect(page.locator(`#${id} .void-tok-keyword`)).toHaveText(['package']);
  expect(await tokens(page, id, 'function')).toEqual(['ruby', 'cat', 'echo']);
  expect([asked, warnings.length]).toEqual([1, 1]);
});

test('a heredoc that is being written, and one in a diff', async ({ page }) => {
  await ready(page);
  const id = await add(page, 'cat > a.py <<EOF\nimport os', 'bash');
  await expect(page.locator(`#${id} .void-tok-keyword`)).toHaveText(['import']);
  const missed = await page.evaluate(async (x) => {
    const code = document.querySelector(`#${x} code`)!;
    const node = code.firstChild as Text;
    let source = 'cat > a.py <<EOF\nimport os';
    let count = 0;
    for (let i = 1; i <= 40; i++) {
      source += `\nimport m${i}`;
      node.data = source;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (code.querySelectorAll('.void-tok-keyword').length !== i + 1 || code.textContent !== source) count++;
    }
    return count;
  }, id);
  expect(missed).toBe(0);

  await page.evaluate(() => {
    const diff = document.createElement('void-diff');
    diff.id = 'heredoc-diff';
    diff.setAttribute('language', 'sh');
    const hunk = diff.appendChild(document.createElement('void-diff-hunk'));
    for (const [kind, text] of [['del', 'cat > a.css <<EOF'], ['add', 'cat > a.py <<EOF'], ['', 'import os'], ['', 'EOF'], ['del', 'import a'], ['add', 'if true; then']]) {
      const line = hunk.appendChild(document.createElement('void-diff-line'));
      if (kind) line.setAttribute('kind', kind);
      line.textContent = text!;
    }
    document.getElementById('extra')!.append(diff);
  });
  // The line of both files is as in the new one, and what is after the heredoc is shell on both sides.
  await expect(page.locator('#heredoc-diff .void-tok-keyword')).toHaveText(['import', 'if', 'then']);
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
  // Colouring this many lines takes WebKit more than the usual 5 s on a slow machine.
  await expect(page.locator(`#${large} .void-tok-keyword`)).toHaveCount(1_900, { timeout: 20_000 });
  await expect(page.locator(`#${over} [class]`)).toHaveCount(0);
});

/** The lines of a diff that are coloured: `kind:text` of each token. */
const lines = (page: Page, id: string) =>
  page.evaluate(
    (x) =>
      Array.from(document.querySelectorAll(`#${x} :is(void-diff-line, void-diff-cell)`), (line) =>
        Array.from(line.querySelectorAll('[class^="void-tok-"]'), (el) => `${el.className.slice(9)}:${el.textContent!.trim()}`),
      ),
    id,
  );

test('a unified diff: each file by itself, and words marked in a line', async ({ page }) => {
  await ready(page);
  const found = await lines(page, 'unified');
  expect(found[0]).toContain('keyword:const');
  // The comment is open in the new file only: the removed line inside it is code.
  expect(found[1]).toEqual(['comment:/* new', 'comment:words']);
  expect(found[2]).toEqual(expect.arrayContaining(['keyword:let', 'string:"removed"']));
  expect(found[3]).toEqual(['comment:let inside = 2; */']);
  // A line of both files, with a word of each.
  expect(found[4]).toEqual(expect.arrayContaining(['keyword:return', "string:'one'", 'number:2']));
  expect(found[4]!.at(-1)).toMatch(/^comment:\/\/ both files/);
  await expect(page.locator('#unified ins .void-tok-comment')).toHaveText('words');
  // A hunk that starts in a comment and shows its end, on both sides.
  expect(found.slice(5, 8).flat().every((t) => t.startsWith('comment:'))).toBe(true);
  expect(found.slice(5, 8).map((t) => t.length)).toEqual([1, 1, 1]);
  expect(found[8]).toContain('keyword:const');
  // Nothing but the lines.
  await expect(page.locator('#unified :is(void-diff-title, void-diff-actions, void-diff-header, void-diff-thread) [class^="void-tok-"]')).toHaveCount(0);
});

test('a split diff: each side by itself, also without a side on the cells', async ({ page }) => {
  await ready(page);
  const found = await lines(page, 'split');
  expect(found[0]).toEqual(found[1]);
  expect(found[0]).toContain('keyword:def');
  expect(found[2]).toContain('number:1');
  expect(found[3]).toEqual(['string:"""Now']);
  expect(found[4]).toEqual([]);
  expect(found[5]).toEqual(['string:return in words"""']);
  expect(found[6]).toEqual(['keyword:return', 'number:1']);
  expect(found[7]).toEqual(['keyword:return', 'number:1']);
});

test('no diff without a known language, or with markup of its own, is touched', async ({ page }) => {
  await ready(page);
  await expect(page.locator('#diff-unknown [class]')).toHaveCount(0);
  await expect(page.locator('#diff-authored [class^="void-tok-"]')).toHaveCount(0);
  // Named later, it is coloured.
  await page.evaluate(() => document.querySelector('#diff-unknown')!.setAttribute('language', 'js'));
  await expect(page.locator('#diff-unknown .void-tok-keyword')).toHaveText('const');
});

test('the text of a coloured diff keeps 4.5:1 on its lines and marked words', async ({ page }) => {
  await ready(page);
  for (const scheme of ['dark', 'light']) {
    await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), scheme);
    const low = await page.evaluate(() => {
      const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      canvas.canvas.width = canvas.canvas.height = 1;
      /** The colours drawn over each other, as the browser does. */
      const over = (colours: string[]) => {
        canvas.clearRect(0, 0, 1, 1);
        for (const colour of colours) {
          canvas.fillStyle = colour;
          canvas.fillRect(0, 0, 1, 1);
        }
        return Array.from(canvas.getImageData(0, 0, 1, 1).data.slice(0, 3));
      };
      const light = (rgb: number[]) => {
        const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const out: string[] = [];
      let count = 0;
      for (const token of document.querySelectorAll('void-diff [class^="void-tok-"]')) {
        const fills: string[] = [];
        for (let el: Element | null = token; el; el = el.parentElement) fills.unshift(getComputedStyle(el).backgroundColor);
        fills.unshift(getComputedStyle(document.body).backgroundColor);
        const [a, b] = [light(over(fills)), light(over([...fills, getComputedStyle(token).color]))];
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        count++;
        if (ratio < 4.5) out.push(`${token.className} ${token.textContent}: ${ratio.toFixed(2)}`);
      }
      return { count, out };
    });
    expect(low.count).toBeGreaterThan(20);
    expect(low.out, scheme).toEqual([]);
  }
});

test('a diff follows its lines, their kind and its title', async ({ page }) => {
  await ready(page);
  const line = (n: number) => page.locator('#unified void-diff-line').nth(n);
  // The removed line becomes one of the new file, where it is inside the comment.
  await expect(line(2).locator('.void-tok-keyword')).toHaveText('let');
  await page.evaluate(() => document.querySelectorAll('#unified void-diff-line')[2]!.setAttribute('kind', 'add'));
  await expect(line(2).locator('.void-tok-comment')).toHaveText(['let ', 'old', ' = "removed";']);
  await page.evaluate(() => document.querySelectorAll('#unified void-diff-line')[2]!.setAttribute('kind', 'del'));
  await expect(line(2).locator('.void-tok-keyword')).toHaveText('let');
  // A line more, and typing in a thread, which stays as it is.
  await page.evaluate(() => {
    const more = document.createElement('void-diff-line');
    more.textContent = 'export default b;';
    document.querySelectorAll('#unified void-diff-hunk')[1]!.append(more);
    document.querySelector('#unified void-diff-thread p')!.firstChild!.nodeValue = 'const more = 1;';
  });
  await expect(line(9).locator('.void-tok-keyword').first()).toHaveText('export');
  await expect(page.locator('#unified void-diff-thread')).toHaveText('const more = 1;');
  await expect(page.locator('#unified void-diff-thread [class]')).toHaveCount(0);
  // The title names no language any more: the text is back where it was.
  await page.evaluate(() => (document.querySelector('#unified void-diff-title')!.textContent = 'LICENSE'));
  await expect(page.locator('#unified [class^="void-tok-"]')).toHaveCount(0);
  await expect(line(2)).toHaveText('let old = "removed";');
  expect(await line(2).innerHTML()).toBe('let <del>old</del> = "removed";');
});

test('a morph of a diff to the markup of the server keeps the text once, and colours it', async ({ page }) => {
  await ready(page);
  await load(page, '/build/morphdom.js');
  for (const word of ['one', 'one', 'two']) {
    await page.evaluate((text) => {
      const next = document.createElement('void-diff-hunk');
      const row = (kind: string, mark: string, value: string) => {
        const line = document.createElement('void-diff-line');
        line.setAttribute('kind', kind);
        const changed = document.createElement(mark);
        changed.textContent = value;
        line.append('const a = ', changed, ';');
        return line;
      };
      next.append(row('del', 'del', '0'), row('add', 'ins', `"${text}"`));
      (window as any).morphdom(document.querySelector('#unified void-diff-hunk'), next);
    }, word);
    const lines = page.locator('#unified void-diff-hunk').first().locator('void-diff-line');
    await expect(lines).toHaveText(['const a = 0;', `const a = "${word}";`]);
    await expect(lines.nth(1).locator('ins .void-tok-string')).toHaveText(`"${word}"`);
    await expect(lines.nth(0).locator('.void-tok-keyword')).toHaveText('const');
  }
});

test('hostile lines of a diff stay text, and copying gives them', async ({ page }) => {
  await ready(page);
  const text = HOSTILE.split('\n')[0]!;
  await page.evaluate((source) => {
    const line = document.querySelector('#unified void-diff-line')!;
    line.textContent = `const a = '${source}';`;
  }, text);
  const line = page.locator('#unified void-diff-line').first();
  await expect(line.locator('.void-tok-string')).toHaveText(`'${text}'`);
  const copied = await line.evaluate((el) => {
    getSelection()!.selectAllChildren(el);
    return getSelection()!.toString().trim();
  });
  expect(copied).toBe(`const a = '${text}';`);
  expect(await page.evaluate(() => (window as any).hacked)).toBeUndefined();
  expect(await page.evaluate(() => (window as any).__csp)).toEqual([]);
});

test('a diff of two thousand lines is coloured whole, and one over the limit stays plain', async ({ page }) => {
  await ready(page);
  const make = (count: number) =>
    page.evaluate((n) => {
      const diff = document.createElement('void-diff');
      diff.id = `d${n}`;
      diff.setAttribute('language', 'js');
      const hunk = document.createElement('void-diff-hunk');
      for (let i = 0; i < n; i++) {
        const line = document.createElement('void-diff-line');
        if (i % 3) line.setAttribute('kind', i % 3 === 1 ? 'del' : 'add');
        line.textContent = 'const value = compute("a string", 42); // comment';
        hunk.append(line);
      }
      diff.append(hunk);
      document.getElementById('extra')!.append(diff);
    }, count);
  await make(2_100);
  await make(1_900);
  await expect(page.locator('#d1900 .void-tok-keyword')).toHaveCount(1_900);
  await expect(page.locator('#d2100 [class]')).toHaveCount(0);
});
