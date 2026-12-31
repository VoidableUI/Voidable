import { html } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Form/NumberInput',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Precise numeric entry for quantity selectors, price fields, and settings that need increment/decrement controls. Supports min/max, step, and precision constraints. The buttons are named after the field ("Increase Seats"), so name it with a `void-field`, `label` or `aria-label`.',
      },
    },
  },
  argTypes: argTypesFor('void-number-input'),
  render: (args) => html`
    <void-number-input
      .value=${args.value ?? null}
      min=${ifDefined(args.min)}
      max=${ifDefined(args.max)}
      step=${args.step ?? 1}
      precision=${args.precision ?? -1}
      size=${args.size || 'md'}
      color=${args.color || 'default'}
      controls=${args.controls || 'sides'}
      placeholder=${args.placeholder || ''}
      label=${args.label || 'Number'}
      ?disabled=${args.disabled}
      ?readonly=${args.readonly}
      style="width: 200px;"
    ></void-number-input>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

export const WithMinMax: Story = {
  args: { min: 0, max: 100, value: 50 },
};

export const WithStep: Story = {
  args: { min: 0, max: 10, step: 0.5, precision: 1, value: 5 },
};

export const ControlsRight: Story = {
  args: { controls: 'right', value: 42 },
};

export const ControlsNone: Story = {
  args: { controls: 'none', value: 0, placeholder: 'Enter number...' },
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 12px; width: 200px;">
      <void-number-input size="sm" .value=${0} label="Small"></void-number-input>
      <void-number-input size="md" .value=${0} label="Medium"></void-number-input>
      <void-number-input size="lg" .value=${0} label="Large"></void-number-input>
    </div>
  `,
};

export const Colors: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 12px; width: 200px;">
      <void-number-input color="default" .value=${0} label="Default"></void-number-input>
      <void-number-input color="error" .value=${0} label="Error"></void-number-input>
      <void-number-input color="warning" .value=${0} label="Warning"></void-number-input>
      <void-number-input color="success" .value=${0} label="Success"></void-number-input>
      <void-number-input color="info" .value=${0} label="Info"></void-number-input>
      <void-number-input color="notice" .value=${0} label="Notice"></void-number-input>
    </div>
  `,
};

export const Disabled: Story = {
  args: { disabled: true, value: 42 },
};

export const Readonly: Story = {
  args: { readonly: true, value: 42 },
};

export const WithUnit: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: var(--void-space-4); max-width: 18rem;">
      <void-number-input aria-label="Quantity" value="25" unit="°C" min="-50" max="50"></void-number-input>
      <void-number-input aria-label="Quantity" value="9.99" prefix="$" precision="2" step="0.01"></void-number-input>
      <void-number-input aria-label="Quantity" value="50" unit="%" min="0" max="100"></void-number-input>
      <void-number-input aria-label="Quantity" value="180" unit="°" min="0" max="360" step="15"></void-number-input>
      <void-number-input aria-label="Quantity" value="1200" prefix="€" unit="/mo" precision="0"></void-number-input>
    </div>
  `,
};

export const StepAny: Story = {
  parameters: {
    docs: {
      description: {
        story: '`step="any"` accepts any decimal, like the native input. The stepper buttons and arrow keys then step by 1.',
      },
    },
  },
  render: () => html`
    <void-number-input aria-label="Quantity" step="any" value="2.375" style="max-width: 18rem;"></void-number-input>
  `,
};

export const EmptyAndRequired: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Without a `value` the field is empty (`value` is `null`), submits an empty string and, with `required`, blocks the form as a native number field does. The stepper starts from `min` (or 0) going up and from `max` going down.',
      },
    },
  },
  render: () => html`
    <form @submit=${(e: Event) => e.preventDefault()} style="display: flex; gap: 0.5rem; align-items: center;">
      <void-number-input name="seats" required min="1" max="10" label="Seats" style="width: 200px;"></void-number-input>
      <void-button type="submit">Book</void-button>
    </form>
  `,
};

export const ValueAlignment: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The value starts at the start edge, as in every other field, whatever the `controls`. `--void-number-input-value-align` (`start`, `center` or `end`) moves it: `center` suits a compact quantity stepper, `end` a column of figures. Set it on the element, an ancestor or `:root`.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: var(--void-space-4); max-width: 18rem;">
      <void-input aria-label="Name" value="A text field, for comparison"></void-input>
      <void-number-input label="Start (default)" value="1200" style="width: 100%;"></void-number-input>
      <void-number-input label="End" value="1200" controls="right" style="width: 100%; --void-number-input-value-align: end;"></void-number-input>
      <void-number-input label="Quantity" value="3" min="1" style="width: 8rem; --void-number-input-value-align: center;"></void-number-input>
    </div>
  `,
};

export const InARow: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Straight in a `void-row` or a `void-toolbar`, a field with `min` and `max` is as wide as its longest allowed number. In a `void-field` it is as wide as the other fields.',
      },
    },
  },
  render: () => html`
    <void-rows style="max-width: 32rem;">
      <void-row><void-row-text><span>Retries</span><span data-void-type="caption">Before a pass is given up.</span></void-row-text><void-number-input label="Retries" value="3" min="0" max="999"></void-number-input></void-row>
      <void-row><void-row-text><span>Heater</span><span data-void-type="caption">Lowest temperature.</span></void-row-text><void-number-input label="Heater" value="-12" min="-50" max="50" unit="°C"></void-number-input></void-row>
    </void-rows>
  `,
};
