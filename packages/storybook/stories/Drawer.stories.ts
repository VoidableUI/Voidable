import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Drawer',
  component: 'void-drawer',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Slide-out panels for filters, detail views, and navigation menus that need to overlay content without a full page change. Opens from any edge of the screen.',
      },
    },
  },
  argTypes: argTypesFor('void-drawer', { heading: { control: { type: 'text' }, description: 'Story control: the text of the <void-drawer-title> part.' } }),
};

export default meta;
type Story = StoryObj;

// A drawer is modal (the page behind it is inert), so the stories open it from a button
// instead of rendering it open on the docs page.
type Openable = HTMLElement & { open: boolean };
const openNext = (e: Event) => {
  ((e.currentTarget as HTMLElement).nextElementSibling as Openable).open = true;
};
const closeOwn = (e: Event) => {
  ((e.currentTarget as HTMLElement).closest('void-drawer') as Openable).open = false;
};

export const Default: Story = {
  args: {
    open: false,
    side: 'right',
    size: 'md',
    heading: 'Drawer',
    hideClose: false,
    handle: false,
  },
  render: (args) => html`
    <void-button @click=${openNext}>Open drawer</void-button>
    <void-drawer
      ?open=${args.open}
      side=${args.side}
      size=${args.size}
      ?hide-close=${args.hideClose}
      ?handle=${args.handle}
    >
      <void-drawer-title>${args.heading}</void-drawer-title>
      <void-drawer-body>
        <p>This is the drawer body content. Place any content here.</p>
      </void-drawer-body>
    </void-drawer>
  `,
};

export const FromLeft: Story = {
  render: () => html`
    <void-button @click=${openNext}>Open navigation</void-button>
    <void-drawer side="left">
      <void-drawer-title>Navigation</void-drawer-title>
      <void-drawer-body>
        <nav>
          <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:0.5rem;">
            <li><a href="#">Dashboard</a></li>
            <li><a href="#">Projects</a></li>
            <li><a href="#">Team</a></li>
            <li><a href="#">Settings</a></li>
          </ul>
        </nav>
      </void-drawer-body>
    </void-drawer>
  `,
};

export const FromTop: Story = {
  render: () => html`
    <void-button @click=${openNext}>Open search</void-button>
    <void-drawer side="top">
      <void-drawer-title>Search</void-drawer-title>
      <void-drawer-body>
        <input type="search" placeholder="Search..." style="width:100%;padding:0.5rem;box-sizing:border-box;" />
      </void-drawer-body>
    </void-drawer>
  `,
};

export const FromBottom: Story = {
  render: () => html`
    <void-button @click=${openNext}>Open actions</void-button>
    <void-drawer side="bottom" size="sm">
      <void-drawer-title>Actions</void-drawer-title>
      <void-drawer-actions>
        <button>Confirm</button>
        <button>Cancel</button>
      </void-drawer-actions>
    </void-drawer>
  `,
};

export const WithHandle: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`handle` on a bottom drawer shows a small bar on top, the sign that it can be swiped down. The drawer is as tall as its content, up to almost the whole window, and moves to its new height when the content changes. With `hide-close` no close button is in sight, and Tab still reaches one.',
      },
    },
  },
  render: () => html`
    <void-button @click=${openNext}>Pass actions</void-button>
    <void-drawer side="bottom" handle hide-close>
      <void-drawer-title>Pass MRD-0412</void-drawer-title>
      <void-drawer-body>
        <void-list>
          <void-list-item interactive>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6M11 13l9-9M15 4h5v5"/></svg>
            <span>Open pass</span>
          </void-list-item>
          <void-list-item interactive>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10h14l-4-4M17 14H3l4 4"/></svg>
            <span>Move to another station</span>
          </void-list-item>
          <void-list-item interactive>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9 15l6-6M11 6l.5-.5a5 5 0 0 1 7 7L18 13M13 18l-.4.5a5 5 0 0 1-7.1-7L6 11"/></svg>
            <span>Copy link</span>
          </void-list-item>
        </void-list>
      </void-drawer-body>
    </void-drawer>
  `,
};

