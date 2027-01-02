// SPDX-License-Identifier: MIT
//
// Component tokens and skins, proved in Chromium on the built files (run
// `pnpm build` first): one declaration of a component token wins on an
// element, on a subtree and on :root with no !important; a skin's tokens are
// computed again in every scope and give way to a surface's colours; the
// colour scheme is explicit, then preferred, then the system's; and forced
// colours and reduced motion hold under every skin.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readComponentTokens } from '../build/component-tokens.js';
import { floatDeclarations, noticeDeclarations, parseTokenName, readSkin, scopes, skinCss } from '../build/skins.js';
import { addonStylesheets, readAddonTokens } from '../scripts/addon-tokens.mjs';
import { load } from '../scripts/export-tokens.mjs';
import * as L from '../scripts/lib.mjs';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const SRC = join(DIST, '..', 'src');
const executablePath = [process.env.CHROMIUM_PATH, '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find((p) => p && existsSync(p));
const { chromium } = executablePath ? await import('playwright-core') : {};
const skip = executablePath ? false : 'no Chromium found (set CHROMIUM_PATH)';
const read = (f) => readFileSync(join(DIST, f), 'utf8');
const skins = readdirSync(join(SRC, 'skins')).filter((f) => f.endsWith('.css')).map((f) => f.replace(/\.css$/, ''));

async function inPage(html, fn, { attrs = 'data-theme="dark"', sheets = [], context = {} } = {}) {
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const ctx = await browser.newContext(context);
    const page = await ctx.newPage();
    await page.setContent(`<!doctype html><html ${attrs}><head><style>${read('void.css')}</style>${skins.map((s) => `<style>${read(`skins/${s}.css`)}</style>`).join('')}${sheets.map((s) => `<style>${s}</style>`).join('')}</head><body>${html}</body></html>`);
    return await page.evaluate(fn);
  } finally {
    await browser.close();
  }
}

test('the grammar parses component, part, property and state', () => {
  assert.deepEqual(parseTokenName('--void-nav-links-item-surface-selected', ['nav-links', 'nav']), { owner: 'nav-links', part: 'item', property: 'surface', state: 'selected' });
  assert.deepEqual(parseTokenName('--void-card-border-width', ['card']), { owner: 'card', part: null, property: 'border-width', state: null });
  assert.equal(parseTokenName('--void-card-colour', ['card']), null);
  assert.equal(parseTokenName('--void-card-surface-pressed', ['card']), null);
});

test('every component token is documented, read, and inside the grammar', () => {
  const { tokens, problems } = readComponentTokens(L.tokenFiles(), { owners: L.tokenOwners(), runtime: [...L.runtimeProperties()], defined: [...L.declaredTokens()] });
  assert.deepEqual(problems, []);
  assert.ok(tokens.length > 50);
  const card = tokens.find((t) => t.name === '--void-card-shadow');
  assert.equal(card.default, 'var(--void-container-shadow)');
  assert.equal(card.property, 'shadow');
});

test('the tokens of the add-on packages are held to the same rules', () => {
  assert.ok(addonStylesheets().some((a) => a.name === 'mermaid'));
  const themeTokens = load().componentTokens;
  const { tokens, problems } = readAddonTokens(undefined, themeTokens);
  assert.deepEqual(problems, []);
  assert.equal(tokens.find((t) => t.name === '--void-mermaid-padding')?.default, 'var(--void-space-4)');

  const addon = (doc, body) => readAddonTokens([{ name: 'x', files: [{ file: 'x/src/styles.css', css: `/* @tokens void-x\n${doc} */\nvoid-x { ${body} }` }] }], themeTokens).problems.join('\n');
  const gap = '   --void-x-gap  Space.';
  assert.equal(addon(gap, 'gap: var(--void-x-gap, 0);'), '');
  assert.match(addon(gap, 'gap: 0;'), /documented but nothing reads it/);
  assert.match(addon(gap, 'gap: var(--void-x-gap, 0); padding: var(--void-x-padding, 0);'), /--void-x-padding is read with a fallback but not documented/);
  assert.match(addon(gap, '--void-x-gap: 0; gap: var(--void-x-gap, 0);'), /is declared by/);
  assert.match(addon('   --void-x-wobble  Odd.', 'gap: var(--void-x-wobble, 0);'), /outside the grammar/);
});

