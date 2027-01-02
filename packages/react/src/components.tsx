'use client';

import React, { forwardRef, useCallback, useEffect, useLayoutEffect, useRef } from 'react';

// Registers every `<void-*>` custom element (idempotent `customElements.define`
// guards live in the core package). See README "Element registration".
import '@voidable/ui';
import type { KeyOverrides, LogFollowReason } from '@voidable/ui';

import type {
  VoidBadge,
  VoidButton,
  VoidDivider,
  VoidSpinner,
  VoidSkeleton,
  VoidStatusDot,
  VoidSwitch,
  VoidAvatar,
  VoidAlert,
  VoidTag,
  VoidProgress,
  VoidPanel,
  VoidInput,
  VoidTextarea,
  VoidSelect,
  VoidCheckbox,
  VoidRadio,
  VoidRadioGroup,
  VoidField,
  VoidMultiselect,
  VoidOption,
  VoidOptionGroup,
  VoidDialog,
  VoidTabs,
  VoidAccordion,
  VoidAccordionItem,
  VoidBreadcrumbs,
  VoidList,
  VoidListItem,
  VoidToast,
  VoidToastContainer,
  VoidStepper,
  VoidDrawer,
  VoidCard,
  VoidPopover,
  VoidTooltip,
  VoidBanner,
  VoidScrollArea,
  VoidTable,
  VoidPagination,
  VoidErrorFallback,
  VoidCheckboxGroup,
  VoidCombobox,
  VoidSlider,
  VoidFileUpload,
  VoidDropzone,
  VoidAttachmentTray,
  VoidFileChip,
  VoidImage,
  VoidLightbox,
  VoidPlayer,
  VoidNavBar,
  VoidHamburger,
  VoidComposeInput,
  VoidSidebar,
  VoidDropdownMenu,
  VoidDropdownMenuItem,
  VoidToggle,
  VoidSegmentedControl,
  VoidSegmentedControlItem,
  VoidLogView,
  VoidSplitter,
  VoidTree,
  VoidTreeItem,
  VoidDeck,
  VoidDeckItem,
  VoidListDetail,
  VoidStat,
  VoidIndicator,
  VoidMenu,
  VoidMenuItem,
  VoidMenuGroup,
  VoidCarousel,
  VoidCarouselPrevious,
  VoidCarouselNext,
  VoidCalendar,
  VoidDatePicker,
  VoidNumberInput,
  VoidToggleGroup,
  VoidToolbar,
  VoidCollapsible,
  VoidEditable,
  VoidHoverCard,
  VoidPinInput,
  VoidTagsInput,
  VoidTimePicker,
  VoidNavMenu,
  VoidNavMenuItem,
  VoidColorPicker,
  VoidActionInput,
  VoidBarChart,
  VoidLineChart,
  VoidDonutChart,
  VoidGauge,
  VoidCode,
  VoidDiff,
  VoidReaction,
  VoidEmojiPicker,
  VoidStickerPicker,
  BarChartData,
  LineChartData,
  DonutChartData,
  GaugeData,
  GaugeZone,
  EmojiCategory,
  CustomEmojiEntry,
  EmojiEntry,
  EmojiSkinTone,
  StickerEntry,
} from '@voidable/ui';

export type { BarChartData, LineChartData, DonutChartData, GaugeData, GaugeZone, CustomEmojiEntry, EmojiCategory, EmojiEntry, EmojiSkinTone, StickerEntry };

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type TagValue = string | { text: string; color?: string };

/** Why an overlay opened (`void-open` detail). */
export type OverlayOpenReason = 'trigger' | 'keyboard' | 'hover' | 'focus' | 'api';
/**
 * Why an overlay closed (`void-close` detail). A close the user caused (`escape`, `outside`, `blur`,
 * `trigger`, `close-button`, `select`, `hover`) can be cancelled with `event.preventDefault()`.
 */
export type OverlayCloseReason =
  | 'escape' | 'outside' | 'blur' | 'trigger' | 'close-button' | 'select' | 'hover' | 'form' | 'parent' | 'api';
/** The `void-open` / `void-close` pair every overlay fires (on the element itself; they do not bubble). */
type OverlayEvents = { Open: { reason: OverlayOpenReason }; Close: { reason: OverlayCloseReason } };
/** When a lightbox shows an element of a gallery, and stops showing it (`browse`: the user moved to another one). */
type ShowEvents = { Show: { reason: OverlayOpenReason | 'browse' }; Hide: { reason: OverlayCloseReason | 'browse' } };
/** The viewer's Download link was pressed; cancelable. */
type DownloadEvents = { Download: { href: string } };

/**
 * Typed `onVoid*` props. Keys are the PascalCase custom-event suffix
 * (`Change` -> `onVoidChange` -> `void-change`), values are the `detail`
 * payload the core component dispatches (`null` when it dispatches no detail).
 */
export type VoidEvents<M> = {
  [K in keyof M & string as `onVoid${K}`]?: (event: CustomEvent<M[K]>) => void;
};

type VoidProps<P = object> = P &
  Omit<React.HTMLAttributes<HTMLElement>, keyof P> & {
    children?: React.ReactNode;
    /** Key bindings for this element's actions, as an object: `{ close: [], next: ['j'] }`. `[]` or `null` switches an action off. Only the elements with key actions read it (see the keyboard guide). */
    keys?: KeyOverrides;
  };

// ---------------------------------------------------------------------------
// Prop routing
//
// React 18 writes every prop on a custom element as an attribute; React 19
// writes it as a property when the element has one. To behave identically on
// both we decide ourselves:
//   - `onVoid*`            -> addEventListener
//   - booleans, objects,
//     arrays, functions,
//     null, camelCase keys -> element properties, set in a layout effect.
//                             Lit's Boolean converter reads any present
//                             attribute (even "false") as true, arrays and
//                             objects would stringify, and camelCase keys
//                             like `firstDay` would become `firstday`
//                             instead of the `first-day` attribute.
//   - lowercase strings
//     and numbers          -> normal attributes (SSR friendly, selectors like
//                             void-button[variant] match before hydration)
//   - className            -> `class`
//   - ARIA/data/global
//     attributes, DOM
//     handlers (onClick)   -> passed to React untouched.
// ---------------------------------------------------------------------------

const PASSTHROUGH = new Set([
  'children', 'style', 'id', 'slot', 'title', 'role', 'hidden', 'tabIndex',
  'lang', 'dir', 'draggable', 'part', 'class', 'className',
  'suppressHydrationWarning', 'suppressContentEditableWarning',
]);

function isEventProp(key: string): boolean {
  return /^onVoid[A-Z]/.test(key);
}

function isPassthrough(key: string): boolean {
  return (
    PASSTHROUGH.has(key) ||
    key.startsWith('data-') ||
    key.startsWith('aria-') ||
    (/^on[A-Z]/.test(key) && !isEventProp(key))
  );
}

/** "onVoidChange" -> "void-change", "onVoidTabClick" -> "void-tab-click" */
function toEventName(prop: string): string {
  return prop
    .slice(2)
    .replace(/([A-Z])/g, '-$1')
    .toLowerCase()
    .replace(/^-/, '');
}

function toKebab(key: string): string {
  return key.replace(/([A-Z])/g, '-$1').toLowerCase();
}

function isPrimitiveAttr(value: unknown): value is string | number {
  return typeof value === 'string' || typeof value === 'number';
}

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface SplitProps {
  /** Props handed to React.createElement. */
  react: Record<string, unknown>;
  /** Props set on the element instance. */
  elementProps: Record<string, unknown>;
  /** `void-*` listeners keyed by event name. */
  events: Record<string, EventListener>;
}

