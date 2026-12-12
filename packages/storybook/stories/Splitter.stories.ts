import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';

import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Splitter',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Resizable split pane layout with draggable and keyboard-focusable separators (`role="separator"`), min/max clamping, collapsible panes, and nested splits.',
      },
    },
  },
  argTypes: argTypesFor('void-splitter'),
};

export default meta;
type Story = StoryObj;

const boxStyle = 'border: 1px solid var(--void-color-border); border-radius: var(--void-radius-md); height: 220px;';
const paneStyle = 'padding: var(--void-space-4);';

export const Horizontal: Story = {
  render: () => html`
    <void-splitter style=${boxStyle}>
      <void-splitter-item size="35" min="20" max="65" style=${paneStyle}>
        <strong>Navigation</strong>
        <p>Drag the separator or use Left/Right Arrow keys.</p>
      </void-splitter-item>
      <void-splitter-separator></void-splitter-separator>
      <void-splitter-item min="30" style=${paneStyle}>
        <strong>Content</strong>
        <p>Main panel</p>
      </void-splitter-item>
    </void-splitter>
  `,
};

export const Vertical: Story = {
  render: () => html`
    <void-splitter orientation="vertical" style=${boxStyle}>
      <void-splitter-item size="45" min="20" style=${paneStyle}>Top pane</void-splitter-item>
      <void-splitter-separator></void-splitter-separator>
      <void-splitter-item min="20" style=${paneStyle}>Bottom pane</void-splitter-item>
    </void-splitter>
  `,
};

export const ThreePanes: Story = {
  render: () => html`
    <void-splitter style=${boxStyle}>
      <void-splitter-item size="25" min="15" style=${paneStyle}>Files</void-splitter-item>
      <void-splitter-separator></void-splitter-separator>
      <void-splitter-item size="50" min="25" style=${paneStyle}>Editor</void-splitter-item>
      <void-splitter-separator></void-splitter-separator>
      <void-splitter-item size="25" min="15" style=${paneStyle}>Inspector</void-splitter-item>
    </void-splitter>
  `,
};

export const Collapsible: Story = {
  render: () => html`
    <void-splitter style=${boxStyle}>
      <void-splitter-item size="30" min="20" collapsible collapsed-size="0" style=${paneStyle}>
        Collapsible sidebar (press Enter on separator or drag past half of min)
      </void-splitter-item>
      <void-splitter-separator></void-splitter-separator>
      <void-splitter-item style=${paneStyle}>Workspace</void-splitter-item>
    </void-splitter>
  `,
};

export const Nested: Story = {
  render: () => html`
    <void-splitter style="border: 1px solid var(--void-color-border); border-radius: var(--void-radius-md); height: 280px;">
      <void-splitter-item size="30" min="15" style=${paneStyle}>Left sidebar</void-splitter-item>
      <void-splitter-separator></void-splitter-separator>
      <void-splitter-item>
        <void-splitter orientation="vertical" style="height: 100%;">
          <void-splitter-item size="65" min="25" style=${paneStyle}>Document</void-splitter-item>
          <void-splitter-separator></void-splitter-separator>
          <void-splitter-item min="20" style=${paneStyle}>Output</void-splitter-item>
        </void-splitter>
      </void-splitter-item>
    </void-splitter>
  `,
};
