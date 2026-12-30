import {
  isComponentNode,
  isWritable,
  ResolvedBinding,
  type ComponentNode,
  type NodeAction,
  type NodeProps,
} from '@a2ui/web_core';
import { html, nothing } from 'lit';
import { Directive, directive, PartType, type ElementPart } from 'lit/directive.js';
import { keyed } from 'lit/directives/keyed.js';
import { a11y, readAccessibility, type A2uiAccessibility } from './accessibility.js';
import { fromNativeValue, toNativeValue, type DateTimeKind } from './datetime.js';
import { renderA2uiIcon } from './icons.js';
import { markdownBlocks, renderInline, renderMarkdownBlocks } from './markdown.js';
import { isSafeMarkdownResult, sanitizeMediaUrl } from './security.js';
import type { A2uiComponentRenderer, A2uiRenderContext, A2uiRendererMap } from './types.js';
import {
  readProps,
  unwrapBoolean,
  unwrapNumber,
  unwrapString,
  unwrapStringArray,
  unwrapValue,
} from './values.js';

export { readProps, unwrapBoolean, unwrapNumber, unwrapString, unwrapStringArray, unwrapValue };

function writeBinding(raw: unknown, nextValue: unknown): void {
  if (raw instanceof ResolvedBinding && isWritable(raw)) {
    raw.set(nextValue);
  }
}

function firstValidationError(props: NodeProps): string {
  const errs = props.validationErrors;
  if (Array.isArray(errs)) {
    for (const msg of errs) {
      if (typeof msg === 'string' && msg.length > 0) return msg;
    }
  }
  return '';
}

/** The message of a failed check that is only a warning or a hint: it does not make the field invalid. */
function validationHint(props: NodeProps): string {
  const results = unwrapValue(props.validationResults);
  if (!Array.isArray(results)) return '';
  for (const result of results as { severity?: string; message?: string }[]) {
    if ((result.severity === 'warning' || result.severity === 'info') && result.message) return result.message;
  }
  return '';
}

class ComponentAttrsDirective extends Directive {
  update(part: ElementPart, [id, path]: [string, string]) {
    if (part.type !== PartType.ELEMENT) return nothing;
    const el = part.element;
    if (el.getAttribute('data-a2ui-id') !== id) el.setAttribute('data-a2ui-id', id);
    if (el.getAttribute('data-a2ui-path') !== path) el.setAttribute('data-a2ui-path', path);
    return nothing;
  }
  render(_id: string, _path: string) {
    return nothing;
  }
}

const componentAttrsDirective = directive(ComponentAttrsDirective);

/**
 * Writes `data-a2ui-id` (the component ID) and `data-a2ui-path` (the data path it is drawn at) on the element it is
 * bound to: the outermost element of a component. Both stay the same in a new surface drawn from the same card.
 */
export function componentAttrs(node: ComponentNode): unknown {
  return componentAttrsDirective(node.componentId, node.dataPath || '/');
}

class SyncValueDirective extends Directive {
  update(part: ElementPart, [value]: [string]) {
    const el = part.element as HTMLElement & { value?: unknown };
    if (el.value !== value) el.value = value;
    return nothing;
  }
  render(_value: string) {
    return nothing;
  }
}

/** Sets `value` also while the control has focus: for a control that is picked from, not typed in. */
const syncValue = directive(SyncValueDirective);

class HelperTextDirective extends Directive {
  private _helper: HTMLElement | null = null;
  update(part: ElementPart, [text]: [string]) {
    const field = part.element;
    if (!text) {
      this._helper?.remove();
      this._helper = null;
      return nothing;
    }
    this._helper ??= field.ownerDocument.createElement('void-field-helper');
    if (this._helper.textContent !== text) this._helper.textContent = text;
    // In front: Lit clears what is behind its marker when it first draws the control. The field shows it after.
    if (!field.contains(this._helper)) field.prepend(this._helper);
    return nothing;
  }
  render(_text: string) {
    return nothing;
  }
}

