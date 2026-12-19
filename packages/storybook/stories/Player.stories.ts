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
        component: 'A frame around a native `<audio controls>` or `<video controls>`. A new `src` goes on from the same position, and `void-expire` asks for one when a signed link needs replacing. Left Arrow and Right Arrow seek by `seek-step` seconds (5 by default) in every browser. With `lightbox` (or `lightbox-group`) a video gets a button at its top end that shows it large in the lightbox of `<void-image>`, alone or in a gallery with images and `<void-lightbox>` elements. `fullscreen=\"lightbox\"` makes the browser\'s full screen of a video open the lightbox on devices with hover, and `media-session` lets the media keys and the operating system\'s media controls act on a playing player.',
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

/** The button at the top end shows the video large; a press on the video plays it where it is. */
export const Lightbox: Story = {
  render: () => html`
    <void-player lightbox label="Storm from orbit">
      <video controls preload="none" width="640" height="360" poster="media/storm.jpg"></video>
      <void-player-header>Ada Lovelace, 10:42</void-player-header>
      <void-player-caption>A storm seen from orbit.</void-player-caption>
    </void-player>
  `,
};

/** Videos in one gallery with an image: the video pauses when the lightbox moves on. */
export const Gallery: Story = {
  render: () => html`
    <void-actions>
      <void-image lightbox-group="videos">
        <img src="media/city.jpg" width="1600" height="1064" alt="The city at night" style="width: 10rem" />
      </void-image>
      <void-player lightbox-group="videos" label="Storm from orbit" style="--void-player-height: 9rem">
        <video controls preload="none" width="640" height="360" poster="media/storm.jpg"></video>
        <void-player-caption>A storm seen from orbit.</void-player-caption>
      </void-player>
      <void-player lightbox-group="videos" label="The Aleutians" style="--void-player-height: 9rem">
        <video controls preload="none" width="640" height="427" poster="media/aleutians.jpg"></video>
      </void-player>
    </void-actions>
  `,
};

/** On a device with hover the browser's full screen opens the lightbox; `nodownload` stays in `controlslist`. */
export const FullscreenLightbox: Story = {
  name: 'Full screen as the lightbox',
  render: () => html`
    <void-player fullscreen="lightbox" lightbox label="Storm from orbit">
      <video controls controlslist="nodownload" preload="none" width="640" height="360" poster="media/storm.jpg"></video>
    </void-player>
  `,
};

/** While one plays, the media keys and the operating system's controls act on it and show its label. */
export const MediaSession: Story = {
  name: 'Media Session',
  render: () => html`
    <void-stack>
      <void-player media-session label="Interview, part 1"><audio controls preload="none"></audio></void-player>
      <void-player media-session label="Interview, part 2"><audio controls preload="none"></audio></void-player>
    </void-stack>
  `,
};
