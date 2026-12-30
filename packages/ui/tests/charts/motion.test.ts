// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { durationToken, numberToken } from '../../src/components/charts/motion.js';

const NAME = '--void-duration-chart-enter';

function styleWith(value: string | null): CSSStyleDeclaration {
  const el = document.createElement('div');
  if (value !== null) el.style.setProperty(NAME, value);
  document.body.append(el);
  return getComputedStyle(el);
}

afterEach(() => document.body.replaceChildren());

describe('durationToken', () => {
  it.each([
    ['700ms', 700],
    ['.7s', 700],
    ['0.7s', 700],
    ['1s', 1000],
    ['.04s', 40],
    ['1e3ms', 1000],
    ['700MS', 700],
    ['.7S', 700],
    ['  .7s ', 700],
    ['700', 700],
    ['0', 0],
    ['0s', 0],
    ['0ms', 0],
  ])('reads "%s" as %d milliseconds', (value, ms) => {
    expect(durationToken(styleWith(value), NAME, 123)).toBeCloseTo(ms, 6);
  });

  it.each([[null], [''], ['none'], ['s'], ['.s'], ['700px'], ['7 s'], ['calc(.7s * 2)']])('gives the fallback for %j', (value) => {
    expect(durationToken(styleWith(value), NAME, 123)).toBe(123);
  });
});

describe('numberToken', () => {
  it.each([
    ['0', 0],
    ['.5', 0.5],
    ['', 1],
    ['none', 1],
  ])('reads "%s" as %d', (value, n) => {
    expect(numberToken(styleWith(value), NAME, 1)).toBe(n);
  });
});