function splitProps(props: Record<string, unknown>, jsonProps: readonly string[] = []): SplitProps {
  const react: Record<string, unknown> = {};
  const elementProps: Record<string, unknown> = {};
  const events: Record<string, EventListener> = {};

  for (const key of Object.keys(props)) {
    const value = props[key];
    if (isEventProp(key)) {
      if (typeof value === 'function') events[toEventName(key)] = value as EventListener;
    } else if (key === 'className') {
      if (value != null) react['class'] = value;
    } else if (isPassthrough(key)) {
      react[key] = value;
    } else if (value === undefined) {
      continue;
    } else if (jsonProps.includes(key)) {
      // Data that markup can carry (a chart's `data`): written as a JSON attribute, so server rendering
      // draws it and a client render changes it only when its JSON changes.
      react[key] = typeof value === 'string' || value === null ? value : JSON.stringify(value);
    } else if (key === 'spellcheck') {
      // The native enumerated attribute, written as "true" or "false" and
      // forwarded by the component to its inner control (#23).
      elementProps[key] = value;
    } else if (isPrimitiveAttr(value) && key === key.toLowerCase()) {
      react[key] = value;
    } else {
      elementProps[key] = value;
    }
  }
  return { react, elementProps, events };
}

function applyProp(el: HTMLElement, key: string, value: unknown): void {
  if (key === 'spellcheck') {
    if (value == null) el.removeAttribute('spellcheck');
    else el.setAttribute('spellcheck', String(value));
    return;
  }
  if (key in el) {
    (el as unknown as Record<string, unknown>)[key] = value;
    return;
  }
  // Element not upgraded (registration failed or not yet defined): fall back
  // to an attribute so the value is not lost.
  const attr = toKebab(key);
  if (value === false || value == null) el.removeAttribute(attr);
  else if (value === true) el.setAttribute(attr, '');
  else if (isPrimitiveAttr(value)) el.setAttribute(attr, String(value));
}

// ---------------------------------------------------------------------------
// useWcProps — set non-attribute props and bind `void-*` listeners
// ---------------------------------------------------------------------------

function useWcProps<E extends HTMLElement>(
  ref: React.RefObject<E | null>,
  elementProps: Record<string, unknown>,
  events: Record<string, EventListener>,
): void {
  const appliedProps = useRef<Record<string, unknown>>({});
  const appliedEvents = useRef<Record<string, EventListener>>({});

  // No deps array: compare against the last applied value each commit, so a
  // user-edited property (e.g. an input's value) is only overwritten when the
  // React prop itself changed.
  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const prev = appliedProps.current;
    for (const key of Object.keys(elementProps)) {
      if (!(key in prev) || !Object.is(prev[key], elementProps[key])) {
        applyProp(el, key, elementProps[key]);
      }
    }
    appliedProps.current = elementProps;

    const prevEvents = appliedEvents.current;
    for (const name of Object.keys(prevEvents)) {
      if (prevEvents[name] !== events[name]) el.removeEventListener(name, prevEvents[name]);
    }
    for (const name of Object.keys(events)) {
      if (prevEvents[name] !== events[name]) el.addEventListener(name, events[name]);
    }
    appliedEvents.current = events;
  });

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (!el) return;
      for (const name of Object.keys(appliedEvents.current)) {
        el.removeEventListener(name, appliedEvents.current[name]);
      }
      appliedEvents.current = {};
      appliedProps.current = {};
    };
  }, [ref]);
}

// ---------------------------------------------------------------------------
// wrapWc — factory creating forwardRef React components
// ---------------------------------------------------------------------------


/** Props written as JSON attributes, per tag: the element reads them from markup, so server rendering draws them. */
const JSON_PROPS: Record<string, readonly string[]> = {
  'void-bar-chart': ['data'],
  'void-line-chart': ['data'],
  'void-donut-chart': ['data'],
  'void-gauge': ['data', 'zones'],
  'void-emoji-picker': ['quick', 'emojis'],
};

/** The elements with key actions: their `keys` prop (an object) is written as the JSON `keys` attribute. A test keeps this list equal to the manifest's. */
export const KEYED_TAGS = [
  'void-accordion-item', 'void-bar-chart', 'void-button', 'void-calendar', 'void-carousel', 'void-carousel-next', 'void-carousel-previous',
  'void-checkbox', 'void-collapsible', 'void-combobox', 'void-compose-input', 'void-date-picker', 'void-dialog',
  'void-diff', 'void-donut-chart',
  'void-drawer', 'void-dropdown-menu', 'void-dropdown-menu-item', 'void-editable', 'void-emoji-picker', 'void-file-chip', 'void-file-upload', 'void-hamburger',
  'void-hover-card', 'void-image', 'void-lightbox', 'void-line-chart', 'void-list', 'void-list-item', 'void-log-view', 'void-menu', 'void-menu-item', 'void-multiselect', 'void-nav-menu', 'void-number-input',
  'void-pin-input', 'void-player', 'void-popover', 'void-radio', 'void-reaction', 'void-segmented-control', 'void-segmented-control-item', 'void-sidebar', 'void-splitter', 'void-sticker-picker', 'void-switch',
  'void-table', 'void-tabs', 'void-tag', 'void-tags-input', 'void-time-picker', 'void-toggle', 'void-toggle-group', 'void-toolbar', 'void-tooltip', 'void-tree',
] as const;
for (const t of KEYED_TAGS) JSON_PROPS[t] = [...(JSON_PROPS[t] ?? []), 'keys'];

function wrapWc<E extends HTMLElement, P = object>(
  tag: string,
  displayName: string,
) {
  const jsonProps = JSON_PROPS[tag] ?? [];
  const Wrapped = forwardRef<E, VoidProps<P>>((props, externalRef) => {
    const innerRef = useRef<E | null>(null);

    const { react, elementProps, events } = splitProps(props as Record<string, unknown>, jsonProps);
    useWcProps(innerRef, elementProps, events);

    const setRef = useCallback(
      (el: E | null) => {
        innerRef.current = el;
        if (typeof externalRef === 'function') {
          externalRef(el);
        } else if (externalRef) {
          (externalRef as React.MutableRefObject<E | null>).current = el;
        }
      },
      [externalRef],
    );

    return React.createElement(tag, { ...react, ref: setRef });
  });

  Wrapped.displayName = displayName;
  return Wrapped;
}

// ---------------------------------------------------------------------------
// Component exports
// ---------------------------------------------------------------------------

export const Badge = wrapWc<VoidBadge, {
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  size?: 'sm' | 'md' | 'lg';
}>('void-badge', 'Badge');

export const Button = wrapWc<VoidButton, {
  variant?: 'outline' | 'filled' | 'inverse' | 'ghost';
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' | 'accent';
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  size?: 'sm' | 'md' | 'lg';
} & VoidEvents<{ Click: null }>>('void-button', 'Button');

export const Divider = wrapWc<VoidDivider, {
  label?: string;
  orientation?: 'horizontal' | 'vertical';
}>('void-divider', 'Divider');

export const Spinner = wrapWc<VoidSpinner, {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}>('void-spinner', 'Spinner');

export const Skeleton = wrapWc<VoidSkeleton, {
  shape?: 'text' | 'circular' | 'rectangular';
}>('void-skeleton', 'Skeleton');

export const StatusDot = wrapWc<VoidStatusDot, {
  status?: 'online' | 'away' | 'offline';
}>('void-status-dot', 'StatusDot');

export const Switch = wrapWc<VoidSwitch, {
  checked?: boolean;
  disabled?: boolean;
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
  /** Submitted value when checked (default "on"). */
  value?: string;
} & VoidEvents<{ Change: { value: string; checked: boolean } }>>('void-switch', 'Switch');

export const Avatar = wrapWc<VoidAvatar, {
  src?: string;
  alt?: string;
  initials?: string;
  size?: 'sm' | 'md' | 'lg';
  /** `auto`: the initials are on a colour picked from the name. */
  color?: 'auto';
  /** With `color="auto"`, picks the colour from this text (a stable id) instead of the name. */
  colorKey?: string;
  /** A dot at the corner, and the state after the name. */
  status?: 'online' | 'away' | 'offline';
}>('void-avatar', 'Avatar');

