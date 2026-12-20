/**
 * Runs the official A2UI conformance cases (`vendor/`, see `vendor/SOURCE.md`) against `<void-a2ui-surface>`.
 *
 * The cases say what a renderer shows (a view tree), what the user can do (inputs, gestures) and what it sends
 * to the agent (outbound envelopes). They do not say how: this file is the adapter between them and our DOM,
 * modelled on the official Lit renderer's harness. Nothing here weakens an assertion; a case that cannot run says
 * so in `skips.ts`, with its reason.
 */
import '@voidable/ui';
import { html } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { z } from 'zod';
import {
  Catalog,
  getValue,
  isComponentNode,
  peekValue,
  ResolvedBinding,
  type ComponentApi,
  type ComponentNode,
  type FunctionImplementation,
  type MessageProcessor,
  type SurfaceModel,
} from '@a2ui/web_core';
import { basicCatalog as v10BasicCatalog } from '@a2ui/web_core/v1_0';
import { defaultRenderers, VOID_A2UI_CATALOG_IDS, type VoidA2uiMessageDetail, type VoidA2uiSurface } from '../../src/index.js';
import type { A2uiComponentRenderer, A2uiRendererMap } from '../../src/index.js';

export type Json = Record<string, unknown>;

export interface ViewNode {
  id: string;
  type?: string;
  state?: string;
  occupiesLayout?: boolean;
  text?: string;
  value?: unknown;
  url?: string;
  name?: string;
  axis?: string;
  badgeText?: string;
  isValid?: boolean;
  validationErrors?: string[];
  validationResults?: unknown[];
  hints?: string[];
  children?: ViewNode[];
}

export interface A11yNode {
  label?: string;
  description?: string;
  live?: string;
  hidden?: boolean;
  role?: string;
  checked?: boolean;
}

export interface Step {
  description?: string;
  op: 'process_messages' | 'user_input' | 'user_gesture' | 'programmatic_invoke' | 'unmount_surface';
  messages?: Json[];
  targetNode?: string;
  inputValue?: unknown;
  userActivation?: boolean;
  expectViewTree?: ViewNode;
  expectDataModel?: Json;
  expectSameViewIdentity?: string[];
  expectNewViewIdentity?: string[];
  expectDisposedNodes?: string[];
  expectSurfaceRemoved?: boolean;
  expectActions?: { name: string; surfaceId: string; sourceComponentId: string; context?: Json }[];
  expectErrors?: { code?: string; surfaceId?: string; message?: string }[];
  expectOutbound?: Json[];
  expectAccessibilityTree?: Record<string, A11yNode>;
  expectThemeAbsent?: boolean;
  expectActiveSubscriptions?: number;
}

interface SecondaryCatalog {
  catalogId: string;
  protocolVersion?: string;
  components?: Record<string, unknown>;
  functions?: Record<string, Json>;
}

export interface AdapterCase {
  name: string;
  description?: string;
  features?: string[];
  strictMode?: boolean;
  catalogs?: SecondaryCatalog[];
  steps: Step[];
}

export interface A11yStep {
  messages: Json[];
  assertions: { accessibilityTree?: Record<string, A11yNode>; axeCore?: string[] };
}

export interface A11yCase {
  name: string;
  description?: string;
  features?: string[];
  messages?: Json[];
  assertions?: A11yStep['assertions'];
  steps?: A11yStep[];
}

/** The keys of the vocabulary this harness understands. A key it does not know fails the case instead of passing it. */
const KNOWN_STEP_KEYS = new Set([
  'description', 'op', 'messages', 'targetNode', 'inputValue', 'userActivation', 'expectViewTree',
  'expectAccessibilityTree', 'expectDataModel', 'expectActions', 'expectErrors', 'expectOutbound',
  'expectSameViewIdentity', 'expectNewViewIdentity', 'expectDisposedNodes', 'expectSurfaceRemoved',
  'expectThemeAbsent', 'expectActiveSubscriptions',
]);
const KNOWN_NODE_KEYS = new Set([
  'id', 'type', 'state', 'occupiesLayout', 'text', 'value', 'url', 'name', 'axis', 'badgeText', 'isValid',
  'validationErrors', 'validationResults', 'hints', 'children',
]);

function fail(message: string): never {
  throw new Error(message);
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) fail(message);
}

function equal(actual: unknown, expected: unknown, what: string): void {
  if (!deepEqual(actual, expected)) fail(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a as Json);
  const kb = Object.keys(b as Json);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => k in (b as Json) && deepEqual((a as Json)[k], (b as Json)[k]));
}

