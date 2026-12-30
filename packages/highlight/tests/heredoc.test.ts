import { describe, expect, it, vi } from 'vitest';
import { openedHeredoc } from '../src/heredoc.js';
import { LineTokenizer, loadTokenizer, tokenize, type HighlightToken } from '../src/tokenize.js';

vi.mock('../src/languages.js', async (original) => {
  const real = await original<typeof import('../src/languages.js')>();
  return { ...real, loadGrammars: vi.fn(real.loadGrammars) };
});

type Lines = HighlightToken[][];
const text = (lines: Lines): string => lines.map((line) => line.map((t) => t.text).join('')).join('\n');
const shell = async (source: string, language = 'bash'): Promise<Lines> => {
  const { lines } = await tokenize(source, { language });
  expect(text(lines)).toBe(source);
  return lines;
};
const alone = async (source: string, language: string): Promise<Lines> => (await tokenize(source, { language })).lines;

/** What the opening line says. */
async function opened(line: string): Promise<string | null> {
  const { grammar, initial } = await loadTokenizer('bash');
  return openedHeredoc(line, grammar.tokenizeLine(line, initial).tokens)?.language ?? null;
}

describe('the language of a heredoc', () => {
  it.each([
    // The file.
    ['cat > app.py <<EOF', 'python'],
    ["cat <<'EOF' > app.py", 'python'],
    ["cat <<'EOF'>app.py", 'python'],
    ['cat <<EOF >>conf/app.yml 2>/dev/null', 'yaml'],
    ['cat 1>a.toml <<EOF', 'toml'],
    ['>a.py cat <<EOF', 'python'],
    ['sudo tee -a /etc/x.json <<EOF', 'json'],
    ['tee <<EOF /etc/x.json > /dev/null', 'json'],
    ['cat <<EOF | sudo tee /etc/x.json >/dev/null', 'json'],
    ['cat > "$DIR/my files/a.json" <<EOF', 'json'],
    ['cat > ${DIR}/a.json <<EOF', 'json'],
    ['cat > "$(dirname "$0")/a.json" <<EOF', 'json'],
    ['cat > my\\ file.py <<EOF', 'python'],
    ['cat > Dockerfile <<EOF', 'dockerfile'],
    ['cat > "$FILE" <<EOF', null],
    ['cat > notes <<EOF', null],
    ['cat > a.py.bak <<EOF', null],
    // Not where the body goes.
    ['cat 2>a.py <<EOF', null],
    ['cat <a.py <<EOF', null],
    ['cat <<EOF >&2', null],
    ['cat <<EOF # > a.py', null],
    ['cat "> a.py" <<EOF', null],
    ['cat <<EOF; echo > a.py', null],
    ['cat <<EOF && cat b > a.py', null],
    ['echo > a.py; cat <<EOF', null],
    ['cat > $(echo a.py) <<EOF', null],
    ['grep x <<EOF > a.py', null],
    ['sort <<EOF | tee a.py', null],
    // The command.
    ['python3 - <<EOF', 'python'],
    ['python3 <<EOF > out.json', 'python'],
    ['/usr/bin/env -u X python3.12 <<EOF', 'python'],
    ['FOO=1 sudo -u node ruby <<EOF', 'ruby'],
    ['sudo -u x node <<EOF', 'javascript'],
    ['sudo --user node bash <<EOF', 'bash'],
    ['ssh host bash <<EOF', 'bash'],
    ['ssh -p 22 -i key node bash -s <<EOF', 'bash'],
    ["ssh host 'sudo python3 -' <<EOF", 'python'],
    ['bash -euo pipefail <<EOF', 'bash'],
    ['uv run --with rich - <<EOF', 'python'],
    ['timeout 5 fish <<EOF', 'fish'],
    ['! time python3 <<EOF', 'python'],
    ['cat <<EOF | python3', 'python'],
    ['X=$(python3 - "$1" <<EOF', 'python'],
    ['x "$(python3 - <<EOF', 'python'],
    ['x "`python3 - <<EOF', 'python'],
    ['f() { python3 <<EOF', 'python'],
    ['if python3 <<EOF', 'python'],
    ['while read x; do python3 <<EOF', 'python'],
    ['case $x in a) python3 <<EOF', 'python'],
    ['psql -U me db <<EOF', 'sql'],
    ['docker exec -i -u node db mysql --user=a <<EOF', 'sql'],
    ['sqlite3 a.db <<EOF', 'sql'],
    // The body is data for these.
    ['python3 app.py <<EOF', null],
    ["python3 -c 'x' <<EOF", null],
    ["bash -c 'cat' <<EOF", null],
    ['sudo -u node cat <<EOF', null],
    ['ssh node <<EOF', null],
    ['docker load <<EOF', null],
    ['diff - a <<EOF', null],
    ['echo python3; read x <<EOF', null],
    ['echo python3 <<EOF', null],
    // The delimiter.
    ['x <<PY', 'python'],
    ['x <<-"PYEOF"', 'python'],
    ["x <<'PYTHON'", 'python'],
    ['x <<SQL', 'sql'],
    ['x <<JSON_EOF', 'json'],
    ['x <<YAMLEND', 'yaml'],
    ['x <<UDEVEOF', null],
    ['x <<END', null],
    // The order.
    ['cat > a.json <<PY', 'json'],
    ['python3 <<SQL', 'python'],
    ['cat > notes <<PY', 'python'],
    // The grammar does not find the end of these.
    ['python3 <<\\EOF', null],
    ['(cat <<PY) > a.py', null],
    // Not a heredoc.
    ['python3 <<<"PY"', null],
    ['ssh h "python3 - <<PY"', null],
    ['echo $((1<<PY))', null],
  ])('%s: %s', async (line, language) => {
    expect(await opened(line)).toBe(language);
  });

  it('is that of its #! line first, which must be its first line', async () => {
    const body = '#!/usr/bin/env python3\ndef f(): pass';
    expect((await shell(`cat > a.json <<EOF\n${body}\nEOF`)).slice(1, 3)).toEqual(await alone(body, 'python'));
    expect((await shell(`cat <<EOF\n\n${body}\nEOF`))[3]).toEqual([{ text: 'def f(): pass', kind: 'string' }]);
    const nix = '#!/usr/bin/env nix-shell\n#! nix-shell -i python3\ndef f(): pass';
    expect((await shell(`cat <<EOF\n${nix}\nEOF`))[3]).toEqual((await alone(nix, 'python'))[2]);
  });
});