/**
 * The `<void-field-helper>` of a field, there only while there is a text. Not a conditional in the template: on a
 * surface that got new data the old part then stayed (tests/browser/specs/a2ui-v1.spec.ts).
 */
const helperText = directive(HelperTextDirective);

/**
 * A control in its field. An explicit accessible name replaces the visible label for assistive technology, so the
 * label is then a native one beside the field, which a control with its own `aria-label` is not named by.
 */
function renderField(
  node: ComponentNode,
  ctx: A2uiRenderContext,
  control: (id: string | typeof nothing, access: A2uiAccessibility) => unknown,
): unknown {
  const props = readProps(node);
  const access = readAccessibility(node);
  const label = unwrapString(props.label);
  const error = firstValidationError(props);
  const hint = validationHint(props);
  if (!access.label || !label) {
    return html`<void-field label=${label} error=${error} ${componentAttrs(node)} ${helperText(hint)}>${control(nothing, access)}</void-field>`;
  }
  const id = ctx.elementId(node);
  return html`<div class="void-a2ui-field" ${componentAttrs(node)}>
    <label class="void-field-label" for=${id}>${label}</label>
    <void-field error=${error} ${helperText(hint)}>${control(id, access)}</void-field>
  </div>`;
}

class SyncUnfocusedDirective extends Directive {
  update(part: ElementPart, [propName, value]: [string, unknown]) {
    if (part.type !== PartType.ELEMENT) return nothing;
    const el = part.element as HTMLElement & Record<string, unknown>;
    const doc = el.ownerDocument;
    const active = doc?.activeElement ?? null;
    const isFocused = active === el || (active !== null && el.contains(active));
    if (!isFocused && el[propName] !== value) {
      el[propName] = value;
    }
    return nothing;
  }
  render(_propName: string, _value: unknown) {
    return nothing;
  }
}

const syncUnfocused = directive(SyncUnfocusedDirective);

class WeightStyleDirective extends Directive {
  update(part: ElementPart, [weight]: [number | undefined]) {
    if (part.type !== PartType.ELEMENT) return nothing;
    const el = part.element as HTMLElement;
    if (typeof weight === 'number' && Number.isFinite(weight) && weight > 0) {
      el.style.flexGrow = String(weight);
    } else if (el.style.flexGrow) {
      el.style.removeProperty('flex-grow');
    }
    return nothing;
  }
  render(_weight: number | undefined) {
    return nothing;
  }
}

const applyWeight = directive(WeightStyleDirective);

class AvatarReferrerDirective extends Directive {
  update(part: ElementPart, [policy]: [ReferrerPolicy]) {
    if (part.type !== PartType.ELEMENT) return nothing;
    const host = part.element as HTMLElement;
    queueMicrotask(() => {
      if (!host.isConnected) return;
      const img = host.querySelector('img');
      if (img && img.getAttribute('referrerpolicy') !== policy) {
        img.setAttribute('referrerpolicy', policy);
      }
    });
    return nothing;
  }
  render(_policy: ReferrerPolicy) {
    return nothing;
  }
}

const applyAvatarReferrer = directive(AvatarReferrerDirective);

function childWeight(child: ComponentNode): number | undefined {
  return unwrapNumber(readProps(child).weight);
}

function asChildList(val: unknown): ComponentNode[] {
  const resolved = unwrapValue(val);
  if (!Array.isArray(resolved)) return [];
  return resolved.filter((item): item is ComponentNode => isComponentNode(item));
}

function asSingleChild(val: unknown): ComponentNode | undefined {
  const resolved = unwrapValue(val);
  return isComponentNode(resolved) ? resolved : undefined;
}

