import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Image',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A frame around a native `<img>`: a placeholder while it loads, a lightbox (`lightbox`, or `lightbox-group` for a gallery), and `void-expire` when a signed link needs replacing.',
      },
    },
  },
  argTypes: argTypesFor('void-image'),
  render: (args) => html`
    <void-image ?lightbox=${args.lightbox ?? true} lightbox-group=${args.lightboxGroup || ''} download-src=${args.downloadSrc || ''}>
      <img src="media/city.jpg" width="1600" height="1064" alt="A city at night seen from orbit" />
    </void-image>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

export const Frame: Story = {
  args: { lightbox: false },
};

/** Press one, then move with the arrow keys. */
export const Gallery: Story = {
  render: () => html`
    <void-actions>
      ${[
        ['media/city.jpg', 'The city', 1064],
        ['media/ice.jpg', 'The ice', 1200],
      ].map(([src, alt, height]) => html`<void-image lightbox-group="story"><img src=${src} width="1600" height=${height} alt=${alt} style="width: 12rem" /></void-image>`)}
    </void-actions>
  `,
};

/** The Download link in the lightbox has an address of its own. */
export const DownloadAddress: Story = {
  args: { downloadSrc: 'media/city.jpg?disposition=attachment' },
};

export const Failed: Story = {
  render: () => html`<void-image lightbox><img src="data:image/png;base64,AA" width="320" height="200" alt="A screenshot that is gone" /></void-image>`,
};
