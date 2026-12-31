import { html, type TemplateResult } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Tabs',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: `Section switcher for detail pages, settings screens, and documentation layouts that organize related content into named panels without a full page navigation. Only the active panel is visible.

**Variants**

\`variant\` draws the same tabs five ways: \`folder\` (default; one line runs along the panel and up around the open tab, which has a level bar on top; the others are lower, filled shapes), \`strip\` (a recessed tray), \`enclosed\` (the tray joined to a framed panel), \`underline\` (a fill and a bar) and \`segmented\` (drawn like the segmented control, still tabs). Server markup without the attribute is drawn as \`folder\`.

**Keyboard**

Pattern: tabs, manual activation by default (\`activation="auto"\` selects on focus). Roving tabindex.

| Key | Action |
|-----|--------|
| Right Arrow / Left Arrow | Focus the next / previous tab (wraps) |
| Home / End | Focus the first / last tab |
| Enter / Space | Select the focused tab (manual activation) |
| Tab | Move to the visible panel |`,
      },
    },
  },
  argTypes: argTypesFor('void-tabs'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: (args) => html`
    <void-tabs value=${args.value || 'one'} size=${args.size || 'md'} variant=${args.variant || 'folder'}>
      <void-tabs-list>
        <void-tabs-trigger value="one">First</void-tabs-trigger>
        <void-tabs-trigger value="two">Second</void-tabs-trigger>
        <void-tabs-trigger value="three">Third</void-tabs-trigger>
      </void-tabs-list>
      <void-tabs-content value="one">Content 1</void-tabs-content>
      <void-tabs-content value="two">Content 2</void-tabs-content>
      <void-tabs-content value="three">Content 3</void-tabs-content>
    </void-tabs>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 2rem;">
      <void-tabs value="a" size="sm">
        <void-tabs-list>
          <void-tabs-trigger value="a">Alpha</void-tabs-trigger>
          <void-tabs-trigger value="b">Beta</void-tabs-trigger>
        </void-tabs-list>
        <void-tabs-content value="a">Small tab A</void-tabs-content>
        <void-tabs-content value="b">Small tab B</void-tabs-content>
      </void-tabs>
      <void-tabs value="a" size="md">
        <void-tabs-list>
          <void-tabs-trigger value="a">Alpha</void-tabs-trigger>
          <void-tabs-trigger value="b">Beta</void-tabs-trigger>
        </void-tabs-list>
        <void-tabs-content value="a">Medium tab A</void-tabs-content>
        <void-tabs-content value="b">Medium tab B</void-tabs-content>
      </void-tabs>
      <void-tabs value="a" size="lg">
        <void-tabs-list>
          <void-tabs-trigger value="a">Alpha</void-tabs-trigger>
          <void-tabs-trigger value="b">Beta</void-tabs-trigger>
        </void-tabs-list>
        <void-tabs-content value="a">Large tab A</void-tabs-content>
        <void-tabs-content value="b">Large tab B</void-tabs-content>
      </void-tabs>
    </div>
  `,
};

export const WithRichContent: Story = {
  render: () => html`
    <void-tabs value="overview">
      <void-tabs-list>
        <void-tabs-trigger value="overview">Overview</void-tabs-trigger>
        <void-tabs-trigger value="api">API</void-tabs-trigger>
        <void-tabs-trigger value="examples">Examples</void-tabs-trigger>
      </void-tabs-list>
      <void-tabs-content value="overview">
        <p>This is the overview panel with some content about the component.</p>
      </void-tabs-content>
      <void-tabs-content value="api">
        <p>API reference documentation goes here.</p>
      </void-tabs-content>
      <void-tabs-content value="examples">
        <p>Code examples and usage patterns are shown here.</p>
      </void-tabs-content>
    </void-tabs>
  `,
};

export const AutomaticActivation: Story = {
  render: () => html`
    <void-tabs value="one" activation="auto">
      <void-tabs-list>
        <void-tabs-trigger value="one">First</void-tabs-trigger>
        <void-tabs-trigger value="two">Second</void-tabs-trigger>
        <void-tabs-trigger value="three">Third</void-tabs-trigger>
      </void-tabs-list>
      <void-tabs-content value="one">Arrow keys select the focused tab.</void-tabs-content>
      <void-tabs-content value="two">Content 2</void-tabs-content>
      <void-tabs-content value="three">Content 3</void-tabs-content>
    </void-tabs>
  `,
};

