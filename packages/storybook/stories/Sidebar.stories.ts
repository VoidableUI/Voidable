import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Sidebar',
  component: 'void-sidebar',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Collapsible navigation panel for app shells, admin dashboards, and documentation sites with a persistent navigation rail at the start or end of the page. Transitions smoothly between expanded and icon-only collapsed states.',
      },
    },
  },
  argTypes: argTypesFor('void-sidebar'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  args: {
    collapsed: false,
    width: '240px',
    collapsedWidth: '60px',
    side: 'start',
  },
  render: (args) => html`
    <void-sidebar
      ?collapsed=${args.collapsed}
      width=${args.width}
      collapsed-width=${args.collapsedWidth}
      side=${args.side}
      style="height:300px"
    >
      <div style="padding:14px 12px;font-family:var(--void-font-sans);font-size:var(--void-text-sm);color:var(--void-color-text-secondary)">Sidebar content</div>
    </void-sidebar>
  `,
};

export const Resizable: Story = {
  parameters: {
    docs: {
      description: {
        story: 'With `resizable`, the empty `void-sidebar-separator` along the inner edge resizes the sidebar between `min-width` and `max-width`: drag it, or focus it and use the arrow keys (Shift for bigger steps, Home and End for the bounds). Double-click or Enter restores `width`. `void-resize` fires once per resize with `detail.width` in pixels; save it and pass it back as `width`. Resizing is off while `collapsed`.',
      },
    },
  },
  args: {
    resizable: true,
    collapsed: false,
    side: 'start',
    width: '240px',
    minWidth: '180px',
    maxWidth: '480px',
  },
  render: (args) => html`
    <div style="display:flex;justify-content:${args.side === 'end' ? 'flex-end' : 'flex-start'};height:320px">
      <void-sidebar
        ?resizable=${args.resizable}
        ?collapsed=${args.collapsed}
        side=${args.side}
        width=${args.width}
        min-width=${args.minWidth}
        max-width=${args.maxWidth}
        @void-resize=${(e: CustomEvent<{ width: string }>) => console.log('void-resize', e.detail.width)}
      >
        <void-nav-links>
          <a href="#overview" aria-current="page">Overview</a>
          <a href="#reports">Reports</a>
          <a href="#settings">Settings</a>
        </void-nav-links>
        <void-sidebar-separator></void-sidebar-separator>
      </void-sidebar>
    </div>
  `,
};

const icons = {
  logo: 'M3 13V3l10 10V3',
  home: 'M2 7l6-5 6 5v7H2z',
  inbox: 'M2 3h12v10H2zM2 9h4l1 2h2l1-2h4',
  dish: 'M8 8l4-4M3 5a6 6 0 0 0 8 8zM6 12v2',
  gear: 'M2 5h7M13 5h1M2 11h1M7 11h7M9 5a2 2 0 1 0 4 0 2 2 0 0 0-4 0zM3 11a2 2 0 1 0 4 0 2 2 0 0 0-4 0z',
  panel: 'M2 3h12v10H2zM6 3v10',
};
const icon = (name: keyof typeof icons) => html`<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d=${icons[name]}/></svg>`;

const toggleSidebar = (e: Event) => {
  const button = e.currentTarget as HTMLElement;
  const nav = button.closest('void-sidebar')!;
  nav.toggle();
  button.querySelector('span')!.textContent = nav.collapsed ? 'Expand sidebar' : 'Collapse sidebar';
};

