import type { LitElement, ReactiveController } from 'lit';
import { PROJECTION_KEY, projectionApi, type ProjectionApi } from './projection-api.js';

export { PROJECTION_KEY };

/**
 * Where a projection region puts its nodes.
 *
 * - `'before'`: stay a direct child of the host, before the Lit-rendered content.
 * - `'after'`: stay a direct child of the host, after the Lit-rendered content.
 * - a function: return a container element that the host's own template
 *   renders (looked up after each render, e.g. `() => this.querySelector(':scope > .x-body')`).
 */
export type ProjectionTarget = 'before' | 'after' | (() => Element | null | undefined);

/** What a region's `accepts` is told about the node being routed. */
export interface ProjectionContext {
  /**
   * True until the first consumer element has been projected since the controller
   * (re)initialised. Covers both children present at connect and children the
   * parser appends after an early upgrade.
   */
  initial: boolean;
  /**
   * Where the consumer put the node: `'before'` if it sits on the host ahead of the
   * Lit-rendered content (e.g. `host.prepend(x)`, or a framework inserting next to
   * a trigger), `'after'` if it was appended, `'insert'` if it was inserted next to
   * a node that had already been projected into a container.
   */
  zone: 'before' | 'after' | 'insert';
}

/** A named destination for consumer children: the light-DOM equivalent of a named slot. */
export interface ProjectionRegion {
  /** Region name, used with {@link ProjectionController.nodes}. */
  name: string;
  /** Where the region's nodes live. */
  target: ProjectionTarget;
  /**
   * Whether a consumer node belongs to this region. Regions are tried in order and
   * the first one that accepts a node wins; a region without `accepts` takes
   * everything that reaches it. A node no region accepts stays where the consumer
   * put it, after the Lit-rendered content.
   */
  accepts?: (node: Node, context: ProjectionContext) => boolean;
  /**
   * Development-only hint: if, after projection, this region holds no element while
   * another region does, warn once per host with the message this returns (return
   * null to stay quiet). Silent in production builds (when Lit's development build
   * is not in use).
   */
  required?: () => string | null;
  /**
   * Gives each node of a container region a wrapper element of its own (for
   * example an `<li>` per item of a list): called once per node, the wrapper is
   * kept for that node while it stays in the region and removed once it leaves.
   * Wrappers belong to the component (it may set attributes on them) and are
   * parked and restored with the container. Only for function targets.
   */
  wrap?: (node: Node) => Element;
  /**
   * The container is itself a scroll viewport (a scroll area): its offsets are
   * read when it is parked, even if no scroll event has reported them yet (a
   * `scrollTop` set in code just before a morph). Other scrolled elements are
   * found through scroll events, which costs nothing at park time.
   */
  scrolls?: boolean;
  /**
   * The container holds the nodes only for a time (an image's header while the
   * lightbox shows that image) and may belong to another host: `target` returns
   * null otherwise, and the nodes stay on the host where the consumer put them.
   * They go back to that place, between the same siblings, when the component
   * calls {@link ProjectionController.giveBack} and for a morph. While another
   * host's container holds them, its component sets `data-void-lent` on it.
   */
  keepsPlace?: boolean;
}

export interface ProjectionOptions {
  /** Destinations for consumer children. Empty (the default) for components that only render chrome. */
  regions?: ProjectionRegion[];
  /**
   * Where the rendered chrome sits among consumer nodes that no region takes:
   * `'start'` (before them) or `'end'` (after them, where Lit puts a plain
   * render). Defaults to `'start'` with regions and `'end'` without.
   */
  placement?: 'start' | 'end';
  /**
   * With `placement: 'start'` and no regions: the tag of a consumer child the chrome goes behind, for a part that
   * comes first in reading and Tab order (`void-combobox-start`). Only the chrome moves, never the part.
   */
  behind?: string;
  /**
   * Called when the set or order of consumer nodes in any region changes after the
   * first render (children added, removed or reordered by the consumer), and after
   * the controller re-projected following recovery or `unproject()` (see the class
   * docs). Not called for the initial projection. Typical use: `() => this.requestUpdate()`.
   */
  onChange?: () => void;
}

const api: ProjectionApi = {
  create: host => void new ProjectionController(host),
  strip: host => stripSerializedChrome(host),
  isFocusParked: host => isFocusParked(host),
  parkFocus: el => keepFocus(el, []),
  restoreParkedFocus: doc => restoreParkedFocus(doc),
};

/**
 * @internal Makes projection available to `VoidElement` (see projection-api.ts). Every `ProjectionController`
 * does it when it is built; a component that renders without a controller of its own calls it at the top level
 * of its module, so that the default controller exists for it.
 */
export function useProjection(): void {
  projectionApi.current = api;
}

/** Comment data of the markers that bound Lit's part. Also used to recognise stale markers in clones. */
const START_DATA = 'void-projection';
const END_DATA = '/void-projection';
/** Set on each region container, with the region name, so a clone of a rendered host can find them. */
const CONTAINER_ATTR = 'data-void-projection';
/** Set by a component on a container that holds another host's nodes: they are never taken for its own. */
const LENT_ATTR = 'data-void-lent';
/** Set on each top-level element Lit renders, so stale chrome can be recognised after a clone or morph. */
const CHROME_ATTR = 'data-void-chrome';
/** Set on each per-node wrapper of a `wrap` region. */
const WRAP_ATTR = 'data-void-wrap';
/**
 * Comment data of the anchor that ends each wrapper. Frameworks find where to
 * insert from `previousItem.nextSibling` (Solid, Vue); inside a wrapper that is
 * this anchor, and an insert before it means "right after that item".
 */
const WRAP_END_DATA = 'void-item';
/**
 * Comment data (with the node's name after it) of the stand-in left where the consumer wrote a node that a
 * region with `accepts` took away from its siblings. A framework that clears a conditional removes whatever is
 * between two markers of its own (Lit, Vue); the node is no longer there, the stand-in is, and the node
 * follows it.
 */
const STAND_IN_DATA = 'void-moved ';

type ProjectionHost = LitElement & { [PROJECTION_KEY]?: ProjectionController };
type MovableParent = Node & { moveBefore?: (node: Node, child: Node | null) => void };

/**
 * One hidden holder per document for chrome parked during a morph, kept on the
 * document (not in module scope) and removed again once it is empty.
 */
const PARK_KEY = Symbol.for('@voidable/ui:projection-park');
type ParkDocument = Document & { [PARK_KEY]?: HTMLElement };

function sharedPark(doc: Document): HTMLElement {
  const d = doc as ParkDocument;
  let park = d[PARK_KEY];
  if (!park || park.parentNode !== doc.documentElement) {
    park = doc.createElement('void-projection-park');
    park.hidden = true;
    doc.documentElement.appendChild(park);
    d[PARK_KEY] = park;
  }
  return park;
}

function releasePark(park: Element): void {
  if (park.firstChild) return;
  const doc = park.ownerDocument as ParkDocument;
  if (doc[PARK_KEY] === park) delete doc[PARK_KEY];
  park.remove();
}

/** What unproject() took out of the host. */
interface Parked {
  nodes: Node[];
  /** The shared park element, or null when the nodes wait in a fragment. */
  park: Element | null;
  fragment: DocumentFragment | null;
  /** The consumer node that followed the chrome, to put it back in the same place. */
  anchor: Node | null;
  /** Scroll offsets of scrolled chrome elements, put back after the nodes return. */
  scroll: Array<[Element, number, number]>;
}

/**
 * The real parent of a node. A projected node answers `parentNode` with its host (see `_project`), so this
 * file never reads that property on a node that may be the consumer's.
 */
const parentOf = (n: Node | null | undefined): ParentNode | null => (n ? Reflect.get(Node.prototype, 'parentNode', n) : null);

const isElement = (n: Node): n is Element => n.nodeType === Node.ELEMENT_NODE;
const isComment = (n: Node): n is Comment => n.nodeType === Node.COMMENT_NODE;
const isStaleLooking = (n: Node): boolean =>
  (isComment(n) && (n.data === START_DATA || n.data === END_DATA)) ||
  (isElement(n) && n.hasAttribute(CHROME_ATTR));
const isAnchor = (n: Node): boolean =>
  isComment(n) || (n.nodeType === Node.TEXT_NODE && !(n.textContent ?? '').trim());
const isWrapEnd = (n: Node): n is Comment => isComment(n) && n.data === WRAP_END_DATA;
const isStandIn = (n: Node): n is Comment => isComment(n) && n.data.startsWith(STAND_IN_DATA);

/** What each stand-in stands for. A copy of one (a clone, `innerHTML`) is not in here. */
const movedNode = new WeakMap<Node, Node>();

/**
 * Puts the nodes that are back on `host` where their stand-ins are, and removes the stand-ins. A copied stand-in
 * takes the first element of the name it carries. One whose node is still in a container is left alone.
 */
