import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Charts/Bar Chart',
  argTypes: argTypesFor('void-bar-chart'),
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Animated SVG bar chart with staggered entrance, a legend for more than one series, values under the mouse, a finger or the arrow keys, and theme-driven colors. All durations scale with --void-anim-scale.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <void-bar-chart
      style="max-width: 600px;"
      aria-label="Daily request volume"
      .data=${{
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        series: [{ name: 'Requests', values: [1200, 1850, 1620, 2100, 1980, 1450, 1100] }],
      }}
    ></void-bar-chart>
  `,
};

const DAYS = Array.from({ length: 30 }, (_, i) =>
  new Date(Date.UTC(2026, 11, 3 + i)).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }));
const PER_DAY = [310, 420, 380, 290, 510, 640, 720, 810, 950, 2030, 1990, 640, 2200, 1690, 2420, 3260, 3290, 2840, 4000, 4720, 4510, 4560, 690, 2010, 5430, 6520, 3270, 8746, 5000, 1080];

export const ThirtyDays: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Dates that do not fit beside each other are slanted, with a point under the bar each belongs to. The last day always has its label.',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      style="max-width: 760px;"
      aria-label="Messages per day"
      .data=${{ labels: DAYS, series: [{ name: 'Messages', values: PER_DAY }] }}
    ></void-bar-chart>
  `,
};

export const WithValues: Story = {
  render: () => html`
    <void-bar-chart
      show-value
      style="max-width: 600px;"
      .data=${{
        labels: ['Q1', 'Q2', 'Q3', 'Q4'],
        series: [{ name: 'Revenue', values: [42000, 51000, 48500, 67200] }],
      }}
    ></void-bar-chart>
  `,
};

export const MultiSeries: Story = {
  render: () => html`
    <void-bar-chart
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
    ></void-bar-chart>
  `,
};

export const NoStagger: Story = {
  render: () => html`
    <void-bar-chart
      stagger="0"
      show-value
      style="max-width: 600px;"
      .data=${{
        labels: ['A', 'B', 'C', 'D', 'E'],
        series: [{ name: 'Value', values: [30, 80, 45, 65, 50] }],
      }}
    ></void-bar-chart>
  `,
};

export const CustomStagger: Story = {
  render: () => html`
    <void-bar-chart
      stagger="150"
      show-value
      style="max-width: 600px;"
      .data=${{
        labels: ['A', 'B', 'C', 'D', 'E'],
        series: [{ name: 'Value', values: [30, 80, 45, 65, 50] }],
      }}
    ></void-bar-chart>
  `,
};

export const Dramatic: Story = {
  render: () => html`
    <void-bar-chart
      show-value
      style="max-width: 600px; --void-anim-scale: 2;"
      aria-label="Slow animation demo"
      .data=${{
        labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May'],
        series: [{ name: 'Users', values: [240, 380, 520, 690, 820] }],
      }}
    ></void-bar-chart>
  `,
};

