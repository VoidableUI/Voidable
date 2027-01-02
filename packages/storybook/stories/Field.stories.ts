import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Form/Field',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Form field wrapper that pairs an input with its label, helper text, and error message. Use it to ensure consistent spacing and accessible association in any form.',
      },
    },
  },
  argTypes: argTypesFor('void-field'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: (args) => html`
    <void-field label=${args.label || 'Email'} ?required=${args.required} error=${args.error || ''}>
      <void-input placeholder="Enter your email..." type="email"></void-input>
      <void-field-helper>We will never share your email.</void-field-helper>
    </void-field>
  `,
};

export const WithError: Story = {
  render: () => html`
    <void-field label="Username" error="Username is already taken" required>
      <void-input placeholder="Choose a username..."></void-input>
    </void-field>
  `,
};

/** Every choice control takes the error edge too: the box, the circles, the track of a switch and the thumb of a slider. */
export const ChoicesWithError: Story = {
  render: () => html`
    <div style="display: grid; gap: 24px;">
      <void-field label="Plan" error="Choose another plan">
        <void-radio-group name="plan" value="pro">
          <void-radio value="basic">Basic</void-radio>
          <void-radio value="pro">Pro</void-radio>
        </void-radio-group>
      </void-field>
      <void-field label="Terms" error="Accept the terms to continue">
        <void-checkbox name="terms">I accept the terms</void-checkbox>
      </void-field>
      <void-field label="Public access" error="Not available on this plan">
        <void-switch checked></void-switch>
      </void-field>
      <void-field label="Volume" error="Too loud">
        <void-slider value="80"></void-slider>
      </void-field>
    </div>
  `,
};

/**
 * What the browser's own validation draws: press Send with the fields empty, and each gets the red edge and the
 * browser's message below it until it is filled in. No `error` is set.
 */
export const InvalidAfterSend: Story = {
  render: () => html`
    <form style="display: grid; gap: 24px;" @submit=${(e: Event) => e.preventDefault()}>
      <void-field label="Email" required>
        <void-input name="email" type="email" required></void-input>
        <void-field-helper>We send the receipt here.</void-field-helper>
      </void-field>
      <void-field label="Seats" required>
        <void-number-input name="seats" min="1" required></void-number-input>
      </void-field>
      <void-field label="Plan" required>
        <void-combobox name="plan" required>
          <void-combobox-content>
            <void-option value="basic">Basic</void-option>
            <void-option value="pro">Pro</void-option>
          </void-combobox-content>
        </void-combobox>
      </void-field>
      <void-field label="Start date" required>
        <void-date-picker name="start" required></void-date-picker>
      </void-field>
      <void-checkbox name="terms" required>I accept the terms</void-checkbox>
      <void-actions><void-button type="submit" variant="filled">Send</void-button></void-actions>
    </form>
  `,
};

export const Required: Story = {
  render: () => html`
    <void-field label="Full Name" required>
      <void-input placeholder="John Doe"></void-input>
      <void-field-helper>Enter your legal name</void-field-helper>
    </void-field>
  `,
};

/** Helper text with inline code and a link, in the `void-field-helper` part. */
export const WithHelperPart: Story = {
  render: () => html`
    <void-field label="Host name">
      <void-input name="host" placeholder="web-1"></void-input>
      <void-field-helper>Lower case letters, digits and hyphens, such as <code>web-1</code>. <a href="#names">Naming rules</a></void-field-helper>
    </void-field>
  `,
};

export const WithSelect: Story = {
  render: () => html`
    <void-field label="Country">
      <void-select>
        <select>
          <option value="">Choose...</option>
          <option value="us">United States</option>
          <option value="uk">United Kingdom</option>
          <option value="ca">Canada</option>
        </select>
      </void-select>
      <void-field-helper>Select your country of residence</void-field-helper>
    </void-field>
  `,
};

export const WithTextarea: Story = {
  render: () => html`
    <void-field label="Bio">
      <void-textarea placeholder="Write something..."></void-textarea>
      <void-field-helper>Tell us about yourself</void-field-helper>
    </void-field>
  `,
};
