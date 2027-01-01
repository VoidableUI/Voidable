import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Meter',
  component: 'void-meter',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A bar in several parts with a legend, for how a whole such as a budget or storage is used up. What the parts leave of `max` stays empty.',
      },
    },
  },
  argTypes: argTypesFor('void-meter'),
};

export default meta;
type Story = StoryObj;

const budget = { segments: [{ name: 'Spent', value: 1640 }, { name: 'This desk', value: 640 }] };
const storage = {
  segments: [
    { name: 'Photos', value: 310 },
    { name: 'Videos', value: 240 },
    { name: 'Backups', value: 120 },
    { name: 'Mail', value: 60 },
    { name: 'Documents', value: 40 },
    { name: 'Other', value: 20 },
  ],
};

export const Default: Story = {
  args: { max: 3000, unit: '$', size: 'md', hideLegend: false },
  render: (args) => html`
    <void-meter aria-label="Budget" max=${args.max} unit=${args.unit} size=${args.size} ?hide-legend=${args.hideLegend} .data=${budget}></void-meter>
  `,
};

/** The title and the text at the end are the page's own. */
export const WithTitle: Story = {
  render: () => html`
    <void-stack gap="tight">
      <void-cluster justify="between">
        <span data-void-type="title" id="story-budget">November budget</span>
        <span data-void-type="caption">$720 left after this</span>
      </void-cluster>
      <void-meter aria-labelledby="story-budget" max="3000" unit="$" .data=${budget}></void-meter>
    </void-stack>
  `,
};

/** One part and six, more than the whole, a part of 0, a very small one, and no `max`. */
export const Cases: Story = {
  render: () => html`
    <void-stack>
      <void-meter aria-label="One part" max="3000" unit="$" .data=${{ segments: [{ name: 'Spent', value: 1640 }] }}></void-meter>
      <void-meter aria-label="Six parts" max="1000" unit="GB" .data=${storage}></void-meter>
      <void-meter aria-label="Too much" max="3000" unit="$" .data=${{ segments: [{ name: 'Spent', value: 2600 }, { name: 'This desk', value: 640 }] }}></void-meter>
      <void-meter aria-label="A part of 0 and a small one" max="100000" unit="$" .data=${{ segments: [{ name: 'Spent', value: 40000 }, { name: 'Fees', value: 1 }, { name: 'Refunds', value: 0 }] }}></void-meter>
      <void-meter aria-label="No maximum" .data=${{ segments: [{ name: 'Support', value: 48 }, { name: 'Sales', value: 21 }] }}></void-meter>
    </void-stack>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <void-stack>
      <void-meter aria-label="Small" size="sm" max="3000" unit="$" .data=${budget}></void-meter>
      <void-meter aria-label="Medium" size="md" max="3000" unit="$" .data=${budget}></void-meter>
      <void-meter aria-label="Large" size="lg" max="3000" unit="$" .data=${budget}></void-meter>
    </void-stack>
  `,
};

/** For a page that shows the names and values elsewhere: pointing at a part, or the arrow keys, show them under it. */
export const WithoutLegend: Story = {
  render: () => html`<void-meter hide-legend aria-label="Storage" max="1000" unit="GB" .data=${storage}></void-meter>`,
};
