// SPDX-License-Identifier: MIT
//
// Skins: reading a skin's source (one rule of token assignments) and writing
// the stylesheet that ships.
//
// Why a skin is written out by a tool. A custom property that refers to
// another (`--void-container-shadow: var(--void-shadow-md)`) is resolved on
// the element that declares it. The theme computes its tokens again on every
// scope (a data-theme region, a nested data-void-theme, data-shape, a media
// surface, glass), so a skin's assignments have to be declared on those
// elements too or they would hold the root's values there, or be undone.
// CSS cannot name a selector list once and reuse it, so the list lives in one
// place, the derived block of tokens.css, and this module writes it into
// every skin. A skin author writes `[data-void-skin="name"] { … }` and
// nothing else.
//
// On a surface (media, glass) the skin keeps its structure and gives up its
// colours: a surface computes its own, and lint:contrast proves them against
// the worst photograph. So there the skin's assignments to colour tokens the
// theme derives are left out, and its component colour tokens are reset.
//
// No Node or DOM APIs: the theme builder on the docs site imports this file.

/** Remove comments. */
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** Split on commas at parenthesis and bracket depth 0. */
function splitList(s) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** What things sit on. On a thing that lies over the page it is that thing's own fill, --void-float-surface. */
const UNDER = '--void-color-bg';

/**
 * The fill of a bar, which is itself one of the things that lie over the page when it is raised. Made from what
 * the bar lies on, not from what things in it sit on, so it is not written out there and inherits.
 */
const BAR = '--void-nav-bar-surface';

/**
 * The scopes: every selector the derived block of tokens.css is declared on.
 * Returns { all, page, surface, float, floatTokens }; `page` leaves out :root (a
 * skin's own element stands for it) and the surfaces. `float` is the selector of
 * the things that lie over the page (a drawer, a menu), which are no scope: there
 * the theme computes only `floatTokens` again, the fills made from what they lie on.
 * `notice` is the selector of the content of a filled banner or alert, and
 * `noticeTokens` the names of the colours the theme gives it.
 */