function renderMediaUrlOrError(
  rawUrl: unknown,
  ctx: A2uiRenderContext,
  componentId: string,
): string | null {
  const str = unwrapString(rawUrl);
  if (!str) return null;
  const safe = sanitizeMediaUrl(str);
  if (!safe) {
    ctx.reportError({
      code: 'BLOCKED_URL',
      message: ctx.msg('error.blockedUrl'),
      surfaceId: ctx.surfaceId,
      componentId,
    });
  }
  return safe;
}

const HEADING_VARIANTS = new Set(['h1', 'h2', 'h3', 'h4', 'h5']);

const renderText: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const text = unwrapString(props.text);
  const variant = unwrapString(props.variant, 'body');
  const access = a11y(readAccessibility(node));

  let content: unknown = text;
  let blocks: unknown;
  if (ctx.markdownRenderer) {
    const rendered = ctx.markdownRenderer(text, node);
    if (isSafeMarkdownResult(rendered)) {
      content = rendered;
    } else {
      ctx.reportError({
        code: 'UNSAFE_MARKDOWN_RESULT',
        message: 'markdownRenderer must return a DOM Node or Lit TemplateResult',
        surfaceId: ctx.surfaceId,
        componentId: node.componentId,
      });
    }
  } else if (ctx.markdownRenderer === undefined) {
    const parsed = markdownBlocks(text);
    if (HEADING_VARIANTS.has(variant)) content = renderInline(text.trim());
    else if (parsed.length === 1 && parsed[0].type === 'paragraph') content = renderInline(parsed[0].text);
    else if (parsed.length > 0) blocks = renderMarkdownBlocks(parsed);
  }

  if (blocks !== undefined) {
    return html`<div class="void-a2ui-markdown ${variant === 'caption' ? 'void-a2ui-caption' : ''}" ${access} ${componentAttrs(node)}>${blocks}</div>`;
  }
  switch (variant) {
    case 'h1':
      return html`<h1 class="void-a2ui-text" ${access} ${componentAttrs(node)}>${content}</h1>`;
    case 'h2':
      return html`<h2 class="void-a2ui-text" ${access} ${componentAttrs(node)}>${content}</h2>`;
    case 'h3':
      return html`<h3 class="void-a2ui-text" ${access} ${componentAttrs(node)}>${content}</h3>`;
    case 'h4':
      return html`<h4 class="void-a2ui-text" ${access} ${componentAttrs(node)}>${content}</h4>`;
    case 'h5':
      return html`<h5 class="void-a2ui-text" ${access} ${componentAttrs(node)}>${content}</h5>`;
    case 'caption':
      return html`<span class="void-a2ui-caption" ${access} ${componentAttrs(node)}>${content}</span>`;
    default:
      return html`<p class="void-a2ui-text" ${access} ${componentAttrs(node)}>${content}</p>`;
  }
};

const renderImage: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const safeUrl = renderMediaUrlOrError(props.url, ctx, node.componentId);
  if (!safeUrl) return nothing;

  const access = readAccessibility(node);
  const alt = access.label || unwrapString(props.description);
  // The name is the `alt`; the rest goes on the element.
  const rest = a11y({ ...access, label: '' });
  const variant = unwrapString(props.variant, 'mediumFeature');
  const fit = unwrapString(props.fit, 'fill');

  if (variant === 'avatar') {
    return html`<void-avatar
      src=${safeUrl}
      alt=${alt}
      ${applyAvatarReferrer('no-referrer')}
      ${rest}
      ${componentAttrs(node)}
    ></void-avatar>`;
  }

  return html`<img
    class="void-a2ui-image"
    src=${safeUrl}
    alt=${alt}
    referrerpolicy="no-referrer"
    loading="lazy"
    data-a2ui-fit=${fit}
    data-a2ui-variant=${variant}
    ${rest}
    ${componentAttrs(node)}
  />`;
};

