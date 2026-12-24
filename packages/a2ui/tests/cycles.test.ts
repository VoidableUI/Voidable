import '@voidable/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { createVoidA2uiProcessor, VOID_A2UI_CATALOG_IDS, VoidA2uiSurface } from '../src/index.js';

type Json = Record<string, unknown>;

async function flush(el: VoidA2uiSurface): Promise<void> {
  for (let i = 0; i < 2; i++) {
    await el.updateComplete;
    await new Promise((r) => setTimeout(r, 15));
  }
}

async function show(components: Json[], dataModel: Json = {}, strict = false) {
  const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
  el.strict = strict;
  const errors: { code: string; surfaceId?: string }[] = [];
  const sent: Json[] = [];
  el.addEventListener('void-a2ui-error', (e) => errors.push((e as CustomEvent).detail));
  el.addEventListener('void-a2ui-message', (e) => sent.push((e as CustomEvent).detail.message));
  document.body.append(el);
  el.processPayload([
    { version: '1.0', createSurface: { surfaceId: 's', catalogId: VOID_A2UI_CATALOG_IDS.v1_0, components, dataModel } },
  ]);
  await flush(el);
  const update = async (...changed: Json[]) => {
    errors.length = sent.length = 0;
    el.processPayload([{ version: '1.0', updateComponents: { surfaceId: 's', components: changed } }]);
    await flush(el);
  };
  const codes = () => errors.map((e) => e.code);
  const drawn = () => Array.from(el.querySelectorAll('[data-a2ui-id]'), (n) => n.getAttribute('data-a2ui-id'));
  return { el, errors, sent, codes, drawn, update };
}

const text = (id: string, value = id): Json => ({ id, component: 'Text', text: value });
const card = (id: string, child: string): Json => ({ id, component: 'Card', child });
const column = (id: string, ...children: string[]): Json => ({ id, component: 'Column', children });
/** `root` > c1 > … > a text, with `length` components below the root. */
const chain = (length: number): Json[] => [
  card('root', 'c1'),
  ...Array.from({ length: length - 1 }, (_, i) => card(`c${i + 1}`, `c${i + 2}`)),
  text(`c${length}`),
];

afterEach(() => document.body.replaceChildren());

