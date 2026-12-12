import { html, nothing } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';

import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/ComposeInput',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Auto-growing message composer with explicit helper description and action parts, native form participation, and in-flight sending state.',
      },
    },
  },
  argTypes: argTypesFor('void-compose-input'),
  render: (args) => html`
    <void-field label="Message">
      <void-compose-input
        placeholder=${args.placeholder || 'Type a message...'}
        ?disabled=${args.disabled}
        ?sending=${args.sending}
        maxlength=${args.maxlength || nothing}
      >
        <void-compose-input-description>Enter to send, Shift+Enter for a new line.</void-compose-input-description>
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </void-field>
  `,
};

export default meta;
type Story = StoryObj;

export const Default: Story = {};

export const Sending: Story = {
  render: () => html`
    <void-field label="Message">
      <void-compose-input sending value="Drafting follow-up notes..." placeholder="Type a message...">
        <void-compose-input-description>Response in flight — you can keep editing your next message.</void-compose-input-description>
        <void-compose-input-actions>
          <void-button variant="outline" size="sm">Stop</void-button>
          <void-button variant="filled" size="sm" type="submit">Sending…</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </void-field>
  `,
};

export const SendDisabledWithReason: Story = {
  render: () => html`
    <void-field label="Message">
      <void-compose-input value="Ready to send once reconnected" placeholder="Type a message...">
        <void-compose-input-description id="offline-reason">Reconnect to the workspace before sending messages.</void-compose-input-description>
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit" aria-disabled="true" aria-describedby="offline-reason">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </void-field>
  `,
};

export const Disabled: Story = {
  args: { disabled: true, placeholder: 'Cannot send messages' },
};

export const WithMaxlength: Story = {
  args: { maxlength: 100, placeholder: 'Max 100 characters...' },
};

export const EventDemo: Story = {
  render: () => {
    const onSubmit = (e: CustomEvent) => {
      // eslint-disable-next-line no-console
      console.log('void-submit', e.detail);
    };
    return html`
      <div style="max-width: 480px;">
        <void-compose-input
          aria-label="Type and press Enter to submit"
          placeholder="Type and press Enter to submit..."
          @void-submit=${onSubmit}
        >
          <void-compose-input-description>Enter to send</void-compose-input-description>
          <void-compose-input-actions>
            <void-button variant="filled" size="sm" type="submit">Send</void-button>
          </void-compose-input-actions>
        </void-compose-input>
      </div>
    `;
  },
};
