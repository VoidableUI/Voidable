import {
  getComponentReferences,
  MAX_GLOBAL_DEPTH,
  NodeResolver,
  type Catalog,
  type ComponentApi,
  type ComponentNode,
  type FunctionImplementation,
  type MessageProcessor,
  type Signal,
  type SurfaceModel,
  type ValidationConfig,
} from '@a2ui/web_core';
import { A2uiRecursionError } from '@a2ui/web_core/errors';

type Surface = SurfaceModel<ComponentApi, FunctionImplementation>;
type WireComponent = Record<string, unknown>;

/**
 * What this file uses of `@a2ui/web_core` beyond its public types. The processor refuses every card with a cycle in it,
 * although the resolver can draw one, and has no option for that. Without these members a cycle is refused as before.
 */
interface ProcessorInternals {
  validationConfig?: ValidationConfig;
  resolveComponentCatalog(component: WireComponent, surface: Surface): Catalog<ComponentApi>;
  validateSurfaceComponentGraph?(op: { components: WireComponent[] }, surface: Surface): unknown;
}
interface ResolverInternals {
  readonly surface: Surface;
  readonly rootNode: Signal<ComponentNode | undefined>;
  dispose(): void;
  readonly records: Map<ComponentNode, { parent?: ComponentNode }>;
  isCyclic(componentId: string, dataPath: string, parent: ComponentNode | undefined): boolean;
}

/**
 * The most components a card with a cycle may draw. Each path through a cycle is drawn on its own, so a dozen components
 * that all hold each other would be millions.
 */
const MAX_CYCLIC_NODES = 10_000;

const BaseResolver = NodeResolver as unknown as new (
  surface: Surface,
  catalog: Surface['defaultCatalog'],
) => ResolverInternals;
const resolverStopsCycles = typeof (BaseResolver.prototype as Partial<ResolverInternals>).isCyclic === 'function';

/** Surfaces whose processor lets cycles through. */
const guardedSurfaces = new WeakSet<Surface>();

/**
 * Draws a placeholder for a component inside itself. `NodeResolver` does so in one data scope only: a `List` template
 * that leads back to its own list has a new scope at every turn, and would be drawn as often as the data allows.
 */
export class CycleSafeResolver extends BaseResolver {
  // The base class resolves in its constructor, before a field of this one could be set: it keeps `surface` itself.
  declare readonly surface: Surface;

  constructor(surface: Surface) {
    super(surface, surface.defaultCatalog);
  }

  override isCyclic(componentId: string, dataPath: string, parent: ComponentNode | undefined): boolean {
    if (!guardedSurfaces.has(this.surface)) return super.isCyclic(componentId, dataPath, parent);
    for (let node = parent; node; node = this.records.get(node)?.parent) {
      if (node.componentId === componentId) return true;
    }
    return false;
  }

  /** Whether a placeholder stands for a component inside itself now. */
  get drawsCycle(): boolean {
    for (const node of this.records.keys()) if (node.state === 'cyclic') return true;
    return false;
  }
}

/** The ids each component references once `components` are applied. */
function graphWith(processor: ProcessorInternals, components: WireComponent[], surface: Surface): Map<string, string[]> {
  const model = surface.componentsModel;
  const graph = new Map<string, string[]>();
  for (const [id] of model.entries) graph.set(id, model.getChildIds(id));
  for (const component of components) {
    const { id } = component;
    if (typeof id !== 'string') continue;
    const type = component.component ?? model.get(id)?.type;
    const refs = getComponentReferences({ ...component, component: type }, processor.resolveComponentCatalog(component, surface));
    graph.set(id, Array.from(refs, ([childId]) => childId));
  }
  return graph;
}

/**
 * Walks the components as they are drawn, from the root and then from those it does not reach, and stops at a component
 * that is already on the path. Returns whether there was one; throws when what is left is too deep or too large.
 */
function hasCycle(graph: Map<string, string[]>, rootId: string, maxDepth: number): boolean {
  const path = new Set<string>();
  const seen = new Set<string>();
  let nodes = 0;
  let cyclic = false;
  const walk = (id: string, depth: number): void => {
    if (depth > maxDepth) throw new A2uiRecursionError(`Global recursion limit exceeded: logical depth > ${maxDepth}`);
    if (++nodes > MAX_CYCLIC_NODES) {
      throw new A2uiRecursionError(`Global recursion limit exceeded: a cyclic card of more than ${MAX_CYCLIC_NODES} components`);
    }
    seen.add(id);
    path.add(id);
    for (const child of graph.get(id) ?? []) {
      if (path.has(child)) cyclic = true;
      else if (graph.has(child)) walk(child, depth + 1);
    }
    path.delete(id);
  };
  for (const id of [rootId, ...graph.keys()]) {
    if (graph.has(id) && !seen.has(id)) walk(id, 0);
  }
  return cyclic;
}

/**
 * Lets a card with a cycle through, for the resolver to draw a placeholder where it closes and report
 * `CYCLIC_REFERENCE`. Everything else the processor refuses stays refused, its depth limit included.
 */
export function allowCycles<P extends MessageProcessor<ComponentApi>>(processor: P): P {
  const internals = processor as unknown as ProcessorInternals;
  const check = internals.validateSurfaceComponentGraph;
  if (!check || !resolverStopsCycles) return processor;
  internals.validateSurfaceComponentGraph = function (this: ProcessorInternals, op, surface) {
    // Before any cycle is there: components change one at a time, and may form one on the way to a card without.
    guardedSurfaces.add(surface);
    try {
      return check.call(this, op, surface);
    } catch (err) {
      const config = this.validationConfig;
      // A config that refuses unreachable components looks for them after the cycles: leave it its refusal.
      const checksReach = !config?.allowOrphanComponents && !config?.allowMissingRoot;
      if (!(err instanceof A2uiRecursionError) || checksReach) throw err;
      const rootId = config.rootId ?? surface.rootId;
      try {
        if (!hasCycle(graphWith(this, op.components, surface), rootId, config.maxDepth ?? MAX_GLOBAL_DEPTH)) throw err;
      } catch (refusal) {
        if (refusal instanceof A2uiRecursionError) refusal.surfaceId ??= surface.id;
        throw refusal;
      }
      return undefined;
    }
  };
  return processor;
}
