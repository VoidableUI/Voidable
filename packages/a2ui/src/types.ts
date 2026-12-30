import type { ComponentNode } from '@a2ui/web_core';
import type { TemplateResult } from 'lit';
import type { A2uiMessageKey } from './messages.js';

export type A2uiMarkdownResult = Node | DocumentFragment | TemplateResult;

export type A2uiMarkdownRenderer = (
  text: string,
  node: ComponentNode,
) => A2uiMarkdownResult;

export type A2uiIconSpec = string | { d: string } | TemplateResult;

export interface VoidA2uiActionDetail {
  /** A2UI action name invoked by the user interaction. */
  name: string;
  /** Surface ID where the action originated. */
  surfaceId: string;
  /** A2UI component ID that dispatched the action. */
  sourceComponentId: string;
  /** ISO-8601 timestamp recorded by `@a2ui/web_core`. */
  timestamp: string;
  /** Resolved action context arguments from the payload/data model. */
  context: Record<string, unknown>;
  /** Catalog ID if declared explicitly on the action. */
  catalogId?: string;
  /** Current surface data model snapshot formatted for the active protocol version. */
  dataModel?: Record<string, unknown>;
  /** The action's `userMessage` after resolving bindings. */
  userMessage?: string;
  /** Renderer-side metadata of the action. */
  metadata?: Record<string, unknown>;
}

export interface VoidA2uiMessageDetail {
  /** The renderer-to-agent envelope, valid against `renderer_to_agent.json`: `{ version: '1.0', action | callAgentFunction | rendererFunctionResponse | error }`. Forward it as it is. */
  message: Record<string, unknown>;
  /** The data model of every surface that set `sendDataModel` (`renderer_data_model.json`); send it beside the message. Absent when none did, and on `error`. */
  dataModel?: Record<string, unknown>;
}

export interface VoidA2uiSubmitDetail {
  /** Surface ID where the submission originated. */
  surfaceId: string;
  /** A2UI component ID of the `TextField` the user pressed Enter in. */
  sourceComponentId: string;
  /** Live text of the field when Enter was pressed. */
  value: string;
  /** ISO-8601 timestamp of the submission. */
  timestamp: string;
  /** Current surface data model snapshot (already holding `value`) formatted for the active protocol version. */
  dataModel?: Record<string, unknown>;
  /**
   * The lookups (agent functions in bindings) that read this field, empty when there are none; `sent` when this Enter
   * sent it. An application that submits the card on Enter leaves an Enter with lookups alone.
   */
  lookups: { functionName: string; sent: boolean }[];
}

export interface A2uiWaitingLookup {
  /** The agent function the lookup calls. */
  functionName: string;
  /** The component whose binding holds it, when known. */
  componentId?: string;
  /** Whether the card itself has a single-line field or a button that sends it. */
  hasTrigger: boolean;
}

export interface VoidA2uiWaitingDetail {
  /** Surface ID of the card. */
  surfaceId: string;
  /** The lookups that wait now; empty once none does. */
  lookups: A2uiWaitingLookup[];
}

export interface VoidA2uiOpenUrlDetail {
  /** Absolute http, https, mailto or tel address the basic catalog's `openUrl` was called with. */
  url: string;
  /** Surface ID where the user activated it. */
  surfaceId: string;
}

export interface VoidA2uiErrorDetail {
  /** Machine-readable error code (`INVALID_PAYLOAD`, `BLOCKED_URL`, `INVALID_SVG_PATH`, `MAX_DEPTH_EXCEEDED`, `MAX_NODES_EXCEEDED`, `PASSWORD_FIELD_DISABLED`, `UNSAFE_MARKDOWN_RESULT`, or `@a2ui/web_core` code). */
  code: string;
  /** Human-readable description of the problem. */
  message: string;
  /** Surface ID associated with the error, when known. */
  surfaceId?: string;
  /** The component the error is about; for a failing expression, the one that holds it. Left out when not certain. */
  componentId?: string;
  /** The agent function call that failed, when the error is the answer to one (the envelope then names it, not the surface). */
  functionCallId?: string;
  /** Optional diagnostic details. */
  details?: Record<string, unknown>;
}

export interface A2uiRenderContext {
  readonly surfaceId: string;
  readonly renderNode: (node: ComponentNode | undefined, depth?: number) => unknown;
  /** A document-unique id for an element of this component. */
  readonly elementId: (node: ComponentNode) => string;
  /**
   * An element directive that writes `data-a2ui-id` (the A2UI component ID) and `data-a2ui-path` (the data path the
   * component is drawn at: `/` outside a template, `/items/2` for the third copy of a `List` template). Put it on the
   * outermost element a renderer draws: `` html`<div ${ctx.componentAttrs(node)}>…</div>` ``. Both values are the same
   * in a new surface drawn from the same card.
   */
  readonly componentAttrs: (node: ComponentNode) => unknown;
  readonly isModalOpen: (nodeId: string) => boolean;
  readonly setModalOpen: (nodeId: string, open: boolean) => void;
  readonly reportError: (detail: VoidA2uiErrorDetail) => void;
  /**
   * Sends the lookups that read the field, as Enter in a single-line field does, and dispatches `void-a2ui-submit`;
   * returns `false` when a listener cancelled it. Pass `node` when the field may be in a `List` template.
   */
  readonly emitSubmit: (sourceComponentId: string, value: string, node?: ComponentNode) => boolean;
  readonly msg: (key: A2uiMessageKey) => string;
  readonly allowPasswordFields: boolean;
  /** The host's `long-text-rows` as set, unchecked; the built-in `TextField` uses 3 when it is not a number of 1 or more. */
  readonly longTextRows?: number | null;
  /** The host's `long-text-max-rows` as set, unchecked; the built-in `TextField` uses 12 when it is not a number of 1 or more. */
  readonly longTextMaxRows?: number | null;
  readonly maxDepth: number;
  readonly maxNodes: number;
  readonly maxSvgPathLength: number;
  readonly icons?: Record<string, A2uiIconSpec>;
  /** The app's renderer; `null` shows the text as it is, `undefined` uses the built-in Markdown. */
  readonly markdownRenderer?: A2uiMarkdownRenderer | null;
}

export type A2uiComponentRenderer = (
  node: ComponentNode,
  ctx: A2uiRenderContext,
  depth: number,
) => unknown;

export type A2uiRendererMap = Record<string, A2uiComponentRenderer>;

export const VOID_A2UI_CATALOG_IDS = {
  v1_0: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
  v0_9: 'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json',
} as const;
