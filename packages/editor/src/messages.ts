// SPDX-License-Identifier: MIT

export const defaultEditorMessages = {
  /** What a screen reader hears after the editor's name. */
  leave: 'Press Escape, then Tab to leave the editor.',
  /** A picture without a description. */
  picture: 'Picture',
  pictureFrom: 'From {host}',
  showPicture: 'Show picture',
  openLink: 'Open link',
  pictureFailed: "The picture can't be shown",
  /** What a block is that is shown as the text it is. */
  html: 'HTML',
  comment: 'Comment',
  footnote: 'Footnote',
  settings: 'Document settings',
  /** Any other such block, such as the target of a link. */
  markdown: 'Markdown',
} as const;

export type EditorMessageKey = keyof typeof defaultEditorMessages;
export type EditorMessageTable = Record<EditorMessageKey, string>;

function registry(): Map<string, Partial<EditorMessageTable>> {
  const key = Symbol.for('@voidable/editor:messages');
  const g = globalThis as Record<PropertyKey, unknown>;
  return (g[key] ??= new Map()) as Map<string, Partial<EditorMessageTable>>;
}

/** Adds or overrides messages for a BCP 47 locale. Call it before the elements it applies to are opened. */
export function registerEditorMessages(locale: string, messages: Partial<EditorMessageTable>): void {
  const tag = locale.trim().toLowerCase();
  if (tag) registry().set(tag, { ...registry().get(tag), ...messages });
}

export function editorMsg(el: Element, key: EditorMessageKey): string {
  const lang = el.closest('[lang]')?.getAttribute('lang')?.trim().toLowerCase() || 'en';
  for (const tag of [lang, lang.split('-')[0]!, 'en']) {
    const value = registry().get(tag)?.[key];
    if (value) return value;
  }
  return defaultEditorMessages[key];
}
