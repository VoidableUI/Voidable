// SPDX-License-Identifier: MIT
//
// The lockdown against the real Mermaid (no mock): a diagram's own %%{init}%% directive or YAML front
// matter cannot loosen what mermaidConfig() fixes, see the browser spec for the sanitizer.
import mermaid from 'mermaid';
import { beforeEach, describe, expect, it } from 'vitest';
import { refusalReason } from '../src/limits.js';
import { mermaidConfig, SECURE_KEYS } from '../src/render.js';

const options = { themeVariables: { primaryColor: '#111111', fontFamily: 'Inter' }, maxChars: 10_000, maxEdges: 200 };

/** The configuration Mermaid would draw `source` with, after its directives and front matter. */
async function effective(source: string, config: object = mermaidConfig(options)) {
  mermaid.initialize(config);
  await mermaid.parse(source);
  return mermaid.mermaidAPI.getConfig();
}

const directive = `%%{init: {"flowchart": {"htmlLabels": true}, "htmlLabels": true, "securityLevel": "loose", "theme": "dark", "themeVariables": {"primaryColor": "#ff0000"}, "maxEdges": 100000, "dompurifyConfig": {"ADD_TAGS": ["script"]}}}%%
graph TD; A-->B`;

const nestedDirective = `%%{init: {"flowchart": {"htmlLabels": true, "useMaxWidth": false}}}%%
graph TD; A-->B`;

const frontMatter = `---
config:
  htmlLabels: true
  securityLevel: loose
  look: handDrawn
  maxTextSize: 9999999
  flowchart:
    htmlLabels: true
  themeVariables:
    primaryColor: "#ff0000"
---
graph TD; A-->B`;

describe('mermaidConfig()', () => {
  it('fixes the settings that matter and makes them secure', () => {
    const c = mermaidConfig(options);
    expect(c).toMatchObject({ startOnLoad: false, securityLevel: 'strict', htmlLabels: false, theme: 'base', look: 'classic', maxTextSize: 10_000, maxEdges: 200 });
    for (const key of ['securityLevel', 'htmlLabels', 'flowchart', 'themeCSS', 'themeVariables', 'theme', 'maxEdges', 'maxTextSize', 'dompurifyConfig']) {
      expect(c.secure).toContain(key);
    }
    expect(c.secure).toBe(SECURE_KEYS);
  });
});

describe('a diagram cannot loosen the configuration', () => {
  beforeEach(() => mermaid.initialize(mermaidConfig(options)));

  for (const [name, source] of [
    ['an %%{init}%% directive', directive],
    ['a nested flowchart.htmlLabels directive', nestedDirective],
    ['YAML front matter', frontMatter],
  ] as const) {
    it(`ignores ${name}`, async () => {
      const c = await effective(source);
      expect(c.securityLevel).toBe('strict');
      expect(c.htmlLabels).toBe(false);
      expect(c.flowchart?.htmlLabels).not.toBe(true);
      expect(c.theme).toBe('base');
      expect(c.look).toBe('classic');
      expect(c.themeCSS).toBe(mermaidConfig(options).themeCSS);
      expect(c.themeVariables?.primaryColor).toBe('#111111');
      expect(c.maxEdges).toBe(200);
      expect(c.maxTextSize).toBe(10_000);
      expect(c.dompurifyConfig?.ADD_TAGS ?? []).not.toContain('script');
    });
  }

  it('would take those overrides without the secure list (the test is real)', async () => {
    const c = await effective(nestedDirective, { ...mermaidConfig(options), secure: [] });
    expect(c.flowchart?.htmlLabels).toBe(true);
  });

  it('refuses themeCSS before Mermaid sees it, in a directive or in front matter', () => {
    expect(refusalReason('%%{init: {"themeCSS": ".node{fill:red}"}}%%\ngraph TD; A-->B')).toBe('unsafe');
    expect(refusalReason('---\nconfig:\n  themeCSS: ".node{fill:red}"\n---\ngraph TD; A-->B')).toBe('unsafe');
  });

  it('refuses escaped style statements after any line break', () => {
    for (const nl of ['\n', '\r', '\r\n', ';']) {
      expect(refusalReason(`graph TD; A-->B${nl}style A fill:\\75 rl(x)`)).toBe('unsafe');
      expect(refusalReason(`graph TD; A-->B${nl}classDef c fill:\\75 rl(x)`)).toBe('unsafe');
    }
    expect(refusalReason('graph TD; A-->B\rstyle A fill:#f00')).toBeNull();
  });
});

// sanitizeSvg() is tested in a real browser (tests/browser/specs/mermaid.spec.ts): DOMPurify does not
// sanitize faithfully under happy-dom.
