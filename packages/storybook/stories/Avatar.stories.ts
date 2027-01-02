import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Avatar',
  component: 'void-avatar',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'User identity representation in comment threads, user lists, and profile cards. Falls back to initials when no image is available.',
      },
    },
  },
  argTypes: argTypesFor('void-avatar'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  args: {
    initials: 'KW',
    size: 'md',
  },
  render: (args) => html`
    <void-avatar initials=${args.initials} size=${args.size}></void-avatar>
  `,
};

export const WithImage: Story = {
  args: {
    src: 'https://i.pravatar.cc/150?img=3',
    alt: 'Avatar',
    size: 'md',
  },
  render: (args) => html`
    <void-avatar src=${args.src} alt=${args.alt} size=${args.size}></void-avatar>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: 0.75rem;">
      <void-avatar initials="KW" size="sm"></void-avatar>
      <void-avatar initials="KW" size="md"></void-avatar>
      <void-avatar initials="KW" size="lg"></void-avatar>
    </div>
  `,
};

// A person is round; an application, a project or another thing is square.
export const Square: Story = {
  render: () => html`
    <void-cluster>
      <void-avatar shape="square" initials="GN" alt="Ground network" size="sm"></void-avatar>
      <void-avatar shape="square" initials="GN" alt="Ground network"></void-avatar>
      <void-avatar shape="square" initials="GN" alt="Ground network" size="lg"></void-avatar>
      <void-avatar shape="square" src="/media/limb.jpg" alt="Orbit viewer" size="lg"></void-avatar>
    </void-cluster>
  `,
};

export const FallbackOnError: Story = {
  args: {
    src: 'https://example.com/broken-image.png',
    alt: 'Broken image',
    initials: 'KW',
    size: 'md',
  },
  render: (args) => html`
    <void-avatar src=${args.src} alt=${args.alt} initials=${args.initials} size=${args.size}></void-avatar>
  `,
};

const PEOPLE = [['Eva Silva', 'ES'], ['Noah Ito', 'NI'], ['Mei Chen', 'MC'], ['Bo Lind', 'BL'], ['Leo Hart', 'LH'], ['Ada Okafor', 'AO'], ['Runa Kvist', 'RK'], ['Olga Mori', 'OM']];

/** `color="auto"` picks one of eight fixed colours from the name. One person for each colour, in every size. */
export const Colors: Story = {
  render: () => html`
    <void-stack>
      ${(['sm', 'md', 'lg'] as const).map((size) => html`
        <void-cluster>
          ${PEOPLE.map(([name, initials]) => html`<void-avatar color="auto" alt=${name} initials=${initials} size=${size}></void-avatar>`)}
        </void-cluster>
      `)}
    </void-stack>
  `,
};

/** The colour stays on a selected and a hovered row. */
export const ColorsInAList: Story = {
  render: () => html`
    <void-list aria-label="People" style="max-inline-size: 22rem;">
      ${PEOPLE.slice(3).map(([name, initials], i) => html`
        <void-list-item interactive ?selected=${i === 1}>
          <void-identity>
            <void-avatar color="auto" alt=${name} initials=${initials} aria-hidden="true"></void-avatar>
            <void-row-text><span>${name}</span><span data-void-type="caption">Member</span></void-row-text>
          </void-identity>
        </void-list-item>
      `)}
    </void-list>
  `,
};

const STATUSES = ['online', 'away', 'offline'] as const;

/** `status` draws a dot that differs in shape as well as in colour, and is said after the name. */
export const Status: Story = {
  render: () => html`
    <void-stack>
      ${(['sm', 'md', 'lg'] as const).map((size) => html`
        <void-cluster>
          ${STATUSES.map((status, i) => html`<void-avatar status=${status} color="auto" alt=${PEOPLE[i][0]} initials=${PEOPLE[i][1]} size=${size}></void-avatar>`)}
          ${STATUSES.map((status, i) => html`<void-avatar status=${status} src="media/city.jpg" alt=${PEOPLE[i][0]} size=${size}></void-avatar>`)}
        </void-cluster>
      `)}
    </void-stack>
  `,
};

/** The gap around the dot shows the row behind the avatar. Beside a written name the avatar is hidden from a screen reader, so the state is written too. */
export const StatusInAList: Story = {
  render: () => html`
    <void-list aria-label="People" style="max-inline-size: 22rem;">
      ${PEOPLE.slice(0, 6).map(([name, initials], i) => html`
        <void-list-item interactive ?selected=${i === 1}>
          <void-identity size="sm">
            <void-avatar status=${STATUSES[i % 3]} color="auto" alt=${name} initials=${initials} aria-hidden="true"></void-avatar>
            <void-row-text><span>${name}</span><span data-void-type="caption">${['Online', 'Away', 'Offline'][i % 3]}</span></void-row-text>
          </void-identity>
        </void-list-item>
      `)}
    </void-list>
  `,
};

/** `status-label` is the word said for the state: "Survey helper, working". The dot still comes from `status`. */
export const StatusLabel: Story = {
  render: () => html`
    <void-cluster>
      <void-avatar status="online" color="auto" alt="Sam Rivera" initials="SR"></void-avatar>
      <void-avatar status="online" status-label="working" color="auto" alt="Survey helper" initials="SH"></void-avatar>
      <void-avatar status="away" status-label="idle" color="auto" alt="Night build" initials="NB"></void-avatar>
    </void-cluster>
  `,
};
