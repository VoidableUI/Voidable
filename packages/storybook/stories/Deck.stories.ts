import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';

import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Deck',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A stage that shows one `<void-deck-item>` at a time. Set `value` to the `name` of an item and the deck glides straight to it: forward when it comes later in the document, backward when earlier (`direction` overrides). Items not shown stay in the page, hidden and inert, so form fields keep what was typed. The `[autofocus]` control of the item that comes in receives the focus.',
      },
    },
  },
  argTypes: argTypesFor('void-deck'),
  args: { direction: 'auto' },
};

export default meta;
type Story = StoryObj;

/** Buttons with `data-go` set the value of the deck they sit in. */
const go = (e: Event): void => {
  const button = (e.target as Element).closest<HTMLElement>('[data-go]');
  const deck = button?.closest('void-deck');
  if (button && deck) deck.setAttribute('value', button.dataset.go!);
};

const flow = (direction: string) => html`
  <void-deck value="name" direction=${direction} style="max-inline-size: 28rem;" @click=${go}>
    <void-deck-item name="name">
      <void-stack>
        <h2>What should we call you?</h2>
        <void-field label="Name"><void-input autofocus></void-input></void-field>
        <void-actions><void-button variant="filled" data-go="size">Next</void-button></void-actions>
      </void-stack>
    </void-deck-item>
    <void-deck-item name="size">
      <void-stack>
        <h2>How big is your team?</h2>
        <p>Choosing one moves on at once.</p>
        <void-actions>
          <void-button data-go="plan" autofocus>Just me</void-button>
          <void-button data-go="plan">2 to 10</void-button>
          <void-button data-go="plan">More</void-button>
        </void-actions>
        <void-actions><void-button variant="ghost" data-go="name">Back</void-button></void-actions>
      </void-stack>
    </void-deck-item>
    <void-deck-item name="plan">
      <void-stack>
        <h2>Pick a plan</h2>
        <void-radio-group aria-label="Plan" value="hobby">
          <void-radio value="hobby">Hobby</void-radio>
          <void-radio value="team">Team</void-radio>
        </void-radio-group>
        <void-actions>
          <void-button variant="ghost" data-go="size">Back</void-button>
          <void-button variant="filled" data-go="done">Finish</void-button>
        </void-actions>
      </void-stack>
    </void-deck-item>
    <void-deck-item name="done">
      <void-stack>
        <h2>All set</h2>
        <p>Your workspace is ready.</p>
        <void-actions><void-button variant="ghost" data-go="name" autofocus>Start over</void-button></void-actions>
      </void-stack>
    </void-deck-item>
  </void-deck>
`;

export const GuidedFlow: Story = {
  render: (args) => flow(args.direction ?? 'auto'),
};

export const RightToLeft: Story = {
  render: () => html`<div dir="rtl">${flow('auto')}</div>`,
};

export const Light: Story = {
  render: () => html`<div data-theme="light" style="background: var(--void-color-bg); color: var(--void-color-text); padding: var(--void-gap-group);">${flow('auto')}</div>`,
};

export const Dark: Story = {
  render: () => html`<div data-theme="dark" style="background: var(--void-color-bg); color: var(--void-color-text); padding: var(--void-gap-group);">${flow('auto')}</div>`,
};
