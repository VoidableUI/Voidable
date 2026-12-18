import {
  effect,
  getValue,
  isComponentNode,
  MessageProcessor,
  NodeResolver,
  peekValue,
  RELAXED_VALIDATION,
  STRICT_VALIDATION,
  type A2uiErrorPayload,
  type ActionPayload,
  type CapabilitiesOptions,
  type Catalog,
  type ComponentApi,
  type ComponentNode,
  type FunctionImplementation,
  type MessageProcessorOptions,
  type RendererCapabilities,
  type Subscription,
  type SurfaceModel,
} from '@a2ui/web_core';
import { basicCatalog as v09BasicCatalog } from '@a2ui/web_core/v0_9';
import { basicCatalog as v10BasicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { LitElement, nothing } from 'lit';
import { a2uiMsg, type A2uiMessageKey } from './messages.js';
import { defaultRenderers, readProps, unwrapValue } from './renderers.js';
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
  VoidA2uiActionDetail,
  VoidA2uiErrorDetail,
  VoidA2uiSubmitDetail,
} from './types.js';

export interface CreateProcessorOptions
  extends Omit<MessageProcessorOptions, 'validationConfig'> {
  strict?: boolean;
  catalogs?: Catalog<ComponentApi, FunctionImplementation>[];
}

/**
 * Create a `MessageProcessor` pre-loaded with the A2UI v1.0 and v0.9 basic catalogs.
 */