export const Alert = wrapWc<VoidAlert, {
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  variant?: 'subtle' | 'filled';
  /** Draws no warning sign in a `warning`, `caution` or `error` alert. */
  hideIcon?: boolean;
  /** A right-click on the alert closes it (reason `context-menu`); needs an `<AlertClose>`. */
  closeOnRightClick?: boolean;
  /** A touch swipe to the left or right closes the alert (reason `swipe`); needs an `<AlertClose>`. */
  closeOnSwipe?: boolean;
  /** A tap with two fingers closes the alert (reason `two-finger-tap`); needs an `<AlertClose>`. */
  closeOnTwoFingerTap?: boolean;
} & VoidEvents<{ Close: { reason: 'close-button' | 'context-menu' | 'swipe' | 'two-finger-tap' } }>>('void-alert', 'Alert');

export const Tag = wrapWc<VoidTag, {
  /** A status colour; `auto`: a colour picked from the text; `neutral`: grey, for a count such as "+2". */
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' | 'auto' | 'neutral';
  /** With `color="auto"`, picks the colour from this text (a stable id) instead of the tag's own. */
  colorKey?: string;
  removable?: boolean;
  size?: 'sm' | 'md' | 'lg';
} & VoidEvents<{ Remove: null }>>('void-tag', 'Tag');

export const Progress = wrapWc<VoidProgress, {
  value?: number;
  max?: number;
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  size?: 'sm' | 'md' | 'lg';
  indeterminate?: boolean;
  target?: number;
}>('void-progress', 'Progress');

export const Panel = wrapWc<VoidPanel, {
  variant?: 'default' | 'bordered' | 'elevated';
}>('void-panel', 'Panel');

export const Input = wrapWc<VoidInput, {
  type?: 'text' | 'email' | 'password' | 'number' | 'tel' | 'url' | 'search' | 'date' | 'datetime-local' | 'month' | 'time' | 'week';
  value?: string;
  placeholder?: string;
  disabled?: boolean;
  readonly?: boolean;
  required?: boolean;
  name?: string;
  size?: 'sm' | 'md' | 'lg';
  error?: string;
  /** Autofill hint for the native control, e.g. `current-password`. */
  autocomplete?: string;
  minlength?: number;
  maxlength?: number;
  pattern?: string;
  inputMode?: '' | 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url';
  enterKeyHint?: '' | 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
  autocapitalize?: '' | 'off' | 'none' | 'on' | 'sentences' | 'words' | 'characters';
  /** `off` for user names, codes and other text that is not prose. */
  autocorrect?: '' | 'on' | 'off' | boolean;
  /** Defaults to true; pass `false` to turn spell checking off. */
  spellcheck?: boolean;
} & VoidEvents<{ Input: { value: string }; Change: { value: string } }>>('void-input', 'Input');

export const Textarea = wrapWc<VoidTextarea, {
  value?: string;
  placeholder?: string;
  disabled?: boolean;
  readonly?: boolean;
  required?: boolean;
  name?: string;
  rows?: number;
  resize?: 'none' | 'vertical' | 'both';
  /** Grow with the content, between `rows` and `maxRows` lines. */
  autosize?: boolean;
  /** With `autosize`, the most lines the box grows to before it scrolls. */
  maxRows?: number;
  size?: 'sm' | 'md' | 'lg';
  error?: string;
  /** Autofill hint for the native control, e.g. `current-password`. */
  autocomplete?: string;
  minlength?: number;
  maxlength?: number;
  inputMode?: '' | 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url';
  enterKeyHint?: '' | 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
  autocapitalize?: '' | 'off' | 'none' | 'on' | 'sentences' | 'words' | 'characters';
  /** `off` for user names, codes and other text that is not prose. */
  autocorrect?: '' | 'on' | 'off' | boolean;
  /** Defaults to true; pass `false` to turn spell checking off. */
  spellcheck?: boolean;
} & VoidEvents<{ Input: { value: string }; Change: { value: string } }>>('void-textarea', 'Textarea');

/**
 * Wraps a native `<select>` the author writes inside it, with the form attributes (`name`, `required`,
 * `disabled`) on that select: `<Select><select name="plan">...</select></Select>`.
 */
export const Select = wrapWc<VoidSelect, {
  value?: string;
  size?: 'sm' | 'md' | 'lg';
  error?: string;
} & VoidEvents<{ Change: { value: string } }>>('void-select', 'Select');

export const Checkbox = wrapWc<VoidCheckbox, {
  checked?: boolean;
  disabled?: boolean;
  indeterminate?: boolean;
  name?: string;
  value?: string;
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  size?: 'sm' | 'md' | 'lg';
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Change: { value: string; checked: boolean } }>>('void-checkbox', 'Checkbox');

export const Radio = wrapWc<VoidRadio, {
  checked?: boolean;
  disabled?: boolean;
  name?: string;
  value?: string;
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  size?: 'sm' | 'md' | 'lg';
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Change: { value: string; checked: boolean } }>>('void-radio', 'Radio');

export const RadioGroup = wrapWc<VoidRadioGroup, {
  label?: string;
  value?: string;
  name?: string;
  orientation?: 'vertical' | 'horizontal';
  /** One of the radios must be checked. */
  required?: boolean;
  /** Disables every radio in the group. */
  disabled?: boolean;
} & VoidEvents<{ Change: { value: string } }>>('void-radio-group', 'RadioGroup');

export const Field = wrapWc<VoidField, {
  label?: string;
  error?: string;
  required?: boolean;
}>('void-field', 'Field');

export const Multiselect = wrapWc<VoidMultiselect, {
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  error?: string;
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
  /** The selected option values. */
  value?: string[];
  /** Whether the option list is showing. */
  open?: boolean;
} & VoidEvents<{ Change: { value: string[] } } & OverlayEvents>>('void-multiselect', 'Multiselect');

/** One option of a `<Combobox>` or `<Multiselect>`, inside its `<ComboboxContent>` / `<MultiselectContent>`. */
export const Option = wrapWc<VoidOption, {
  value?: string;
  selected?: boolean;
  /** Listed but cannot be highlighted or chosen. */
  disabled?: boolean;
  /** Text shown once chosen, when the content is more than plain text. */
  label?: string;
}>('void-option', 'Option');

/**
 * Options under a heading, inside a `<ComboboxContent>` or `<MultiselectContent>`. Groups do not nest.
 *
 * ```tsx
 * <OptionGroup><OptionGroupLabel>Curated</OptionGroupLabel><Option value="a">A</Option></OptionGroup>
 * ```
 */
export const OptionGroup = wrapWc<VoidOptionGroup, {}>('void-option-group', 'OptionGroup');

/**
 * A modal dialog (native `<dialog>` opened with `showModal()`). For a controlled dialog, keep `open` in
 * state and set it to false in `onVoidClose`; call `event.preventDefault()` there to keep it open.
 * Its regions are parts:
 *
 * ```tsx
 * <Dialog open={open} onVoidClose={() => setOpen(false)}>
 *   <DialogTitle>Delete file?</DialogTitle>
 *   <DialogBody>This cannot be undone.</DialogBody>
 *   <DialogActions><Button>Cancel</Button><Button color="error">Delete</Button></DialogActions>
 * </Dialog>
 * ```
 */
export const Dialog = wrapWc<VoidDialog, {
  open?: boolean;
  size?: 'sm' | 'md' | 'lg';
  /** No close button; Escape and the backdrop do not close it. */
  hideClose?: boolean;
} & VoidEvents<OverlayEvents>>('void-dialog', 'Dialog');

export const Tabs = wrapWc<VoidTabs, {
  value?: string;
  /** How the row is drawn: `folder` (default), `strip`, `enclosed`, `underline` or `segmented`. */
  variant?: 'folder' | 'strip' | 'enclosed' | 'underline' | 'segmented';
  size?: 'sm' | 'md' | 'lg';
  /** `manual` (default): Enter or Space select the focused tab; `auto`: arrow keys select it. */
  activation?: 'manual' | 'auto';
} & VoidEvents<{ Change: { value: string } }>>('void-tabs', 'Tabs');

