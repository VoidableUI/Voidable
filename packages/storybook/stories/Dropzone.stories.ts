import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Dropzone',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Takes files dropped on any content, pasted in it or chosen with a button, and hands them over in `void-files`. It keeps no list and uploads nothing.',
      },
    },
  },
  argTypes: argTypesFor('void-dropzone'),
  render: (args) => html`
    <void-dropzone
      accept=${args.accept || '.png,.jpg,.webp,.pdf'}
      max-size=${args.maxSize || 5242880}
      max-files=${args.maxFiles || 10}
      multiple
      paste
      ?disabled=${args.disabled}
      @void-files=${take}
    >
      <void-attachment-tray @void-remove=${remove}></void-attachment-tray>
      <void-compose-input aria-label="Message" placeholder="Drop or paste a file here" @void-submit=${send}>
        <void-compose-input-actions>
          <void-dropzone-trigger><void-button size="sm" variant="ghost">Attach</void-button></void-dropzone-trigger>
          <void-button size="sm" variant="filled" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </void-dropzone>
  `,
};

/** Shows each accepted file in the tray, as an application would while it uploads them. */
function take(e: CustomEvent<{ files: File[] }>): void {
  const tray = (e.currentTarget as HTMLElement).querySelector('void-attachment-tray')!;
  for (const file of e.detail.files) {
    const chip = document.createElement('void-file-chip');
    Object.assign(chip, { name: file.name, bytes: file.size, type: file.type, removable: true });
    if (file.type.startsWith('image/')) chip.thumbnail = URL.createObjectURL(file);
    tray.append(chip);
  }
  syncAllowEmpty(e.currentTarget as HTMLElement);
}

function remove(e: Event): void {
  const zone = (e.currentTarget as HTMLElement).closest('void-dropzone')!;
  (e.target as HTMLElement).remove();
  syncAllowEmpty(zone);
}

/** Sends the files with the message (here: forgets them) once the composer submits, with or without text. */
function send(e: Event): void {
  const zone = (e.currentTarget as HTMLElement).closest('void-dropzone')!;
  zone.querySelector('void-attachment-tray')!.replaceChildren();
  syncAllowEmpty(zone);
}

/** A message may be only files: let the composer send with no text while the tray holds any. */
function syncAllowEmpty(zone: HTMLElement): void {
  const ready = zone.querySelector('void-attachment-tray void-file-chip:not([error])') !== null;
  zone.querySelector('void-compose-input')!.toggleAttribute('allow-empty', ready);
}

export default meta;
type Story = StoryObj;

export const Default: Story = {};

export const Disabled: Story = {
  args: { disabled: true },
};
