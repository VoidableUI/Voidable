import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';

import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Switch',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Binary toggle for enabling or disabling features, notification preferences, and settings where the effect is immediate and reversible. More discoverable than a checkbox for standalone boolean options.',
      },
    },
  },
  argTypes: argTypesFor('void-switch'),
  render: (args) => html`
    <void-switch aria-label="Email notifications"
      color=${args.color || 'default'}
      size=${args.size || 'md'}
      ?checked=${args.checked}
      ?disabled=${args.disabled}
      ?block=${args.block}
    ></void-switch>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

export const Checked: Story = {
  args: { checked: true },
};

export const Colors: Story = {
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: center;">
      <void-switch aria-label="Email notifications" checked color="default"></void-switch>
      <void-switch aria-label="Email notifications" checked color="error"></void-switch>
      <void-switch aria-label="Email notifications" checked color="warning"></void-switch>
      <void-switch aria-label="Email notifications" checked color="success"></void-switch>
      <void-switch aria-label="Email notifications" checked color="info"></void-switch>
      <void-switch aria-label="Email notifications" checked color="notice"></void-switch>
    </div>
  `,
};

// Off is neutral in every theme and for every `color`; the colour appears when the switch is on.
export const ColorsUnchecked: Story = {
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: center;">
      <void-switch aria-label="Email notifications" color="default"></void-switch>
      <void-switch aria-label="Email notifications" color="error"></void-switch>
      <void-switch aria-label="Email notifications" color="warning"></void-switch>
      <void-switch aria-label="Email notifications" color="success"></void-switch>
      <void-switch aria-label="Email notifications" color="info"></void-switch>
      <void-switch aria-label="Email notifications" color="notice"></void-switch>
    </div>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 16px;">
      <void-switch aria-label="Email notifications" size="sm"></void-switch>
      <void-switch aria-label="Email notifications" size="md"></void-switch>
      <void-switch aria-label="Email notifications" size="lg"></void-switch>
    </div>
  `,
};

export const Disabled: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 16px;">
      <void-switch aria-label="Email notifications" disabled></void-switch>
      <void-switch aria-label="Email notifications" disabled checked></void-switch>
    </div>
  `,
};

export const WithLabel: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; align-items: flex-start; gap: 12px;">
      <void-switch size="sm">Compact alerts</void-switch>
      <void-switch checked>Email notifications</void-switch>
      <void-switch size="lg">Desktop alerts</void-switch>
    </div>
  `,
};

export const Block: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 8px; width: 280px;">
      <void-switch block checked>Email alerts</void-switch>
      <void-switch block size="sm">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="M8 2a4 4 0 0 1 4 4v2.5l1.2 1.8a.5.5 0 0 1-.4.7H3.2a.5.5 0 0 1-.4-.7L4 8.5V6a4 4 0 0 1 4-4Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
          <path d="M6.5 12.5a1.5 1.5 0 0 0 3 0" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
        </svg>
        Quiet mode notifications
      </void-switch>
      <void-switch block>Notify me whenever a scheduled run fails twice in a row</void-switch>
    </div>
  `,
};