export const Accordion = wrapWc<VoidAccordion, {
  multiple?: boolean;
}>('void-accordion', 'Accordion');

/** One item: an `<AccordionTrigger>` (the heading text) followed by an `<AccordionContent>`. */
export const AccordionItem = wrapWc<VoidAccordionItem, {
  open?: boolean;
} & VoidEvents<{ Open: { reason: 'trigger' | 'keyboard' | 'find' }; Close: { reason: 'trigger' | 'keyboard' | 'outside' } }>>('void-accordion-item', 'AccordionItem');

export const Breadcrumbs = wrapWc<VoidBreadcrumbs, {
  separator?: string;
  /** `none` renders a named group instead of a navigation landmark (it is never a landmark inside a `nav`). */
  landmark?: 'navigation' | 'none';
}>('void-breadcrumbs', 'Breadcrumbs');

export const List = wrapWc<VoidList, {
  dividers?: boolean;
  /** The user is selecting rows. The list sets it itself while a row's checkbox (one that holds an `<Avatar>`) is checked. */
  selecting?: boolean;
  /** The `id` of the hidden `<Toolbar>` that is shown while selecting. */
  selectionBar?: string;
  /** Rows in all, when the list holds only some of them: "Select all" then means all of them. */
  totalRows?: number;
  /** Every one of `totalRows` is selected. */
  allSelected?: boolean;
} & VoidEvents<{ Change: { value: string[]; all: boolean; selecting: boolean } }>>('void-list', 'List');

export const ListItem = wrapWc<VoidListItem, {
  selected?: boolean;
  disabled?: boolean;
  interactive?: boolean;
  keys?: KeyOverrides | null;
} & VoidEvents<{ Click: Record<string, never> }>>('void-list-item', 'ListItem');

export const Toast = wrapWc<VoidToast, {
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  duration?: number;
  /** A right-click on the toast closes it (reason `context-menu`); needs a `<ToastClose>`. */
  closeOnRightClick?: boolean;
  /** A touch swipe to the left or right closes the toast (reason `swipe`); needs a `<ToastClose>`. */
  closeOnSwipe?: boolean;
  /** A tap with two fingers closes the toast (reason `two-finger-tap`); needs a `<ToastClose>`. */
  closeOnTwoFingerTap?: boolean;
} & VoidEvents<{ Close: { reason: 'close-button' | 'context-menu' | 'swipe' | 'two-finger-tap' | 'timeout' | 'api' } }>>('void-toast', 'Toast');

export const ToastContainer = wrapWc<VoidToastContainer, {
  placement?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'top-center' | 'bottom-center' | 'inline';
}>('void-toast-container', 'ToastContainer');

export const Stepper = wrapWc<VoidStepper, {
  value?: number;
  /** Names separated by commas, or an array (names that hold a comma). */
  steps?: string | string[];
  /** `bar`: a flat bar per step with its name below, instead of numbered circles. */
  variant?: 'default' | 'bar';
}>('void-stepper', 'Stepper');

export const Drawer = wrapWc<VoidDrawer, {
  open?: boolean;
  side?: 'left' | 'right' | 'start' | 'end' | 'top' | 'bottom';
  size?: 'sm' | 'md' | 'lg';
  /** No close button; Escape and the backdrop do not close it. */
  hideClose?: boolean;
} & VoidEvents<OverlayEvents>>('void-drawer', 'Drawer');

/** Regions are parts: `<CardHeader>` (with `<CardTitle>`, `<CardDescription>`), `<CardBody>`, `<CardFooter>`. */
export const Card = wrapWc<VoidCard, {
  variant?: 'default' | 'elevated' | 'bordered';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  /** Let the card shrink and scroll its content inside a height-constrained flex or grid parent. */
  scrollable?: boolean;
}>('void-card', 'Card');

/**
 * Two parts: the trigger wraps the one element that toggles the popover; the content is the panel.
 *
 * ```tsx
 * <Popover>
 *   <PopoverTrigger><Button>Details</Button></PopoverTrigger>
 *   <PopoverContent><p>Popover content</p></PopoverContent>
 * </Popover>
 * ```
 */
export const Popover = wrapWc<VoidPopover, {
  open?: boolean;
  side?: 'top' | 'bottom' | 'left' | 'right';
  trigger?: 'click' | 'manual';
  /** Alignment along the trigger edge. */
  align?: 'start' | 'center' | 'end';
  /** Close the popover with reason `select` when a `void-select` event bubbles from its content. */
  closeOnSelect?: boolean;
} & VoidEvents<OverlayEvents>>('void-popover', 'Popover');

/**
 * ```tsx
 * <Tooltip>
 *   <TooltipTrigger><Button>Copy</Button></TooltipTrigger>
 *   <TooltipContent>Copy to clipboard</TooltipContent>
 * </Tooltip>
 * ```
 */
export const Tooltip = wrapWc<VoidTooltip, {
  side?: 'top' | 'bottom' | 'left' | 'right';
  /** Alignment along the trigger edge. */
  align?: 'start' | 'center' | 'end';
  delay?: number;
  /** Whether the tooltip is shown. */
  open?: boolean;
} & VoidEvents<OverlayEvents>>('void-tooltip', 'Tooltip');

export const Banner = wrapWc<VoidBanner, {
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  variant?: 'subtle' | 'filled';
  /** A right-click on the banner closes it (reason `context-menu`); needs a `<BannerClose>`. */
  closeOnRightClick?: boolean;
  /** A touch swipe to the left or right closes the banner (reason `swipe`); needs a `<BannerClose>`. */
  closeOnSwipe?: boolean;
  /** A tap with two fingers closes the banner (reason `two-finger-tap`); needs a `<BannerClose>`. */
  closeOnTwoFingerTap?: boolean;
} & VoidEvents<{ Close: { reason: 'close-button' | 'context-menu' | 'swipe' | 'two-finger-tap' } }>>('void-banner', 'Banner');

export const ScrollArea = wrapWc<VoidScrollArea, {
  maxHeight?: string;
  orientation?: 'vertical' | 'horizontal' | 'both';
}>('void-scroll-area', 'ScrollArea');

export const Table = wrapWc<VoidTable, {
  striped?: boolean;
  hoverable?: boolean;
  compact?: boolean;
  bordered?: boolean;
  /** For a table in a card or panel: dividers run to the container's edge, text stays on its content edge. */
  inset?: boolean;
  /**
   * Stack each row into label and value pairs while the table's container is narrow: an empty
   * string for the theme's breakpoint, a CSS length (`"48rem"`) for this table's, `"always"` for
   * every width. Leave undefined for a table at every width. Column roles go on header cells
   * with `data-stack` (`title`, `select`, `actions`, `hide`).
   */
  stack?: string;
  /** Horizontal scroll region; focusable and labelled while it overflows, with faded edges. */
  scrollable?: boolean;
  /** Keep the header row in view (against the table's own scroll with `maxHeight`, else the page). */
  stickyHeader?: boolean;
  /** Keep the first column in view while scrolling sideways. */
  stickyColumn?: boolean;
  /** Height at which a scrollable table scrolls vertically (a CSS length). */
  maxHeight?: string;
  /** Accessible name of the scroll region (default: the caption). */
  label?: string;
  /** Key (`data-key` of the header cell, else its position) of the sorted column. */
  sort?: string;
  /** Direction of the sort; `sort` without it is ascending. */
  sortDirection?: 'ascending' | 'descending';
  /** Hides the rows that do not contain every word (no case, no accents). */
  filter?: string;
  /** Keys of the columns `filter` looks at (default: all). */
  filterColumns?: string;
  /** Wire the row checkboxes: `""` or `true` for many rows, `"single"` for one. */
  selectable?: string | boolean;
  /** The server renders order, visibility, `aria-sort` and selection; the table only fires events. */
  manual?: boolean;
  /** The selected row values (`data-value` of the rows, else their position). Form value when `name` is set. */
  value?: string[];
  name?: string;
  /** At least one row selected, for a form. */
  required?: boolean;
  /** Rows in all, across the server's pages: lets `<TableSelectAll>` offer "all N rows". */
  totalRows?: number;
  /** The user chose every row across the server's pages. */
  allSelected?: boolean;
} & VoidEvents<{
  Sort: { column: string; direction: 'ascending' | 'descending' | 'none' };
  Filter: { filter: string; shown: number; total: number };
  Change: { value: string[]; all: boolean };
}>>('void-table', 'Table');

