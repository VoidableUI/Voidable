// SPDX-License-Identifier: MIT
//
// The Markdown editor in real browsers, on the page its story shows. What it writes is tested in packages/editor/tests.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { long } from '../../../packages/editor/tests/long';
import { addAxe } from '../helpers/axe';
import { expect, load, settle, test, type Page } from '../helpers/test';

const value = (page: Page) => page.evaluate(() => (document.querySelector('#editor') as any).value as string);
const open = async (page: Page, text?: string) => {
  await load(page, text === undefined ? '/app/editor/x' : '/app/editor/x?empty');
  if (text !== undefined) await page.evaluate((given) => void ((document.querySelector('#editor') as any).value = given), text);
  await settle(page);
};
const words = (page: Page) => page.locator('void-editor .ProseMirror');
const change = (page: Page) => page.locator('#switch button').click();
const focus = (page: Page) => page.evaluate(() => (document.querySelector('#editor') as HTMLElement).focus());

/** Puts the cursor before some words, with the browser's own selection, as a click does. */
async function cursorBefore(page: Page, text: string): Promise<void> {
  await words(page).focus();
  await page.evaluate((find) => {
    const walk = document.createTreeWalker(document.querySelector('void-editor')!, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const at = walk.currentNode.textContent!.indexOf(find);
      if (at >= 0) return getSelection()!.collapse(walk.currentNode, at);
    }
    throw new Error(`no "${find}"`);
  }, text);
  // The engine hears of it through an event of the browser.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 30))));
}

/** The text after the cursor, as the browser has it. */
const afterCursor = (page: Page) =>
  page.evaluate(() => {
    const { focusNode, focusOffset } = getSelection()!;
    return focusNode!.textContent!.slice(focusOffset, focusOffset + 8);
  });

const paste = (page: Page, data: Record<string, string>) =>
  page.evaluate((given) => {
    const clipboardData = new DataTransfer();
    for (const [type, text] of Object.entries(given)) clipboardData.setData(type, text);
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: clipboardData }); // Firefox does not take it from the constructor
    document.querySelector('void-editor .ProseMirror')!.dispatchEvent(event);
  }, data);

test('a letter typed in the middle changes nothing else of the text', async ({ page }) => {
  await open(page);
  const before = await value(page);
  for (const place of ['drawn first', 'clear yes', 'phone too', 'branch is', 'Phone', 'No walls', 'export const', 'Drawn]', 'builds', 'Old decisions', 'title:']) {
    await cursorBefore(page, place);
    await page.keyboard.type('x');
    const now = await value(page);
    // Before bold words it goes before their signs.
    const at = [...now].findIndex((letter, i) => letter !== before[i]);
    expect(now[at], place).toBe('x');
    expect(now.slice(at + 1).replace(/^[*_]+/, '').startsWith(place), place).toBe(true);
    expect(now.slice(0, at) + now.slice(at + 1), place).toBe(before);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await value(page), `${place}, undone`).toBe(before);
  }
});

test('the other view shows the same place, and changes made there come back', async ({ page }) => {
  await open(page);
  const before = await value(page);
  for (const place of ['stays green', 'real page', 'notes are', '390 wide', 'decides']) {
    await cursorBefore(page, place);
    await change(page);
    await expect(words(page)).toHaveAttribute('data-view', 'markdown');
    expect(await value(page)).toBe(before);
    await focus(page);
    await page.keyboard.type('X');
    expect(await value(page)).toContain(`X${place}`);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await value(page)).toBe(before);
    await change(page);
    await focus(page);
    expect(`${place}        `).toContain((await afterCursor(page)).trimEnd());
  }
  // An edit of the Markdown, and back: drawn, and undone from the finished look.
  await cursorBefore(page, 'Before you start');
  await change(page);
  await focus(page);
  await page.keyboard.type('**Well** ');
  await change(page);
  await expect(words(page).locator('h2 strong')).toHaveText('Well');
  expect(await value(page)).toBe(before.replace('## Before', '## **Well** Before'));
  await focus(page);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(words(page).locator('h2 strong')).toHaveCount(0);
  expect(await value(page)).toBe(before);
});

test('the line with the cursor stays in its place when the view changes', async ({ page }) => {
  await open(page, `${'A paragraph of some words.\n\n'.repeat(200)}Here is the cursor.\n\n${'And more after it.\n\n'.repeat(200)}`);
  await page.getByText('Here is the cursor').scrollIntoViewIfNeeded();
  await cursorBefore(page, 'is the cursor');
  await page.getByText('Here is the cursor').evaluate((node) => node.scrollIntoView({ block: 'center' }));
  const top = () => page.getByText('Here is the cursor').evaluate((node) => node.getBoundingClientRect().top);
  const before = await top();
  await change(page);
  await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(40);
  await change(page);
  await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(40);
});