const renderIcon: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const svg = renderA2uiIcon(props.name, ctx, node.componentId);
  if (svg === nothing) return nothing;
  const access = readAccessibility(node);
  // Decoration unless the agent names it.
  if (!access.label || access.hidden) return html`<span class="void-a2ui-icon" aria-hidden="true" ${componentAttrs(node)}>${svg}</span>`;
  return html`<span class="void-a2ui-icon" role="img" ${a11y(access)} ${componentAttrs(node)}>${svg}</span>`;
};

const renderVideo: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const safeUrl = renderMediaUrlOrError(props.url, ctx, node.componentId);
  if (!safeUrl) return nothing;
  const safePoster = props.posterUrl
    ? renderMediaUrlOrError(props.posterUrl, ctx, node.componentId)
    : null;

  return html`<video
    class="void-a2ui-video"
    controls
    preload="metadata"
    referrerpolicy="no-referrer"
    src=${safeUrl}
    poster=${safePoster ?? nothing}
    ${a11y(readAccessibility(node))}
    ${componentAttrs(node)}
  ></video>`;
};

const renderAudioPlayer: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const safeUrl = renderMediaUrlOrError(props.url, ctx, node.componentId);
  if (!safeUrl) return nothing;
  const description = unwrapString(props.description);
  const access = readAccessibility(node);

  return html`<figure class="void-a2ui-audio" ${componentAttrs(node)}>
    ${description ? html`<figcaption>${description}</figcaption>` : nothing}
    <audio
      controls
      preload="metadata"
      referrerpolicy="no-referrer"
      src=${safeUrl}
      ${a11y({ ...access, label: access.label || description })}
    ></audio>
  </figure>`;
};

const renderRowOrColumn =
  (cls: 'void-a2ui-row' | 'void-a2ui-column'): A2uiComponentRenderer =>
  (node, ctx, depth) => {
    const props = readProps(node);
    const children = asChildList(props.children);
    const justify = unwrapString(props.justify, 'start');
    const align = unwrapString(props.align, 'stretch');

    return html`<div class=${cls} data-justify=${justify} data-align=${align} ${a11y(readAccessibility(node))} ${componentAttrs(node)}>
      ${children.map((child) =>
        keyed(
          child.id,
          html`<div class="void-a2ui-item" ${applyWeight(childWeight(child))}>
            ${ctx.renderNode(child, depth + 1)}
          </div>`,
        ),
      )}
    </div>`;
  };

const renderList: A2uiComponentRenderer = (node, ctx, depth) => {
  const props = readProps(node);
  const children = asChildList(props.children);
  const direction = unwrapString(props.direction, 'vertical');
  const align = unwrapString(props.align, 'stretch');

  return html`<div
    role="list"
    class="void-a2ui-list"
    data-direction=${direction}
    data-align=${align}
    ${a11y(readAccessibility(node))}
    ${componentAttrs(node)}
  >
    ${children.map((child) =>
      keyed(
        child.id,
        html`<div role="listitem" class="void-a2ui-list-item" ${applyWeight(childWeight(child))}>
          ${ctx.renderNode(child, depth + 1)}
        </div>`,
      ),
    )}
  </div>`;
};

const renderCard: A2uiComponentRenderer = (node, ctx, depth) => {
  const props = readProps(node);
  const child = asSingleChild(props.child);
  return html`<void-card ${a11y(readAccessibility(node))} ${componentAttrs(node)}>
    <void-card-body>${ctx.renderNode(child, depth + 1)}</void-card-body>
  </void-card>`;
};

const renderDivider: A2uiComponentRenderer = (node) => {
  const props = readProps(node);
  const orientation = unwrapString(props.axis, 'horizontal') === 'vertical' ? 'vertical' : 'horizontal';
  return html`<void-divider orientation=${orientation} ${a11y(readAccessibility(node))} ${componentAttrs(node)}></void-divider>`;
};

