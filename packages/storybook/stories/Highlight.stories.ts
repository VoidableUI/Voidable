import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import '@voidable/highlight';
import '@voidable/highlight/styles.css';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Highlight',
  component: 'void-code',
  parameters: {
    docs: {
      description: {
        component:
          'Syntax highlighting for `<void-code>` and `<void-diff>` from the opt-in `@voidable/highlight` package. The language is the `language` attribute, or the `#!` line (code only), or the file name in the title.',
      },
    },
  },
  argTypes: argTypesFor('void-code'),
};

export default meta;
type Story = StoryObj;

const BASH = `#!/usr/bin/env bash
# Backs up a directory, one archive a day.
set -euo pipefail

readonly SOURCE="\${1:?usage: backup.sh <directory>}"
readonly TARGET="/var/backups/$(basename "$SOURCE")"

log() { printf '%s  %s\\n' "$(date +%T)" "$*" >&2; }

mkdir -p "$TARGET"
if tar -czf "$TARGET/$(date +%F).tar.gz" --exclude='*.tmp' "$SOURCE"; then
  log "Saved $SOURCE"
else
  log "Could not save $SOURCE"
  exit 1
fi

for archive in "$TARGET"/*.tar.gz; do
  [[ -s $archive ]] || log "Empty: \${archive##*/}"
done`;

const FISH = `#!/usr/bin/env fish
# Shows the largest files below each directory.
function largest --description 'The largest files' --argument-names dir count
    test -n "$count"; or set count 10

    if not test -d "$dir"
        echo "largest: '$dir' is not a directory" >&2
        return 1
    end

    find $dir -type f -printf '%s %p\\n' | sort -rn | head -n $count | while read -l size path
        printf '%8s  %s\\n' (math --scale=1 $size / 1048576)M (string replace $HOME '~' $path)
    end
end

for dir in $argv
    largest $dir 5; or exit $status
end`;

const PYTHON = `#!/usr/bin/env python3
"""Counts the words of the files it is given."""
import re
import sys
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

WORD = re.compile(r"[a-z']+", re.IGNORECASE)


@dataclass(frozen=True)
class Report:
    path: Path
    words: Counter[str]

    def top(self, count: int = 3) -> list[tuple[str, int]]:
        return self.words.most_common(count)  # ties keep their order


def read(path: Path) -> Report:
    text = path.read_text(encoding="utf-8")
    return Report(path, Counter(w.lower() for w in WORD.findall(text)))


if __name__ == "__main__":
    for name in sys.argv[1:]:
        report = read(Path(name))
        print(f"{report.path}: {sum(report.words.values()):,} words", report.top())`;

const HEREDOCS = `#!/usr/bin/env bash
set -euo pipefail

cat > /etc/udev/rules.d/99-disk.rules <<'UDEVEOF'
SUBSYSTEM=="block", ACTION=="add", RUN+="/usr/local/bin/disk-report"
UDEVEOF

cat > /usr/local/bin/disk-report <<'EOF'
#!/usr/bin/env python3
"""Shows how full each disk is."""
import shutil

for path in ("/", "/home"):
    usage = shutil.disk_usage(path)
    print(f"{path}: {usage.used / usage.total:.0%}")
EOF

sudo tee /etc/disk-report.json > /dev/null <<EOF
{ "warn": 80, "notify": ["ops@example.com"] }
EOF

psql reports <<-SQL
	SELECT path, max(used) FROM disks GROUP BY path; -- the peak
SQL
echo "Installed"`;

const TYPESCRIPT = `export async function load<T>(id: string): Promise<T | null> {
  const response = await fetch(\`/api/items/\${id}\`);
  return response.ok ? ((await response.json()) as T) : null; // gone
}`;

const DOCKERFILE = `# The server, without its build tools.
FROM node:24-slim AS run
WORKDIR /app
COPY --from=build /app/dist ./dist
CMD ["node", "dist/server.js"]`;

/** Known by its `#!` line. */
export const Bash: Story = {
  render: () => html`
    <void-code style="max-width: 44rem">
      <void-code-copy><button type="button"></button></void-code-copy>
      <pre><code>${BASH}</code></pre>
    </void-code>
  `,
};

/** Known by its `#!` line. */
export const Fish: Story = {
  render: () => html`
    <void-code style="max-width: 44rem">
      <void-code-copy><button type="button"></button></void-code-copy>
      <pre><code>${FISH}</code></pre>
    </void-code>
  `,
};

/** Known by its `#!` line, with numbered lines. */
export const Python: Story = {
  render: () => html`
    <void-code line-numbers style="max-width: 44rem">
      <void-code-copy><button type="button"></button></void-code-copy>
      <pre><code>${PYTHON.split('\n').map((line) => html`<void-code-line>${line}</void-code-line>`)}</code></pre>
    </void-code>
  `,
};