const PYTHON = 'import os\n\ndef f(x):\n    """Two\n    lines."""\n    return "a" + 1  # c';

describe('the body of a heredoc', () => {
  it.each(['bash', 'sh', 'zsh'])('%s: is read as its language, and what is around it as shell', async (language) => {
    for (const [before, after] of [
      ["cat > a.py <<'EOF'", 'EOF'],
      ['cat > a.py <<EOF', 'EOF'],
      ['if true; then\n  x=$(python3 - "$1" <<"EOF"', 'EOF\n)\nfi'],
      ['f() {\n  python3 - <<EOF && echo "b"', 'EOF\n}'],
    ]) {
      const lines = await shell(`${before}\n${PYTHON}\n${after}\necho "a" # c`, language);
      const start = before!.split('\n').length;
      const body = await alone(PYTHON, 'python');
      expect(lines.slice(start, start + body.length)).toEqual(body);
      // As with a body that no rule knows.
      const plain = await shell(`${before}\nx\n${after}\necho "a" # c`, language);
      expect(lines.slice(0, start)).toEqual(plain.slice(0, start));
      expect(lines.slice(start + body.length)).toEqual(plain.slice(start + 1));
      expect(lines.at(-1)!.map((t) => t.kind)).toEqual(['function', null, 'string', null, 'comment']);
    }
  });

  it('is without the tabs that <<- takes away', async () => {
    const lines = await shell(`\tcat > a.py <<-EOF\n${PYTHON.replace(/^(?=.)/gm, '\t\t')}\n\tEOF\necho "a"`);
    const body = await alone(PYTHON, 'python');
    expect(lines[1]).toEqual([{ text: '\t\t', kind: null }, ...body[0]!]);
    expect(lines[2]).toEqual([]);
    expect(text([lines[6]!.slice(-1)])).toBe('# c');
    expect(lines[8]![0]!.kind).toBe('function');
    expect((await shell('cat <<-EOF\n\t#!/bin/sh\n\techo "a"\n\tEOF'))[2]).toContainEqual({ text: 'echo', kind: 'function' });
  });

  it('each has its own language', async () => {
    const lines = await shell(`cat > a.json <<A\n{"a": 1}\nA\npsql <<B\nSELECT 1\nB; python3 <<C\ndef f(): pass\nC\ncat <<D\ndef\nD`);
    expect(lines[1]).toEqual((await alone('{"a": 1}', 'json'))[0]);
    expect(lines[4]).toEqual((await alone('SELECT 1', 'sql'))[0]);
    expect(lines[6]).toEqual((await alone('def f(): pass', 'python'))[0]);
    expect(lines[9]).toEqual([{ text: 'def', kind: 'string' }]);
  });

  it('never reaches past its end', async () => {
    for (const open of ['"""', "x = '''a", 'f(', '']) {
      const lines = await shell(`cat > a.py <<'EOF'\n${open}\nEOF\necho "a"`);
      expect(lines.slice(2)).toEqual(await alone('EOF\necho "a"', 'bash').then((l) => [expect.anything(), l[1]]));
    }
  });

  it('may have no end', async () => {
    expect((await shell(`cat > a.py <<EOF\n${PYTHON}`)).slice(1)).toEqual(await alone(PYTHON, 'python'));
    expect(await shell('cat > a.py <<EOF')).toHaveLength(1);
  });

  it('is token for token as the shell grammar has it when its language is not known', async () => {
    const source = 'cat > a.rules <<EOF\n#!/opt/thing\nx "$HOME" $(ls -l) `pwd` cout << x\n\n  y <<PY\nEOF\ncat <<\'E\'\n"$x"\nE\nls';
    const { grammar, initial, kinds } = await loadTokenizer('bash');
    let state = initial;
    const expected = source.split('\n').map((line) => {
      const { tokens, ruleStack } = grammar.tokenizeLine2(line, state);
      state = ruleStack;
      return Array.from(line, (_, at) => {
        let i = 0;
        while (i + 2 < tokens.length && tokens[i + 2]! <= at) i += 2;
        return kinds[(tokens[i + 1]! >>> 15) & 0x1ff] ?? null;
      });
    });
    expect((await shell(source)).map((line) => line.flatMap((t) => Array.from(t.text, () => t.kind)))).toEqual(expected);
  });

  it('may be shell with heredocs of its own, to a depth', async () => {
    const lines = await shell('ssh host bash <<A\necho "a"\npython3 <<B\ndef f(): pass\nB\necho "b"\nA\nls');
    expect(lines[3]).toEqual((await alone('def f(): pass', 'python'))[0]);
    expect(lines[5]).toEqual((await alone('echo "b"', 'bash'))[0]);
    expect(lines[7]).toEqual([{ text: 'ls', kind: 'function' }]);
    const deep = (n: number): string => (n ? `bash <<E${n}\n${deep(n - 1)}\nE${n}` : 'python3 <<PY\ndef f(): pass\nPY');
    expect((await shell(deep(2)))[3]![0]).toEqual({ text: 'def', kind: 'keyword' });
    expect((await shell(deep(3)))[4]).toEqual([{ text: 'def f(): pass', kind: 'string' }]);
  });

  it('leaves a very long line plain, and goes on after it', async () => {
    const lines = await shell(`cat > a.py <<EOF\n"${'y'.repeat(3000)}"\ndef f(): pass\nEOF\nls`);
    expect(lines.map((line) => line[0]!.kind)).toEqual(['function', null, 'keyword', 'string', 'function']);
  });
});

