// SPDX-License-Identifier: MIT
//
// The language of a heredoc in shell code. The shell grammar says where one begins and ends; this reads the tokens it
// gives for the opening line, so that a comment or a quoted string is never taken for a command or a file.
import type { IToken } from '@shikijs/vscode-textmate';
import { detectLanguage, isShell, resolveInterpreter, resolveLanguage, type HighlightLanguage } from './languages.js';

/** What the line that opens a heredoc says of its body. */
export interface Heredoc {
  language: HighlightLanguage | null;
  /** `<<-`: the tabs a line starts with are not part of the body. */
  indent: boolean;
}

/** The scope the shell grammar gives everything in a body. */
const BODY = /^string\.(?:un)?quoted\.heredoc\./;
const isBody = ({ scopes }: IToken): boolean => scopes.some((scope) => BODY.test(scope));

/** The scopes of `$(...)` and of backquotes. */
const SUBSHELL = /^(?:meta\.scope\.subshell|string\.interpolated\.backtick)/;

/** Whether a line of shell is in a heredoc's body. The delimiter that ends it is not. */
export const inBody = (tokens: readonly IToken[]): boolean => tokens.length > 0 && isBody(tokens[0]!);

interface Command {
  words: string[];
  /** The file its output goes to. */
  output?: string;
  /** The command its output is piped to. */
  next?: Command;
}

/** Reads the words of commands. One for the line, and one more inside each `$(...)`. */
class Reader {
  command: Command = { words: [] };
  /** What the next word is, when it is not a word of the command. */
  redirect: 'output' | 'other' | null = null;
  private _word: string | null = null;

  constructor(readonly closedBy = '') {}

  /** Goes on with a word, or begins one. */
  add(text: string): void {
    this._word = (this._word ?? '') + text;
  }

  endWord(): void {
    if (this._word === null) return;
    if (this.redirect === 'output') this.command.output = this._word;
    else if (!this.redirect) this.command.words.push(this._word);
    this._word = this.redirect = null;
  }

  endCommand(piped = false): void {
    this.endWord();
    this.redirect = null;
    const next: Command = { words: [] };
    if (piped) this.command.next = next;
    this.command = next;
  }
}

