// The optional typefaces: what dist/fonts.css says and which files go beside it.
// scripts/build.mjs writes both, from the @fontsource-variable packages pinned in
// package.json, so the font files are never committed.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/** The families, under the names the theme's font stacks use. */
export const FAMILIES = [
  { name: 'Inter', pkg: '@fontsource-variable/inter', licence: 'LICENSE-Inter.txt' },
  { name: 'JetBrains Mono', pkg: '@fontsource-variable/jetbrains-mono', licence: 'LICENSE-JetBrains-Mono.txt' },
];

// Vite writes an asset below 4 KB into the stylesheet as a data: URL, which the policy
// `font-src 'self'` blocks. `?no-inline` tells it not to; servers and other bundlers ignore it.
const INLINE_BELOW = 4096;

// What text is drawn with until a typeface arrives: a font every desktop has, scaled so
// that the swap does not rewrap lines. Inter is wider than Arial by a different amount at
// each weight, so each weight has its own scale: the mean over interface text. Digits have
// one of their own, for Inter's tabular figures, because tables are where digits line up.
// JetBrains Mono and Courier New are equally wide. Firefox does not load a local font while
// the typeface before it in the stack is on its way, so there the next family is used.
const ARIAL = ['Arial', 'Liberation Sans'];
const ARIAL_BOLD = ['Arial Bold', 'Arial-BoldMT', 'Liberation Sans Bold', 'LiberationSans-Bold'];
const COURIER = ['Courier New', 'Liberation Mono'];
const COURIER_BOLD = ['Courier New Bold', 'CourierNewPS-BoldMT', 'Liberation Mono Bold', 'LiberationMono-Bold'];
const INTER = { ascent: 0.96875, descent: 0.2412 };
const JETBRAINS = { ascent: 1.02, descent: 0.3 };
const DIGITS = 'U+0030-0039';
const inter = (weight, local, scale) => [
  { family: 'Inter Fallback', weight, local, scale, metrics: INTER },
  { family: 'Inter Fallback', weight, local, scale: 1.165, metrics: INTER, range: DIGITS },
];
export const FALLBACKS = [
  ...inter('100 400', ARIAL, 1.067),
  ...inter('500', ARIAL, 1.079),
  ...inter('600', ARIAL_BOLD, 1.013),
  ...inter('700 900', ARIAL_BOLD, 1.023),
  { family: 'JetBrains Mono Fallback', weight: '100 500', local: COURIER, scale: 1, metrics: JETBRAINS },
  { family: 'JetBrains Mono Fallback', weight: '600 800', local: COURIER_BOLD, scale: 1, metrics: JETBRAINS },
];

const pct = (n) => `${+(n * 100).toFixed(2)}%`;
const fallbackFace = ({ family, weight, local, scale, metrics, range }) => `@font-face {
  font-family: '${family}';
  font-weight: ${weight};
  src: ${local.map((n) => `local('${n}')`).join(', ')};
  size-adjust: ${pct(scale)};
  ascent-override: ${pct(metrics.ascent / scale)};
  descent-override: ${pct(metrics.descent / scale)};
  line-gap-override: 0%;${range ? `
  unicode-range: ${range};` : ''}
}`;

/** A font stack with the scaled fallback after the typeface it stands in for, or null when it names neither. */
export function withFallback(stack) {
  const family = FAMILIES.find((f) => stack.startsWith(`'${f.name}',`));
  return family ? stack.replace(`'${family.name}',`, `'${family.name}', '${family.name} Fallback',`) : null;
}

const stacksOf = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--void-font-(?:sans|mono)):\s*([^;]+);/g)]
  .map(([, name, value]) => ({ name, value: withFallback(value.trim()) }))
  .filter((d) => d.value)
  .map((d) => `  ${d.name}: ${d.value};`);

/**
 * The stacks of the knobs, and of the shipped themes that set one, with the fallbacks in.
 * The doubled selectors make them win over the same knob in the same layer whichever
 * stylesheet loads first; a stack the application sets still wins, as over the theme.
 */
export function stackCss(knobs, themes) {
  const rule = (selector, css) => {
    const lines = stacksOf(css);
    return lines.length ? `${selector} {\n${lines.join('\n')}\n}` : '';
  };
  return {
    tokens: rule(':root:root', knobs),
    themes: Object.entries(themes).map(([name, css]) => rule(`[data-void-theme='${name}'][data-void-theme]`, css)).filter(Boolean).join('\n'),
  };
}

/** The @font-face rules, and the files (font files and licences) they need in `fonts/`. */
export function readFonts() {
  const faces = [];
  const files = [];
  for (const { name, pkg, licence } of FAMILIES) {
    const dir = path.dirname(require.resolve(`${pkg}/package.json`));
    const css = fs.readFileSync(path.join(dir, 'index.css'), 'utf8');
    const own = [...css.matchAll(/@font-face\s*\{[^}]*\}/g)].map(([face]) => face
      .replace(/font-family:\s*'[^']*'/, `font-family: '${name}'`)
      .replace(/url\(\.\/files\/([^)]+)\)\s*format\('[^']*'\)/, (_, file) => {
        const from = path.join(dir, 'files', file);
        files.push({ from, name: file });
        return `url('./fonts/${file}${fs.statSync(from).size <= INLINE_BELOW ? '?no-inline' : ''}') format('woff2')`;
      }));
    if (!own.length || !own.every((f) => f.includes('./fonts/') && f.includes('unicode-range') && f.includes('font-display: swap'))) {
      throw new Error(`${pkg}: index.css no longer has the shape build/fonts.js reads`);
    }
    faces.push(...own);
    files.push({ from: path.join(dir, 'LICENSE'), name: licence });
  }
  return { css: [...faces, ...FALLBACKS.map(fallbackFace)].join('\n'), files };
}
