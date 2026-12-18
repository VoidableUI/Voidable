import {
  isComponentNode,
  isWritable,
  peekValue,
  ResolvedBinding,
  type ComponentNode,
  type NodeAction,
  type NodeProps,
} from '@a2ui/web_core';
import { html, nothing } from 'lit';
import { Directive, directive, PartType, type ElementPart } from 'lit/directive.js';
import { keyed } from 'lit/directives/keyed.js';
import { renderA2uiIcon } from './icons.js';
import { isSafeMarkdownResult, sanitizeMediaUrl } from './security.js';
import type { A2uiComponentRenderer, A2uiRenderContext, A2uiRendererMap } from './types.js';

export function readProps(node: ComponentNode): NodeProps {
  return peekValue(node.props) ?? {};
}

export function unwrapValue<T = unknown>(val: unknown): T | undefined {
  return val instanceof ResolvedBinding ? (val.value as T) : (val as T | undefined);
}

export function unwrapString(val: unknown, fallback = ''): string {
  const v = unwrapValue(val);
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}

export function unwrapBoolean(val: unknown, fallback = false): boolean {
  const v = unwrapValue(val);
  if (typeof v === 'boolean') return v;
  return fallback;
}

export function unwrapNumber(val: unknown): number | undefined {
  const v = unwrapValue(val);
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

export function unwrapStringArray(val: unknown): string[] {
  const v = unwrapValue(val);
  if (!Array.isArray(v)) return [];
  return v.filter((item): item is string => typeof item === 'string');
}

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

const renderText: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const text = unwrapString(props.text);
  const variant = unwrapString(props.variant, 'body');

  let content: unknown = text;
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
  }

  switch (variant) {
    case 'h1':
      return html`<h1 class="void-a2ui-text">${content}</h1>`;
    case 'h2':
      return html`<h2 class="void-a2ui-text">${content}</h2>`;
    case 'h3':
      return html`<h3 class="void-a2ui-text">${content}</h3>`;
    case 'h4':
      return html`<h4 class="void-a2ui-text">${content}</h4>`;
    case 'h5':
      return html`<h5 class="void-a2ui-text">${content}</h5>`;
    case 'caption':
      return html`<span class="void-a2ui-caption">${content}</span>`;
    default:
      return html`<p class="void-a2ui-text">${content}</p>`;
  }
};

const renderImage: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const safeUrl = renderMediaUrlOrError(props.url, ctx, node.componentId);
  if (!safeUrl) return nothing;

  const alt = unwrapString(props.description);
  const variant = unwrapString(props.variant, 'mediumFeature');
  const fit = unwrapString(props.fit, 'fill');

  if (variant === 'avatar') {
    return html`<void-avatar
      src=${safeUrl}
      alt=${alt}
      ${applyAvatarReferrer('no-referrer')}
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
  />`;
};

const renderIcon: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const svg = renderA2uiIcon(props.name, ctx, node.componentId);
  if (svg === nothing) return nothing;
  return html`<span class="void-a2ui-icon" aria-hidden="true">${svg}</span>`;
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
  ></video>`;
};

const renderAudioPlayer: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const safeUrl = renderMediaUrlOrError(props.url, ctx, node.componentId);
  if (!safeUrl) return nothing;
  const description = unwrapString(props.description);

  return html`<figure class="void-a2ui-audio">
    ${description ? html`<figcaption>${description}</figcaption>` : nothing}
    <audio controls preload="metadata" referrerpolicy="no-referrer" src=${safeUrl}></audio>
  </figure>`;
};

const renderRowOrColumn =
  (cls: 'void-a2ui-row' | 'void-a2ui-column'): A2uiComponentRenderer =>
  (node, ctx, depth) => {
    const props = readProps(node);
    const children = asChildList(props.children);
    const justify = unwrapString(props.justify, 'start');
    const align = unwrapString(props.align, 'stretch');

    return html`<div class=${cls} data-justify=${justify} data-align=${align}>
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
  return html`<void-card>
    <void-card-body>${ctx.renderNode(child, depth + 1)}</void-card-body>
  </void-card>`;
};

