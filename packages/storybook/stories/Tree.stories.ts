import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';

import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Tree',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'WAI-ARIA tree view for file trees, directory explorers and nested outlines. Each `<void-tree-item>` holds a `<void-tree-item-label>`, an optional `<void-tree-item-description>` (a second line), an optional `<void-tree-item-meta>` and, for a branch, a `<void-tree-group>` of nested items. Arrow keys move and open, Home and End jump, typing a letter finds an item, Enter or Space select.',
      },
    },
  },
  argTypes: argTypesFor('void-tree'),
  args: { selection: 'single' },
};

export default meta;
type Story = StoryObj;

const width = 'max-inline-size: 20rem;';

export const Files: Story = {
  render: (args) => html`
    <void-tree aria-label="Files" selection=${args.selection ?? 'single'} value="src/components/tree.ts" style=${width}>
      <void-tree-item value="src" open>
        <void-tree-item-label>src</void-tree-item-label>
        <void-tree-group>
          <void-tree-item value="src/components" open>
            <void-tree-item-label>components</void-tree-item-label>
            <void-tree-item-meta>3</void-tree-item-meta>
            <void-tree-group>
              <void-tree-item value="src/components/button.ts"><void-tree-item-label>button.ts</void-tree-item-label></void-tree-item>
              <void-tree-item value="src/components/splitter.ts"><void-tree-item-label>splitter.ts</void-tree-item-label></void-tree-item>
              <void-tree-item value="src/components/tree.ts">
                <void-tree-item-label>tree.ts</void-tree-item-label>
                <void-tree-item-meta><void-badge color="success">new</void-badge></void-tree-item-meta>
              </void-tree-item>
            </void-tree-group>
          </void-tree-item>
          <void-tree-item value="src/index.ts"><void-tree-item-label>index.ts</void-tree-item-label></void-tree-item>
        </void-tree-group>
      </void-tree-item>
      <void-tree-item value="docs">
        <void-tree-item-label>docs</void-tree-item-label>
        <void-tree-group>
          <void-tree-item value="docs/guide.md"><void-tree-item-label>guide.md</void-tree-item-label></void-tree-item>
        </void-tree-group>
      </void-tree-item>
      <void-tree-item value="vendor" disabled><void-tree-item-label>vendor (read only)</void-tree-item-label></void-tree-item>
      <void-tree-item value="package.json"><void-tree-item-label>package.json</void-tree-item-label></void-tree-item>
    </void-tree>
  `,
};

export const ChangedFiles: Story = {
  render: () => html`
    <void-tree aria-label="Changed files" selection="none" style="max-inline-size: 16rem;">
      <void-tree-item value="components" open>
        <void-tree-item-label>packages/theme/src/components</void-tree-item-label>
        <void-tree-item-meta>+128 −4</void-tree-item-meta>
        <void-tree-group>
          <void-tree-item value="tree.css"><void-tree-item-label>tree.css</void-tree-item-label><void-tree-item-meta>+120</void-tree-item-meta></void-tree-item>
          <void-tree-item value="forced-colors.css">
            <void-tree-item-label>a-very-long-file-name-that-is-truncated.css</void-tree-item-label>
            <void-tree-item-meta>+8 −4</void-tree-item-meta>
          </void-tree-item>
        </void-tree-group>
      </void-tree-item>
    </void-tree>
  `,
};

export const TwoLines: Story = {
  render: () => html`
    <void-tree aria-label="Team" value="ada" style="max-inline-size: 18rem;">
      <void-tree-item value="design" open>
        <void-tree-item-label>Design</void-tree-item-label>
        <void-tree-item-description>Brand, product and research</void-tree-item-description>
        <void-tree-item-meta>2</void-tree-item-meta>
        <void-tree-group>
          <void-tree-item value="ada">
            <void-tree-item-label>Ada Okafor</void-tree-item-label>
            <void-tree-item-description>Design lead</void-tree-item-description>
          </void-tree-item>
          <void-tree-item value="ines">
            <void-tree-item-label>Inês Carvalho</void-tree-item-label>
            <void-tree-item-description>Researcher, on leave until the end of the month</void-tree-item-description>
            <void-tree-item-meta><void-badge color="warning">away</void-badge></void-tree-item-meta>
          </void-tree-item>
        </void-tree-group>
      </void-tree-item>
      <void-tree-item value="support">
        <void-tree-item-label>Support</void-tree-item-label>
      </void-tree-item>
    </void-tree>
  `,
};

export const LazyLoading: Story = {
  render: () => {
    const load = (e: Event): void => {
      const { item } = (e as CustomEvent).detail as { item: HTMLElement & { expandable: boolean } };
      if (!item.expandable || item.querySelector('void-tree-group')) return;
      const group = document.createElement('void-tree-group');
      group.innerHTML = ['a.txt', 'b.txt'].map(n => `<void-tree-item value="${n}"><void-tree-item-label>${n}</void-tree-item-label></void-tree-item>`).join('');
      item.append(group);
    };
    return html`
      <void-tree aria-label="Remote files" style=${width}>
        <void-tree-item value="remote" expandable @void-open=${load}><void-tree-item-label>remote (loads on open)</void-tree-item-label></void-tree-item>
      </void-tree>
    `;
  },
};

export const RightToLeft: Story = {
  render: () => html`
    <div dir="rtl">
      <void-tree aria-label="ملفات" style=${width}>
        <void-tree-item value="a" open>
          <void-tree-item-label>مجلد</void-tree-item-label>
          <void-tree-item-meta>2</void-tree-item-meta>
          <void-tree-group>
            <void-tree-item value="b"><void-tree-item-label>ملف أ</void-tree-item-label></void-tree-item>
            <void-tree-item value="c"><void-tree-item-label>ملف ب</void-tree-item-label></void-tree-item>
          </void-tree-group>
        </void-tree-item>
      </void-tree>
    </div>
  `,
};