const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

/** Every update of the surface and of the elements in it has finished. */
export async function settle(root: HTMLElement): Promise<void> {
  for (let pass = 0; pass < 4; pass++) {
    await tick(4);
    const all = [root, ...Array.from(root.querySelectorAll('*'))] as { updateComplete?: Promise<unknown> }[];
    for (const el of all) await el.updateComplete;
  }
}

// ---- catalogs ----------------------------------------------------------------------------------------------

function incrementCounter(): FunctionImplementation {
  return {
    name: 'incrementCounter',
    returnType: 'void',
    schema: z.object({ path: z.string().optional(), targetPath: z.string().optional(), step: z.any().optional(), amount: z.any().optional() }),
    execute: (args, context) => {
      const target = (args.path ?? args.targetPath ?? '/counter') as string;
      const delta = Number(args.step ?? args.amount ?? 1);
      context.dataModel.set(target, Number(context.dataModel.get(target) ?? 0) + delta);
    },
  } as FunctionImplementation;
}

function secondaryCatalog(spec: SecondaryCatalog): { catalog: Catalog<ComponentApi, FunctionImplementation>; tags: string[] } {
  const components = Object.keys(spec.components ?? {}).map((name) => ({
    name,
    schema: z.object({ badgeText: z.string().optional() }),
  })) as unknown as ComponentApi[];
  const functions = Object.entries(spec.functions ?? {}).map(([name, def]) => ({
    name,
    returnType: (def.returnType as string) ?? 'any',
    schema: z.object({}).passthrough(),
    allowedCallers: def.allowedCallers as FunctionImplementation['allowedCallers'],
    requiresUserActivation: def.requiresUserActivation as boolean | undefined,
  })) as unknown as FunctionImplementation[];
  return {
    catalog: new Catalog<ComponentApi, FunctionImplementation>(spec.catalogId, spec.protocolVersion ?? 'v1.0', components, functions),
    tags: Object.keys(spec.components ?? {}),
  };
}

// ---- the mounted surface -----------------------------------------------------------------------------------

export interface Recorded {
  actions: { name: string; surfaceId: string; sourceComponentId: string; context?: Json }[];
  errors: { code: string; message: string; surfaceId: string }[];
  outbound: Json[];
}

export interface Session {
  el: VoidA2uiSurface;
  recorded: Recorded;
  lastCallId: string;
  surface: SurfaceModel<ComponentApi, FunctionImplementation> | undefined;
  surfaceId: string | undefined;
  /** Elements of components, by id, as they were before the step. */
  identities: Map<string, Element>;
  nodes: Map<string, ComponentNode>;
}

const ID_ATTR = 'data-conf-id';
/** The id of the node: a component drawn once per item of a list has one id and a node for each. */
const NODE_ATTR = 'data-conf-node';

/** The default renderers, each in a span that names the component, so the cases can find the element of a node. */
function trackedRenderers(extra: string[]): A2uiRendererMap {
  const out: Record<string, A2uiComponentRenderer> = {};
  const wrap = (type: string, render: A2uiComponentRenderer): A2uiComponentRenderer => (node, ctx, depth) =>
    keyed(
      `${type}:${node.componentId}`,
      html`<span data-conf-id=${node.componentId} data-conf-node=${node.id} style="display: contents">${render(node, ctx, depth)}</span>`,
    );
  for (const [type, render] of Object.entries(defaultRenderers)) out[type] = wrap(type, render as A2uiComponentRenderer);
  for (const type of extra) {
    out[type] = wrap(type, (node) => {
      const props = (getValue(node.props) ?? {}) as Json;
      const badge = props.badgeText;
      const text = badge && typeof badge === 'object' && 'value' in (badge as Json) ? (badge as Json).value : badge;
      return html`<span class="conformance-badge">${String(text ?? '')}</span>`;
    });
  }
  return out;
}