test('the toolbar follows the cursor and the outline follows the page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await open(page);
  const pressed = (name: string) => page.locator(`void-toggle[aria-label="${name}"]`);
  await cursorBefore(page, 'awn first');
  await expect(pressed('Bold')).toHaveAttribute('aria-pressed', 'true');
  await expect(pressed('Italic')).toHaveAttribute('aria-pressed', 'false');
  await cursorBefore(page, 'notes are');
  await expect(pressed('Checklist')).toHaveAttribute('aria-pressed', 'true');
  await cursorBefore(page, 'What to send');
  await expect(page.locator('#style')).toHaveValue('heading-2');
  await page.getByRole('button', { name: 'Who decides' }).click();
  await expect(page.locator('#outline [aria-current]')).toHaveText('Who decides');
  await page.evaluate(() => scrollTo(0, 0));
  await expect(page.locator('#outline [aria-current]')).toHaveText('How a release is made');
});

test('what the toolbar does is written as Markdown', async ({ page }) => {
  await open(page, 'one two\n\nthree\n');
  await words(page).focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.locator('void-toggle[aria-label="Checklist"]').click();
  expect(await value(page)).toBe('- [ ] one two\n\n- [ ] three\n'.replace('\n\n', '\n'));
  await page.getByRole('checkbox', { name: 'three' }).check();
  expect(await value(page)).toBe('- [ ] one two\n- [x] three\n');
  await page.locator('void-toggle[aria-label="Checklist"]').click();
  await page.locator('#tools [data-run=undo]').click();
  await open(page, 'Text\n');
  await words(page).focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('## Title\nSome **bold** and `code` and *more* and 1 * 2.\n- a\nb\n\nEnd');
  expect(await value(page)).toBe('Text\n\n## Title\n\nSome **bold** and `code` and *more* and 1 * 2.\n\n- a\n- b\n\nEnd\n');
  await page.getByRole('button', { name: 'Insert' }).click();
  await page.getByRole('menuitem', { name: 'Table' }).click();
  await expect(words(page).locator('table')).toBeVisible();
  await page.keyboard.type('A');
  await page.keyboard.press('Tab');
  await page.keyboard.type('B|C');
  expect(await value(page)).toContain('End\n\n| A | B\\|C |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n');
});

test('a page from the web is pasted without what is unsafe', async ({ page }) => {
  await open(page, 'Start\n');
  await words(page).focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await paste(page, {
    'text/plain': 'not used',
    'text/html': `<meta charset="utf-8"><style>p{color:red}</style>
      <h2 onclick="window.hit=1">Title</h2><p style="color:red">Some <b>bold</b> <a href="javascript:window.hit=1">bad</a>,
      <a href="java&#9;script:window.hit=1">worse</a> and <a href="https://example.com/x">good</a>.</p>
      <img src="data:image/svg+xml,<svg onload=alert(1)>" alt="no"><img src=x onerror="window.hit=1" alt="picture">
      <script>window.hit=1</script><iframe src="https://example.com"></iframe><svg><script>window.hit=1</script></svg>
      <pre data-raw="html">&lt;img src=x onerror=alert(1)&gt;</pre><button>Press</button>
      <ul><li>one<ul><li>two</li></ul></li></ul>
      <table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td colspan="2">wide</td></tr></tbody></table>`,
  });
  const text = await value(page);
  expect(text).toContain('## Title\n\nSome **bold** bad, worse and [good](https://example.com/x).');
  expect(text).toContain('![picture](x)');
  expect(text).toContain('- one\n  - two\n');
  expect(text).toContain('| A | B |\n| --- | --- |\n| wide |  |');
  // What was code on the page is code here, and not HTML of this document.
  expect(text).toContain('```\n<img src=x onerror=alert(1)>\n```');
  expect(text).not.toMatch(/script|onclick|iframe|svg|data:|color|Press/);
  expect(await page.evaluate(() => (window as any).hit)).toBeUndefined();
});