const SCRIPT = `#!/bin/bash
cat > a.rules <<'UDEVEOF'
SUBSYSTEM=="usb"
UDEVEOF
cat > tool <<PYEOF
#!/usr/bin/env python3
${PYTHON}
PYEOF
bash <<-A
\tcat <<EOF > a.json
\t{"a": [1,
\t2]}
\tEOF
\tA
cat > b <<EOF
#!/usr/bin/env nix-shell
#! nix-shell -i ruby
def f; end
EOF
echo "end"`;

/** Loads all that is missing, as an element does. */
async function settle(work: LineTokenizer): Promise<void> {
  await work.finish();
  while (work.missing.length) {
    await Promise.all(work.missing.map(loadTokenizer));
    await work.finish();
  }
}

describe('a text that changes', () => {
  it('is the same piece by piece as at once', async () => {
    const expected = await shell(SCRIPT);
    const work = new LineTokenizer(await loadTokenizer('bash'));
    for (let end = 1; end <= SCRIPT.length; end++) {
      work.set(SCRIPT.slice(0, end));
      while (!work.run(1000)) { /* until every line is done */ }
    }
    expect(work.lines).toEqual(expected);
  });

  it('costs its new lines only, also in a body', async () => {
    const { grammar, ...rest } = await loadTokenizer('bash');
    const read: string[] = [];
    const spy = {
      tokenizeLine: (...args: Parameters<typeof grammar.tokenizeLine>) => (read.push(args[0]), grammar.tokenizeLine(...args)),
      tokenizeLine2: grammar.tokenizeLine2.bind(grammar),
    } as unknown as typeof grammar;
    const work = new LineTokenizer({ ...rest, grammar: spy });
    const source = 'cat > a.py <<EOF\ndef f():\n    a = 1\n';
    work.set(source);
    await settle(work);
    read.length = 0;
    work.set(`${source}    b = 2\n    c = 3`);
    expect(work.run(1000)).toBe(true);
    expect(read).toEqual(['    b = 2', '    c = 3']);
    // Another language for the body: all of it.
    work.set(`${source.replace('.py', '.rb')}    b = 2\n    c = 3`);
    await settle(work);
    expect(work.lines).toEqual(await shell(`${source.replace('.py', '.rb')}    b = 2\n    c = 3`));
    expect(work.lines[1]).toContainEqual({ text: 'def', kind: 'keyword' });
  });
});

