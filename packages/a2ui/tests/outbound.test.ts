import '@voidable/ui';
import { readFileSync, realpathSync } from 'node:fs';
import _Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentFunction } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/v1_0';
import { VOID_A2UI_CATALOG_IDS, type VoidA2uiMessageDetail, type VoidA2uiSurface } from '../src/index.js';

const dir = realpathSync(process.cwd() + '/node_modules/@a2ui/web_core') + '/src/v1_0/schemas/';
const load = (f: string) => JSON.parse(readFileSync(dir + f, 'utf8'));
const Ajv2020 = (_Ajv2020 as unknown as { default: typeof _Ajv2020 }).default ?? _Ajv2020;
const ajv = new (Ajv2020 as unknown as new (o: object) => any)({ strict: false, allErrors: true });
(addFormats as unknown as (a: unknown) => void)(ajv);
// common_types.json points at a catalog's function union; any function call object stands for it here.
ajv.addSchema({ $id: 'https://a2ui.org/specification/v1_0/catalog.json', $defs: { anyFunction: { type: 'object', additionalProperties: true } } });
ajv.addSchema(load('common_types.json'));
ajv.addSchema(load('catalog_definition.json'));
const validate = ajv.compile(load('renderer_to_agent.json'));
const validateCaps = ajv.compile(load('renderer_capabilities.json'));
const validateModel = ajv.compile(load('renderer_data_model.json'));

const withLookup = () => [
  basicCatalog.copyWith({ agentFunctions: [new AgentFunction({ name: 'lookup', returnType: 'string', handler: () => '' })] }),
] as never;
const LOOKUP = { '@call': 'lookup', args: {}, returnType: 'string' };

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

