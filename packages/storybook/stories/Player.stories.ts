import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Player',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A frame around a native `<audio controls>` or `<video controls>`. A new `src` goes on from the same position, and `void-expire` asks for one when a signed link needs replacing. Left Arrow and Right Arrow seek by `seek-step` seconds (5 by default) in every browser.',
      },
    },
  },
  argTypes: argTypesFor('void-player'),
};

export default meta;
type Story = StoryObj;

export const Audio: Story = {
  render: () => html`<void-player><audio controls preload="none" aria-label="Interview"></audio></void-player>`,
};

export const Video: Story = {
  render: () => html`
    <void-player>
      <video controls preload="none" width="640" height="360" poster="media/storm.jpg" aria-label="Storm from orbit"></video>
    </void-player>
  `,
};

export const SeekStep: Story = {
  name: 'Seek step',
  render: () => html`<void-player seek-step="10"><audio controls preload="none" aria-label="Lecture"></audio></void-player>`,
};
