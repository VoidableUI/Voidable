import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';

// The patterns: the recurring pieces of an application screen. Every void-*
// tag in this file that is not a component is CSS only: the theme styles it
// and nothing registers it. No story here has any CSS of its own.
//
// Line comments only in this file: lint:manifest strips block comments with
// a pattern that pairs across files.
const meta: Meta = {
  title: 'Patterns/Application',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'CSS-only elements for the frame and the parts of a page: void-shell, void-page, void-page-head, void-section, void-cluster, void-figures, void-description-list, void-fieldset, void-rows, void-state, void-empty, void-link-preview, void-mention, void-profile-card and void-save-bar. Compose them; write no layout CSS.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

const inPage = (content: unknown) => html`<void-page>${content}</void-page>`;

// The frame: a bar, then the page at full width. At 390px the links move to a
// row of their own that scrolls sideways.
export const AppShell: Story = {
  render: () => html`
    <void-shell>
      <void-nav-bar>
        <void-brand><a href="#">Meridian</a></void-brand>
        <void-nav-links>
          <a href="#" aria-current="page">Overview</a>
          <a href="#">Stations</a>
          <a href="#">Passes</a>
          <a href="#">Live</a>
          <a href="#">Settings</a>
        </void-nav-links>
        <void-spacer></void-spacer>
        <void-state color="success" data-void-hide="narrow"><span data-void-type="code">eu-north-2</span></void-state>
      </void-nav-bar>
      <main>
        <void-page>
          <void-page-head>
            <span data-void-type="label">Network</span>
            <h1>Ground network</h1>
            <p>Forty-four stations on six continents.</p>
            <void-actions>
              <void-button>Schedule</void-button>
              <void-button variant="filled">Add station</void-button>
            </void-actions>
          </void-page-head>
          <void-figures>
            <void-figure>
              <span data-void-type="label">Stations online</span>
              <span data-void-type="value">41 <span data-void-type="unit">of 44</span></span>
              <span data-void-type="caption">2 in maintenance, 1 degraded</span>
            </void-figure>
            <void-figure>
              <span data-void-type="label">Passes today</span>
              <span data-void-type="value">1,284</span>
              <span data-void-type="caption"><void-delta trend="up">4.2%</void-delta> on last week</span>
            </void-figure>
            <void-figure>
              <span data-void-type="label">Downlink</span>
              <span data-void-type="value">79.6 <span data-void-type="unit">TB</span></span>
              <span data-void-type="caption">64% of the daily plan</span>
            </void-figure>
            <void-figure>
              <span data-void-type="label">Median latency</span>
              <span data-void-type="value">38 <span data-void-type="unit">ms</span></span>
              <span data-void-type="caption"><void-delta trend="down" invert>4 ms</void-delta> on last week</span>
            </void-figure>
          </void-figures>
        </void-page>
      </main>
    </void-shell>
  `,
};

// nav="side": a sidebar beside the page; a bar across the top below 48rem.
export const AppShellWithSidebar: Story = {
  render: () => html`
    <void-shell nav="side">
      <void-sidebar width="15rem">
        <void-brand><a href="#">Meridian</a></void-brand>
        <void-nav-links>
          <span data-void-type="label">Network</span>
          <a href="#" aria-current="page">Overview</a>
          <a href="#">Stations</a>
          <a href="#">Passes</a>
          <span data-void-type="label">Account</span>
          <a href="#">Settings</a>
          <a href="#">API tokens</a>
        </void-nav-links>
        <void-spacer></void-spacer>
        <void-state color="success" data-void-hide="narrow"><span data-void-type="code">eu-north-2</span></void-state>
      </void-sidebar>
      <main>
        <void-page>
          <void-page-head>
            <span data-void-type="label">Network / Stations</span>
            <h1>Svalbard 1</h1>
            <p>A 7.3 m antenna on Platåberget, in service since 2019.</p>
            <void-actions>
              <void-button>Pause</void-button>
              <void-button variant="filled">Schedule pass</void-button>
            </void-actions>
          </void-page-head>
          <void-section>
            <void-section-head>
              <h2>Details</h2>
              <void-state color="success" pulse>Tracking</void-state>
            </void-section-head>
            <void-description-list layout="grid" columns="4">
              <dl>
                <div><dt>Region</dt><dd>Arctic</dd></div>
                <div><dt>Position</dt><dd>78.23° N, 15.39° E</dd></div>
                <div><dt>Antenna</dt><dd>7.3 m</dd></div>
                <div><dt>Bands</dt><dd>S, X, Ka</dd></div>
              </dl>
            </void-description-list>
          </void-section>
        </void-page>
      </main>
    </void-shell>
  `,
};

// A label or breadcrumbs, the h1, one sentence, and the actions.
export const PageHead: Story = {
  render: () =>
    inPage(html`
      <void-page-head>
        <span data-void-type="label">Network / Stations</span>
        <h1>Svalbard 1</h1>
        <p>A 7.3 m antenna on Platåberget, in service since 2019.</p>
        <void-actions>
          <void-button>Export</void-button>
          <void-button>Pause</void-button>
          <void-button variant="filled">Schedule pass</void-button>
        </void-actions>
      </void-page-head>
      <void-page-head flush>
        <h1>API tokens</h1>
        <void-actions><void-button variant="filled">New token</void-button></void-actions>
      </void-page-head>
    `),
};

// More than four actions: the two people use most stay, the rest go in a menu, the destructive one last.
export const ActionsWithMenu: Story = {
  render: () => html`
    <void-actions>
      <void-button>Rename</void-button>
      <void-button>Share</void-button>
      <void-dropdown-menu align="end">
        <void-dropdown-menu-trigger><void-button variant="ghost" aria-label="More actions"><svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="8" r="1.25"></circle><circle cx="8" cy="8" r="1.25"></circle><circle cx="13" cy="8" r="1.25"></circle></svg></void-button></void-dropdown-menu-trigger>
        <void-dropdown-menu-content>
          <void-dropdown-menu-item value="move">Move</void-dropdown-menu-item>
          <void-dropdown-menu-item value="duplicate">Duplicate</void-dropdown-menu-item>
          <void-dropdown-menu-item value="export">Export</void-dropdown-menu-item>
          <void-dropdown-menu-item value="make-private">Make private</void-dropdown-menu-item>
          <void-dropdown-menu-item value="archive">Archive</void-dropdown-menu-item>
          <void-dropdown-menu-separator></void-dropdown-menu-separator>
          <void-dropdown-menu-item value="delete" destructive>Delete</void-dropdown-menu-item>
        </void-dropdown-menu-content>
      </void-dropdown-menu>
    </void-actions>
  `,
};

// A titled part of a page: no box. divided draws a hairline under the head
// for content with no line of its own.
export const Section: Story = {
  render: () =>
    inPage(html`
      <void-section>
        <void-section-head>
          <h2>Upcoming passes</h2>
          <p>Passes assigned to this station in the next 24 hours.</p>
          <void-actions><void-button size="sm">Assign</void-button></void-actions>
        </void-section-head>
        <void-rows>
          <void-row>
            <void-row-text><span>MRD-0412</span><span data-void-type="caption">X band, 9 min 40 s</span></void-row-text>
            <span data-void-type="code">14:02 UTC</span>
          </void-row>
          <void-row>
            <void-row-text><span>MRD-0388</span><span data-void-type="caption">S band, 6 min 12 s</span></void-row-text>
            <span data-void-type="code">14:31 UTC</span>
          </void-row>
        </void-rows>
      </void-section>
      <void-section divided gap="stack">
        <void-section-head>
          <h2>Identity</h2>
          <span data-void-type="label">Required</span>
        </void-section-head>
        <void-field label="Station name"><void-input value="Kiruna 3"></void-input><void-field-helper>Shown in schedules and alerts.</void-field-helper></void-field>
        <void-field label="Site code"><void-input value="KRN-3"></void-input></void-field>
        <void-actions justify="end">
          <void-button>Cancel</void-button>
          <void-button variant="filled">Save</void-button>
        </void-actions>
      </void-section>
      <!-- A ghost button that ends a line has its label on the column's edge,
           and a head is as tall with an action as without. -->
      <void-section>
        <void-section-head>
          <h2>Recent contacts</h2>
          <void-actions><void-button>View all</void-button></void-actions>
        </void-section-head>
        <void-rows>
          <void-row>
            <void-row-text><span>Svalbard 1</span><span data-void-type="caption">X band</span></void-row-text>
            <void-actions><void-state color="success">Tracking</void-state><void-button size="sm">Pause</void-button></void-actions>
          </void-row>
          <void-row>
            <void-row-text><span>Troll</span><span data-void-type="caption">S band</span></void-row-text>
            <void-actions><void-state>Idle</void-state><void-button size="sm">Resume</void-button></void-actions>
          </void-row>
        </void-rows>
        <void-actions justify="end">
          <void-button>Newer</void-button>
          <void-button>Older</void-button>
        </void-actions>
      </void-section>
      <void-split ratio="2:1">
        <void-section><h2>Activity</h2><p>The wider column of a split.</p></void-section>
        <void-section><h2>Notes</h2><p>The narrower one. Below 48rem they stack.</p></void-section>
      </void-split>
    `),
};

// Cards in as many columns as fit, each at least 16rem; the cards of a row
// are equally tall. One card is a link, one a button, one static.
export const CardGrid: Story = {
  render: () =>
    inPage(html`
      <void-card-grid>
        <void-card>
          <void-card-header>
            <void-card-title><a href="#ground-network">Ground network</a></void-card-title>
            <void-card-description>41 stations, 2 in maintenance.</void-card-description>
          </void-card-header>
          <void-card-body>Downlink at 79.6 TB today.</void-card-body>
        </void-card>
        <void-card>
          <void-card-header>
            <void-card-title><button type="button">Add a station</button></void-card-title>
            <void-card-description>Register a new antenna.</void-card-description>
          </void-card-header>
          <void-card-body>Opens the registration form.</void-card-body>
        </void-card>
        <void-card>
          <void-card-header><void-card-title>Static card</void-card-title></void-card-header>
          <void-card-body>No control: nothing to click.</void-card-body>
        </void-card>
      </void-card-grid>
    `),
};

// A kanban board: lanes side by side that scroll sideways instead of
// wrapping. The empty lane shows a dashed area; the last one says why it is
// empty. BoardFixedHeight bounds the board, so each lane scrolls its cards
// under a head that stays in view.
const boardLanes = html`
        <void-board-column>
          <void-board-column-head>
            <h2>To do</h2>
            <span data-void-type="caption">4</span>
            <void-actions><void-button size="sm">Add</void-button></void-actions>
          </void-board-column-head>
          <void-card>
            <void-card-header>
              <void-card-title><a href="#issue-41">Rotate the ground keys</a></void-card-title>
              <void-card-description>Due Friday.</void-card-description>
            </void-card-header>
            <void-card-body>Ground network</void-card-body>
          </void-card>
          <void-card>
            <void-card-header>
              <void-card-title><a href="#issue-42">Retire the backup link</a></void-card-title>
            </void-card-header>
            <void-card-body>Kiruna 3</void-card-body>
          </void-card>
          <void-card>
            <void-card-header>
              <void-card-title><a href="#issue-44">Write the handover notes</a></void-card-title>
            </void-card-header>
            <void-card-body>Two sections left.</void-card-body>
          </void-card>
          <void-card>
            <void-card-header>
              <void-card-title><a href="#issue-45">Renew the Svalbard licence</a></void-card-title>
            </void-card-header>
            <void-card-body>Expires in March.</void-card-body>
          </void-card>
        </void-board-column>
        <void-board-column>
          <void-board-column-head>
            <h2>In progress</h2>
            <void-badge color="info" variant="outline">1</void-badge>
          </void-board-column-head>
          <void-card>
            <void-card-header>
              <void-card-title><a href="#issue-40">Calibrate the Kiruna antenna</a></void-card-title>
            </void-card-header>
            <void-card-body>Waiting for the next pass.</void-card-body>
          </void-card>
        </void-board-column>
        <void-board-column>
          <void-board-column-head>
            <h2>In review</h2>
            <span data-void-type="caption">0</span>
          </void-board-column-head>
        </void-board-column>
        <void-board-column>
          <void-board-column-head>
            <h2>Done</h2>
            <span data-void-type="caption">2</span>
          </void-board-column-head>
          <void-card>
            <void-card-header>
              <void-card-title><a href="#issue-38">Move to the standby node</a></void-card-title>
            </void-card-header>
            <void-card-body>Finished on Monday.</void-card-body>
          </void-card>
          <void-card>
            <void-card-header>
              <void-card-title><a href="#issue-37">Drain the old queue</a></void-card-title>
            </void-card-header>
            <void-card-body>Finished on Tuesday.</void-card-body>
          </void-card>
        </void-board-column>
        <void-board-column>
          <void-board-column-head>
            <h2>Blocked</h2>
            <span data-void-type="caption">0</span>
          </void-board-column-head>
          <void-empty size="sm" bordered>
            <p>Nothing is blocked.</p>
          </void-empty>
        </void-board-column>
`;

export const Board: Story = {
  render: () => html`<void-page>
      <void-board role="group" aria-label="Release board">${boardLanes}</void-board>
    </void-page>`,
};

// The centred column a page can still ask for.
export const PageColumn: Story = {
  render: () => html`<void-page width="column">
      <void-page-head><h1>Ground network</h1><p>Forty-four stations on six continents.</p></void-page-head>
      <void-section><h2>About</h2><p>In a column the text and the fields fill the column.</p></void-section>
    </void-page>`,
};

// The heading beside the fields, for forms and settings at full width.
export const SectionHeadSide: Story = {
  render: () =>
    inPage(html`
      <void-section head="side" gap="stack">
        <void-section-head><h2>Identity</h2><p>How operators find the station.</p></void-section-head>
        <void-field label="Name"><void-input name="name" value="Kiruna 3"></void-input></void-field>
        <void-field label="Site code"><void-input name="code" value="KRN"></void-input></void-field>
      </void-section>
    `),
};

export const BoardFixedHeight: Story = {
  render: () => html`<void-page>
      <void-board role="group" aria-label="Release board" style="--void-board-height: 16rem">${boardLanes}</void-board>
    </void-page>`,
};

// Rows that are one link or one button: the control sits in the row text and
// is stretched over the whole row. The state is decoration.
export const LinkRows: Story = {
  render: () =>
    inPage(html`
      <void-rows>
        <void-row>
          <void-row-text>
            <a href="#kiruna">Kiruna 3</a>
            <span data-void-type="caption">Online since March</span>
          </void-row-text>
          <void-state color="success">Online</void-state>
        </void-row>
        <void-row>
          <void-row-text><button type="button">Add a station</button></void-row-text>
        </void-row>
        <void-row>
          <void-row-text>Static row</void-row-text>
        </void-row>
      </void-rows>
    `),
};

// Unsaved changes: switch something and the bar appears at the bottom of the
// window. The status before it is always in the page, so a screen reader reads
// the count when it changes. While the bar is shown <html> has data-void-save-bar,
// which keeps the field with focus above it.
const countChanges = (event: Event) => {
  const main = (event.currentTarget as HTMLElement).closest('main')!;
  const count = [...main.querySelectorAll('void-switch')].filter((el) => (el as HTMLElement & { checked: boolean }).checked).length;
  const text = count === 1 ? '1 unsaved change' : `${count} unsaved changes`;
  main.querySelector('void-save-bar')!.toggleAttribute('hidden', count === 0);
  document.documentElement.toggleAttribute('data-void-save-bar', count > 0);
  main.querySelector('void-save-bar p')!.textContent = text;
  main.querySelector('void-save-bar-status')!.textContent = count ? text : '';
};

export const SaveBar: Story = {
  // The next story has no bar, and <html> stays.
  beforeEach: () => () => document.documentElement.removeAttribute('data-void-save-bar'),
  render: () => html`
    <void-shell>
      <main>
        <void-page>
          <void-page-head><h1>Notifications</h1></void-page-head>
          <void-rows>
            ${['Station offline', 'Pass moved', 'Pass cancelled', 'Weekly summary', 'New sign-in', 'Token expires', 'Invoice ready', 'Member joined', 'Member left', 'Planned maintenance', 'Storage almost full', 'Product news'].map(
              (name) => html`<void-row><void-row-text>${name}</void-row-text><void-switch aria-label=${name} @void-change=${countChanges}></void-switch></void-row>`,
            )}
          </void-rows>
        </void-page>
        <void-save-bar-status role="status"></void-save-bar-status>
        <void-save-bar hidden>
          <p></p>
          <void-actions>
            <void-button>Discard</void-button>
            <void-button variant="filled">Save changes</void-button>
          </void-actions>
        </void-save-bar>
      </main>
    </void-shell>
  `,
};

// The card of a link: the three sizes, one without a picture, long texts, and loading.
export const LinkPreview: Story = {
  render: () =>
    inPage(html`
      <void-stack>
        <void-link-preview size="sm" style="--void-link-preview-tint: #2f6f4f">
          <img src="media/ice.jpg" alt="" width="1600" height="1200">
          <void-link-preview-site><img src="media/emoji/sprout.svg" alt=""> Field Notes</void-link-preview-site>
          <void-link-preview-title><a href="#notes/12">Reading ice from the air</a></void-link-preview-title>
          <void-link-preview-description>What a survey flight sees in an hour, and what it misses.</void-link-preview-description>
        </void-link-preview>
        <void-link-preview style="--void-link-preview-tint: #3b5bdb">
          <img src="media/storm.jpg" alt="" width="1600" height="1067">
          <void-link-preview-site><img src="media/emoji/sun.svg" alt=""> Storm Desk</void-link-preview-site>
          <void-link-preview-title><a href="#storms/7">A storm from above</a></void-link-preview-title>
          <void-link-preview-description>Clouds over the South Pacific, photographed from orbit.</void-link-preview-description>
        </void-link-preview>
        <void-link-preview size="lg" style="--void-link-preview-tint: #c2410c">
          <img src="media/city.jpg" alt="" width="1600" height="1064">
          <void-link-preview-site><img src="media/emoji/ghost.svg" alt=""> Night Lights</void-link-preview-site>
          <void-link-preview-title><a href="#lights/3">A coast at night</a></void-link-preview-title>
          <void-link-preview-description>How to tell a harbour from a motorway at four hundred kilometres.</void-link-preview-description>
        </void-link-preview>
        <void-link-preview style="--void-link-preview-tint: #16a34a">
          <void-link-preview-site><img src="media/emoji/sprout.svg" alt=""> Field Notes</void-link-preview-site>
          <void-link-preview-title><a href="#notes/12">Reading ice from the air</a></void-link-preview-title>
          <void-link-preview-description>What a survey flight sees in an hour, and what it misses.</void-link-preview-description>
        </void-link-preview>
        <void-link-preview>
          <void-link-preview-site><img src="media/emoji/robot.svg" alt=""> Open Weather Forum</void-link-preview-site>
          <void-link-preview-title><a href="#forum/2">Everything that was said about the storm of last week, in one very long title that nobody cut before it was sent</a></void-link-preview-title>
          <void-link-preview-description>The whole conversation, from the first warning to the last report, with every chart and every photograph that somebody attached on the way, and the long argument about what the numbers mean that took up most of the second day and was never quite settled.</void-link-preview-description>
        </void-link-preview>
        <void-link-preview loading></void-link-preview>
      </void-stack>
    `),
};

// A name in running text: plain, a button, a link, and the reader's own.
export const Mention: Story = {
  render: () =>
    inPage(html`
      <p><void-mention>@mara</void-mention> can you check the antenna? <void-mention><button type="button">@night-crew</button></void-mention> can help, <void-mention><a href="#people/survey">@survey-helper</a></void-mention> has the plan, and <void-mention self>@robin</void-mention> gets the result.</p>
    `),
};

// The card of a name, opened with the pointer, with Tab or with a tap.
export const MentionWithCard: Story = {
  render: () =>
    inPage(html`
      <div>
        <void-hover-card align="start">
          <void-hover-card-trigger><void-mention><button type="button">@survey-helper</button></void-mention></void-hover-card-trigger>
          <void-hover-card-content>
            <void-profile-card>
              <void-profile-card-head><void-avatar size="sm" color="auto" initials="SH" aria-hidden="true"></void-avatar><void-profile-card-name>Survey helper</void-profile-card-name><void-badge variant="outline" size="sm" color="info">Program</void-badge></void-profile-card-head>
              <void-profile-card-status><void-status-dot status="online" aria-hidden="true"></void-status-dot> Working <code>survey-12</code></void-profile-card-status>
              <void-description-list justify="start"><dl><div><dt>Version</dt><dd>4.2</dd></div><div><dt>Station</dt><dd>North pier</dd></div></dl></void-description-list>
            </void-profile-card>
          </void-hover-card-content>
        </void-hover-card>
        has the plan for tonight.
      </div>
    `),
};

// The card of a name: online, away, offline, a role nobody holds, a group, loading, and nothing to show.
export const ProfileCard: Story = {
  render: () =>
    inPage(html`
      <void-card-grid>
        <void-card><void-card-body><void-profile-card>
          <void-profile-card-head><void-avatar size="sm" color="auto" initials="SH" aria-hidden="true"></void-avatar><void-profile-card-name>Survey helper</void-profile-card-name><void-badge variant="outline" size="sm" color="info">Program</void-badge></void-profile-card-head>
          <void-profile-card-status><void-status-dot status="online" aria-hidden="true"></void-status-dot> Working <code>survey-12</code></void-profile-card-status>
          <void-description-list justify="start"><dl><div><dt>Version</dt><dd>4.2</dd></div><div><dt>Station</dt><dd>North pier</dd></div></dl></void-description-list>
        </void-profile-card></void-card-body></void-card>
        <void-card><void-card-body><void-profile-card>
          <void-profile-card-head><void-avatar size="sm" color="auto" initials="ML" aria-hidden="true"></void-avatar><void-profile-card-name>Mara Lind</void-profile-card-name><void-badge variant="outline" size="sm" color="success">Person</void-badge></void-profile-card-head>
          <void-profile-card-status><void-status-dot status="away" aria-hidden="true"></void-status-dot> Away</void-profile-card-status>
          <void-profile-card-text>Last seen 20 minutes ago</void-profile-card-text>
        </void-profile-card></void-card-body></void-card>
        <void-card><void-card-body><void-profile-card>
          <void-profile-card-head><void-avatar size="sm" color="auto" initials="TO" aria-hidden="true"></void-avatar><void-profile-card-name>Tide office</void-profile-card-name><void-badge variant="outline" size="sm" color="info">Program</void-badge></void-profile-card-head>
          <void-profile-card-text>Holds @harbour</void-profile-card-text>
          <void-profile-card-status><void-status-dot status="offline" aria-hidden="true"></void-status-dot> Offline</void-profile-card-status>
          <void-profile-card-text>Last seen yesterday at 4:20 PM</void-profile-card-text>
        </void-profile-card></void-card-body></void-card>
        <void-card><void-card-body><void-profile-card>
          <void-profile-card-head><void-profile-card-name>@harbour</void-profile-card-name></void-profile-card-head>
          <void-profile-card-text>Nobody holds this role right now</void-profile-card-text>
        </void-profile-card></void-card-body></void-card>
        <void-card><void-card-body><void-profile-card>
          <void-profile-card-head><void-profile-card-name>@night-crew</void-profile-card-name><void-badge variant="outline" size="sm">Group</void-badge></void-profile-card-head>
          <void-profile-card-text>6 members</void-profile-card-text>
        </void-profile-card></void-card-body></void-card>
        <void-card><void-card-body><void-profile-card aria-busy="true">
          <void-profile-card-head><void-profile-card-name>@mara</void-profile-card-name></void-profile-card-head>
          <void-skeleton shape="text"></void-skeleton>
        </void-profile-card></void-card-body></void-card>
        <void-card><void-card-body><void-profile-card>
          <void-profile-card-head><void-profile-card-name>@mara</void-profile-card-name></void-profile-card-head>
          <void-profile-card-text>No details available</void-profile-card-text>
        </void-profile-card></void-card-body></void-card>
      </void-card-grid>
    `),
};

// A column that stays stuck: beside the list on a wide screen, above it
// below 48rem. Narrow the viewport and scroll to see it.
export const StickySplit: Story = {
  render: () =>
    inPage(html`
      <void-split ratio="1:2">
        <void-stack sticky="always">
          <span data-void-type="label">Pass geometry</span>
          <void-skeleton style="height: 8rem"></void-skeleton>
        </void-stack>
        <void-rows>
          ${[1041, 1042, 1043, 1044, 1045, 1046, 1047, 1048, 1049, 1050].map(
            (n) => html`<void-row><void-row-text><p>Pass ${n}</p></void-row-text></void-row>`,
          )}
        </void-rows>
      </void-split>
    `),
};

// The label recipe: one attribute, the small quiet name of a thing.
export const Labels: Story = {
  render: () =>
    inPage(html`
      <void-stack gap="group">
        <void-stack gap="tight">
          <span data-void-type="label">Stations online</span>
          <span data-void-type="value">41 <span data-void-type="unit">of 44</span></span>
          <span data-void-type="caption">2 in maintenance, 1 degraded</span>
        </void-stack>
        <void-section>
          <void-section-head>
            <h2>Hardware</h2>
            <span data-void-type="caption">Last checked 4 min ago</span>
          </void-section-head>
          <void-description-list>
            <dl>
              <div><dt>Receiver</dt><dd>Nominal</dd></div>
              <div><dt>Feed temperature</dt><dd>−41.2 °C</dd></div>
            </dl>
          </void-description-list>
        </void-section>
      </void-stack>
    `),
};

// One number that matters: label, value with its unit, optional progress,
// caption with an optional change.
export const Figures: Story = {
  render: () =>
    inPage(html`
      <void-figures>
        <void-figure>
          <span data-void-type="label">Stations online</span>
          <span data-void-type="value">41 <span data-void-type="unit">of 44</span></span>
          <span data-void-type="caption">2 in maintenance, 1 degraded</span>
        </void-figure>
        <void-figure>
          <span data-void-type="label">Passes today</span>
          <span data-void-type="value">1,284</span>
          <span data-void-type="caption"><void-delta trend="up">4.2%</void-delta> on last week</span>
        </void-figure>
        <void-figure>
          <span data-void-type="label">Downlink</span>
          <span data-void-type="value">79.6 <span data-void-type="unit">TB</span></span>
          <void-progress value="64" size="sm" aria-label="Downlink, 64% of the daily plan"></void-progress>
          <span data-void-type="caption">64% of the daily plan</span>
        </void-figure>
        <void-figure>
          <span data-void-type="label">Median latency</span>
          <span data-void-type="value">38 <span data-void-type="unit">ms</span></span>
          <span data-void-type="caption"><void-delta trend="down" invert>4 ms</void-delta> on last week</span>
        </void-figure>
      </void-figures>
      <void-figures columns="3">
        <void-figure>
          <span data-void-type="label">Uptime</span>
          <span data-void-type="value" data-size="sm">99.98 <span data-void-type="unit">%</span></span>
          <span data-void-type="caption">last 30 days</span>
        </void-figure>
        <void-figure>
          <span data-void-type="label">Antenna</span>
          <span data-void-type="value" data-size="sm">7.3 <span data-void-type="unit">m</span></span>
          <span data-void-type="caption">S, X and Ka band</span>
        </void-figure>
        <void-figure>
          <span data-void-type="label">Wind</span>
          <span data-void-type="value" data-size="sm">9 <span data-void-type="unit">m/s</span></span>
          <span data-void-type="caption">limit 25 m/s</span>
        </void-figure>
      </void-figures>
    `),
};

// Named groups of fields around a native fieldset: no frame, bordered, disabled.
export const Fieldset: Story = {
  render: () =>
    inPage(html`
      <form>
        <void-fieldset>
          <fieldset>
            <legend>Antenna</legend>
            <void-field label="Name"><void-input name="a-name" value="Kiruna 3"></void-input></void-field>
            <void-field label="Band">
              <void-select>
                <select name="a-band"><option>S band</option><option>X band</option></select>
              </void-select>
            </void-field>
            <void-switch name="a-auto" value="yes" checked>Track automatically</void-switch>
          </fieldset>
        </void-fieldset>
        <void-fieldset>
          <fieldset>
            <legend>Backup antenna</legend>
            <void-field label="Name"><void-input name="b-name" value="Kiruna 3"></void-input></void-field>
            <void-field label="Band">
              <void-select>
                <select name="b-band"><option>S band</option><option>X band</option></select>
              </void-select>
            </void-field>
            <void-switch name="b-auto" value="yes" checked>Track automatically</void-switch>
          </fieldset>
        </void-fieldset>
        <void-fieldset variant="bordered">
          <fieldset>
            <legend>Receiver</legend>
            <void-field label="Name"><void-input name="c-name" value="Kiruna 3"></void-input></void-field>
            <void-field label="Band">
              <void-select>
                <select name="c-band"><option>S band</option><option>X band</option></select>
              </void-select>
            </void-field>
            <void-switch name="c-auto" value="yes" checked>Track automatically</void-switch>
          </fieldset>
        </void-fieldset>
        <void-fieldset variant="bordered">
          <fieldset disabled>
            <legend>Transmitter</legend>
            <void-field label="Name"><void-input name="d-name" value="Kiruna 3"></void-input></void-field>
            <void-field label="Band">
              <void-select>
                <select name="d-band"><option>S band</option><option>X band</option></select>
              </void-select>
            </void-field>
            <void-switch name="d-auto" value="yes" checked>Track automatically</void-switch>
          </fieldset>
        </void-fieldset>
      </form>
    `),
};

// Labels and values around a native dl: rows, two columns of rows, a grid.
export const DescriptionList: Story = {
  render: () =>
    inPage(html`
      <void-description-list layout="grid" columns="4">
        <dl>
          <div><dt>Region</dt><dd>Arctic</dd></div>
          <div><dt>Antenna</dt><dd>7.3 m</dd></div>
          <div><dt>Bands</dt><dd>S, X, Ka</dd></div>
          <div><dt>Uptime</dt><dd>99.98%</dd></div>
          <div><dt>Passes today</dt><dd>212</dd></div>
          <div><dt>Downlink today</dt><dd>14.2 TB</dd></div>
          <div><dt>State</dt><dd><void-state color="success">Online</void-state></dd></div>
          <div><dt>Site code</dt><dd data-void-type="code">SVB-1</dd></div>
        </dl>
      </void-description-list>
      <void-description-list>
        <dl>
          <div><dt>Region</dt><dd>Arctic</dd></div>
          <div><dt>Position</dt><dd>78.23° N, 15.39° E</dd></div>
          <div><dt>Antenna</dt><dd>7.3 m</dd></div>
          <div><dt>Site code</dt><dd data-void-type="code">SVB-1</dd></div>
        </dl>
      </void-description-list>
      <void-description-list columns="2">
        <dl>
          <div><dt>Receiver</dt><dd>Nominal</dd></div>
          <div><dt>Drive</dt><dd>Nominal</dd></div>
          <div><dt>Feed temperature</dt><dd>−41.2 °C</dd></div>
          <div><dt>Wind</dt><dd>9 m/s</dd></div>
        </dl>
      </void-description-list>
      <void-description-list justify="start">
        <dl>
          <div><dt>Operator</dt><dd>Kongsberg Satellite Services</dd></div>
          <div><dt>State</dt><dd><void-state color="success">Online</void-state></dd></div>
          <div><dt>Notes</dt><dd>Closed to visitors from November to February; deliveries by arrangement.</dd></div>
        </dl>
      </void-description-list>
    `),
};

// One thing per line with a control or a value at the end.
export const Rows: Story = {
  render: () =>
    inPage(html`
      <void-rows>
        <void-row>
          <void-row-text>
            <span>Accept passes automatically</span>
            <span data-void-type="caption">New passes are scheduled without review.</span>
          </void-row-text>
          <void-switch checked aria-label="Accept passes automatically"></void-switch>
        </void-row>
        <void-row>
          <void-row-text>
            <span>Weather hold</span>
            <span data-void-type="caption">Pause scheduling above 25 m/s wind.</span>
          </void-row-text>
          <void-switch aria-label="Weather hold"></void-switch>
        </void-row>
        <void-row>
          <void-row-text>
            <span>Region</span>
            <span data-void-type="caption">Where new stations are created.</span>
          </void-row-text>
          <span data-void-type="code">eu-north-2</span>
        </void-row>
      </void-rows>
    `),
};

// Rows in a narrow column: a long caption wraps inside the text column and
// leaves the control beside it; in the narrower column the control moves under
// the text. --void-rows-label-width is the most width a text asks for.
export const RowsThatWrap: Story = {
  render: () =>
    inPage(html`
      <void-stack>
        <div style="max-inline-size: 420px">
          <void-rows>
            <void-row>
              <void-row-text>
                <span>Density</span>
                <span data-void-type="caption">Rows.</span>
              </void-row-text>
              <void-segmented-control value="normal" aria-label="Density">
                <void-segmented-control-item value="compact">Compact</void-segmented-control-item>
                <void-segmented-control-item value="normal">Normal</void-segmented-control-item>
                <void-segmented-control-item value="roomy">Roomy</void-segmented-control-item>
              </void-segmented-control>
            </void-row>
            <void-row>
              <void-row-text>
                <span>Spacing</span>
                <span data-void-type="caption">How much room each row of a table takes, from tight rows that show the most at once to roomy rows that are easier to read.</span>
              </void-row-text>
              <void-segmented-control value="normal" aria-label="Spacing">
                <void-segmented-control-item value="compact">Compact</void-segmented-control-item>
                <void-segmented-control-item value="normal">Normal</void-segmented-control-item>
                <void-segmented-control-item value="roomy">Roomy</void-segmented-control-item>
              </void-segmented-control>
            </void-row>
          </void-rows>
        </div>
        <div style="max-inline-size: 260px">
          <void-rows>
            <void-row>
              <void-row-text>
                <span>Density</span>
                <span data-void-type="caption">Rows.</span>
              </void-row-text>
              <void-segmented-control value="normal" aria-label="Density, narrow">
                <void-segmented-control-item value="compact">Compact</void-segmented-control-item>
                <void-segmented-control-item value="normal">Normal</void-segmented-control-item>
                <void-segmented-control-item value="roomy">Roomy</void-segmented-control-item>
              </void-segmented-control>
            </void-row>
          </void-rows>
        </div>
      </void-stack>
    `),
};

// A tone on a row: its text and the code text in it are one status colour.
export const RowsWithTone: Story = {
  render: () =>
    inPage(html`
      <void-rows>
        <void-row>
          <span>Carrier lock on MRD-0412</span>
          <span data-void-type="code">14:02:11</span>
        </void-row>
        <void-row color="warning">
          <void-row-text>
            <span>Warning: signal to noise below 5 dB</span>
            <span data-void-type="caption">Tromsø 2, X band</span>
          </void-row-text>
          <span data-void-type="code">14:02:48</span>
        </void-row>
        <void-row color="error">
          <span>Error: carrier lost</span>
          <span data-void-type="code">14:03:05</span>
        </void-row>
        <void-row color="success">
          <span>Carrier lock restored</span>
          <span data-void-type="code">14:03:40</span>
        </void-row>
      </void-rows>
    `),
};

// Badges, tags, states and short metadata in a row that wraps: on the page,
// in a card and in a table cell. Each gap, justify and valign once.
export const Cluster: Story = {
  render: () =>
    inPage(html`
      <void-section>
        <void-section-head>
          <h2>Svalbard 1</h2>
          <void-cluster><void-state color="success">Online</void-state><void-badge variant="outline">Polar</void-badge></void-cluster>
        </void-section-head>
        <void-cluster gap="inside">
          <void-state color="success">Tracking</void-state>
          <span data-void-type="caption">41.7° elevation</span>
          <span data-void-type="caption">Updated 14:03</span>
        </void-cluster>
        <void-cluster>
          ${['S band', 'X band', 'Ka band', 'Uplink', 'Downlink', 'Ranging', 'Polar orbit', 'Night shift', 'Radome', 'Redundant power'].map((t) => html`<void-tag>${t}</void-tag>`)}
        </void-cluster>
      </void-section>
      <void-section>
        <void-section-head><h2>In a table</h2></void-section-head>
        <void-table aria-label="Stations">
          <table>
            <thead><tr><th>Station</th><th>Bands</th></tr></thead>
            <tbody>
              <tr><td>Svalbard 1</td><td><void-cluster><void-tag size="sm">S band</void-tag><void-tag size="sm">X band</void-tag><void-tag size="sm">Ka band</void-tag><void-tag size="sm">Uplink</void-tag><void-tag size="sm">Ranging</void-tag></void-cluster></td></tr>
              <tr><td>Troll</td><td><void-cluster><void-tag size="sm">S band</void-tag></void-cluster></td></tr>
            </tbody>
          </table>
        </void-table>
      </void-section>
      <void-section>
        <void-section-head><h2>Gap, justify and valign</h2></void-section-head>
        ${['tight', 'inside', 'stack'].map((gap) => html`<void-cluster gap=${gap}><void-tag>gap</void-tag><void-tag>${gap}</void-tag><void-tag>three</void-tag></void-cluster>`)}
        ${['start', 'center', 'end', 'between'].map((justify) => html`<void-cluster justify=${justify}><void-tag>justify</void-tag><void-tag>${justify}</void-tag><void-tag>three</void-tag></void-cluster>`)}
        ${['start', 'center', 'baseline', 'end'].map((valign) => html`<void-cluster valign=${valign}><void-badge size="lg">valign</void-badge><void-badge size="sm">${valign}</void-badge><span>text</span></void-cluster>`)}
      </void-section>
    `),
};

// A state as a dot and a word, an error as a triangle and a word: colour is never the only signal.
export const State: Story = {
  render: () =>
    inPage(html`
      <void-stack gap="tight">
        <void-state color="success">Online</void-state>
        <void-state color="success" pulse>Tracking MRD-0412</void-state>
        <void-state color="info">Maintenance</void-state>
        <void-state color="warning">Degraded</void-state>
        <void-state color="caution">At risk</void-state>
        <void-state color="error">Offline</void-state>
        <void-state color="notice">Preview</void-state>
        <void-state>Idle</void-state>
        <void-state size="lg" color="success" pulse>Tracking MRD-0412</void-state>
        <void-state size="lg" color="error">Offline</void-state>
      </void-stack>
    `),
};

// Nothing here, why, and what to do about it.
export const EmptyState: Story = {
  render: () =>
    inPage(html`
      <void-empty bordered>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"></circle><path d="m20 20-4.5-4.5"></path></svg>
        <h3>No passes match</h3>
        <p>Nothing is assigned to this station in the next 24 hours. Try another band, or assign a pass.</p>
        <void-actions>
          <void-button>Clear filters</void-button>
          <void-button variant="filled">Assign a pass</void-button>
        </void-actions>
      </void-empty>
      <void-empty size="sm">
        <h3>No notes</h3>
        <p>Notes are shown to the operator on call.</p>
        <void-actions><void-button size="sm">Add a note</void-button></void-actions>
      </void-empty>
    `),
};

// Who or what a line is about: an avatar, a name and a caption, in three sizes.
export const Identity: Story = {
  render: () =>
    inPage(html`
      <void-section>
        <void-section-head><h2>Sizes</h2></void-section-head>
        <void-stack>
          <void-identity size="sm"><void-avatar initials="AO" aria-hidden="true"></void-avatar><void-row-text><span>Ada Okafor</span><span data-void-type="caption">size="sm"</span></void-row-text></void-identity>
          <void-identity><void-avatar initials="AO" aria-hidden="true"></void-avatar><void-row-text><span>Ada Okafor</span><span data-void-type="caption">size="md", the default</span></void-row-text></void-identity>
          <void-identity size="lg"><void-avatar initials="AO" aria-hidden="true"></void-avatar><void-row-text><span>Ada Okafor</span><span data-void-type="caption">size="lg"</span></void-row-text></void-identity>
          <void-identity><void-avatar initials="AO" size="sm" aria-hidden="true"></void-avatar><void-row-text><span>Ada Okafor</span><span data-void-type="caption">size="sm" on the avatar alone</span></void-row-text></void-identity>
        </void-stack>
      </void-section>
      <void-section>
        <void-section-head><h2>History</h2></void-section-head>
        <void-rows>
          <void-row><void-identity><void-avatar initials="AO" aria-hidden="true"></void-avatar><void-row-text><a href="#ada">Ada Okafor</a><span data-void-type="caption">Changed the role of Runa Kvist to editor</span></void-row-text></void-identity><span data-void-type="caption">10:42</span></void-row>
          <void-row><void-identity><void-avatar initials="NB" aria-hidden="true"></void-avatar><void-row-text><span>Night build</span><span data-void-type="caption">Published the nightly report</span></void-row-text></void-identity><span data-void-type="caption">02:00</span></void-row>
        </void-rows>
      </void-section>
      <void-section>
        <void-section-head><h2>Add people</h2></void-section-head>
        <void-list aria-label="People to add">
          <void-list-item interactive><void-identity><void-avatar initials="RK" aria-hidden="true"></void-avatar><void-row-text><span>Runa Kvist</span><span data-void-type="caption">runa@meridian.example</span></void-row-text></void-identity></void-list-item>
          <void-list-item interactive selected><void-identity><void-avatar initials="AO" aria-hidden="true"></void-avatar><void-row-text><span>Ada Okafor</span><span data-void-type="caption">ada@meridian.example</span></void-row-text></void-identity></void-list-item>
        </void-list>
      </void-section>
    `),
};

// The head of a page about one thing: the name as large as a page title, all of a long name and caption, with the buttons in the middle beside them.
export const IdentityPageHead: Story = {
  render: () =>
    inPage(html`
      <void-page-head>
        <void-identity size="lg" wrap>
          <void-avatar initials="TP" aria-hidden="true"></void-avatar>
          <void-row-text>
            <h1>Tide planner for the northern harbours and the outer islands, with the winter timetable</h1>
            <span data-void-type="caption">Works out when each boat can leave and come back, from the tide tables, the depth of the channel and the load on board, and tells the crew when the plan changes.</span>
          </void-row-text>
        </void-identity>
        <void-actions><void-button>Settings</void-button><void-button variant="filled">Install</void-button></void-actions>
      </void-page-head>
    `),
};

export const ReactionBar: Story = {
  render: () =>
    inPage(html`
      <void-section>
        <void-section-head><h2>Reaction bar</h2></void-section-head>
        <void-reaction-bar>
          <void-reaction value="👍" count="3" pressed>👍</void-reaction>
          <void-reaction value="👀" count="2">👀</void-reaction>
          <void-reaction value="🎉" count="1">🎉</void-reaction>
        </void-reaction-bar>
      </void-section>
    `),
};

export const Prose: Story = {
  render: () =>
    inPage(html`
      <void-prose>
        <h1>Deployment summary</h1>
        <p>Service switched to the standby node with <code>--graceful</code> enabled. See the <a href="#details">notes</a> below.</p>
        <blockquote><p>Verify link health before resuming automated schedules.</p></blockquote>
        <ul>
          <li>Check primary health probe</li>
          <li>Confirm queue drain</li>
        </ul>
        <ul>
          <li><input type="checkbox" checked disabled /> Health check verified</li>
          <li><input type="checkbox" disabled /> Handoff logged</li>
        </ul>
        <pre><code>void-prose[width="full"] { max-inline-size: none; }</code></pre>
        <hr />
        <table>
          <thead>
            <tr><th>Channel</th><th>Status</th></tr>
          </thead>
          <tbody>
            <tr><td>Primary</td><td>Active</td></tr>
            <tr><td>Backup</td><td>Ready</td></tr>
          </tbody>
        </table>
      </void-prose>
    `),
};

export const ProseCompact: Story = {
  render: () =>
    inPage(html`
      <div style="max-width: 24rem;">
        <void-prose compact width="full">
          <h2>Reply note</h2>
          <p>Compact rhythm scales headings cleanly and tightens block spacing inside narrow cards or message rows.</p>
          <ul>
            <li>Line one with <code>inline code</code></li>
            <li>Line two with a <a href="#more">reference link</a></li>
          </ul>
          <pre><code>{"status":"ok","nodes":4,"region":"north"}</code></pre>
        </void-prose>
      </div>
    `),
};

export const ProsePreserve: Story = {
  render: () =>
    inPage(html`
      <div style="max-width: 24rem;">
        <void-prose preserve>First line preserved
  Indented detail line
URL: https://example.invalid/very/long/status/endpoint/path/without/any/whitespace
Done</void-prose>
      </div>
    `),
};