const renderTabs: A2uiComponentRenderer = (node, ctx, depth) => {
  const props = readProps(node);
  const rawTabs = Array.isArray(props.tabs) ? props.tabs : [];
  const items = rawTabs
    .map((entry, idx) => {
      if (!entry || typeof entry !== 'object') return null;
      const obj = entry as Record<string, unknown>;
      const child = asSingleChild(obj.child);
      return {
        value: child?.componentId ? `${child.componentId}-${idx}` : `tab-${idx}`,
        title: unwrapString(obj.title),
        child,
      };
    })
    .filter((item): item is { value: string; title: string; child: ComponentNode | undefined } => item !== null);

  const initialValue = items[0]?.value ?? '';
  if (items.length === 0) return nothing;

  // The name and description belong to the list of tabs, the rest to the whole.
  const { label, description, live, hidden } = readAccessibility(node);
  return html`<void-tabs value=${initialValue} ${a11y({ label: '', description: '', live, hidden })} ${componentAttrs(node)}>
    <void-tabs-list ${a11y({ label, description, live: '', hidden: false })}>
      ${items.map((item) =>
        keyed(
          `trigger:${item.value}`,
          html`<void-tabs-trigger value=${item.value}>${item.title}</void-tabs-trigger>`,
        ),
      )}
    </void-tabs-list>
    ${items.map((item) =>
      keyed(
        `panel:${item.value}`,
        html`<void-tabs-content value=${item.value}>
          ${ctx.renderNode(item.child, depth + 1)}
        </void-tabs-content>`,
      ),
    )}
  </void-tabs>`;
};

const renderModal: A2uiComponentRenderer = (node, ctx, depth) => {
  const props = readProps(node);
  const trigger = asSingleChild(props.trigger);
  const content = asSingleChild(props.content);
  const access = readAccessibility(node);
  const title = unwrapString(props.title) || access.label || ctx.msg('modal.defaultTitle');
  const open = ctx.isModalOpen(node.id);

  const openModal = (e: Event) => {
    e.stopPropagation();
    ctx.setModalOpen(node.id, true);
  };
  const closeModal = () => {
    ctx.setModalOpen(node.id, false);
  };

  // The label names the dialog (its title), not the trigger, which has a name of its own.
  return html`<div class="void-a2ui-modal" ${a11y({ ...access, label: '', description: '' })} ${componentAttrs(node)}>
    <span class="void-a2ui-modal-trigger" @void-click=${openModal} @click=${openModal}>
      ${ctx.renderNode(trigger, depth + 1)}
    </span>
    <void-dialog
      ?open=${open}
      @void-close=${closeModal}
      ${a11y({ label: '', description: access.description, live: '', hidden: false })}
    >
      <void-dialog-title>${title}</void-dialog-title>
      <void-dialog-body>${ctx.renderNode(content, depth + 1)}</void-dialog-body>
    </void-dialog>
  </div>`;
};

const renderButton: A2uiComponentRenderer = (node, ctx, depth) => {
  const props = readProps(node);
  const child = asSingleChild(props.child);
  const rawVariant = unwrapString(props.variant, 'default');
  const variant =
    rawVariant === 'primary' ? 'filled' : rawVariant === 'borderless' ? 'ghost' : 'outline';
  const disabled = props.isValid === false || unwrapBoolean(props.disabled, false);
  const actionFn = typeof props.action === 'function' ? (props.action as NodeAction) : undefined;

  const onVoidClick = () => {
    if (disabled || !actionFn) return;
    void actionFn();
  };

  return html`<void-button
    variant=${variant}
    ?disabled=${disabled}
    @void-click=${onVoidClick}
    ${a11y(readAccessibility(node))}
    ${componentAttrs(node)}
  >
    ${ctx.renderNode(child, depth + 1)}
  </void-button>`;
};

/** A row count set by the host, or `fallback` for anything but a number of 1 or more. */
const rowCount = (rows: number | null | undefined, fallback: number): number =>
  typeof rows === 'number' && Number.isFinite(rows) && rows >= 1 ? rows : fallback;

