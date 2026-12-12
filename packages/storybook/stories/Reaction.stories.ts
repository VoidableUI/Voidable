import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Reaction',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Pressable reaction pill with an optional count and cancelable `void-change` event.',
      },
    },
  },
  argTypes: argTypesFor('void-reaction'),
  render: (args) => html`
    <void-reaction
      value=${args.value || '👍'}
      count=${args.count ?? 3}
      color=${args.color || 'default'}
      size=${args.size || 'md'}
      variant=${args.variant || 'outline'}
      ?pressed=${args.pressed}
      ?disabled=${args.disabled}
    >👍</void-reaction>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

export const Pressed: Story = {
  args: { pressed: true, count: 4 },
};

export const BarWithPopoverPicker: Story = {
  render: () => html`
    <void-reaction-bar>
      <void-tooltip>
        <void-tooltip-trigger>
          <void-reaction value="👍" count="3" pressed>👍</void-reaction>
        </void-tooltip-trigger>
        <void-tooltip-content>Alice, Bob, Carol</void-tooltip-content>
      </void-tooltip>
      <void-reaction value="🎉" count="1">🎉</void-reaction>
      <void-popover close-on-select>
        <void-popover-trigger>
          <void-button variant="outline" size="sm">+</void-button>
        </void-popover-trigger>
        <void-popover-content>
          <void-emoji-picker quick='["👍","👀","🎉","❤️","🚀","✅"]'></void-emoji-picker>
        </void-popover-content>
      </void-popover>
    </void-reaction-bar>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <void-reaction-bar>
      <void-reaction size="sm" value="👍" count="2" pressed>👍</void-reaction>
      <void-reaction size="md" value="👍" count="2" pressed>👍</void-reaction>
      <void-reaction size="lg" value="👍" count="2" pressed>👍</void-reaction>
    </void-reaction-bar>
  `,
};