/** Heredocs in their own languages. The first has none that is known. */
export const Heredocs: Story = {
  render: () => html`
    <void-code style="max-width: 44rem">
      <void-code-copy><button type="button"></button></void-code-copy>
      <pre><code>${HEREDOCS}</code></pre>
    </void-code>
  `,
};

/** Named by the attribute. */
export const Named: Story = {
  args: { language: 'typescript' },
  render: (args) => html`
    <void-code language=${args.language} style="max-width: 44rem">
      <pre><code>${TYPESCRIPT}</code></pre>
    </void-code>
  `,
};

/** Known by the file name in the title. */
export const FromTheTitle: Story = {
  render: () => html`
    <void-code style="max-width: 44rem">
      <void-code-title>deploy/Dockerfile</void-code-title>
      <pre><code>${DOCKERFILE}</code></pre>
    </void-code>
  `,
};

/** No language is known: plain text. */
export const Plain: Story = {
  render: () => html`
    <void-code style="max-width: 44rem">
      <pre><code>def looks_like_python(): return "but nothing says so"</code></pre>
    </void-code>
  `,
};

/** Apart from the markup, where the markup check would take it for a comment of this file. */
const COMMENT = '// a mistake in the data';

/** A diff, by the file name in its title. The comment is one on both sides, though a line inside it changed. */
export const UnifiedDiff: Story = {
  render: () => html`
    <void-diff line-numbers style="max-width: 48rem">
      <void-diff-title>src/invoice.ts</void-diff-title>
      <void-diff-hunk>
        <void-diff-header>@@ -8,8 +8,10 @@</void-diff-header>
        <void-diff-line old="8" new="8">/**</void-diff-line>
        <void-diff-line kind="del" old="9"> * The sum of all <del>prices</del>.</void-diff-line>
        <void-diff-line kind="add" new="9"> * The sum of all <ins>items</ins>,</void-diff-line>
        <void-diff-line kind="add" new="10"> * with their quantities.</void-diff-line>
        <void-diff-line old="10" new="11"> */</void-diff-line>
        <void-diff-line old="11" new="12">export function total(items: Item[]): string {</void-diff-line>
        <void-diff-line kind="del" old="12">  const sum = items.reduce((all, item) =&gt; all + <del>item.price</del>, 0);</void-diff-line>
        <void-diff-line kind="add" new="13">  const sum = items.reduce((all, item) =&gt; all + <ins>item.price * item.quantity</ins>, 0);</void-diff-line>
        <void-diff-line kind="add" new="14">  if (sum &lt; 0) throw new RangeError('below zero'); ${COMMENT}</void-diff-line>
        <void-diff-line old="13" new="15">  return format(sum, <del>'EUR'</del><ins>currency</ins>);</void-diff-line>
        <void-diff-line old="14" new="16">}</void-diff-line>
      </void-diff-hunk>
    </void-diff>
  `,
};

/** Old on the left, new on the right, named by the attribute. */
export const SplitDiff: Story = {
  render: () => html`
    <void-diff layout="split" line-numbers language="python" style="max-width: 68rem">
      <void-diff-title>Retry the upload</void-diff-title>
      <void-diff-hunk>
        <void-diff-header>@@ -21,6 +21,8 @@</void-diff-header>
        <void-diff-row><void-diff-cell side="left" line="21">def upload(path: Path) -&gt; str:</void-diff-cell><void-diff-cell side="right" line="21">def upload(path: Path) -&gt; str:</void-diff-cell></void-diff-row>
        <void-diff-row><void-diff-cell side="left" line="22" kind="del">    """Uploads a file."""</void-diff-cell><void-diff-cell side="right" line="22" kind="add">    """Uploads a file<ins>,</ins></void-diff-cell></void-diff-row>
        <void-diff-row><void-diff-cell side="left" kind="empty"></void-diff-cell><void-diff-cell side="right" line="23" kind="add">    and tries again for a while.</void-diff-cell></void-diff-row>
        <void-diff-row><void-diff-cell side="left" kind="empty"></void-diff-cell><void-diff-cell side="right" line="24" kind="add">    """</void-diff-cell></void-diff-row>
        <void-diff-row><void-diff-cell side="left" line="23">    data = path.read_bytes()</void-diff-cell><void-diff-cell side="right" line="25">    data = path.read_bytes()</void-diff-cell></void-diff-row>
        <void-diff-row><void-diff-cell side="left" line="24" kind="del">    return send(data, <del>timeout=30</del>)</void-diff-cell><void-diff-cell side="right" line="26" kind="add">    return send(data, <ins>timeout=60, tries=3</ins>)  # seconds</void-diff-cell></void-diff-row>
      </void-diff-hunk>
    </void-diff>
  `,
};
