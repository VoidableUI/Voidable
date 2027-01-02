import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Tag',
  component: 'void-tag',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Compact label for categories, status chips, and applied filter indicators. Use the removable variant in filter bars and multiselect chips where users need to dismiss individual tags. The remove button is named after the tag ("Remove Open"). The remove button fires a bubbling, cancelable `void-remove`: call `preventDefault()` to keep the tag and remove it from your own list state.',
      },
    },
  },
  argTypes: argTypesFor('void-tag'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  args: {
    color: 'default',
    removable: false,
    size: 'md',
  },
  render: (args) => html`
    <void-tag color=${args.color} ?removable=${args.removable} size=${args.size}>Feature</void-tag>
  `,
};

export const Colors: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
      <void-tag color="default">Default</void-tag>
      <void-tag color="error">Error</void-tag>
      <void-tag color="warning">Warning</void-tag>
      <void-tag color="success">Success</void-tag>
      <void-tag color="info">Info</void-tag>
      <void-tag color="notice">Notice</void-tag>
    </div>
  `,
};

export const ColorFromTheName: Story = {
  parameters: { docs: { description: { story: '`color="auto"` picks one of five colours from the text, or from `color-key`. `color="neutral"` is grey, for a count.' } } },
  render: () => html`
    <void-cluster>
      <void-tag color="auto">payload</void-tag>
      <void-tag color="auto">weather</void-tag>
      <void-tag color="auto">tag-42</void-tag>
      <void-tag color="auto">orbit</void-tag>
      <void-tag color="auto" removable>antenna</void-tag>
      <void-tag color="neutral">+2</void-tag>
    </void-cluster>
  `,
};

export const LongNames: Story = {
  parameters: { docs: { description: { story: 'A longer name ends in "…". The whole of it shows with the pointer, and while a link in the tag has keyboard focus. `--void-tag-width` changes the limit.' } } },
  render: () => html`
    <void-cluster>
      <void-tag color="auto">ground-station-maintenance</void-tag>
      <void-tag color="auto"><a href="#scheduled">scheduled-maintenance-window</a></void-tag>
      <void-tag color="auto" style="--void-tag-width: 6rem">ground-station-maintenance</void-tag>
    </void-cluster>
  `,
};

export const PickedColor: Story = {
  parameters: { docs: { description: { story: '`--void-tag-color` takes a colour that a person picked. The words keep its hue and are made lighter or darker until they can be read.' } } },
  render: () => html`
    <void-stack>
      <void-cluster>
        <void-tag id="picked-tag" style="--void-tag-color: #1e3a8a">dark blue</void-tag>
        <void-tag style="--void-tag-color: #fde68a">light yellow</void-tag>
        <void-tag style="--void-tag-color: #808080">grey</void-tag>
      </void-cluster>
      <void-color-picker value="#1e3a8a" aria-label="Color of the first tag"
        @void-change=${(event: CustomEvent<{ value: string }>) => document.getElementById('picked-tag')?.style.setProperty('--void-tag-color', event.detail.value)}></void-color-picker>
    </void-stack>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 0.75rem;">
      <void-tag size="sm">Small</void-tag>
      <void-tag size="md">Medium</void-tag>
      <void-tag size="lg">Large</void-tag>
    </div>
  `,
};

export const Removable: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
      <void-tag removable>Default</void-tag>
      <void-tag color="error" removable>Error</void-tag>
      <void-tag color="warning" removable>Warning</void-tag>
      <void-tag color="success" removable>Success</void-tag>
      <void-tag color="info" removable>Info</void-tag>
      <void-tag color="notice" removable>Notice</void-tag>
    </div>
  `,
};

export const InAList: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Inside an element with `role="list"` (or a `void-list`) each tag is a list item; on its own a tag has no role.',
      },
    },
  },
  render: () => html`
    <div role="list" aria-label="Applied filters" style="display: flex; gap: 0.5rem;">
      <void-tag removable>Open</void-tag>
      <void-tag removable>Assigned to me</void-tag>
    </div>
  `,
};
