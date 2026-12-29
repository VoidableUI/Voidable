// SPDX-License-Identifier: MIT
import type { IRawGrammar } from '@shikijs/vscode-textmate';

type Load = () => Promise<{ default: IRawGrammar }>;

// Each import is written out, with a literal path, so that a bundler makes a chunk of it. The build reads this
// file to know which grammars to write (scripts/grammars.mjs).
const css: Load = () => import('./grammars/css.grammar.js');
const javascript: Load = () => import('./grammars/javascript.grammar.js');
const html: Load = () => import('./grammars/html.grammar.js');
const shell: Load = () => import('./grammars/shellscript.grammar.js');
const yaml: Load = () => import('./grammars/yaml.grammar.js');

interface Language {
  /** The language's own grammar first, then those of the languages it embeds. */
  load: readonly Load[];
  /** Other names for it: what people write in `language`, which are also its file extensions. */
  names?: readonly string[];
  /** Interpreters in a `#!` line, when they are not one of the names. Version numbers are ignored. */
  interpreters?: readonly string[];
  /** Whole file names, in lower case. */
  files?: readonly string[];
}

const LANGUAGES = {
  bash: {
    load: [shell],
    names: ['shell', 'shellscript', 'ksh'],
    interpreters: ['dash', 'ash'],
    files: ['.bashrc', '.bash_profile', '.bash_aliases', '.profile', 'pkgbuild'],
  },
  sh: { load: [shell] },
  zsh: { load: [shell], files: ['.zshrc', '.zshenv', '.zprofile'] },
  fish: { load: [() => import('./grammars/fish.grammar.js')] },
  python: { load: [() => import('./grammars/python.grammar.js')], names: ['py', 'pyi', 'pyw'], interpreters: ['pypy', 'uv'] },
  go: { load: [() => import('./grammars/go.grammar.js')], names: ['golang'] },
  rust: { load: [() => import('./grammars/rust.grammar.js')], names: ['rs'], interpreters: ['rust-script'] },
  typescript: {
    load: [() => import('./grammars/typescript.grammar.js')],
    names: ['ts', 'mts', 'cts'],
    interpreters: ['deno', 'ts-node'],
  },
  tsx: { load: [() => import('./grammars/tsx.grammar.js')] },
  javascript: { load: [javascript], names: ['js', 'mjs', 'cjs', 'jsx'], interpreters: ['node', 'nodejs', 'bun'] },
  json: { load: [() => import('./grammars/json.grammar.js')], names: ['jsonc', 'webmanifest'] },
  yaml: { load: [yaml], names: ['yml'] },
  toml: { load: [() => import('./grammars/toml.grammar.js')], files: ['cargo.lock', 'uv.lock', 'poetry.lock'] },
  html: { load: [html, javascript, css], names: ['htm'] },
  css: { load: [css] },
  sql: { load: [() => import('./grammars/sql.grammar.js')] },
  dockerfile: { load: [() => import('./grammars/docker.grammar.js')], names: ['docker', 'containerfile'] },
  diff: { load: [() => import('./grammars/diff.grammar.js')], names: ['patch'] },
  markdown: { load: [() => import('./grammars/markdown.grammar.js'), yaml], names: ['md'] },
  protobuf: { load: [() => import('./grammars/proto.grammar.js')], names: ['proto'] },
  elixir: { load: [() => import('./grammars/elixir.grammar.js')], names: ['ex', 'exs'] },
  ruby: {
    load: [() => import('./grammars/ruby.grammar.js')],
    names: ['rb', 'rake', 'gemspec', 'ru'],
    files: ['gemfile', 'rakefile'],
  },
  php: { load: [() => import('./grammars/php.grammar.js'), html, javascript, css] },
  nix: { load: [() => import('./grammars/nix.grammar.js')] },
} as const satisfies Record<string, Language>;

/** A language this package has a grammar for. */
export type HighlightLanguage = keyof typeof LANGUAGES;

/** Every language this package has a grammar for. */
export const HIGHLIGHT_LANGUAGES = Object.keys(LANGUAGES) as readonly HighlightLanguage[];

const byName = new Map<string, HighlightLanguage>();
const byInterpreter = new Map<string, HighlightLanguage>();
const byFile = new Map<string, HighlightLanguage>();
for (const id of HIGHLIGHT_LANGUAGES) {
  const { names = [], interpreters = [], files = [] }: Language = LANGUAGES[id];
  for (const name of [id, ...names]) byName.set(name, id);
  for (const name of [id, ...names, ...interpreters]) byInterpreter.set(name, id);
  for (const name of files) byFile.set(name, id);
}

/** The grammars of a language, its own first. */
export function loadGrammars(language: HighlightLanguage): Promise<IRawGrammar[]> {
  return Promise.all(LANGUAGES[language].load.map(async (load) => (await load()).default));
}

/** The language a name means (`py` is `python`), or `null` for one this package does not have. */
export function resolveLanguage(name: string): HighlightLanguage | null {
  return byName.get(name.trim().toLowerCase()) ?? null;
}

/** Whether a language is read with the shell grammar. */
export const isShell = (language: HighlightLanguage): boolean => (LANGUAGES[language].load as readonly Load[]).includes(shell);

const base = (path: string): string => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);

/** The language a program runs: `python3.12` and `/usr/bin/python` are both `python`. */
export const resolveInterpreter = (word: string): HighlightLanguage | null =>
  byInterpreter.get(base(word).toLowerCase().replace(/[\d.]+$/, '')) ?? null;

/** The language of the `#!` line, which must be the first line. */
function fromShebang(source: string): HighlightLanguage | null {
  if (!source.startsWith('#!')) return null;
  const [first = '', second = ''] = source.slice(0, 1000).split('\n', 2);
  const words = first.slice(2).trim().split(/\s+/);
  let program = words[0] ?? '';
  if (base(program) === 'env') {
    // `env -S VAR=1 python3 -u`: the program is the first word that is neither an option nor a variable.
    program = words.slice(1).find((word) => !word.startsWith('-') && !word.includes('=')) ?? '';
  }
  if (base(program) === 'nix-shell') {
    // Its second line names the real one: `#! nix-shell -i python3 -p python3`.
    program = /^#!\s*nix-shell\s.*?-i\s+(\S+)/.exec(second)?.[1] ?? '';
  }
  return resolveInterpreter(program);
}

function fromFileName(path: string): HighlightLanguage | null {
  const name = base(path.trim()).toLowerCase();
  const known = byFile.get(name);
  if (known) return known;
  // `Dockerfile`, and `Dockerfile.dev`.
  if (/^(docker|container)file(\.|$)/.test(name)) return 'dockerfile';
  const dot = name.lastIndexOf('.');
  return dot < 0 ? null : byName.get(name.slice(dot + 1)) ?? null;
}

/**
 * The language of a file, from its `#!` line, then from its name. `null` when neither says: the content is never
 * guessed at.
 */
export function detectLanguage(source: string, fileName = ''): HighlightLanguage | null {
  return fromShebang(source) ?? fromFileName(fileName);
}