export function mount(c: Pick<AdapterCase, 'strictMode' | 'catalogs'> = {}): Session {
  const base = v10BasicCatalog as unknown as Catalog<ComponentApi, FunctionImplementation>;
  const augmented = base.copyWith({ functions: [...base.functions.values(), incrementCounter()] }) as Catalog<ComponentApi, FunctionImplementation>;
  const secondary = (c.catalogs ?? []).map(secondaryCatalog);

  const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
  el.catalogs = [augmented, ...secondary.map((s) => s.catalog)];
  el.renderers = trackedRenderers(secondary.flatMap((s) => s.tags));
  el.strict = c.strictMode === true;

  const session: Session = {
    el,
    recorded: { actions: [], errors: [], outbound: [] },
    lastCallId: '',
    surface: undefined,
    surfaceId: undefined,
    identities: new Map(),
    nodes: new Map(),
  };
  el.addEventListener('void-a2ui-action', (e) => {
    const d = (e as CustomEvent<{ name: string; surfaceId: string; sourceComponentId: string; context?: Json }>).detail;
    session.recorded.actions.push({ name: d.name, surfaceId: d.surfaceId, sourceComponentId: d.sourceComponentId, context: d.context });
  });
  el.addEventListener('void-a2ui-error', (e) => {
    const d = (e as CustomEvent<{ code: string; message: string; surfaceId?: string }>).detail;
    session.recorded.errors.push({ code: d.code, message: d.message, surfaceId: d.surfaceId ?? session.surfaceId ?? '' });
  });
  el.addEventListener('void-a2ui-message', (e) => {
    const message = structuredClone((e as CustomEvent<VoidA2uiMessageDetail>).detail.message) as unknown as Json;
    session.recorded.outbound.push(message);
    const call = message.callAgentFunction as Json | undefined;
    if (call && typeof call.functionCallId === 'string') {
      session.lastCallId = call.functionCallId;
      // The agent is the harness: it answers in a later step. Claiming the call keeps it from failing at once.
      e.preventDefault();
    }
  });
  document.body.append(el);
  return session;
}

export function unmount(session: Session): void {
  session.el.remove();
}

type Internals = {
  _activeProcessor: MessageProcessor<ComponentApi> | null;
  _boundSurface: SurfaceModel<ComponentApi, FunctionImplementation> | null;
  _resolver: { rootNode: unknown } | null;
  _modalOpen: Map<string, boolean>;
};
const internals = (el: VoidA2uiSurface) => el as unknown as Internals;

function rootNode(session: Session): ComponentNode | undefined {
  const resolver = internals(session.el)._resolver;
  return resolver ? (peekValue(resolver.rootNode as never) as ComponentNode | undefined) : undefined;
}

// ---- finding what the view tree names ------------------------------------------------------------------------

function holderOf(session: Session, id: string, nodeId?: string): HTMLElement | undefined {
  const attr = nodeId === undefined ? ID_ATTR : NODE_ATTR;
  for (const el of Array.from(session.el.querySelectorAll(`[${ID_ATTR}]`))) {
    if (el.getAttribute(attr) === (nodeId ?? id)) return el as HTMLElement;
  }
  return undefined;
}

/** The element a component draws as its own. */
function elementOf(session: Session, id: string, nodeId?: string): HTMLElement | undefined {
  const holder = holderOf(session, id, nodeId);
  return (holder?.firstElementChild as HTMLElement | null) ?? holder;
}

function childNodes(session: Session, node: ComponentNode): ComponentNode[] {
  const props = (getValue(node.props) ?? {}) as Json;
  if (Array.isArray(props.children)) return props.children.filter(isComponentNode) as ComponentNode[];
  if (isComponentNode(props.child)) return [props.child as ComponentNode];
  if (Array.isArray(props.tabs)) {
    const own = elementOf(session, node.componentId, node.id);
    const tabs = own?.closest('void-tabs') ?? own;
    const active = (tabs as unknown as { value?: string } | null)?.value;
    const entries = props.tabs as { child?: unknown }[];
    const index = entries.findIndex((t, i) => {
      const child = t.child as ComponentNode | undefined;
      return active === (child?.componentId ? `${child.componentId}-${i}` : `tab-${i}`);
    });
    const chosen = entries[index === -1 ? 0 : index];
    return chosen && isComponentNode(chosen.child) ? [chosen.child as ComponentNode] : [];
  }
  if (isComponentNode(props.trigger)) {
    const out = [props.trigger as ComponentNode];
    if (internals(session.el)._modalOpen.get(node.id) && isComponentNode(props.content)) out.push(props.content as ComponentNode);
    return out;
  }
  return [];
}

const unwrap = (v: unknown): unknown => (v instanceof ResolvedBinding ? v.value : v);

