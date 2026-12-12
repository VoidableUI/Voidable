import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/EmojiPicker',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Inline emoji picker with optional quick reactions, search, category tabs, and 2D keyboard navigation.',
      },
    },
  },
  argTypes: argTypesFor('void-emoji-picker'),
  render: (args) => html`
    <void-emoji-picker
      quick='["👍","👀","🎉","❤️","🚀","✅"]'
      columns=${args.columns ?? 8}
      size=${args.size || 'md'}
      ?hide-search=${args.hideSearch}
    ></void-emoji-picker>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

export const InsidePopover: Story = {
  render: () => html`
    <void-popover close-on-select>
      <void-popover-trigger>
        <void-button>Pick emoji</void-button>
      </void-popover-trigger>
      <void-popover-content>
        <void-emoji-picker quick='["👍","👀","🎉","❤️","🚀","✅"]'></void-emoji-picker>
      </void-popover-content>
    </void-popover>
  `,
};
