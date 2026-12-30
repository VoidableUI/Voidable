import {
  DataContext,
  isAgentFunction,
  peekValue,
  setValue,
  signal,
  type Catalog,
  type ComponentApi,
  type FunctionImplementation,
  type Signal,
  type SurfaceModel,
} from '@a2ui/web_core';

/**
 * A lookup is a call of an agent function in a binding. `@a2ui/web_core` sends one as soon as the binding is evaluated,
 * so when the card opens and at each keystroke. This file holds it back until the user acts.
 */

type Surface = SurfaceModel<ComponentApi, FunctionImplementation>;
type AgentCall = Parameters<Surface['callAgentFunction']>[0];
type CallOptions = Parameters<Surface['callAgentFunction']>[1];

/** When lookups are sent; see `agent-calls` on the surface. */
export type A2uiAgentCalls = 'action' | 'live' | 'off';

/** The place of a call in a card, the same for every evaluation of it. */
interface Site {
  /** The data paths its arguments read, directly or through other calls. */
  paths: Set<string>;
  /** Counts up, to tell the calls that were there when the user acted from later ones. */
  seq: number;
}

interface Evaluation {
  site: Site;
  context: DataContext;
  signal: AbortSignal;
  name: string;
}

export interface Lookup extends Evaluation {
  key: string;
  call: AgentCall;
  state: 'waiting' | 'sent' | 'answered' | 'failed';
  settle(answer: Promise<Signal<unknown>>): void;
}

type Matcher = (evaluation: Evaluation) => boolean;

/** What the user acted on, for a lookup whose arguments still wait for the answer to another one. */
interface Grant {
  matches: Matcher;
  seq: number;
  live: boolean;
}

/** What a surface element does for the lookups of its card. */
export interface LookupOwner {
  readonly agentCalls: A2uiAgentCalls;
  /** The lookups changed. */
  lookupsChanged(): void;
  /** Evaluate the bindings again: `@a2ui/web_core` does not repeat a failed call while its arguments stay the same. */
  reevaluate(): void;
}

/** What this file uses of `DataContext` beyond its public types. Without these members no lookup leaves by itself. */
interface ContextInternals {
  resolveSignalValue(value: unknown, depth: number, keepPending: boolean): unknown;
  evaluateFunctionReactive(name: string, args: unknown, invoker: unknown, abort: AbortSignal, keepPending?: boolean): unknown;
  isDataBindingObject(value: unknown): boolean;
  isFunctionCallObject(value: unknown): boolean;
  isAgentCaller: boolean;
}

/** Milliseconds without an edit before `live` sends. */
const LIVE_PAUSE = 400;
/** Answers kept, so that text that is typed again shows its answer without another call. */
const MAX_ANSWERS = 100;

/** The public members only: some of those above are private in the library's types. */
type Context = Omit<DataContext, never> & ContextInternals;

const holds = new WeakMap<Surface, LookupHold>();
let siteCount = 0;
/** The calls whose bindings are being set up, innermost last. */
const open: Site[] = [];
const sites = new WeakMap<object, Site>();
const evaluations = new WeakMap<AbortSignal, Evaluation>();
/** A binding is being evaluated whose agent calls are held back. */
let holding = 0;

const activeHold = (context: Pick<DataContext, 'surface'>): LookupHold | undefined => {
  const hold = context.surface && holds.get(context.surface as Surface);
  return hold?.active ? hold : undefined;
};

/** Whether two data paths are the same, or one holds the other. */
export function pathsOverlap(a: string, b: string): boolean {
  const within = (outer: string, inner: string) => outer === '/' || inner === outer || inner.startsWith(`${outer}/`);
  return within(a, b) || within(b, a);
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== 'object') return value;
  return Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, canonical(v)]);
}

let installed = false;