function assertNode(session: Session, actual: ComponentNode | undefined, expected: ViewNode, where: string): void {
  check(actual, `${where}: expected a node "${expected.id}"`);
  for (const key of Object.keys(expected)) check(KNOWN_NODE_KEYS.has(key), `${where}: the harness does not know the view tree key "${key}"`);
  equal(actual.componentId, expected.id, `${where}.id`);
  if (expected.type !== undefined) equal(actual.type, expected.type, `${where}.type`);
  if (expected.state !== undefined) equal(actual.state, expected.state, `${where}.state`);
  const el = elementOf(session, actual.componentId, actual.id);
  if (expected.occupiesLayout !== undefined) {
    const occupies = el !== undefined && !el.hidden && getComputedStyle(el).display !== 'none';
    equal(occupies, expected.occupiesLayout, `${where}.occupiesLayout`);
  }
  const props = (getValue(actual.props) ?? {}) as Json;
  if (expected.text !== undefined) {
    equal(unwrap(props.text), expected.text, `${where}.text`);
    check(el?.textContent?.includes(expected.text), `${where}: "${expected.text}" is not on the screen`);
  }
  if (expected.value !== undefined) equal(unwrap(props.value), expected.value, `${where}.value`);
  if (expected.url !== undefined) {
    equal(unwrap(props.url), expected.url, `${where}.url`);
    const media = el?.querySelector('img, video, audio') ?? (el?.matches('img, video, audio') ? el : null);
    if (media) equal(media.getAttribute('src'), expected.url, `${where}: src`);
  }
  if (expected.name !== undefined) equal(unwrap(props.name), expected.name, `${where}.name`);
  if (expected.axis !== undefined) equal(unwrap(props.axis), expected.axis, `${where}.axis`);
  if (expected.badgeText !== undefined) {
    equal(unwrap(props.badgeText), expected.badgeText, `${where}.badgeText`);
    check(el?.textContent?.includes(expected.badgeText), `${where}: "${expected.badgeText}" is not on the screen`);
  }
  if (expected.isValid !== undefined) equal(props.isValid, expected.isValid, `${where}.isValid`);
  if (expected.validationErrors !== undefined) equal(props.validationErrors, expected.validationErrors, `${where}.validationErrors`);
  if (expected.validationResults !== undefined) equal(props.validationResults, expected.validationResults, `${where}.validationResults`);
  if (expected.hints !== undefined) {
    for (const hint of expected.hints) check(el?.textContent?.includes(hint), `${where}: the hint "${hint}" is not on the screen`);
  }
  if (expected.children !== undefined) {
    const children = childNodes(session, actual);
    equal(children.length, expected.children.length, `${where}: child count of "${actual.componentId}"`);
    expected.children.forEach((child, i) => assertNode(session, children[i], child, `${where}/${child.id}`));
  }
}

/** The nodes and the elements of the surface now, by id and by path from the root. */
function snapshot(session: Session): { identities: Map<string, Element>; nodes: Map<string, ComponentNode> } {
  const identities = new Map<string, Element>();
  const nodes = new Map<string, ComponentNode>();
  const root = rootNode(session);
  const visit = (node: ComponentNode, path: string) => {
    nodes.set(path, node);
    nodes.set(node.componentId, node);
    const el = holderOf(session, node.componentId, node.id);
    if (el) {
      identities.set(path, el);
      identities.set(node.componentId, el);
    }
    childNodes(session, node).forEach((child, i) => visit(child, `${path}/children/${i}`));
  };
  if (root) visit(root, 'root');
  return { identities, nodes };
}

// ---- matching what was sent -----------------------------------------------------------------------------------

function matchOutbound(actual: unknown, expected: unknown, where: string): void {
  if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
    const keys = Object.keys(expected);
    if (keys.length === 1 && (expected as Json).$match === 'any') {
      check(actual !== undefined && actual !== null, `${where}: expected a value for {$match: "any"}`);
      return;
    }
    check(actual && typeof actual === 'object' && !Array.isArray(actual), `${where}: expected an object, got ${JSON.stringify(actual)}`);
    equal(Object.keys(actual as Json).sort(), keys.sort(), `${where}: keys`);
    for (const k of keys) matchOutbound((actual as Json)[k], (expected as Json)[k], `${where}.${k}`);
    return;
  }
  if (Array.isArray(expected)) {
    check(Array.isArray(actual), `${where}: expected an array`);
    equal(actual.length, expected.length, `${where}: length`);
    expected.forEach((e, i) => matchOutbound(actual[i], e, `${where}[${i}]`));
    return;
  }
  equal(actual, expected, where);
}

