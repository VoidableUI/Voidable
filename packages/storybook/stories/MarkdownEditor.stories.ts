import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import '@voidable/editor';
import '@voidable/editor/styles.css';

import markup from './editor/page.html?raw';
import sample from './editor/sample.md?raw';
import './editor/page.css';
import { setUp } from './editor/page.js';

const meta: Meta = {
  title: 'Trials/Markdown editor',
  tags: ['!autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A trial: `<void-editor>` from `@voidable/editor`, which is not released yet. It shows Markdown as it looks when finished, and what you do not edit stays the same byte for byte. The toolbar and the list of headings are part of this page and not of the editor.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

// To try it on a phone, open the story by itself: the button at the top right of Storybook has its address.
const page = (readonly: boolean) => () => {
  const root = document.createElement('div');
  root.className = 'editor-page';
  root.innerHTML = markup;
  if (readonly) {
    root.querySelector('#tools')!.remove();
    root.querySelector('#editor')!.setAttribute('readonly', '');
  }
  // On Android the page gets shorter when the keyboard opens, so the bar at the bottom stays above it.
  const viewport = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (viewport && !viewport.content.includes('interactive-widget')) viewport.content += ', interactive-widget=resizes-content';
  setUp(root, { text: sample, pictures: { ice: 'media/ice.jpg' } });
  return root;
};

export const Editing: Story = { name: 'Editing (trial)', render: page(false) };
export const ReadOnly: Story = { name: 'Read-only (trial)', render: page(true) };
