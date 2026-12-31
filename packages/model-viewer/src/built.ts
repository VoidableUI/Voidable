// SPDX-License-Identifier: MIT
//
// `built-height`: millimetres above the plate, or a share of the height of the model.

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/** The number of a value and whether it is a share in percent, or null when it is neither. */
export function readBuilt(value: unknown): { value: number; percent: boolean } | null {
  if (typeof value === 'number') return Number.isNaN(value) ? null : { value, percent: false };
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const percent = text.endsWith('%');
  const number = percent ? text.slice(0, -1).trimEnd() : text;
  return NUMBER.test(number) ? { value: Number(number), percent } : null;
}

/** How much of `total` millimetres is built, from none to all of it. Null: the value says nothing. */
export function builtHeightOf(value: unknown, total: number): { height: number; total: number } | null {
  const built = readBuilt(value);
  if (!built) return null;
  const height = built.percent ? (total * built.value) / 100 : built.value;
  return { height: Math.min(total, Math.max(0, height)), total };
}

/** A number arrives as one; a percentage, and what is neither, as the text it is. */
export const builtConverter = {
  fromAttribute(text: string | null): number | string | null {
    if (text === null) return null;
    const built = readBuilt(text);
    return built && !built.percent ? built.value : text.trim();
  },
  toAttribute: (value: unknown): string | null => (value === null || value === undefined ? null : String(value)),
};
