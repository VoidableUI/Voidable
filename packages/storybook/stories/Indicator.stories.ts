import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Indicator',
  component: 'void-indicator',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A count, or a small dot that says only that something is new, on the corner of a button, an icon or an avatar. The colour of a dot is decoration: if the kind of news matters, write a word or use a `<void-badge>` with a text. Whether somebody is online is the `status` of an avatar, or `<void-status-dot>`. Say what is new with `aria-label`, such as `aria-label="New comments"`; without one a dot is only "notification" to a screen reader.',
      },
    },
  },
  argTypes: argTypesFor('void-indicator'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`<void-indicator aria-label="New comments"></void-indicator>`,
};

export const WithCount: Story = {
  render: () => html`<void-indicator count="5"></void-indicator>`,
};

export const Colors: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 1.5rem; flex-wrap: wrap;">
      <void-indicator color="default" aria-label="New comments"></void-indicator>
      <void-indicator color="error" aria-label="New comments"></void-indicator>
      <void-indicator color="warning" aria-label="New comments"></void-indicator>
      <void-indicator color="success" aria-label="New comments"></void-indicator>
      <void-indicator color="info" aria-label="New comments"></void-indicator>
      <void-indicator color="notice" aria-label="New comments"></void-indicator>
    </div>
  `,
};

export const Ping: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 1.5rem;">
      <void-indicator color="success" ping aria-label="New comments"></void-indicator>
      <void-indicator color="error" ping aria-label="New comments"></void-indicator>
      <void-indicator color="info" ping count="3"></void-indicator>
    </div>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 1.5rem;">
      <void-indicator size="sm" color="error" aria-label="New comments"></void-indicator>
      <void-indicator size="md" color="error" aria-label="New comments"></void-indicator>
      <void-indicator size="lg" color="error" aria-label="New comments"></void-indicator>
    </div>
  `,
};

export const OnButton: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 2rem; flex-wrap: wrap;">
      <void-indicator color="error" count="3">
        <void-button variant="outline">Notifications</void-button>
      </void-indicator>
      <void-indicator color="success" ping aria-label="New messages">
        <void-button variant="outline">Messages</void-button>
      </void-indicator>
      <void-indicator color="warning" count="12">
        <void-button>Inbox</void-button>
      </void-indicator>
    </div>
  `,
};

export const Positions: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 3rem; flex-wrap: wrap; padding: 1rem;">
      <void-indicator color="error" placement="top-right" aria-label="New comments">
        <void-button variant="outline">Top Right</void-button>
      </void-indicator>
      <void-indicator color="error" placement="top-left" aria-label="New comments">
        <void-button variant="outline">Top Left</void-button>
      </void-indicator>
      <void-indicator color="error" placement="bottom-right" aria-label="New comments">
        <void-button variant="outline">Bottom Right</void-button>
      </void-indicator>
      <void-indicator color="error" placement="bottom-left" aria-label="New comments">
        <void-button variant="outline">Bottom Left</void-button>
      </void-indicator>
    </div>
  `,
};