function substituteLastCallId(value: unknown, id: string): unknown {
  if (Array.isArray(value)) return value.map((v) => substituteLastCallId(v, id));
  if (value && typeof value === 'object') {
    const rec = value as Json;
    if (rec.$ref === 'lastCallId' && Object.keys(rec).length === 1) return id;
    return Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, substituteLastCallId(v, id)]));
  }
  return value;
}

// ---- the steps ------------------------------------------------------------------------------------------------

function fire(target: Element, type: string, detail: Json): void {
  target.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
}

function inputFor(session: Session, step: Step): void {
  const host = elementOf(session, step.targetNode ?? '');
  check(host, `no element for "${step.targetNode}"`);
  const value = step.inputValue;
  const own = (selector: string) => (host.matches(selector) ? host : host.querySelector(selector));

  const tabs = own('void-tabs');
  if (tabs) {
    const trigger = tabs.querySelectorAll('void-tabs-trigger')[Number(value ?? 0)] as HTMLElement | undefined;
    check(trigger, `no tab ${String(value)} in "${step.targetNode}"`);
    trigger.click();
    return;
  }
  const checkbox = own('void-checkbox');
  if (checkbox && typeof value === 'boolean') {
    fire(checkbox, 'void-change', { checked: value, value: String(value) });
    return;
  }
  const group = own('void-radio-group, void-checkbox-group, void-toggle-group, void-combobox, void-multiselect');
  if (group) {
    const picked = (Array.isArray(value) ? value : [value]).map(String);
    fire(group, 'void-change', { value: group.matches('void-radio-group, void-combobox') ? (picked[0] ?? '') : picked });
    return;
  }
  const slider = own('void-slider');
  if (slider) {
    fire(slider, 'void-input', { value: Number(value) });
    fire(slider, 'void-change', { value: Number(value) });
    return;
  }
  const picker = own('void-date-picker');
  if (picker) {
    fire(picker, 'void-change', { value: String(value).slice(0, 10) });
    return;
  }
  const field = own('void-input, void-textarea');
  check(field, `no input in "${step.targetNode}"`);
  const type = field.getAttribute('type');
  const raw = String(value ?? '');
  const text = type === 'datetime-local' ? raw.slice(0, 16) : type === 'date' ? raw.slice(0, 10) : type === 'time' ? raw.slice(0, 5) : raw;
  fire(field, 'void-input', { value: text });
  fire(field, 'void-change', { value: text });
}

async function runStep(session: Session, step: Step): Promise<void> {
  for (const key of Object.keys(step)) check(KNOWN_STEP_KEYS.has(key), `the harness does not know the step key "${key}"`);
  session.recorded.actions = [];
  session.recorded.errors = [];
  session.recorded.outbound = [];
  Object.assign(session, snapshot(session));

  switch (step.op) {
    case 'process_messages':
      session.el.processPayload(substituteLastCallId(step.messages ?? [], session.lastCallId));
      break;
    case 'user_input':
      inputFor(session, step);
      break;
    case 'user_gesture': {
      const host = elementOf(session, step.targetNode ?? '');
      check(host, `no element for "${step.targetNode}"`);
      const control = host.matches('void-button') ? host : (host.querySelector('void-button, button') ?? host);
      // A void-button reports an activation as void-click, which is what a press of it sends.
      fire(control as Element, 'void-click', {});
      break;
    }
    case 'programmatic_invoke': {
      const node = findNode(session, step.targetNode ?? '');
      // The closure on the node always acts as a user did; the options of a call are the context's.
      const context = (node as unknown as { context?: { componentModel: { properties: Json }; dataContext: { resolveAction(a: unknown, o: { userActivation: boolean }): unknown } } }).context;
      const action = context?.componentModel.properties.action;
      check(context && action, `"${step.targetNode}" has no action`);
      await context.dataContext.resolveAction(action, { userActivation: Boolean(step.userActivation) });
      break;
    }
    case 'unmount_surface':
      unmount(session);
      break;
    default:
      fail(`the harness does not know the op "${String(step.op)}"`);
  }
  if (step.op !== 'unmount_surface') await settle(session.el);
  else await tick(4);
  bind(session);
  verify(session, step);
}

