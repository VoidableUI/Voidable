import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';

import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Button',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Triggers actions in forms, dialogs, and toolbars. Supports loading states for async operations and multiple color variants for semantic emphasis.',
      },
    },
  },
  argTypes: argTypesFor('void-button'),
  render: (args) => html`
    <void-button
      variant=${args.variant || 'outline'}
      color=${args.color || 'default'}
      size=${args.size || 'md'}
      ?disabled=${args.disabled}
    >Button</void-button>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

export const Filled: Story = {
  args: { variant: 'filled' },
};

/** The solid button that closes or dismisses something, in the text colour. Never the main action. `color` has no effect on it. */
export const Inverse: Story = {
  args: { variant: 'inverse' },
  render: (args) => html`
    <void-toolbar label="Station">
      <void-button size=${args.size || 'md'}>Open station</void-button>
      <void-button size=${args.size || 'md'}>Refresh</void-button>
      <void-button size=${args.size || 'md'}>Share to channel</void-button>
      <void-button variant=${args.variant} size=${args.size || 'md'} ?disabled=${args.disabled}>Close</void-button>
    </void-toolbar>
  `,
};

/** For a button that is one icon: nothing drawn at rest, a faint fill on hover. With a word on it, it looks like `outline`. */
export const Ghost: Story = {
  args: { variant: 'ghost' },
  render: (args) => html`
    <void-button
      variant=${args.variant}
      color=${args.color || 'default'}
      size=${args.size || 'md'}
      ?disabled=${args.disabled}
      aria-label="Refresh"
    ><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6"/></svg></void-button>
  `,
};

/** The variants share a height and padding at every size, so they line up in a row. */
export const Variants: Story = {
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">
      <void-button variant="filled">Save</void-button>
      <void-button variant="inverse">Close</void-button>
      <void-button>Schedule</void-button>
      <void-button color="error">Delete</void-button>
      <void-button disabled>Disabled</void-button>
      <void-button><a href="#">Link</a></void-button>
      <void-button variant="ghost" aria-label="Refresh">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6"/></svg>
      </void-button>
    </div>
  `,
};

export const ColorsGhost: Story = {
  name: 'Colors (Ghost)',
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">
      <void-button variant="ghost" color="default" aria-label="Default"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6"/></svg></void-button>
      <void-button variant="ghost" color="error" aria-label="Error"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6"/></svg></void-button>
      <void-button variant="ghost" color="warning" aria-label="Warning"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6"/></svg></void-button>
      <void-button variant="ghost" color="success" aria-label="Success"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6"/></svg></void-button>
      <void-button variant="ghost" color="info" aria-label="Info"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6"/></svg></void-button>
      <void-button variant="ghost" color="notice" aria-label="Notice"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6"/></svg></void-button>
    </div>
  `,
};

/** The accent of the theme on an outline button, beside the red one. A filled button has the accent already. */
export const Accent: Story = {
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">
      <void-button color="error">Send back</void-button>
      <void-button color="accent">Approve</void-button>
      <void-button color="accent" disabled>Approve</void-button>
      <void-button variant="filled" color="accent">Approve</void-button>
    </div>
  `,
};

export const Colors: Story = {
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">
      <void-button color="default">Default</void-button>
      <void-button color="error">Error</void-button>
      <void-button color="warning">Warning</void-button>
      <void-button color="success">Success</void-button>
      <void-button color="info">Info</void-button>
      <void-button color="notice">Notice</void-button>
    </div>
  `,
};

export const ColorsFilled: Story = {
  name: 'Colors (Filled)',
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">
      <void-button variant="filled" color="default">Default</void-button>
      <void-button variant="filled" color="error">Error</void-button>
      <void-button variant="filled" color="warning">Warning</void-button>
      <void-button variant="filled" color="success">Success</void-button>
      <void-button variant="filled" color="info">Info</void-button>
      <void-button variant="filled" color="notice">Notice</void-button>
    </div>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 12px;">
      <void-button size="sm">Small</void-button>
      <void-button size="md">Medium</void-button>
      <void-button size="lg">Large</void-button>
    </div>
  `,
};

export const Disabled: Story = {
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">
      <void-button disabled>Disabled Outline</void-button>
      <void-button variant="filled" disabled>Disabled Filled</void-button>
      <void-button variant="inverse" disabled>Disabled Inverse</void-button>
      <void-button color="error" disabled>Disabled Error</void-button>
    </div>
  `,
};

/** `aria-disabled="true"` keeps the button focusable and says why it cannot be used (`aria-describedby`). */
export const DisabledWithReason: Story = {
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">
      <void-button variant="filled" aria-disabled="true" aria-describedby="why-save">Save changes</void-button>
      <void-button aria-disabled="true" aria-describedby="why-save"><a href="#docs">A link</a></void-button>
      <span id="why-save">Change at least one field to save.</span>
    </div>
  `,
};