describe('a component inside itself', () => {
  for (const strict of [false, true]) {
    it(`draws the rest of the card and reports it once (strict: ${strict})`, async () => {
      const { drawn, errors, sent } = await show([column('root', 'hello', 'loop'), text('hello'), card('loop', 'root')], {}, strict);
      expect(drawn()).toEqual(['root', 'hello', 'loop']);
      expect(errors).toEqual([expect.objectContaining({ code: 'CYCLIC_REFERENCE', surfaceId: 's' })]);
      expect(sent).toEqual([
        { version: '1.0', error: { code: 'CYCLIC_REFERENCE', surfaceId: 's', message: expect.stringContaining("'root'") } },
      ]);
    });
  }

  it('stops a direct self-reference', async () => {
    const { drawn, codes } = await show([column('root', 'root', 'hello'), text('hello')]);
    expect(drawn()).toEqual(['root', 'hello']);
    expect(codes()).toEqual(['CYCLIC_REFERENCE']);
  });

  it('draws a shared component wherever it is no ancestor of itself', async () => {
    const { drawn, codes } = await show([column('root', 'a', 'b'), column('a', 'b'), column('b', 'a')]);
    expect(drawn()).toEqual(['root', 'a', 'b', 'b', 'a']);
    expect(codes()).toEqual(['CYCLIC_REFERENCE', 'CYCLIC_REFERENCE']);
  });

  it('follows updates that close a cycle, open it and close it again', async () => {
    const { drawn, codes, sent, update } = await show([column('root', 'box'), card('box', 'hello'), text('hello')]);
    expect(codes()).toEqual([]);
    await update(card('box', 'root'));
    expect(drawn()).toEqual(['root', 'box']);
    expect(codes()).toEqual(['CYCLIC_REFERENCE']);
    expect(sent).toHaveLength(1);

    await update(card('box', 'hello'));
    expect(drawn()).toEqual(['root', 'box', 'hello']);
    expect(codes()).toEqual([]);

    await update(card('box', 'root'));
    expect(drawn()).toEqual(['root', 'box']);
    expect(codes()).toEqual(['CYCLIC_REFERENCE']);
  });

  it('draws the real child when an ancestor breaks the cycle', async () => {
    const { drawn, codes, update } = await show([column('root', 'a'), card('a', 'b'), card('b', 'a')]);
    expect(drawn()).toEqual(['root', 'a', 'b']);
    await update(column('root', 'b'), text('a'));
    expect(drawn()).toEqual(['root', 'b', 'a']);
    expect(codes()).toEqual([]);
  });

  it("works the same with an application's own processor", async () => {
    const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
    const processor = createVoidA2uiProcessor();
    el.processor = processor;
    const codes: string[] = [];
    el.addEventListener('void-a2ui-error', (e) => codes.push((e as CustomEvent).detail.code));
    document.body.append(el);
    const send = async (kind: string, components: Json[]) => {
      processor.processMessages([
        { version: '1.0', [kind]: { surfaceId: 's', components, ...(kind === 'createSurface' ? { catalogId: VOID_A2UI_CATALOG_IDS.v1_0 } : {}) } },
      ] as never);
      await flush(el);
    };
    await send('createSurface', [column('root', 'a'), card('a', 'b'), text('b')]);
    // Turned round: a cycle between the first component and the last, none after it.
    await send('updateComponents', [card('b', 'a')].concat(column('root', 'b'), text('a')));
    expect(codes).toEqual([]);
    await send('updateComponents', [card('b', 'root')]);
    expect(codes).toEqual(['CYCLIC_REFERENCE']);
  });

  it('keeps applying other updates to a card with a cycle', async () => {
    const { el, codes, update } = await show([column('root', 'hello', 'loop'), text('hello'), card('loop', 'root')]);
    await update(text('hello', 'Changed'));
    expect(el.textContent).toContain('Changed');
    expect(codes()).toEqual([]);
  });

  it('stops a List template that leads back to its own list, whatever the data', async () => {
    const items = Array.from({ length: 12 }, () => ({ name: 'x' }));
    const { el, codes } = await show(
      [column('root', 'list'), { id: 'list', component: 'List', children: { componentId: 'row', path: '/items' } }, column('row', 'name', 'list'), text('name')],
      { items },
    );
    expect(el.querySelectorAll('[data-a2ui-id="row"]')).toHaveLength(12);
    expect(el.querySelectorAll('[data-a2ui-id="list"]')).toHaveLength(1);
    expect(new Set(codes())).toEqual(new Set(['CYCLIC_REFERENCE']));
  });
});

describe('an update that turns templates round', () => {
  it('does not recurse with the data on the way', async () => {
    const list = (id: string, componentId: string): Json => ({ id, component: 'List', children: { componentId, path: '/items' } });
    const items = Array.from({ length: 12 }, () => ({}));
    const { el, codes, update } = await show([list('root', 'a'), list('a', 'b'), text('b')], { items });
    await update(list('b', 'a'), list('root', 'b'), text('a'));
    expect(el.querySelectorAll('[data-a2ui-id="a"]')).toHaveLength(144);
    expect(codes()).toEqual([]);
  });
});

describe('the limits on nesting', () => {
  it('still refuses a card 1,000 deep without a cycle', async () => {
    const { drawn, codes } = await show(chain(1000));
    expect(drawn()).toEqual([]);
    expect(codes()).toEqual(['RECURSION_LIMIT_EXCEEDED']);
  });

  it('refuses the same card with a cycle in it', async () => {
    const { drawn, codes } = await show([...chain(1000).slice(0, -1), card('c1000', 'root')]);
    expect(drawn()).toEqual([]);
    expect(codes()).toEqual(['RECURSION_LIMIT_EXCEEDED']);
  });

  it('refuses an update that makes a card with a cycle too deep, and keeps the card', async () => {
    const { drawn, codes, update } = await show([column('root', 'loop'), card('loop', 'root')]);
    await update(column('root', 'loop', 'c1'), ...chain(60).slice(1));
    expect(codes()).toEqual(['RECURSION_LIMIT_EXCEEDED']);
    expect(drawn()).toEqual(['root', 'loop']);
  });

  it('refuses a few components that all hold each other, which would draw millions', async () => {
    const ids = ['root', ...Array.from({ length: 14 }, (_, i) => `n${i}`)];
    const { drawn, codes } = await show(ids.map((id) => column(id, ...ids)));
    expect(drawn()).toEqual([]);
    expect(codes()).toEqual(['RECURSION_LIMIT_EXCEEDED']);
  });
});