export const Pagination = wrapWc<VoidPagination, {
  /** Number of pages. Defaults to the pages `totalItems` and `pageSize` make, else 1; an explicit value wins. */
  total?: number;
  /** Items across all pages. With `pageSize`, writes the range caption ("26–50 of 340"). */
  totalItems?: number;
  /** Items on one page. With `totalItems`, writes the range caption and gives the number of pages. */
  pageSize?: number;
  value?: number;
  siblings?: number;
  size?: 'sm' | 'md' | 'lg';
  /**
   * Link mode: render pages as links built from this template, with `{page}`
   * replaced by the page number (for example `/posts?page={page}`).
   */
  hrefTemplate?: string;
  /** Link mode: query parameter set on the current URL when there is no `hrefTemplate`. */
  param?: string;
  /** `none` renders a named group instead of a navigation landmark (it is never a landmark inside a `nav`). */
  landmark?: 'navigation' | 'none';
} & VoidEvents<{ Change: { value: number } }>>('void-pagination', 'Pagination');

export const ErrorFallback = wrapWc<VoidErrorFallback, {
  heading?: string;
  message?: string;
  retryable?: boolean;
  retryLabel?: string;
  hideIcon?: boolean;
} & VoidEvents<{ Retry: null }>>('void-error-fallback', 'ErrorFallback');

export const CheckboxGroup = wrapWc<VoidCheckboxGroup, {
  label?: string;
  orientation?: 'vertical' | 'horizontal';
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** At least one checkbox must be checked. */
  required?: boolean;
  /** Disables every checkbox in the group. */
  disabled?: boolean;
  /** The values of the checked checkboxes. */
  value?: string[];
} & VoidEvents<{ Change: { value: string[] } }>>('void-checkbox-group', 'CheckboxGroup');

export const Combobox = wrapWc<VoidCombobox, {
  value?: string;
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  error?: string;
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
  /** Whether the option list is showing. */
  open?: boolean;
  /** Accept typed text that matches no option as the value (committed on Enter and blur). */
  allowCustom?: boolean;
  /** You supply the options for the typed text (`onVoidInput`); they are listed unfiltered, and nothing before the user types. */
  manual?: boolean;
  /** With `manual`: the options for the typed text are on their way. */
  loading?: boolean;
  /** Choose from the list without typing: a phone opens no keyboard, and a letter jumps to an option. Not with `allowCustom` or `manual`. */
  selectOnly?: boolean;
  /** Show a button that empties the value (`onVoidChange` with `''`) while there is one. */
  clearable?: boolean;
  /** Draw the arrow that opens and closes the list, on a combobox without a start part, `clearable` or `selectOnly` (those have it). */
  showArrow?: boolean;
} & VoidEvents<{ Input: { value: string }; Change: { value: string } } & OverlayEvents>>('void-combobox', 'Combobox');

export const Slider = wrapWc<VoidSlider, {
  value?: number;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  name?: string;
  showValue?: boolean;
  size?: 'sm' | 'md' | 'lg';
} & VoidEvents<{ Input: { value: number }; Change: { value: number } }>>('void-slider', 'Slider');

export const FileUpload = wrapWc<VoidFileUpload, {
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  maxSize?: number;
  /** Most files the zone holds, with `multiple`; 0 for no limit. */
  maxFiles?: number;
  error?: string;
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Change: { value: File[]; files: File[] }; Reject: { rejected: { file: File; reason: 'type' | 'size' | 'count' }[] } }>>('void-file-upload', 'FileUpload');

export const Dropzone = wrapWc<VoidDropzone, {
  accept?: string;
  maxSize?: number;
  /** Most files taken at one time, with `multiple`; 0 for no limit. */
  maxFiles?: number;
  multiple?: boolean;
  /** Also take files pasted inside the zone. */
  paste?: boolean;
  disabled?: boolean;
} & VoidEvents<{ Files: { files: File[]; source: 'drop' | 'paste' | 'browse' }; Reject: { rejected: { file: File; reason: 'type' | 'size' | 'count' }[] } }>>('void-dropzone', 'Dropzone');

export const AttachmentTray = wrapWc<VoidAttachmentTray, VoidEvents<{ Remove: { value: string }; Retry: { value: string } }>>('void-attachment-tray', 'AttachmentTray');

export const FileChip = wrapWc<VoidFileChip, {
  value?: string;
  name?: string;
  bytes?: number | null;
  type?: string;
  thumbnail?: string;
  /** 0 to 100 while uploading, `''` while the amount is unknown, `null` (or left out) when not uploading. */
  progress?: number | '' | null;
  /** Shown while uploading, in place of the percentage. */
  progressText?: string;
  error?: string;
  hideRetry?: boolean;
  removable?: boolean;
  href?: string;
  expires?: string;
} & VoidEvents<{ Remove: { value: string }; Retry: { value: string }; Expire: { reason: 'expires'; src: string } }>>('void-file-chip', 'FileChip');

/** Write the `<img>` as its child. */
export const Image = wrapWc<VoidImage, {
  lightbox?: boolean;
  lightboxGroup?: string;
  open?: boolean;
  expires?: string;
  /** Address of the lightbox's Download link, when it is not the `src` of the image. */
  downloadSrc?: string;
} & VoidEvents<OverlayEvents & ShowEvents & DownloadEvents & { Expire: { reason: 'error' | 'expires'; src: string } }>>('void-image', 'Image');

/**
 * Write the parts as children: `<LightboxTrigger>` around one `<button>`, `<LightboxContent>` (shown only in the
 * lightbox; it stays mounted, so an iframe in it keeps its state), and optionally `<LightboxHeader>` and
 * `<LightboxCaption>`. Listen for `onVoidShow` / `onVoidHide` to load the content only while it is seen.
 */
export const Lightbox = wrapWc<VoidLightbox, {
  label?: string;
  lightboxGroup?: string;
  open?: boolean;
  /** Address of the lightbox's Download link; there is none without it. */
  downloadSrc?: string;
} & VoidEvents<OverlayEvents & ShowEvents & DownloadEvents>>('void-lightbox', 'Lightbox');

/** Write the `<audio controls>` or `<video controls>` as its child. For a different recording, change the `key`. */
export const Player = wrapWc<VoidPlayer, {
  expires?: string;
  /** Seconds that Left Arrow and Right Arrow seek (5 by default); `0` leaves the arrows to the browser. */
  seekStep?: number;
  keys?: KeyOverrides | null;
  /** Adds a button that opens the video in a lightbox. */
  lightbox?: boolean;
  /** Players, images and lightboxes with the same group open as one gallery. */
  lightboxGroup?: string;
  open?: boolean;
  label?: string;
  /** Address of the lightbox's Download link, when it is not the `src` of the recording. */
  downloadSrc?: string;
  /** `lightbox` sends the video's fullscreen to the lightbox on devices with hover and a fine pointer. */
  fullscreen?: 'native' | 'lightbox';
  /** Takes the system's media controls (`navigator.mediaSession`) while this player plays. */
  mediaSession?: boolean;
} & VoidEvents<OverlayEvents & ShowEvents & DownloadEvents & { Expire: { reason: 'error' | 'expires'; src: string } }>>('void-player', 'Player');

