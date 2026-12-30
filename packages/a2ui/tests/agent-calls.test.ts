import '@voidable/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentFunction, createFunctionImplementation } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/v1_0';
import { z } from 'zod';
import {
  createVoidA2uiProcessor,
  VOID_A2UI_CATALOG_IDS,
  type A2uiAgentCalls,
  type VoidA2uiMessageDetail,
  type VoidA2uiSubmitDetail,
  type VoidA2uiSurface,
  type VoidA2uiWaitingDetail,
} from '../src/index.js';

type Json = Record<string, any>;
const MODES: A2uiAgentCalls[] = ['action', 'live', 'off'];
/** Longer than the pause in typing after which `live` sends. */
const PAUSE = 450;

const agentFn = (name: string, requiresUserActivation = false) =>
  new AgentFunction({ name, returnType: 'string', handler: () => '', requiresUserActivation });
const shout = createFunctionImplementation(
  { name: 'shout', returnType: 'string', schema: z.object({ value: z.any() }) } as never,
  ((args: { value: string }) => args.value.toUpperCase()) as never,
);

const declared = () => [basicCatalog.copyWith({
  functions: [...basicCatalog.functions.values(), shout] as never,
  agentFunctions: [agentFn('lookup'), agentFn('other'), agentFn('guarded', true)],
})] as never;

const at = (path: string) => ({ '@path': path });
const call = (name: string, args: Json = { q: at('/q') }) => ({ '@call': name, args });
const LOOKUP = call('lookup');
const create = (components: object[], dataModel: object = {}, surfaceId = 's') => ({
  version: '1.0',
  createSurface: { surfaceId, catalogId: VOID_A2UI_CATALOG_IDS.v1_0, components, dataModel },
});
const update = (value: unknown, path = '/q') => ({ version: '1.0', updateDataModel: { surfaceId: 's', path, value } });
const field = (id = 'field', path = '/q') => ({ id, component: 'TextField', label: id, value: at(path) });
const button = (id: string, action: object) => [
  { id, component: 'Button', child: `${id}Label`, action },
  { id: `${id}Label`, component: 'Text', text: id },
];
const card = (...parts: Json[]) => [{ id: 'root', component: 'Column', children: parts.filter((p) => !p.id.endsWith('Label')).map((p) => p.id) }, ...parts];
const answerText = (value: unknown = LOOKUP) => ({ id: 'answer', component: 'Text', text: value });

async function settle(el: VoidA2uiSurface) {
  for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0);
  await el.updateComplete;
}

