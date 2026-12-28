import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const stickers = [
  { value: 'st_01', label: 'Hello', src: 'media/stickers/hello.svg', category: 'Greetings', keywords: ['hi', 'wave'] },
  { value: 'st_02', label: 'Cat', src: 'media/stickers/cat.svg', category: 'Animals', keywords: ['kitty'] },
  { value: 'st_03', label: 'Coffee', src: 'media/stickers/coffee.svg', still: 'media/stickers/coffee-still.svg', category: 'Food', keywords: ['tea', 'break'] },
  { value: 'st_04', label: 'Rocket', src: 'media/stickers/rocket.svg', keywords: ['launch', 'ship'] },
  { value: 'st_05', label: 'Party', src: 'media/stickers/party.svg', category: 'Greetings', keywords: ['congratulations', 'hooray'] },
  { value: 'st_06', label: 'Heart', src: 'media/stickers/heart.svg', keywords: ['love'] },
];

const meta: Meta = {
  title: 'Components/StickerPicker',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A searchable grid of larger pictures the application supplies (`stickers`), with category tabs and 2D keyboard navigation. Only the pictures in sight load and play.',
      },
    },
  },
  argTypes: argTypesFor('void-sticker-picker'),
  render: (args) => html`
    <void-sticker-picker
      .stickers=${stickers}
      columns=${args.columns ?? 3}
      size=${args.size || 'md'}
      ?hide-search=${args.hideSearch}
      style="max-inline-size: 24rem"
    ></void-sticker-picker>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

export const Small: Story = {
  args: { size: 'sm', columns: 4 },
};

/** Without stickers the picker shows its `<void-sticker-picker-empty>` part, with the application's own button. */
export const Empty: Story = {
  render: () => html`
    <void-sticker-picker style="max-inline-size: 24rem">
      <void-sticker-picker-empty>
        No stickers yet. Upload a picture to add the first one.
        <void-button size="sm">Upload</void-button>
      </void-sticker-picker-empty>
    </void-sticker-picker>
  `,
};

/** Beside the emoji picker, in the tabs of one popover. */
export const BesideEmoji: Story = {
  render: () => html`
    <void-popover close-on-select>
      <void-popover-trigger>
        <void-button>Emoji and stickers</void-button>
      </void-popover-trigger>
      <void-popover-content>
        <void-tabs value="stickers">
          <void-tabs-list aria-label="Kind">
            <void-tabs-trigger value="emoji">Emoji</void-tabs-trigger>
            <void-tabs-trigger value="stickers">Stickers</void-tabs-trigger>
          </void-tabs-list>
          <void-tabs-content value="emoji"><void-emoji-picker></void-emoji-picker></void-tabs-content>
          <void-tabs-content value="stickers">
            <void-sticker-picker .stickers=${stickers}></void-sticker-picker>
          </void-tabs-content>
        </void-tabs>
      </void-popover-content>
    </void-popover>
  `,
};