async function show(components: object[], dataModel: object = {}, sendDataModel = true) {
  const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
  el.catalogs = withLookup();
  const details: VoidA2uiMessageDetail[] = [];
  el.addEventListener('void-a2ui-message', (e) => {
    details.push((e as CustomEvent<VoidA2uiMessageDetail>).detail);
    if ('callAgentFunction' in (e as CustomEvent<VoidA2uiMessageDetail>).detail.message) e.preventDefault();
  });
  document.body.append(el);
  el.processPayload([
    { version: '1.0', createSurface: { surfaceId: 's', catalogId: VOID_A2UI_CATALOG_IDS.v1_0, components, dataModel, sendDataModel } },
  ]);
  await el.updateComplete;
  await wait();
  return { el, details };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('void-a2ui-message', () => {
  it('carries an action as a valid envelope with userMessage and the data model', async () => {
    const { el, details } = await show(
      [
        { id: 'root', component: 'Button', child: 't', action: { event: { name: 'go', userMessage: 'Going', context: { x: { '@path': '/x' } } } } },
        { id: 't', component: 'Text', text: 'Go' },
      ],
      { x: 1 },
    );
    (el.querySelector('void-button') as HTMLElement).dispatchEvent(new CustomEvent('void-click', { bubbles: true }));
    await wait();
    expect(details).toHaveLength(1);
    const msg = details[0]!.message as { action: Record<string, unknown> };
    expect(validate(details[0]!.message), JSON.stringify(validate.errors)).toBe(true);
    expect(msg.action.userMessage).toBe('Going');
    expect(msg.action.name).toBe('go');
    expect(validateModel(details[0]!.dataModel), JSON.stringify(validateModel.errors)).toBe(true);
  });

  it('answers callAgentFunction through the app and resolves with agentFunctionResponse', async () => {
    const { el, details } = await show(
      [{ id: 'root', component: 'Text', text: LOOKUP }],
    );
    el.sendWaitingLookups();
    await wait();
    const call = details.find((d) => 'callAgentFunction' in d.message);
    expect(call, 'a callAgentFunction envelope').toBeTruthy();
    expect(validate(call!.message), JSON.stringify(validate.errors)).toBe(true);
    const { callAgentFunction } = call!.message as { callAgentFunction: { functionCallId: string } };
    el.processPayload([{ version: '1.0', agentFunctionResponse: { functionCallId: callAgentFunction.functionCallId, value: 'hello' } }]);
    await el.updateComplete;
    await wait();
    expect(el.textContent).toContain('hello');
  });

  it('fails an unclaimed callAgentFunction at once instead of waiting for the timeout', async () => {
    const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
    el.catalogs = withLookup();
    const errors: { code: string; message: string }[] = [];
    el.addEventListener('void-a2ui-error', (e) => errors.push((e as CustomEvent).detail));
    document.body.append(el);
    el.processPayload([
      { version: '1.0', createSurface: { surfaceId: 's', catalogId: VOID_A2UI_CATALOG_IDS.v1_0, components: [{ id: 'root', component: 'Text', text: LOOKUP }] } },
    ]);
    await el.updateComplete;
    el.sendWaitingLookups();
    await wait(100);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('sends rendererFunctionResponse for callRendererFunction', async () => {
    const { el, details } = await show([{ id: 'root', component: 'Text', text: 'x' }]);
    el.processPayload([
      { version: '1.0', callRendererFunction: { functionCallId: 'c1', callFunction: { '@call': 'length', catalogId: VOID_A2UI_CATALOG_IDS.v1_0, args: { value: 'abcd' } } } },
    ]);
    await wait();
    const res = details.find((d) => 'rendererFunctionResponse' in d.message);
    expect(res, 'a rendererFunctionResponse envelope').toBeTruthy();
    expect(validate(res!.message), JSON.stringify(validate.errors)).toBe(true);
  });
});

describe('error envelopes', () => {
  it('reports each failure once, as a valid envelope', async () => {
    const at = (path: string) => ({ '@call': 'formatDate', args: { value: { '@path': path }, format: 'yyyy' } });
    const cases: [string, object][] = [
      ['EXPRESSION_ERROR', { id: 'root', component: 'Text', text: at('/missing') }],
      ['BLOCKED_URL', { id: 'root', component: 'Image', url: 'javascript:alert(1)' }],
      ['VALIDATION_FAILED', { id: 'root', component: 'Nope' }],
    ];
    for (const [code, component] of cases) {
      const { el, details } = await show([{ id: 'root', component: 'Text', text: 'x' }], { a: 1 });
      el.strict = true;
      await el.updateComplete;
      el.processPayload([
        { version: '1.0', createSurface: { surfaceId: 's', catalogId: VOID_A2UI_CATALOG_IDS.v1_0, dataModel: { a: 1 }, components: [{ id: 'root', component: 'Text', text: 'x' }] } },
        { version: '1.0', updateComponents: { surfaceId: 's', components: [component] } },
      ]);
      await wait();
      const sent = details.map((d) => d.message);
      expect(sent.map((m) => (m.error as { code: string }).code), code).toEqual([code]);
      expect(validate(sent[0]), JSON.stringify(validate.errors)).toBe(true);
      expect((sent[0]!.error as { message: string }).message).not.toContain('\n');
      expect(details[0]!.dataModel).toBeUndefined();
      el.remove();
    }
  });
});

describe('one failure, one envelope', () => {
  const create = (surfaceId = 's', text = 'x', dataModel: object = {}) => ({
    version: '1.0',
    createSurface: { surfaceId, catalogId: VOID_A2UI_CATALOG_IDS.v1_0, dataModel, components: [{ id: 'root', component: 'Text', text }] },
  });
  const failing = { '@call': 'formatDate', args: { value: { '@path': '/missing' }, format: 'yyyy' } };

  /** A surface that shows a card, then takes `messages`: what it sent, and the error events. */
  async function apply(strict: boolean, messages: object[], how: 'payload' | 'processPayload' = 'payload') {
    const { el, details } = await show([{ id: 'root', component: 'Text', text: 'x' }], { a: 1 });
    el.strict = strict;
    await el.updateComplete;
    // A change of `strict` makes a new processor, without the first card.
    el.processPayload([{ version: '1.0', deleteSurface: { surfaceId: 's' } }, create('s', 'first', { a: 1 })]);
    await el.updateComplete;
    await wait();
    details.length = 0;
    const errors: { code: string }[] = [];
    el.addEventListener('void-a2ui-error', (e) => errors.push((e as CustomEvent).detail));
    if (how === 'payload') el.payload = messages;
    else el.processPayload(messages);
    await el.updateComplete;
    await wait();
    for (const d of details) expect(validate(d.message), JSON.stringify(validate.errors)).toBe(true);
    return { el, details, errors, messages: details.map((d) => d.message), sent: details.map((d) => d.message.error as Record<string, unknown>) };
  }

  for (const strict of [false, true]) {
    for (const how of ['payload', 'processPayload'] as const) {
      it(`sends a processing error on an existing surface once (strict ${strict}, ${how})`, async () => {
        const { el, errors, sent } = await apply(strict, [create('s', 'second')], how);
        expect(sent).toEqual([{ code: 'INTEGRITY_ERROR', message: expect.stringContaining('already exists'), surfaceId: 's' }]);
        expect(errors.map((e) => e.code)).toEqual(['INTEGRITY_ERROR']);
        expect(el.textContent).toContain('first');
      });
    }

    it(`sends a processing error on an unknown surface once (strict ${strict})`, async () => {
      const { errors, sent } = await apply(strict, [
        { version: '1.0', updateDataModel: { surfaceId: 'nowhere', path: '/', value: { a: 1 } } },
      ]);
      expect(sent).toHaveLength(1);
      expect(sent[0]!.surfaceId).toBe('nowhere');
      expect(errors).toHaveLength(1);
    });

    it(`sends a failed function call in a binding once (strict ${strict})`, async () => {
      const { errors, sent } = await apply(strict, [
        { version: '1.0', updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'Text', text: failing }] } },
      ]);
      expect(sent.map((e) => e.code)).toEqual(['EXPRESSION_ERROR']);
      expect(errors).toHaveLength(1);
    });

    it(`answers a failed callRendererFunction once, in its response (strict ${strict})`, async () => {
      const { messages } = await apply(strict, [
        { version: '1.0', callRendererFunction: { functionCallId: 'c1', callFunction: { '@call': 'nope', catalogId: VOID_A2UI_CATALOG_IDS.v1_0, args: {} } } },
      ]);
      expect(messages).toEqual([
        { version: '1.0', rendererFunctionResponse: { functionCallId: 'c1', error: expect.objectContaining({ code: 'INVALID_FUNCTION_CALL' }) } },
      ]);
    });

    it(`sends a function call the agent failed once, naming the call (strict ${strict})`, async () => {
      const { el, details } = await apply(strict, [
        { version: '1.0', updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'Text', text: LOOKUP }] } },
      ]);
      el.sendWaitingLookups();
      await wait();
      const messages = details.map((d) => d.message);
      const calls = messages.filter((m) => 'callAgentFunction' in m);
      expect(calls).toHaveLength(1);
      const { functionCallId } = calls[0]!.callAgentFunction as { functionCallId: string };
      const after: Record<string, unknown>[] = [];
      el.addEventListener('void-a2ui-message', (e) => after.push((e as CustomEvent<VoidA2uiMessageDetail>).detail.message));
      el.processPayload([{ version: '1.0', agentFunctionResponse: { functionCallId, error: { code: 'FAILED', message: 'No.' } } }]);
      await wait();
      expect(after).toHaveLength(1);
      expect(after[0]!.error).toMatchObject({ functionCallId });
    });
  }

  it('sends an error only the surface sees beside one of the processor, each once', async () => {
    const { sent } = await apply(false, [
      { version: '1.0', updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'Text', text: failing }] } },
      create('s', 'second'),
    ]);
    expect(sent.map((e) => e.code).sort()).toEqual(['EXPRESSION_ERROR', 'INTEGRITY_ERROR']);
  });

  it('sends a processing error once when an error listener applies messages itself', async () => {
    const { el, details } = await show([{ id: 'root', component: 'Text', text: 'x' }]);
    el.addEventListener('void-a2ui-error', () => {
      el.processPayload([{ version: '1.0', updateDataModel: { surfaceId: 's', path: '/', value: { b: 1 } } }]);
    });
    el.processPayload([create('s', 'second')]);
    await wait();
    expect(details.map((d) => (d.message.error as { code: string }).code)).toEqual(['INTEGRITY_ERROR']);
  });
});