export const NavBar = wrapWc<VoidNavBar, {
  sticky?: boolean;
  hideBorder?: boolean;
  variant?: 'default' | 'elevated';
}>('void-nav-bar', 'NavBar');

export const Hamburger = wrapWc<VoidHamburger, {
  open?: boolean;
  size?: 'sm' | 'md' | 'lg';
} & VoidEvents<{ Open: { reason: 'trigger' | 'keyboard' }; Close: { reason: 'trigger' } }>>('void-hamburger', 'Hamburger');

export const ComposeInput = wrapWc<VoidComposeInput, {
  value?: string;
  placeholder?: string;
  disabled?: boolean;
  readonly?: boolean;
  required?: boolean;
  name?: string;
  sending?: boolean;
  /** Send with no text, for a message that is only attachments. */
  allowEmpty?: boolean;
  open?: boolean;
  rows?: number;
  maxRows?: number;
  autocomplete?: string;
  minlength?: number;
  maxlength?: number;
  inputMode?: '' | 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url';
  enterKeyHint?: '' | 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
  autocapitalize?: '' | 'off' | 'none' | 'on' | 'sentences' | 'words' | 'characters';
  /** `off` for user names, codes and other text that is not prose. */
  autocorrect?: '' | 'on' | 'off' | boolean;
} & VoidEvents<{
  Input: { value: string; composing: boolean };
  Change: { value: string };
  Submit: { value: string };
  Select: { value: string; item: VoidOption };
  SelectionChange: { selectionStart: number; selectionEnd: number };
} & OverlayEvents>>('void-compose-input', 'ComposeInput');

/**
 * ```tsx
 * <Sidebar resizable width={savedWidth ?? '240px'} minWidth="180px" maxWidth="480px"
 *   onVoidResize={(e) => save(e.detail.width)}>
 *   <void-nav-links>…</void-nav-links>
 *   <SidebarSeparator />
 * </Sidebar>
 * ```
 */
export const Sidebar = wrapWc<VoidSidebar, {
  side?: 'start' | 'end';
  collapsed?: boolean;
  width?: string;
  collapsedWidth?: string;
  /** Let the user drag the `SidebarSeparator` child (or use its arrow keys) to change the width. */
  resizable?: boolean;
  /** Narrowest width the user can resize to, as a CSS length. */
  minWidth?: string;
  /** Widest width the user can resize to, as a CSS length. */
  maxWidth?: string;
  keys?: KeyOverrides | null;
} & VoidEvents<{ Collapse: { reason: 'api' }; Expand: { reason: 'api' }; Resize: { width: string } }>>('void-sidebar', 'Sidebar');

/**
 * ```tsx
 * <DropdownMenu>
 *   <DropdownMenuTrigger><Button>Actions</Button></DropdownMenuTrigger>
 *   <DropdownMenuContent>
 *     <DropdownMenuItem value="edit">Edit</DropdownMenuItem>
 *   </DropdownMenuContent>
 * </DropdownMenu>
 * ```
 */
export const DropdownMenu = wrapWc<VoidDropdownMenu, {
  open?: boolean;
  /** Side of the trigger the menu opens on (flips when there is no room). */
  side?: 'top' | 'bottom' | 'left' | 'right';
  /** Alignment along the trigger edge. */
  align?: 'start' | 'center' | 'end';
  /** Fills its container: the trigger stretches and the menu is at least as wide as the trigger. */
  block?: boolean;
} & VoidEvents<OverlayEvents>>('void-dropdown-menu', 'DropdownMenu');

export const DropdownMenuItem = wrapWc<VoidDropdownMenuItem, {
  /** Passed as `detail.value` of `void-select`. */
  value?: string;
  disabled?: boolean;
  destructive?: boolean;
  /** Keep the menu open when this item is chosen (checkbox-style items). */
  keepOpen?: boolean;
} & VoidEvents<{ Select: { item: VoidDropdownMenuItem; value: string } }>>('void-dropdown-menu-item', 'DropdownMenuItem');

export const Toggle = wrapWc<VoidToggle, {
  pressed?: boolean;
  disabled?: boolean;
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  size?: 'sm' | 'md' | 'lg';
  variant?: 'outline' | 'filled';
  /** Value this toggle contributes to a parent ToggleGroup. */
  value?: string;
} & VoidEvents<{ Change: { value: string; pressed: boolean } }>>('void-toggle', 'Toggle');

export const SegmentedControl = wrapWc<VoidSegmentedControl, {
  value?: string;
  size?: 'sm' | 'md' | 'lg';
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
  disabled?: boolean;
} & VoidEvents<{ Change: { value: string } }>>('void-segmented-control', 'SegmentedControl');

export const SegmentedControlItem = wrapWc<VoidSegmentedControlItem, {
  value?: string;
  disabled?: boolean;
}>('void-segmented-control-item', 'SegmentedControlItem');

export const Splitter = wrapWc<VoidSplitter, {
  orientation?: 'horizontal' | 'vertical';
  disabled?: boolean;
  step?: number;
  keys?: KeyOverrides | null;
} & VoidEvents<{ Input: { sizes: number[]; index: number }; Change: { sizes: number[]; index: number } }>>('void-splitter', 'Splitter');

export const Tree = wrapWc<VoidTree, {
  /** `single` (default): a click, Enter or Space selects an item; `none`: they open and close branches. */
  selection?: 'single' | 'none';
  value?: string;
  keys?: KeyOverrides | null;
} & VoidEvents<{ Select: { value: string; item: VoidTreeItem }; Change: { value: string; item: VoidTreeItem } }>>('void-tree', 'Tree');

export const TreeItem = wrapWc<VoidTreeItem, {
  value?: string;
  open?: boolean;
  expandable?: boolean;
  selected?: boolean;
  disabled?: boolean;
} & VoidEvents<{
  Open: { value: string; item: VoidTreeItem; reason: 'trigger' | 'keyboard' | 'find' };
  Close: { value: string; item: VoidTreeItem; reason: 'trigger' | 'keyboard' | 'find' };
}>>('void-tree-item', 'TreeItem');

export const Deck = wrapWc<VoidDeck, {
  /** The `name` of the item shown. */
  value?: string;
  /** `auto` (default) infers the way from the document order of the items. */
  direction?: 'auto' | 'forward' | 'backward';
}>('void-deck', 'Deck');

export const DeckItem = wrapWc<VoidDeckItem, {
  name?: string;
  active?: boolean;
}>('void-deck-item', 'DeckItem');

export const ListDetail = wrapWc<VoidListDetail, {
  /** Whether an item is open: on a narrow screen its detail is then shown in place of the list. */
  open?: boolean;
} & VoidEvents<{ Close: { reason: 'close-button' } }>>('void-list-detail', 'ListDetail');

export const Stat = wrapWc<VoidStat, {
  label?: string;
  value?: string;
  delta?: string;
  /** Secondary line of text under the value. */
  description?: string;
  trend?: 'up' | 'down' | 'flat' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight' | null;
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  size?: 'sm' | 'md' | 'lg';
}>('void-stat', 'Stat');

export const Indicator = wrapWc<VoidIndicator, {
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  size?: 'sm' | 'md' | 'lg';
  count?: number;
  ping?: boolean;
  overlay?: boolean;
  placement?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
}>('void-indicator', 'Indicator');

/**
 * ```tsx
 * <Menu open>
 *   <MenuSearch><input type="search" aria-label="Search" /></MenuSearch>
 *   <MenuContent>
 *     <MenuItem value="new"><MenuItemIcon aria-hidden>+</MenuItemIcon>New<MenuItemShortcut>Ctrl+N</MenuItemShortcut></MenuItem>
 *     <MenuGroup><MenuGroupLabel>Recent</MenuGroupLabel><MenuItem value="a">A</MenuItem></MenuGroup>
 *   </MenuContent>
 *   <MenuEmpty>Nothing found</MenuEmpty>
 * </Menu>
 * ```
 */