test('a text from a word processor is pasted as it was meant', async ({ page }) => {
  await open(page, '');
  await words(page).focus();
  const item = (level: number, sign: string, text: string) =>
    `<p class=MsoListParagraphCxSpMiddle style='margin-left:${level * 0.5}in;mso-add-space:auto;text-indent:-.25in;mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='font-family:Symbol;mso-list:Ignore'>${sign}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span><![endif]>${text}<o:p></o:p></p>`;
  await paste(page, {
    'text/html': `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><!--[if gte mso 9]><xml><o:x/></xml><![endif]--><style><!-- p.MsoNormal {margin:0in} --></style></head><body lang=EN-US><!--StartFragment-->
      <h1>Plan<o:p></o:p></h1><p class=MsoNormal>Some <b style='mso-bidi-font-weight:normal'>bold</b> and <i>slanted</i> words.<o:p></o:p></p>
      ${item(1, '·', 'First')}${item(2, 'o', 'Inner')}${item(1, '·', 'Second')}<p class=MsoNormal><o:p>&nbsp;</o:p></p>${item(1, '1.', 'One')}${item(1, '2.', 'Two')}<!--EndFragment--></body></html>`,
  });
  expect((await value(page)).replace(/\u00a0/g, ' ')).toMatch(/^# Plan\n\nSome \*\*bold\*\* and \*slanted\* words\.\n\n- First\n(\n)?  - Inner\n(\n)?- Second\n[^]*1\. One\n(\n)?2\. Two\n$/);
  // The other well-known one puts everything in a <b> that is not bold.
  await open(page, '');
  await words(page).focus();
  await paste(page, { 'text/html': `<b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:400">Plain </span><span style="font-weight:700">bold</span></p></b>` });
  expect(await value(page)).toBe('Plain **bold**\n');
});

test('raw blocks that are copied here stay raw', async ({ page }) => {
  await open(page, 'Press <kbd>P</kbd>\n\n<!-- a remark -->\n');
  await words(page).focus();
  await page.keyboard.press('ControlOrMeta+a');
  const data = await page.evaluate(() => {
    const clipboardData = new DataTransfer();
    const event = new ClipboardEvent('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    document.querySelector('void-editor .ProseMirror')!.dispatchEvent(event);
    return { 'text/html': clipboardData.getData('text/html') };
  });
  await page.keyboard.press('Delete');
  await paste(page, data);
  expect(await value(page)).toBe('Press <kbd>P</kbd>\n\n<!-- a remark -->\n');
});

test('runs under a strict Content Security Policy with Trusted Types', async ({ page }) => {
  const refused: string[] = [];
  page.on('console', (message) => void (/Content.Security.Policy|refused|trusted/i.test(message.text()) && refused.push(message.text())));
  await page.route('**/app/editor/x?empty', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types lit-html voidable-editor ProseMirrorClipboard 'allow-duplicates'" } });
  });
  await open(page, '# One\n\n- [ ] task\n\n| a |\n|---|\n| b |\n');
  await cursorBefore(page, 'task');
  await page.keyboard.type('x');
  await paste(page, { 'text/html': '<p style="color:red">red <b>bold</b></p>' });
  await change(page);
  await change(page);
  expect(await value(page)).toContain('red **bold**');
  expect(refused).toEqual([]);
});

test('the list of headings is the same in both views, and a place in it that is gone does no harm', async ({ page }) => {
  await open(page, Array.from({ length: 30 }, (_, i) => `## Part ${i}\n\nSome *words*.\n`).join('\n'));
  const found = await page.evaluate(async () => {
    const editor = document.querySelector('void-editor') as any;
    const lists: string[] = [];
    for (const view of ['text', 'markdown']) {
      editor.view = view;
      await editor.updateComplete;
      lists.push(JSON.stringify(editor.headings));
      for (const index of [-1, 30, 1e6, 29, 0]) editor.goTo(index);
      editor.headingAt(160);
    }
    return lists;
  });
  expect(JSON.parse(found[0]!)).toHaveLength(30);
  expect(found[1]).toBe(found[0]);
});

test('a large document is drawn in part, and nothing of it is missing', async ({ page }) => {
  test.slow(); // many steps on a long document, about 17 s in WebKit
  const part = (i: number) => `## Part ${i}\n\nSome words of part ${i}, which go on for *a while* so that there is enough to read.\n\n- one of ${i}\n- two of ${i}\n\n| a | b |\n| --- | --- |\n| ${i} | x |\n`;
  const text = Array.from({ length: 1500 }, (_, i) => part(i)).join('\n');
  await open(page, text);
  expect(await page.locator('.void-editor-box').count()).toBeGreaterThan(5000);
  expect(await value(page)).toBe(text);
  // To the middle by the list of headings.
  await page.getByRole('button', { name: 'Part 700', exact: true }).click();
  const heading = words(page).getByRole('heading', { name: 'Part 700', exact: true });
  await expect(heading).toBeInViewport();
  await expect.poll(() => heading.evaluate((node) => Math.abs(node.getBoundingClientRect().top - 128))).toBeLessThan(40);
  await cursorBefore(page, 'Some words of part 700');
  await page.keyboard.type('x');
  expect(await value(page)).toBe(text.replace('Some words of part 700', 'xSome words of part 700'));
  await page.keyboard.press('ControlOrMeta+z');
  expect(await value(page)).toBe(text);
  // By scrolling, to a place that was never drawn.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * 0.9));
  await expect.poll(() => page.evaluate(() => document.elementFromPoint(600, 400)?.closest('.void-editor-box'))).toBeNull();
  // The other view and back, with the focus and with what can be undone.
  await cursorBefore(page, 'Some words of part');
  await page.keyboard.type('x');
  const edited = await value(page);
  await page.evaluate(() => document.querySelector('#editor')!.addEventListener('void-change', () => ((window as any).left = true)));
  for (const view of ['markdown', 'text']) {
    await page.evaluate((to) => ((document.querySelector('#editor') as any).view = to), view);
    await expect(words(page)).toHaveAttribute('data-view', view);
    await expect(words(page)).toBeFocused();
    await expect(words(page)).toHaveAccessibleName('Document');
    expect(await value(page)).toBe(edited);
  }
  expect(await page.evaluate(() => [(window as any).left, document.querySelectorAll('void-editor > void-prose').length])).toEqual([undefined, 1]);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await value(page)).toBe(text);
  // All of it is copied, drawn or not.
  await focus(page);
  await page.keyboard.press('ControlOrMeta+a');
  const copied = await page.evaluate(() => {
    const clipboardData = new DataTransfer();
    const event = new ClipboardEvent('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    document.querySelector('void-editor .ProseMirror')!.dispatchEvent(event);
    return clipboardData.getData('text/html').match(/Some words of part/g)?.length;
  });
  expect(copied).toBe(1500);
});

test('has a name, a role and no accessibility faults', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('textbox', { name: 'Document' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'The branch is new' })).toBeChecked();
  const editor = page.locator('void-editor');
  await expect(editor.getByRole('heading', { name: 'What to send', level: 2 })).toBeVisible();
  await expect(editor.getByRole('columnheader', { name: 'Size' })).toBeVisible();
  await expect(editor.getByRole('listitem').first()).toBeVisible();
  for (const view of ['text', 'markdown']) {
    await addAxe(page);
    const found = await page.evaluate(async () => (await (window as any).axe.run('.editor-page')).violations.map((fault: any) => `${fault.id}: ${fault.nodes.map((node: any) => node.target).join(' ')}`));
    expect(found, view).toEqual([]);
    await change(page);
    await settle(page);
  }
});

