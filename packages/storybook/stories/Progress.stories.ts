import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Progress',
  component: 'void-progress',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Linear progress indicator for file uploads, multi-step form completion, and background tasks. Supports an indeterminate mode for operations with unknown duration.',
      },
    },
  },
  argTypes: argTypesFor('void-progress'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  args: {
    value: 60,
    color: 'default',
    size: 'md',
    indeterminate: false,
  },
  render: (args) => html`
    <void-progress aria-label="Upload progress"
      value=${args.value}
      color=${args.color}
      size=${args.size}
      ?indeterminate=${args.indeterminate}
    ></void-progress>
  `,
};

export const Colors: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 0.75rem; width: 300px;">
      <void-progress aria-label="Upload progress" value="75" color="default"></void-progress>
      <void-progress aria-label="Upload progress" value="60" color="error"></void-progress>
      <void-progress aria-label="Upload progress" value="45" color="warning"></void-progress>
      <void-progress aria-label="Upload progress" value="90" color="success"></void-progress>
      <void-progress aria-label="Upload progress" value="55" color="info"></void-progress>
      <void-progress aria-label="Upload progress" value="30" color="notice"></void-progress>
    </div>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 0.75rem; width: 300px;">
      <void-progress aria-label="Upload progress" value="60" size="sm"></void-progress>
      <void-progress aria-label="Upload progress" value="60" size="md"></void-progress>
      <void-progress aria-label="Upload progress" value="60" size="lg"></void-progress>
    </div>
  `,
};

export const Indeterminate: Story = {
  render: () => html`
    <div style="width: 300px;">
      <void-progress aria-label="Upload progress" indeterminate></void-progress>
    </div>
  `,
};

/** A target or pace mark on the same `0..max` scale as `value`: under, at and over the target, the tones, the sizes, the ends of the scale, and no target. Say what the mark means in `aria-valuetext`. */
export const WithTarget: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 1rem; width: 320px;">
      <void-progress aria-label="Under target" aria-valuetext="30% done, target 60%" value="30" target="60"></void-progress>
      <void-progress aria-label="At target" aria-valuetext="60% done, target 60%" value="60" target="60"></void-progress>
      <void-progress aria-label="Over target" aria-valuetext="85% done, target 60%" value="85" target="60"></void-progress>
      <void-progress aria-label="Budget used" aria-valuetext="40% used, 50% elapsed" value="40" target="50" color="success"></void-progress>
      <void-progress aria-label="Quota used" aria-valuetext="55% used, 70% elapsed" value="55" target="70" color="info"></void-progress>
      <void-progress aria-label="Storage used" aria-valuetext="62% used, 45% elapsed" value="62" target="45" color="warning"></void-progress>
      <void-progress aria-label="Error budget used" aria-valuetext="92% used, 60% elapsed" value="92" target="60" color="error"></void-progress>
      <void-progress aria-label="Small" value="40" target="70" size="sm"></void-progress>
      <void-progress aria-label="Medium" value="40" target="70" size="md"></void-progress>
      <void-progress aria-label="Large" value="40" target="70" size="lg"></void-progress>
      <void-progress aria-label="Target at zero" value="20" target="0"></void-progress>
      <void-progress aria-label="Target at max" value="50" target="100"></void-progress>
      <void-progress aria-label="No target" value="50"></void-progress>
    </div>
  `,
};
