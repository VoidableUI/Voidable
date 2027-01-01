// SPDX-License-Identifier: MIT
//
// Lazy-loaded, locked-down Mermaid rendering.

/** Settings a diagram's own front matter or %%{init}%% directive must not override. */
export const SECURE_KEYS = [
  'secure',
  'securityLevel',
  'startOnLoad',
  'maxTextSize',
  'maxEdges',
  'suppressErrorRendering',
  'htmlLabels',
  'flowchart',
  'theme',
  'look',
  'themeCSS',
  'themeVariables',
  'fontFamily',
  'altFontFamily',
  'dompurifyConfig',
];

export interface RenderOptions {
  themeVariables: Record<string, string | boolean>;
  maxChars: number;
  maxEdges: number;
}

/** Mermaid's configuration is global, so every copy of this module shares one queue. */
interface Queue {
  tail: Promise<unknown>;
  sequence: number;
}

function queue(): Queue {
  const key = Symbol.for('@voidable/mermaid:queue');
  const g = globalThis as Record<PropertyKey, unknown>;
  return (g[key] ??= { tail: Promise.resolve(), sequence: 0 }) as Queue;
}

export function mermaidConfig({ themeVariables, maxChars, maxEdges }: RenderOptions) {
  return {
    startOnLoad: false,
    securityLevel: 'strict' as const,
    suppressErrorRendering: true,
    htmlLabels: false,
    maxTextSize: maxChars,
    maxEdges,
    secure: SECURE_KEYS,
    theme: 'base' as const,
    // Flat shapes: the default look of Mermaid 12 casts shadows, and nothing in the page flow has one.
    look: 'classic' as const,
    // Labels are measured in <body> and drawn in the element: the same ligatures in both, or a label outgrows its box.
    themeCSS: 'text, tspan { font-variant-ligatures: var(--void-ligatures); }',
    themeVariables,
  };
}

/** Renders `source` to a sanitized SVG, as nodes. Rejects on a parse or render error. */
export function renderDiagram(source: string, options: RenderOptions): Promise<DocumentFragment> {
  const q = queue();
  const task = q.tail.then(async () => {
    const [{ default: mermaid }, { sanitizeSvg }] = await Promise.all([import('mermaid'), import('./sanitize.js')]);
    mermaid.initialize(mermaidConfig(options));
    const id = `void-mermaid-svg-${Date.now().toString(36)}-${++q.sequence}`;
    try {
      const { svg } = await mermaid.render(id, source);
      return sanitizeSvg(svg);
    } finally {
      // A failed render can leave its working nodes on <body>.
      for (const stray of [id, `d${id}`, `i${id}`]) document.getElementById(stray)?.remove();
    }
  });
  q.tail = task.catch(() => {});
  return task;
}