test('a skin source is one rule of token assignments; anything else is refused', () => {
  assert.throws(() => readSkin('[data-void-skin="x"] { --void-rule: none; } void-card { color: red; }', 'x'), /one rule/);
  assert.throws(() => readSkin('[data-void-skin="x"] void-card { --void-card-shadow: none; }', 'x'), /one rule/);
  assert.throws(() => readSkin('[data-void-skin="x"] { color: red; }', 'x'), /only assign tokens/);
  assert.throws(() => readSkin('[data-void-skin="x"] { --shade: 1; }', 'x'), /--_void-x-/);
  const scope = scopes(readFileSync(join(SRC, 'tokens.css'), 'utf8'));
  assert.ok(scope.page.includes('[data-void-theme]') && scope.surface.includes('void-glass'));
  const css = skinCss(readSkin('[data-void-skin="x"] { --void-card-surface: white; --void-color-surface: white; --void-card-shadow: none; --_void-x-a: 1; }', 'x'), scope);
  const onSurface = css.split('\n\n')[1];
  assert.match(onSurface, /--void-card-surface: initial;/, 'a component colour is reset on a surface');
  assert.doesNotMatch(onSurface, /--void-color-surface/, 'a derived colour is left to the surface');
  assert.match(onSurface, /--void-card-shadow: none;/, 'structure is kept on a surface');
  assert.match(onSurface, /--_void-x-a: 1;/);
});

