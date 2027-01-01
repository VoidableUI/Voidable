import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Badge',
  component: 'void-badge',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A small chip for a count or a category, such as "Beta". For a state, use `void-state`: a dot and a word.',
      },
    },
  },
  argTypes: argTypesFor('void-badge'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  args: {
    color: 'default',
    size: 'md',
  },
  render: (args) => html`
    <void-badge color=${args.color} size=${args.size}>42</void-badge>
  `,
};

export const Colors: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
      <void-badge color="default">Default</void-badge>
      <void-badge color="error">Error</void-badge>
      <void-badge color="warning">Warning</void-badge>
      <void-badge color="success">Success</void-badge>
      <void-badge color="info">Info</void-badge>
      <void-badge color="notice">Notice</void-badge>
      <void-badge color="highlight">Highlight</void-badge>
    </div>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 0.75rem;">
      <void-badge size="sm">9</void-badge>
      <void-badge size="md">42</void-badge>
      <void-badge size="lg">New</void-badge>
    </div>
  `,
};

export const WithIcon: Story = {
  render: () => html`
    <div style="display: flex; align-items: baseline; gap: 0.75rem;">
      <void-badge variant="outline" color="success"><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7.5h8v6H4zM5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5"/></svg> Private</void-badge>
      <void-badge variant="outline"><void-status-dot status="online"></void-status-dot> 12 online</void-badge>
      <void-badge color="success">Private <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7.5h8v6H4zM5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5"/></svg></void-badge>
    </div>
  `,
};
