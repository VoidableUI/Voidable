import { html, nothing } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

/* ============================================================
   void-calendar
   ============================================================ */

const calendarMeta: Meta = {
  title: 'Form/Calendar',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Date selection for booking flows, scheduling UIs, and form fields that need calendar input. Supports min/max ranges and locale-aware formatting.',
      },
    },
  },
  argTypes: argTypesFor('void-calendar'),
};

export default calendarMeta;
type Story = StoryObj;

export const Default: Story = {
  render: (args) => html`
    <void-calendar
      value=${args.value || ''}
      min=${args.min || ''}
      max=${args.max || ''}
      ?disabled=${args.disabled}
      size=${args.size || 'md'}
      locale=${args.locale || nothing}
      first-day=${args.firstDay ?? nothing}
    ></void-calendar>
  `,
};

export const WithValue: Story = {
  render: () => html`
    <void-calendar value="2024-06-15"></void-calendar>
  `,
};

export const WithMinMax: Story = {
  render: () => html`
    <void-calendar value="2024-06-15" min="2024-06-05" max="2024-06-25"></void-calendar>
  `,
};

export const MondayStart: Story = {
  render: () => html`
    <void-calendar value="2024-06-15" first-day="1"></void-calendar>
  `,
};

/** Follows the closest `lang` (use the Locale toolbar), or its own `locale`; the week starts where the locale's does. */
export const OwnLocale: Story = {
  render: () => html`
    <void-calendar value="2024-06-15" locale="de-DE"></void-calendar>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; gap: 24px; flex-wrap: wrap;">
      <void-calendar size="sm" value="2024-06-15"></void-calendar>
      <void-calendar size="md" value="2024-06-15"></void-calendar>
      <void-calendar size="lg" value="2024-06-15"></void-calendar>
    </div>
  `,
};

export const Disabled: Story = {
  render: () => html`
    <void-calendar disabled value="2024-06-15"></void-calendar>
  `,
};

/* ============================================================
   void-date-picker
   ============================================================ */

export const DatePickerDefault: Story = {
  // The date picker's own attributes (color, placeholder, format, open) on top of the calendar's.
  argTypes: argTypesFor('void-date-picker'),
  name: 'Date Picker',
  render: (args) => html`
    <void-date-picker aria-label="Start date"
      value=${args.value || ''}
      min=${args.min || ''}
      max=${args.max || ''}
      ?disabled=${args.disabled}
      size=${args.size || 'md'}
      placeholder=${args.placeholder || 'Select date'}
      format=${args.format || 'MM/DD/YYYY'}
      color=${args.color || 'default'}
    ></void-date-picker>
  `,
};

export const DatePickerWithValue: Story = {
  // The date picker's own attributes (color, placeholder, format, open) on top of the calendar's.
  argTypes: argTypesFor('void-date-picker'),
  name: 'Date Picker — With Value',
  render: () => html`
    <void-date-picker aria-label="Start date" value="2024-06-15"></void-date-picker>
  `,
};

export const DatePickerColors: Story = {
  // The date picker's own attributes (color, placeholder, format, open) on top of the calendar's.
  argTypes: argTypesFor('void-date-picker'),
  name: 'Date Picker — Colors',
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 12px; max-width: 300px;">
      <void-date-picker aria-label="Default" color="default" placeholder="Default" value="2024-06-15"></void-date-picker>
      <void-date-picker aria-label="Error" color="error" placeholder="Error" value="2024-06-15"></void-date-picker>
      <void-date-picker aria-label="Warning" color="warning" placeholder="Warning" value="2024-06-15"></void-date-picker>
      <void-date-picker aria-label="Success" color="success" placeholder="Success" value="2024-06-15"></void-date-picker>
      <void-date-picker aria-label="Info" color="info" placeholder="Info" value="2024-06-15"></void-date-picker>
      <void-date-picker aria-label="Notice" color="notice" placeholder="Notice" value="2024-06-15"></void-date-picker>
    </div>
  `,
};

export const DatePickerSizes: Story = {
  // The date picker's own attributes (color, placeholder, format, open) on top of the calendar's.
  argTypes: argTypesFor('void-date-picker'),
  name: 'Date Picker — Sizes',
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 12px; max-width: 300px;">
      <void-date-picker aria-label="Small" size="sm" placeholder="Small"></void-date-picker>
      <void-date-picker aria-label="Medium" size="md" placeholder="Medium"></void-date-picker>
      <void-date-picker aria-label="Large" size="lg" placeholder="Large"></void-date-picker>
    </div>
  `,
};

export const DatePickerCustomFormat: Story = {
  // The date picker's own attributes (color, placeholder, format, open) on top of the calendar's.
  argTypes: argTypesFor('void-date-picker'),
  name: 'Date Picker — DD/MM/YYYY',
  render: () => html`
    <void-date-picker aria-label="DD/MM/YYYY" value="2024-06-15" format="DD/MM/YYYY" placeholder="DD/MM/YYYY"></void-date-picker>
  `,
};

/** In words, in the language of `locale` or of the closest `lang` (use the Locale toolbar). The year shows when it is not the current one. */
export const DatePickerLong: Story = {
  // The date picker's own attributes (color, placeholder, format, open) on top of the calendar's.
  argTypes: argTypesFor('void-date-picker'),
  name: 'Date Picker — In Words',
  render: () => {
    const year = new Date().getFullYear();
    return html`
      <div style="display: flex; flex-direction: column; gap: 12px; max-width: 300px;">
        <void-date-picker aria-label="This year" format="long" value="${year}-03-11"></void-date-picker>
        <void-date-picker aria-label="Next year" format="long" value="${year + 1}-03-11"></void-date-picker>
        <void-date-picker aria-label="German" format="long" locale="de-DE" value="${year + 1}-03-11"></void-date-picker>
        <void-date-picker aria-label="Japanese" format="long" locale="ja-JP" value="${year + 1}-03-11"></void-date-picker>
      </div>
    `;
  },
};

export const DatePickerDisabled: Story = {
  // The date picker's own attributes (color, placeholder, format, open) on top of the calendar's.
  argTypes: argTypesFor('void-date-picker'),
  name: 'Date Picker — Disabled',
  render: () => html`
    <void-date-picker aria-label="Start date" disabled value="2024-06-15"></void-date-picker>
  `,
};

export const DatePickerWithError: Story = {
  // The date picker's own attributes (color, placeholder, format, open) on top of the calendar's.
  argTypes: argTypesFor('void-date-picker'),
  name: 'Date Picker — Error',
  render: () => html`
    <void-date-picker aria-label="Start date" error="This day is taken. Choose another one." value="2024-06-15"></void-date-picker>
  `,
};

export const DatePickerWithConstraints: Story = {
  // The date picker's own attributes (color, placeholder, format, open) on top of the calendar's.
  argTypes: argTypesFor('void-date-picker'),
  name: 'Date Picker — Min/Max',
  render: () => html`
    <void-date-picker aria-label="June only" value="2024-06-15" min="2024-06-01" max="2024-06-30" placeholder="June only"></void-date-picker>
  `,
};