const renderTextField: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const variant = unwrapString(props.variant, 'shortText');
  const placeholder = unwrapString(props.placeholder);
  const value = unwrapString(props.value);

  if (variant === 'obscured' && !ctx.allowPasswordFields) {
    ctx.reportError({
      code: 'PASSWORD_FIELD_DISABLED',
      message: ctx.msg('password.blocked'),
      surfaceId: ctx.surfaceId,
      componentId: node.componentId,
    });
    return html`<p class="void-a2ui-notice" role="status" ${componentAttrs(node)}>${ctx.msg('password.blocked')}</p>`;
  }

  const onValueEvent = (e: CustomEvent<{ value?: string }>) => {
    const next = e.detail?.value ?? (e.target as HTMLInputElement | null)?.value ?? '';
    writeBinding(props.value, next);
  };

  if (variant === 'longText') {
    // The catalog has no property for the height: grow with the text, and stop before the box fills the screen.
    // The host may set other bounds. A maximum below the rows is left to void-textarea, which raises it to them.
    return keyed(
      `${node.componentId}:tf:longText`,
      renderField(
        node,
        ctx,
        (id, access) => html`<void-textarea
          id=${id}
          autosize
          rows=${rowCount(ctx.longTextRows, 3)}
          max-rows=${rowCount(ctx.longTextMaxRows, 12)}
          placeholder=${placeholder}
          ${syncUnfocused('value', value)}
          ${a11y(access)}
          @void-input=${onValueEvent}
          @void-change=${onValueEvent}
        ></void-textarea>`,
      ),
    );
  }

  const onKeydown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const next = e.target instanceof HTMLInputElement ? e.target.value : value;
    // Sync the binding first so detail.value and detail.dataModel hold the live text.
    writeBinding(props.value, next);
    if (!ctx.emitSubmit(node.componentId, next)) e.preventDefault();
  };

  const inputType = variant === 'number' ? 'number' : variant === 'obscured' ? 'password' : 'text';
  return keyed(
    `${node.componentId}:tf:${inputType}`,
    renderField(
      node,
      ctx,
      (id, access) => html`<void-input
        id=${id}
        type=${inputType}
        placeholder=${placeholder}
        ${syncUnfocused('value', value)}
        ${a11y(access)}
        @void-input=${onValueEvent}
        @void-change=${onValueEvent}
        @keydown=${onKeydown}
      ></void-input>`,
    ),
  );
};

/** The message of a failed check, for a control that is not in a `void-field`. */
function renderMessages(props: NodeProps): unknown {
  const error = firstValidationError(props);
  if (error) return html`<span class="void-a2ui-error" role="alert">${error}</span>`;
  const hint = validationHint(props);
  return hint ? html`<span class="void-a2ui-hint" role="status">${hint}</span>` : nothing;
}

const renderCheckBox: A2uiComponentRenderer = (node) => {
  const props = readProps(node);
  const label = unwrapString(props.label);
  const checked = unwrapBoolean(props.value, false);
  const messages = renderMessages(props);

  const onChange = (e: CustomEvent<{ checked?: boolean }>) => {
    const next = Boolean(e.detail?.checked);
    writeBinding(props.value, next);
  };

  return keyed(
    `${node.componentId}:cb`,
    html`<div class="void-a2ui-checkbox" ${componentAttrs(node)}>
      <void-checkbox ?checked=${checked} @void-change=${onChange} ${a11y(readAccessibility(node))}>
        <span class="void-a2ui-label">${label}</span>
      </void-checkbox>
      ${messages}
    </div>`,
  );
};

interface NormalizedOption {
  label: string;
  value: string;
}

function readOptions(raw: unknown): NormalizedOption[] {
  const resolved = unwrapValue(raw);
  if (!Array.isArray(resolved)) return [];
  const out: NormalizedOption[] = [];
  for (const item of resolved) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const value = unwrapString(obj.value);
    const label = unwrapString(obj.label, value);
    if (value !== '' || label !== '') {
      out.push({ value, label });
    }
  }
  return out;
}