function findNode(session: Session, id: string): ComponentNode {
  const root = rootNode(session);
  check(root, 'no surface yet');
  let found: ComponentNode | undefined;
  const walk = (n: ComponentNode, seen: Set<string>) => {
    if (found || seen.has(n.id)) return;
    seen.add(n.id);
    if (n.componentId === id) found = n;
    const props = (getValue(n.props) ?? {}) as Json;
    for (const v of Object.values(props)) {
      const items = Array.isArray(v) ? v : [v];
      for (const item of items) {
        if (isComponentNode(item)) walk(item as ComponentNode, seen);
        else if (item && typeof item === 'object') for (const nested of Object.values(item as Json)) if (isComponentNode(nested)) walk(nested as ComponentNode, seen);
      }
    }
  };
  walk(root, new Set());
  check(found, `no component "${id}"`);
  return found;
}

function bind(session: Session): void {
  const bound = internals(session.el)._boundSurface;
  if (bound && !session.surface) {
    session.surface = bound;
    session.surfaceId = bound.id;
  }
}

function verify(session: Session, step: Step): void {
  const { recorded } = session;
  if (step.expectViewTree) assertNode(session, rootNode(session), step.expectViewTree, step.expectViewTree.id);
  if (step.expectDataModel) {
    check(session.surface, 'expectDataModel: no surface');
    equal(session.surface.dataModel.get('/'), step.expectDataModel, 'data model');
  }
  for (const path of step.expectSameViewIdentity ?? []) {
    const before = session.identities.get(path);
    const after = snapshot(session).identities.get(path);
    check(before && after, `no view for "${path}"`);
    check(before === after, `the view of "${path}" was replaced`);
  }
  for (const path of step.expectNewViewIdentity ?? []) {
    const before = session.identities.get(path);
    const after = snapshot(session).identities.get(path);
    check(before && after, `no view for "${path}"`);
    check(before !== after, `the view of "${path}" was kept`);
  }
  for (const id of step.expectDisposedNodes ?? []) {
    const prior = session.nodes.get(id);
    check(prior, `no earlier node "${id}"`);
    check((prior as unknown as { disposed?: boolean }).disposed === true, `node "${id}" was not disposed`);
    check(holderOf(session, id) === undefined, `the view of "${id}" is still mounted`);
  }
  if (step.expectSurfaceRemoved) {
    check(session.surface, 'expectSurfaceRemoved: no earlier surface');
    const processor = internals(session.el)._activeProcessor;
    equal(processor?.model.getSurface(session.surface.id), undefined, 'the surface is still in the model');
    check(session.el.children.length === 0 || !session.el.isConnected, 'the surface still has views');
  }
  if (step.expectActions !== undefined) equal(recorded.actions, step.expectActions, 'actions');
  if (step.expectErrors !== undefined) {
    equal(recorded.errors.length, step.expectErrors.length, `errors (${JSON.stringify(recorded.errors.map((e) => e.code))})`);
    step.expectErrors.forEach((exp, i) => {
      const act = recorded.errors[i];
      if (exp.code !== undefined) equal(act.code, exp.code, `errors[${i}].code`);
      if (exp.surfaceId !== undefined) equal(act.surfaceId, exp.surfaceId, `errors[${i}].surfaceId`);
      if (exp.message !== undefined) check(act.message.includes(exp.message), `errors[${i}].message ${JSON.stringify(act.message)} lacks ${JSON.stringify(exp.message)}`);
    });
  }
  if (step.expectOutbound !== undefined) {
    equal(recorded.outbound.length, step.expectOutbound.length, `outbound (${JSON.stringify(recorded.outbound)})`);
    step.expectOutbound.forEach((exp, i) => matchOutbound(recorded.outbound[i], exp, `outbound[${i}]`));
  }
  if (step.expectAccessibilityTree) {
    for (const [id, expected] of Object.entries(step.expectAccessibilityTree)) assertAccessibility(session, id, expected);
  }
  if (step.expectThemeAbsent) {
    check(session.surface, 'expectThemeAbsent: no surface');
    equal(session.surface.theme ?? {}, {}, 'theme');
    for (const el of Array.from(session.el.querySelectorAll<HTMLElement>('*'))) {
      equal(el.style.getPropertyValue('--a2ui-color-primary'), '', 'theme colour');
      const style = (el.getAttribute('style') ?? '').toLowerCase();
      check(!style.includes('#ff00aa') && !style.includes('255, 0, 170'), 'the theme colour of the payload was drawn');
    }
  }
  if (step.expectActiveSubscriptions !== undefined) {
    check(session.surface, 'expectActiveSubscriptions: no surface');
    equal(countSubscriptions(session.surface), step.expectActiveSubscriptions, 'active subscriptions');
  }
}

