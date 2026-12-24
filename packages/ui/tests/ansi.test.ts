import { describe, it, expect } from 'vitest';
import { ansiState, readAnsi, type AnsiStyle } from '../src/ansi.js';

/** A line as [text, style] pairs. */
function read(line: string): [string, AnsiStyle | null][] {
  const { text, runs } = readAnsi(line, ansiState(), true);
  let at = 0;
  return (runs ?? [{ end: text.length, style: null }]).map((r) => [text.slice(at, (at = r.end)), r.style]);
}
const fg = (codes: string) => read(`\x1b[${codes}mx`)[0]![1]?.fg;

describe('readAnsi', () => {
  it('leaves ordinary text alone, tabs included', () => {
    expect(readAnsi('a\tb é 漢', ansiState(), true)).toEqual({ text: 'a\tb é 漢', runs: null, over: false });
  });

  it('reads the 16 colours, bright ones as the same ink', () => {
    expect([30, 31, 32, 33, 34, 35, 36, 37].map((c) => fg(String(c)))).toEqual(['grey', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']);
    expect([90, 91, 97].map((c) => fg(String(c)))).toEqual(['grey', 'red', 'white']);
  });

  it('reduces 256 colours and true colour to the nearest ink, in both notations', () => {
    expect(['38;5;9', '38;5;208', '38;5;46', '38;5;51', '38;5;21', '38;5;240', '38;5;255', '38;5;16'].map(fg)).toEqual(['red', 'orange', 'green', 'cyan', 'blue', 'grey', 'white', 'grey']);
    expect(['38;2;255;105;180', '38;2::0:128:0', '38:2::0:128:0', '38:5:226', '38;2;128;0;200'].map(fg)).toEqual(['pink', undefined, 'green', 'yellow', 'magenta']);
    expect(read('\x1b[38;5;196;1;48;5;21mx')[0]![1]).toEqual({ fg: 'red', bold: true, bg: 'blue' });
  });

  it('ignores a colour that is incomplete or out of range', () => {
    expect(['38', '38;5', '38;5;999', '38;9;1', '999'].map(fg)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it('turns styles on and off', () => {
    expect(read('\x1b[1;4;31ma\x1b[22mb\x1b[39;24mc\x1b[0md\x1b[me')).toEqual([
      ['a', { bold: true, underline: true, fg: 'red' }],
      ['b', { bold: false, dim: false, underline: true, fg: 'red' }],
      ['cde', null],
    ]);
  });

  it('drops every other sequence and control character', () => {
    expect(readAnsi('\x1b[2K\x1b[1;1Ha\x1b]0;title\x07b\x1b]8;;https://example.test\x1b\\c\x1b(Bd\x1b7e\x00\x08\x9b31mf\x1bPq#0\x1b\\g\x1b[?25h', ansiState(), true).text).toBe('abcdefg');
  });

  it('continues a sequence that a chunk cut off, wherever it was cut', () => {
    const whole = 'a\x1b[1;38;5;196mb\x1b]0;t\x07c\x1b[0md';
    for (let cut = 0; cut <= whole.length; cut++) {
      const state = ansiState();
      const one = readAnsi(whole.slice(0, cut), state, false);
      const two = readAnsi(whole.slice(cut), state, true);
      expect(one.text + two.text, `cut at ${cut}`).toBe('abcd');
      expect(state.style).toBeNull();
    }
  });

  it('drops a cut-off sequence at the end of a line, and one that never ends', () => {
    const state = ansiState();
    expect(readAnsi('a\x1b[3', state, true).text).toBe('a');
    expect(state.tail).toBe('');
    readAnsi(`\x1b]0;${'x'.repeat(5000)}`, state, false);
    expect(state.tail).toBe('');
  });

  it('lets a carriage return write over the line, but not before a newline', () => {
    const state = ansiState();
    expect(readAnsi('10%\r20%\r', state, false)).toMatchObject({ text: '20%', over: true });
    expect(readAnsi('', state, true)).toMatchObject({ text: '', over: false });
    expect(state.cr).toBe(false);
  });

  it('stays fast on hostile input', () => {
    const t = performance.now();
    for (const s of ['\x1b[', '\x1b]', '\x1b', '\x1b[1;', '\x1bP', '\x1b[ ']) readAnsi(s.repeat(50_000), ansiState(), false);
    expect(performance.now() - t).toBeLessThan(2000);
  });
});