describe('the grammar of a heredoc', () => {
  /** The module anew, with nothing loaded. */
  const fresh = async (): Promise<typeof import('../src/tokenize.js')> => {
    vi.resetModules();
    vi.mocked((await import('../src/languages.js')).loadGrammars).mockClear();
    return import('../src/tokenize.js');
  };
  const asked = async (): Promise<unknown[]> => vi.mocked((await import('../src/languages.js')).loadGrammars).mock.calls.map(([name]) => name);

  it('is loaded only when a body needs it', async () => {
    const { tokenize } = await fresh();
    await tokenize('echo "a" > a.py # <<PY\ncat <<EOF\nx\nEOF\nbash <<A\nls\nA\ncat > a.go <<EOF', { language: 'bash' });
    expect(await asked()).toEqual(['bash']);
    await tokenize('bash <<A\npython3 <<EOF\nx\nEOF\nA', { language: 'bash' });
    expect(await asked()).toEqual(['bash', 'python']);
  });

  it('comes later: until then the body is as before, and only the lines from it on are done again', async () => {
    const { LineTokenizer, loadTokenizer } = await fresh();
    const work = new LineTokenizer(await loadTokenizer('bash'));
    work.set('ls\ncat > a.py <<EOF\ndef f(): pass\nEOF\nls');
    expect(work.run(1000)).toBe(true);
    expect(work.missing).toEqual(['python']);
    expect(work.lines[2]).toEqual([{ text: 'def f(): pass', kind: 'string' }]);
    const before = [...work.lines];
    await loadTokenizer('python');
    // A line more meanwhile: there is something to show for each at any time.
    work.set('ls\ncat > a.py <<EOF\ndef f(): pass\nEOF\nls\nls');
    work.run(-1);
    expect(work.whole).toBe(true);
    await work.finish();
    expect(work.missing).toEqual([]);
    expect(work.lines[1]).toBe(before[1]);
    expect(work.lines[2]![0]).toEqual({ text: 'def', kind: 'keyword' });
    expect(work.lines).toHaveLength(6);
  });

  it('that does not load leaves the body as before, and does not throw', async () => {
    const { tokenize } = await fresh();
    const mock = vi.mocked((await import('../src/languages.js')).loadGrammars);
    const real = mock.getMockImplementation()!;
    mock.mockImplementation((name) => (name === 'python' ? Promise.reject(new Error('offline')) : real(name)));
    const source = 'python3 <<A\ndef f(): pass\nA\npsql <<B\nSELECT 1\nB';
    const { language, lines } = await tokenize(source, { language: 'bash' });
    expect(language).toBe('bash');
    expect(lines[1]).toEqual([{ text: 'def f(): pass', kind: 'string' }]);
    expect(lines[4]![0]).toEqual({ text: 'SELECT', kind: 'keyword' });
    // The next time it is tried again.
    mock.mockImplementation(real);
    expect((await tokenize(source, { language: 'bash' })).lines[1]![0]).toEqual({ text: 'def', kind: 'keyword' });
  });
});
