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
        component: 'Inline emoji picker over the complete Unicode emoji catalog (nine category tabs, opening on Smileys; search covers every emoji), with optional quick reactions, a skin-tone choice and 2D keyboard navigation.',
      },
    },
  },
  argTypes: argTypesFor('void-emoji-picker'),
  render: (args) => html`
    <void-emoji-picker
      quick='["👍","👀","🎉","❤️","🚀","✅"]'
      columns=${args.columns ?? 8}
      size=${args.size || 'md'}
      skin-tone=${args.skinTone || 'default'}
      ?hide-search=${args.hideSearch}
      ?hide-skin-tone=${args.hideSkinTone}
    ></void-emoji-picker>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

/** Every emoji that takes a skin tone is drawn, and selected, in the chosen tone. */
export const SkinTone: Story = {
  args: { skinTone: 'medium' },
};

/** Searching covers the whole catalog, whichever tab is open. */
export const Search: Story = {
  play: async ({ canvasElement }) => {
    const picker = canvasElement.querySelector('void-emoji-picker') as HTMLElement & { ready: Promise<void>; updateComplete: Promise<unknown> };
    await picker.ready;
    await picker.updateComplete;
    const input = picker.querySelector<HTMLInputElement>('.void-emoji-picker-search')!;
    input.value = 'hand';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  },
};

const pictures = [
  { value: 'em_01', label: ':sun:', src: 'media/emoji/sun.svg', keywords: ['weather', 'bright'] },
  { value: 'em_02', label: ':sprout:', src: 'media/emoji/sprout.svg', keywords: ['plant', 'grow'] },
  { value: 'em_03', label: ':robot:', src: 'media/emoji/robot.svg', keywords: ['bot'] },
  { value: 'em_04', label: ':ghost:', src: 'media/emoji/ghost.svg', keywords: ['boo'] },
];

/** `custom` adds pictures to the catalog, in a tab of their own. The search and `quick` find them. */
export const CustomPictures: Story = {
  render: (args) => html`
    <void-emoji-picker quick='["👍","🎉","em_03"]' .custom=${pictures} size=${args.size || 'md'}></void-emoji-picker>
  `,
  play: async ({ canvasElement }) => {
    const picker = canvasElement.querySelector('void-emoji-picker') as HTMLElement & { ready: Promise<void>; updateComplete: Promise<unknown> };
    await picker.ready;
    await picker.updateComplete;
    picker.querySelector<HTMLElement>('.void-emoji-picker-tab:last-child')!.click();
  },
};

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
