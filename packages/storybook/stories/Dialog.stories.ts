import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Dialog',
  component: 'void-dialog',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Modal overlays for confirmations, detail views, and multi-step forms that require user attention before continuing. Traps focus and blocks interaction with the page behind.',
      },
    },
  },
  argTypes: argTypesFor('void-dialog'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => {
    const toggle = (e: Event) => {
      const btn = e.target as HTMLElement;
      const dialog = btn.nextElementSibling as HTMLElement & { open: boolean };
      dialog.open = true;
    };
    const onClose = (e: Event) => {
      (e.target as HTMLElement & { open: boolean }).open = false;
    };
    return html`
      <button @click="${toggle}" style="padding: 0.5rem 1rem; cursor: pointer;">Open Dialog</button>
      <void-dialog @void-close="${onClose}">
        <void-dialog-title>Confirm Action</void-dialog-title>
        <void-dialog-body>
          <p>Are you sure you want to proceed? This action cannot be undone.</p>
        </void-dialog-body>
      </void-dialog>
    `;
  },
};

export const Sizes: Story = {
  render: () => {
    const openDialog = (id: string) => {
      const el = document.getElementById(id) as HTMLElement & { open: boolean };
      if (el) el.open = true;
    };
    const onClose = (e: Event) => {
      (e.target as HTMLElement & { open: boolean }).open = false;
    };
    return html`
      <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
        <button @click="${() => openDialog('dialog-sm')}" style="padding: 0.5rem 1rem; cursor: pointer;">Small</button>
        <button @click="${() => openDialog('dialog-md')}" style="padding: 0.5rem 1rem; cursor: pointer;">Medium</button>
        <button @click="${() => openDialog('dialog-lg')}" style="padding: 0.5rem 1rem; cursor: pointer;">Large</button>
      </div>
      <void-dialog id="dialog-sm" size="sm" @void-close="${onClose}">
        <void-dialog-title>Small Dialog</void-dialog-title>
        <void-dialog-body>
          <p>This is a small dialog (24rem max-width).</p>
        </void-dialog-body>
      </void-dialog>
      <void-dialog id="dialog-md" size="md" @void-close="${onClose}">
        <void-dialog-title>Medium Dialog</void-dialog-title>
        <void-dialog-body>
          <p>This is a medium dialog (32rem max-width).</p>
        </void-dialog-body>
      </void-dialog>
      <void-dialog id="dialog-lg" size="lg" @void-close="${onClose}">
        <void-dialog-title>Large Dialog</void-dialog-title>
        <void-dialog-body>
          <p>This is a large dialog (48rem max-width).</p>
        </void-dialog-body>
      </void-dialog>
    `;
  },
};

export const LongContent: Story = {
  parameters: {
    docs: { description: { story: 'The body scrolls; the title and the actions stay in view.' } },
  },
  render: () => {
    const open = (e: Event) => {
      ((e.currentTarget as HTMLElement).nextElementSibling as HTMLElement & { open: boolean }).open = true;
    };
    const close = (e: Event) => {
      (e.currentTarget as HTMLElement).closest('void-dialog')!.open = false;
    };
    return html`
      <void-button @click="${open}">Open long dialog</void-button>
      <void-dialog>
        <void-dialog-title>Terms of use</void-dialog-title>
        <void-dialog-body>
          ${Array.from({ length: 24 }, (_, i) => html`<p>${i + 1}. The service is provided as described, and either side may end the agreement with thirty days' notice.</p>`)}
        </void-dialog-body>
        <void-dialog-actions>
          <void-button @click="${close}">Decline</void-button>
          <void-button variant="filled" @click="${close}">Accept</void-button>
        </void-dialog-actions>
      </void-dialog>
    `;
  },
};

export const VerticalActions: Story = {
  parameters: {
    docs: { description: { story: 'In a window up to 30rem wide, as on a phone, the actions are full width and below each other in the order written, with the main button last. A button that shows only an icon or a symbol stays small, beside the button after it. `orientation="vertical"` on `<void-dialog-actions>` does the same at any width, for a step with one main action.' } },
  },
  render: () => {
    const open = (e: Event) => {
      ((e.currentTarget as HTMLElement).nextElementSibling as HTMLElement & { open: boolean }).open = true;
    };
    const close = (e: Event) => {
      (e.currentTarget as HTMLElement).closest('void-dialog')!.open = false;
    };
    return html`
      <void-button @click="${open}">Open wizard step</void-button>
      <void-dialog size="sm">
        <void-dialog-title>Connect the antenna</void-dialog-title>
        <void-dialog-body><p>Turn the antenna on and wait for the green light.</p></void-dialog-body>
        <void-dialog-actions orientation="vertical">
          <void-button @click="${close}">Back</void-button>
          <void-button variant="filled" @click="${close}">Continue</void-button>
        </void-dialog-actions>
      </void-dialog>
    `;
  },
};

export const NotClosable: Story = {
  render: () => {
    const toggle = (e: Event) => {
      const btn = e.target as HTMLElement;
      const dialog = btn.nextElementSibling as HTMLElement & { open: boolean };
      dialog.open = true;
    };
    const dismiss = (e: Event) => {
      const btn = e.target as HTMLElement;
      const dialog = btn.closest('void-dialog') as HTMLElement & { open: boolean };
      if (dialog) dialog.open = false;
    };
    return html`
      <button @click="${toggle}" style="padding: 0.5rem 1rem; cursor: pointer;">Open Non-Closable Dialog</button>
      <void-dialog hide-close>
        <void-dialog-title>Required Action</void-dialog-title>
        <void-dialog-body>
          <p>You must complete this action before continuing. Press the button below to confirm.</p>
        </void-dialog-body>
        <void-dialog-actions>
          <button @click="${dismiss}" style="padding: 0.5rem 1rem; cursor: pointer;">I Understand</button>
        </void-dialog-actions>
      </void-dialog>
    `;
  },
};
