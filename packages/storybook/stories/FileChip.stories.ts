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

/** Your own controls, in the chip. Pressing them does not download the file. */
export const WithMenu: Story = {
  render: () => html`
    <void-file-chip name="report.pdf" bytes="1843200" type="application/pdf" href="media/CREDITS.txt">
      <void-file-chip-actions>
        <void-dropdown-menu align="end">
          <void-dropdown-menu-trigger><void-button variant="ghost" size="sm" aria-label="Options for report.pdf"><svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="8" r="1.25"></circle><circle cx="8" cy="8" r="1.25"></circle><circle cx="13" cy="8" r="1.25"></circle></svg></void-button></void-dropdown-menu-trigger>
          <void-dropdown-menu-content>
            <void-dropdown-menu-item value="rename">Rename</void-dropdown-menu-item>
            <void-dropdown-menu-item value="copy-link">Copy link</void-dropdown-menu-item>
            <void-dropdown-menu-separator></void-dropdown-menu-separator>
            <void-dropdown-menu-item value="delete" destructive>Delete</void-dropdown-menu-item>
          </void-dropdown-menu-content>
        </void-dropdown-menu>
      </void-file-chip-actions>
    </void-file-chip>
  `,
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