test('every overlay is in the scope list, so that one opened over an image takes the page\'s tokens and the whole skin', () => {
  const css = readFileSync(join(SRC, 'tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const scope = scopes(css);
  const over = scope.page.filter((s) => s.startsWith(':is(void-media, void-glass, [data-void-surface], :is(void-banner, void-alert)[variant="filled"]) '));
  assert.equal(over.length, 1, 'one entry holds the overlays opened from inside a surface or a filled notice');
  assert.deepEqual(scope.surface, ['[data-void-surface]', 'void-media', 'void-glass']);
  // The rule at the end of tokens.css (text colour, native controls) names the same elements.
  const plain = (s) => s.replace(/\s+/g, '');
  assert.ok(plain(css).endsWith(`color:var(--void-color-text);}`) && plain(css).includes(`:where(${plain(over[0])}){--_void-image-scheme-dark:initial;`), 'the two lists in tokens.css differ');
  // Everything overlay.css shows in the top layer.
  const overlays = readFileSync(join(SRC, 'components/overlay.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const names = new Set([...overlays.matchAll(/(?<![\w-])(void-[a-z-]+-content|void-[a-z-]+-suggestions|\.void-[a-z-]+|void-(?:dialog|drawer))(?![\w-])/g)].map((m) => m[1]));
  names.delete('.void-lightbox-viewer'); // the image's own surface
  assert.ok(names.size >= 12);
  for (const n of [...names, 'void-menu', 'void-toast', 'void-select select']) assert.ok(over[0].includes(n), `${n} is an overlay and is not in the scope list of tokens.css`);
  const [whole, structure] = skinCss(readSkin('[data-void-skin="x"] { --void-tooltip-surface: white; }', 'x'), scope).split('\n\n');
  assert.ok(whole.includes('void-tooltip-content') && !structure.includes('void-tooltip-content'), 'a skin is written out for them whole');
});

test('a skin\'s fills are written out for what lies over the page, and its other tokens inherit there', () => {
  const css = readFileSync(join(SRC, 'tokens.css'), 'utf8');
  const scope = scopes(css);
  const on = (body) => Object.fromEntries(floatDeclarations(readSkin(`[data-void-skin="x"] { ${body} }`, 'x'), scope));
  assert.deepEqual(on('--void-card-shadow: none; --void-color-text: red;'), {}, 'nothing made from what it lies on');
  assert.deepEqual(on('--void-item-surface-selected: black; --void-tree-surface: var(--void-container-surface);'), { '--void-item-surface-selected': 'black', '--void-tree-surface': 'var(--void-container-surface)' });
  assert.deepEqual(on('--_void-x-tray: var(--void-color-bg); --void-tabs-surface: var(--_void-x-tray);'), {}, 'a private working value stays the page\'s');
  // The surface's own fill is --void-color-bg there, so it may not be made from it.
  assert.deepEqual(on('--void-color-bg: white; --void-float-surface: var(--_void-x-a); --_void-x-a: var(--void-color-bg);'), { '--void-color-bg': 'var(--void-float-surface)', '--void-float-surface': 'white' });
  assert.deepEqual(on('--void-color-bg-elevated: var(--void-color-bg);'), { '--void-color-bg-elevated': 'var(--void-color-page)' });
  assert.deepEqual(on('--void-nav-bar-surface: var(--void-color-surface);'), {}, 'a raised bar is filled from what it lies on, not from its own fill');
  // Everything filled with the float role is in the list of tokens.css, unless nothing in it is selected or hovered.
  const plain = new Set(['void-tooltip-content', '.void-file-chip-whole-name', '.void-tag-whole-name', '.void-sidebar-name', 'void-log-view-latest', 'void-model-viewer-actions > button[data-when=\'outside\']', 'void-model-viewer-actions > button[data-when=\'outside\']:hover']);
  for (const file of readdirSync(join(SRC, 'components'))) {
    const text = readFileSync(join(SRC, 'components', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selector] of text.matchAll(/([^{}]+)\{[^{}]*background:[^;{}]*var\(--void-float-surface\)[^{}]*\}/g)) {
      const host = selector.trim().replace(/::(part|picker)\(\w+\)$/, '').replace(/^(void-card|void-panel)\[variant="elevated"\]$/, ':is(void-card, void-panel)[variant="elevated"]');
      if (!plain.has(host)) assert.ok(scope.float.includes(host), `${host} is filled with --void-float-surface and is not in the list of tokens.css`);
    }
  }
});

test('in a filled notice a skin gives way to the colours of the notice, and what it makes from them is written out again', () => {
  const scope = scopes(readFileSync(join(SRC, 'tokens.css'), 'utf8'));
  const on = (body) => Object.fromEntries(noticeDeclarations(readSkin(`[data-void-skin="x"] { ${body} }`, 'x'), scope));
  assert.deepEqual(on('--void-color-surface: white; --void-container-border: black; --void-control-height: 3rem; --void-card-shadow: 0 0 9px black;'), {}, 'its colours are left out, and structure inherits');
  assert.deepEqual(on('--void-button-border: black;'), { '--void-button-border': 'initial' }, 'a component colour is reset');
  assert.deepEqual(on('--_void-x-ink: var(--void-color-text); --_void-x-line: 2px solid var(--_void-x-ink); --void-button-shadow: 2px 2px 0 var(--_void-x-ink); --void-card-header-rule: var(--_void-x-line);'), {
    '--_void-x-ink': 'var(--void-color-text)',
    '--_void-x-line': '2px solid var(--_void-x-ink)',
    '--void-button-shadow': '2px 2px 0 var(--_void-x-ink)',
    '--void-card-header-rule': 'var(--_void-x-line)',
  });
  assert.deepEqual(on('--void-rule-edge: none; --void-type-label-color: black;'), { '--void-rule-edge': 'none' }, 'a line the theme sets there again stays off, a fixed colour does not come back');
  assert.ok(skinCss(readSkin('[data-void-skin="x"] { --void-button-border: black; }', 'x'), scope).includes(`:where([data-void-skin="x"] ${scope.notice}) {`));
});

test('things over the page take their own fill as --void-color-bg, and a value set on :root still holds in them', { skip }, async () => {
  const html = `<void-card id="page">a</void-card><void-popover-content id="over"><void-card id="card">b</void-card></void-popover-content>
    <void-media><void-popover-content id="image"></void-popover-content></void-media><void-nav-bar id="bar" variant="elevated"></void-nav-bar><void-media><void-nav-bar id="imagebar" variant="elevated"></void-nav-bar><void-media-content id="caption"></void-media-content></void-media><void-popover-content id="dark" data-theme="dark"></void-popover-content><void-popover-content id="glass" data-void-surface="glass"></void-popover-content>`;
  const names = ['--void-color-bg', '--void-float-surface', '--void-color-bg-hover', '--void-color-text-muted', '--void-control-radius'];
  const fn = `Object.fromEntries(['page', 'over', 'card', 'image', 'dark', 'glass', 'bar', 'imagebar', 'caption'].map((id) => { const cs = getComputedStyle(document.getElementById(id)); return [id, { fill: cs.backgroundColor, ...Object.fromEntries(${JSON.stringify(names)}.map((n) => [n, cs.getPropertyValue(n)])) }]; }))`;
  for (const skin of ['', ...skins]) {
    const r = await inPage(html, fn, { attrs: `data-theme="dark" data-void-skin="${skin}"`, sheets: [':root { --void-color-text-muted: rgb(1, 2, 3); --void-control-radius: 13px; }'] });
    assert.equal(r.over['--void-color-bg'], r.over['--void-float-surface'], skin);
    assert.notEqual(r.over['--void-color-bg-hover'], r.page['--void-color-bg-hover'], skin);
    assert.equal(r.over['--void-color-text-muted'], 'rgb(1, 2, 3)');
    assert.equal(r.over['--void-control-radius'], '13px');
    for (const id of ['image', 'dark']) assert.equal(r[id]['--void-color-bg-hover'], r.over['--void-color-bg-hover'], `${skin} ${id}`);
    assert.notEqual(r.glass['--void-color-bg'], r.glass['--void-float-surface'], 'glass keeps its own');
    assert.equal(r.bar['--void-color-bg-hover'], r.over['--void-color-bg-hover'], `${skin} a raised bar`);
    for (const n of ['--void-color-bg', '--void-color-bg-hover']) assert.equal(r.imagebar[n], r.caption[n], `${skin} a bar over an image is transparent: ${n}`);
  }
});

test('the example skin of the voidable skill and the theming guide is one valid skin that names only real tokens', () => {
  const example = (path) => {
    const m = /\[data-void-skin="mine"\] \{\n[^{}]*\n\}/.exec(readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8'));
    assert.ok(m, `${path} has no example skin`);
    return m[0];
  };
  const css = example('tools/voidable/internal/infra/skillgen/templates/SKILL.md.tmpl');
  assert.equal(example('docs/src/content/docs/getting-started/theming.mdx'), css, 'the two copies differ');
  const { source, componentTokens } = load();
  const known = new Set([...Object.keys(source.derived), ...componentTokens.map((t) => t.name)]);
  for (const [name] of readSkin(css, 'mine').declarations) {
    if (!name.startsWith('--_void-')) assert.ok(known.has(name), `${name} is not a semantic, role or component token`);
  }
});

test('one declaration of a component token wins on an element, a subtree and :root, without !important', { skip }, async () => {
  const html = `<void-card id="plain">a</void-card>
    <void-card id="one" style="--void-card-radius: 3px">b</void-card>
    <section id="tree" style="--void-card-radius: 5px"><div><void-card id="deep">c</void-card></div></section>
    <void-button id="btn">d</void-button><void-button id="small" size="sm">e</void-button>`;
  const fn = () => Object.fromEntries(['plain', 'one', 'deep', 'btn', 'small'].map((id) => [id, { radius: getComputedStyle(document.getElementById(id)).borderRadius, height: getComputedStyle(document.getElementById(id)).minHeight }]));
  const base = await inPage(html, fn);
  assert.equal(base.one.radius, '3px');
  assert.equal(base.deep.radius, '5px');
  assert.notEqual(base.plain.radius, '3px');
  const global = await inPage(html, fn, { sheets: [':root { --void-card-radius: 7px; --void-button-height: 50px; }'] });
  assert.equal(global.plain.radius, '7px', 'a token set on :root reaches every card');
  assert.equal(global.one.radius, '3px', 'and the nearer declaration still wins');
  assert.equal(global.btn.height, '50px');
  assert.equal(global.small.height, '50px', 'a component token applies at every size step');
  assert.equal(base.small.height, '28px');
});

test('a role token restyles every component of its kind; the component token is the exception', { skip }, async () => {
  const r = await inPage('<void-card id="card">a</void-card><void-panel id="panel">b</void-panel><void-stat id="stat"></void-stat>', () => Object.fromEntries(['card', 'panel', 'stat'].map((id) => [id, getComputedStyle(document.getElementById(id)).borderTopLeftRadius])), { sheets: [':root { --void-container-radius: 11px; --void-card-radius: 2px; }'] });
  assert.deepEqual(r, { card: '2px', panel: '11px', stat: '11px' });
});

test('a skin is computed again in every scope and gives way to a surface for colour', { skip }, async () => {
  const html = `<void-card id="root">a</void-card>
    <div data-theme="dark"><void-card id="dark">b</void-card></div>
    <div data-void-theme style="--void-radius: 0px"><void-card id="square">c</void-card></div>
    <void-glass><void-card id="glass">d</void-card></void-glass>`;
  const r = await inPage(html, () => Object.fromEntries(['root', 'dark', 'square', 'glass'].map((id) => { const cs = getComputedStyle(document.getElementById(id)); return [id, { bg: cs.backgroundColor, radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, border: cs.borderTopColor }]; })), { attrs: 'data-theme="light" data-void-skin="loft"' });
  assert.match(r.root.bg, /^color\(srgb (0\.999|1)/, 'Loft: a white card on the soft page');
  assert.notEqual(r.dark.bg, r.root.bg, 'in a dark region the same formula gives the dark surface');
  assert.notEqual(r.dark.shadow, 'none');
  assert.equal(r.square.radius, '0px', 'a nested theme with a square radius is square under the skin');
  assert.notEqual(r.root.radius, '0px');
  assert.notEqual(r.glass.shadow, 'none', 'on glass the skin keeps its structure');
  assert.notEqual(r.glass.bg, r.root.bg, 'and the glass keeps its own colours');
  assert.notEqual(r.glass.border, 'rgba(0, 0, 0, 0)', 'including the hairline the skin removed on the page');
});

test('the colour scheme is explicit, then preferred, then the system', { skip }, async () => {
  const html = '<div id="a"></div><div data-theme="system" id="sys"></div><div data-theme="dark" id="dark"><div data-void-skin="loft" data-void-theme id="inner"></div></div>';
  const fn = () => Object.fromEntries(['a', 'sys', 'dark', 'inner'].map((id) => [id, getComputedStyle(document.getElementById(id)).getPropertyValue('--void-color-scheme').trim()]));
  for (const system of ['dark', 'light']) {
    const plain = await inPage(html, fn, { attrs: '', context: { colorScheme: system } });
    assert.equal(plain.a, system, 'with nothing said, the system decides');
    const loft = await inPage(html, fn, { attrs: 'data-void-skin="loft"', context: { colorScheme: system } });
    assert.equal(loft.a, 'light', 'Loft prefers light');
    assert.equal(loft.sys, system, 'data-theme="system" follows the system over the preference');
    assert.equal(loft.dark, 'dark', 'an explicit scheme wins');
    assert.equal(loft.inner, 'dark', 'also over a preference stated below it');
  }
  const text = await inPage('<void-card id="c">x</void-card>', () => getComputedStyle(document.getElementById('c')).colorScheme, { attrs: 'data-void-skin="loft"', context: { colorScheme: 'dark' } });
  assert.equal(text, 'light', 'native controls follow the preferred scheme');
});

for (const skin of skins) {
  test(`forced colours and reduced motion hold under the ${skin} skin`, { skip }, async () => {
    const html = '<void-button id="b">x</void-button><void-card id="c">y</void-card><void-input id="i"><input></void-input>';
    const forced = await inPage(html, () => {
      document.getElementById('b').setAttribute('tabindex', '0');
      const input = document.querySelector('input');
      input.focus();
      const cs = getComputedStyle(input);
      const card = getComputedStyle(document.getElementById('c'));
      return { outline: cs.outlineStyle, outlineWidth: parseFloat(cs.outlineWidth), cardBorder: card.borderTopStyle, cardBorderWidth: parseFloat(card.borderTopWidth), shadow: card.boxShadow };
    }, { attrs: `data-theme="light" data-void-skin="${skin}"`, context: { forcedColors: 'active' } });
    assert.equal(forced.outline, 'solid', 'a focused field has a real outline');
    assert.ok(forced.outlineWidth >= 2);
    assert.ok(forced.cardBorder === 'solid' && forced.cardBorderWidth >= 1, 'a container keeps a border for forced colours to paint');
    const motion = await inPage(html, () => getComputedStyle(document.getElementById('b')).transitionDuration, { attrs: `data-theme="light" data-void-skin="${skin}"`, context: { reducedMotion: 'reduce' } });
    assert.ok(motion.split(',').every((d) => parseFloat(d) === 0), `transitions are off (${motion})`);
  });
}