export const Collapsed: Story = {
  parameters: {
    docs: {
      description: {
        story: 'With `collapsed` the sidebar is a rail of icons. The name of an item appears beside it on hover and on keyboard focus, and Escape hides it; the name stays in the document, so assistive technology reads the same in both states. A count is a dot (none while it is 0), the label of a group a line, and a link without an icon shows its first letter. The button calls `toggle()`.',
      },
    },
  },
  args: { collapsed: true, side: 'start' },
  render: (args) => html`
    <void-shell nav="side" style="min-height: 480px">
      <void-sidebar ?collapsed=${args.collapsed} side=${args.side} style="height: 480px">
        <void-brand><a href="#home">${icon('logo')}Meridian</a></void-brand>
        <void-nav-links>
          <a href="#overview" aria-current="page">${icon('home')}<span>Overview</span></a>
          <a href="#inbox">${icon('inbox')}<span>Inbox</span><void-spacer></void-spacer><span>12</span></a>
          <span data-void-type="label">Network</span>
          <a href="#stations">${icon('dish')}<span>Stations</span></a>
          <a href="#settings">${icon('gear')}<span>Settings</span></a>
          <a href="#reports">Reports</a>
        </void-nav-links>
        <void-spacer></void-spacer>
        <void-button @click=${toggleSidebar}>${icon('panel')}<span>${args.collapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span></void-button>
      </void-sidebar>
      <main></main>
    </void-shell>
  `,
};

export const WithNavItems: Story = {
  render: () => html`
    <void-sidebar style="height:400px">
      <div style="display:flex;flex-direction:column;gap:var(--void-space-1);padding:var(--void-space-3) var(--void-space-3);flex:1">
        <div style="padding:7px 10px;border-radius:8px;background:var(--void-color-bg-secondary);font-family:var(--void-font-sans);font-size:var(--void-text-sm);color:var(--void-color-text);cursor:pointer;border:1px solid var(--void-color-border)">Overview</div>
        <div style="padding:7px 10px;border-radius:8px;font-family:var(--void-font-sans);font-size:var(--void-text-sm);color:var(--void-color-text-secondary);cursor:pointer">Modules</div>
        <div style="padding:7px 10px;border-radius:8px;font-family:var(--void-font-sans);font-size:var(--void-text-sm);color:var(--void-color-text-secondary);cursor:pointer">Settings</div>
      </div>
      <div style="padding:var(--void-space-3);font-family:var(--void-font-mono);font-size:var(--void-text-xs);color:var(--void-color-text-secondary)">v1.0.0</div>
    </void-sidebar>
  `,
};

export const EndSide: Story = {
  render: () => html`
    <div style="display:flex;justify-content:flex-end;height:300px">
      <void-sidebar side="end" style="height:300px">
        <div style="padding:14px 12px;font-family:var(--void-font-sans);font-size:var(--void-text-sm);color:var(--void-color-text-secondary)">End sidebar</div>
      </void-sidebar>
    </div>
  `,
};

export const SwitcherAndCounts: Story = {
  parameters: {
    docs: {
      description: {
        story: 'A project switcher (a dropdown menu with a ghost button as its trigger) above the links lines up with the link icons and labels. A link takes an icon, a label and, after a `void-spacer`, a trailing count. The rail is `--void-sidebar-width` wide; a `width` attribute overrides the token.',
      },
    },
  },
  render: () => html`
    <void-shell nav="side" style="min-height: 320px">
      <void-sidebar>
        <void-dropdown-menu>
          <void-dropdown-menu-trigger>
            <void-button>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/></svg>
              <span>Northwind</span>
            </void-button>
          </void-dropdown-menu-trigger>
          <void-dropdown-menu-content>
            <void-dropdown-menu-item>Northwind</void-dropdown-menu-item>
            <void-dropdown-menu-item>Contoso</void-dropdown-menu-item>
          </void-dropdown-menu-content>
        </void-dropdown-menu>
        <void-nav-links>
          <a href="#overview" aria-current="page">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="M2 7l6-5 6 5v7H2z"/></svg>
            <span>Overview</span>
          </a>
          <a href="#inbox">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="M2 3h12v10H2zM2 9h4l1 2h2l1-2h4"/></svg>
            <span>Inbox</span>
            <void-spacer></void-spacer>
            <span>12</span>
          </a>
        </void-nav-links>
      </void-sidebar>
      <main></main>
    </void-shell>
  `,
};
