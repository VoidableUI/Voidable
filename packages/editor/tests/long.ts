// SPDX-License-Identifier: MIT
//
// Long texts for the measurements, always the same ones.
const WORDS = 'every change starts with a drawing and ends with a release that someone can read about in the notes while the next one is already on its way through the tests'.split(' ');

function make(seed: number) {
  let state = seed;
  const pick = (below: number) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return state % below;
  };
  const words = (count: number) => {
    const out: string[] = [];
    for (let i = 0; i < count; i++) {
      const word = WORDS[pick(WORDS.length)]!;
      const kind = pick(24);
      out.push(kind === 0 ? `**${word}**` : kind === 1 ? `_${word}_` : kind === 2 ? `\`${word}\`` : kind === 3 ? `[${word}](https://example.com/${word})` : word);
    }
    return out.join(' ');
  };
  return { pick, words };
}

/** About 1 MB of everything. */
export function long(size = 1_000_000): string {
  const { pick, words } = make(7);
  const out: string[] = [];
  let length = 0;
  for (let i = 0; length < size; i++) {
    const kind = pick(12);
    let block: string;
    if (i % 12 === 0) block = `${'#'.repeat(1 + pick(3))} ${words(5)}`;
    else if (kind < 6) block = `${words(45)}.`;
    else if (kind === 6) block = Array.from({ length: 5 }, () => `- ${words(9)}`).join('\n');
    else if (kind === 7) block = Array.from({ length: 4 }, (_, n) => `${n + 1}. ${words(8)}\n   - ${words(5)}`).join('\n');
    else if (kind === 8) block = Array.from({ length: 4 }, () => `- [${pick(2) ? 'x' : ' '}] ${words(6)}`).join('\n');
    else if (kind === 9) block = `\`\`\`js\n${Array.from({ length: 8 }, (_, n) => `const value${n} = ${pick(1000)};`).join('\n')}\n\`\`\``;
    else if (kind === 10) block = `> ${words(20)}`;
    else block = table(5, words);
    out.push(block);
    length += block.length + 2;
  }
  return `${out.join('\n\n')}\n`;
}

const table = (rows: number, words: (count: number) => string) => `| Name | What it is | State |\n| --- | --- | --- |\n${Array.from({ length: rows }, () => `| ${words(2)} | ${words(5)} | ${words(1)} |`).join('\n')}`;

/** 5,000 lines, most of them rows of tables. */
export function tables(lines = 5000): string {
  const { words } = make(11);
  const out: string[] = [];
  let count = 0;
  while (count < lines) {
    const block = `## ${words(4)}\n\n${words(25)}.\n\n${table(20, words)}\n`;
    out.push(block);
    count += block.split('\n').length;
  }
  return out.join('\n');
}