export const HandleAndChangingContent: Story = {
  parameters: {
    docs: { description: { story: 'The drawer moves to its new height when the content changes while it is open.' } },
  },
  render: () => html`
    <void-button @click=${openNext}>Open sheet</void-button>
    <void-drawer side="bottom" handle hide-close>
      <void-drawer-title>Choose a station</void-drawer-title>
      <void-drawer-body>
        <void-field label="Search"><void-input type="search"></void-input></void-field>
        <void-collapsible>
          <void-collapsible-trigger>All stations</void-collapsible-trigger>
          <void-collapsible-content>${Array.from({ length: 8 }, (_, i) => html`<p>Station ${i + 1}</p>`)}</void-collapsible-content>
        </void-collapsible>
      </void-drawer-body>
    </void-drawer>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <div style="display:flex;flex-direction:column;gap:1rem;">
      <p>Use the controls in each drawer story to switch between sm, md, and lg sizes.</p>
      <void-button @click=${openNext}>Open small drawer</void-button>
      <void-drawer side="right" size="sm">
        <void-drawer-title>Small (16rem)</void-drawer-title>
        <void-drawer-body>
          <p>sm = 16rem wide</p>
        </void-drawer-body>
      </void-drawer>
    </div>
  `,
};

export const WithoutHeading: Story = {
  render: () => html`
    <void-button @click=${openNext}>Open drawer</void-button>
    <void-drawer side="right">
      <void-drawer-title>Details</void-drawer-title>
      <void-drawer-body>
        <p>This drawer has no heading, so it is named with aria-label.</p>
      </void-drawer-body>
    </void-drawer>
  `,
};

export const NotClosable: Story = {
  render: () => html`
    <void-button @click=${openNext}>Open required step</void-button>
    <void-drawer side="right" hide-close>
      <void-drawer-title>Required Step</void-drawer-title>
      <void-drawer-body>
        <p>Escape and the backdrop do not close this drawer; only the action below does.</p>
      </void-drawer-body>
      <void-drawer-actions>
        <void-button variant="filled" @click=${closeOwn}>Complete step</void-button>
      </void-drawer-actions>
    </void-drawer>
  `,
};

export const VerticalActions: Story = {
  parameters: {
    docs: { description: { story: 'In a window up to 30rem wide, as on a phone, the actions are full width and below each other in the order written, with the main button last. A button that shows only an icon or a symbol stays small, beside the button after it. `orientation="vertical"` on `<void-drawer-actions>` does the same at any width, for a step with one main action.' } },
  },
  render: () => html`
    <void-button @click=${openNext}>Open wizard step</void-button>
    <void-drawer>
      <void-drawer-title>Connect the antenna</void-drawer-title>
      <void-drawer-body><p>Turn the antenna on and wait for the green light.</p></void-drawer-body>
      <void-drawer-actions orientation="vertical">
        <void-button @click=${closeOwn}>Back</void-button>
        <void-button variant="filled" @click=${closeOwn}>Continue</void-button>
      </void-drawer-actions>
    </void-drawer>
  `,
};

export const SwipeToDismiss: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'On a touch screen, drag the sheet down to close it (`void-close` with reason `swipe`). The body scrolls first; the sheet closes only when the body is at its top. The slider keeps its own drag, and so does anything inside `data-void-no-swipe`. Use the device toolbar of the browser to try it with a mouse.',
      },
    },
  },
  render: () => html`
    <void-button @click=${openNext}>Open sheet</void-button>
    <void-drawer side="bottom">
      <void-drawer-title>Filters</void-drawer-title>
      <void-drawer-description>Swipe down to close.</void-drawer-description>
      <void-drawer-body>
        <void-slider aria-label="Price" value="40"></void-slider>
        ${Array.from({ length: 12 }, (_, i) => html`<p>Filter option ${i + 1}</p>`)}
      </void-drawer-body>
    </void-drawer>
  `,
};