function takeBack(host: Element): void {
  const taken = new Set<Node>();
  for (const mark of Array.from(host.childNodes)) {
    if (!isStandIn(mark)) continue;
    const known = movedNode.get(mark);
    if (known && parentOf(known) && parentOf(known) !== host) continue;
    const name = mark.data.slice(STAND_IN_DATA.length);
    const node = known ?? Array.from(host.children).find(el => el.localName === name && !taken.has(el));
    if (node && parentOf(node) === host) {
      moveNode(host, node, mark);
      taken.add(node);
    }
    Node.prototype.removeChild.call(host, mark);
  }
}

/**
 * Focus (and the focused field's value, selection and scroll) kept across a
 * morph where `Element.moveBefore` is missing (Safari) or still blurs (Firefox,
 * for a textarea): parking moves the focused element out of the document,
 * which blurs it, and blur handlers may change its value. The first host to park it records it on the document;
 * each host that re-projects tries to put it back, and the one that makes it
 * connected again succeeds. Dropped at the end of the task.
 */
const FOCUS_KEY = Symbol.for('@voidable/ui:projection-focus');
interface KeptFocus {
  el: HTMLElement;
  value: string | null;
  range: [number, number, 'forward' | 'backward' | 'none'] | null;
  scroll: [number, number];
  /** The element's ancestors when it was recorded (it may be out of the document while held). */
  within: Set<Element>;
  /**
   * Focused again. The record stays for a few frames anyway: a later host in
   * the same morph may move the element again (into a popover that is not
   * shown yet) and has to be able to put focus back once more.
   */
  restored?: boolean;
}
type FocusDocument = Document & { [FOCUS_KEY]?: KeptFocus };

function keepFocus(host: Element, containers: Element[]): void {
  const doc = host.ownerDocument as FocusDocument;
  const active = doc.activeElement as HTMLElement | null;
  if ((doc[FOCUS_KEY] && !doc[FOCUS_KEY].restored) || !active || active === doc.body || ![host, ...containers].some(el => el.contains(active))) return;
  const field = active as Partial<HTMLInputElement>;
  let range: KeptFocus['range'] = null;
  try {
    if (typeof field.selectionStart === 'number' && typeof field.selectionEnd === 'number') {
      range = [field.selectionStart, field.selectionEnd, field.selectionDirection ?? 'none'];
    }
  } catch {
    range = null;
  }
  const value = typeof field.value === 'string' ? field.value : null;
  const within = new Set<Element>();
  for (let p = active.parentElement; p; p = p.parentElement) within.add(p);
  const kept: KeptFocus = { el: active, value, range, scroll: [active.scrollTop, active.scrollLeft], within };
  doc[FOCUS_KEY] = kept;
  // Kept for a few frames, not only to the end of the task: a host may
  // re-project in a later task (an update scheduled behind other work), and an
  // open popover takes focus back only once its overlay shows it again.
  setTimeout(() => {
    if (doc[FOCUS_KEY] === kept) delete doc[FOCUS_KEY];
  }, 100);
}

/**
 * @internal True while a morph holds the focus of
 * an element inside `host` (from just before it is moved out until it is
 * focused again). Blur and focus handlers use it to ignore the blur and focus
 * events that moving the element causes, so the morph does not commit, close
 * or reset anything the user is doing.
 */
export function isFocusParked(host: Element): boolean {
  const kept = (host.ownerDocument as FocusDocument)[FOCUS_KEY];
  return !!kept && !kept.restored && (kept.within.has(host) || host.contains(kept.el));
}

/**
 * @internal Puts back focus a morph is still holding (see keepFocus), for a
 * surface that could not take it when its host re-projected: an open
 * popover that leaving the document closed takes focus only once its
 * overlay shows it again (WebKit, and anywhere without Element.moveBefore).
 */
export function restoreParkedFocus(doc: Document): boolean {
  restoreKeptFocus(doc);
  // Focused, or still on its way: the host that shows it has not re-projected yet.
  return !!(doc as FocusDocument)[FOCUS_KEY]?.el.isConnected;
}

function restoreKeptFocus(doc: Document): void {
  const kept = (doc as FocusDocument)[FOCUS_KEY];
  if (!kept || !kept.el.isConnected) return;
  const { el } = kept;
  // The user (or the page) has moved focus somewhere else meanwhile: leave it there.
  const current = doc.activeElement;
  if (current && current !== doc.body && current !== el && !kept.within.has(current as Element)) {
    delete (doc as FocusDocument)[FOCUS_KEY];
    return;
  }
  if (doc.activeElement === el && kept.restored) return;
  if (doc.activeElement !== el) {
    kept.restored = false;
    el.focus({ preventScroll: true });
  }
  if (doc.activeElement !== el) return;
  kept.restored = true;
  const field = el as Partial<HTMLInputElement>;
  // A blur handler that ran while the field was out of the document may have rewritten it.
  if (kept.value !== null && field.value !== kept.value) field.value = kept.value;
  if (kept.range) {
    try {
      field.setSelectionRange?.(kept.range[0], kept.range[1], kept.range[2]);
    } catch {
      // Input types without selection support.
    }
  }
  if (el.scrollTop !== kept.scroll[0]) el.scrollTop = kept.scroll[0];
  if (el.scrollLeft !== kept.scroll[1]) el.scrollLeft = kept.scroll[1];
}

/**
 * Moves `node` into `parent` before `ref`, preserving focus and other element
 * state where the platform allows: `Element.moveBefore` (Chromium 133+) moves a
 * connected node without removing it from the document; elsewhere the node is
 * re-inserted and the focused element (and its text selection) is restored.
 * Bypasses VoidElement's own `insertBefore` and `moveBefore` overrides.
 */
function moveNode(parent: Node, node: Node, ref: Node | null): void {
  if (parentOf(node) === parent && node.nextSibling === ref && node !== ref) return;
  const move = (Element.prototype as unknown as MovableParent).moveBefore;
  if (typeof move === 'function' && node.isConnected && parent.isConnected && !isSelectPart(parent, node)) {
    try {
      move.call(parent, node, ref);
      repaintMediaControls(node);
      return;
    } catch {
      // Different roots, or a node type moveBefore does not take: insert instead.
    }
  }
  const restore = captureFocus(node);
  Node.prototype.insertBefore.call(parent, node, ref);
  restore?.();
}

/**
 * Chromium paints no native control bar on an `<audio controls>` or `<video controls>` moved with `moveBefore` (the
 * element itself or an ancestor), not even on hover, until `controls` is set again; it plays on, but cannot be started
 * with the pointer. Setting it off and on in the same task draws the bar again and changes nothing else: no frame, focus
 * fix-up or media state sees the gap.
 */
function repaintMediaControls(node: Node): void {
  if (!isElement(node)) return;
  const media = node.matches('audio[controls], video[controls]') ? [node] : node.querySelectorAll('audio[controls], video[controls]');
  for (const el of media as Iterable<HTMLMediaElement>) {
    el.controls = false;
    el.controls = true;
  }
}

/**
 * Options carry no focus or element state worth preserving, and moving them with
 * `moveBefore` into or out of a `<select>` crashed the Chromium 155 renderer in
 * testing; use a plain insert for them.
 */
function isSelectPart(parent: Node, node: Node): boolean {
  const name = (n: Node) => (isElement(n) ? n.localName : '');
  return ['select', 'optgroup', 'datalist'].includes(name(parent)) || ['option', 'optgroup'].includes(name(node));
}

/** If the focused element is inside `node`, returns a function that refocuses it after a move. */
function captureFocus(node: Node): (() => void) | null {
  const doc = node.ownerDocument;
  const active = doc?.activeElement as HTMLElement | null | undefined;
  if (!doc || !active || active === doc.body || !node.contains(active)) return null;
  const field = active as Partial<HTMLInputElement>;
  let range: [number, number, 'forward' | 'backward' | 'none'] | null = null;
  try {
    if (typeof field.selectionStart === 'number' && typeof field.selectionEnd === 'number') {
      range = [field.selectionStart, field.selectionEnd, field.selectionDirection ?? 'none'];
    }
  } catch {
    range = null;
  }
  return () => {
    if (!active.isConnected || doc.activeElement === active) return;
    active.focus({ preventScroll: true });
    if (range) {
      try {
        field.setSelectionRange?.(range[0], range[1], range[2]);
      } catch {
        // Input types without selection support.
      }
    }
  };
}

/**
 * @internal True when `host` carries serialised chrome of its own among its
 * direct children: the markers, or a top-level element marked as chrome. That
 * happens only to a copy of a rendered host (`cloneNode(true)`, an `outerHTML`
 * round trip) and never to server markup. Reads the direct children only.
 */
export function hasSerializedChrome(host: Element): boolean {
  for (let n = host.firstChild; n; n = n.nextSibling) if (isStaleLooking(n)) return true;
  return false;
}

