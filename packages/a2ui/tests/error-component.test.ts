// `componentId` on `void-a2ui-error` when an expression fails: which component holds it, and when that is not known.
import '@voidable/ui';
import { readFileSync, realpathSync } from 'node:fs';
import _Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { MessageProcessor, createFunctionImplementation, type Catalog } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/v1_0';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { VOID_A2UI_CATALOG_IDS, type VoidA2uiErrorDetail, type VoidA2uiSurface } from '../src/index.js';

const dir = realpathSync(process.cwd() + '/node_modules/@a2ui/web_core') + '/src/v1_0/schemas/';
const load = (f: string) => JSON.parse(readFileSync(dir + f, 'utf8'));
const Ajv2020 = (_Ajv2020 as unknown as { default: typeof _Ajv2020 }).default ?? _Ajv2020;
const ajv = new (Ajv2020 as unknown as new (o: object) => any)({ strict: false, allErrors: true });
(addFormats as unknown as (a: unknown) => void)(ajv);
ajv.addSchema({ $id: 'https://a2ui.org/specification/v1_0/catalog.json', $defs: { anyFunction: { type: 'object', additionalProperties: true } } });
ajv.addSchema(load('common_types.json'));
ajv.addSchema(load('catalog_definition.json'));
const validate = ajv.compile(load('renderer_to_agent.json'));

type Json = Record<string, unknown>;
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const at = (path: string) => ({ '@path': path });
const pattern = (path: string, regex: string) => ({ '@call': 'regex', args: { value: at(path), pattern: regex } });
const field = (id: string, path: string, regex = '(') => ({
  id, component: 'TextField', label: id, value: at(path), checks: [{ condition: pattern(path, regex), message: 'Not valid' }],
});
const date = (path: string) => ({ '@call': 'formatDate', args: { value: at(path), format: 'yyyy' } });
const column = (...children: string[]) => ({ id: 'root', component: 'Column', children });

async function show(components: Json[], dataModel: Json, setup: (el: VoidA2uiSurface) => void = () => {}) {
  const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
  const errors: VoidA2uiErrorDetail[] = [];
  const sent: Json[] = [];
  el.addEventListener('void-a2ui-error', (e) => errors.push((e as CustomEvent<VoidA2uiErrorDetail>).detail));
  el.addEventListener('void-a2ui-message', (e) => sent.push((e as CustomEvent).detail.message));
  setup(el);
  document.body.append(el);
  el.processPayload([
    { version: '1.0', createSurface: { surfaceId: 's', catalogId: VOID_A2UI_CATALOG_IDS.v1_0, components, dataModel } },
  ]);
  const settled = async () => {
    await el.updateComplete;
    await wait();
  };
  await settled();
  /** What was reported since the last call. */
  const take = () => {
    for (const m of sent) expect(validate(m), JSON.stringify(validate.errors)).toBe(true);
    return { errors: errors.splice(0), envelopes: sent.splice(0).map((m) => m.error as Json) };
  };
  const set = async (path: string, value: unknown) => {
    el.processPayload([{ version: '1.0', updateDataModel: { surfaceId: 's', path, value } }]);
    await settled();
  };
  const update = async (...changed: Json[]) => {
    el.processPayload([{ version: '1.0', updateComponents: { surfaceId: 's', components: changed } }]);
    await settled();
  };
  return { el, take, set, update };
}

const ids = (list: { componentId?: unknown }[]) => list.map((e) => e.componentId);

afterEach(() => document.body.replaceChildren());