const renderDivider: A2uiComponentRenderer = (node) => {
  const props = readProps(node);
  const orientation = unwrapString(props.axis, 'horizontal') === 'vertical' ? 'vertical' : 'horizontal';
  return html`<void-divider orientation=${orientation}></void-divider>`;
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

  return html`<void-tabs value=${initialValue}>
    <void-tabs-list>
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
  const title = unwrapString(props.title) || ctx.msg('modal.defaultTitle');
  const open = ctx.isModalOpen(node.id);

  const openModal = (e: Event) => {
    e.stopPropagation();
    ctx.setModalOpen(node.id, true);
  };
  const closeModal = () => {
    ctx.setModalOpen(node.id, false);
  };

  return html`<div class="void-a2ui-modal">
    <span class="void-a2ui-modal-trigger" @void-click=${openModal} @click=${openModal}>
      ${ctx.renderNode(trigger, depth + 1)}
    </span>
    <void-dialog ?open=${open} @void-close=${closeModal}>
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

  return html`<void-button variant=${variant} ?disabled=${disabled} @void-click=${onVoidClick}>
    ${ctx.renderNode(child, depth + 1)}
  </void-button>`;
};

const renderTextField: A2uiComponentRenderer = (node, ctx) => {
  const props = readProps(node);
  const variant = unwrapString(props.variant, 'shortText');
  const label = unwrapString(props.label);
  const placeholder = unwrapString(props.placeholder);
  const value = unwrapString(props.value);
  const error = firstValidationError(props);

  if (variant === 'obscured' && !ctx.allowPasswordFields) {
    ctx.reportError({
      code: 'PASSWORD_FIELD_DISABLED',
      message: ctx.msg('password.blocked'),
      surfaceId: ctx.surfaceId,
      componentId: node.componentId,
    });
    return html`<p class="void-a2ui-notice" role="status">${ctx.msg('password.blocked')}</p>`;
  }

  const onValueEvent = (e: CustomEvent<{ value?: string }>) => {
    const next = e.detail?.value ?? (e.target as HTMLInputElement | null)?.value ?? '';
    writeBinding(props.value, next);
  };

  if (variant === 'longText') {
    return keyed(
      `${node.componentId}:tf:longText`,
      html`<void-field label=${label} error=${error}>
        <void-textarea
          placeholder=${placeholder}
          ${syncUnfocused('value', value)}
          @void-input=${onValueEvent}
          @void-change=${onValueEvent}
        ></void-textarea>
      </void-field>`,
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
    html`<void-field label=${label} error=${error}>
      <void-input
        type=${inputType}
        placeholder=${placeholder}
        ${syncUnfocused('value', value)}
        @void-input=${onValueEvent}
        @void-change=${onValueEvent}
        @keydown=${onKeydown}
      ></void-input>
    </void-field>`,
  );
};

const renderCheckBox: A2uiComponentRenderer = (node) => {
  const props = readProps(node);
  const label = unwrapString(props.label);
  const checked = unwrapBoolean(props.value, false);
  const error = firstValidationError(props);

  const onChange = (e: CustomEvent<{ checked?: boolean }>) => {
    const next = Boolean(e.detail?.checked);
    writeBinding(props.value, next);
  };

  return keyed(
    `${node.componentId}:cb`,
    html`<div class="void-a2ui-checkbox">
      <void-checkbox ?checked=${checked} @void-change=${onChange}>
        <span class="void-a2ui-label">${label}</span>
      </void-checkbox>
      ${error ? html`<span class="void-a2ui-error" role="alert">${error}</span>` : nothing}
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

const renderChoicePicker: A2uiComponentRenderer = (node) => {
  const props = readProps(node);
  const label = unwrapString(props.label);
  const variant = unwrapString(props.variant, 'mutuallyExclusive');
  const displayStyle = unwrapString(props.displayStyle, 'checkbox');
  const filterable = Boolean(props.filterable);
  const selected = unwrapStringArray(props.value);
  const options = readOptions(props.options);
  const error = firstValidationError(props);

  const multiple = variant === 'multipleSelection';
  const mode = multiple
    ? filterable || displayStyle === 'chips'
      ? 'multiselect'
      : 'checkbox-group'
    : filterable
      ? 'combobox'
      : 'select';

  if (mode === 'multiselect') {
    const onChange = (e: CustomEvent<{ value?: string[] }>) => {
      writeBinding(props.value, Array.isArray(e.detail?.value) ? e.detail.value : []);
    };
    return keyed(
      `${node.componentId}:cp:multiselect`,
      html`<void-field label=${label} error=${error}>
        <void-multiselect @void-change=${onChange}>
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
        </void-multiselect>
      </void-field>`,
    );
  }

  if (mode === 'checkbox-group') {
    const onChange = (e: CustomEvent<{ value?: string[] }>) => {
      writeBinding(props.value, Array.isArray(e.detail?.value) ? e.detail.value : []);
    };
    return keyed(
      `${node.componentId}:cp:checkbox-group`,
      html`<div class="void-a2ui-choice-group">
        <void-checkbox-group
          label=${label}
          ${syncUnfocused('value', selected)}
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
        ${error ? html`<span class="void-a2ui-error" role="alert">${error}</span>` : nothing}
      </div>`,
    );
  }

  const first = selected[0] ?? '';

  if (mode === 'combobox') {
    const onChange = (e: CustomEvent<{ value?: string }>) => {
      const next = e.detail?.value;
      writeBinding(props.value, next ? [next] : []);
    };
    return keyed(
      `${node.componentId}:cp:combobox`,
      html`<void-field label=${label} error=${error}>
        <void-combobox ${syncUnfocused('value', first)} @void-change=${onChange}>
          <void-combobox-content>
            ${options.map((opt) =>
              keyed(opt.value, html`<void-option value=${opt.value}>${opt.label}</void-option>`),
            )}
          </void-combobox-content>
        </void-combobox>
      </void-field>`,
    );
  }

  const onSelectChange = (e: CustomEvent<{ value?: string }>) => {
    const next = e.detail?.value;
    writeBinding(props.value, next ? [next] : []);
  };
  return keyed(
    `${node.componentId}:cp:select`,
    html`<void-field label=${label} error=${error}>
      <void-select ${syncUnfocused('value', first)} @void-change=${onSelectChange}>
        <select>
          ${options.map((opt) =>
            keyed(
              opt.value,
              html`<option value=${opt.value} ?selected=${opt.value === first}>
                ${opt.label}
              </option>`,
            ),
          )}
        </select>
      </void-select>
    </void-field>`,
  );
};

const renderSlider: A2uiComponentRenderer = (node) => {
  const props = readProps(node);
  const label = unwrapString(props.label);
  const min = typeof props.min === 'number' ? props.min : 0;
  const max = typeof props.max === 'number' ? props.max : 100;
  const step =
    typeof props.steps === 'number' && props.steps > 0 && max > min
      ? (max - min) / props.steps
      : 1;
  const value = unwrapNumber(props.value) ?? min;
  const error = firstValidationError(props);

  const onSliderEvent = (e: CustomEvent<{ value?: number }>) => {
    if (typeof e.detail?.value === 'number') {
      writeBinding(props.value, e.detail.value);
    }
  };

  return keyed(
    `${node.componentId}:slider`,
    html`<void-field label=${label} error=${error}>
      <void-slider
        min=${min}
        max=${max}
        step=${step}
        show-value
        ${syncUnfocused('value', value)}
        @void-input=${onSliderEvent}
        @void-change=${onSliderEvent}
      ></void-slider>
    </void-field>`,
  );
};

const renderDateTimeInput: A2uiComponentRenderer = (node) => {
  const props = readProps(node);
  const label = unwrapString(props.label);
  const enableDate = Boolean(props.enableDate);
  const enableTime = Boolean(props.enableTime);
  const value = unwrapString(props.value);
  const min = unwrapString(props.min);
  const max = unwrapString(props.max);
  const error = firstValidationError(props);

  const onChange = (e: CustomEvent<{ value?: string }>) => {
    const next = e.detail?.value ?? (e.target as HTMLInputElement | null)?.value ?? '';
    writeBinding(props.value, next);
  };

  if (enableDate && !enableTime) {
    return keyed(
      `${node.componentId}:dt:date`,
      html`<void-field label=${label} error=${error}>
        <void-date-picker
          min=${min}
          max=${max}
          ${syncUnfocused('value', value)}
          @void-change=${onChange}
        ></void-date-picker>
      </void-field>`,
    );
  }

  const inputType = !enableDate && enableTime ? 'time' : 'datetime-local';
  return keyed(
    `${node.componentId}:dt:${inputType}`,
    html`<void-field label=${label} error=${error}>
      <void-input
        type=${inputType}
        ${syncUnfocused('value', value)}
        @void-input=${onChange}
        @void-change=${onChange}
      ></void-input>
    </void-field>`,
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
