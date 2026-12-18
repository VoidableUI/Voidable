import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';

import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Toolbar',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A row or column of controls that is one tab stop: `role="toolbar"`, roving tabindex, Arrow keys, Home and End between its buttons, toggles and links. Text fields and selects keep their own tab stop. It is also the row of search, filters and actions above a table.',
      },
    },
  },
  argTypes: argTypesFor('void-toolbar'),
  args: { orientation: 'horizontal', label: 'Formatting' },
  render: (args) => html`
    <void-toolbar orientation=${args.orientation} label=${args.label}>
      <void-toggle size="sm" aria-label="Bold"><i class="ti ti-bold"></i></void-toggle>
      <void-toggle size="sm" aria-label="Italic"><i class="ti ti-italic"></i></void-toggle>
      <void-toggle size="sm" aria-label="Underline"><i class="ti ti-underline"></i></void-toggle>
      <void-divider orientation=${args.orientation === 'vertical' ? 'horizontal' : 'vertical'}></void-divider>
      <void-button variant="ghost" size="sm" aria-label="Bulleted list"><i class="ti ti-list"></i></void-button>
      <void-button variant="ghost" size="sm" aria-label="Numbered list"><i class="ti ti-list-numbers"></i></void-button>
      <void-divider orientation=${args.orientation === 'vertical' ? 'horizontal' : 'vertical'}></void-divider>
      <void-button variant="ghost" size="sm" aria-label="Insert link"><i class="ti ti-link"></i></void-button>
    </void-toolbar>
  `,
};

export default meta;
type Story = StoryObj;

/** A formatting toolbar: toggles, ghost buttons and vertical dividers between groups. */
export const Formatting: Story = {};

export const Vertical: Story = { args: { orientation: 'vertical', label: 'Tools' } };

/** In right-to-left text Arrow Left moves to the next control. */
export const RightToLeft: Story = {
  render: () => html`
    <div dir="rtl">
      <void-toolbar label="Formatting">
        <void-toggle size="sm" aria-label="Bold"><i class="ti ti-bold"></i></void-toggle>
        <void-toggle size="sm" aria-label="Italic"><i class="ti ti-italic"></i></void-toggle>
        <void-divider orientation="vertical"></void-divider>
        <void-button variant="ghost" size="sm" aria-label="Insert link"><i class="ti ti-link"></i></void-button>
      </void-toolbar>
    </div>
  `,
};

/** `keys` rebinds an action; here Home and End are switched off and the letters j and k move. */
export const Keys: Story = {
  render: () => html`
    <void-toolbar label="Formatting" keys='{"first":[],"last":[],"next":["ArrowRight","j"],"previous":["ArrowLeft","k"]}'>
      <void-button variant="ghost" size="sm" aria-label="Undo"><i class="ti ti-arrow-back-up"></i></void-button>
      <void-button variant="ghost" size="sm" aria-label="Redo"><i class="ti ti-arrow-forward-up"></i></void-button>
      <void-button variant="ghost" size="sm" aria-label="Clear formatting"><i class="ti ti-clear-formatting"></i></void-button>
    </void-toolbar>
  `,
};

/** Search, filters, a count and list actions above a table. Fields keep their own tab stop. */
export const FilterRow: Story = {
  render: () => html`
    <void-page>
      <void-section>
        <void-toolbar label="Station filters">
          <void-input type="search" placeholder="Search stations" aria-label="Search stations"></void-input>
          <void-select aria-label="Station region">
            <select>
              <option>All regions</option>
              <option>Arctic</option>
              <option>Southern</option>
            </select>
          </void-select>
          <void-select aria-label="Station state">
            <select>
              <option>Any state</option>
              <option>Online</option>
              <option>Degraded</option>
            </select>
          </void-select>
          <void-spacer></void-spacer>
          <span>3 of 44</span>
          <void-button variant="ghost">Export</void-button>
        </void-toolbar>
        <void-table aria-label="Stations">
          <table>
            <thead>
              <tr><th>Station</th><th>State</th><th data-numeric>Passes</th><th></th></tr>
            </thead>
            <tbody>
              <tr>
                <td><void-row-text><span>Svalbard 1</span><span data-void-type="caption">Arctic</span></void-row-text></td>
                <td><void-state color="success">Online</void-state></td>
                <td data-numeric>212</td>
                <td><void-actions justify="end"><void-button variant="ghost" size="sm">Open</void-button></void-actions></td>
              </tr>
              <tr>
                <td><void-row-text><span>Tromsø 2</span><span data-void-type="caption">Arctic</span></void-row-text></td>
                <td><void-state color="warning">Degraded</void-state></td>
                <td data-numeric>96</td>
                <td><void-actions justify="end"><void-button variant="ghost" size="sm">Open</void-button></void-actions></td>
              </tr>
              <tr>
                <td><void-row-text><span>Troll</span><span data-void-type="caption">Southern</span></void-row-text></td>
                <td><void-state color="error">Offline</void-state></td>
                <td data-numeric>0</td>
                <td><void-actions justify="end"><void-button variant="ghost" size="sm">Open</void-button></void-actions></td>
              </tr>
            </tbody>
          </table>
        </void-table>
      </void-section>
    </void-page>
  `,
};