/** The heredoc a line of shell opens, given its tokens. Of two on one line it is the first, as the grammar has it. */
export function openedHeredoc(line: string, tokens: readonly IToken[]): Heredoc | null {
  const readers = [new Reader()];
  let command: Command | undefined;
  let indent = false;
  let quoted = false;
  let delimiter = '';
  /** The number before a `>`: 2 is not the output. */
  let descriptor = '';
  for (const token of tokens) {
    const text = line.slice(token.startIndex, token.endIndex);
    // A quote around a `$(...)` does not count inside it.
    const scopes = token.scopes.slice(token.scopes.map((scope) => SUBSHELL.test(scope)).lastIndexOf(true) + 1);
    const is = (...names: string[]): boolean => scopes.some((scope) => names.some((name) => scope.startsWith(name)));
    const reader = readers.at(-1)!;
    if (is('comment')) break;
    // In a body that has no language of its own.
    if (isBody(token)) continue;
    if (is('keyword.operator.heredoc')) {
      reader.endWord();
      if (!command) indent = text === '<<-';
      command ??= reader.command;
    } else if (is('punctuation.definition.string.heredoc')) {
      // The delimiter that ends a body comes before any command.
      if (!command || delimiter) continue;
      if (is('punctuation.definition.string.heredoc.quote')) quoted = true;
      else delimiter = text;
    } else if (is('keyword.operator.redirect')) {
      reader.endWord();
      if (/^\d+$/.test(text)) {
        descriptor = text;
        continue;
      }
      // `>&2` names no file.
      if (/[<>]$/.test(text)) reader.redirect = /^>>?$/.test(text) && /^1?$/.test(descriptor) ? 'output' : 'other';
    } else if (text === reader.closedBy && is('punctuation')) {
      reader.endWord();
      readers.pop();
    } else if (/^(?:[$<>]?\(|`)$/.test(text) && is('punctuation')) {
      // Part of a word, which may go on after it.
      if (text !== '(') reader.add('');
      readers.push(new Reader(text === '`' ? '`' : ')'));
    } else if (is('string.quoted')) reader.add(is('punctuation.definition.string') ? '' : text);
    else if (is('keyword.operator.pipe')) reader.endCommand(true);
    else if (is('punctuation.separator.statement', 'punctuation.terminator.statement', 'punctuation.definition.group', 'keyword.control', 'keyword.operator.pattern')) {
      reader.endCommand();
    } else if (is('constant.character.escape')) reader.add(text.slice(1));
    else {
      for (const part of text.split(/(\s+)/)) {
        if (/^\s/.test(part)) reader.endWord();
        else if (part) reader.add(part);
      }
    }
    descriptor = '';
  }
  for (const reader of readers) reader.endWord();
  if (!command) return null;
  // The grammar takes `<<\EOF` and `<<EOF;` as they are written, and then does not find their end.
  if (!quoted && /[\\;&|()]/.test(delimiter)) return null;
  return { language: fromFile(command) ?? fromReader(command) ?? fromDelimiter(delimiter), indent };
}

/** Commands that run another: their options that take a value, and the words before that command. */
const RUNNERS: Record<string, readonly [options: string, words: number]> = {
  command: ['', 0],
  doas: ['Cu', 0],
  // `docker exec -i db psql`.
  docker: ['euw', 2],
  env: ['Cu', 0],
  exec: ['a', 0],
  nice: ['n', 0],
  nohup: ['', 0],
  podman: ['euw', 2],
  ssh: ['BbcDEeFIiJLlmOoPpQRSWw', 1],
  sudo: ['CDghpRrTtUu', 0],
  time: ['fo', 0],
  timeout: ['ks', 1],
};
/** The same options, written out. */
const LONG_WITH_VALUE = /^--(?:chdir|env|group|host|kill-after|signal|unset|user|workdir)$/;

const base = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The words of the command that `sudo -u x`, `ssh host` and the like run, or the words as they are. */
function run(words: readonly string[]): readonly string[] {
  let i = 0;
  while (/^\w+\+?=/.test(words[i] ?? '')) i++;
  const name = base(words[i] ?? '');
  if (!Object.hasOwn(RUNNERS, name)) return words.slice(i);
  const [options, count] = RUNNERS[name]!;
  if (count === 2 && words[i + 1] !== 'exec') return [];
  let before = count;
  for (i++; i < words.length; i++) {
    const word = words[i]!;
    if (LONG_WITH_VALUE.test(word) || (/^-\w+$/.test(word) && options.includes(word.at(-1)!))) i++;
    else if (!word.startsWith('-') && before-- === 0) break;
  }
  const rest = words.slice(i);
  // The other machine takes its words apart once more: `ssh host 'python3 -'`.
  return run(name === 'ssh' ? rest.join(' ').split(/\s+/) : rest);
}

/** The file the body is copied to. Of a command that does not copy its input, the file gets something else. */
function fromFile(command: Command): HighlightLanguage | null {
  const [name = '', ...args] = run(command.words);
  const files = base(name) === 'tee' ? args.filter((arg) => !arg.startsWith('-')) : [];
  if (!files.length && base(name) !== 'cat') return null;
  if (command.output !== undefined) files.push(command.output);
  for (const file of files) {
    const language = detectLanguage('', file);
    if (language) return language;
  }
  return command.output === undefined && command.next ? fromFile(command.next) : null;
}

/** Commands that are not in a `#!` line, or not to run what they read. */
const READERS = new Map<string, HighlightLanguage | null>([
  ['diff', null],
  ['mysql', 'sql'],
  ['psql', 'sql'],
  ['sqlite3', 'sql'],
]);

/** The interpreter that runs the body, also when `cat` hands it on. */
function fromReader(command: Command): HighlightLanguage | null {
  const [path = '', ...args] = run(command.words);
  const name = base(path);
  if (name === 'cat' || name === 'tee') {
    return command.output === undefined && command.next ? fromReader(command.next) : null;
  }
  const reads = READERS.get(name);
  if (reads !== undefined) return reads;
  const language = resolveInterpreter(path);
  return language && takesProgram(language, args) ? language : null;
}

/** Whether an interpreter reads its program from its input. In `python3 app.py <<EOF` the body is data. */
function takesProgram(language: HighlightLanguage, args: readonly string[]): boolean {
  const shell = isShell(language);
  // `uv run --with rich -`, `deno run -`.
  if (args[0] === 'run') return args.includes('-');
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '-' || (shell && /^-\w*s/.test(arg))) return true;
    if (!/^[-+]/.test(arg)) return false;
    if (shell ? /^-\w*c/.test(arg) : /^-(?:[cemp]|-eval|-print)$/.test(arg)) return false;
    // `bash -euo pipefail`.
    if (shell && /^[-+]\w*o$/.test(arg)) i++;
  }
  return true;
}

/** `PY`, `PYEOF`, `JSON_EOF`, `SQLEND`. */
const fromDelimiter = (delimiter: string): HighlightLanguage | null =>
  resolveLanguage(delimiter) ?? resolveLanguage(delimiter.replace(/_?(?:EOF|END)$/i, ''));
