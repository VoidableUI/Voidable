import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Lightbox',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The lightbox of `<void-image>` around content you supply (a PDF view, a document, a table): `<void-lightbox-trigger>` around the button that opens it, `<void-lightbox-content>` shown large, `-header` and `-caption` above and below. Elements with the same `lightbox-group` open as one gallery, images too. `void-show` and `void-hide` say when the content is seen; `void-download` (cancelable) lets the app download the file itself.',
      },
    },
  },
  argTypes: argTypesFor('void-lightbox'),
  render: (args) => html`
    <void-lightbox label=${args.label || 'Notes'} download-src=${args.downloadSrc || ''}>
      <void-lightbox-trigger><void-button>Open the notes</void-button></void-lightbox-trigger>
      <void-lightbox-content>
        <div style="padding: var(--void-space-6); max-inline-size: var(--void-measure)">
          <h2 data-void-type="title">Notes from the second pass</h2>
          <p>The city was clear for the whole pass; the ice to the north had moved since Monday.</p>
        </div>
      </void-lightbox-content>
    </void-lightbox>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

/** Pictures and a document in one gallery: press any, then move with the arrow keys or the buttons. */
export const MixedGallery: Story = {
  render: () => html`
    <void-actions>
      <void-image lightbox-group="story">
        <img src="media/city.jpg" width="1600" height="1064" alt="The city" style="width: 10rem" />
        <void-image-header>Ada Lovelace, 10:42</void-image-header>
      </void-image>
      <void-lightbox lightbox-group="story" download-src="media/CREDITS.txt">
        <void-lightbox-trigger><void-button>CREDITS.txt</void-button></void-lightbox-trigger>
        <void-lightbox-header>Grace Hopper, 10:44</void-lightbox-header>
        <void-lightbox-content><iframe src="media/CREDITS.txt" title="CREDITS.txt"></iframe></void-lightbox-content>
        <void-lightbox-caption>Where the photographs come from.</void-lightbox-caption>
      </void-lightbox>
      <void-image lightbox-group="story">
        <img src="media/ice.jpg" width="1600" height="1200" alt="The ice" style="width: 10rem" />
      </void-image>
    </void-actions>
  `,
};

/** Inside the content the arrow keys scroll the table; the buttons browse. */
export const WideContent: Story = {
  render: () => html`
    <void-lightbox label="The week in numbers">
      <void-lightbox-trigger><void-button>The week in numbers</void-button></void-lightbox-trigger>
      <void-lightbox-content>
        <void-table label="Messages per hour">
          <table>
            <thead><tr>${Array.from({ length: 24 }, (_, h) => html`<th scope="col">${String(h).padStart(2, '0')}:00</th>`)}</tr></thead>
            <tbody><tr>${Array.from({ length: 24 }, (_, h) => html`<td>${(h * 37) % 101}</td>`)}</tr></tbody>
          </table>
        </void-table>
      </void-lightbox-content>
    </void-lightbox>
  `,
};

/** A video alone in the content (or a player around one) is fitted whole into the stage, without a scrollbar. */
export const Video: Story = {
  render: () => html`
    <void-actions>
      <void-lightbox label="Storm from orbit">
        <void-lightbox-trigger><void-button>Video</void-button></void-lightbox-trigger>
        <void-lightbox-content><video controls preload="none" width="640" height="360" poster="media/storm.jpg"></video></void-lightbox-content>
      </void-lightbox>
      <void-lightbox label="The Aleutians">
        <void-lightbox-trigger><void-button>Video in a player</void-button></void-lightbox-trigger>
        <void-lightbox-content><void-player><video controls preload="none" width="640" height="427" poster="media/aleutians.jpg"></video></void-player></void-lightbox-content>
      </void-lightbox>
    </void-actions>
  `,
};
