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
        component: 'A frame around a native `<img>`: a placeholder while it loads, a lightbox over the dimmed page (`lightbox`, or `lightbox-group` for a gallery) with a header and a caption of your own, and `void-expire` when a signed link needs replacing.',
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

/** A long screenshot: a page of numbered lines. */
const longPage = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="2400" viewBox="0 0 400 2400" font-family="sans-serif" font-size="14"><rect width="400" height="2400" fill="white"/>${Array.from({ length: 74 }, (_, i) => `<text x="24" y="${40 + i * 32}">${i + 1}. The log of the flight, entry ${i + 1}</text>`).join('')}</svg>`,
)}`;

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

/** A long screenshot is small when it is whole. In the lightbox: pinch, tap twice, or press + and move with the arrow keys. */
export const LongScreenshot: Story = {
  render: () => html`<void-image lightbox><img src=${longPage} width="400" height="2400" alt="The log of the flight" /></void-image>`,
};

/** What the lightbox shows above and below the picture. On the page neither is visible; press an image. */
export const HeaderAndCaption: Story = {
  render: () => html`
    <void-actions>
      <void-image lightbox-group="message">
        <img src="media/city.jpg" width="1600" height="1064" alt="The city" style="width: 12rem" />
        <void-image-header><void-avatar initials="AL"></void-avatar><span>Ada Lovelace<br><time datetime="2026-12-14T10:42:00Z" data-void-type="caption">10:42</time></span></void-image-header>
        <void-image-caption>The city at night, from the second pass. <a href="#map">Show on the map</a></void-image-caption>
      </void-image>
      <void-image lightbox-group="message">
        <img src="media/ice.jpg" width="1600" height="1200" alt="The ice" style="width: 12rem" />
        <void-image-header><void-avatar size="sm" initials="GH"></void-avatar> Grace Hopper <time datetime="2026-12-14T10:44:00Z">10:44</time></void-image-header>
      </void-image>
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
