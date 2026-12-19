import { useRef, useState, type ReactNode } from 'react';

/** Explorer. The <void-tree> below must keep its aria-label. */
type Row<T extends object = {}> = { id: string; label: string; extra?: T };
const first = <T,>(xs: T[]): T | undefined => xs[0];

export function Explorer({ rows }: { rows: Row[] }): ReactNode {
  const ref = useRef<HTMLElement>(null);
  const [open, setOpen] = useState<boolean>(false);
  return (
    <>
      <void-splitter aria-label="Explorer">
        <void-splitter-item>
          <void-tree-item value="orphan"><void-tree-item-label>Orphan</void-tree-item-label></void-tree-item>
          <void-tree ref={ref} innerHTML="" onvoid-select={() => setOpen(!open)}>
            {rows.map((r) => (r.id === first(rows)?.id ? null : <p key={r.id}>{r.label}</p>))}
          </void-tree>
        </void-splitter-item>
        <void-splitter-separator></void-splitter-separator>
        <void-splitter-item>
          <void-button variant="primary" onClick={() => setOpen(false)} innerHtml="x">Close</void-button>
        </void-splitter-item>
      </void-splitter>
    </>
  );
}