describe('replacing a card', () => {
  it('draws a whole new card on the same element after deleteSurface, without the old input', async () => {
    const card = (label: string, name: string) => ({
      version: '1.0',
      createSurface: {
        surfaceId: 's',
        catalogId: VOID_A2UI_CATALOG_IDS.v1_0,
        dataModel: { name },
        components: [{ id: 'root', component: 'TextField', label, value: { '@path': '/name' } }],
      },
    });
    const { el, details } = await show([{ id: 'root', component: 'Text', text: 'Old card' }], { name: 'typed' });
    const errors: unknown[] = [];
    el.addEventListener('void-a2ui-error', (e) => errors.push((e as CustomEvent).detail));
    el.payload = [{ version: '1.0', deleteSurface: { surfaceId: 's' } }, card('New card', 'fresh')];
    await el.updateComplete;
    await wait();
    expect(el.textContent).not.toContain('Old card');
    expect(el.querySelector('[data-a2ui-id="root"]')).toBeTruthy();
    expect(el.innerHTML).toContain('New card');
    expect(el.getSurfaceData()).toEqual({ name: 'fresh' });
    expect(errors).toEqual([]);
    expect(details).toEqual([]);
  });
});

describe('getCapabilities', () => {
  it('keys version 1.0 as the specification names it', async () => {
    const { el } = await show([{ id: 'root', component: 'Text', text: 'x' }]);
    const caps = el.getCapabilities({ versions: ['v1.0'] });
    expect(validateCaps(caps), JSON.stringify(validateCaps.errors)).toBe(true);
    expect(Object.keys(caps)).toEqual(['1.0']);
  });
});
