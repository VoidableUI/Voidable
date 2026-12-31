import { describe, expect, it, vi } from 'vitest';
import { builtHeightOf, readBuilt } from '../src/built.js';
import '../src/index.js';

describe('built-height', () => {
  it('reads millimetres and percentages', () => {
    expect([12.4, '12.4', ' .5 ', '1e1', -2, Infinity].map((v) => builtHeightOf(v, 40)?.height)).toEqual([12.4, 12.4, 0.5, 10, 0, 40]);
    expect(['25%', '25 %', '0%', '120%'].map((v) => builtHeightOf(v, 40)?.height)).toEqual([10, 10, 0, 40]);
  });

  it('is not set by anything else', () => {
    for (const value of ['', '%', 'half', '12mm', '1,5', '0x10', Number.NaN, null, undefined, {}]) expect(readBuilt(value)).toBeNull();
  });

  it('reports a value that is neither, and only that', async () => {
    const key = Symbol.for('voidable.dev');
    const report = vi.fn();
    (globalThis as Record<symbol, unknown>)[key] = { report };
    try {
      document.body.innerHTML = '<void-model-viewer built-height="12"></void-model-viewer>';
      const el = document.querySelector('void-model-viewer')!;
      await el.updateComplete;
      expect(el.builtHeight).toBe(12);
      el.setAttribute('built-height', '38%');
      await el.updateComplete;
      expect(el.builtHeight).toBe('38%');
      el.removeAttribute('built-height');
      await el.updateComplete;
      expect(el.builtHeight).toBeNull();
      expect(report).not.toHaveBeenCalled();
      el.setAttribute('built-height', 'half');
      await el.updateComplete;
      expect(report).toHaveBeenCalledWith(expect.objectContaining({ subject: 'built-height', message: expect.stringContaining('"half"') }));
    } finally {
      delete (globalThis as Record<symbol, unknown>)[key];
      document.body.innerHTML = '';
    }
  });
});
