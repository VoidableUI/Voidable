import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Alert',
  component: 'void-alert',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Inline contextual messages for form validation feedback, permission warnings, and system status notices. Add a `void-alert-close` part for a dismissible one.',
      },
    },
  },
  argTypes: argTypesFor('void-alert'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  args: {
    color: 'default',
    variant: 'subtle',
  },
  render: (args) => html`
    <void-alert color=${args.color} variant=${args.variant}>
      <void-alert-description>This is an informational alert message.</void-alert-description>
    </void-alert>
  `,
};

export const Colors: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 0.75rem;">
      <void-alert color="default"><void-alert-description>Default — general-purpose status message.</void-alert-description></void-alert>
      <void-alert color="error"><void-alert-description>Error — something went wrong and needs attention.</void-alert-description></void-alert>
      <void-alert color="warning"><void-alert-description>Warning — proceed with caution.</void-alert-description></void-alert>
      <void-alert color="caution"><void-alert-description>Caution — check this before you go on.</void-alert-description></void-alert>
      <void-alert color="success"><void-alert-description>Success — the operation completed successfully.</void-alert-description></void-alert>
      <void-alert color="info"><void-alert-description>Info — here is some useful information.</void-alert-description></void-alert>
      <void-alert color="notice"><void-alert-description>Notice — a routine notification for your awareness.</void-alert-description></void-alert>
    </div>
  `,
};

export const Filled: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 0.75rem;">
      <void-alert color="default" variant="filled"><void-alert-description>Default filled alert.</void-alert-description></void-alert>
      <void-alert color="error" variant="filled"><void-alert-description>Error filled alert.</void-alert-description></void-alert>
      <void-alert color="warning" variant="filled"><void-alert-description>Warning filled alert.</void-alert-description></void-alert>
      <void-alert color="success" variant="filled"><void-alert-description>Success filled alert.</void-alert-description></void-alert>
      <void-alert color="info" variant="filled"><void-alert-description>Info filled alert.</void-alert-description></void-alert>
      <void-alert color="notice" variant="filled"><void-alert-description>Notice filled alert.</void-alert-description></void-alert>
    </div>
  `,
};

export const FilledWithActions: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 0.75rem;">
      <void-alert color="error" variant="filled">
        <void-alert-title>Payment failed</void-alert-title>
        <void-alert-description>We could not charge the card that ends in 4242.</void-alert-description>
        <void-alert-actions><void-button size="sm">Details</void-button><void-button size="sm" variant="filled">Update card</void-button></void-alert-actions>
        <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
      </void-alert>
      <void-alert color="notice" variant="filled">
        <void-alert-title>New version</void-alert-title>
        <void-alert-description>Reload the page to use it.</void-alert-description>
        <void-alert-actions><void-button size="sm">Later</void-button><void-button size="sm" variant="filled">Reload</void-button></void-alert-actions>
        <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
      </void-alert>
    </div>
  `,
};

export const Dismissible: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 0.75rem;">
      <void-alert color="info">
        <void-alert-description>This alert can be dismissed. Click the × button to close it.</void-alert-description>
        <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
      </void-alert>
      <void-alert color="success">
        <void-alert-description>Your changes have been saved successfully.</void-alert-description>
        <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
      </void-alert>
      <void-alert color="error">
        <void-alert-description>Failed to submit the form. Please try again.</void-alert-description>
        <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
      </void-alert>
    </div>
  `,
};

export const HideIcon: Story = {
  parameters: {
    docs: {
      description: {
        story: 'A `warning`, `caution` or `error` alert has a warning sign, drawn by the theme. `hide-icon` leaves it out: in a small box, or when the alert has an icon of its own.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 0.75rem;">
      <void-alert color="error"><void-alert-description>The station did not answer.</void-alert-description></void-alert>
      <void-alert color="error" hide-icon><void-alert-description>The station did not answer.</void-alert-description></void-alert>
    </div>
  `,
};

export const WithActions: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Put buttons (Retry, Sign in again, Undo) in a `void-alert-actions` part after the description and before the close part. They sit in a row below the text at the trailing edge, are small by default, wrap at narrow widths, and read in the order title, description, actions, close.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 0.75rem;">
      <void-alert color="error">
        <void-alert-title>Could not save</void-alert-title>
        <void-alert-description>The server did not respond.</void-alert-description>
        <void-alert-actions><void-button>Retry</void-button><void-button>Details</void-button></void-alert-actions>
        <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
      </void-alert>
      <void-alert color="info">
        <void-alert-description>Your session ends in five minutes.</void-alert-description>
        <void-alert-actions><void-button>Sign in again</void-button></void-alert-actions>
      </void-alert>
      <void-alert color="success" variant="filled">
        <void-alert-title>Archived</void-alert-title>
        <void-alert-description>Three items were archived.</void-alert-description>
        <void-alert-actions><void-button>Undo</void-button></void-alert-actions>
        <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
      </void-alert>
    </div>
  `,
};

export const CloseOnRightClick: Story = {
  render: () => html`
    <void-alert color="info" close-on-right-click>
      <void-alert-description>Right-click anywhere on this alert to close it.</void-alert-description>
      <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
    </void-alert>
  `,
};

export const CloseWithTouch: Story = {
  render: () => html`
    <void-alert color="info" close-on-swipe close-on-two-finger-tap>
      <void-alert-description>On a touch screen, swipe this alert sideways or tap it with two fingers to close it.</void-alert-description>
      <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
    </void-alert>
  `,
};
