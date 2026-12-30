import {
  createFunctionImplementation,
  effect,
  getValue,
  isComponentNode,
  isWritable,
  MessageProcessor,
  peekValue,
  RELAXED_VALIDATION,
  STRICT_VALIDATION,
  type A2uiErrorPayload,
  type ActionPayload,
  type CapabilitiesOptions,
  type Catalog,
  type ComponentApi,
  type ComponentNode,
  type DataContext,
  type FunctionImplementation,
  type MessageProcessorOptions,
  type OutboundMessageListener,
  type RendererCapabilities,
  type Subscription,
  type SurfaceModel,
} from '@a2ui/web_core';
import { A2uiExpressionError } from '@a2ui/web_core/errors';
import { basicCatalog as v09BasicCatalog, OpenUrlApi as OpenUrlApiV09 } from '@a2ui/web_core/v0_9';
import { basicCatalog as v10BasicCatalog, OpenUrlApi as OpenUrlApiV10 } from '@a2ui/web_core/v1_0';
import { html, LitElement, nothing } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { allowCycles, CycleSafeResolver } from './cycles.js';
import { componentOf, takeCallContext, trackCalls } from './faults.js';
import { LookupHold, pathsOverlap, type A2uiAgentCalls, type LookupOwner } from './lookups.js';
import { a2uiMsg, type A2uiMessageKey } from './messages.js';
import { componentAttrs, defaultRenderers } from './renderers.js';
import { readProps, unwrapString, unwrapValue } from './values.js';
import {
  DEFAULT_MAX_DEPTH,
  DEFAULT_MAX_NODES,
  DEFAULT_MAX_SVG_PATH_LENGTH,
} from './security.js';
import type {
  A2uiIconSpec,
  A2uiMarkdownRenderer,
  A2uiRenderContext,
  A2uiRendererMap,
  A2uiWaitingLookup,
  VoidA2uiActionDetail,
  VoidA2uiErrorDetail,
  VoidA2uiMessageDetail,
  VoidA2uiOpenUrlDetail,
  VoidA2uiSubmitDetail,
  VoidA2uiWaitingDetail,
} from './types.js';

type OutboundMessage = Parameters<OutboundMessageListener>[0];

export interface CreateProcessorOptions
  extends Omit<MessageProcessorOptions, 'validationConfig'> {
  strict?: boolean;
  catalogs?: Catalog<ComponentApi, FunctionImplementation>[];
  /** Opens the address of the basic catalog's `openUrl` (http, https, mailto or tel). Default: a new tab. */
  openUrl?: (url: string) => void;
}

/**
 * `strict` checks every message against the schemas and the catalog. A surface may still arrive in parts, as the
 * protocol allows: a component may name a child that is yet to come (a placeholder stands for it), or come before its
 * parent.
 */
const PROGRESSIVE_STRICT_VALIDATION = {
  ...STRICT_VALIDATION,
  allowDanglingReferences: true,
  allowMissingRoot: true,
  allowOrphanComponents: true,
};

/** Codes whose envelope needs the path of the field, which only the processor knows: it sends them. */
const VALIDATION_CODES = new Set(['VALIDATION_FAILED', 'UNALLOWED_PARENT', 'UNALLOWED_CHILD']);

/**
 * How many components with one and the same fault are named to the agent in one go. A card that repeats a mistake in
 * every field would send as many envelopes; `void-a2ui-error` still fires for each.
 */
const MAX_ENVELOPES_PER_FAULT = 10;

const OPENABLE = new Set(['https:', 'http:', 'mailto:', 'tel:']);

