import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

/**
 * Workspace: a file tree beside a preview.
 * The <void-tree> on the left lists files; <void-splitter-item> sizes are fixed.
 * See https://voidable.dev/components/tree/ for the markup.
 */

type Entry<T extends object = {}> = { id: string; name: string; children?: Entry<T>[]; meta?: T };

// Sorted copy, so the tree is stable: <void-tree-item> order follows the array.
function sortBy<T,>(items: T[], key: (t: T) => string): T[] {
  return [...items].sort((a, b) => (key(a) > key(b) ? 1 : -1));
}

const MAX = 1000;
const isBig = (n: number): boolean => n > 10 && n<MAX;
const identity = <T,>(x: T): T => x;
const pick = <K extends keyof Entry>(e: Entry, k: K): Entry[K] => e[k];
const hint = "<void-tree> needs an aria-label";

function Items({ entries }: { entries: Entry[] }): ReactNode {
  return (
    <>
      {entries.map((entry) =>
        entry.children?.length ? (
          <void-tree-item key={entry.id} value={entry.id}>
            <void-tree-item-label>{entry.name}</void-tree-item-label>
            <void-tree-group>
              <Items entries={entry.children} />
            </void-tree-group>
          </void-tree-item>
        ) : (
          <void-tree-item key={entry.id} value={entry.id}>
            <void-tree-item-label>
              {entry.name.length > 24 ? `${entry.name.slice(0, 24)}…` : entry.name}
            </void-tree-item-label>
          </void-tree-item>
        ),
      )}
    </>
  );
}

export function Workspace({ entries, html }: { entries: Entry[]; html: string }): ReactNode {
  const tree = useRef<HTMLElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const sorted = useMemo(() => sortBy<Entry>(entries, (e) => pick(e, 'name') as string), [entries]);
  useEffect(() => {
    if (sorted.length > 0 && selected === null) tree.current?.focus();
  }, [sorted, selected]);

  return (
    <Fragment>
      <void-splitter aria-label="Workspace" className="workspace" style={{ minHeight: 320 }}>
        <void-splitter-item size="30">
          {/* <void-tree> without a label used to be here */}
          <void-tree
            aria-label="Files"
            ref={tree}
            key="files"
            onvoid-select={(e: CustomEvent<{ value: string }>) => setSelected(e.detail.value)}
          >
            <Items entries={sorted} />
          </void-tree>
        </void-splitter-item>
        <void-splitter-separator></void-splitter-separator>
        <void-splitter-item>
          {selected ? (
            isBig(sorted.length) ? <p>{identity(sorted.length)} files</p> : <p>A few files</p>
          ) : null}
          <void-card class="preview" innerHTML={html} onClick={() => setSelected(null)} suppressHydrationWarning />
          <void-card variant="bordered">
            <void-card-body textContent={hint} />
          </void-card>
          <void-button
            variant="ghost"
            onClick={() => setSelected((s) => (s === null ? sorted[0]?.id ?? null : null))}
            onKeyDown={(e) => e.key === '>' && setSelected(null)}
            dangerouslySetInnerHTML={{ __html: '<span>Clear</span>' }}
          />
        </void-splitter-item>
      </void-splitter>
    </Fragment>
  );
}
