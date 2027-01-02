import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Charts/Line Chart',
  argTypes: argTypesFor('void-line-chart'),
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Animated SVG line chart with left-to-right entrance reveal, a legend, the latest value at the end of each line, values under the mouse, a finger or the arrow keys, area fill variants, and theme-driven colors. All durations scale with --void-anim-scale.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <void-line-chart
      style="max-width: 600px;"
      aria-label="Daily request volume"
      .data=${{
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        series: [{ name: 'Requests', values: [1200, 1850, 1620, 2100, 1980, 1450, 1100] }],
      }}
    ></void-line-chart>
  `,
};

const DAYS = Array.from({ length: 30 }, (_, i) =>
  new Date(Date.UTC(2026, 11, 3 + i)).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }));
const PER_DAY = [310, 420, 380, 290, 510, 640, 720, 810, 950, 2030, 1990, 640, 2200, 1690, 2420, 3260, 3290, 2840, 4000, 4720, 4510, 4560, 690, 2010, 5430, 6520, 3270, 8746, 5000, 1080];

export const ThirtyDays: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Dates that do not fit beside each other are slanted, with a point under the place on the line each belongs to. The last day always has its label.',
      },
    },
  },
  render: () => html`
    <void-line-chart
      style="max-width: 760px;"
      aria-label="Messages per day"
      .data=${{ labels: DAYS, series: [{ name: 'Messages', values: PER_DAY }] }}
    ></void-line-chart>
  `,
};

export const WithValues: Story = {
  render: () => html`
    <void-line-chart
      show-value
      style="max-width: 600px;"
      aria-label="Quarterly revenue"
      .data=${{
        labels: ['Q1', 'Q2', 'Q3', 'Q4'],
        series: [{ name: 'Revenue', values: [42000, 51000, 48500, 67200] }],
      }}
    ></void-line-chart>
  `,
};

export const MultiSeries: Story = {
  render: () => html`
    <void-line-chart
      style="max-width: 600px;"
      aria-label="Quarterly metrics by region"
      .data=${{
        labels: ['Q1', 'Q2', 'Q3', 'Q4'],
        series: [
          { name: 'North', values: [220, 280, 310, 350] },
          { name: 'South', values: [180, 200, 240, 270] },
          { name: 'East',  values: [140, 170, 200, 230] },
        ],
      }}
    ></void-line-chart>
  `,
};

export const LinesOnly: Story = {
  parameters: {
    docs: {
      description: {
        story: '`hide-legend` leaves out the names of the series and `hide-latest` the latest value at the end of each line, for a page that shows them elsewhere.',
      },
    },
  },
  render: () => html`
    <void-line-chart
      hide-legend
      hide-latest
      style="max-width: 600px;"
      aria-label="Requests and errors per day"
      .data=${{
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        series: [
          { name: 'Requests', values: [12, 18.5, 16.2, 21, 19.8, 14.5, 11] },
          { name: 'Errors', values: [1.2, 0.8, 2.4, 1.9, 0.6, 0.4, 0.9] },
        ],
      }}
    ></void-line-chart>
  `,
};

export const Stepped: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Step interpolation renders the line as a staircase — each value holds horizontally until the next data point.',
      },
    },
  },
  render: () => html`
    <void-line-chart
      interpolation="step"
      style="max-width: 600px;"
      aria-label="Step interpolation demo"
      .data=${{
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        series: [{ name: 'Events', values: [5, 12, 8, 20, 15, 9, 3] }],
      }}
    ></void-line-chart>
  `,
};

export const Variants: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Three styling tokens: `outline` (line + soft area shade, default), `filled` (line + strong area emphasis), `wireframe` (stroke-only, no area fill).',
      },
    },
  },
  render: () => {
    const sampleData = {
      labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      series: [{ name: 'Requests', values: [1200, 1850, 1620, 2100, 1980] }],
    };
    return html`
      <div style="display: flex; flex-direction: column; gap: var(--void-space-8); max-width: 600px;">
        <div>
          <div style="font-family: var(--void-font-mono); font-size: var(--void-text-2xs); text-transform: uppercase; letter-spacing: var(--void-tracking-widest); color: var(--void-color-text-muted); margin-bottom: var(--void-space-2);">filled</div>
          <void-line-chart variant="filled" .data=${sampleData} aria-label="Filled variant"></void-line-chart>
        </div>
        <div>
          <div style="font-family: var(--void-font-mono); font-size: var(--void-text-2xs); text-transform: uppercase; letter-spacing: var(--void-tracking-widest); color: var(--void-color-text-muted); margin-bottom: var(--void-space-2);">outline</div>
          <void-line-chart variant="outline" .data=${sampleData} aria-label="Outline variant"></void-line-chart>
        </div>
        <div>
          <div style="font-family: var(--void-font-mono); font-size: var(--void-text-2xs); text-transform: uppercase; letter-spacing: var(--void-tracking-widest); color: var(--void-color-text-muted); margin-bottom: var(--void-space-2);">wireframe</div>
          <void-line-chart variant="wireframe" .data=${sampleData} aria-label="Wireframe variant"></void-line-chart>
        </div>
      </div>
    `;
  },
};

export const Dramatic: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Entrance reveal at 2× animation scale with filled area and value labels — the slow left-to-right sweep makes the area build visible.',
      },
    },
  },
  render: () => html`
    <void-line-chart
      variant="filled"
      show-value
      style="max-width: 600px; --void-anim-scale: 2;"
      aria-label="Slow animation demo"
      .data=${{
        labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May'],
        series: [{ name: 'Users', values: [240, 380, 520, 690, 820] }],
      }}
    ></void-line-chart>
  `,
};

export const Hover: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Mouse over the chart to see a dashed vertical hairline marking the x-axis position, colored marker boxes at each series\' point, and a tooltip with the exact value per series. The tooltip flips left when it would clip the right edge.',
      },
    },
  },
  render: () => html`
    <void-line-chart
      style="max-width: 600px;"
      aria-label="Hover demo with three series"
      .data=${{
        labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'],
        series: [
          { name: 'Requests', values: [1200, 1850, 1620, 2100, 1980, 2240, 2480] },
          { name: 'Errors',   values: [120, 95, 140, 80, 60, 45, 30] },
          { name: 'P95 (ms)', values: [42, 38, 51, 47, 35, 33, 29] },
        ],
      }}
    ></void-line-chart>
  `,
};

export const SharpShape: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Lines default to rounded stroke joins (curvy). Setting `data-shape="sharp"` on a parent (or `<html>`) switches to mitered joins for a harder, more technical look.',
      },
    },
  },
  render: () => html`
    <div data-shape="sharp" style="max-width: 600px;">
      <void-line-chart
        aria-label="Sharp-jointed line"
        .data=${{
          labels: ['Q1', 'Q2', 'Q3', 'Q4'],
          series: [{ name: 'Revenue', values: [42, 51, 48, 67] }],
        }}
      ></void-line-chart>
    </div>
  `,
};

export const FromMarkup: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The data is the JSON `data` attribute, so server-rendered HTML draws the chart with no script and no property. The attribute is not rewritten when the property is set, and an attribute a server morph leaves unchanged does not animate the chart again.',
      },
    },
  },
  render: () => html`
    <void-line-chart
      style="max-width: 600px;"
      aria-label="Visitors per day"
      data='{"labels":["Mon","Tue","Wed","Thu","Fri"],"series":[{"name":"Visitors","values":[320,410,380,520,610]}]}'
    ></void-line-chart>
  `,
};

export const WithTable: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Every chart carries a visually hidden data table, captioned with `aria-label`, for screen readers (the drawing is `aria-hidden`). `show-table` shows it below the chart too: one row per point, one column per series.',
      },
    },
  },
  render: () => html`
    <void-line-chart
      show-table
      style="max-width: 600px;"
      aria-label="Traffic by channel"
      .data=${{
        labels: ['Mon', 'Tue', 'Wed', 'Thu'],
        series: [
          { name: 'Organic', values: [320, 410, 380, 520] },
          { name: 'Paid', values: [120, 160, 140, 210] },
        ],
      }}
    ></void-line-chart>
  `,
};

export const OwnWords: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Values in the words of the application, written beside them in `data`; from a script, `formatValue` does it. A `null` is not a zero: nothing is drawn for it, and `missing-text` says what it reads as.',
      },
    },
  },
  render: () => html`
    <void-line-chart
      show-value
      missing-text="Not known yet"
      style="max-width: 600px;"
      aria-label="Build time"
      data='{"labels":["Mon","Tue","Wed","Thu"],"series":[{"name":"Build","values":[1.383,0,null,2.5],"texts":["1 h 22 min","0 min",null,"2 h 30 min"]}]}'
    ></void-line-chart>
  `,
};
