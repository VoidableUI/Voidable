// SPDX-License-Identifier: MIT

export const defaultModelViewerMessages = {
  model: '3D model',
  loading: 'Loading model…',
  /** `{height}` and `{total}` are numbers in the page's language. */
  built: 'Built to {height} of {total} mm',
  incomplete: 'Some of this model could not be read.',
  FETCH_FAILED: 'Could not load this model.',
  UNSUPPORTED_FORMAT: 'This kind of file cannot be shown here.',
  PARSE_FAILED: 'Could not read this model.',
  EMPTY_MODEL: 'This model has nothing in it.',
  TOO_LARGE: 'This file is too large to show here.',
  WEBGL_UNAVAILABLE: 'This browser cannot show 3D graphics.',
  CONTEXT_LOST: 'The browser stopped the 3D view.',
} as const;

export type ModelViewerMessageKey = keyof typeof defaultModelViewerMessages;
export type ModelViewerMessageTable = Record<ModelViewerMessageKey, string>;

function registry(): Map<string, Partial<ModelViewerMessageTable>> {
  const key = Symbol.for('@voidable/model-viewer:messages');
  const g = globalThis as Record<PropertyKey, unknown>;
  return (g[key] ??= new Map()) as Map<string, Partial<ModelViewerMessageTable>>;
}

/** Adds or overrides messages for a BCP 47 locale. Call it before the elements it applies to render. */
export function registerModelViewerMessages(locale: string, messages: Partial<ModelViewerMessageTable>): void {
  const tag = locale.trim().toLowerCase();
  if (tag) registry().set(tag, { ...registry().get(tag), ...messages });
}

export const langOf = (el: Element): string => el.closest('[lang]')?.getAttribute('lang')?.trim().toLowerCase() || 'en';

export function modelViewerMsg(el: Element, key: ModelViewerMessageKey): string {
  const lang = langOf(el);
  for (const tag of [lang, lang.split('-')[0]!, 'en']) {
    const value = registry().get(tag)?.[key];
    if (value) return value;
  }
  return defaultModelViewerMessages[key];
}