/**
 * @internal Puts a copy of a rendered host that no controller manages (a
 * detached clone, which a morpher may hand over as the "incoming" element:
 * LiveView patches a clone of a locked element and later morphs the live
 * element to it) back into the shape of its server markup: the contents of its
 * region containers and per-node wrappers are lifted onto the host in place,
 * and the markers, everything between them and every element marked as chrome
 * are removed. Containers of nested components are left to those components.
 * Returns true when `host` is such a copy (now or on an earlier call), false
 * for an element without serialised chrome, which is left alone.
 */
export function stripSerializedChrome(host: Element): boolean {
  const marked = host as Element & { [COPY_KEY]?: true };
  if (!hasSerializedChrome(host)) return !!marked[COPY_KEY];
  marked[COPY_KEY] = true;
  const kids = Array.from(host.childNodes);
  const startIdx = kids.findIndex(n => isComment(n) && n.data === START_DATA);
  const endIdx = kids.findIndex((n, i) => i > startIdx && isComment(n) && n.data === END_DATA);
  const stale = kids.filter((n, i) =>
    isStaleLooking(n) || (startIdx >= 0 && endIdx > startIdx && i > startIdx && i < endIdx)
  );
  for (const node of stale) {
    if (!isElement(node)) continue;
    const isContainer = (el: Element) => el.hasAttribute(CONTAINER_ATTR) && !el.hasAttribute(LENT_ATTR);
    const found = [node, ...Array.from(node.querySelectorAll(`[${CONTAINER_ATTR}]`))].filter(isContainer);
    for (const container of found) {
      // Containers of a component nested in the chrome, or inside one already lifted, stay.
      let own = true;
      for (let p = container.parentElement; p && p !== host; p = p.parentElement) {
        if (p !== container && (isContainer(p) || p.localName.includes('-'))) own = false;
      }
      if (!own) continue;
      for (const child of Array.from(container.childNodes)) {
        const wrapped = isElement(child) && child.hasAttribute(WRAP_ATTR);
        for (const n of wrapped ? Array.from(child.childNodes) : [child]) {
          if (!isWrapEnd(n)) Node.prototype.insertBefore.call(host, n, node);
        }
      }
    }
  }
  for (const node of stale) if (node.parentNode === host) Node.prototype.removeChild.call(host, node);
  takeBack(host);
  return true;
}

/** Set on an element stripSerializedChrome() found to be a copy of a rendered host. */
const COPY_KEY = Symbol.for('@voidable/ui:serialized-copy');

/**
 * @internal Experimental: the API may change before it is made public.
 *
 * Light-DOM content projection for {@link VoidElement} components.
 *
 * Every VoidElement that renders gets one with no regions from the base class:
 * its chrome is confined between the markers (placed after the consumer content),
 * tracked, parked around morphs, recovered and cleaned up in clones as described
 * below, and consumer children simply stay on the host. Components that also host
 * consumer children in rendered containers (text, elements, framework-managed
 * nodes) declare their own, with regions, instead of snapshotting `childNodes` in
 * `connectedCallback`; it replaces the default one. Construct it in a field
 * initializer so it exists before the first connect:
 *
 * ```ts
 * protected readonly _projection = new ProjectionController(this, {
 *   regions: [{ name: 'body', target: () => this.querySelector(':scope .x-body') }],
 * });
 * ```
 *
 * ## Contract between Lit and consumer nodes
 *
 * Lit and the consumer share the host element, so the two must never own the same
 * positions:
 *
 * 1. On connect the controller inserts two comment markers into the host and points
 *    the host's `renderOptions.renderBefore` at the second one. Lit's root part
 *    therefore lives strictly between the markers; nothing Lit does (including
 *    clearing its part when the top-level template changes) can touch a node before
 *    the first marker or after the second. Consumer nodes only ever live outside the
 *    markers or inside region containers.
 * 2. A region container must be a static element of the host's template: rendered
 *    on every render path (never behind a condition or `nothing`) and with no Lit
 *    child bindings inside it. Lit never adds, removes or reorders children of an
 *    element that has no child parts, so consumer nodes moved inside are safe.
 *    Hide closed overlays with `hidden` / an attribute instead of not rendering.
 * 3. Consumer nodes are moved exactly once, never cloned, so identity, listeners
 *    and framework references survive (moves use `moveBefore` where available, so
 *    focus survives too). Nodes the consumer adds later land outside the markers and
 *    are routed by a MutationObserver, keeping their position relative to the
 *    region's other nodes; removals and reorders inside containers are observed
 *    too. This also covers elements upgraded before the parser appended their
 *    children. A node that a region with `accepts` takes away from its siblings
 *    leaves a comment in its place (the stand-in): it goes when the comment goes,
 *    which is all a framework does that clears the range between two markers (a
 *    conditional in a Lit template), and goes back there for a morph.
 * 4. Disconnecting stops observing; nothing is torn down or rebuilt, so moving the
 *    element in the DOM or reconnecting it never duplicates wrappers.
 * 5. `VoidElement` redirects `insertBefore` / `removeChild` / `replaceChild` calls
 *    on the host whose reference node has been projected into a container, and
 *    makes the `textContent` setter and `replaceChildren` replace only consumer
 *    content, so frameworks that keep treating the host as the parent of their
 *    children (React, Solid, Vue) keep working. For the same reason a projected
 *    node answers `parentNode` with the host.
 * 6. Morphing: {@link unproject} (behind `VoidElement.voidBeforeMorph()`, the
 *    supported pre-morph hook for adapters) puts the host back into its
 *    server-markup shape so a DOM morph never sees chrome. The chrome is parked (in
 *    one shared hidden holder per document while `moveBefore` exists) and put back
 *    afterwards with its scroll offsets, so nothing is rebuilt.
 * 7. Recovery, for morphs that skip that hook: if a marker or a top-level chrome
 *    element leaves the host (idiomorph, `host.innerHTML = …`, `innerText`), the
 *    controller discards what is left of the old chrome, inserts fresh markers (Lit
 *    keys its root part on the `renderBefore` node, so this yields a clean part), and
 *    re-renders, projecting the host's current children as if they were initial
 *    content. Chrome elements are tracked by identity, so one a morph recycled as
 *    consumer content (stripping its class) is replaced by a plain copy without
 *    Lit's event listeners. A host created by `cloneNode(true)` or an `outerHTML`
 *    round-trip of a rendered host is cleaned up the same way on first connect:
 *    container contents are lifted back onto the host and the stale chrome dropped.
 *
 * Consequences for consumers: after projection, `host.children` lists the rendered
 * chrome rather than the consumer's children. `child.parentNode` is still the host
 * (frameworks depend on it), while `child.parentElement` is the container.
 */
export class ProjectionController implements ReactiveController {
  private readonly _host: ProjectionHost;
  private readonly _regions: ProjectionRegion[];
  private readonly _placement: 'start' | 'end';
  private readonly _behind: string | undefined;
  private readonly _onChange?: () => void;
  private _start: Comment | null = null;
  private _end: Comment | null = null;
  private _observer: MutationObserver | null = null;
  private _observedContainers = new Set<Node>();
  private _placed = new WeakMap<Node, ProjectionRegion>();
  /** Top-level elements of the current render, in order. */
  private _chromeTop: Element[] = [];
  /** Every element Lit rendered for this host (outside container contents), by identity. */
  private _chromeAll = new WeakSet<Element>();
  /** Region containers, by identity. */
  private _containers = new WeakSet<Element>();
  /** Per-node wrappers of `wrap` regions: node -> wrapper, and the set of wrappers. */
  private _wrapperOf = new WeakMap<Node, Element>();
  private _wrappers = new WeakSet<Element>();
  /** Top-level text/comment nodes Lit rendered, with their data at render time. */
  private _litText = new WeakMap<Node, string>();
  private _signature: Node[] = [];
  private _rendered = false;
  private _recovered = false;
  private _initialPass = false;
  private _sawElement = false;
  /**
   * Set by unproject(): the markers and chrome are parked here until re-projection,
   * in a hidden holder outside the morph target when `moveBefore` can keep them
   * connected (so focus inside the chrome survives), else in a fragment.
   */
  private _parked: Parked | null = null;
  private _warned = false;

  constructor(host: LitElement, options: ProjectionOptions = {}) {
    useProjection();
    this._host = host as ProjectionHost;
    this._regions = options.regions ?? [];
    this._placement = options.placement ?? (this._regions.length ? 'start' : 'end');
    this._behind = options.behind;
    this._onChange = options.onChange;
    // VoidElement gives every rendering component without a controller of its
    // own a region-less one on first connect; a component's own (with regions)
    // is created in a field initializer, before anything was connected or
    // rendered. Replacing a previous one is kept for controllers created later.
    const previous = this._host[PROJECTION_KEY];
    if (previous && previous !== this) host.removeController(previous);
    this._host[PROJECTION_KEY] = this;
    host.addController(this);
  }

