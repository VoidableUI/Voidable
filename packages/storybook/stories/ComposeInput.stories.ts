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
        component: 'Auto-growing message composer with explicit helper description, action, and caret-anchored autocomplete suggestion parts, native form participation, and in-flight sending state.',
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
        ?allow-empty=${args.allowEmpty}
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

/** Files ready to send: `allow-empty` lets Send go with no text. The application sets it while it holds ready files. */
export const AttachmentsOnly: Story = {
  render: () => html`
    <void-attachment-tray>
      <void-file-chip value="att_01" name="screenshot.png" bytes="245760" type="image/png" removable></void-file-chip>
    </void-attachment-tray>
    <void-field label="Message">
      <void-compose-input allow-empty placeholder="Add a message, or send the file on its own">
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </void-field>
  `,
};

const formatting = html`
  <void-compose-input-toolbar>
    <void-toolbar label="Formatting">
      <void-toggle size="sm" aria-label="Bold"><i class="ti ti-bold"></i></void-toggle>
      <void-toggle size="sm" aria-label="Italic"><i class="ti ti-italic"></i></void-toggle>
      <void-divider orientation="vertical"></void-divider>
      <void-button variant="ghost" size="sm" aria-label="Insert link"><i class="ti ti-link"></i></void-button>
    </void-toolbar>
  </void-compose-input-toolbar>
`;

/** A `void-compose-input-toolbar` part: a header band inside the single border, above the text. */
export const WithToolbar: Story = {
  render: () => html`
    <void-field label="Message">
      <void-compose-input placeholder="Type a message...">
        ${formatting}
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </void-field>
  `,
};

/** With `inline` the actions stay beside the text and the toolbar sits above. */
export const WithToolbarInline: Story = {
  render: () => html`
    <void-field label="Message">
      <void-compose-input inline placeholder="Type a message...">
        ${formatting}
        <void-compose-input-actions>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </void-field>
  `,
};

/** `hidden` on the toolbar removes it without a trace; the toggle shows it. */
export const ToolbarToggle: Story = {
  render: () => html`
    <void-field label="Message">
      <void-compose-input placeholder="Type a message...">
        <void-compose-input-toolbar hidden id="story-toolbar">
          <void-toolbar label="Formatting">
            <void-toggle size="sm" aria-label="Bold"><i class="ti ti-bold"></i></void-toggle>
            <void-toggle size="sm" aria-label="Italic"><i class="ti ti-italic"></i></void-toggle>
          </void-toolbar>
        </void-compose-input-toolbar>
        <void-compose-input-actions>
          <void-toggle
            size="sm"
            aria-label="Show formatting"
            @click=${(e: Event) => {
              const part = (e.currentTarget as Element).closest('void-compose-input')!.querySelector('void-compose-input-toolbar')!;
              part.toggleAttribute('hidden');
            }}
          ><i class="ti ti-typography"></i></void-toggle>
          <void-button variant="filled" size="sm" type="submit">Send</void-button>
        </void-compose-input-actions>
      </void-compose-input>
    </void-field>
  `,
};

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

const MENTION_PEOPLE = [
  { value: 'ada', label: 'Ada Lovelace' },
  { value: 'grace', label: 'Grace Hopper' },
  { value: 'alan', label: 'Alan Turing' },
  { value: 'margaret', label: 'Margaret Hamilton' },
];

export const Autocomplete: Story = {
  render: () => {
    let triggerStart = 0;
    let triggerEnd = 0;

    const syncSuggestions = (el: HTMLElement & { value: string; selectionEnd: number; open: boolean; replaceRange: (s: number, e: number, t: string) => void }) => {
      const suggestions = el.querySelector('void-compose-input-suggestions');
      if (!suggestions) return;
      const before = el.value.slice(0, el.selectionEnd);
      const match = /(^|\s)@([^\s@]*)$/.exec(before);
      if (!match) {
        el.open = false;
        return;
      }
      const query = match[2]!.toLowerCase();
      triggerStart = before.length - match[2]!.length - 1;
      triggerEnd = el.selectionEnd;
      const matches = MENTION_PEOPLE.filter(
        (p) => p.value.includes(query) || p.label.toLowerCase().includes(query),
      );
      suggestions.replaceChildren(
        ...matches.map((p) => {
          const opt = document.createElement('void-option');
          opt.setAttribute('value', p.value);
          opt.textContent = `@${p.value} — ${p.label}`;
          return opt;
        }),
      );
      el.open = matches.length > 0;
    };

    return html`
      <div style="max-width: 480px;">
        <void-field label="Message with mentions">
          <void-compose-input
            value="Hi @a"
            open
            placeholder="Type @ to mention someone..."
            @void-input=${(e: Event) => syncSuggestions(e.currentTarget as never)}
            @void-selection-change=${(e: Event) => syncSuggestions(e.currentTarget as never)}
            @void-select=${(e: CustomEvent<{ value: string }>) => {
              const el = e.currentTarget as HTMLElement & { value: string; selectionEnd: number; replaceRange: (s: number, e: number, t: string) => void };
              const pos = el.selectionEnd;
              const before = el.value.slice(0, pos);
              const match = /(^|\s)@([^\s@]*)$/.exec(before);
              const start = match ? before.length - match[2]!.length - 1 : triggerStart;
              const end = match ? pos : triggerEnd;
              el.replaceRange(start, end, `@${e.detail.value} `);
            }}
          >
            <void-compose-input-description>Type @ to filter suggestions, Up/Down to navigate, Enter or Tab to insert.</void-compose-input-description>
            <void-compose-input-actions>
              <void-button variant="filled" size="sm" type="submit">Send</void-button>
            </void-compose-input-actions>
            <void-compose-input-suggestions>
              <void-option value="ada">@ada — Ada Lovelace</void-option>
              <void-option value="alan">@alan — Alan Turing</void-option>
              <void-option value="grace">@grace — Grace Hopper</void-option>
            </void-compose-input-suggestions>
          </void-compose-input>
        </void-field>
      </div>
    `;
  },
};