function openInNewTab(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** The basic catalog with `openUrl` handed to `open`. */
function withOpenUrl(
  catalog: typeof v10BasicCatalog | typeof v09BasicCatalog,
  api: typeof OpenUrlApiV10 | typeof OpenUrlApiV09,
  open: (url: string) => void,
): Catalog<ComponentApi> {
  const source = catalog as unknown as Catalog<ComponentApi, FunctionImplementation>;
  const openUrl = createFunctionImplementation(api as typeof OpenUrlApiV10, (args) => {
    let url: URL;
    try {
      url = new URL(String((args as { url?: unknown }).url ?? ''));
    } catch (err) {
      throw new A2uiExpressionError('Invalid URL', 'openUrl', err);
    }
    if (!OPENABLE.has(url.protocol)) throw new A2uiExpressionError(`Unsupported URL scheme: ${url.protocol}`, 'openUrl');
    open(url.href);
  });
  const functions = [...source.functions.values()].map((fn) => (fn.name === 'openUrl' ? openUrl : fn));
  return source.copyWith({ functions }) as unknown as Catalog<ComponentApi>;
}

/**
 * Create a `MessageProcessor` pre-loaded with the A2UI v1.0 and v0.9 basic catalogs.
 */
export function createVoidA2uiProcessor(
  options: CreateProcessorOptions = {},
): MessageProcessor<ComponentApi> {
  const { strict = false, catalogs, version = 'v1.0', openUrl = openInNewTab, ...rest } = options;
  const effectiveCatalogs = ((catalogs ?? [
    withOpenUrl(v10BasicCatalog, OpenUrlApiV10, openUrl),
    withOpenUrl(v09BasicCatalog, OpenUrlApiV09, openUrl),
  ]) as unknown as Catalog<ComponentApi>[]).map(trackCalls);

  return allowCycles(new MessageProcessor<ComponentApi>(effectiveCatalogs, undefined, {
    version,
    validationConfig: strict ? PROGRESSIVE_STRICT_VALIDATION : RELAXED_VALIDATION,
    reportErrorsOnly: !strict,
    ...rest,
  }));
}

/** A function refused its arguments, which it does when a binding has no value. */
function isMissingValue(err: A2uiErrorPayload): boolean {
  return err.code === 'EXPRESSION_ERROR' && err.message.startsWith('Validation failed for function');
}

function hasData(surface: SurfaceModel<ComponentApi, FunctionImplementation>): boolean {
  const data = surface.dataModel.get<unknown>('/');
  return typeof data === 'object' && data !== null && Object.keys(data).length > 0;
}

function collectReachableNodes(
  node: ComponentNode | undefined,
  visit: (n: ComponentNode) => void,
  seen: Set<string>,
): void {
  if (!node || seen.has(node.id)) return;
  seen.add(node.id);
  visit(node);
  const props = getValue(node.props) ?? {};
  for (const val of Object.values(props)) {
    const resolved = unwrapValue(val);
    if (isComponentNode(resolved)) {
      collectReachableNodes(resolved, visit, seen);
    } else if (Array.isArray(resolved)) {
      for (const item of resolved) {
        if (isComponentNode(item)) {
          collectReachableNodes(item, visit, seen);
        } else if (item && typeof item === 'object') {
          for (const nested of Object.values(item as Record<string, unknown>)) {
            const unwrapped = unwrapValue(nested);
            if (isComponentNode(unwrapped)) {
              collectReachableNodes(unwrapped, visit, seen);
            }
          }
        }
      }
    }
  }
}

/** The data path a single-line `TextField` writes to. */
function enterPath(node: ComponentNode): string | undefined {
  if (node.type !== 'TextField') return undefined;
  const { variant, value } = readProps(node);
  return unwrapString(variant) === 'longText' ? undefined : writtenPath(node, value);
}

function writtenPath(node: ComponentNode, value: unknown): string | undefined {
  return isWritable(value as never) ? node.context?.dataContext.resolvePath((value as { path: string }).path) : undefined;
}

/** Whether `value` holds a call of the function `name`. */
function callsFunction(value: unknown, name: string): boolean {
  if (value === null || typeof value !== 'object') return false;
  return (value as { '@call'?: unknown })['@call'] === name || Object.values(value).some((v) => callsFunction(v, name));
}

/**
 * Light-DOM surface renderer for A2UI v0.9 and v1.0 payloads using Voidable UI elements.
 *
 * @attr {string} surface-id - Target A2UI surface ID (defaults to first active surface).
 * @attr {string} payload - JSON-encoded A2UI message payload (read-only, unreflected, never throws).
 * @attr {boolean} strict - Enforce `@a2ui/web_core` strict schema validation (default: false).
 * @attr {"action" | "live" | "off"} agent-calls - When a binding that calls an agent function is sent: when the user presses Enter or a lookup button, also after a pause in typing, or never (default: action).
 * @attr {boolean} allow-password-fields - Allow `TextField` with `variant="obscured"` (refused by default).
 * @attr {number} long-text-rows - Least lines of a `longText` `TextField` (default: 3).
 * @attr {number} long-text-max-rows - Most lines a `longText` `TextField` grows to before it scrolls (default: 12).
 * @attr {number} max-depth - Maximum component tree depth (default: 32).
 * @attr {number} max-nodes - Maximum rendered nodes per surface pass (default: 1000).
 * @attr {number} max-svg-path-length - Maximum `svgPath` length for `Icon` (default: 2048).
 *
 * @fires {CustomEvent<VoidA2uiMessageDetail>} void-a2ui-message - Every renderer-to-agent message as the A2UI v1.0 envelope (`action`, `callAgentFunction`, `rendererFunctionResponse`, `error`); forward `detail.message` to the agent. Cancelable: cancelling a `callAgentFunction` claims it (otherwise it fails at once).
 * @fires {CustomEvent<VoidA2uiActionDetail>} void-a2ui-action - A user interacted with an A2UI action component.
 * @fires {CustomEvent<VoidA2uiSubmitDetail>} void-a2ui-submit - The user pressed Enter in a single-line `TextField` (cancelable; cancelling prevents the keydown's default).
 * @fires {CustomEvent<VoidA2uiWaitingDetail>} void-a2ui-waiting - The lookups that wait for the user changed; `sendWaitingLookups()` sends them.
 * @fires {CustomEvent<VoidA2uiOpenUrlDetail>} void-a2ui-open-url - The user activated something that opens an address (cancelable; cancelling keeps it from opening).
 * @fires {CustomEvent<VoidA2uiErrorDetail>} void-a2ui-error - Validation, security, or rendering error on the surface.
 */
export class VoidA2uiSurface extends LitElement implements LookupOwner {
  static override properties = {
    payload: { attribute: false },
    processor: { attribute: false },
    surfaceId: { type: String, attribute: 'surface-id' },
    catalogs: { attribute: false },
    renderers: { attribute: false },
    icons: { attribute: false },
    markdownRenderer: { attribute: false },
    strict: { type: Boolean },
    agentCalls: { type: String, attribute: 'agent-calls' },
    allowPasswordFields: { type: Boolean, attribute: 'allow-password-fields' },
    longTextRows: { type: Number, attribute: 'long-text-rows' },
    longTextMaxRows: { type: Number, attribute: 'long-text-max-rows' },
    maxDepth: { type: Number, attribute: 'max-depth' },
    maxNodes: { type: Number, attribute: 'max-nodes' },
    maxSvgPathLength: { type: Number, attribute: 'max-svg-path-length' },
  };

  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'payload'];
  }

  declare payload: unknown;
  declare processor: MessageProcessor<ComponentApi> | undefined;
  declare surfaceId: string;
  declare catalogs: Catalog<ComponentApi, FunctionImplementation>[] | undefined;
  declare renderers: A2uiRendererMap | undefined;
  declare icons: Record<string, A2uiIconSpec> | undefined;
  declare markdownRenderer: A2uiMarkdownRenderer | null | undefined;
  declare strict: boolean;
  /** Any other value counts as `action`. */
  declare agentCalls: A2uiAgentCalls;
  declare allowPasswordFields: boolean;
  declare longTextRows: number | undefined;
  declare longTextMaxRows: number | undefined;
  declare maxDepth: number;
  declare maxNodes: number;
  declare maxSvgPathLength: number;

  private _ownedProcessor: MessageProcessor<ComponentApi> | null = null;
  /** The settings the owned processor was made with. */
  private _ownedWith: Pick<VoidA2uiSurface, 'strict' | 'catalogs'> = { strict: false, catalogs: undefined };
  private _activeProcessor: MessageProcessor<ComponentApi> | null = null;
  private _boundSurface: SurfaceModel<ComponentApi, FunctionImplementation> | null = null;
  private _resolver: CycleSafeResolver | null = null;
  private _lookups: LookupHold | null = null;
  /** The last `void-a2ui-waiting`, so that typing in a waiting lookup is not news. */
  private _announced = '[]';
  private _announcing = false;
  /** Bindings are evaluated once more with the same data: their errors are known. */
  private _repeating = false;
  private _disposeEffect: (() => void) | null = null;
  private _subs: Subscription[] = [];
  private _surfaceErrorSub: Subscription | null = null;
  private readonly _modalOpen = new Map<string, boolean>();
  private _pendingPayload: unknown = undefined;
  private _hasPendingPayload = false;
  /** Messages are being applied: a new surface is bound once they all are, so nothing is evaluated on half the data. */
  private _applying = false;
  /** Bindings are being evaluated, as opposed to a user acting on the surface. */
  private _binding = false;
  /** Function calls failed for want of a value while the surface had no data at all: it is yet to come. */
  private _awaitingData = false;
  private _dataSub: Subscription | null = null;
  /** What was reported in this task, so that one failure is one event. */
  private readonly _reported = new Set<string>();
  /**
   * Error envelopes held while messages are applied. The processor hands a failure to the surface first and sends its
   * own envelope after, so whether an error is the surface's alone is known only once it has had its turn.
   */
  private readonly _held = new Map<string, OutboundMessage>();
  /** Envelopes sent in this task, by fault. */
  private readonly _sentPerFault = new Map<string, number>();
  /** The component of each data context in the tree, for errors that come with their context only. */
  private readonly _contexts = new WeakMap<object, string>();
  /** Errors of components still being built, which are not in the tree yet. */
  private _unplaced: { detail: VoidA2uiErrorDetail; context: DataContext }[] = [];
  /** Cycles met while components changed, which happens one at a time: the next one may open the cycle again. */
  private _cycles: A2uiErrorPayload[] = [];
  private readonly _uid = `void-a2ui-${Math.random().toString(36).slice(2, 10)}`;

  constructor() {
    super();
    this.payload = undefined;
    this.processor = undefined;
    this.surfaceId = '';
    this.catalogs = undefined;
    this.renderers = undefined;
    this.icons = undefined;
    this.markdownRenderer = undefined;
    this.strict = false;
    this.agentCalls = 'action';
    this.allowPasswordFields = false;
    this.longTextRows = undefined;
    this.longTextMaxRows = undefined;
    this.maxDepth = DEFAULT_MAX_DEPTH;
    this.maxNodes = DEFAULT_MAX_NODES;
    this.maxSvgPathLength = DEFAULT_MAX_SVG_PATH_LENGTH;
  }

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  override attributeChangedCallback(
    name: string,
    oldVal: string | null,
    newVal: string | null,
  ): void {
    if (name === 'payload') {
      if (newVal === null) {
        this.payload = undefined;
        return;
      }
      try {
        this.payload = JSON.parse(newVal);
      } catch (err) {
        this._emitError({
          code: 'INVALID_PAYLOAD',
          message: `${a2uiMsg(this, 'error.invalidPayload')}: ${err instanceof Error ? err.message : String(err)}`,
          surfaceId: this.surfaceId || undefined,
        });
      }
      return;
    }
    super.attributeChangedCallback(name, oldVal, newVal);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this._ensureProcessor();
    if (this._hasPendingPayload) {
      const next = this._pendingPayload;
      this._pendingPayload = undefined;
      this._hasPendingPayload = false;
      this.processPayload(next);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._teardownSurface();
    this._teardownProcessor();
  }

  protected override willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    // Only when the settings really changed: the first update also lists them, and messages may be in already.
    const rebuildOwned =
      !this.processor &&
      this._ownedProcessor !== null &&
      (this._ownedWith.strict !== this.strict || this._ownedWith.catalogs !== this.catalogs);

    if (changed.has('agentCalls')) this._lookups?.modeChanged();

    if (changed.has('processor') || rebuildOwned) {
      if (rebuildOwned) {
        this._teardownSurface();
        this._teardownProcessor();
      }
      this._ensureProcessor(false);
    }

    if (changed.has('payload') && this.payload !== undefined) {
      this._applyPayload(this.payload, false);
    } else if (changed.has('surfaceId')) {
      this._syncTargetSurface(false);
    }
  }

  /**
   * Process one A2UI message object or array of protocol messages without throwing.
   */
  processPayload(messages: unknown): void {
    this._applyPayload(messages, true);
  }

  private _applyPayload(messages: unknown, notifyUpdate: boolean): void {
    if (messages === undefined || messages === null) return;
    if (!this.isConnected && !this._activeProcessor) {
      this._pendingPayload = messages;
      this._hasPendingPayload = true;
      return;
    }
    const processor = this._ensureProcessor(notifyUpdate);
    // A listener of an error event may apply messages of its own while these are still being applied.
    const nested = this._applying;
    this._applying = true;
    try {
      processor.processMessages(
        messages as Parameters<MessageProcessor['processMessages']>[0],
      );
    } catch (err) {
      // Only an app's own processor throws; the surface's own one reports through its error handler.
      this._emitError({
        code: 'INVALID_PAYLOAD',
        message: err instanceof Error ? err.message : a2uiMsg(this, 'error.invalidPayload'),
        surfaceId: this.surfaceId || undefined,
      });
    } finally {
      this._applying = nested;
      if (!nested) {
        this._sendHeld();
        this._reportCycles();
      }
    }
    this._syncTargetSurface(notifyUpdate);
    if (notifyUpdate) this.requestUpdate();
  }

  /** Read the current client-to-agent data model snapshot from the processor. */
  getDataModel(): Record<string, unknown> | undefined {
    return this._activeProcessor?.getRendererDataModel();
  }

  /**
   * A copy of the bound surface's current data model (`/`), typed text included, whether or not the surface sets
   * `sendDataModel`; `undefined` when no surface is bound. For the application's own use (carrying input over to a new
   * surface, saving a draft): it may hold text from obscured fields, and it is never put on `void-a2ui-message`, which
   * carries only what `getDataModel()` returns. Changing the copy does not change the surface.
   */
  getSurfaceData(): Record<string, unknown> | undefined {
    const surface = this._boundSurface;
    if (!surface) return undefined;
    const data = surface.dataModel.get<unknown>('/');
    if (data === undefined || data === null) return {};
    return structuredClone(data) as Record<string, unknown>;
  }

  /** The lookups (agent functions in bindings) that wait for the user to act; none with `agent-calls="off"`. */
  get waitingLookups(): A2uiWaitingLookup[] {
    const waiting = this._lookups?.waiting ?? [];
    if (waiting.length === 0) return [];
    const nodes = this._nodes();
    return waiting.map((lookup) => {
      const { name, context, site } = lookup;
      const componentId = componentOf(this._contexts, context);
      const hasTrigger = nodes.some((node) => {
        const path = enterPath(node);
        if (path !== undefined) return [...site.paths].some((read) => pathsOverlap(read, path));
        const at = node.context?.dataContext.path;
        return node.type === 'Button' && at !== undefined && pathsOverlap(at, context.path)
          && callsFunction(node.context?.componentModel.properties.action, name);
      });
      return { functionName: name, ...(componentId === undefined ? {} : { componentId }), hasTrigger };
    });
  }

  /**
   * Sends every lookup that waits, once, with the values of now; returns how many. For a button of the application's own
   * beside a card whose lookup has no field and no button (`hasTrigger` is `false`): call it when the user presses it.
   */
  sendWaitingLookups(): number {
    return this._lookups?.sendAll() ?? 0;
  }

  /** @internal */
  lookupsChanged(): void {
    this.requestUpdate();
    if (this._announcing) return;
    this._announcing = true;
    // The components of a new card are not in the tree yet.
    queueMicrotask(() => {
      this._announcing = false;
      const lookups = this.waitingLookups;
      // An edited lookup moves to the end.
      const announced = JSON.stringify(lookups.map((lookup) => JSON.stringify(lookup)).sort());
      if (announced === this._announced) return;
      this._announced = announced;
      this.dispatchEvent(
        new CustomEvent<VoidA2uiWaitingDetail>('void-a2ui-waiting', {
          bubbles: true,
          composed: true,
          detail: { surfaceId: this._boundSurface?.id ?? this.surfaceId ?? '', lookups },
        }),
      );
    });
  }

  /** @internal */
  reevaluate(): void {
    if (!this._boundSurface) return;
    this._repeating = true;
    try {
      this._resolve(this._boundSurface);
    } finally {
      this._repeating = false;
    }
    this.requestUpdate();
  }

  /** The components in the tree. Their data contexts are known afterwards. */
  private _nodes(): ComponentNode[] {
    const nodes: ComponentNode[] = [];
    const root = this._resolver && peekValue(this._resolver.rootNode);
    if (root) {
      collectReachableNodes(root, (node) => {
        nodes.push(node);
        if (node.context) this._contexts.set(node.context.dataContext, node.componentId);
      }, new Set<string>());
    }
    return nodes;
  }

  /** Compute advertised renderer capabilities including registered catalogs. */
  getCapabilities(options?: CapabilitiesOptions): RendererCapabilities {
    const processor = this._ensureProcessor();
    const caps = processor.getRendererCapabilities(
      options ?? { versions: ['v1.0', 'v0.9'] },
    ) as Record<string, unknown>;
    // The specification keys version 1.0 as "1.0" (`renderer_capabilities.json`); web_core writes "v1.0".
    if ('v1.0' in caps && !('1.0' in caps)) {
      const { 'v1.0': v10, ...others } = caps;
      return { '1.0': v10, ...others } as unknown as RendererCapabilities;
    }
    return caps as unknown as RendererCapabilities;
  }

  private _ensureProcessor(notifyUpdate = true): MessageProcessor<ComponentApi> {
    const target = this.processor ?? this._getOrCreateOwnedProcessor();
    if (this._activeProcessor !== target) {
      this._teardownSurface();
      for (const sub of this._subs) sub.unsubscribe();
      this._subs = [];
      this._activeProcessor = target;

      this._subs.push(
        target.onSurfaceCreated((surface) => {
          if (!this._applying && (!this.surfaceId || surface.id === this.surfaceId)) {
            this._bindSurface(surface, true);
          }
        }),
        target.onSurfaceDeleted((id) => {
          if (this._boundSurface?.id === id) {
            this._teardownSurface();
            if (!this._applying) this._syncTargetSurface(true);
            this.requestUpdate();
          }
        }),
        target.model.onAction.subscribe((action: ActionPayload) => {
          if (!this._boundSurface || action.surfaceId !== this._boundSurface.id) return;
          this._emitAction(action);
        }),
      );
      this._syncTargetSurface(notifyUpdate);
    }
    return target;
  }

  private _getOrCreateOwnedProcessor(): MessageProcessor<ComponentApi> {
    if (!this._ownedProcessor) {
      this._ownedWith = { strict: this.strict, catalogs: this.catalogs };
      this._ownedProcessor = createVoidA2uiProcessor({
        strict: this.strict,
        catalogs: this.catalogs,
        reportErrorsOnly: true,
        unifiedOutbound: true,
        outboundListener: (message) => this._emitMessage(message),
        openUrl: (url) => this._openUrl(url),
        errorHandler: (rendererErr) => {
          const anyErr = rendererErr as { error?: { code?: string; message?: string; surfaceId?: string } };
          this._emitError({
            code: anyErr.error?.code ?? 'PROCESSING_ERROR',
            message: anyErr.error?.message ?? a2uiMsg(this, 'error.invalidPayload'),
            surfaceId: anyErr.error?.surfaceId ?? (this.surfaceId || undefined),
          }, true);
        },
      });
    }
    return this._ownedProcessor;
  }

  private _teardownProcessor(): void {
    for (const sub of this._subs) sub.unsubscribe();
    this._subs = [];
    this._activeProcessor = null;
    if (this._ownedProcessor) {
      this._ownedProcessor.dispose();
      this._ownedProcessor = null;
    }
  }

  private _syncTargetSurface(notifyUpdate = true): void {
    const processor = this._activeProcessor;
    if (!processor) return;

    let nextSurface: SurfaceModel<ComponentApi, FunctionImplementation> | undefined;
    if (this.surfaceId) {
      nextSurface = processor.getSurface(this.surfaceId);
    } else {
      const first = processor.getSurfaces().values().next();
      if (!first.done) nextSurface = first.value;
    }

    if (nextSurface !== this._boundSurface) {
      if (nextSurface) {
        this._bindSurface(nextSurface, notifyUpdate);
      } else {
        this._teardownSurface();
        if (notifyUpdate) this.requestUpdate();
      }
    }
  }

  private _bindSurface(
    surface: SurfaceModel<ComponentApi, FunctionImplementation>,
    notifyUpdate = true,
  ): void {
    this._teardownSurface();
    this._boundSurface = surface;
    this._lookups = LookupHold.for(surface);
    this._lookups.join(this);
    this._surfaceErrorSub = surface.onError.subscribe((err: A2uiErrorPayload) => {
      if (this._repeating) return;
      if ((this._binding || this._applying) && isMissingValue(err) && !hasData(surface)) {
        this._awaitingData = true;
        return;
      }
      if (err.code === 'CYCLIC_REFERENCE' && !this._binding) {
        if (this._cycles.push(err) === 1 && !this._applying) queueMicrotask(() => this._reportCycles());
        return;
      }
      this._reportSurfaceError(surface, err);
    });

    this._resolve(surface);
    // With data there, everything is evaluated again, so that a call that still fails is reported.
    this._dataSub = surface.dataModel.subscribe('/', () => {
      if (!this._awaitingData || !hasData(surface)) return;
      this._awaitingData = false;
      queueMicrotask(() => {
        if (this._boundSurface !== surface) return;
        this._resolve(surface);
        this.requestUpdate();
      });
    });
    if (notifyUpdate) this.requestUpdate();
  }

  /** `@a2ui/web_core` does not say which component an expression belongs to: find it, or leave it out. */
  private _reportSurfaceError(surface: SurfaceModel<ComponentApi, FunctionImplementation>, err: A2uiErrorPayload): void {
    const detail: VoidA2uiErrorDetail = {
      code: err.code,
      message: err.message,
      surfaceId: err.surfaceId ?? surface.id,
      ...(err.functionCallId ? { functionCallId: err.functionCallId } : {}),
      details: err.details,
    };
    const context = takeCallContext(surface, err);
    const componentId = context && componentOf(this._contexts, context);
    if (!context || componentId !== undefined) {
      this._emitError(componentId === undefined ? detail : { ...detail, componentId });
      return;
    }
    if (this._unplaced.push({ detail, context }) === 1 && !this._binding) queueMicrotask(() => this._placeErrors());
  }

  /** Report the cycles met, unless the components that came after left none. */
  private _reportCycles(): void {
    const cycles = this._cycles;
    this._cycles = [];
    const surface = this._boundSurface;
    if (!surface || !this._resolver?.drawsCycle) return;
    for (const err of cycles) this._reportSurfaceError(surface, err);
  }

  /** Report the errors of components that were being built, now that they are in the tree. */
  private _placeErrors(): void {
    if (this._unplaced.length === 0) return;
    const unplaced = this._unplaced;
    this._unplaced = [];
    this._nodes();
    for (const { detail, context } of unplaced) {
      const componentId = componentOf(this._contexts, context);
      this._emitError(componentId === undefined ? detail : { ...detail, componentId });
    }
  }

  private _resolve(surface: SurfaceModel<ComponentApi, FunctionImplementation>): void {
    // While the components they are about are still in the tree.
    this._placeErrors();
    this._disposeEffect?.();
    this._resolver?.dispose();
    this._binding = true;
    const resolver = new CycleSafeResolver(surface);
    this._resolver = resolver;

    let firstRun = true;
    this._disposeEffect = effect(() => {
      const root = getValue(resolver.rootNode);
      if (root) {
        collectReachableNodes(root, () => {}, new Set<string>());
      }
      if (firstRun) {
        firstRun = false;
      } else {
        this.requestUpdate();
      }
    });
    this._binding = false;
    this._placeErrors();
  }

  private _teardownSurface(): void {
    this._placeErrors();
    if (this._disposeEffect) {
      this._disposeEffect();
      this._disposeEffect = null;
    }
    if (this._resolver) {
      this._resolver.dispose();
      this._resolver = null;
    }
    if (this._surfaceErrorSub) {
      this._surfaceErrorSub.unsubscribe();
      this._surfaceErrorSub = null;
    }
    this._dataSub?.unsubscribe();
    this._dataSub = null;
    this._awaitingData = false;
    this._cycles = [];
    const lookups = this._lookups;
    this._lookups = null;
    lookups?.leave(this);
    if (lookups) this.lookupsChanged();
    this._boundSurface = null;
    this._modalOpen.clear();
  }

  private _emitAction(action: ActionPayload): void {
    const detail: VoidA2uiActionDetail = {
      name: action.name,
      surfaceId: action.surfaceId,
      sourceComponentId: action.sourceComponentId,
      timestamp: action.timestamp,
      context: action.context,
      ...(action.catalogId ? { catalogId: action.catalogId } : {}),
      ...(typeof (action as { userMessage?: unknown }).userMessage === 'string'
        ? { userMessage: (action as { userMessage: string }).userMessage }
        : {}),
      ...((action as { metadata?: object }).metadata ? { metadata: (action as { metadata: Record<string, unknown> }).metadata } : {}),
      ...(this._activeProcessor
        ? { dataModel: this._activeProcessor.getRendererDataModel() }
        : {}),
    };
    this.dispatchEvent(
      new CustomEvent<VoidA2uiActionDetail>('void-a2ui-action', {
        bubbles: true,
        composed: true,
        detail,
      }),
    );
  }

  /**
   * Every renderer-to-agent message of the owned processor, as the A2UI envelope (`renderer_to_agent.json`). A
   * `callAgentFunction` the app does not claim (by cancelling the event) is refused at once, not left to time out.
   */
  private _emitMessage(message: OutboundMessage): void {
    const model = this._activeProcessor?.getRendererDataModel();
    const hasModel = model && Object.keys((model as { surfaces?: object }).surfaces ?? {}).length > 0;
    const isError = 'error' in message;
    const detail: VoidA2uiMessageDetail = {
      message: message as unknown as Record<string, unknown>,
      ...(hasModel && !isError ? { dataModel: model } : {}),
    };
    const unclaimed = this.dispatchEvent(
      new CustomEvent<VoidA2uiMessageDetail>('void-a2ui-message', {
        bubbles: true,
        composed: true,
        cancelable: true,
        detail,
      }),
    );
    if ('callAgentFunction' in message && unclaimed) {
      throw new Error(
        'No listener claimed this callAgentFunction: call preventDefault() on void-a2ui-message and answer with processPayload([{ version: "1.0", agentFunctionResponse: ... }])',
      );
    }
  }

  private _emitSubmit(sourceComponentId: string, value: string, field?: ComponentNode): boolean {
    let node = field;
    if (!node) {
      const drawn = this._nodes().filter((n) => n.componentId === sourceComponentId);
      if (drawn.length === 1) node = drawn[0];
    }
    const path = node && writtenPath(node, readProps(node).value);
    // Before the event: a listener may change the data or replace the card.
    const lookups = path === undefined ? [] : this._lookups?.enter(path) ?? [];
    const detail: VoidA2uiSubmitDetail = {
      surfaceId: this._boundSurface?.id ?? this.surfaceId ?? '',
      sourceComponentId,
      value,
      timestamp: new Date().toISOString(),
      ...(this._activeProcessor
        ? { dataModel: this._activeProcessor.getRendererDataModel() }
        : {}),
      lookups,
    };
    return this.dispatchEvent(
      new CustomEvent<VoidA2uiSubmitDetail>('void-a2ui-submit', {
        bubbles: true,
        composed: true,
        cancelable: true,
        detail,
      }),
    );
  }

  private _openUrl(url: string): void {
    const proceed = this.dispatchEvent(
      new CustomEvent<VoidA2uiOpenUrlDetail>('void-a2ui-open-url', {
        bubbles: true,
        composed: true,
        cancelable: true,
        detail: { url, surfaceId: this._boundSurface?.id ?? this.surfaceId ?? '' },
      }),
    );
    if (proceed) openInNewTab(url);
  }

  /** `sent`: the processor has put this error on `void-a2ui-message` itself. */
  private _emitError(detail: VoidA2uiErrorDetail, sent = false): void {
    const key = JSON.stringify([detail.code, detail.message, detail.surfaceId, detail.componentId, detail.functionCallId]);
    if (sent) this._held.delete(key);
    if (this._reported.has(key)) return;
    if (this._reported.size === 0) {
      setTimeout(() => {
        this._reported.clear();
        this._sentPerFault.clear();
      });
    }
    this._reported.add(key);
    this.dispatchEvent(
      new CustomEvent<VoidA2uiErrorDetail>('void-a2ui-error', {
        bubbles: true,
        composed: true,
        detail,
      }),
    );
    // With an app's own processor, the app owns the outbound messages.
    if (sent || this.processor || !(detail.surfaceId || detail.functionCallId) || VALIDATION_CODES.has(detail.code)) return;
    if (detail.componentId) {
      const fault = JSON.stringify([detail.code, detail.message, detail.surfaceId]);
      const count = this._sentPerFault.get(fault) ?? 0;
      if (count >= MAX_ENVELOPES_PER_FAULT) return;
      this._sentPerFault.set(fault, count + 1);
    }
    const message = {
      version: '1.0',
      // The specification asks for a sentence or two, so without the list of schema issues after it.
      error: {
        code: detail.code,
        message: detail.message.split(/:?\s*\[?\n/)[0],
        // The protocol names the surface or the function call, not both.
        ...(detail.functionCallId ? { functionCallId: detail.functionCallId } : { surfaceId: detail.surfaceId }),
        // The specification allows further members on an error of this kind.
        ...(detail.componentId ? { componentId: detail.componentId } : {}),
      },
    } as unknown as OutboundMessage;
    if (this._applying) this._held.set(key, message);
    else this._emitMessage(message);
  }

  /** Send the errors of the applied messages that the processor did not send itself. */
  private _sendHeld(): void {
    const messages = [...this._held.values()];
    this._held.clear();
    for (const message of messages) this._emitMessage(message);
  }

  protected override render(): unknown {
    if (!this._resolver) return nothing;
    const root = peekValue(this._resolver.rootNode);
    if (!root) return nothing;

    let renderedCount = 0;
    let maxNodesReported = false;
    let maxDepthReported = false;
    const maxNodes = Math.max(1, Number.isFinite(this.maxNodes) ? this.maxNodes : DEFAULT_MAX_NODES);
    const maxDepth = Math.max(1, Number.isFinite(this.maxDepth) ? this.maxDepth : DEFAULT_MAX_DEPTH);
    const maxSvgPathLength = Math.max(
      1,
      Number.isFinite(this.maxSvgPathLength) ? this.maxSvgPathLength : DEFAULT_MAX_SVG_PATH_LENGTH,
    );
    const surfaceId = this._boundSurface?.id ?? this.surfaceId ?? '';
    const mergedRenderers = this.renderers
      ? { ...defaultRenderers, ...this.renderers }
      : defaultRenderers;

    const msgFn = (key: A2uiMessageKey) => a2uiMsg(this, key);

    // A call sees views of its component's context, which have it as prototype.
    const failed = new Set<object>();
    for (const { context } of this._lookups?.failed ?? []) {
      for (let at: object | null = context; at; at = Object.getPrototypeOf(at) as object | null) failed.add(at);
    }

    const ctx: A2uiRenderContext = {
      surfaceId,
      elementId: (node) => `${this._uid}-${encodeURIComponent(node.id)}`,
      componentAttrs,
      isModalOpen: (nodeId) => this._modalOpen.get(nodeId) ?? false,
      setModalOpen: (nodeId, open) => {
        if ((this._modalOpen.get(nodeId) ?? false) !== open) {
          this._modalOpen.set(nodeId, open);
          this.requestUpdate();
        }
      },
      reportError: (detail) => this._emitError(detail),
      emitSubmit: (sourceComponentId, value, node) => this._emitSubmit(sourceComponentId, value, node),
      msg: msgFn,
      allowPasswordFields: Boolean(this.allowPasswordFields),
      longTextRows: this.longTextRows,
      longTextMaxRows: this.longTextMaxRows,
      maxDepth,
      maxNodes,
      maxSvgPathLength,
      icons: this.icons,
      markdownRenderer: this.markdownRenderer,
      renderNode: (node, depth = 0) => {
        if (!node) return nothing;
        if (depth > maxDepth) {
          if (!maxDepthReported) {
            maxDepthReported = true;
            this._emitError({
              code: 'MAX_DEPTH_EXCEEDED',
              message: msgFn('error.maxDepth'),
              surfaceId,
              componentId: node.componentId,
            });
          }
          return nothing;
        }
        if (renderedCount >= maxNodes) {
          if (!maxNodesReported) {
            maxNodesReported = true;
            this._emitError({
              code: 'MAX_NODES_EXCEEDED',
              message: msgFn('error.maxNodes'),
              surfaceId,
              componentId: node.componentId,
            });
          }
          return nothing;
        }
        renderedCount++;

        if (node.state === 'pending') {
          return defaultSkeleton();
        }
        if (node.state !== 'resolved') {
          return nothing;
        }

        const renderer = mergedRenderers[node.type];
        if (!renderer) {
          return nothing;
        }
        // Subscribe to node props lazily by peeking during render; reactive updates come from effect().
        void readProps(node);
        const drawn = renderer(node, ctx, depth);
        if (!node.context || !failed.has(node.context.dataContext)) return drawn;
        return html`${drawn}<p class="void-a2ui-notice" role="status">${msgFn('lookup.failed')}</p>`;
      },
    };

    // A new surface draws new elements: a focused field keeps its text whatever the data says, so a reused one would
    // show what was typed into the old card.
    return keyed(this._boundSurface, ctx.renderNode(root, 0));
  }
}

function defaultSkeleton() {
  const el = document.createElement('void-skeleton');
  el.setAttribute('shape', 'rectangular');
  el.setAttribute('aria-hidden', 'true');
  return el;
}

if (typeof customElements !== 'undefined' && !customElements.get('void-a2ui-surface')) {
  customElements.define('void-a2ui-surface', VoidA2uiSurface);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-a2ui-surface': VoidA2uiSurface;
  }
}