describe('componentId of a failing expression', () => {
  it('names the component whose check fails, in the event and the envelope', async () => {
    const { take } = await show([column('ok', 'bad'), field('ok', '/a', '^x'), field('bad', '/b')], { a: 'x', b: 'y' });
    const { errors, envelopes } = take();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: 'EXPRESSION_ERROR', surfaceId: 's', componentId: 'bad' });
    expect(envelopes).toEqual([{ code: 'EXPRESSION_ERROR', message: errors[0]!.message, surfaceId: 's', componentId: 'bad' }]);
  });

  it('names the component whose property fails', async () => {
    const { take } = await show([column('ok', 'bad'), { id: 'ok', component: 'Text', text: at('/a') }, { id: 'bad', component: 'Text', text: date('/missing') }], { a: 'x' });
    expect(ids(take().errors)).toEqual(['bad']);
  });

  it('names the component of a call inside another call', async () => {
    const text = { '@call': 'formatString', args: { value: date('/missing') } };
    const { take } = await show([column('t'), { id: 't', component: 'Text', text }], { a: 1 });
    const { errors } = take();
    expect(errors.length).toBeGreaterThan(0);
    expect(new Set(ids(errors))).toEqual(new Set(['t']));
  });

  it('names the component again when typing evaluates its check again, and no other', async () => {
    const { el, take } = await show([column('one', 'two'), field('one', '/a'), field('two', '/b')], { a: 'x', b: 'y' });
    expect(ids(take().errors)).toEqual(['one', 'two']);
    const inputs = el.querySelectorAll('input');
    for (const [i, id] of [[1, 'two'], [0, 'one']] as const) {
      inputs[i]!.value += '!';
      inputs[i]!.dispatchEvent(new Event('input', { bubbles: true }));
      await wait();
      const { errors, envelopes } = take();
      expect(ids(errors)).toEqual([id]);
      expect(ids(envelopes)).toEqual([id]);
    }
  });

  it('names a component whose expression fails only after a change of the data', async () => {
    const { take, set } = await show([column('a', 'b'), { id: 'a', component: 'Text', text: date('/va') }, { id: 'b', component: 'Text', text: date('/vb') }], { va: '2026-12-20', vb: '2026-12-20' });
    expect(take().errors).toEqual([]);
    await set('/vb', null);
    expect(ids(take().errors)).toEqual(['b']);
  });

  it('names the template component of a list, once for all rows, and for rows added later', async () => {
    const { take, set } = await show(
      [{ id: 'root', component: 'List', children: { path: '/items', componentId: 'row' } }, { id: 'row', component: 'Text', text: date('day') }],
      { items: [{ day: '2026-12-20' }, { day: null }, { day: null }] },
    );
    expect(ids(take().errors)).toEqual(['row']);
    await set('/items/3', { day: null });
    const { errors, envelopes } = take();
    expect(ids(errors)).toEqual(['row']);
    expect(ids(envelopes)).toEqual(['row']);
  });

  it('names the template component for a check, not the list', async () => {
    const { take } = await show(
      [
        { id: 'root', component: 'List', children: { path: '/items', componentId: 'row' } },
        field('row', 'name'),
      ],
      { items: [{ name: 'x' }, { name: 'y' }] },
    );
    expect(ids(take().errors)).toEqual(['row']);
  });

  it('names a component that arrives or changes later', async () => {
    const { take, update } = await show([column('late'), { id: 'other', component: 'Text', text: 'x' }], { a: 'x' });
    take();
    await update(field('late', '/a'));
    expect(ids(take().errors)).toEqual(['late']);
    await update(field('late', '/a', '['));
    expect(ids(take().errors)).toEqual(['late']);
  });

  for (const [what, expression] of [
    ['an unknown function', '${nope(value: 1)}'],
    ['an unknown argument', '${formatDate(value: ${/a}, format: "yyyy", colour: "red")}'],
    ['a missing value', '${formatDate(value: ${/missing}, format: "yyyy")}'],
  ] as const) {
    it(`names the component of a template string with ${what}`, async () => {
      const text = { '@call': 'formatString', args: { value: expression } };
      const { take } = await show([column('ok', 't'), { id: 'ok', component: 'Text', text: date('/a') }, { id: 't', component: 'Text', text }], { a: '2026-12-20' });
      const { errors } = take();
      expect(errors.length).toBeGreaterThan(0);
      expect(new Set(ids(errors))).toEqual(new Set(['t']));
    });
  }

  it('names the button whose function fails when it is pressed', async () => {
    const action = { functionCall: { '@call': 'openUrl', args: { url: at('/url') } } };
    const { el, take } = await show([column('go'), { id: 'go', component: 'Button', child: 't', action }, { id: 't', component: 'Text', text: 'Go' }], { url: 'javascript:void 0' });
    expect(take().errors).toEqual([]);
    el.querySelector('void-button')!.dispatchEvent(new CustomEvent('void-click', { bubbles: true }));
    await wait();
    expect(ids(take().errors)).toEqual(['go']);
  });

  it('works with catalogs of the application', async () => {
    const boom = createFunctionImplementation({ name: 'boom', returnType: 'string', schema: z.object({ value: z.any() }) } as never, () => {
      throw new Error('Boom');
    });
    const { take } = await show([column('t'), { id: 't', component: 'Text', text: { '@call': 'boom', args: { value: at('/a') } } }], { a: 1 }, (el) => {
      el.catalogs = [basicCatalog.copyWith({ functions: [...basicCatalog.functions.values(), boom] as never })] as never;
    });
    expect(take().errors).toMatchObject([{ message: 'Boom', componentId: 't' }]);
  });

  it('fires for every component with one fault, but sends the agent ten envelopes at most', async () => {
    const names = Array.from({ length: 40 }, (_, i) => `f${i}`);
    const { take } = await show([column(...names), ...names.map((n) => field(n, `/${n}`))], Object.fromEntries(names.map((n) => [n, 'x'])));
    const { errors, envelopes } = take();
    expect(ids(errors)).toEqual(names);
    expect(ids(envelopes)).toEqual(names.slice(0, 10));
  });
});

describe('no componentId when the component is not known', () => {
  it('for a system function that is refused', async () => {
    const { take } = await show([column('t'), { id: 't', component: 'Text', text: { '@call': '@index' } }], { a: 1 });
    const { errors } = take();
    expect(errors).toHaveLength(1);
    expect('componentId' in errors[0]!).toBe(false);
  });

  it('for a call that fails later, on its own time', async () => {
    const later = createFunctionImplementation({ name: 'later', returnType: 'string', schema: z.object({ value: z.any() }) } as never, (async () => {
      await wait(5);
      throw new Error('Too late');
    }) as never);
    const { take } = await show([column('t'), { id: 't', component: 'Text', text: { '@call': 'later', args: { value: at('/a') } } }], { a: 1 }, (el) => {
      el.catalogs = [basicCatalog.copyWith({ functions: [...basicCatalog.functions.values(), later] as never })] as never;
    });
    const { errors, envelopes } = take();
    expect(errors.map((e) => e.message)).toEqual(['Too late']);
    expect('componentId' in errors[0]!).toBe(false);
    expect('componentId' in envelopes[0]!).toBe(false);
  });

  it('with a processor that createVoidA2uiProcessor did not make', async () => {
    const { take } = await show([column('bad'), field('bad', '/b')], { b: 'y' }, (el) => {
      el.processor = new MessageProcessor([basicCatalog as unknown as Catalog<never>], undefined, { version: 'v1.0' }) as never;
    });
    const { errors } = take();
    expect(errors).toHaveLength(1);
    expect('componentId' in errors[0]!).toBe(false);
  });
});
