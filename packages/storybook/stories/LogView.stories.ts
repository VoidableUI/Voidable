import { html, type TemplateResult } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import type { LogEntry, VoidLogView } from '@voidable/ui';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Log View',
  component: 'void-log-view',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A live, growing log. Add lines from a script with `append()`; only the visible ones are in the DOM. `follow` keeps it at its end, and the parts add a title, search, a copy button and a way back to the end. ANSI colours are drawn with the theme\'s inks.',
      },
    },
  },
  argTypes: argTypesFor('void-log-view'),
};

export default meta;
type Story = StoryObj;

const parts = (title: string): TemplateResult => html`
  <void-log-view-header>
    <void-log-view-title>${title}</void-log-view-title>
    <void-log-view-search><input type="search" placeholder="Search" /></void-log-view-search>
    <void-log-view-count></void-log-view-count>
    <void-log-view-previous><button type="button"></button></void-log-view-previous>
    <void-log-view-next><button type="button"></button></void-log-view-next>
    <void-log-view-copy><button type="button"></button></void-log-view-copy>
  </void-log-view-header>
  <void-log-view-body></void-log-view-body>
  <void-log-view-latest><button type="button"></button></void-log-view-latest>
`;

const START = Date.UTC(2026, 0, 5, 9, 30);
const request = (i: number): LogEntry => {
  const status = i % 23 === 7 ? 500 : i % 9 === 4 ? 404 : 200;
  const ink = status === 200 ? 32 : status === 404 ? 33 : 31;
  return {
    text: `\x1b[2m${String(i).padStart(6, '0')}\x1b[0m GET /api/projects/${i % 40} \x1b[${ink}m${status}\x1b[0m ${(i * 7) % 90} ms`,
    time: START + i * 137,
    stream: status === 500 ? 'stderr' : 'stdout',
  };
};

/** Fills the story's log once it is in the page. */
const play =
  (entries: (string | LogEntry)[]) =>
  async ({ canvasElement }: { canvasElement: HTMLElement }): Promise<void> => {
    await customElements.whenDefined('void-log-view');
    (canvasElement.querySelector('void-log-view') as VoidLogView).append(entries);
  };

export const Default: Story = {
  args: { follow: true, showTime: true, copyTime: false, maxLines: 0 },
  render: (args) => html`
    <void-log-view ?follow=${args.follow} ?show-time=${args.showTime} ?copy-time=${args.copyTime} max-lines=${args.maxLines}>${parts('api')}</void-log-view>
  `,
  play: play(Array.from({ length: 400 }, (_, i) => request(i))),
};

/** 100,000 lines: only the ones in view are in the DOM. */
export const HundredThousandLines: Story = {
  render: () => html`<void-log-view follow show-time>${parts('api')}</void-log-view>`,
  play: play(Array.from({ length: 100_000 }, (_, i) => request(i))),
};

export const Colours: Story = {
  render: () => html`<void-log-view>${parts('ANSI colours')}</void-log-view>`,
  play: play([
    ...['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'].map((name, i) => `\x1b[${30 + i}m${name.padEnd(9)}\x1b[0m\x1b[${40 + i}m ${name} \x1b[0m`),
    '\x1b[38;5;208m256 colours\x1b[0m and \x1b[38;2;255;105;180mtrue colour\x1b[0m become the nearest ink',
    '\x1b[1mbold\x1b[0m \x1b[2mdim\x1b[0m \x1b[3mitalic\x1b[0m \x1b[4munderline\x1b[0m \x1b[7minverse\x1b[0m',
  ]),
};

/** Only the body is required. Text in it becomes the first lines. */
export const Plain: Story = {
  render: () => html`<void-log-view aria-label="Deploy"><void-log-view-body style="flex-basis: 6rem">Uploading 3 files
Done in 2.1 s</void-log-view-body></void-log-view>`,
};