export const Menu = wrapWc<VoidMenu, {
  open?: boolean;
  size?: 'sm' | 'md' | 'lg';
}>('void-menu', 'Menu');

export const MenuItem = wrapWc<VoidMenuItem, {
  /** Passed as `detail.value` of `void-select`. */
  value?: string;
  disabled?: boolean;
} & VoidEvents<{ Select: { item: VoidMenuItem; value: string } }>>('void-menu-item', 'MenuItem');

export const MenuGroup = wrapWc<VoidMenuGroup, {}>('void-menu-group', 'MenuGroup');

/** With `autoplay`, write a `CarouselPause` around an empty `<button>` first: it pauses and plays the slides. */
export const Carousel = wrapWc<VoidCarousel, {
  index?: number;
  loop?: boolean;
  autoplay?: boolean;
  paused?: boolean;
  interval?: number;
  size?: 'sm' | 'md' | 'lg';
  orientation?: 'horizontal' | 'vertical';
} & VoidEvents<{ Change: { value: number; index: number; previous: number } }>>('void-carousel', 'Carousel');

export const CarouselPrevious = wrapWc<VoidCarouselPrevious, {}>('void-carousel-previous', 'CarouselPrevious');

export const CarouselNext = wrapWc<VoidCarouselNext, {}>('void-carousel-next', 'CarouselNext');

export const Calendar = wrapWc<VoidCalendar, {
  value?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  locale?: string;
  firstDay?: number;
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Change: { value: string; date: Date } }>>('void-calendar', 'Calendar');

export const DatePicker = wrapWc<VoidDatePicker, {
  value?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  locale?: string;
  firstDay?: number;
  open?: boolean;
  placeholder?: string;
  format?: string;
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  /** Marks the field invalid; the field also sets it when a typed date is refused. */
  error?: string;
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Change: { value: string; date: Date | null } } & OverlayEvents>>('void-date-picker', 'DatePicker');

export const TimePicker = wrapWc<VoidTimePicker, {
  /** The time as `HH:MM` in 24 hours, whatever clock is shown; `min` and `max` too. */
  value?: string;
  min?: string;
  max?: string;
  /** Minutes between the times in the list (30). Any minute can be typed. */
  step?: number;
  /** `h12` shows 8:45 PM, `h23` shows 20:45; without it the locale decides. */
  hourCycle?: 'h12' | 'h23';
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  locale?: string;
  open?: boolean;
  placeholder?: string;
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  /** Marks the field invalid; the field also sets it when a typed time is refused. */
  error?: string;
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Change: { value: string } } & OverlayEvents>>('void-time-picker', 'TimePicker');

export const NumberInput = wrapWc<VoidNumberInput, {
  value?: number;
  min?: number;
  max?: number;
  /** A number, or `'any'` for no step constraint (the buttons then step by 1). */
  step?: number | 'any';
  precision?: number;
  disabled?: boolean;
  readonly?: boolean;
  size?: 'sm' | 'md' | 'lg';
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  placeholder?: string;
  controls?: 'sides' | 'right' | 'none';
  label?: string;
  prefix?: string;
  unit?: string;
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Input: { value: number | null }; Change: { value: number | null; previous: number | null } }>>('void-number-input', 'NumberInput');

export const ToggleGroup = wrapWc<VoidToggleGroup, {
  value?: string;
  multiple?: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  orientation?: 'horizontal' | 'vertical';
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Change: { value: string | string[] } }>>('void-toggle-group', 'ToggleGroup');

export const Toolbar = wrapWc<VoidToolbar, {
  orientation?: 'horizontal' | 'vertical';
  /** Accessible name, written as `aria-label` unless one is given. */
  label?: string;
}>('void-toolbar', 'Toolbar');

export const Collapsible = wrapWc<VoidCollapsible, {
  open?: boolean;
  disabled?: boolean;
} & VoidEvents<{ Open: { reason: 'trigger' | 'keyboard' | 'find' }; Close: { reason: 'trigger' | 'keyboard' } }>>('void-collapsible', 'Collapsible');

export const Editable = wrapWc<VoidEditable, {
  value?: string;
  editing?: boolean;
  disabled?: boolean;
  placeholder?: string;
  submitMode?: 'blur' | 'enter' | 'both';
  size?: 'sm' | 'md' | 'lg';
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Input: { value: string }; Change: { value: string }; Cancel: null }>>('void-editable', 'Editable');

/**
 * ```tsx
 * <HoverCard>
 *   <HoverCardTrigger><a href="/u/ada">Ada</a></HoverCardTrigger>
 *   <HoverCardContent><p>Profile preview</p></HoverCardContent>
 * </HoverCard>
 * ```
 */
export const HoverCard = wrapWc<VoidHoverCard, {
  open?: boolean;
  side?: 'top' | 'bottom' | 'left' | 'right';
  /** Alignment along the trigger edge. */
  align?: 'start' | 'center' | 'end';
  openDelay?: number;
  closeDelay?: number;
} & VoidEvents<OverlayEvents>>('void-hover-card', 'HoverCard');

export const PinInput = wrapWc<VoidPinInput, {
  length?: number;
  groups?: string;
  value?: string;
  disabled?: boolean;
  mask?: boolean;
  type?: 'numeric' | 'alphanumeric';
  size?: 'sm' | 'md' | 'lg';
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  placeholder?: string;
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Input: { value: string }; Change: { value: string }; Complete: { value: string } }>>('void-pin-input', 'PinInput');

export const TagsInput = wrapWc<VoidTagsInput, {
  value?: (string | { text: string; color?: string })[];
  disabled?: boolean;
  readonly?: boolean;
  max?: number;
  placeholder?: string;
  size?: 'sm' | 'md' | 'lg';
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  variant?: 'filled' | 'outline';
  allowDuplicates?: boolean;
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Change: { value: TagValue[] } }>>('void-tags-input', 'TagsInput');

export const NavMenu = wrapWc<VoidNavMenu, {
  orientation?: 'horizontal' | 'vertical';
  width?: string;
}>('void-nav-menu', 'NavMenu');

export const NavMenuItem = wrapWc<VoidNavMenuItem, {
  open?: boolean;
  disabled?: boolean;
  current?: boolean;
} & VoidEvents<OverlayEvents>>('void-nav-menu-item', 'NavMenuItem');

export const ColorPicker = wrapWc<VoidColorPicker, {
  value?: string;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  swatches?: string[];
  hideInput?: boolean;
  compact?: boolean;
  open?: boolean;
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Change: { value: string } }>>('void-color-picker', 'ColorPicker');

export const ActionInput = wrapWc<VoidActionInput, {
  value?: string;
  placeholder?: string;
  disabled?: boolean;
  readonly?: boolean;
  type?: 'text' | 'password' | 'search' | 'email' | 'tel' | 'url';
  size?: 'sm' | 'md' | 'lg';
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  /** Autofill hint for the native control, e.g. `current-password`. */
  autocomplete?: string;
  minlength?: number;
  maxlength?: number;
  pattern?: string;
  inputMode?: '' | 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url';
  enterKeyHint?: '' | 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
  autocapitalize?: '' | 'off' | 'none' | 'on' | 'sentences' | 'words' | 'characters';
  /** `off` for user names, codes and other text that is not prose. */
  autocorrect?: '' | 'on' | 'off' | boolean;
  /** Defaults to true; pass `false` to turn spell checking off. */
  spellcheck?: boolean;
  icon?: string;
  actionLabel?: string;
  iconSide?: 'start' | 'end';
  /** Form field name; the value is submitted under it. */
  name?: string;
  /** Form validation: the control must have a value. */
  required?: boolean;
} & VoidEvents<{ Input: { value: string }; Change: { value: string }; Action: { value: string } }>>('void-action-input', 'ActionInput');