export function scopes(tokensCss) {
  const m = /^:where\((:root,[^{]*)\)\s*\{/m.exec(strip(tokensCss));
  if (!m) throw new Error('tokens.css: the derived block `:where(:root, …) {` was not found');
  const all = splitList(m[1]);
  const surface = all.filter(isSurfaceScope);
  const over = /^(:where\(:is\(\s*void-dialog, void-drawer,[^{]*?)\s*\{([^}]*)\}/m.exec(strip(tokensCss));
  if (!over) throw new Error('tokens.css: the rule for what lies over the page, `:where(:is(void-dialog, void-drawer, …)…) {`, was not found');
  const floatTokens = Object.fromEntries([...over[2].matchAll(/(--void-[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.replace(/\s+/g, ' ').trim()]));
  delete floatTokens[UNDER];
  const filled = /^:where\((:is\(void-banner, void-alert\)[^{]*> \*)\)\s*\{([^}]*)\}/m.exec(strip(tokensCss));
  if (!filled) throw new Error('tokens.css: the rule for the content of a filled notice, `:where(:is(void-banner, void-alert)… > *) {`, was not found');
  const noticeTokens = [...filled[2].matchAll(/(--void-[\w-]+)\s*:/g)].map((m) => m[1]);
  return { all, surface, page: all.filter((s) => s !== ':root' && !isSurfaceScope(s)), float: over[1].replace(/\s+/g, ' ').replace('( ', '(').replace(' )', ')'), floatTokens, notice: filled[1], noticeTokens };
}

/**
 * A scope that is a surface: it overrides the inputs of the colour derivation.
 * An overlay opened from inside one (`:is(void-media, …) :is(void-dialog, …)`)
 * is a page scope: it takes the whole skin again.
 */
export const isSurfaceScope = (selector) => /^(?:void-media|void-glass|\[data-void-surface[^\]]*\])$/.test(selector);

// ── The grammar of token names ───────────────────────────────────────
// --void-<component>-<part?>-<property>-<state?>, and --void-<role>-<property>-<state?>.

export const PROPERTIES = ['surface', 'ink', 'border', 'border-width', 'radius', 'shadow', 'rule', 'rule-edge', 'rule-head', 'rule-between', 'rule-frame', 'gap', 'padding', 'padding-block', 'padding-inline', 'height', 'width', 'size', 'font-size', 'font-weight'];
export const STATES = ['hover', 'active', 'selected', 'checked', 'disabled', 'invalid', 'open', 'focus'];
export const PARTS = ['header', 'footer', 'title', 'body', 'actions', 'trigger', 'content', 'item', 'label', 'icon', 'value', 'list', 'grid', 'plate', 'ghost'];
export const ROLES = ['container', 'float', 'control', 'field', 'item', 'rule'];

const alt = (list) => [...list].sort((a, b) => b.length - a.length).join('|');
const TAIL = new RegExp(`^(?:(${alt(PARTS)})-)?(${alt(PROPERTIES)})(?:-(${alt(STATES)}))?$`);

/**
 * Parse a component token name against the owners (component and pattern
 * names without `void-`, longest first). Returns { owner, part, property,
 * state } or null when the name is outside the grammar.
 */
export function parseTokenName(name, owners) {
  if (!name.startsWith('--void-')) return null;
  const rest = name.slice(7);
  for (const owner of [...owners].sort((a, b) => b.length - a.length)) {
    if (!rest.startsWith(`${owner}-`)) continue;
    const m = TAIL.exec(rest.slice(owner.length + 1));
    if (m) return { owner, part: m[1] ?? null, property: m[2], state: m[3] ?? null };
  }
  return null;
}

/** True for a token whose value is a colour by the grammar: …-surface, …-ink, …-border, with or without a state. */
export const isColourName = (name) => new RegExp(`-(surface|ink|border)(-(${alt(STATES)}))?$`).test(name);

// Working values of the colour derivation. A surface sets or relies on them.
const COLOUR_INPUT = /^--void-(alpha-|scheme-|page-level$|contrast-level$|chrome-level$|neutral-c$|accent-|status-|tone-tint$|fg$|color-|preferred-scheme)/;

/** A token of the theme's own derivation that a surface keeps for itself. */
export const isSurfaceOwned = (name) => COLOUR_INPUT.test(name) || (/^--void-(container|float|control|field|item)-/.test(name) && isColourName(name));

// ── Reading a skin ───────────────────────────────────────────────────

/**
 * Read a skin's source: exactly one rule, `[data-void-skin="name"] { … }`,
 * holding custom properties only. Returns { name, declarations } with the
 * declarations as [name, value] pairs in source order; throws with the
 * reason otherwise. Private working values are `--_void-<skin>-*`.
 */
export function readSkin(css, expectedName) {
  const text = strip(css).trim();
  const m = /^\[data-void-skin="([a-z0-9-]+)"\]\s*\{([^{}]*)\}$/.exec(text);
  if (!m) throw new Error('a skin is one rule, `[data-void-skin="name"] { … }`, of custom properties: no other selector, no at-rule, nothing that names a component');
  const [, name, body] = m;
  if (expectedName && name !== expectedName) throw new Error(`the selector says data-void-skin="${name}" but the skin is called ${expectedName}`);
  const declarations = [];
  for (const part of body.split(';')) {
    const decl = part.trim();
    if (!decl) continue;
    const d = /^(--[\w-]+)\s*:\s*([\s\S]+)$/.exec(decl);
    if (!d) throw new Error(`a skin may only assign tokens; found \`${decl.slice(0, 60)}\``);
    const prop = d[1];
    if (!prop.startsWith('--void-') && !prop.startsWith(`--_void-${name}-`)) throw new Error(`${prop}: a skin assigns --void-* tokens; its own working values are named --_void-${name}-*`);
    declarations.push([prop, d[2].trim().replace(/\s+/g, ' ')]);
  }
  if (!declarations.length) throw new Error('the skin assigns no token');
  return { name, declarations };
}

/** The declarations of a skin as an object (for evaluation; the last assignment wins). */
export const skinTokens = (skin) => Object.fromEntries(skin.declarations);

// ── Writing a skin ───────────────────────────────────────────────────

/**
 * What a skin assigns on a thing that lies over the page (a drawer, a menu), as
 * [name, value] pairs: the fills the theme computes again there, where the
 * skin has its own, and every token of the skin made from one of them or from
 * --void-color-bg. The rest inherits, and so do the skin's private working
 * values: a token made from one keeps the colour it has on the page.
 *
 * --void-color-bg is --void-float-surface there. A skin may make that fill from
 * the page or a container, which would be a circle, so for the fill itself
 * those are written out as they are on the page.
 */
export function floatDeclarations({ declarations }, { floatTokens }) {
  const own = Object.fromEntries(declarations);
  const formula = { ...floatTokens, ...own };
  delete formula[UNDER];
  const refs = (value) => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]);
  const reaches = (name, throughPrivate = false, seen = new Set()) => {
    if (name === UNDER) return true;
    if (seen.has(name) || !(name in formula) || (!throughPrivate && name.startsWith('--_void-'))) return false;
    seen.add(name);
    return refs(formula[name]).some((r) => reaches(r, throughPrivate, seen));
  };
  const onPage = (value) => value.replace(/var\(\s*(--[\w-]+)\s*\)/g, (whole, name) => (name === UNDER ? own[UNDER] ?? 'var(--void-color-page)' : reaches(name, true) ? onPage(formula[name]) : whole));
  const out = [];
  for (const [name, value] of declarations) {
    if (name === BAR) continue;
    if (name === UNDER) out.push([UNDER, 'var(--void-float-surface)']);
    else if (name === '--void-float-surface' || name === '--void-color-bg-elevated') { if (reaches(name, true)) out.push([name, onPage(value)]); }
    else if (name in floatTokens || reaches(name)) out.push([name, value]);
  }
  return out;
}

/**
 * What a skin assigns on the content of a filled banner or alert, as [name, value]
 * pairs. The theme gives that content the colours of the notice, and the skin gives
 * way to them, as on a surface: its colours are left out and its component colour
 * tokens reset. What it makes from those colours (a shadow or a rule in the text
 * colour) is computed again. Everything else inherits.
 */
export function noticeDeclarations({ declarations }, { noticeTokens }) {
  const own = Object.fromEntries(declarations.filter(([name]) => name.startsWith('--_void-')));
  const given = new Set(noticeTokens);
  const reaches = (value, seen = new Set()) => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].some(([, name]) => {
    if (given.has(name)) return true;
    if (seen.has(name) || !(name in own)) return false;
    return reaches(own[name], seen.add(name));
  });
  const out = [];
  for (const [name, value] of declarations) {
    if (isSurfaceOwned(name)) continue;
    if (isColourName(name) && !name.startsWith('--_void-')) out.push([name, 'initial']);
    else if (reaches(value) || (given.has(name) && !name.endsWith('-color'))) out.push([name, value]);
  }
  return out;
}

/**
 * The stylesheet of a skin.
 *
 * `scope` is the result of scopes(). Four rules: everything, on the skin's
 * element and on every page scope under it; on the surfaces under it, the
 * structure only, with the skin's component colour tokens reset so the
 * surface's own colours show; on what lies over the page, the fills
 * computed from its own surface (floatDeclarations); and on the content of a
 * filled notice, what is made from its colours (noticeDeclarations). The last has
 * no specificity, so a scope that is itself a child of the notice wins over it.
 */
export function skinCss(skin, scope) {
  const { name, declarations } = skin;
  const at = `[data-void-skin="${name}"]`;
  const body = (list) => list.map(([p, v]) => `  ${p}: ${v};`).join('\n');
  const onSurface = [];
  for (const [prop, value] of declarations) {
    if (prop.startsWith('--_void-')) onSurface.push([prop, value]);
    else if (isSurfaceOwned(prop)) continue;
    else if (isColourName(prop)) onSurface.push([prop, 'initial']);
    else onSurface.push([prop, value]);
  }
  let css = `${at}${scope.page.length ? `,\n${at} :where(${scope.page.join(', ')})` : ''} {\n${body(declarations)}\n}\n`;
  if (scope.surface.length && onSurface.length) css += `\n${at}:where(${scope.surface.join(', ')}),\n${at} :where(${scope.surface.join(', ')}) {\n${body(onSurface)}\n}\n`;
  const onFloat = floatDeclarations(skin, scope);
  if (onFloat.length) css += `\n${at} ${scope.float} {\n${body(onFloat)}\n}\n`;
  const onNotice = noticeDeclarations(skin, scope);
  if (onNotice.length) css += `\n:where(${at} ${scope.notice}) {\n${body(onNotice)}\n}\n`;
  return css;
}