export const Variants: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Four ways to draw a bar: `filled` (solid, default), `ticks` (fine strokes, with pale ones for the rest of the scale), `outline` (tinted fill + border) and `wireframe` (border only).',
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
          <void-bar-chart variant="filled" .data=${sampleData} aria-label="Filled variant"></void-bar-chart>
        </div>
        <div>
          <div style="font-family: var(--void-font-mono); font-size: var(--void-text-2xs); text-transform: uppercase; letter-spacing: var(--void-tracking-widest); color: var(--void-color-text-muted); margin-bottom: var(--void-space-2);">outline</div>
          <void-bar-chart variant="outline" .data=${sampleData} aria-label="Outline variant"></void-bar-chart>
        </div>
        <div>
          <div style="font-family: var(--void-font-mono); font-size: var(--void-text-2xs); text-transform: uppercase; letter-spacing: var(--void-tracking-widest); color: var(--void-color-text-muted); margin-bottom: var(--void-space-2);">wireframe</div>
          <void-bar-chart variant="wireframe" .data=${sampleData} aria-label="Wireframe variant"></void-bar-chart>
        </div>
        <div>
          <div style="font-family: var(--void-font-mono); font-size: var(--void-text-2xs); text-transform: uppercase; letter-spacing: var(--void-tracking-widest); color: var(--void-color-text-muted); margin-bottom: var(--void-space-2);">ticks</div>
          <void-bar-chart variant="ticks" .data=${sampleData} aria-label="Ticks variant"></void-bar-chart>
        </div>
      </div>
    `;
  },
};

export const PerBarColors: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Per-bar coloring via `series.colors[]` — useful for highlighting specific data points or encoding categorical state per bar (e.g. healthy vs warning vs critical thresholds).',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      show-value
      style="max-width: 600px;"
      aria-label="Per-bar coloring example"
      .data=${{
        labels: ['p50', 'p75', 'p90', 'p95', 'p99'],
        series: [{
          name: 'Latency (ms)',
          values: [42, 68, 145, 320, 890],
          colors: [
            'var(--void-color-success)',
            'var(--void-color-success)',
            'var(--void-color-warning)',
            'var(--void-color-warning)',
            'var(--void-color-error)',
          ],
        }],
      }}
    ></void-bar-chart>
  `,
};

export const SharpShape: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The bar corner radius references `--void-radius-sm` from the theme. Setting `data-shape="sharp"` on a parent (or `<html>`) zeroes all radius tokens — bars become squared.',
      },
    },
  },
  render: () => html`
    <div data-shape="sharp" style="max-width: 600px;">
      <void-bar-chart
        show-value
        aria-label="Sharp-cornered bars"
        .data=${{
          labels: ['Q1', 'Q2', 'Q3', 'Q4'],
          series: [{ name: 'Revenue', values: [42, 51, 48, 67] }],
        }}
      ></void-bar-chart>
    </div>
  `,
};

export const WithZeroValues: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Bars at value 0 render as flat baseline marks — no height, but the label still appears at "0" and the category position is preserved. Useful for confirming gaps in data don\'t silently disappear (the missing data should be a visible "0", not an invisible omission).',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      show-value
      style="max-width: 600px;"
      aria-label="Daily error count with zero days"
      .data=${{
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        series: [{ name: 'Errors', values: [4, 0, 7, 2, 0, 0, 5] }],
      }}
    ></void-bar-chart>
  `,
};

export const NegativeValues: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Negative values are bars below a zero baseline: the value axis reaches the lowest value, a baseline is drawn at zero and `show-value` prints a negative value under its bar.',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      show-value
      style="max-width: 600px;"
      aria-label="Net change per quarter: Q1 +40, Q2 -25, Q3 +10, Q4 -5"
      .data=${{
        labels: ['Q1', 'Q2', 'Q3', 'Q4'],
        series: [{ name: 'Net', values: [40, -25, 10, -5] }],
      }}
    ></void-bar-chart>
  `,
};

export const FromMarkup: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The data is the JSON `data` attribute, so server-rendered HTML draws the chart with no script and no property. The attribute is not rewritten when the property is set, and an attribute a server morph leaves unchanged does not animate the chart again. Invalid JSON draws nothing and is reported by `@voidable/ui/dev`.',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      style="max-width: 600px;"
      aria-label="Revenue by quarter"
      data='{"labels":["Q1","Q2","Q3","Q4"],"series":[{"name":"Revenue","values":[42000,51000,48500,67200]}]}'
    ></void-bar-chart>
  `,
};

export const WithTable: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Every chart carries a visually hidden data table, captioned with `aria-label`, for screen readers (the drawing is `aria-hidden`). `show-table` shows it below the chart too: one row per category, one column per series.',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      show-table
      style="max-width: 600px;"
      aria-label="Quarterly metrics by region"
      .data=${{
        labels: ['Q1', 'Q2', 'Q3', 'Q4'],
        series: [
          { name: 'North', values: [220, 280, 310, 350] },
          { name: 'South', values: [180, 200, 240, 270] },
        ],
      }}
    ></void-bar-chart>
  `,
};