export const BarChart = wrapWc<VoidBarChart, {
  data?: BarChartData;
  /** How a value is written wherever it is read, such as `1 h 22 min`. */
  formatValue?: (value: number) => string;
  /** How the labels of the value axis are written; numbers without it. */
  formatAxis?: (tick: number) => string;
  /** What is read for a value that is `null` in `data`, such as `Not known yet`. */
  missingText?: string;
  height?: number;
  showValue?: boolean;
  showTable?: boolean;
  variant?: 'filled' | 'outline' | 'wireframe' | 'ticks';
  /** `horizontal` lays the bars on their side, with the value at the end of each row. */
  orientation?: 'vertical' | 'horizontal';
  hideLegend?: boolean;
  /** Milliseconds between bars as they animate in; 0 animates them together. Default: the theme's. */
  stagger?: number;
}>('void-bar-chart', 'BarChart');

export const LineChart = wrapWc<VoidLineChart, {
  data?: LineChartData;
  /** How a value is written wherever it is read, such as `1 h 22 min`. */
  formatValue?: (value: number) => string;
  /** How the labels of the value axis are written; numbers without it. */
  formatAxis?: (tick: number) => string;
  /** What is read for a value that is `null` in `data`, such as `Not known yet`. */
  missingText?: string;
  height?: number;
  showValue?: boolean;
  showTable?: boolean;
  variant?: 'filled' | 'outline' | 'wireframe';
  interpolation?: 'linear' | 'step';
  hideLegend?: boolean;
  hideLatest?: boolean;
}>('void-line-chart', 'LineChart');

export const DonutChart = wrapWc<VoidDonutChart, {
  data?: DonutChartData;
  /** How a value is written wherever it is read, such as `1 h 22 min`. */
  formatValue?: (value: number) => string;
  /** What is read for a value that is `null` in `data`, such as `Not known yet`. */
  missingText?: string;
  size?: number;
  /** Inner radius as a fraction of the outer radius. */
  inner?: number;
  /** The percent of the arc used by gaps: 1 by default, `0` for none. */
  gaps?: boolean | number;
  variant?: 'filled' | 'outline' | 'wireframe' | 'ticks';
  /** Leave out the list of the segments beside the ring. */
  hideList?: boolean;
  /** Leave out the word under the total. */
  hideTotalLabel?: boolean;
  showValue?: boolean;
  showTable?: boolean;
  showTotal?: boolean;
}>('void-donut-chart', 'DonutChart');

export const Gauge = wrapWc<VoidGauge, {
  data?: GaugeData;
  zones?: GaugeZone[];
  value?: number;
  min?: number;
  max?: number;
  unit?: string;
  size?: number;
  thickness?: number;
  circular?: 'full' | 'semi' | 'triple';
  variant?: 'filled' | 'outline' | 'wireframe';
  hideValue?: boolean;
  showTable?: boolean;
  unitInline?: boolean;
  tickMajor?: number;
  tickMinor?: number;
  hideTickMin?: boolean;
  hideTickMax?: boolean;
  segmentsSort?: 'value' | 'manual';
  gaps?: boolean | number;
}>('void-gauge', 'Gauge');

/**
 * A block of code. Children: optional `CodeTitle` and `CodeCopy` (wrapping one button), then a native
 * `<pre><code>` holding the text or one `CodeLine` per line. Import `@voidable/highlight`
 * once for syntax colours. `onVoidCopy` fires after the code was copied.
 */
export const Code = wrapWc<VoidCode, {
  /** For `@voidable/highlight`, which does the colouring. */
  language?: string;
  lineNumbers?: boolean;
  wrap?: boolean;
} & VoidEvents<{ Copy: { value: string } }>>('void-code', 'Code');

/**
 * A live log. Give it a ref and call `append()` as lines arrive; do not render the lines as children. Children: an
 * optional `LogViewHeader` (`LogViewTitle`, `LogViewSearch` around an `<input type="search">`, `LogViewCount`, and
 * `LogViewPrevious`, `LogViewNext` and `LogViewCopy` each around one button), an empty `LogViewBody`, and an
 * optional `LogViewLatest` around the button that returns to the end. With `follow` in state, set it from
 * `onVoidFollow` and `onVoidUnfollow`.
 */
export const LogView = wrapWc<VoidLogView, {
  follow?: boolean;
  showTime?: boolean;
  copyTime?: boolean;
  maxLines?: number;
  keys?: KeyOverrides | null;
} & VoidEvents<{
  Follow: { reason: LogFollowReason };
  Unfollow: { reason: LogFollowReason };
  Copy: { value: string };
}>>('void-log-view', 'LogView');

/**
 * A diff the application computed. Children: an optional `DiffTitle` and `DiffActions`, then (optionally inside a
 * `DiffBody`, which makes the header stick) one `DiffHunk` per hunk, each holding an optional `DiffHeader` and one
 * `DiffLine` (`kind`, `old`, `new`) per line, or with `layout="split"` one `DiffRow` of two `DiffCell`s (`side`,
 * `kind`, `line`); the changed words in native `<ins>` and `<del>`. `DiffThread` after a line or row holds a review
 * thread you render, `DiffExpand` asks for hidden lines (`onVoidDiffExpand`), `DiffEmpty` says why there are none.
 * Import `@voidable/highlight` once for syntax colours, and give each line its plain text. With `commentable`,
 * `onVoidDiffComment` fires with `{ side, line }`.
 */
export const Diff = wrapWc<VoidDiff, {
  /** For `@voidable/highlight`, which does the colouring. */
  language?: string;
  layout?: 'unified' | 'split';
  lineNumbers?: boolean;
  wrap?: boolean;
  /** Mark changed words by a stronger fill alone, without the underline and the strike-through. */
  hideUnderline?: boolean;
  collapsible?: boolean;
  open?: boolean;
  commentable?: boolean;
} & VoidEvents<{
  DiffComment: { side: 'left' | 'right'; line: number };
  DiffExpand: { direction: 'up' | 'down' | 'all'; start: number | null; end: number | null; hunk: string | null };
  Open: { reason: 'trigger' | 'keyboard' | 'find' };
  Close: { reason: 'trigger' | 'keyboard' };
}>>('void-diff', 'Diff');

export const Reaction = wrapWc<VoidReaction, {
  value?: string;
  pressed?: boolean;
  count?: number | null;
  label?: string;
  disabled?: boolean;
  color?: 'default' | 'error' | 'warning' | 'caution' | 'success' | 'info' | 'notice' | 'highlight';
  size?: 'sm' | 'md' | 'lg';
  variant?: 'outline' | 'filled';
  keys?: KeyOverrides | null;
} & VoidEvents<{ Change: { value: string; pressed: boolean; count: number | null } }>>('void-reaction', 'Reaction');

export const EmojiPicker = wrapWc<VoidEmojiPicker, {
  quick?: string[];
  emojis?: EmojiEntry[] | null;
  custom?: CustomEmojiEntry[];
  manual?: boolean;
  hideSearch?: boolean;
  hideSkinTone?: boolean;
  skinTone?: EmojiSkinTone;
  columns?: number;
  placeholder?: string;
  size?: 'sm' | 'md' | 'lg';
  keys?: KeyOverrides | null;
} & VoidEvents<{
  Select: { value: string; item: HTMLElement; label: string };
  SkinToneChange: { value: EmojiSkinTone };
  Input: { value: string };
  LoadMore: { value: string };
}>>('void-emoji-picker', 'EmojiPicker');

export const StickerPicker = wrapWc<VoidStickerPicker, {
  stickers?: StickerEntry[];
  manual?: boolean;
  hideSearch?: boolean;
  columns?: number;
  placeholder?: string;
  size?: 'sm' | 'md' | 'lg';
  keys?: KeyOverrides | null;
} & VoidEvents<{
  Select: { value: string; item: HTMLElement; label: string };
  Input: { value: string };
  LoadMore: { value: string };
}>>('void-sticker-picker', 'StickerPicker');
