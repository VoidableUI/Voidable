import '@voidable/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { html } from 'lit';
import { VOID_A2UI_CATALOG_IDS, type VoidA2uiMessageDetail, type VoidA2uiSurface } from '../src/index.js';

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

async function show(components: object[], dataModel: object, sendDataModel: boolean, setup?: (el: VoidA2uiSurface) => void) {
  const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
  setup?.(el);
  const sent: VoidA2uiMessageDetail[] = [];
  el.addEventListener('void-a2ui-message', (e) => sent.push((e as CustomEvent<VoidA2uiMessageDetail>).detail));
  document.body.append(el);
  el.processPayload([
    { version: '1.0', createSurface: { surfaceId: 's', catalogId: VOID_A2UI_CATALOG_IDS.v1_0, components, dataModel, sendDataModel } },
  ]);
  await el.updateComplete;
  await wait();
  return { el, sent };
}

const CARD = [
  { id: 'root', component: 'Column', children: ['name', 'list', 'send'] },
  { id: 'name', component: 'TextField', label: 'Name', value: { '@path': '/name' } },
  { id: 'list', component: 'List', children: { path: '/items', componentId: 'item' } },
  { id: 'item', component: 'Text', text: { '@path': 'title' } },
  { id: 'send', component: 'Button', child: 'sendText', action: { event: { name: 'send' } } },
  { id: 'sendText', component: 'Text', text: 'Send' },
];
const DATA = { name: 'Ada', items: [{ title: 'One' }, { title: 'Two' }] };

afterEach(() => document.body.replaceChildren());

describe('getSurfaceData', () => {
  it('reads the data of a surface without sendDataModel, as a copy, and sends none of it', async () => {
    const { el, sent } = await show(CARD, structuredClone(DATA), false);
    expect(el.getDataModel()).toBeUndefined();
    const data = el.getSurfaceData()!;
    expect(data).toEqual(DATA);
    (data.items as unknown[]).push({ title: 'Three' });
    data.name = 'Changed';
    expect(el.getSurfaceData()).toEqual(DATA);
    (el.querySelector('[data-a2ui-id="send"]') as HTMLElement).dispatchEvent(new CustomEvent('void-click'));
    await wait();
    expect(sent).toHaveLength(1);
    expect(sent[0].dataModel).toBeUndefined();
  });

  it('agrees with getDataModel for a surface that sends its data', async () => {
    const { el } = await show(CARD, structuredClone(DATA), true);
    expect(el.getSurfaceData()).toEqual((el.getDataModel() as { surfaces: Record<string, unknown> }).surfaces.s);
  });

  it('is undefined with no surface bound', () => {
    expect((document.createElement('void-a2ui-surface') as VoidA2uiSurface).getSurfaceData()).toBeUndefined();
  });
});

describe('data-a2ui-id and data-a2ui-path', () => {
  it('are on every drawn component, with the template copies told apart by path', async () => {
    const { el } = await show(CARD, structuredClone(DATA), false);
    const pairs = [...el.querySelectorAll('[data-a2ui-id]')].map((n) => `${n.getAttribute('data-a2ui-id')}@${n.getAttribute('data-a2ui-path')}`);
    expect(pairs).toEqual(['root@/', 'name@/', 'list@/', 'item@/items/0', 'item@/items/1', 'send@/', 'sendText@/']);
    expect(el.querySelector(':scope > [data-a2ui-id="root"]')).not.toBeNull();
  });

  it('are the same in a second surface drawn from the same card', async () => {
    const read = (el: Element) => [...el.querySelectorAll('[data-a2ui-id]')].map((n) => [n.getAttribute('data-a2ui-id'), n.getAttribute('data-a2ui-path')]);
    const a = await show(CARD, structuredClone(DATA), false);
    const b = await show(CARD, structuredClone(DATA), false);
    expect(read(b.el)).toEqual(read(a.el));
  });

  it('reach a custom renderer through ctx.componentAttrs', async () => {
    const { el } = await show(CARD, structuredClone(DATA), false, (s) => {
      s.renderers = { Text: (node, ctx) => html`<b class="custom" ${ctx.componentAttrs(node)}>x</b>` };
    });
    expect([...el.querySelectorAll('b.custom')].map((n) => n.getAttribute('data-a2ui-path'))).toEqual(['/items/0', '/items/1', '/']);
  });
});