  hostConnected(): void {
    const host = this._host;
    if (this._parked) {
      this._restore();
    } else if (!this._start) {
      this._init(false);
    } else if (this._needsInit()) {
      this._init(true);
      host.requestUpdate();
    }
    this._observer ??= new MutationObserver(() => this._onMutation());
    this._observer.observe(host, { childList: true });
    this._observedContainers.clear();
    this._observeMarker();
    host.addEventListener('scroll', this._onScroll, { capture: true, passive: true });
    if (this._rendered) this._reconcile(true);
  }

  /**
   * Watches the start marker's data. Solid updates a text-only child with
   * `parent.firstChild.data = text`; on a host whose chrome comes first that
   * first child is this marker, so the text lands here (see _redirectMarkerText).
   */
  private _observeMarker(): void {
    const start = this._start;
    if (!this._observer || !start || !this._host.isConnected || this._observedContainers.has(start)) return;
    this._observedContainers.add(start);
    this._observer.observe(start, { characterData: true });
  }

  /**
   * Text written into a marker was meant for the host's first consumer text:
   * put the marker back and give the text to that node (creating one, routed
   * like any new child, if there is none).
   */
  private _redirectMarkerText(): void {
    for (const [marker, data] of [[this._start, START_DATA], [this._end, END_DATA]] as const) {
      if (!marker || marker.data === data) continue;
      const text = marker.data;
      marker.data = data;
      const target = this._regions
        .flatMap(r => this._regionNodes(r))
        .find(n => n.nodeType === Node.TEXT_NODE) as Text | undefined;
      if (target) {
        if (target.data !== text) target.data = text;
      } else if (text) {
        moveNode(this._host, this._host.ownerDocument.createTextNode(text), this._placement === 'end' ? this._start : null);
      }
    }
  }

  /**
   * Elements inside the host that have been scrolled, so their scroll position
   * can be put back after parking (a parked element has no layout box, which
   * resets its scroll offsets). Recorded from scroll events rather than read
   * from every element at park time, which would force layouts mid-morph.
   */
  private _scrolled: Set<Element> | null = null;
  private readonly _onScroll = (e: Event): void => {
    const target = e.target;
    if (target instanceof Element && target !== this._host) (this._scrolled ??= new Set()).add(target);
  };

  hostDisconnected(): void {
    this._host.removeEventListener('scroll', this._onScroll, { capture: true });
    this._observer?.disconnect();
    this._observedContainers.clear();
  }

  hostUpdate(): void {
    if (this._parked) {
      this._restore();
      return;
    }
    if (this._needsInit()) {
      // Markers or chrome vanished since the last render; re-initialise so this
      // render builds a fresh root part instead of patching detached nodes.
      this._init(true);
      return;
    }
    if (this._rendered || !this._start || !this._end) return;
    // Anything inserted between the markers before the first render would end up
    // beside Lit's part; move it out so it is treated as consumer content.
    const stray: Node[] = [];
    for (let n = this._start.nextSibling; n && n !== this._end; n = n.nextSibling) stray.push(n);
    if (this._placement === 'end') {
      // Children the parser appended after an early upgrade come before the
      // chrome, as they would with a plain Lit render.
      for (const n of stray) moveNode(this._host, n, this._start);
      if (this._end.nextSibling) {
        Node.prototype.insertBefore.call(this._host, this._start, null);
        Node.prototype.insertBefore.call(this._host, this._end, null);
      }
      return;
    }
    const ref = this._end.nextSibling;
    for (const n of stray) moveNode(this._host, n, ref);
  }

  hostUpdated(): void {
    const first = !this._rendered;
    this._rendered = true;
    this._markChrome();
    this._initialPass = first;
    this._reconcile(!first || this._recovered);
    this._initialPass = false;
    this._recovered = false;
  }

  /** True between {@link unproject} and re-projection. */
  get parked(): boolean {
    return this._parked !== null;
  }

  /** Consumer nodes currently in the named region, in document order. */
  nodes(name: string): Node[] {
    const region = this._regions.find(r => r.name === name);
    return region ? this._regionNodes(region).filter(n => !isStandIn(n)) : [];
  }

  /** Nodes a region with `accepts` took away from their siblings, and the comment each one left there. */
  private _standIns = new Map<Node, Comment>();

  /** Has `put` insert the stand-in of `node` where the consumer has the node now. */
  private _leaveStandIn(node: Node, put: (standIn: Comment) => void): void {
    let standIn = this._standIns.get(node);
    if (!standIn) {
      standIn = this._host.ownerDocument.createComment(STAND_IN_DATA + node.nodeName.toLowerCase());
      this._standIns.set(node, standIn);
      movedNode.set(standIn, node);
    }
    put(standIn);
  }

  /** Whether `region` takes some nodes only and can take them now: those leave a stand-in. */
  private _separates(region: ProjectionRegion): boolean {
    return !!region.accepts && (typeof region.target !== 'function' || !!region.target());
  }

  /** Removes the nodes whose stand-in was removed, and the stand-ins whose node was. */
  private _syncStandIns(): void {
    for (const [node, standIn] of this._standIns) {
      const parent = parentOf(node);
      const here = parent === this._host || this._containers.has(parent as Element) || this._wrappers.has(parent as Element);
      if (here && this._host.contains(standIn)) continue;
      this._standIns.delete(node);
      if (here) Node.prototype.removeChild.call(parent, node);
      else standIn.remove();
    }
  }

  /** A stand-in that was taken out and is put back (Lit's `cache`) brings its node along. */
  private _bringBack(standIn: Node): void {
    const node = movedNode.get(standIn);
    if (!node || parentOf(node) || this._standIns.has(node)) return;
    const region = this._placed.get(node) ?? this._route(node, 'insert');
    if (!region || !this._separates(region)) return;
    this._standIns.set(node, standIn as Comment);
    this._place(node, region, null);
  }

  private _dropStandIns(): void {
    for (const standIn of this._standIns.values()) standIn.remove();
    this._standIns.clear();
  }

  /** The region a consumer node was projected into, if any. */
  regionOf(node: Node): string | undefined {
    return this._placed.get(node)?.name;
  }

  private _parentProperty: PropertyDescriptor | null = null;

  /**
   * Records that `node` belongs to `region`. A node that a container takes gets a `parentNode` of its own, which
   * is the host for as long as one of this controller's containers holds the node, and the real parent anywhere
   * else. The host is where the consumer put the node, and frameworks compare: Solid 2 removes, reorders or
   * replaces a node only while `node.parentNode` is the element it rendered it into, and otherwise leaves it
   * without a DOM call anything could observe. `parentElement`, `closest()` and selectors see the real tree.
   */
  private _project(node: Node, region: ProjectionRegion): void {
    this._placed.set(node, region);
    if (typeof region.target !== 'function') return;
    Object.defineProperty(node, 'parentNode', (this._parentProperty ??= this._answerWithHost()));
  }

  /** One property for all nodes of this controller: a list may have thousands. */
  private _answerWithHost(): PropertyDescriptor {
    const held = (parent: ParentNode | null) => this._containers.has(parent as Element) || this._wrappers.has(parent as Element);
    const host = this._host;
    return {
      configurable: true,
      get(this: Node) {
        const parent = parentOf(this);
        return held(parent) ? host : parent;
      },
    };
  }

  /** For nodes of `keepsPlace` regions: the host child each one stood before (null: it was the last). */
  private _next = new WeakMap<Node, Node | null>();

  /** Where on the host a node of a `keepsPlace` region belongs: the child to insert it before, or null for the end. */
  private _homeOf(node: Node): Node | null {
    const standIn = this._standIns.get(node);
    if (standIn && parentOf(standIn) === this._host) return standIn;
    let ref = this._next.get(node) ?? null;
    // A sibling that is away too, or was replaced since, stood before the next one.
    for (let i = 0; ref && parentOf(ref) !== this._host; i++) ref = i < 100 ? this._next.get(ref) ?? null : null;
    return ref;
  }

  /**
   * Returns the nodes of every `keepsPlace` region to their place on the host.
   * Call it while `target` still returns the container, or pass the containers
   * that were lost (a recovery rebuilt the host they belong to).
   */
  giveBack(containers?: Element[]): void {
    const host = this._host;
    this._syncStandIns();
    containers ??= this._regions.flatMap(r => (r.keepsPlace && (r.target as () => Element | null | undefined)()) || []);
    for (const container of containers) {
      for (const n of Array.from(container.childNodes)) {
        moveNode(host, n, this._homeOf(n));
        this._standIns.get(n)?.remove();
        this._standIns.delete(n);
      }
    }
    this._signature = [];
    this._observedContainers.clear();
    if (!this._observer || !host.isConnected) return;
    this._observer.disconnect();
    this._observer.observe(host, { childList: true });
    this._observeMarker();
  }

