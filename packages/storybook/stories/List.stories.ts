import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';

import { toast } from '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/List',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Structured item lists for menus, option sets, and content feeds where items benefit from consistent spacing and optional dividers.',
      },
    },
  },
  argTypes: argTypesFor('void-list'),
  render: (args) => html`
    <void-list ?dividers=${args.dividers}>
      <void-list-item>Item one</void-list-item>
      <void-list-item>Item two</void-list-item>
      <void-list-item>Item three</void-list-item>
    </void-list>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

export const Dividers: Story = {
  render: () => html`
    <void-list dividers>
      <void-list-item>Item one</void-list-item>
      <void-list-item>Item two</void-list-item>
      <void-list-item>Item three</void-list-item>
    </void-list>
  `,
};

export const Interactive: Story = {
  render: () => html`
    <void-list aria-label="Items">
      <void-list-item interactive>Clickable item one</void-list-item>
      <void-list-item interactive>Clickable item two</void-list-item>
      <void-list-item interactive>Clickable item three</void-list-item>
    </void-list>
  `,
};

export const Selected: Story = {
  render: () => html`
    <void-list aria-label="Items">
      <void-list-item interactive>Item one</void-list-item>
      <void-list-item interactive selected>Item two (selected)</void-list-item>
      <void-list-item interactive>Item three</void-list-item>
    </void-list>
  `,
};

export const Disabled: Story = {
  render: () => html`
    <void-list aria-label="Items">
      <void-list-item interactive>Item one</void-list-item>
      <void-list-item interactive disabled>Item two (disabled)</void-list-item>
      <void-list-item interactive>Item three</void-list-item>
    </void-list>
  `,
};

export const WithLinks: Story = {
  render: () => html`
    <void-list>
      <void-list-item interactive><a href="#one">Order 1041</a></void-list-item>
      <void-list-item interactive selected><a href="#two">Order 1042</a></void-list-item>
      <void-list-item interactive><a href="#three">Order 1043</a></void-list-item>
    </void-list>
  `,
};

export const WithCountsAndButtons: Story = {
  render: () => {
    const icon = (d: string) => html`<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d=${d} /></svg>`;
    return html`
      <void-list aria-label="Projects" style="max-width: 360px;">
        ${['general', 'field-reports-from-the-northern-stations'].map((name, i) => html`
          <void-list-item interactive ?selected=${i === 0}>
            <void-button size="sm" variant="ghost" aria-label="Collapse ${name}">${icon('M6 9l6 6 6-6')}</void-button>
            <a href="#${name}" style="color: inherit; text-decoration: none; margin-inline-end: auto;">${name}</a>
            <void-badge variant="outline">${i ? 128 : 3}</void-badge>
            <void-button size="sm" variant="ghost" aria-label="More for ${name}">${icon('M5 12h.01M12 12h.01M19 12h.01')}</void-button>
          </void-list-item>
        `)}
      </void-list>
    `;
  },
};

export const WithDividersAndStates: Story = {
  render: () => html`
    <void-list dividers aria-label="Items" style="max-width: 320px;">
      <void-list-item interactive>Normal item</void-list-item>
      <void-list-item interactive selected>Selected item</void-list-item>
      <void-list-item interactive disabled>Disabled item</void-list-item>
      <void-list-item interactive>Another item</void-list-item>
    </void-list>
  `,
};

/** Archives or deletes the row a button of it was pressed in, with a finger, a mouse or the keyboard, and offers to undo it. */
function removeRow(e: Event) {
  const button = (e.target as Element).closest<HTMLElement>('void-list-item-action button');
  if (!button) return;
  const row = button.closest('void-list-item')!;
  const place = document.createComment('');
  const next = row.nextElementSibling ?? row.previousElementSibling;
  if (row.contains(document.activeElement)) next?.querySelector('a')?.focus();
  row.replaceWith(place);
  toast({
    description: button.dataset.done!,
    actions: [{ label: 'Undo', onClick: (_event, message) => { place.replaceWith(row); message.close(); } }],
  });
}

/** Slide a row with a finger, point at it with a mouse, or move the focus into it. */
export const Actions: Story = {
  render: () => html`
    <void-list dividers aria-label="Messages" @click=${removeRow}>
      ${[
        ['PP', 'Priya Patel', 'Weekend schedule. Can you cover Saturday morning?', '8:31 AM'],
        ['AE', 'Ann Example', 'Question about my order.', '8:15 AM'],
        ['AC', 'Alex Chen', 'Lunch on Friday.', 'Dec 28'],
      ].map(([initials, name, subject, time]) => html`
        <void-list-item>
          <void-identity>
            <void-avatar initials=${initials} aria-hidden="true"></void-avatar>
            <void-row-text>
              <span><a href="#message">${name}</a></span>
              <span data-void-type="caption">${subject}</span>
            </void-row-text>
          </void-identity>
          <void-list-item-meta>${time}</void-list-item-meta>
          <void-list-item-action side="start" color="success">
            <button type="button" data-done="Archived"><i class="ti ti-archive" aria-hidden="true"></i> Archive</button>
          </void-list-item-action>
          <void-list-item-action side="end" color="error">
            <button type="button" data-done="Deleted"><i class="ti ti-trash" aria-hidden="true"></i> Delete</button>
          </void-list-item-action>
        </void-list-item>
      `)}
    </void-list>
  `,
};
