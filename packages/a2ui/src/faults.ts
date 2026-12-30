import type {
  A2uiErrorPayload,
  Catalog,
  ComponentApi,
  DataContext,
  FunctionImplementation,
  SurfaceModel,
} from '@a2ui/web_core';
import { holdActivatedFunctions } from './lookups.js';

type Surface = SurfaceModel<ComponentApi, FunctionImplementation>;

interface CallState {
  /** The last call that threw, until the surface has reported it. */
  fault?: { context: DataContext; message: string };
  /** The calls running now, innermost last. */
  running: DataContext[];
}

const CALLS = Symbol('void-a2ui-calls');
type TrackedCatalog = { [CALLS]?: CallState };

/**
 * A copy of the catalog that knows the data context of the calls it runs. `@a2ui/web_core` reports a failure in the
 * same turn, right after the throw, but its report does not say where the call was made.
 */
export function trackCalls<C extends Catalog<ComponentApi>>(catalog: C): C {
  // A copy, not a wrapper: a call inside another one (`formatString`) goes to the catalog the first one ran in.
  const copy = catalog.copyWith({}) as unknown as C;
  holdActivatedFunctions(copy);
  const invoke = copy.invoker;
  const calls: CallState = { running: [] };
  Object.defineProperty(copy, CALLS, { value: calls });
  Object.defineProperty(copy, 'invoker', {
    enumerable: true,
    value: (...call: Parameters<typeof invoke>) => {
      calls.fault = undefined;
      calls.running.push(call[2]);
      try {
        return invoke(...call);
      } catch (err) {
        calls.fault = { context: call[2], message: err instanceof Error ? err.message : '' };
        throw err;
      } finally {
        calls.running.pop();
      }
    },
  });
  return copy;
}

/** The data context of the call `err` reports; `undefined` when that is not certain. */
export function takeCallContext(surface: Surface, err: A2uiErrorPayload): DataContext | undefined {
  const states = [...surface.availableCatalogs.values()].flatMap((c) => (c as unknown as TrackedCatalog)[CALLS] ?? []);
  for (const calls of states) {
    const { fault } = calls;
    if (fault && fault.context?.surface === surface && fault.message === err.message) {
      calls.fault = undefined;
      return fault.context;
    }
  }
  // Refused before it ran, by the call it is an argument or a part of. A user's action may change data, and so
  // evaluate other components while it runs: it tells nothing.
  for (const calls of states) {
    const context = calls.running.at(-1);
    if (context?.surface === surface && !context.isActionExecution) return context;
  }
  return undefined;
}

/** The component a call was made for. A call sees a view of its component's context, which has it as prototype. */
export function componentOf(known: WeakMap<object, string>, context: DataContext): string | undefined {
  for (let at: object | null = context; at; at = Object.getPrototypeOf(at) as object | null) {
    const id = known.get(at);
    if (id !== undefined) return id;
  }
  return undefined;
}
