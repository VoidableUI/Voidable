import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import '@voidable/a2ui';
import '@voidable/a2ui/styles.css';
import { defaultRenderers, readProps, unwrapString, type A2uiComponentRenderer } from '@voidable/a2ui';

const meta: Meta = {
  title: 'Components/A2UI Surface',
  component: 'void-a2ui-surface',
  parameters: {
    docs: {
      description: {
        component:
          'An A2UI payload drawn with Voidable elements, from the opt-in `@voidable/a2ui` package. A `TextField` with `variant: "longText"` grows with its text from 3 to 12 lines, then scrolls; `long-text-rows` and `long-text-max-rows` on the surface set other bounds.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

const card = (surfaceId: string, label: string, value = '') => [
  {
    version: '1.0',
    createSurface: {
      surfaceId,
      catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
      dataModel: { text: value },
      components: [
        { id: 'root', component: 'Card', child: 'field' },
        { id: 'field', component: 'TextField', label, variant: 'longText', value: { '@path': '/text' } },
      ],
    },
  },
];

export const LongText: Story = {
  render: () => html`
    <void-a2ui-surface
      style="max-width: 36rem"
      .payload=${card('long-text', 'Notes', 'The box is as tall as its text.\n\nWrite more lines\nand it grows,\nup to twelve.')}
    ></void-a2ui-surface>
  `,
};

/** Lower bounds for a tight list, set by the app on the surface. */
export const LongTextRows: Story = {
  render: () => html`
    <void-a2ui-surface
      style="max-width: 36rem"
      long-text-rows="2"
      long-text-max-rows="6"
      .payload=${card('long-text-rows', 'Notes')}
    ></void-a2ui-surface>
  `,
};

/** Enter submits, Shift+Enter starts a new line: the app's choice, made in its own renderer. */
const submitOnEnter: A2uiComponentRenderer = (node, ctx, depth) => {
  const field = defaultRenderers.TextField(node, ctx, depth);
  if (unwrapString(readProps(node).variant) !== 'longText') return field;
  const onKeydown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    ctx.emitSubmit(node.componentId, (e.target as HTMLTextAreaElement).value);
  };
  return html`<div style="display: contents" @keydown=${onKeydown}>${field}</div>`;
};

export const LongTextSubmitOnEnter: Story = {
  render: () => html`
    <void-a2ui-surface
      style="max-width: 36rem"
      .renderers=${{ TextField: submitOnEnter }}
      .payload=${card('submit', 'Message')}
      @void-a2ui-submit=${(e: CustomEvent<{ value: string }>) => {
        (e.currentTarget as HTMLElement).nextElementSibling!.textContent = `Submitted: ${e.detail.value}`;
      }}
    ></void-a2ui-surface>
    <p role="status"></p>
  `,
};