test.describe('input methods, simulated', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only this browser lets a test compose text');

  for (const [name, text, place] of [['in plain words', 'One two three\n', 'two'], ['beside bold words', 'One **two** three\n', 'two'], ['in a cell', '| a |\n|---|\n| two |\n', 'two'], ['in a list', '- [ ] two\n- b\n', 'two']] as const) {
    test(`composes ${name}`, async ({ page }) => {
      await open(page, text);
      await cursorBefore(page, place);
      const cdp = await page.context().newCDPSession(page);
      for (const part of ['に', 'にほ', 'にほん']) await cdp.send('Input.imeSetComposition', { text: part, selectionStart: part.length, selectionEnd: part.length });
      await cdp.send('Input.insertText', { text: '日本' });
      const now = await value(page);
      expect(now.replace('日本', '')).toBe(text);
      // A phone's keyboard replaces the whole word.
      await page.keyboard.press('ControlOrMeta+z');
      expect(await value(page)).toBe(text);
    });
  }
});

test.describe('on a phone, simulated', () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true });

  test('the toolbar is at the bottom, above a keyboard that covers the page', async ({ page }) => {
    await open(page);
    const tools = page.locator('#tools');
    const bottom = async () => (await tools.boundingBox())!.y + (await tools.boundingBox())!.height;
    expect(await bottom()).toBeCloseTo(700, 0);
    // What Safari on iOS reports when its keyboard opens.
    await page.evaluate(() => {
      Object.defineProperty(visualViewport!, 'height', { get: () => 400 });
      visualViewport!.dispatchEvent(new Event('resize'));
    });
    await expect.poll(bottom).toBeCloseTo(400, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

/** Sets what the application answers for a picture, and opens the text again with it. */
const answer = (page: Page, text: string, body: string) =>
  page.evaluate(
    ([given, source]) => {
      const editor = document.querySelector('#editor') as any;
      (window as any).asked = [];
      const reply = new Function('address', source!);
      editor.resolvePicture = (address: string) => ((window as any).asked.push(address), reply(address));
      editor.value = given;
    },
    [text, body],
  );
/** Not the empty ones the engine puts beside it. */
const pictures = (page: Page) => words(page).locator('.void-editor-picture img');
const box = (page: Page, name: string) => page.locator('void-editor').getByRole('group', { name, exact: true });
/** Long enough for a request that should not be made to be made. */
const quiet = (page: Page) => page.waitForTimeout(300);

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
/** A server of pictures that remembers what it was asked. It is another site than the page. */
const counted = test.extend<{ server: { at: string; hits: { path: string; referer?: string }[] } }>({
  server: async ({}, use) => {
    const hits: { path: string; referer?: string }[] = [];
    const server = createServer((request, response) => {
      hits.push({ path: request.url!, referer: request.headers.referer });
      response.writeHead(request.url!.includes('missing') ? 404 : 200, { 'content-type': 'image/png', 'cache-control': 'no-store' }).end(PNG);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    await use({ at: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, hits });
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  },
});

counted('no picture is asked for before the application has answered', async ({ page, server }) => {
  const text = `![one](${server.at}/one.png)\n\n![two][t] and ![own](file:abc)\n\n<img src="${server.at}/raw.png">\n\n[t]: ${server.at}/two.png\n\nEnd\n`;
  await open(page, '');
  await page.evaluate(() => void ((window as any).wait = new Promise((done) => ((window as any).go = done))));
  await answer(page, text, `return window.wait.then(() => address.startsWith('http') ? { load: address } : 'blocked')`);
  await quiet(page);
  expect(await page.evaluate(() => (window as any).asked)).toEqual([`${server.at}/one.png`, `${server.at}/two.png`, 'file:abc']);
  await change(page);
  await change(page);
  await words(page).focus();
  await page.keyboard.press('ControlOrMeta+End');
  await paste(page, { 'text/html': `<p>Pasted <img src="${server.at}/pasted.png" srcset="${server.at}/set.png 2x" alt="pasted"></p>` });
  await quiet(page);
  expect(server.hits).toEqual([]);
  await expect(box(page, 'one')).toBeVisible();
  await page.evaluate(() => (window as any).go());
  for (const name of ['one', 'two', 'pasted']) await expect(pictures(page).and(page.getByAltText(name, { exact: true }))).toHaveJSProperty('naturalWidth', 1);
  expect([...new Set(server.hits.map(({ path }) => path))].sort()).toEqual(['/one.png', '/pasted.png', '/two.png']);
  expect(server.hits.filter(({ referer }) => referer)).toEqual([]);
  expect((await value(page)).startsWith(text.trimEnd())).toBe(true);
});

counted('a page copied with the browser itself is pasted without a request', async ({ page, server }) => {
  await open(page, 'Start\n');
  await answer(page, 'Start\n', `return new Promise(() => {})`);
  await page.evaluate(async (at) => {
    const source = document.createElement('p');
    source.id = 'source';
    source.innerHTML = `Copied <b>words</b> <img alt="copied" src="${at}/copied.png">`;
    document.body.append(source);
    await source.querySelector('img')!.decode();
    getSelection()!.selectAllChildren(source);
  }, server.at);
  await page.keyboard.press('ControlOrMeta+c');
  await page.evaluate(() => document.querySelector('#source')!.remove());
  const before = server.hits.length;
  await words(page).focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => value(page)).toContain(`**words** ![copied](${server.at}/copied.png)`);
  await quiet(page);
  expect(server.hits.length).toBe(before);
});

counted('without a function pictures load from the web, and from nowhere else', async ({ page, server }) => {
  await open(page, '');
  await page.evaluate((text) => Object.assign(document.querySelector('#editor')!, { resolvePicture: null, value: text }), `![web](${server.at}/web.png) ![file](file:///etc/hosts) ![code](javascript:alert(1)) ![drawn](data:image/svg+xml,%3Csvg/%3E) ![own](app:1)\n`);
  await expect(pictures(page)).toHaveCount(1);
  await expect(pictures(page)).toHaveAttribute('referrerpolicy', 'no-referrer');
  for (const name of ['file', 'code', 'drawn', 'own']) {
    await expect(box(page, name)).toBeVisible();
    await expect(box(page, name).locator('a, button')).toHaveCount(0);
  }
});

counted('an answer is checked like an address in the text', async ({ page, server }) => {
  await open(page, '');
  const bad = ['javascript:alert(1)', ' JaVa\tScript:alert(1)', 'vbscript:x', 'data:text/html,<script>alert(1)</script>', 'DATA:image/svg+xml,<svg/>', 'data:image/svg+xml;base64,PHN2Zy8+'];
  const text = bad.map((_, i) => `![p${i}](own:${i})`).join('\n\n');
  await answer(page, text, `return { load: ${JSON.stringify(bad)}[address.slice(4)] }`);
  for (const i of bad.keys()) await expect(box(page, `p${i}`)).not.toHaveAttribute('aria-busy');
  await expect(pictures(page)).toHaveCount(0);
  await expect(words(page).locator('.void-editor-picture a, .void-editor-picture button')).toHaveCount(0);
  expect(server.hits).toEqual([]);
  expect(await value(page)).toBe(text);
});

test.describe('a picture from another site', () => {
  const seen: { url: string; referer?: string }[] = [];
  test.beforeEach(async ({ page }) => {
    seen.length = 0;
    await page.route('https://pictures.example/**', async (route) => {
      seen.push({ url: route.request().url(), referer: (await route.request().allHeaders()).referer });
      if (route.request().url().includes('missing')) return route.abort();
      return route.fulfill({ contentType: 'image/png', body: PNG });
    });
  });
  const TEXT = 'Before\n\n![A hill](https://pictures.example/hill.png "Title")\n\n![A hill](https://pictures.example/hill.png "Title")\n\n![](https://pictures.example/other.png)\n\nAfter\n';

  for (const readonly of [false, true]) {
    test(`is shown after a press, that one only${readonly ? ', read-only too' : ''}`, async ({ page, otherHosts }) => {
      await open(page, '');
      await page.evaluate((on) => ((document.querySelector('#editor') as any).readonly = on), readonly);
      await answer(page, TEXT, `return 'ask'`);
      await expect(box(page, 'A hill')).toHaveCount(2);
      await expect(box(page, 'Picture')).toBeVisible();
      await expect(box(page, 'A hill').first()).toContainText('From pictures.example');
      await quiet(page);
      expect(seen).toEqual([]);
      const show = box(page, 'A hill').first().getByRole('button', { name: 'Show picture' });
      await show.focus();
      await page.keyboard.press('Enter');
      await expect(pictures(page)).toHaveCount(1);
      await expect(pictures(page)).toBeFocused();
      await expect(box(page, 'A hill')).toHaveCount(1);
      expect(seen).toEqual([{ url: 'https://pictures.example/hill.png', referer: undefined }]);
      expect(await value(page)).toBe(TEXT);
      if (!readonly) {
        // An edit above it moves it, and it stays shown.
        await cursorBefore(page, 'Before');
        await page.keyboard.type('x');
        await page.keyboard.press('Enter');
        await expect(pictures(page)).toHaveCount(1);
      }
      // Opened again, the box is back.
      await page.evaluate((text) => ((document.querySelector('#editor') as any).value = text), TEXT);
      await expect(box(page, 'A hill')).toHaveCount(2);
      await quiet(page);
      expect(seen).toHaveLength(1);
      expect(otherHosts.splice(0).every((line) => line.includes('https://pictures.example/hill.png'))).toBe(true);
    });
  }

  test('that does not load says so, and keeps the focus in its box', async ({ page, otherHosts, allowPageErrors }) => {
    allowPageErrors.value = true; // the browser writes of the failed request
    await open(page, '');
    await answer(page, '![Gone](https://pictures.example/missing.png)\n', `return 'ask'`);
    await box(page, 'Gone').getByRole('button', { name: 'Show picture' }).focus();
    await page.keyboard.press('Enter');
    await expect(box(page, 'Gone').getByRole('status')).toHaveText("The picture can't be shown");
    const link = box(page, 'Gone').getByRole('link', { name: 'Open link' });
    await expect(link).toBeFocused();
    await expect(box(page, 'Gone').getByRole('button')).toHaveCount(0);
    // It opens in a page of its own, which hears nothing of this one.
    await page.context().route('https://pictures.example/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>there</title>' }));
    const opened = page.context().waitForEvent('page');
    await page.keyboard.press('Enter');
    const there = await opened;
    await there.waitForURL('https://pictures.example/missing.png');
    expect(await there.evaluate(() => [window.opener, document.referrer])).toEqual([null, '']);
    await there.close();
    otherHosts.splice(0);
  });

  test('has a link, a button or neither, as its address allows', async ({ page }) => {
    await open(page, '');
    await answer(
      page,
      '![plain](http://pictures.example/a.png)\n\n![user](https://bank.example@pictures.example/a.png)\n\n![idn](https://bücher.example:8443/a.png)\n\n![closed](https://pictures.example/closed.png)\n\n![no](https://pictures.example/no.png)\n\n![own](own:1)\n',
      `return address.includes('closed') ? 'blocked' : address.includes('no.png') ? 'dont-load' : 'ask'`,
    );
    for (const [name, from, control] of [['plain', 'pictures.example', 'link'], ['user', 'pictures.example', 'link'], ['idn', 'xn--bcher-kva.example:8443', 'button'], ['no', 'pictures.example', 'link']] as const) {
      await expect(box(page, name).getByText(`From ${from}`, { exact: true })).toBeVisible();
      await expect(box(page, name).getByRole(control)).toHaveCount(1);
      await expect(box(page, name).getByRole(control === 'link' ? 'button' : 'link')).toHaveCount(0);
    }
    for (const name of ['closed', 'own']) await expect(box(page, name)).toHaveText(name);
    await addAxe(page);
    const found = await page.evaluate(async () => (await (window as any).axe.run('void-editor')).violations.map((fault: any) => `${fault.id}: ${fault.nodes.map((node: any) => node.html).join(' ')}`));
    expect(found).toEqual([]);
    expect(seen).toEqual([]);
  });
});

test('a function that fails loads nothing', async ({ page, allowPageErrors }) => {
  allowPageErrors.value = true;
  await open(page, '');
  await answer(page, '![a](https://pictures.example/a.png)\n', `throw new Error('no')`);
  await expect(box(page, 'a')).not.toHaveAttribute('aria-busy');
  await expect(box(page, 'a').locator('a, button')).toHaveCount(0);
});

/** Something to leave the editor for. */
const fields = (page: Page) =>
  page.evaluate(() => {
    const editor = document.querySelector('void-editor')!;
    for (const [where, id] of [['beforebegin', 'before'], ['afterend', 'after']] as const) editor.insertAdjacentHTML(where, `<input id="${id}" aria-label="${id}">`);
  });

test('Tab is for lists and tables, and leaves the editor everywhere else', async ({ page }) => {
  await open(page, 'Words\n\n- one\n- two\n\n| a | b |\n| --- | --- |\n| c | d |\n');
  await fields(page);
  const text = await value(page);
  await expect(words(page)).toHaveAccessibleDescription('Press Escape, then Tab to leave the editor.');
  await cursorBefore(page, 'ords');
  await page.keyboard.press('Tab');
  await expect(page.locator('#after')).toBeFocused();
  await cursorBefore(page, 'ords');
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#before')).toBeFocused();
  await cursorBefore(page, 'wo');
  await page.keyboard.press('Tab');
  expect(await value(page)).toBe(text.replace('- two', '  - two'));
  await page.keyboard.press('Shift+Tab');
  expect(await value(page)).toBe(text);
  await page.keyboard.press('Shift+Tab');
  expect(await value(page)).toBe(text);
  await expect(words(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(page.locator('#after')).toBeFocused();
  expect(await value(page)).toBe(text);
  await cursorBefore(page, 'c');
  await page.keyboard.press('Tab');
  await page.keyboard.type('x');
  expect(await value(page)).toContain('| c | x |');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#before')).toBeFocused();
});

test('Escape then Tab passes the boxes and buttons in the text', async ({ page }) => {
  await open(page, '');
  await fields(page);
  await answer(page, 'Words\n\n- [ ] task\n\n![a](https://pictures.example/a.png)\n', `return 'ask'`);
  await expect(box(page, 'a').getByRole('button')).toBeVisible();
  await cursorBefore(page, 'ords');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(page.locator('#after')).toBeFocused();
  await expect(page.getByRole('checkbox', { name: 'task' })).not.toHaveAttribute('tabindex', '-1');
});

test('keys can be changed, and shortcuts are off until asked for', async ({ page }) => {
  await open(page, 'word\n');
  await page.evaluate(() => ((document.querySelector('#editor') as any).shortcuts = false));
  await settle(page);
  await words(page).focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+b');
  expect(await value(page)).toBe('word\n');
  await page.keyboard.type('**a** b');
  expect(await value(page)).toBe('\\*\\*a** b\n');
  await page.evaluate(() => {
    const editor = document.querySelector('#editor') as any;
    editor.keys = { bold: ['Alt+j'], undo: [] };
    editor.value = 'word\n';
  });
  await settle(page);
  await words(page).focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Alt+j');
  expect(await value(page)).toBe('**word**\n');
  await page.keyboard.press('ControlOrMeta+z');
  expect(await value(page)).toBe('**word**\n');
});

test('tells of edits, of the end of editing, and of the headings', async ({ page }) => {
  await open(page, '# One\n\nwords\n');
  await fields(page);
  await page.evaluate(() => {
    const log: string[] = ((window as any).log = []);
    const editor = document.querySelector('#editor')!;
    for (const name of ['void-input', 'void-change', 'void-headings-change']) editor.addEventListener(name, (event) => log.push(`${name} ${JSON.stringify((event as CustomEvent).detail.value ?? (event as CustomEvent).detail.headings)}`));
  });
  const log = () => page.evaluate(() => (window as any).log as string[]);
  await cursorBefore(page, 'One');
  await page.locator('#after').focus();
  expect(await log()).toEqual([]);
  await cursorBefore(page, 'One');
  await page.keyboard.type('x');
  await expect.poll(log).toEqual(['void-input "# xOne\\n\\nwords\\n"', 'void-headings-change [{"level":1,"text":"xOne"}]']);
  await page.locator('#after').focus();
  expect((await log()).slice(2)).toEqual(['void-change "# xOne\\n\\nwords\\n"']);
});

test('read-only shows everything and lets nothing be changed', async ({ page }) => {
  await open(page, '# One\n\n- [ ] task\n');
  await page.evaluate(() => ((document.querySelector('#editor') as any).readonly = true));
  await settle(page);
  await expect(words(page)).toHaveAttribute('contenteditable', 'false');
  await expect(words(page)).toHaveRole('document');
  await expect(page.getByRole('checkbox', { name: 'task' })).toBeDisabled();
  expect(await page.evaluate(() => { const editor = document.querySelector('#editor') as any; return [editor.can('bold'), editor.run('heading', 2)]; })).toEqual([false, false]);
  await paste(page, { 'text/plain': 'x' });
  expect(await value(page)).toBe('# One\n\n- [ ] task\n');
  await change(page);
  await expect(words(page)).toHaveAttribute('contenteditable', 'false');
});

test('a block that is shown as text has its name', async ({ page }) => {
  await open(page, '---\na: b\n---\n\n<div>x</div>\n\n<!-- y -->\n\nz[^1]\n\n[^1]: note\n');
  await expect(words(page).locator('.void-editor-name')).toHaveText(['Document settings', 'HTML', 'Comment', 'Footnote']);
});

test('a bare address that is edited stays bare', async ({ page }) => {
  await open(page, 'See https://example.com/one and more\n');
  await cursorBefore(page, 'one');
  await page.keyboard.type('x');
  expect(await value(page)).toBe('See https://example.com/xone and more\n');
  await expect(words(page).locator('a')).toHaveAttribute('href', 'https://example.com/xone');
});

test('a document of 1 MB is opened and edited in time', async ({ page }) => {
  test.setTimeout(120_000);
  const text = long();
  await open(page, '');
  const opened = await page.evaluate((given) => {
    const start = performance.now();
    (document.querySelector('#editor') as any).value = given;
    document.body.getBoundingClientRect();
    return performance.now() - start;
  }, text);
  expect(await value(page)).toBe(text);
  await words(page).focus();
  const typed = await page.evaluate(async () => {
    const times: number[] = [];
    for (let i = 0; i < 10; i++) {
      const start = performance.now();
      document.execCommand('insertText', false, 'x');
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
      times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b)[5]!;
  });
  expect((await value(page)).length).toBe(text.length + 10);
  test.info().annotations.push({ type: 'measured', description: `opened in ${Math.round(opened)} ms, a letter in ${Math.round(typed)} ms` });
  console.log(`1 MB: opened in ${Math.round(opened)} ms, a letter in ${Math.round(typed)} ms`);
  // Many times what it takes, so that a slow machine keeps them and only a change of kind does not.
  expect(opened).toBeLessThan(15_000);
  expect(typed).toBeLessThan(1_000);
});

test('a toolbar hears what can be done after every change', async ({ page }) => {
  await open(page, 'word\n');
  const undo = page.getByRole('button', { name: 'Undo' });
  const bold = page.locator('void-toggle[aria-label="Bold"]');
  await expect(undo).toBeDisabled();
  await expect(bold).not.toHaveAttribute('disabled');
  await cursorBefore(page, 'word');
  await page.keyboard.type('x');
  await expect(undo).toBeEnabled();
  await change(page);
  await expect(bold).toHaveAttribute('disabled');
  await change(page);
  await expect(bold).not.toHaveAttribute('disabled');
  await page.evaluate(() => ((document.querySelector('#editor') as any).value = 'other\n'));
  await expect(undo).toBeDisabled();
});
