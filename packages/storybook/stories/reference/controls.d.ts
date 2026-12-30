type State = { id: string; caption: string; markup: string; rest?: string };
export function controlsOf(manifest: unknown): { tag: string; form: boolean; markup: string; states: State[] }[];
export function statesPage(manifest: unknown, group: string): string;
export function withAttributes(markup: string, tag: string, attributes: string): string;
export const SAMPLES: Record<string, string>;
export const STATE_ATTRIBUTES: Record<string, string>;
export const STATE_PAGES: Record<string, { title: string; text: string }>;
export const COVERING: Record<string, string>;
