import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/AttachmentTray',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'The files being attached, one `void-file-chip` each, as a list. It draws nothing while it is empty.',
      },
    },
  },
  argTypes: argTypesFor('void-attachment-tray'),
  render: () => html`
    <void-attachment-tray>
      <void-file-chip value="1" name="screenshot-of-the-settings-page.png" bytes="245760" type="image/png" thumbnail="media/ice.jpg" progress="62" removable></void-file-chip>
      <void-file-chip value="2" name="interview.mp3" bytes="8200000" type="audio/mpeg" progress="" removable></void-file-chip>
      <void-file-chip value="3" name="build.log" bytes="18000" type="text/plain" error="Upload failed" removable></void-file-chip>
      <void-file-chip value="4" name="report.pdf" bytes="1843200" type="application/pdf" removable></void-file-chip>
    </void-attachment-tray>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};