const renderChoicePicker: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const label = unwrapString(props.label);
  const multiple = unwrapString(props.variant, 'mutuallyExclusive') === 'multipleSelection';
  const chips = unwrapString(props.displayStyle, 'checkbox') === 'chips';
  const filterable = unwrapBoolean(props.filterable);
  const selected = unwrapStringArray(props.value);
  const options = readOptions(props.options);
  const first = selected[0] ?? '';

  const write = (value: unknown) => {
    if (Array.isArray(value)) writeBinding(props.value, value);
    else writeBinding(props.value, typeof value === 'string' && value ? [value] : []);
  };
  const onChange = (e: CustomEvent<{ value?: string | string[] }>) => write(e.detail?.value);

  if (filterable) {
    return keyed(
      `${node.componentId}:cp:${multiple ? 'multiselect' : 'combobox'}`,
      renderField(node, ctx, (id, access) =>
        multiple
          ? html`<void-multiselect id=${id} @void-change=${onChange} ${a11y(access)}>
              <void-multiselect-content>
                ${options.map((opt) =>
                  keyed(
                    opt.value,
                    html`<void-option value=${opt.value} ?selected=${selected.includes(opt.value)}>
                      ${opt.label}
                    </void-option>`,
                  ),
                )}
              </void-multiselect-content>
            </void-multiselect>`
          : html`<void-combobox id=${id} ${syncUnfocused('value', first)} @void-change=${onChange} ${a11y(access)}>
              <void-combobox-content>
                ${options.map((opt) =>
                  keyed(opt.value, html`<void-option value=${opt.value}>${opt.label}</void-option>`),
                )}
              </void-combobox-content>
            </void-combobox>`,
      ),
    );
  }

  // A group is named by its own label, so an explicit name leaves the visible one as text beside it.
  const access = readAccessibility(node);
  const groupLabel = access.label ? '' : label;
  const besideLabel =
    label && (access.label || chips)
      ? html`<span class="void-field-label" aria-hidden="true">${label}</span>`
      : nothing;

  if (chips) {
    // The group's value is a comma-separated list, so the toggles carry positions: an option's value may hold a comma.
    const pressed = options.flatMap((opt, i) => (selected.includes(opt.value) ? [String(i)] : []));
    const onChips = (e: CustomEvent<{ value?: string | string[] }>) => {
      const raw = e.detail?.value ?? [];
      const picked = (Array.isArray(raw) ? raw : raw.split(',')).filter(Boolean).map((i) => options[Number(i)]?.value);
      write(picked.filter((v): v is string => v !== undefined));
    };
    return keyed(
      `${node.componentId}:cp:chips:${multiple}`,
      html`<div class="void-a2ui-choice-group" ${componentAttrs(node)}>
        ${besideLabel}
        <void-toggle-group
          class="void-a2ui-chips"
          size="sm"
          ?multiple=${multiple}
          ${syncValue(pressed.join(','))}
          ${a11y({ ...access, label: access.label || label })}
          @void-change=${onChips}
        >
          ${options.map((opt, i) => keyed(i, html`<void-toggle value=${String(i)}>${opt.label}</void-toggle>`))}
        </void-toggle-group>
        ${renderMessages(props)}
      </div>`,
    );
  }

  if (multiple) {
    return keyed(
      `${node.componentId}:cp:checkbox-group`,
      html`<div class="void-a2ui-choice-group" ${componentAttrs(node)}>
        ${besideLabel}
        <void-checkbox-group
          label=${groupLabel}
          ${syncUnfocused('value', selected)}
          ${a11y(access)}
          @void-change=${onChange}
        >
          ${options.map((opt) =>
            keyed(
              opt.value,
              html`<void-checkbox value=${opt.value} ?checked=${selected.includes(opt.value)}>
                <span class="void-a2ui-label">${opt.label}</span>
              </void-checkbox>`,
            ),
          )}
        </void-checkbox-group>
        ${renderMessages(props)}
      </div>`,
    );
  }

  return keyed(
    `${node.componentId}:cp:radio-group`,
    html`<div class="void-a2ui-choice-group" ${componentAttrs(node)}>
      ${besideLabel}
      <void-radio-group label=${groupLabel} ${syncValue(first)} ${a11y(access)} @void-change=${onChange}>
        ${options.map((opt) =>
          keyed(
            opt.value,
            html`<void-radio value=${opt.value}><span class="void-a2ui-label">${opt.label}</span></void-radio>`,
          ),
        )}
      </void-radio-group>
      ${renderMessages(props)}
    </div>`,
  );
};

