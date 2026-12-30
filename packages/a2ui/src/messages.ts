export const defaultA2uiMessages = {
  'modal.defaultTitle': 'Dialog',
  'password.blocked': 'Password input is disabled by default',
  'lookup.failed': 'This couldn’t be looked up. You can try again.',
  'error.invalidPayload': 'Invalid A2UI payload',
  'error.blockedUrl': 'Blocked unsafe media URL',
  'error.invalidSvgPath': 'Blocked invalid or oversized SVG path',
  'error.maxDepth': 'Maximum A2UI tree depth exceeded',
  'error.maxNodes': 'Maximum A2UI node count exceeded',
} as const;

export type A2uiMessageKey = keyof typeof defaultA2uiMessages;
export type A2uiMessageTable = Record<A2uiMessageKey, string>;

const REGISTRY_KEY = Symbol.for('@voidable/a2ui/messages');

function getRegistry(): Map<string, Partial<A2uiMessageTable>> {
  const g = globalThis as Record<PropertyKey, unknown>;
  let map = g[REGISTRY_KEY] as Map<string, Partial<A2uiMessageTable>> | undefined;
  if (!map) {
    map = new Map<string, Partial<A2uiMessageTable>>();
    g[REGISTRY_KEY] = map;
  }
  return map;
}

/**
 * Register or override localized renderer messages for a BCP 47 locale tag
 * (shared across module instances via `globalThis`).
 */
export function registerA2uiMessages(
  locale: string,
  messages: Partial<A2uiMessageTable>,
): void {
  const normalized = locale.trim().toLowerCase();
  if (!normalized) return;
  const registry = getRegistry();
  registry.set(normalized, { ...registry.get(normalized), ...messages });
}

function closestLang(el: Element | null | undefined): string {
  let cur: Element | null = el ?? null;
  while (cur) {
    const lang = cur.getAttribute('lang')?.trim();
    if (lang) return lang.toLowerCase();
    cur = cur.parentElement;
  }
  if (typeof document !== 'undefined') {
    const docLang = document.documentElement?.getAttribute('lang')?.trim();
    if (docLang) return docLang.toLowerCase();
  }
  return 'en';
}

/** Look up a localized renderer string using the element's closest `lang`. */
export function a2uiMsg(el: Element | null | undefined, key: A2uiMessageKey): string {
  const lang = closestLang(el);
  const registry = getRegistry();
  const candidates = [lang];
  const base = lang.split('-')[0];
  if (base && base !== lang) candidates.push(base);
  candidates.push('en');

  for (const tag of candidates) {
    const val = registry.get(tag)?.[key];
    if (typeof val === 'string' && val.length > 0) return val;
  }
  return defaultA2uiMessages[key];
}