export function createVoidA2uiProcessor(
  options: CreateProcessorOptions = {},
): MessageProcessor<ComponentApi> {
  const { strict = false, catalogs, version = 'v1.0', ...rest } = options;
  const effectiveCatalogs = (catalogs ?? [
    v10BasicCatalog,
    v09BasicCatalog,
  ]) as unknown as Catalog<ComponentApi>[];

  return new MessageProcessor<ComponentApi>(effectiveCatalogs, undefined, {
    version,
    validationConfig: strict ? STRICT_VALIDATION : RELAXED_VALIDATION,
    reportErrorsOnly: !strict,
    ...rest,
  });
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

/**
 * Light-DOM surface renderer for A2UI v0.9 and v1.0 payloads using Voidable UI elements.
 *
 * @attr {string} surface-id - Target A2UI surface ID (defaults to first active surface).
 * @attr {string} payload - JSON-encoded A2UI message payload (read-only, unreflected, never throws).
 * @attr {boolean} strict - Enforce `@a2ui/web_core` strict schema validation (default: false).
 * @attr {boolean} allow-password-fields - Allow `TextField` with `variant="obscured"` (refused by default).
 * @attr {number} max-depth - Maximum component tree depth (default: 32).
 * @attr {number} max-nodes - Maximum rendered nodes per surface pass (default: 1000).
 * @attr {number} max-svg-path-length - Maximum `svgPath` length for `Icon` (default: 2048).
 *
 * @fires {CustomEvent<VoidA2uiActionDetail>} void-a2ui-action - A user interacted with an A2UI action component.
 * @fires {CustomEvent<VoidA2uiSubmitDetail>} void-a2ui-submit - The user pressed Enter in a single-line `TextField` (cancelable; cancelling prevents the keydown's default).
 * @fires {CustomEvent<VoidA2uiErrorDetail>} void-a2ui-error - Validation, security, or rendering error on the surface.
 */
export class VoidA2uiSurface extends LitElement {
  static override properties = {
    payload: { attribute: false },
    processor: { attribute: false },
    surfaceId: { type: String, attribute: 'surface-id' },
    catalogs: { attribute: false },
    renderers: { attribute: false },
    icons: { attribute: false },
    markdownRenderer: { attribute: false },
    strict: { type: Boolean },
    allowPasswordFields: { type: Boolean, attribute: 'allow-password-fields' },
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
  declare markdownRenderer: A2uiMarkdownRenderer | undefined;
  declare strict: boolean;
  declare allowPasswordFields: boolean;
  declare maxDepth: number;
  declare maxNodes: number;
  declare maxSvgPathLength: number;

  private _ownedProcessor: MessageProcessor<ComponentApi> | null = null;
  private _activeProcessor: MessageProcessor<ComponentApi> | null = null;
  private _boundSurface: SurfaceModel<ComponentApi, FunctionImplementation> | null = null;
  private _resolver: NodeResolver<ComponentApi, FunctionImplementation> | null = null;
  private _disposeEffect: (() => void) | null = null;
  private _subs: Subscription[] = [];
  private _surfaceErrorSub: Subscription | null = null;
  private readonly _modalOpen = new Map<string, boolean>();
  private _pendingPayload: unknown = undefined;
  private _hasPendingPayload = false;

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
    this.allowPasswordFields = false;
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
    const rebuildOwned =
      !this.processor && (changed.has('strict') || changed.has('catalogs'));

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
    try {
      processor.processMessages(
        messages as Parameters<MessageProcessor['processMessages']>[0],
      );
      this._syncTargetSurface(notifyUpdate);
      if (notifyUpdate) this.requestUpdate();
    } catch (err) {
      this._emitError({
        code: 'INVALID_PAYLOAD',
        message: err instanceof Error ? err.message : a2uiMsg(this, 'error.invalidPayload'),
        surfaceId: this.surfaceId || undefined,
      });
    }
  }

  /** Read the current client-to-agent data model snapshot from the processor. */
  getDataModel(): Record<string, unknown> | undefined {
    return this._activeProcessor?.getRendererDataModel();
  }

  /** Compute advertised renderer capabilities including registered catalogs. */
  getCapabilities(options?: CapabilitiesOptions): RendererCapabilities {
    const processor = this._ensureProcessor();
    return processor.getRendererCapabilities(
      options ?? { versions: ['v1.0', 'v0.9'] },
    );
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
          if (!this.surfaceId || surface.id === this.surfaceId) {
            this._bindSurface(surface, true);
          }
        }),
        target.onSurfaceDeleted((id) => {
          if (this._boundSurface?.id === id) {
            this._teardownSurface();
            this._syncTargetSurface(true);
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
      this._ownedProcessor = createVoidA2uiProcessor({
        strict: this.strict,
        catalogs: this.catalogs,
        errorHandler: (rendererErr) => {
          const anyErr = rendererErr as { error?: { code?: string; message?: string; surfaceId?: string } };
          this._emitError({
            code: anyErr.error?.code ?? 'PROCESSING_ERROR',
            message: anyErr.error?.message ?? a2uiMsg(this, 'error.invalidPayload'),
            surfaceId: anyErr.error?.surfaceId ?? (this.surfaceId || undefined),
          });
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
    this._surfaceErrorSub = surface.onError.subscribe((err: A2uiErrorPayload) => {
      this._emitError({
        code: err.code,
        message: err.message,
        surfaceId: err.surfaceId ?? surface.id,
        details: err.details,
      });
    });

    const resolver = new NodeResolver<ComponentApi, FunctionImplementation>(
      surface,
      surface.defaultCatalog,
    );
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
    if (notifyUpdate) this.requestUpdate();
  }

  private _teardownSurface(): void {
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

  private _emitSubmit(sourceComponentId: string, value: string): boolean {
    const detail: VoidA2uiSubmitDetail = {
      surfaceId: this._boundSurface?.id ?? this.surfaceId ?? '',
      sourceComponentId,
      value,
      timestamp: new Date().toISOString(),
      ...(this._activeProcessor
        ? { dataModel: this._activeProcessor.getRendererDataModel() }
        : {}),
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

  private _emitError(detail: VoidA2uiErrorDetail): void {
    this.dispatchEvent(
      new CustomEvent<VoidA2uiErrorDetail>('void-a2ui-error', {
        bubbles: true,
        composed: true,
        detail,
      }),
    );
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

    const ctx: A2uiRenderContext = {
      surfaceId,
      isModalOpen: (nodeId) => this._modalOpen.get(nodeId) ?? false,
      setModalOpen: (nodeId, open) => {
        if ((this._modalOpen.get(nodeId) ?? false) !== open) {
          this._modalOpen.set(nodeId, open);
          this.requestUpdate();
        }
      },
      reportError: (detail) => this._emitError(detail),
      emitSubmit: (sourceComponentId, value) => this._emitSubmit(sourceComponentId, value),
      msg: msgFn,
      allowPasswordFields: Boolean(this.allowPasswordFields),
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
        return renderer(node, ctx, depth);
      },
    };

    return ctx.renderNode(root, 0);
  }
}

function defaultSkeleton() {
  const el = document.createElement('void-skeleton');
  el.setAttribute('variant', 'rectangular');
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