function countSubscriptions(surface: SurfaceModel<ComponentApi, FunctionImplementation>): number {
  const listeners = (event: unknown) => (event as { listeners: Set<unknown> }).listeners.size;
  const data = (surface.dataModel as unknown as { subscriptions: Map<string, Set<unknown>> }).subscriptions.size;
  return listeners(surface.componentsModel.onCreated) + listeners(surface.componentsModel.onDeleted) + data;
}

// ---- accessibility --------------------------------------------------------------------------------------------

/** An attribute of the component's own element or of what it draws, not of a component inside it. */
function ownAttribute(session: Session, id: string, name: string): string | undefined {
  const holder = holderOf(session, id);
  if (!holder) return undefined;
  const own = (el: Element) => el.closest(`[${ID_ATTR}]`) === holder;
  const candidates = [holder.firstElementChild, ...Array.from(holder.querySelectorAll(`[${name}]`))].filter((e): e is Element => e instanceof Element && own(e));
  for (const el of candidates) {
    const v = el.getAttribute(name);
    if (v) return v;
  }
  return undefined;
}

function accessibleName(session: Session, id: string): string | undefined {
  const explicit = ownAttribute(session, id, 'aria-label');
  if (explicit) return explicit;
  const el = elementOf(session, id);
  const labelledby = el?.querySelector('[aria-labelledby]')?.getAttribute('aria-labelledby') ?? el?.getAttribute('aria-labelledby');
  const named = labelledby ? document.getElementById(labelledby)?.textContent?.trim() : undefined;
  return named || el?.textContent?.trim() || undefined;
}

function roleOf(session: Session, id: string): string | undefined {
  const holder = holderOf(session, id);
  const el = elementOf(session, id);
  if (!holder || !el) return undefined;
  const explicit = [el, ...Array.from(el.querySelectorAll('[role]'))].find((e) => e.hasAttribute('role') && e.closest(`[${ID_ATTR}]`) === holder);
  if (explicit) return explicit.getAttribute('role') ?? undefined;
  if (el.querySelector('input[type="checkbox"]')) return 'checkbox';
  if (el.querySelector('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea')) return 'textbox';
  return undefined;
}

function assertAccessibility(session: Session, id: string, expected: A11yNode): void {
  for (const key of Object.keys(expected)) check(['label', 'description', 'live', 'hidden', 'role', 'checked'].includes(key), `the harness does not know the accessibility key "${key}"`);
  const el = elementOf(session, id);
  check(el, `no element for "${id}"`);
  const where = `accessibility of "${id}"`;
  if (expected.label !== undefined) equal(accessibleName(session, id), expected.label, `${where}.label`);
  if (expected.description !== undefined) equal(ownAttribute(session, id, 'aria-description'), expected.description, `${where}.description`);
  if (expected.live !== undefined) equal(ownAttribute(session, id, 'aria-live'), expected.live, `${where}.live`);
  if (expected.hidden !== undefined) equal(el.getAttribute('aria-hidden') === 'true' || ownAttribute(session, id, 'aria-hidden') === 'true', expected.hidden, `${where}.hidden`);
  if (expected.role !== undefined) {
    const role = roleOf(session, id);
    // A group of radios is a radio group whichever element carries the role.
    equal(role, expected.role, `${where}.role`);
  }
  if (expected.checked !== undefined) {
    const box = el.matches('void-checkbox') ? el : el.querySelector('void-checkbox');
    equal(box?.getAttribute('aria-checked') === 'true', expected.checked, `${where}.checked`);
  }
}

const ARIA_ATTRIBUTES = new Set([
  'aria-activedescendant', 'aria-atomic', 'aria-autocomplete', 'aria-busy', 'aria-checked', 'aria-controls', 'aria-current',
  'aria-describedby', 'aria-description', 'aria-details', 'aria-disabled', 'aria-expanded', 'aria-haspopup', 'aria-hidden',
  'aria-invalid', 'aria-keyshortcuts', 'aria-label', 'aria-labelledby', 'aria-level', 'aria-live', 'aria-modal',
  'aria-multiline', 'aria-multiselectable', 'aria-orientation', 'aria-owns', 'aria-placeholder', 'aria-pressed',
  'aria-readonly', 'aria-relevant', 'aria-required', 'aria-roledescription', 'aria-selected', 'aria-setsize', 'aria-posinset',
  'aria-sort', 'aria-valuemax', 'aria-valuemin', 'aria-valuenow', 'aria-valuetext', 'aria-errormessage', 'aria-flowto',
]);

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"]), void-button, void-input, void-checkbox, void-slider';

