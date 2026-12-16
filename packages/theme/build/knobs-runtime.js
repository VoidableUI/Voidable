// SPDX-License-Identifier: MIT
//
// Reading theme configuration you do not control (an organisation's default
// look, a user's own choices) and applying it to an element. Published as
// `@voidable/theme/knobs.js`: scripts/export-tokens.mjs writes build/knobs.js,
// the names of the shipped themes and skins, and this file into one module
// with no imports, for the browser and for Node.
//
// No module-scoped mutable state (the module may be shared across Module
// Federation remotes): `knobRuntime` returns two functions over frozen lists,
// and what applyKnobs set is read back from the element, not remembered.
import { fromParams, knobs, parseKnob } from './knobs.js';

/** Parameters of a builder link that are about the preview, not the theme. Ignored, not rejected. */
const VIEW = ['name', 'screen', 'scheme', 'device'];
const MAX_SHOWN = 200;

/**
 * The two functions for a given set of shipped theme and skin names.
 * `themes` and `skins` are the values `data-void-theme` and `data-void-skin`
 * may take.
 */
export function knobRuntime({ themes, skins }) {
  const themeList = Object.freeze([...themes]);
  const skinList = Object.freeze([...skins]);
  const byKey = (key) => knobs.find((k) => k.param === key || k.name === key);
  const shown = (v) => {
    const s = typeof v === 'string' ? v : typeof v === 'number' ? String(v) : Object.prototype.toString.call(v);
    return s.length > MAX_SHOWN ? `${s.slice(0, MAX_SHOWN)}…` : s;
  };

  /** A number or a length clamped to the knob's range and snapped to its step, as canonical CSS text. */
  function fit(knob, canonical) {
    if (knob.type === 'fontFamily') return canonical;
    let n = parseFloat(canonical);
    if (knob.pill && n >= knob.pill.from) return parseKnob(knob, String(knob.pill.value));
    n = Math.min(knob.max, Math.max(knob.min, n));
    n = knob.min + Math.round((n - knob.min) / knob.step) * knob.step;
    n = Math.min(knob.max, Math.round(n * 1e6) / 1e6);
    return parseKnob(knob, String(n));
  }

  /** Every entry of the input as [key, value] pairs of strings, the knobs given by their link parameter. */
  function entries(input, rejected) {
    if (input == null) return [];
    if (typeof input === 'string') {
      const s = input.trim();
      const q = s.indexOf('?');
      if (q >= 0) return [...new URLSearchParams(s.slice(q + 1).split('#')[0])];
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || s.startsWith('/')) return [];
      return [...new URLSearchParams(s.replace(/^#/, ''))];
    }
    if (typeof input !== 'object') {
      rejected.push({ key: '(input)', value: shown(input), reason: 'not a link, URLSearchParams or { theme, skin, knobs } object' });
      return [];
    }
    // URL and URLSearchParams by shape, so one from another realm (an iframe, a Node polyfill) works too.
    if (typeof input.searchParams === 'object' && input.searchParams && typeof input.href === 'string') return [...new URLSearchParams(String(input.search))];
    if (typeof input.getAll === 'function' && typeof input.entries === 'function') return [...new URLSearchParams(String(input))];
    const out = [];
    for (const [key, value] of Object.entries(input)) {
      if (key === 'theme' || key === 'skin') {
        if (value === undefined || value === null || value === '') continue;
        if (typeof value === 'string') out.push([key, value]);
        else rejected.push({ key, value: shown(value), reason: 'not a string' });
      } else if (key === 'knobs') {
        if (value == null) continue;
        if (typeof value !== 'object' || Array.isArray(value)) {
          rejected.push({ key, value: shown(value), reason: 'not an object of knob values' });
          continue;
        }
        for (const [name, v] of Object.entries(value)) {
          const knob = byKey(name);
          if (!knob) rejected.push({ key: name, value: shown(v), reason: 'not a knob' });
          else if (v === undefined || v === null) continue;
          else if (typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))) out.push([knob.param, String(v)]);
          else rejected.push({ key: name, value: shown(v), reason: 'not a string or a finite number' });
        }
      } else if (key !== 'rejected') {
        rejected.push({ key, value: shown(value), reason: 'not theme, skin or knobs' });
      }
    }
    return out;
  }

  /**
   * Read untrusted theme configuration. Never throws; never returns CSS it
   * did not write itself. See the d.ts for the shapes.
   */
  function parseKnobs(input) {
    const rejected = [];
    const result = { theme: undefined, skin: undefined, knobs: {}, rejected };
    let pairs;
    try {
      pairs = entries(input, rejected);
    } catch {
      rejected.push({ key: '(input)', value: '', reason: 'could not be read' });
      return result;
    }
    // The first of each key is the one a link means (URLSearchParams.get).
    const first = new URLSearchParams();
    for (const [key, value] of pairs) {
      if (first.has(key)) rejected.push({ key, value: shown(value), reason: 'given more than once; the first is used' });
      else first.append(key, value);
    }
    // fromParams reads the link exactly as the builder does. The themes are
    // passed with no values, so `knobs` holds only what the input set.
    const read = fromParams(first, {}, Object.fromEntries(themeList.map((t) => [t, {}])));
    for (const [key, value] of first) {
      const knob = byKey(key);
      if (key === 'theme') {
        if (read.theme) result.theme = read.theme;
        else rejected.push({ key, value: shown(value), reason: `not a theme that ships (${themeList.join(', ')})` });
      } else if (key === 'skin') {
        if (read.skin && skinList.includes(read.skin)) result.skin = read.skin;
        else rejected.push({ key, value: shown(value), reason: `not a skin that ships (${skinList.join(', ')})` });
      } else if (knob) {
        const parsed = read.values[knob.name];
        if (parsed === undefined) rejected.push({ key, value: shown(value), reason: knob.type === 'fontFamily' ? 'not a font-family list or a font key' : `not a number${knob.unit ? ` or a length in ${knob.unit}` : ''}` });
        else result.knobs[knob.name] = fit(knob, parsed);
      } else if (!VIEW.includes(key)) {
        rejected.push({ key, value: shown(value), reason: 'not a knob' });
      }
    }
    return result;
  }

  /**
   * Set the configuration on an element: the knobs as inline custom
   * properties, with data-void-theme (and data-void-skin). Replaces what an
   * earlier call set; an empty configuration removes it.
   */
  function applyKnobs(element, parsed) {
    const { theme, skin, knobs: values } = parseKnobs(parsed);
    for (const k of knobs) element.style.removeProperty(k.name);
    for (const [name, value] of Object.entries(values)) element.style.setProperty(name, value);
    if (element.getAttribute('style') === '') element.removeAttribute('style');
    if (skin) element.setAttribute('data-void-skin', skin);
    else element.removeAttribute('data-void-skin');
    // Derived tokens are recomputed only where data-void-theme is present.
    if (theme) element.setAttribute('data-void-theme', theme);
    else if (skin || Object.keys(values).length) element.setAttribute('data-void-theme', '');
    else element.removeAttribute('data-void-theme');
    return element;
  }

  return { parseKnobs, applyKnobs };
}