const renderSlider: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const min = typeof props.min === 'number' ? props.min : 0;
  const max = typeof props.max === 'number' ? props.max : 100;
  const step =
    typeof props.steps === 'number' && props.steps > 0 && max > min
      ? (max - min) / props.steps
      : 1;
  const value = unwrapNumber(props.value) ?? min;

  const onSliderEvent = (e: CustomEvent<{ value?: number }>) => {
    if (typeof e.detail?.value === 'number') {
      writeBinding(props.value, e.detail.value);
    }
  };

  return keyed(
    `${node.componentId}:slider`,
    renderField(
      node,
      ctx,
      (id, access) => html`<void-slider
        id=${id}
        min=${min}
        max=${max}
        step=${step}
        show-value
        ${syncUnfocused('value', value)}
        ${a11y(access)}
        @void-input=${onSliderEvent}
        @void-change=${onSliderEvent}
      ></void-slider>`,
    ),
  );
};

const renderDateTimeInput: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const enableDate = unwrapBoolean(props.enableDate);
  const enableTime = unwrapBoolean(props.enableTime);
  const iso = unwrapString(props.value);
  const kind: DateTimeKind = enableDate === enableTime ? 'datetime-local' : enableDate ? 'date' : 'time';
  const value = toNativeValue(iso, kind);
  const min = toNativeValue(unwrapString(props.min), kind);
  const max = toNativeValue(unwrapString(props.max), kind);

  const onChange = (e: CustomEvent<{ value?: string }>) => {
    const next = e.detail?.value ?? (e.target as HTMLInputElement | null)?.value ?? '';
    // The same moment stays as the agent wrote it.
    if (next !== value) writeBinding(props.value, fromNativeValue(next, kind, iso));
  };

  return keyed(
    `${node.componentId}:dt:${kind}`,
    renderField(node, ctx, (id, access) =>
      kind === 'date'
        ? html`<void-date-picker
            id=${id}
            min=${min}
            max=${max}
            ${syncUnfocused('value', value)}
            ${a11y(access)}
            @void-change=${onChange}
          ></void-date-picker>`
        : html`<void-input
            id=${id}
            type=${kind}
            ${syncUnfocused('value', value)}
            ${a11y(access, { min, max })}
            @void-input=${onChange}
            @void-change=${onChange}
          ></void-input>`,
    ),
  );
};

export const defaultRenderers: Readonly<A2uiRendererMap> = {
  Text: renderText,
  Image: renderImage,
  Icon: renderIcon,
  Video: renderVideo,
  AudioPlayer: renderAudioPlayer,
  Row: renderRowOrColumn('void-a2ui-row'),
  Column: renderRowOrColumn('void-a2ui-column'),
  List: renderList,
  Card: renderCard,
  Divider: renderDivider,
  Tabs: renderTabs,
  Modal: renderModal,
  Button: renderButton,
  TextField: renderTextField,
  CheckBox: renderCheckBox,
  ChoicePicker: renderChoicePicker,
  Slider: renderSlider,
  DateTimeInput: renderDateTimeInput,
};