/** Adds what the library does not tell: which data a call reads, and which evaluation a call to the agent belongs to. */
function install(): void {
  if (installed) return;
  installed = true;
  const proto = DataContext.prototype as unknown as ContextInternals;
  const { resolveSignalValue, evaluateFunctionReactive } = proto;
  const { set } = DataContext.prototype;
  if (typeof resolveSignalValue !== 'function' || typeof evaluateFunctionReactive !== 'function') return;

  proto.resolveSignalValue = function (this: Context, value, depth, keepPending) {
    if (value === null || typeof value !== 'object' || !activeHold(this)) return resolveSignalValue.call(this, value, depth, keepPending);
    if (this.isDataBindingObject(value)) {
      const { '@path': at, path } = value as { '@path'?: string; path?: string };
      const read = this.resolvePath((at ?? path) as string);
      for (const site of open) site.paths.add(read);
    }
    if (!this.isFunctionCallObject(value)) return resolveSignalValue.call(this, value, depth, keepPending);
    open.push({ paths: new Set(), seq: ++siteCount });
    holding++;
    try {
      return resolveSignalValue.call(this, value, depth, keepPending);
    } finally {
      holding--;
      open.pop();
    }
  };

  proto.evaluateFunctionReactive = function (this: Context, name, args, invoker, abort, keepPending) {
    if (!abort || !activeHold(this)) return evaluateFunctionReactive.call(this, name, args, invoker, abort, keepPending);
    const passive = !this.isActionExecution && !this.isAgentCaller;
    let site = sites.get(this);
    if (!site) {
      site = (passive && open.at(-1)) || { paths: new Set(), seq: 0 };
      sites.set(this, site);
    }
    evaluations.set(abort, { site, context: this as unknown as DataContext, signal: abort, name });
    if (passive) holding++;
    try {
      return evaluateFunctionReactive.call(this, name, args, invoker, abort, keepPending);
    } finally {
      if (passive) holding--;
    }
  };

  // Only what the user does in a control sets data through a context; the agent's updates go to the data model.
  DataContext.prototype.set = function (path, value) {
    const hold = activeHold(this);
    if (!hold) return set.call(this, path, value);
    const at = this.resolvePath(path);
    const before = JSON.stringify(this.dataModel.get(at));
    set.call(this, path, value);
    if (JSON.stringify(this.dataModel.get(at)) !== before) hold.edited(at);
  };
}

const NEEDS_ACTIVATION = Symbol('void-a2ui-needs-activation');

/**
 * Lets a binding hold a call of an agent function that needs a user's action: the library refuses it there at once, and
 * so could never show its answer. `LookupHold` sends it only when the user acts. The declaration stays as it is for
 * everything else (capabilities, actions). `catalog` has to be a copy of the app's own.
 */
export function holdActivatedFunctions(catalog: Catalog<ComponentApi>): void {
  const functions = catalog.functions as unknown as Map<string, FunctionImplementation>;
  for (const [name, fn] of [...functions]) {
    if (!fn.requiresUserActivation || (typeof fn.execute === 'function' && !isAgentFunction(fn))) continue;
    functions.set(name, Object.create(fn, {
      requiresUserActivation: { enumerable: true, get: () => holding === 0 },
      [NEEDS_ACTIVATION]: { value: true },
    }) as FunctionImplementation);
  }
}

/** The lookups of one surface, whichever elements draw it. */
export class LookupHold {
  private readonly owners = new Set<LookupOwner>();
  private readonly lookups = new Set<Lookup>();
  private readonly answers = new Map<string, Signal<unknown>>();
  private readonly inFlight = new Map<string, Promise<Signal<unknown>>>();
  private grants: Grant[] = [];
  /** `live`: the paths edited since the last send, with the value the user gave them. */
  private readonly edits = new Map<string, string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly send: Surface['callAgentFunction'];

  static for(surface: Surface): LookupHold {
    install();
    let hold = holds.get(surface);
    if (!hold) holds.set(surface, (hold = new LookupHold(surface)));
    return hold;
  }

  private constructor(private readonly surface: Surface) {
    this.send = surface.callAgentFunction.bind(surface);
    surface.callAgentFunction = (call, options) => (this.active ? this.receive(call, options) : this.send(call, options));
    // An act is about the data of that moment.
    surface.dataModel.subscribe('/', () => {
      this.grants = [];
    });
  }

  get active(): boolean {
    return this.owners.size > 0;
  }

  /** With several elements on one surface, the most careful setting counts. */
  private get mode(): A2uiAgentCalls {
    const modes = [...this.owners].map((owner) => owner.agentCalls);
    if (modes.includes('off')) return 'off';
    return modes.every((mode) => mode === 'live') ? 'live' : 'action';
  }

  join(owner: LookupOwner): void {
    this.owners.add(owner);
  }

  leave(owner: LookupOwner): void {
    this.owners.delete(owner);
    this.modeChanged();
  }

  /** Nothing is sent for what was typed before. */
  modeChanged(): void {
    clearTimeout(this.timer);
    this.edits.clear();
    this.grants = this.mode === 'off' ? [] : this.grants.filter((grant) => !grant.live);
    this.changed();
  }

  /** The lookups that wait for the user, those that failed included; none while they are off. */
  get waiting(): Lookup[] {
    return this.mode === 'off' ? [] : [...this.lookups].filter(({ state }) => state === 'waiting' || state === 'failed');
  }

  get failed(): Lookup[] {
    return [...this.lookups].filter((lookup) => lookup.state === 'failed');
  }

  /** The user pressed Enter in the field bound to `path`: the lookups that read it, and which of them were sent. */
  enter(path: string): { functionName: string; sent: boolean }[] {
    const matches: Matcher = ({ site }) => [...site.paths].some((read) => pathsOverlap(read, path));
    const sent = new Set(this.act(matches));
    return [...this.lookups].filter(matches).map((lookup) => ({ functionName: lookup.name, sent: sent.has(lookup) }));
  }