/** The rules the cases name, written as the checks of axe-core that they stand for. */
function assertAxe(root: HTMLElement, rules: string[]): void {
  for (const rule of rules) {
    switch (rule) {
      case 'button-name':
        for (const b of Array.from(root.querySelectorAll('button, [role="button"], void-button'))) {
          if (b.closest('[aria-hidden="true"]')) continue;
          const name = b.getAttribute('aria-label') || b.textContent?.trim();
          check(name, `button-name: a button has no name (${b.outerHTML.slice(0, 80)})`);
        }
        break;
      case 'aria-valid-attr-value':
        for (const n of Array.from(root.querySelectorAll('[aria-live]'))) {
          check(['off', 'polite', 'assertive'].includes(n.getAttribute('aria-live') ?? ''), `aria-valid-attr-value: aria-live="${n.getAttribute('aria-live')}"`);
        }
        break;
      case 'aria-allowed-attr':
        for (const n of Array.from(root.querySelectorAll('*'))) {
          for (const attr of Array.from(n.attributes)) {
            if (attr.name.startsWith('aria-')) check(ARIA_ATTRIBUTES.has(attr.name), `aria-allowed-attr: ${attr.name} on <${n.localName}>`);
          }
        }
        break;
      case 'aria-hidden-focus':
        for (const hidden of Array.from(root.querySelectorAll('[aria-hidden="true"]'))) {
          for (const f of [hidden, ...Array.from(hidden.querySelectorAll(FOCUSABLE))]) {
            if (!f.matches(FOCUSABLE)) continue;
            const out = f.closest('[inert]') !== null || f.getAttribute('tabindex') === '-1' || (f as HTMLButtonElement).disabled;
            check(out, `aria-hidden-focus: a focusable <${f.localName}> is inside aria-hidden`);
          }
        }
        break;
      default:
        fail(`the harness does not know the axe rule "${rule}"`);
    }
  }
}

// ---- the examples of the catalog --------------------------------------------------------------------------------

export interface Example {
  name: string;
  messages: Json[];
}

/**
 * Draws an example the way an agent's stream would arrive: as one payload, and again a message at a time. Either
 * way the surface must say nothing is wrong, show no placeholder in the end and draw some text.
 */
export async function runExample(example: Example): Promise<void> {
  for (const mode of ['payload', 'messages'] as const) {
    const el = document.createElement('void-a2ui-surface') as VoidA2uiSurface;
    el.strict = true;
    // A login form is the one thing the examples have that the renderer refuses unless it is told otherwise.
    el.allowPasswordFields = true;
    const errors: string[] = [];
    el.addEventListener('void-a2ui-error', (e) => {
      const d = (e as CustomEvent<{ code: string; message: string }>).detail;
      errors.push(`${d.code}: ${d.message}`);
    });
    document.body.append(el);
    try {
      if (mode === 'payload') el.processPayload(example.messages);
      else for (const message of example.messages) {
        el.processPayload([message]);
        await settle(el);
      }
      await settle(el);
      equal(errors, [], `${example.name} (${mode}): errors`);
      equal(el.querySelectorAll('void-skeleton').length, 0, `${example.name} (${mode}): placeholders left`);
      check((el.textContent ?? '').trim().length > 0, `${example.name} (${mode}): nothing was drawn`);
    } finally {
      el.remove();
    }
  }
}

// ---- the cases --------------------------------------------------------------------------------------------------

export async function runAdapterCase(c: AdapterCase): Promise<void> {
  const session = mount(c);
  try {
    for (const step of c.steps) await runStep(session, step);
  } finally {
    unmount(session);
    document.body.replaceChildren();
  }
}

export async function runAccessibilityCase(c: A11yCase): Promise<void> {
  const session = mount({});
  try {
    const steps: A11yStep[] = c.steps ?? [{ messages: c.messages ?? [], assertions: c.assertions ?? {} }];
    for (const step of steps) {
      session.el.processPayload(step.messages);
      await settle(session.el);
      bind(session);
      for (const [id, expected] of Object.entries(step.assertions.accessibilityTree ?? {})) assertAccessibility(session, id, expected);
      if (step.assertions.axeCore) assertAxe(session.el, step.assertions.axeCore);
    }
  } finally {
    unmount(session);
    document.body.replaceChildren();
  }
}

export { VOID_A2UI_CATALOG_IDS };