export const Filled: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Solid upright bars, the default: for a few categories, or periods in order.',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      style="max-width: 600px;"
      aria-label="Downlink by station, upright"
      .data=${{
        labels: ['Svalbard', 'Kiruna', 'Punta Arenas', 'Hartebeesthoek', 'Troll'],
        series: [{ name: 'Downlink', values: [2940, 2210, 1810, 960, 120] }],
      }}
    ></void-bar-chart>
  `,
};

export const NamesInANarrowChart: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Every bar with a name keeps its label: names that do not fit beside each other are broken over two lines, then shortened. Many or long names are easier to read with `orientation="horizontal"`.',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      style="max-width: 320px;"
      aria-label="Downlink by station, narrow"
      .data=${{
        labels: ['Svalbard', 'Kiruna', 'Punta Arenas', 'Hartebeesthoek', 'Troll'],
        series: [{ name: 'Downlink', values: [2940, 2210, 1810, 960, 120] }],
      }}
    ></void-bar-chart>
  `,
};

export const Horizontal: Story = {
  parameters: {
    docs: {
      description: {
        story: '`orientation="horizontal"`, thin bars on their side with the value at the end of each row: for ranked lists and long names.',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      orientation="horizontal"
      style="max-width: 600px;"
      aria-label="Downlink by station"
      .data=${{
        labels: ['Svalbard', 'Kiruna', 'Punta Arenas', 'Hartebeesthoek', 'Troll'],
        series: [{ name: 'Downlink', values: [2940, 2210, 1810, 960, 120] }],
      }}
    ></void-bar-chart>
  `,
};

export const Ticks: Story = {
  parameters: {
    docs: {
      description: {
        story: '`variant="ticks"`, bars of fine strokes over the pale rest of the scale: for readings against a limit, such as load or capacity.',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      variant="ticks"
      style="max-width: 600px;"
      aria-label="Downlink by station against the plan"
      .data=${{
        labels: ['Svalbard', 'Kiruna', 'Punta Arenas', 'Hartebeesthoek'],
        series: [
          { name: 'Today', values: [42, 31, 28, 14] },
          { name: 'Plan', values: [38, 36, 25, 20] },
        ],
      }}
    ></void-bar-chart>
  `,
};

export const HorizontalTicks: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Every `variant` works in both directions.',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      variant="ticks"
      orientation="horizontal"
      style="max-width: 600px;"
      aria-label="Downlink by station against the plan, on its side"
      .data=${{
        labels: ['Svalbard', 'Kiruna', 'Punta Arenas', 'Hartebeesthoek'],
        series: [
          { name: 'Today', values: [42, 31, 28, 14] },
          { name: 'Plan', values: [38, 36, 25, 20] },
        ],
      }}
    ></void-bar-chart>
  `,
};

export const HorizontalNegativeValues: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Negative values grow to the left of the zero line.',
      },
    },
  },
  render: () => html`
    <void-bar-chart
      orientation="horizontal"
      style="max-width: 600px;"
      aria-label="Net change and forecast per quarter"
      .data=${{
        labels: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'],
        series: [
          { name: 'Net', values: [40, -25, 10, -0.4, 0] },
          { name: 'Forecast', values: [-12, 18, -30, 5, 22] },
        ],
      }}
    ></void-bar-chart>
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
    <void-bar-chart
      show-value
      missing-text="Not known yet"
      style="max-width: 600px;"
      aria-label="Build time"
      data='{"labels":["Mon","Tue","Wed","Thu"],"series":[{"name":"Build","values":[1.383,0,null,2.5],"texts":["1 h 22 min","0 min",null,"2 h 30 min"]}]}'
    ></void-bar-chart>
  `,
};