async function show(components: object[], dataModel: object = {}, { mode = 'action' as A2uiAgentCalls | undefined, catalogs = declared() as unknown, processor = undefined as unknown } = {}) {
  const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
  if (mode) el.agentCalls = mode;
  if (catalogs) el.catalogs = catalogs as never;
  if (processor) el.processor = processor as never;
  const calls: { id: string; name: string; args: Json }[] = [];
  const messages: Json[] = [];
  const errors: Json[] = [];
  const submits: VoidA2uiSubmitDetail[] = [];
  const waits: VoidA2uiWaitingDetail[] = [];
  el.addEventListener('void-a2ui-message', (e) => {
    const { message } = (e as CustomEvent<VoidA2uiMessageDetail>).detail as { message: Json };
    messages.push(message);
    if (!message.callAgentFunction) return;
    e.preventDefault();
    const { functionCallId, callFunction } = message.callAgentFunction;
    calls.push({ id: functionCallId, name: callFunction['@call'], args: callFunction.args });
  });
  el.addEventListener('void-a2ui-error', (e) => errors.push((e as CustomEvent).detail));
  el.addEventListener('void-a2ui-submit', (e) => submits.push((e as CustomEvent).detail));
  el.addEventListener('void-a2ui-waiting', (e) => waits.push((e as CustomEvent).detail));
  document.body.append(el);
  el.processPayload([create(components, dataModel)]);
  await settle(el);

  const input = (id = 'field', nth = 0) => el.querySelectorAll(`[data-a2ui-id="${id}"] void-input`)[nth] as HTMLElement & { value: string };
  return {
    el, calls, messages, errors, submits, waits, input,
    type: async (text: string, id = 'field', nth = 0) => {
      input(id, nth).dispatchEvent(new CustomEvent('void-input', { bubbles: true, detail: { value: text } }));
      await settle(el);
    },
    enter: async (id = 'field', nth = 0) => {
      input(id, nth).querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await settle(el);
    },
    press: async (id: string, nth = 0) => {
      el.querySelectorAll(`[data-a2ui-id="${id}"]`)[nth]!.dispatchEvent(new CustomEvent('void-click', { bubbles: true }));
      await settle(el);
    },
    answer: async (value: unknown, nth = calls.length - 1) => {
      el.processPayload([{ version: '1.0', agentFunctionResponse: { functionCallId: calls[nth]!.id, value } }]);
      await settle(el);
    },
    refuse: async (nth = calls.length - 1) => {
      el.processPayload([{ version: '1.0', agentFunctionResponse: { functionCallId: calls[nth]!.id, error: { code: 'FAILED', message: 'No.' } } }]);
      await settle(el);
    },
    pause: async (ms = PAUSE) => {
      await vi.advanceTimersByTimeAsync(ms);
      await settle(el);
    },
    shown: () => el.querySelector('[data-a2ui-id="answer"]')?.textContent?.trim(),
    notice: () => el.querySelector('.void-a2ui-notice')?.textContent ?? null,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('agent-calls="action"', () => {
  it('is the default, also for an unknown value', async () => {
    const s = await show(card(field(), answerText()), {}, { mode: undefined });
    expect(s.el.agentCalls).toBe('action');
    s.el.setAttribute('agent-calls', 'always');
    await s.type('ada');
    await s.pause();
    expect(s.calls).toEqual([]);
  });

  const places: [string, (fn: Json) => object[]][] = [
    ['a value', (fn) => card(field(), answerText(fn))],
    ['an argument of formatString', (fn) => card(field(), answerText({ '@call': 'formatString', args: { value: fn } }))],
    ['a check', (fn) => card({ ...field(), checks: [{ condition: fn, message: 'Taken' }] })],
  ];
  for (const [kind, name, catalogs] of [['declared', 'lookup', declared()], ['undeclared', 'unknownToUs', undefined]] as const) {
    for (const [place, components] of places) {
      it(`sends a ${kind} function in ${place} on Enter only, once`, async () => {
        const s = await show(components(call(name)), { q: 'draft' }, { catalogs });
        await s.type('a');
        await s.type('ad');
        await s.type('ada');
        await s.pause(5000);
        expect(s.calls).toEqual([]);
        expect(s.errors).toEqual([]);
        await s.enter();
        await s.enter();
        expect(s.calls).toMatchObject([{ name, args: { q: 'ada' } }]);
      });
    }
  }

  it('NoLookupOnMountOrRestoredInput: opening, remounting, a new version of the card, carried-over text and a change of the setting send nothing', async () => {
    for (const mode of MODES) {
      const s = await show(card(field(), answerText()), { q: 'draft' }, { mode });
      s.el.processPayload([update('carried over')]);
      await s.pause();
      s.el.processPayload([{ version: '1.0', updateComponents: { surfaceId: 's', components: [answerText({ '@call': 'formatString', args: { value: LOOKUP } })] } }]);
      await s.pause();
      s.el.processPayload([{ version: '1.0', deleteSurface: { surfaceId: 's' } }, create(card(field(), answerText()), { q: 'draft' }), update('typed before')]);
      await s.pause();
      s.el.remove();
      document.body.append(s.el);
      s.el.processPayload([create(card(field(), answerText()), { q: 'draft' })]);
      await s.pause();
      for (const next of [...MODES, ...[...MODES].reverse(), mode]) {
        s.el.agentCalls = next;
        await s.pause();
      }
      expect(s.calls, mode).toEqual([]);
      expect(s.errors, mode).toEqual([]);
      s.el.remove();
    }
  });

  it('keeps silent when an element with a shared processor is mounted again after typing', async () => {
    const sent: Json[] = [];
    const processor = createVoidA2uiProcessor({ catalogs: declared(), outboundListener: (m: unknown) => void sent.push(m as Json), unifiedOutbound: true } as never);
    const s = await show(card(field(), answerText()), {}, { mode: 'live', processor });
    await s.type('ada');
    s.el.remove();
    await s.pause();
    document.body.append(s.el);
    await s.pause();
    expect(sent).toEqual([]);
    await s.enter();
    expect(sent.filter((m) => m.callAgentFunction)).toHaveLength(1);
  });

  it('EnterLookupPreservesDraft: shows the answer; the field keeps its text and the submit event names the lookup', async () => {
    const s = await show(card(field(), answerText()));
    await s.type('ada');
    const before = s.input();
    await s.enter();
    expect(s.submits).toHaveLength(1);
    expect(s.submits[0]!.lookups).toEqual([{ functionName: 'lookup', sent: true }]);
    await s.answer('Ada Lovelace');
    expect(s.shown()).toBe('Ada Lovelace');
    expect(s.input()).toBe(before);
    expect(s.el.getSurfaceData()).toEqual({ q: 'ada' });
    expect(s.messages.filter((m) => m.action)).toEqual([]);
    await s.enter();
    expect(s.submits[1]!.lookups).toEqual([{ functionName: 'lookup', sent: false }]);
    expect(s.calls).toHaveLength(1);
  });

  it('sends only the lookups that read the field, and says so on submit', async () => {
    const s = await show(card(field(), field('second', '/r'), field('plain', '/p'), answerText(), { ...answerText(call('other', { r: at('/r') })), id: 'b' }));
    await s.type('ada');
    await s.type('half', 'second');
    await s.enter('plain');
    expect(s.calls).toEqual([]);
    expect(s.submits[0]!.lookups).toEqual([]);
    await s.enter();
    expect(s.calls).toMatchObject([{ name: 'lookup', args: { q: 'ada' } }]);
  });

  it('sends a lookup in a List row for the field of that row only', async () => {
    const s = await show([
      { id: 'root', component: 'List', children: { componentId: 'row', path: '/rows' } },
      { id: 'row', component: 'Column', children: ['field', 'answer', 'go'] },
      field('field', 'q'),
      answerText(call('lookup', { q: at('q') })),
      ...button('go', { functionCall: call('lookup', { q: at('q') }) }),
    ], { rows: [{ q: 'one' }, { q: 'two' }, { q: 'three' }] });
    await s.enter('field', 1);
    expect(s.calls.map((c) => c.args.q)).toEqual(['two']);
    await s.press('go', 2);
    expect(s.calls.map((c) => c.args.q)).toEqual(['two', 'three']);
  });

  it('sends once for a press on a lookup button, and shows the answer', async () => {
    const s = await show(card(field(), answerText(), ...button('go', { functionCall: LOOKUP }), ...button('cancel', { event: { name: 'cancel' } })));
    await s.type('ada');
    await s.press('cancel');
    expect(s.calls).toEqual([]);
    expect(s.messages.map((m) => m.action?.name)).toEqual(['cancel']);
    await s.press('go');
    expect(s.calls).toHaveLength(1);
    await s.answer('Ada Lovelace');
    expect(s.shown()).toBe('Ada Lovelace');
    // Pressed again, it asks again.
    await s.press('go');
    expect(s.calls).toHaveLength(2);
    await s.answer('Ada King');
    expect(s.shown()).toBe('Ada King');
  });

  it('leaves the lookups of other functions alone when a lookup button is pressed', async () => {
    const s = await show(card(field(), answerText(), { ...answerText(call('other')), id: 'b' }, ...button('go', { functionCall: LOOKUP })));
    await s.type('ada');
    await s.press('go');
    expect(s.calls.map((c) => c.name)).toEqual(['lookup']);
  });

  it('sends a lookup in the argument of another one, and then that one, for one Enter', async () => {
    const s = await show(card(field(), answerText(call('other', { x: LOOKUP }))));
    await s.type('ada');
    await s.enter();
    expect(s.calls.map((c) => c.name)).toEqual(['lookup']);
    await s.answer('id-1');
    expect(s.calls.map((c) => [c.name, c.args])).toEqual([['lookup', { q: 'ada' }], ['other', { x: 'id-1' }]]);
    await s.answer('Ada');
    expect(s.shown()).toBe('Ada');
    await s.type('bob');
    await s.pause();
    expect(s.calls).toHaveLength(2);
  });

  it('gives the answer to a local function around the lookup', async () => {
    const s = await show(card(field(), answerText(call('shout', { value: LOOKUP }))));
    await s.type('ada');
    await s.enter();
    await s.answer('found');
    expect(s.shown()).toBe('FOUND');
    expect(s.errors).toEqual([]);
  });
});

describe('agent-calls="live"', () => {
  it('LiveOptInOnlyOnNewEdit: sends after a pause in typing, not before an edit', async () => {
    const s = await show(card(field(), field('second', '/r'), answerText(), { ...answerText(call('other', { r: at('/r') })), id: 'b' }), { q: 'old', r: 'restored' }, { mode: 'live' });
    await s.pause(5000);
    expect(s.calls).toEqual([]);
    await s.type('a');
    await s.pause(200);
    await s.type('ada');
    await s.pause(200);
    expect(s.calls).toEqual([]);
    await s.pause();
    // Not the other field, whose text was there before.
    expect(s.calls).toMatchObject([{ name: 'lookup', args: { q: 'ada' } }]);
  });

  it('does not take text typed before the switch, or the blur after it, for an edit', async () => {
    const s = await show(card(field(), answerText()));
    await s.type('ada');
    s.el.agentCalls = 'live';
    await s.pause();
    s.input().dispatchEvent(new CustomEvent('void-change', { bubbles: true, detail: { value: 'ada' } }));
    await s.pause();
    expect(s.calls).toEqual([]);
    await s.type('ada l');
    await s.pause();
    expect(s.calls).toHaveLength(1);
  });

  it('cancels what waits for the pause when it is left', async () => {
    for (const next of ['action', 'off'] as const) {
      const s = await show(card(field(), answerText()), {}, { mode: 'live' });
      await s.type('ada');
      s.el.agentCalls = next;
      await s.pause();
      s.el.agentCalls = 'live';
      await s.pause();
      expect(s.calls, next).toEqual([]);
      s.el.remove();
    }
  });

  it('does not send text the agent wrote during the pause', async () => {
    const s = await show(card(field(), answerText()), {}, { mode: 'live' });
    await s.type('ada');
    s.el.processPayload([update('from the agent')]);
    await s.pause();
    expect(s.calls).toEqual([]);
  });

  it('sends at once on Enter, and not again after the pause', async () => {
    const s = await show(card(field(), answerText()), {}, { mode: 'live' });
    await s.type('ada');
    await s.enter();
    expect(s.calls).toHaveLength(1);
    await s.pause();
    expect(s.calls).toHaveLength(1);
  });

  it('never replaces a newer answer with a late one', async () => {
    const s = await show(card(field(), answerText()), {}, { mode: 'live' });
    await s.type('a');
    await s.pause();
    await s.type('ada');
    await s.pause();
    expect(s.calls.map((c) => c.args.q)).toEqual(['a', 'ada']);
    await s.answer('newer', 1);
    expect(s.shown()).toBe('newer');
    await s.answer('older', 0);
    expect(s.shown()).toBe('newer');
  });
});

describe('agent-calls="off"', () => {
  it('sends no lookup and reports no error', async () => {
    const s = await show(card(field(), answerText(), { ...answerText(call('guarded')), id: 'b' }), { q: 'x' }, { mode: 'off' });
    await s.type('ada');
    await s.enter();
    expect(s.el.waitingLookups).toEqual([]);
    expect(s.el.sendWaitingLookups()).toBe(0);
    await s.pause(40_000);
    expect(s.messages).toEqual([]);
    expect(s.errors).toEqual([]);
    expect(s.waits).toEqual([]);
    expect(s.notice()).toBeNull();
  });
});

describe('functions declared with requiresUserActivation', () => {
  it('ActivationRequiredEvenWithOptIn: typing never sends one, Enter does, and its answer is shown', async () => {
    for (const mode of ['live', 'action'] as const) {
      const s = await show(card(field(), answerText(call('guarded'))), {}, { mode });
      await s.type('ada');
      await s.pause(5000);
      expect(s.calls, mode).toEqual([]);
      expect(s.errors, mode).toEqual([]);
      await s.enter();
      expect(s.calls, mode).toMatchObject([{ name: 'guarded', args: { q: 'ada' } }]);
      await s.answer('Ada');
      expect(s.shown(), mode).toBe('Ada');
      s.el.remove();
    }
  });

  it('is sent once by its button, and the answer is shown', async () => {
    const s = await show(card(field(), answerText(call('guarded')), ...button('go', { functionCall: call('guarded') })));
    await s.type('ada');
    await s.press('go');
    expect(s.calls).toHaveLength(1);
    await s.answer('Ada');
    expect(s.shown()).toBe('Ada');
  });

  it('is still declared as such to the agent, and not in the catalog of the application', async () => {
    const catalogs = declared() as unknown as (typeof basicCatalog)[];
    const s = await show(card(field(), answerText(call('guarded'))), {}, { catalogs });
    const caps = JSON.stringify(s.el.getCapabilities({ versions: ['v1.0'], includeInlineCatalogs: true } as never));
    expect(caps).toMatch(/"guarded".{0,400}"requiresUserActivation":true/);
    const fn = catalogs[0]!.functions.get('guarded') as unknown as object;
    expect(Object.getOwnPropertyDescriptor(fn, 'requiresUserActivation')!.value).toBe(true);
  });
});

describe('a lookup that fails', () => {
  for (const how of ['no answer in 30 s', 'an error from the agent'] as const) {
    it(`is shown in the card (${how}), and the next one can succeed`, async () => {
      const s = await show(card(field(), answerText()), {});
      await s.type('ada');
      await s.enter();
      if (how === 'an error from the agent') await s.refuse();
      else await s.pause(30_000);
      expect(s.notice()).toBe('Couldn’t get an answer. Try again.');
      expect(s.errors).toHaveLength(1);
      expect(s.errors[0]).toMatchObject({ code: 'EXPRESSION_ERROR', functionCallId: s.calls[0]!.id });
      expect(s.el.getSurfaceData()).toEqual({ q: 'ada' });
      // The same text once more.
      await s.enter();
      expect(s.calls).toHaveLength(2);
      expect(s.notice()).toBeNull();
      await s.refuse();
      expect(s.notice()).toBe('Couldn’t get an answer. Try again.');
      // And another one.
      await s.type('bob');
      expect(s.notice()).toBeNull();
      await s.enter();
      await s.answer('Bob');
      expect(s.shown()).toBe('Bob');
      expect(s.notice()).toBeNull();
    });
  }

  it('is sent again by its button, once', async () => {
    const s = await show(card(field(), answerText(), ...button('go', { functionCall: LOOKUP })), { q: 'ada' });
    await s.press('go');
    await s.refuse();
    expect(s.notice()).toBe('Couldn’t get an answer. Try again.');
    await s.press('go');
    expect(s.calls).toHaveLength(2);
    await s.answer('Ada');
    expect(s.shown()).toBe('Ada');
    expect(s.notice()).toBeNull();
  });

  it('does not report the other errors of the card again', async () => {
    const broken = { ...answerText({ '@call': 'formatDate', args: { value: at('/none'), format: 'yyyy' } }), id: 'broken' };
    const s = await show(card(field(), answerText(), broken), { q: 'ada' });
    expect(s.errors).toHaveLength(1);
    await s.enter();
    await s.refuse();
    await s.enter();
    expect(s.calls).toHaveLength(2);
    expect(s.errors).toHaveLength(2);
  });

  it('reports a function no listener claims, and the card stays usable', async () => {
    const s = await show(card(field(), answerText()));
    const claim = s.calls.length;
    s.el.addEventListener('void-a2ui-message', (e) => e.stopImmediatePropagation(), { capture: true, once: true });
    await s.type('ada');
    await s.enter();
    expect(s.calls).toHaveLength(claim);
    expect(s.errors).toHaveLength(1);
    expect(s.notice()).toBe('Couldn’t get an answer. Try again.');
    await s.type('bob');
    await s.enter();
    await s.answer('Bob');
    expect(s.shown()).toBe('Bob');
  });
});

describe('a lookup without a field or a button', () => {
  it('is announced to the application, which can send it, also again after it failed', async () => {
    const s = await show(card(answerText(call('lookup', {}))));
    expect(s.waits).toEqual([{ surfaceId: 's', lookups: [{ functionName: 'lookup', componentId: 'answer', hasTrigger: false }] }]);
    expect(s.calls).toEqual([]);
    expect(s.el.sendWaitingLookups()).toBe(1);
    await settle(s.el);
    expect(s.waits.at(-1)!.lookups).toEqual([]);
    await s.refuse();
    expect(s.waits.at(-1)!.lookups).toHaveLength(1);
    expect(s.el.sendWaitingLookups()).toBe(1);
    await settle(s.el);
    await s.answer('Hello');
    expect(s.shown()).toBe('Hello');
    expect(s.el.waitingLookups).toEqual([]);
    expect(s.el.sendWaitingLookups()).toBe(0);
  });

  it('tells a card that can send its lookups itself, and stays quiet while the user types', async () => {
    const s = await show(card(field(), answerText(), { ...answerText(call('other', {})), id: 'b' }, ...button('go', { functionCall: call('other', { x: 1 }) })));
    await s.type('a');
    await s.type('ad');
    expect(s.waits).toHaveLength(1);
    expect(s.waits[0]!.lookups.map((l) => l.hasTrigger)).toEqual([true, true]);
  });
});