  /** Send every lookup that waits; returns how many. */
  sendAll(): number {
    return this.act(() => true).length;
  }

  /** The user changed the data at `path`. */
  edited(path: string): void {
    if (this.mode !== 'live') return;
    this.edits.set(path, JSON.stringify(this.surface.dataModel.get(path)) ?? '');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      // Not what the agent has written over the user's text since.
      const paths = [...this.edits]
        .filter(([at, value]) => (JSON.stringify(this.surface.dataModel.get(at)) ?? '') === value)
        .map(([at]) => at);
      this.edits.clear();
      if (paths.length > 0) this.act(({ site }) => [...site.paths].some((read) => paths.some((at) => pathsOverlap(read, at))), true);
    }, LIVE_PAUSE);
  }

  private act(matches: Matcher, live = false): Lookup[] {
    if (this.mode === 'off') return [];
    if (!live && this.failed.some(matches)) for (const owner of [...this.owners]) owner.reevaluate();
    this.grants.push({ matches, seq: siteCount, live });
    const ready = [...this.lookups].filter((l) => l.state === 'waiting' && matches(l) && this.allowed(l, live));
    for (const lookup of ready) this.release(lookup);
    return ready;
  }

  /** A function declared with `requiresUserActivation` needs an act of the user, which typing is not. */
  private allowed({ call, name }: Lookup, live: boolean): boolean {
    const catalog = this.surface.availableCatalogs.get(call.catalogId as string);
    const fn = catalog?.functions?.get(name) as { [NEEDS_ACTIVATION]?: boolean } | undefined;
    if (!fn?.[NEEDS_ACTIVATION]) return true;
    return !live && (typeof navigator === 'undefined' || (navigator.userActivation?.isActive ?? true));
  }

  private receive(call: AgentCall, options: CallOptions): Promise<unknown> {
    const evaluation = options?.abortSignal && evaluations.get(options.abortSignal);
    const key = JSON.stringify(canonical([call.catalogId, call['@call'], call.args ?? {}]));
    if (options?.bypassCache) return this.fromAction(call, options, key, evaluation);
    const answer = this.answers.get(key);
    if (!evaluation || evaluation.site.seq === 0) {
      // Evaluated once and for nobody to see change: never a reason to send.
      return answer ? Promise.resolve(peekValue(answer)) : new Promise(() => {});
    }
    if (evaluation.signal.aborted) return Promise.resolve(undefined);

    return new Promise((resolve) => {
      const lookup: Lookup = { ...evaluation, key, call, state: 'waiting', settle: resolve };
      this.lookups.add(lookup);
      evaluation.signal.addEventListener('abort', () => {
        this.lookups.delete(lookup);
        this.changed();
      }, { once: true });
      if (answer) {
        lookup.state = 'answered';
        resolve(answer);
      } else if (this.inFlight.has(key)) {
        this.release(lookup);
      } else if (this.mode !== 'off') {
        const { site } = lookup;
        const granted = this.grants.some((g) => site.seq <= g.seq && g.matches(lookup) && this.allowed(lookup, g.live));
        if (granted) this.release(lookup);
      }
      this.changed();
    });
  }

  /**
   * A call the user's action makes itself. It is an act for the lookups of the same function, and one of them that makes
   * the very same call shares the answer. In a `List`, a button does not act for the other rows.
   */
  private fromAction(call: AgentCall, options: CallOptions, key: string, evaluation: Evaluation | undefined): Promise<unknown> {
    const name = call['@call'];
    const at = evaluation?.context.path ?? '/';
    const matches: Matcher = (other) => other.name === name && pathsOverlap(other.context.path, at);
    this.act(matches);
    const shared = this.mode !== 'off' && [...this.lookups].some((lookup) => lookup.key === key && matches(lookup));
    return shared ? this.request(key, call) : this.send(call, options);
  }

  private release(lookup: Lookup): void {
    lookup.state = 'sent';
    const answer = this.request(lookup.key, lookup.call);
    lookup.settle(answer);
    answer.then(
      () => (lookup.state = 'answered'),
      () => (lookup.state = 'failed'),
    ).then(() => {
      if (this.lookups.has(lookup)) this.changed();
    });
    this.changed();
  }

  /** One call to the agent at a time for the same arguments. */
  private request(key: string, call: AgentCall): Promise<Signal<unknown>> {
    const pending = this.inFlight.get(key);
    if (pending) return pending;
    const answer = this.send(call, { bypassCache: true }).then((value) => {
      const known = this.answers.get(key) ?? signal<unknown>(undefined);
      setValue(known, value);
      this.answers.delete(key);
      this.answers.set(key, known);
      if (this.answers.size > MAX_ANSWERS) this.answers.delete(this.answers.keys().next().value as string);
      return known;
    }).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, answer);
    return answer;
  }

  private changed(): void {
    for (const owner of this.owners) owner.lookupsChanged();
  }
}