  /** True if `node` is a consumer node that was moved into a region container. */
  isProjected(node: Node): boolean {
    const region = this._placed.get(node);
    if (!region || typeof region.target !== 'function') return false;
    const parent = parentOf(node);
    if (!parent || parent === this._host) return false;
    const container = region.target();
    return parent === container || (this._wrappers.has(parent as Element) && parent.parentNode === container);
  }

  /**
   * `host.insertBefore(element, null)` (or `moveBefore`) on a rendered host:
   * places the element at the end of its region right away, as the next
   * mutation pass would, so a framework that goes on to read `nextSibling` of
   * the items in that region (Solid reorders keyed lists so) sees it where it
   * belongs. Returns false, leaving the append to the caller, for anything
   * else: text, a parked or not yet rendered host, an element that stays on the
   * host with its siblings, a fragment without a node that leaves them. (Lit
   * appends a fragment, and may clear it again in the same task.)
   */
  append(node: Node): boolean {
    if (this._parked || !this._rendered || !this._intact()) return false;
    if (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
      const leaves = (n: Node) => {
        const region = isElement(n) && (this._placed.get(n) ?? this._route(n, 'after'));
        return !!region && this._separates(region);
      };
      const nodes = Array.from(node.childNodes);
      if (!nodes.some(leaves)) return false;
      for (const n of nodes) if (!leaves(n) || !this.append(n)) this._appendBeside(n);
      return true;
    }
    if (!isElement(node)) return false;
    const region = this._placed.get(node) ?? this._route(node, 'after');
    if (!region || !(this._separates(region) || (typeof region.target === 'function' && region.target()))) return false;
    if (region.accepts) this._leaveStandIn(node, standIn => this._appendBeside(standIn));
    const placed = this._place(node, region, null);
    if (region.target === 'after') moveNode(this._host, node, null);
    return placed;
  }

  /** Puts `node` where one written at the end of the host goes. */
  private _appendBeside(node: Node): void {
    const region = this._route(node, 'after');
    if (!region || !this._place(node, region, null)) moveNode(this._host, node, null);
  }

  /** `host.insertBefore(node, ref)` where `ref` has been projected into a container. */
  insertBefore<T extends Node>(node: T, ref: Node): T {
    if (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
      for (const child of Array.from(node.childNodes)) this.insertBefore(child, ref);
      return node;
    }
    if (this.isWrapEnd(ref)) {
      const wrapper = parentOf(ref) as Element;
      const container = parentOf(wrapper);
      const item = Array.from(wrapper.childNodes).find(n => this._wrapperOf.get(n) === wrapper);
      const region = item
        ? this._placed.get(item)
        : this._regions.find(r => r.wrap && typeof r.target === 'function' && r.target() === container);
      if (container && region?.wrap && (!region.accepts || region.accepts(node, { initial: false, zone: 'insert' }))) {
        const own = this._wrapperFor(node, region);
        // After the item the anchor ends, or, for the anchor of a wrapper whose
        // item has moved on, at the position the item had when it was read. A
        // framework that inserts several nodes before the same reference (Solid,
        // `before = prev.nextSibling` for a run of new items) gets them in order:
        // the next one goes after the one inserted last.
        const last = this._anchorAfter.get(ref);
        const at = last && last !== own && last.parentNode === container ? last.nextSibling : item ? wrapper.nextSibling : wrapper;
        if (own !== wrapper) moveNode(container, own, at);
        this._anchorAfter.set(ref, own);
        moveNode(own, node, this._wrapEnd(own));
        this._project(node, region);
        if (isElement(node)) this._sawElement = true;
        this._observeContainer(own);
      } else {
        moveNode(this._host, node, null);
      }
      return node;
    }
    const region = this._route(node, 'insert');
    if (region && region !== this._placed.get(ref) && this._separates(region)) {
      this._leaveStandIn(node, standIn => void this.insertBefore(standIn, ref));
    }
    const home = this._placed.get(ref)?.keepsPlace;
    if (home) this._next.set(node, ref);
    if (region?.wrap && region === this._placed.get(ref)) {
      this._place(node, region, ref);
    } else if (region && region === this._placed.get(ref) && parentOf(ref)) {
      moveNode(parentOf(ref)!, node, ref);
      this._project(node, region);
      if (isElement(node)) this._sawElement = true;
    } else if (!region || !this._place(node, region, null)) {
      moveNode(this._host, node, home ? this._homeOf(node) : null);
    }
    if (isStandIn(node)) this._bringBack(node);
    return node;
  }

  /**
   * Replaces all consumer content (every region, plus anything not yet routed) with
   * `nodes`, leaving the rendered chrome alone. Backs `textContent = …` and
   * `replaceChildren(…)` on the host. Returns false if the projection is not
   * intact, in which case the caller should fall back to the native operation.
   * Callers validate `nodes` first.
   */
  replaceContent(nodes: Node[]): boolean {
    if (!this._intact()) return false;
    const host = this._host;
    this._syncStandIns();
    this._dropStandIns();
    const doomed: Node[] = [];
    for (const region of this._regions) {
      if (typeof region.target === 'function') doomed.push(...this._regionNodes(region));
    }
    let zone: 'before' | 'lit' | 'after' = 'before';
    for (let n = host.firstChild; n; n = n.nextSibling) {
      if (n === this._start) zone = 'lit';
      else if (n === this._end) zone = 'after';
      else if (zone !== 'lit') doomed.push(n);
    }
    for (const n of doomed) {
      if (!nodes.includes(n)) parentOf(n)?.removeChild(n);
    }
    // All consumer content is new: route it as a fresh render would (the first
    // element of an overlay becomes its trigger again).
    this._sawElement = false;
    const ref = this._placement === 'end' ? this._start : null;
    for (const n of nodes) moveNode(host, n, ref);
    if (this._rendered) this._reconcile(true);
    return true;
  }

