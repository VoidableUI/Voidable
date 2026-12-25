import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/FileChip',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'One file: uploading while `progress` is set, failed while `error` is set, otherwise ready, and a download link with an `href`.',
      },
    },
  },
  argTypes: argTypesFor('void-file-chip'),
  render: (args) => html`
    <void-file-chip
      name=${args.name || 'report.pdf'}
      bytes=${args.bytes ?? 1843200}
      type=${args.type || ''}
      thumbnail=${args.thumbnail || ''}
      progress-text=${args.progressText || ''}
      error=${args.error || ''}
      href=${args.href || ''}
      .progress=${args.progress ?? null}
      ?removable=${args.removable}
      ?hide-retry=${args.hideRetry}
    ></void-file-chip>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

export const Download: Story = {
  args: { href: 'media/CREDITS.txt' },
};

/** The name is shortened; the whole of it appears on keyboard focus and on hover. */
export const LongName: Story = {
  args: { name: 'quarterly-report-of-the-northern-region-with-all-appendices.pdf', href: 'media/CREDITS.txt' },
};

export const Uploading: Story = {
  args: { progress: 40, removable: true },
};

/** Every byte is sent; the server is still storing the file. */
export const Finishing: Story = {
  args: { progress: 100, progressText: 'Finishing…', removable: true },
};

export const Failed: Story = {
  args: { error: 'Connection lost', removable: true },
};

/** A long message wraps; the chip keeps its width. */
export const LongError: Story = {
  args: { error: 'The file is larger than the 25 MB this conversation accepts. Compress it or send a link.', removable: true },
};

export const Kinds: Story = {
  render: () => html`
    <void-actions>
      ${['photo.png', 'song.mp3', 'clip.mp4', 'notes.txt', 'report.pdf', 'backup.zip', 'model.bin'].map(
        (name) => html`<void-file-chip name=${name} bytes="245760"></void-file-chip>`,
      )}
    </void-actions>
  `,
};
