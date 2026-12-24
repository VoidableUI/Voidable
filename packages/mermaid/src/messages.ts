// SPDX-License-Identifier: MIT

export const defaultMermaidMessages = {
  diagram: 'Diagram',
  copy: 'Copy code',
  copied: 'Copied',
  copyFailed: 'Could not copy',
  tooLarge: 'Diagram is too large to render.',
  unsafe: 'Diagrams that load images or external styles are not rendered.',
  render: 'Could not render this diagram.',
} as const;

export type MermaidMessageKey = keyof typeof defaultMermaidMessages;
export type MermaidMessageTable = Record<MermaidMessageKey, string>;

function registry(): Map<string, Partial<MermaidMessageTable>> {
  const key = Symbol.for('@voidable/mermaid:messages');
  const g = globalThis as Record<PropertyKey, unknown>;
  return (g[key] ??= new Map()) as Map<string, Partial<MermaidMessageTable>>;
}

/** Adds or overrides messages for a BCP 47 locale. Call it before the elements it applies to render. */
export function registerMermaidMessages(locale: string, messages: Partial<MermaidMessageTable>): void {
  const tag = locale.trim().toLowerCase();
  if (tag) registry().set(tag, { ...registry().get(tag), ...messages });
}

export function mermaidMsg(el: Element, key: MermaidMessageKey): string {
  const lang = el.closest('[lang]')?.getAttribute('lang')?.trim().toLowerCase() || 'en';
  for (const tag of [lang, lang.split('-')[0]!, 'en']) {
    const value = registry().get(tag)?.[key];
    if (value) return value;
  }
  return defaultMermaidMessages[key];
}
