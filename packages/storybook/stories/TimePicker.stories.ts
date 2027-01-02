import { html, nothing } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Form/Time Picker',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A field for a time of day, shown with a 12 or a 24 hour clock. A button opens a list of times; any minute can be typed.',
      },
    },
  },
  argTypes: argTypesFor('void-time-picker'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: (args) => html`
    <void-time-picker aria-label="Start time"
      value=${args.value || ''}
      min=${args.min || ''}
      max=${args.max || ''}
      step=${args.step || 30}
      hour-cycle=${args['hour-cycle'] || nothing}
      ?disabled=${args.disabled}
      size=${args.size || 'md'}
      placeholder=${args.placeholder || nothing}
      color=${args.color || 'default'}
    ></void-time-picker>
  `,
};

export const Clocks: Story = {
  render: () => html`
    <void-split>
      <void-field label="12 hours"><void-time-picker value="20:45" hour-cycle="h12"></void-time-picker></void-field>
      <void-field label="24 hours"><void-time-picker value="20:45" hour-cycle="h23"></void-time-picker></void-field>
    </void-split>
  `,
};

export const WithDate: Story = {
  render: () => html`
    <void-split>
      <void-field label="Date"><void-date-picker value="2026-11-24"></void-date-picker></void-field>
      <void-field label="Time"><void-time-picker value="20:45" step="15"></void-time-picker></void-field>
    </void-split>
  `,
};

export const MinMax: Story = {
  name: 'Min/Max',
  render: () => html`
    <void-time-picker aria-label="Pick-up" min="09:00" max="17:30" step="15"></void-time-picker>
  `,
};

export const WithError: Story = {
  render: () => html`
    <void-time-picker aria-label="Start time" value="20:45" error="This time is taken. Choose another one."></void-time-picker>
  `,
};

export const Disabled: Story = {
  render: () => html`
    <void-time-picker aria-label="Start time" value="20:45" disabled></void-time-picker>
  `,
};