export const DisabledTab: Story = {
  render: () => html`
    <void-tabs value="one">
      <void-tabs-list>
        <void-tabs-trigger value="one">First</void-tabs-trigger>
        <void-tabs-trigger value="two" disabled>Second</void-tabs-trigger>
        <void-tabs-trigger value="three">Third</void-tabs-trigger>
      </void-tabs-list>
      <void-tabs-content value="one">Content 1</void-tabs-content>
      <void-tabs-content value="two">Content 2</void-tabs-content>
      <void-tabs-content value="three">Content 3</void-tabs-content>
    </void-tabs>
  `,
};

/** Tabs above a list: the first tab and the rows start at the same edge, so the tabs need no padding of their own. */
export const AboveAList: Story = {
  render: () => html`
    <div style="max-width: 23rem">
      <void-tabs value="running">
        <void-tabs-list aria-label="Jobs">
          <void-tabs-trigger value="running">Running <void-badge size="sm">3</void-badge></void-tabs-trigger>
          <void-tabs-trigger value="queued">Queued <void-badge size="sm">4</void-badge></void-tabs-trigger>
          <void-tabs-trigger value="recent">Recent jobs</void-tabs-trigger>
        </void-tabs-list>
        <void-tabs-content value="running">
          <void-list aria-label="Running jobs">
            <void-list-item interactive selected>Nightly backup</void-list-item>
            <void-list-item interactive>Rebuild the search index</void-list-item>
            <void-list-item interactive>Send the weekly report</void-list-item>
          </void-list>
        </void-tabs-content>
        <void-tabs-content value="queued">Four jobs are waiting.</void-tabs-content>
        <void-tabs-content value="recent">Finished jobs.</void-tabs-content>
      </void-tabs>
    </div>
  `,
};

const VARIANTS = ['folder', 'strip', 'enclosed', 'underline', 'segmented'] as const;
const home = html`<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2.5 7 8 2.5 13.5 7v6.5h-11z"/></svg>`;

const row = (variant: string, attrs: { size?: string } = {}): TemplateResult => html`
  <void-tabs value="overview" variant=${variant} size=${attrs.size || 'md'}>
    <void-tabs-list>
      <void-tabs-trigger value="overview">${home}Overview</void-tabs-trigger>
      <void-tabs-trigger value="activity">Activity <void-badge>12</void-badge></void-tabs-trigger>
      <void-tabs-trigger value="settings">Settings</void-tabs-trigger>
      <void-tabs-trigger value="billing" disabled>Billing</void-tabs-trigger>
    </void-tabs-list>
    <void-tabs-content value="overview">Requests, errors and latency for the last 24 hours.</void-tabs-content>
    <void-tabs-content value="activity">Recent activity.</void-tabs-content>
    <void-tabs-content value="settings">Settings.</void-tabs-content>
    <void-tabs-content value="billing">Billing.</void-tabs-content>
  </void-tabs>
`;

/** Every variant with an icon, a count badge and a disabled tab. */
export const Variants: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 2rem;">
      ${VARIANTS.map((v) => html`<div><p style="margin: 0 0 0.5rem">${v}</p>${row(v)}</div>`)}
    </div>
  `,
};

/** The three size steps in every variant. */
export const VariantSizes: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 2rem;">
      ${VARIANTS.map((v) => html`<div style="display: flex; flex-direction: column; gap: 1rem;">${['sm', 'md', 'lg'].map((size) => row(v, { size }))}</div>`)}
    </div>
  `,
};

/** Inside a card the open tab takes the card's fill: it is transparent, so no rule depends on what is behind it. */
export const InCard: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 2rem; max-width: 40rem;">
      ${VARIANTS.map((v) => html`<void-card><void-card-body>${row(v)}</void-card-body></void-card>`)}
    </div>
  `,
};

const many = ['General', 'Members', 'Billing', 'Integrations', 'Webhooks', 'Audit log', 'Security', 'Domains', 'Usage', 'Danger zone'];

/** More tabs than fit: the row scrolls sideways, the ends fade, and the baseline stays whole. */
export const Overflow: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 2rem; max-width: 22rem;">
      ${VARIANTS.map((v) => html`
        <void-tabs value="audit-log" variant=${v}>
          <void-tabs-list>
            ${many.map((l) => html`<void-tabs-trigger value=${l.toLowerCase().replace(/ /g, '-')}>${l}</void-tabs-trigger>`)}
          </void-tabs-list>
          ${many.map((l) => html`<void-tabs-content value=${l.toLowerCase().replace(/ /g, '-')}>${l}</void-tabs-content>`)}
        </void-tabs>
      `)}
    </div>
  `,
};