  /**
   * Returns the host to the shape of its original markup so a DOM morph (Turbo,
   * idiomorph, morphdom/LiveView, Livewire) compares like with like: each region
   * container's consumer nodes are moved back onto the host (before-region nodes,
   * then container contents in document order, then after-region nodes), and the
   * markers and all rendered chrome are taken out of the document. The chrome is
   * parked, not destroyed: on re-projection the same nodes go back, Lit's part stays
   * valid, and no element is rebuilt (the native select, tab list and inputs keep
   * their identity). Component state (properties) is untouched.
   *
   * Re-projection happens on its own once the morph has run: the update requested
   * here and the observer both fire in a microtask, after a synchronous morph. Call
   * {@link reproject} to force it. If the morph left stale chrome behind, the
   * controller falls back to recovery (fresh chrome). Returns false if there was
   * nothing to unproject.
   */
  unproject(): boolean {
    const host = this._host;
    const start = this._start;
    const end = this._end;
    if (this._parked || !this._rendered || !start || !end || !this._intact()) return false;
    this._syncStandIns();
    const containers = this._regions
      .filter(r => typeof r.target === 'function')
      .map(r => [r, (r.target as () => Element | null | undefined)()] as const)
      .filter((pair): pair is readonly [ProjectionRegion, Element] => !!pair[1])
      .sort((a, b) => (a[1].compareDocumentPosition(b[1]) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const doc = host.ownerDocument;
    const root = doc.documentElement as MovableParent | null;
    const keepConnected = !!root && host.isConnected && typeof root.moveBefore === 'function';
    // Without moveBefore, moving the focused element (chrome, or consumer content
    // lifted onto the host) blurs it, and Firefox's moveBefore blurs a focused
    // textarea: record it once, before anything moves.
    keepFocus(host, containers.map(c => c[1]));
    // Before anything moves: emptying a container clamps its scroll offsets.
    const scroll: Array<[Element, number, number]> = [];
    for (const [region, container] of containers) {
      if (region.scrolls && !this._scrolled?.has(container) && (container.scrollTop || container.scrollLeft)) {
        (this._scrolled ??= new Set()).add(container);
      }
    }
    if (this._scrolled) {
      for (const el of this._scrolled) {
        if (!host.contains(el) && !containers.some(c => c[1] === el)) {
          this._scrolled.delete(el);
          continue;
        }
        if (el.scrollTop || el.scrollLeft) scroll.push([el, el.scrollTop, el.scrollLeft]);
        else this._scrolled.delete(el);
      }
    }
    for (const [region] of containers) {
      for (const n of this._regionNodes(region)) moveNode(host, n, region.keepsPlace ? this._homeOf(n) : start);
    }
    takeBack(host);
    this._standIns.clear();
    const range: Node[] = [];
    for (let n: Node | null = start; n; n = n.nextSibling) {
      range.push(n);
      if (n === end) break;
    }
    const anchor = end.nextSibling;
    const parked: Parked = { nodes: range, park: null, fragment: null, anchor, scroll };
    if (keepConnected) {
      // A direct child of <html>, outside <body> and any morph container, shared
      // by every host parked in this morph. Moved nodes stay connected, so a
      // focused chrome element (an input) keeps focus and selection without
      // blur/focus events.
      const park = sharedPark(doc);
      for (const n of range) moveNode(park, n, null);
      parked.park = park;
    } else {
      const fragment = doc.createDocumentFragment();
      for (const n of range) fragment.appendChild(n);
      parked.fragment = fragment;
    }
    this._parked = parked;
    this._observedContainers.clear();
    if (this._observer && host.isConnected) {
      this._observer.disconnect();
      this._observer.observe(host, { childList: true });
      this._observer.takeRecords();
    }
    host.requestUpdate();
    return true;
  }

  /** Re-projects now after {@link unproject}; resolves when the host has rendered. */
  reproject(): Promise<boolean> {
    if (this._parked) {
      this._restore();
      this._host.requestUpdate();
    }
    return this._host.updateComplete;
  }

  /** Puts parked chrome back after a morph and re-projects the host's current children. */
  private _restore(): void {
    const host = this._host;
    const parked = this._parked;
    if (!parked) return;
    this._parked = null;
    if (Array.from(host.childNodes).some(isStaleLooking)) {
      // The morph brought rendered markup of its own; rebuild from scratch.
      for (const n of parked.nodes) n.parentNode?.removeChild(n);
      if (parked.park) releasePark(parked.park);
      this._init(true);
      host.requestUpdate();
      return;
    }
    // Everything on the host is consumer content again. With regions the chrome
    // goes back ahead of it and reconcile routes each node back to its region
    // (placement is remembered, new nodes are routed as usual); without, it goes
    // back where it was, before the consumer node that followed it if that is
    // still here.
    const ref = this._regions.some(r => !r.keepsPlace)
      ? host.firstChild
      : parked.anchor && parentOf(parked.anchor) === host
        ? parked.anchor
        : this._placement === 'end'
          ? null
          : host.firstChild;
    if (parked.fragment) {
      Node.prototype.insertBefore.call(host, parked.fragment, ref);
    } else {
      for (const n of parked.nodes) moveNode(host, n, ref);
    }
    if (parked.park) releasePark(parked.park);
    // Always report a change: derived state (the native select's value, active
    // tab) must be re-applied after the morph even when the node set is the same.
    this._signature = [];
    this._reconcile(true);
    restoreKeptFocus(host.ownerDocument);
    for (const [el, top, left] of parked.scroll) {
      if (el.scrollTop !== top) el.scrollTop = top;
      if (el.scrollLeft !== left) el.scrollLeft = left;
    }
  }

  private _needsInit(): boolean {
    return !this._parked && !!this._start && !this._intact();
  }

  private _intact(): boolean {
    const host = this._host;
    const start = this._start;
    const end = this._end;
    if (!start || !end || start.parentNode !== host || end.parentNode !== host) return false;
    let found = false;
    for (let n = start.nextSibling; n; n = n.nextSibling) {
      if (n === end) {
        found = true;
        break;
      }
    }
    if (!found) return false;
    // A chrome element removed (or stripped of its marker attribute, as a morph
    // that recycled it would) while the markers stayed also needs recovery.
    return this._chromeTop.every(el => el.parentNode === host && el.hasAttribute(CHROME_ATTR));
  }

  /** The consumer child the chrome goes behind (see {@link ProjectionOptions.behind}). */
  private _lead(): Element | null {
    if (!this._behind) return null;
    for (let el = this._host.firstElementChild; el; el = el.nextElementSibling) if (el.localName === this._behind) return el;
    return null;
  }

  /** Moves the chrome behind that child when it came (or was put) after the chrome. */
  private _follow(start: Node, end: Node): void {
    const lead = this._lead();
    if (!lead || !(end.compareDocumentPosition(lead) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
    const range: Node[] = [];
    for (let n: Node | null = start; n; n = n === end ? null : n.nextSibling) range.push(n);
    const ref = lead.nextSibling;
    for (const n of range) moveNode(this._host, n, ref);
  }

  /**
   * Inserts fresh markers and points Lit at them. Any stale markers and chrome
   * (left by a morph, by `innerHTML`, or copied by `cloneNode`) are removed first,
   * with the contents of stale region containers lifted back onto the host so they
   * are projected again.
   */
  private _init(recovering: boolean): void {
    const host = this._host;
    this._start = null;
    this._end = null;
    this._purgeStale();
    this._dropStandIns();
    const doc = host.ownerDocument;
    const start = doc.createComment(START_DATA);
    const end = doc.createComment(END_DATA);
    const lead = this._lead();
    Node.prototype.insertBefore.call(host, end, this._placement === 'end' ? null : lead ? lead.nextSibling : host.firstChild);
    Node.prototype.insertBefore.call(host, start, end);
    this._start = start;
    this._end = end;
    // Lit keys its root part on renderBefore, so a new end marker means a clean part.
    host.renderOptions.renderBefore = end;
    this._placed = new WeakMap();
    this._litText = new WeakMap();
    this._chromeTop = [];
    this._chromeAll = new WeakSet();
    this._containers = new WeakSet();
    this._wrapperOf = new WeakMap();
    this._wrappers = new WeakSet();
    this._observedContainers.clear();
    this._signature = [];
    this._rendered = false;
    this._recovered = recovering;
    this._sawElement = false;
    this._parked = null;
  }

  /**
   * Removes stale markers and chrome from the host (never the live markers or
   * anything between them), lifting the contents of stale containers back onto the
   * host in their place. Stale nodes come from a clone or serialisation of a
   * rendered host, or are what is left of this host's own chrome after its markers
   * were removed. Chrome elements a morph recycled as consumer content are replaced
   * with plain copies so Lit's listeners do not come along.
   */
  private _purgeStale(): void {
    const host = this._host;
    const kids: Node[] = [];
    let live = false;
    for (let n = host.firstChild; n; n = n.nextSibling) {
      if (n === this._start) live = true;
      else if (n === this._end) live = false;
      else if (!live) kids.push(n);
    }
    const startIdx = kids.findIndex(n => isComment(n) && n.data === START_DATA);
    const endIdx = kids.findIndex((n, i) => i > startIdx && isComment(n) && n.data === END_DATA);
    const stale = kids.filter((n, i) => {
      if (isComment(n) && (n.data === START_DATA || n.data === END_DATA)) return true;
      if (startIdx >= 0 && endIdx > startIdx && i > startIdx && i < endIdx) return true;
      if (isElement(n)) return n.hasAttribute(CHROME_ATTR);
      // A Lit text/comment node whose data a morph has not rewritten.
      return this._litText.get(n) === (n as CharacterData).data;
    });
    for (const node of stale) {
      for (const container of this._staleContainers(node)) {
        for (const child of Array.from(container.childNodes)) {
          // A per-node wrapper of a `wrap` region: lift what it wraps.
          const wrapped = isElement(child) && (child.hasAttribute(WRAP_ATTR) || this._wrappers.has(child));
          for (const n of wrapped ? Array.from(child.childNodes) : [child]) if (!isWrapEnd(n)) moveNode(host, n, node);
        }
      }
    }
    for (const node of stale) {
      if (node.parentNode === host) Node.prototype.removeChild.call(host, node);
    }
    takeBack(host);
    this._replaceRecycledChrome();
  }

  /**
   * After a morph, an element this host rendered may survive as consumer content
   * (the morph matched it to a server node by tag and rewrote its attributes and
   * children in place). It still carries Lit's event listeners, so swap it for a
   * shallow copy that keeps its current attributes and children.
   */
  private _replaceRecycledChrome(): void {
    const host = this._host;
    const recycled = Array.from(host.querySelectorAll('*')).filter(
      el => this._chromeAll.has(el) || this._containers.has(el) || this._wrappers.has(el)
    );
    for (const el of recycled) {
      const parent = parentOf(el);
      if (!parent) continue;
      const copy = el.cloneNode(false) as Element;
      copy.removeAttribute(CHROME_ATTR);
      copy.removeAttribute(CONTAINER_ATTR);
      copy.removeAttribute(WRAP_ATTR);
      Node.prototype.insertBefore.call(parent, copy, el);
      for (const child of Array.from(el.childNodes)) moveNode(copy, child, null);
      Node.prototype.removeChild.call(parent, el);
    }
  }

  /** Region containers inside a stale chrome node that belong to this host, outermost first. */
  private _staleContainers(node: Node): Element[] {
    if (!isElement(node)) return [];
    const isContainer = (el: Element) => (el.hasAttribute(CONTAINER_ATTR) || this._containers.has(el)) && !el.hasAttribute(LENT_ATTR);
    const found = [node, ...Array.from(node.querySelectorAll('*'))].filter(isContainer);
    return found.filter(el => {
      // Skip containers that belong to another component nested in the chrome, and
      // containers nested inside one already being lifted.
      for (let p = el.parentElement; p && p !== node.parentNode; p = p.parentElement) {
        if (p !== el && (isContainer(p) || p.localName.includes('-'))) return false;
      }
      return true;
    });
  }

  /** Records Lit's nodes by identity (and tags top-level ones) so stale chrome can be recognised later. */
  private _markChrome(): void {
    for (const region of this._regions) {
      if (typeof region.target !== 'function') continue;
      const container = region.target();
      if (!container) continue;
      if (!container.hasAttribute(CONTAINER_ATTR)) container.setAttribute(CONTAINER_ATTR, region.name);
      if (!this._containers.has(container)) {
        // Whatever the template put inside a fresh container is the component's own.
        for (let n = container.firstChild; n; n = n.nextSibling) if (!this._placed.has(n)) this._owned.add(n);
        this._containers.add(container);
      }
    }
    const top: Element[] = [];
    for (let n = this._start?.nextSibling; n && n !== this._end; n = n.nextSibling) {
      if (isElement(n)) {
        if (!n.hasAttribute(CHROME_ATTR)) n.setAttribute(CHROME_ATTR, '');
        top.push(n);
        this._trackChrome(n);
      } else {
        this._litText.set(n, (n as CharacterData).data);
      }
    }
    this._chromeTop = top;
  }

  private _trackChrome(el: Element): void {
    this._chromeAll.add(el);
    // Container contents are consumer nodes; custom elements own their own children.
    if (this._containers.has(el) || el.hasAttribute(CONTAINER_ATTR) || (el !== this._host && el.localName.includes('-'))) return;
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) this._trackChrome(c);
  }

  private _onMutation(): void {
    this._redirectMarkerText();
    if (this._parked) {
      this._restore();
      return;
    }
    if (this._needsInit()) {
      this._init(true);
      this._observer?.takeRecords();
      this._host.requestUpdate();
      return;
    }
    this._reconcile(true);
  }

  private _route(node: Node, zone: ProjectionContext['zone']): ProjectionRegion | undefined {
    const context: ProjectionContext = { initial: !this._sawElement, zone };
    return this._regions.find(r => !r.accepts || r.accepts(node, context));
  }

  /**
   * Moves `node` into `region`, before `ref` (a node of that region) or appending.
   * Returns false if the container is not rendered yet.
   */
  private _place(node: Node, region: ProjectionRegion, ref: Node | null): boolean {
    const host = this._host;
    const validRef = ref && ref !== node && this._placed.get(ref) === region ? ref : null;
    if (region.target === 'before') {
      const before = validRef && parentOf(validRef) === host && !this._isAfterEnd(validRef) ? validRef : this._start;
      moveNode(host, node, before);
    } else if (region.target === 'after') {
      if (parentOf(node) === host && this._isAfterEnd(node)) {
        // Already after the chrome, where the consumer put it.
      } else if (validRef && parentOf(validRef) === host && this._isAfterEnd(validRef)) {
        moveNode(host, node, validRef);
      } else {
        moveNode(host, node, null);
      }
    } else {
      const container = region.target();
      if (!container) return false;
      if (region.keepsPlace && parentOf(node) === host) this._next.set(node, node.nextSibling);
      if (!container.hasAttribute(CONTAINER_ATTR)) container.setAttribute(CONTAINER_ATTR, region.name);
      this._containers.add(container);
      if (region.wrap) {
        const wrapper = this._wrapperFor(node, region);
        // The reference's wrapper marks its place only while it still holds it: a
        // node a framework moved out (appendChild onto the host, to reorder) left
        // an empty wrapper behind at its old position.
        const refWrapper = validRef ? this._wrapperOf.get(validRef) : undefined;
        const before = refWrapper && refWrapper.parentNode === container && parentOf(validRef) === refWrapper ? refWrapper : null;
        moveNode(container, wrapper, before);
        moveNode(wrapper, node, this._wrapEnd(wrapper));
        this._observeContainer(wrapper);
      } else {
        moveNode(container, node, validRef && parentOf(validRef) === container ? validRef : null);
      }
      this._observeContainer(container);
    }
    this._project(node, region);
    if (isElement(node)) this._sawElement = true;
    return true;
  }

  /** Nodes the component itself put into a container (a placeholder option); never consumer content. */
  private _owned = new WeakSet<Node>();

  /**
   * @internal Marks a node the component inserts into one of its containers
   * itself, so it is never taken for consumer content.
   */
  own(node: Node): void {
    this._owned.add(node);
  }

  /**
   * Consumer nodes a framework put straight into a container, next to projected
   * ones (Svelte's `item.before(x)`), become region nodes like any other, so
   * they are counted, parked and reported to onChange.
   */
  private _adoptForeign(region: ProjectionRegion): void {
    const container = (region.target as () => Element | null | undefined)();
    if (!container || !this._containers.has(container)) return;
    for (const n of Array.from(container.childNodes)) {
      if (this._placed.has(n) || this._owned.has(n)) continue;
      if (region.accepts && !region.accepts(n, { initial: false, zone: 'insert' })) {
        // Written beside a part that is away (`header.after(caption)`): it belongs to the host too.
        if (region.keepsPlace) {
          const before = n.previousSibling;
          this._next.set(n, n.nextSibling ?? (before && this._homeOf(before)));
          const other = this._route(n, 'insert');
          if (!other || !this._place(n, other, null)) moveNode(this._host, n, this._homeOf(n));
        }
        continue;
      }
      this._project(n, region);
      if (isElement(n)) this._sawElement = true;
    }
  }

  /** Per wrap end anchor used as an insert reference since the last mutation pass: the wrapper inserted last. */
  private _anchorAfter = new Map<Node, Element>();

  /** The wrapper of `node` in a `wrap` region, created (with its end anchor) on first use. */
  private _wrapperFor(node: Node, region: ProjectionRegion): Element {
    let wrapper = this._wrapperOf.get(node);
    // A node that moves gets a new wrapper; the old one (empty but for its end
    // anchor) stays where the node was until _normalizeWrappers drops it, so an
    // end anchor a framework read before the move (Solid keeps `nextSibling` of
    // an item across two moves) still marks the position it read. Likewise when
    // a framework inserted other items next to `node` in its wrapper (Svelte:
    // anchor.before): the old wrapper keeps those in place until normalised.
    if (wrapper && (parentOf(node) === wrapper || Array.from(wrapper.childNodes).some(c => c !== node && !isWrapEnd(c)))) {
      wrapper = undefined;
    }
    if (!wrapper) {
      wrapper = region.wrap!(node);
      wrapper.setAttribute(WRAP_ATTR, '');
      this._wrapperOf.set(node, wrapper);
      this._wrappers.add(wrapper);
    }
    return wrapper;
  }

  /** The anchor that ends `wrapper`, created or moved back to the end if needed. */
  private _wrapEnd(wrapper: Element): Comment {
    const last = wrapper.lastChild;
    if (last && isWrapEnd(last)) return last;
    const existing = Array.from(wrapper.childNodes).find(isWrapEnd);
    const end = existing ?? wrapper.ownerDocument.createComment(WRAP_END_DATA);
    Node.prototype.insertBefore.call(wrapper, end, null);
    return end;
  }

  /**
   * Keeps a `wrap` region one node per wrapper, whatever the consumer did to the
   * wrapped nodes directly (`node.before(x)`, `node.replaceWith(y)`, `remove()`,
   * as Svelte and Solid do): a node the region accepts that sits inside a wrapper
   * without being its node gets a wrapper of its own at the same position, and
   * wrappers whose node left are removed.
   */
  private _normalizeWrappers(region: ProjectionRegion): void {
    const container = (region.target as () => Element | null | undefined)();
    if (!container) return;
    for (const n of Array.from(container.childNodes)) {
      if (!isElement(n) || !this._wrappers.has(n)) continue;
      const wrapper = n;
      let after = false;
      for (const child of Array.from(wrapper.childNodes)) {
        if (isWrapEnd(child)) continue;
        if (this._placed.get(child) === region && this._wrapperOf.get(child) === wrapper) {
          after = true;
          continue;
        }
        if (!region.accepts || region.accepts(child, { initial: false, zone: 'insert' })) {
          // Foreign: before the wrapped node it gets a wrapper before this one, after it one after.
          const own = this._wrapperFor(child, region);
          moveNode(container, own, after ? wrapper.nextSibling : wrapper);
          moveNode(own, child, this._wrapEnd(own));
          this._project(child, region);
          if (isElement(child)) this._sawElement = true;
          this._observeContainer(own);
        }
      }
      const held = Array.from(wrapper.childNodes).filter(w => this._placed.get(w) === region && this._wrapperOf.get(w) === wrapper);
      if (!held.length) {
        // Anything else a consumer put inside a wrapper stays in the region.
        for (const w of Array.from(wrapper.childNodes)) if (!isWrapEnd(w)) moveNode(container, w, wrapper);
        Node.prototype.removeChild.call(container, wrapper);
      }
    }
  }

  /**
   * `host.insertBefore(node, ref)` where `ref` is the end anchor of a wrapper:
   * a framework that looked up `previousItem.nextSibling` inserts right after
   * that item, so the node goes into a wrapper of its own after that one.
   */
  isWrapEnd(node: Node): boolean {
    return isWrapEnd(node) && !!node.parentNode && this._wrappers.has(node.parentNode as Element);
  }

  private _isAfterEnd(node: Node): boolean {
    for (let n = this._end?.nextSibling; n; n = n.nextSibling) if (n === node) return true;
    return false;
  }

  private _observeContainer(container: Element): void {
    if (!this._onChange || !this._host.isConnected || this._observedContainers.has(container)) return;
    this._observedContainers.add(container);
    this._observer?.observe(container, { childList: true });
  }

  private _regionNodes(region: ProjectionRegion): Node[] {
    const host = this._host;
    const out: Node[] = [];
    if (region.target === 'before') {
      for (let n = host.firstChild; n && n !== this._start; n = n.nextSibling) {
        if (this._placed.get(n) === region) out.push(n);
      }
    } else if (region.target === 'after') {
      for (let n = this._end?.nextSibling; n; n = n.nextSibling) {
        if (this._placed.get(n) === region) out.push(n);
      }
    } else {
      const container = region.target();
      if (container) {
        for (const n of Array.from(container.childNodes)) {
          if (region.wrap && this._wrappers.has(n as Element)) {
            for (const w of Array.from(n.childNodes)) if (this._placed.get(w) === region) out.push(w);
          } else if (this._placed.get(n) === region) {
            out.push(n);
          }
        }
      }
    }
    return out;
  }

  private _reconcile(notify: boolean): void {
    const host = this._host;
    const start = this._start;
    const end = this._end;
    if (!this._rendered || !start || !end || !this._intact()) return;
    this._redirectMarkerText();
    this._syncStandIns();

    // Route consumer nodes that sit directly on the host and are not yet where
    // their region wants them: nodes present before the first render, nodes
    // added later, and nodes the consumer moved back onto the host.
    const pending: Array<[Node, 'before' | 'after']> = [];
    let zone: 'before' | 'lit' | 'after' = 'before';
    let stale = false;
    const routing = this._regions.length > 0;
    for (let n = host.firstChild; n; n = n.nextSibling) {
      if (n === start) zone = 'lit';
      else if (n === end) zone = 'after';
      else if (!routing) stale ||= zone !== 'lit' && isStaleLooking(n);
      else if (zone !== 'lit' && (this._placed.get(n)?.target !== zone || (this._placed.get(n)?.accepts && !this._standIns.has(n)))) {
        pending.push([n, zone]);
        stale ||= isStaleLooking(n);
      }
    }
    if (stale) {
      // Serialised chrome that arrived after connect (e.g. the parser filling in a
      // restored snapshot of a rendered host): clean it up, then route the rest.
      this._purgeStale();
      this._reconcile(notify);
      return;
    }
    this._follow(start, end);
    if (!routing && this._placement === 'end' && end.nextSibling) {
      // Without regions the chrome comes after the consumer content, whenever
      // that content arrived (the parser after an early upgrade, a framework
      // appending), so the host reads the same as a clone or a server render.
      const late: Node[] = [];
      for (let n: ChildNode | null = end.nextSibling; n; n = n.nextSibling) late.push(n);
      for (const n of late) moveNode(host, n, start);
    }
    if (pending.length) {
      // Nodes ahead of the chrome logically precede everything already projected,
      // so they go before each region's current first node.
      const firstOf = new Map(this._regions.map(r => [r, this._regionNodes(r)[0] ?? null] as const));
      const beforeRegion = this._regions.find(r => r.target === 'before');
      // The next host-level sibling already placed in each region, for every
      // pending node: one backward pass instead of a forward scan per node
      // (which made projecting thousands of options quadratic).
      const nextPlaced = new Map<Node, Map<ProjectionRegion, Node>>();
      const last = new Map<ProjectionRegion, Node>();
      const pendingSet = new Set(pending.map(p => p[0]));
      for (let n = host.lastChild; n; n = n.previousSibling) {
        if (pendingSet.has(n)) nextPlaced.set(n, new Map(last));
        const r = this._placed.get(n);
        if (r) last.set(r, n);
      }
      // Consecutive fresh nodes bound for the end of the same container are
      // inserted together, as one fragment.
      let batch: { region: ProjectionRegion; nodes: Node[] } | null = null;
      const active = host.ownerDocument.activeElement;
      const flush = () => {
        const b = batch;
        batch = null;
        if (!b) return;
        const container = (b.region.target as () => Element | null | undefined)();
        if (!container || b.nodes.length < 2) {
          for (const n of b.nodes) this._place(n, b.region, null);
          return;
        }
        const fragment = host.ownerDocument.createDocumentFragment();
        for (const n of b.nodes) fragment.appendChild(n);
        Node.prototype.insertBefore.call(container, fragment, null);
        if (!container.hasAttribute(CONTAINER_ATTR)) container.setAttribute(CONTAINER_ATTR, b.region.name);
        this._containers.add(container);
        for (const n of b.nodes) {
          this._project(n, b.region);
          if (isElement(n)) this._sawElement = true;
        }
        this._observeContainer(container);
      };
      const marked = new Set<Node>();
      for (let i = 0; i < pending.length; i++) {
        const [node, nodeZone] = pending[i]!;
        if (isStandIn(node)) this._bringBack(node);
        if (nodeZone === 'before' && beforeRegion && !this._initialPass && isAnchor(node)) {
          // Framework anchors (comments, whitespace) placed next to a trigger stay there.
          flush();
          this._project(node, beforeRegion);
          continue;
        }
        // A node that was projected before (moved back onto the host by the consumer,
        // or lifted out by unproject()) returns to its region; others are routed.
        const region = this._placed.get(node) ?? this._route(node, nodeZone);
        if (!region) continue;
        if (!marked.has(node) && this._separates(region)) {
          // First its stand-in, which goes where any comment written there goes.
          marked.add(node);
          this._leaveStandIn(node, standIn => {
            moveNode(host, standIn, node);
            nextPlaced.set(standIn, nextPlaced.get(node)!);
            pending.splice(i--, 0, [standIn, nodeZone]);
          });
          continue;
        }
        // It only lacked the stand-in.
        if (this._placed.get(node)?.target === nodeZone) continue;
        const ref = nodeZone === 'before' ? firstOf.get(region) ?? null : nextPlaced.get(node)?.get(region) ?? null;
        const batchable =
          typeof region.target === 'function' && !region.wrap && !region.accepts &&
          (ref === null || parentOf(ref) === host) && !(active && node.contains(active));
        if (batchable) {
          if (batch && batch.region !== region) flush();
          (batch ??= { region, nodes: [] }).nodes.push(node);
          if (isElement(node)) this._sawElement = true;
          continue;
        }
        flush();
        this._place(node, region, ref);
      }
      flush();
    }

    this._anchorAfter.clear();
    for (const region of this._regions) {
      if (region.wrap && typeof region.target === 'function') this._normalizeWrappers(region);
      else if (typeof region.target === 'function') this._adoptForeign(region);
      if (typeof region.target === 'function') {
        const container = region.target();
        if (container) {
          if (!container.hasAttribute(CONTAINER_ATTR)) container.setAttribute(CONTAINER_ATTR, region.name);
          this._containers.add(container);
          this._observeContainer(container);
        }
      }
    }

    this._observeMarker();
    // Our own moves queue records; they carry no new information.
    this._observer?.takeRecords();

    this._warnIfRequiredMissing();

    if (!this._onChange) return;
    const signature = this._regions.flatMap(r => this._regionNodes(r));
    const changed =
      signature.length !== this._signature.length || signature.some((n, i) => n !== this._signature[i]);
    this._signature = signature;
    if (changed && notify) this._onChange();
  }

  /** Development builds only (Lit's dev build defines `enabledWarnings`); once per host. */
  private _warnIfRequiredMissing(): void {
    if (this._warned) return;
    const ctor = this._host.constructor as { enabledWarnings?: unknown };
    if (ctor.enabledWarnings === undefined) return;
    const hasElement = (r: ProjectionRegion) => this._regionNodes(r).some(isElement);
    for (const region of this._regions) {
      if (!region.required || hasElement(region)) continue;
      if (!this._regions.some(r => r !== region && hasElement(r))) continue;
      const message = region.required();
      if (!message) continue;
      this._warned = true;
      console.warn(`<${this._host.localName}>: ${message}`, this._host);
      return;
    }
  }

}
