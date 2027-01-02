import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Navigation/Stepper',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Step progress indicator for multi-stage wizards, onboarding flows, and checkout sequences that need to show the user where they are and how many steps remain.',
      },
    },
  },
  argTypes: argTypesFor('void-stepper'),
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  args: { value: 1, steps: 'Details,Payment,Confirm' },
  render: (args) => html`<void-stepper value=${args.value} steps=${args.steps}></void-stepper>`,
};

export const FirstStep: Story = {
  render: () => html`<void-stepper value=${0} steps=${'Account,Billing,Confirm,Done'}></void-stepper>`,
};

export const LastStep: Story = {
  render: () => html`<void-stepper value=${3} steps=${'Account,Billing,Confirm,Done'}></void-stepper>`,
};

export const TwoSteps: Story = {
  render: () => html`<void-stepper value=${1} steps=${'Start,Finish'}></void-stepper>`,
};

export const ManySteps: Story = {
  render: () => html`<void-stepper value=${2} steps=${'One,Two,Three,Four,Five,Six'}></void-stepper>`,
};

export const Bar: Story = {
  parameters: {
    docs: {
      description: {
        story: '`variant="bar"` is for the state of something in little height: a flat bar per step with its name below. Finished and current steps are filled, and the current name is stronger than the others.',
      },
    },
  },
  render: () => html`<void-stepper variant="bar" value=${1} steps=${'Ordered,Packed,Shipped,Delivered'} aria-label="Delivery"></void-stepper>`,
};

export const BarNarrow: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Where a name needs more than two lines or one of its words is wider than its bar, only the name of the current step shows, with its place. The width of the stepper decides, not that of the window; a screen reader still hears every name.',
      },
    },
  },
  render: () => html`<div style="max-width: 15rem">
    <void-stepper variant="bar" value=${4} steps=${'Received,Checked,Approved,Scheduled,Printing,Cooling,Inspected,Packed,Delivered'} aria-label="Order"></void-stepper>
  </div>`,
};

export const NamesWithCommas: Story = {
  parameters: { docs: { description: { story: 'Names that hold a comma are written as a JSON array.' } } },
  render: () => html`<void-stepper variant="bar" value=${1} steps='["Packed, labelled", "Sent, with tracking", "Delivered"]' aria-label="Delivery"></void-stepper>`,
};

export const AsAList: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The stepper shows progress: it is a list named "Progress" with `aria-current="step"` on the current step, not a navigation landmark. When the steps are links or buttons the user moves between, write them inside your own `<nav aria-label="...">`.',
      },
    },
  },
  render: () => html`<void-stepper value=${1} steps=${'Details,Payment,Confirm'}></void-stepper>`,
};
