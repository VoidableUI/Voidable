import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';

import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/ListDetail',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A list beside the detail of the item chosen in it. On a narrow screen it is one column: the list or, with `open`, the detail with a Back button. The application sets `open` when the user picks an item; Back fires `void-close` and removes it. Focus and the scroll position of the list move along.',
      },
    },
  },
  argTypes: argTypesFor('void-list-detail'),
  args: { open: true },
};

export default meta;
type Story = StoryObj;

const ORDERS = ['Order 1042', 'Order 1041', 'Order 1040', 'Order 1039'];

/** What an application does: marks the link, renders the detail, sets `open`. */
const choose = (e: Event): void => {
  const link = (e.target as Element).closest<HTMLAnchorElement>('nav a');
  if (!link) return;
  e.preventDefault();
  const host = link.closest('void-list-detail')!;
  for (const a of host.querySelectorAll('nav a')) a.removeAttribute('aria-current');
  link.setAttribute('aria-current', 'page');
  host.querySelector('h2')!.textContent = link.textContent;
  host.open = true;
};

const orders = (open: boolean) => html`
  <void-list-detail ?open=${open} @click=${choose}>
    <void-list-detail-list>
      <nav aria-label="Orders">
        <void-nav-links orientation="vertical">
          ${ORDERS.map((o, i) => html`<a href="#order" aria-current=${i === 0 ? 'page' : 'false'}>${o}</a>`)}
        </void-nav-links>
      </nav>
    </void-list-detail-list>
    <void-list-detail-content>
      <void-list-detail-back><void-button size="sm">Back to orders</void-button></void-list-detail-back>
      <void-stack>
        <h2>${ORDERS[0]}</h2>
        <p>Two items, shipped on Monday.</p>
        <void-actions><void-button>Refund</void-button></void-actions>
      </void-stack>
    </void-list-detail-content>
  </void-list-detail>
`;

/** Narrow the window (or pick a phone in the viewport menu) for one column. */
export const Orders: Story = {
  render: (args) => orders(args.open),
};

export const NothingChosen: Story = {
  render: () => html`
    <void-list-detail>
      <void-list-detail-list>
        <nav aria-label="Orders"><void-nav-links orientation="vertical">${ORDERS.map((o) => html`<a href="#order">${o}</a>`)}</void-nav-links></nav>
      </void-list-detail-list>
      <void-list-detail-content>
        <void-list-detail-back><void-button size="sm">Back to orders</void-button></void-list-detail-back>
        <void-empty><h2>No order open</h2><p>Choose one from the list.</p></void-empty>
      </void-list-detail-content>
    </void-list-detail>
  `,
};

export const RightToLeft: Story = {
  render: () => html`<div dir="rtl">${orders(true)}</div>`,
};
