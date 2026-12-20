import { peekValue, ResolvedBinding, type ComponentNode, type NodeProps } from '@a2ui/web_core';

export function readProps(node: ComponentNode): NodeProps {
  return peekValue(node.props) ?? {};
}

export function unwrapValue<T = unknown>(val: unknown): T | undefined {
  return val instanceof ResolvedBinding ? (val.value as T) : (val as T | undefined);
}

export function unwrapString(val: unknown, fallback = ''): string {
  const v = unwrapValue(val);
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}

export function unwrapBoolean(val: unknown, fallback = false): boolean {
  const v = unwrapValue(val);
  if (typeof v === 'boolean') return v;
  return fallback;
}

export function unwrapNumber(val: unknown): number | undefined {
  const v = unwrapValue(val);
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

export function unwrapStringArray(val: unknown): string[] {
  const v = unwrapValue(val);
  if (!Array.isArray(v)) return [];
  return v.filter((item): item is string => typeof item === 'string');
}
