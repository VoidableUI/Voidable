import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import { argTypesFor } from '../.storybook/manifest';

const meta: Meta = {
  title: 'Components/Diff',
  component: 'void-diff',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A diff the application or the server computed, unified (`void-diff-hunk` elements holding one `void-diff-line` per line, `kind="add"`, `"del"` or context) or split (`layout="split"`, `void-diff-row` of two `void-diff-cell`), with the changed words in native `ins` and `del`. A `void-diff-body` makes the title and `void-diff-actions` stick; `collapsible`, `commentable`, `void-diff-thread`, `void-diff-expand` and `void-diff-empty` cover code review. Markers, line numbers and colours are CSS; a change is never told by colour alone.',
      },
    },
  },
  argTypes: argTypesFor('void-diff'),
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  args: {
    lineNumbers: true,
    wrap: false,
    hideUnderline: false,
  },
  render: (args) => html`
    <void-diff ?line-numbers=${args.lineNumbers} ?wrap=${args.wrap} ?hide-underline=${args.hideUnderline} style="max-width: 40rem">
      <void-diff-title>src/invoice.js</void-diff-title>
      <void-diff-hunk>
        <void-diff-header>@@ -10,4 +10,5 @@ export function total(items) {</void-diff-header>
        <void-diff-line old="10" new="10">  let sum = 0;</void-diff-line>
        <void-diff-line kind="del" old="11">  for (const item of items) sum += <del>item.price</del>;</void-diff-line>
        <void-diff-line kind="add" new="11">  for (const item of items) sum += <ins>item.price * item.quantity</ins>;</void-diff-line>
        <void-diff-line kind="add" new="12">  if (sum &lt; 0) throw new RangeError('a total below zero is a mistake in the data');</void-diff-line>
        <void-diff-line old="12" new="13">  return sum;</void-diff-line>
        <void-diff-line old="13" new="14">}</void-diff-line>
      </void-diff-hunk>
      <void-diff-hunk>
        <void-diff-header>@@ -40,2 +41,2 @@</void-diff-header>
        <void-diff-line old="40" new="41">export const currency = 'EUR';</void-diff-line>
        <void-diff-line kind="del" old="41">export const digits = <del>2</del>;</void-diff-line>
        <void-diff-line kind="add" new="42">export const digits = <ins>3</ins>;</void-diff-line>
      </void-diff-hunk>
    </void-diff>
  `,
};

export const WithoutLineNumbers: Story = {
  render: () => html`
    <void-diff style="max-width: 32rem">
      <void-diff-hunk>
        <void-diff-line>retries: 3</void-diff-line>
        <void-diff-line kind="del">timeout: 30</void-diff-line>
        <void-diff-line kind="add">timeout: 60</void-diff-line>
        <void-diff-line>verbose: false</void-diff-line>
      </void-diff-hunk>
    </void-diff>
  `,
};

/** A diff of words in running text: unchanged lines that wrap, with `ins` and `del` around the words. */
export const Words: Story = {
  render: () => html`
    <void-diff wrap style="max-width: 32rem">
      <void-diff-title>Terms of service, section 4</void-diff-title>
      <void-diff-hunk>
        <void-diff-line>You may cancel <del>within 14 days</del><ins>within 30 days</ins> of the purchase. Refunds are paid to the <del>original</del> payment method <ins>you choose</ins>.</void-diff-line>
        <void-diff-line>This does not affect your statutory rights.</void-diff-line>
      </void-diff-hunk>
    </void-diff>
  `,
};

/** For code: changed words are marked by a stronger fill alone, with no underline or strike-through to read through. */
export const HideUnderline: Story = {
  render: () => html`
    <void-diff hide-underline line-numbers style="max-width: 32rem">
      <void-diff-title>src/retry.js</void-diff-title>
      <void-diff-hunk>
        <void-diff-line old="7" new="7">export async function load(url) {</void-diff-line>
        <void-diff-line kind="del" old="8">  if (<del>tries != 3</del>) return get(url);</void-diff-line>
        <void-diff-line kind="add" new="8">  if (<ins>tries &lt;= limit</ins>) return get(url);</void-diff-line>
        <void-diff-line old="9" new="9">}</void-diff-line>
      </void-diff-hunk>
    </void-diff>
  `,
};

export const Wrap: Story = {
  render: () => html`
    <void-diff wrap line-numbers style="max-width: 28rem">
      <void-diff-hunk>
        <void-diff-line kind="del" old="1">const message = 'a long line that would scroll sideways without the wrap attribute, removed';</void-diff-line>
        <void-diff-line kind="add" new="1">const message = 'a long line that would scroll sideways without the wrap attribute, added';</void-diff-line>
      </void-diff-hunk>
    </void-diff>
  `,
};

/** The colours are tokens: set the two inks and the fills follow. */
export const OwnColours: Story = {
  render: () => html`
    <div style="--void-color-diff-ins: var(--void-color-info); --void-color-diff-del: var(--void-color-warning); max-width: 32rem" data-void-theme="void">
      <void-diff>
        <void-diff-hunk>
          <void-diff-line kind="del">colour: <del>red</del></void-diff-line>
          <void-diff-line kind="add">colour: <ins>blue</ins></void-diff-line>
        </void-diff-hunk>
      </void-diff>
    </div>
  `,
};

/** Old on the left, new on the right; the two cells of a row stay level when one wraps. */
export const Split: Story = {
  args: { wrap: true },
  render: (args) => html`
    <void-diff layout="split" line-numbers ?wrap=${args.wrap} style="max-width: 56rem">
      <void-diff-title>src/invoice.js</void-diff-title>
      <void-diff-actions><void-badge color="warning">modified</void-badge><span>+2 −1</span></void-diff-actions>
      <void-diff-hunk>
        <void-diff-header>@@ -10,3 +10,4 @@</void-diff-header>
        <void-diff-row><void-diff-cell side="left" line="10">let sum = 0;</void-diff-cell><void-diff-cell side="right" line="10">let sum = 0;</void-diff-cell></void-diff-row>
        <void-diff-row><void-diff-cell side="left" kind="del" line="11">sum += <del>item.price</del>;</void-diff-cell><void-diff-cell side="right" kind="add" line="11">sum += <ins>item.price * item.quantity</ins>;</void-diff-cell></void-diff-row>
        <void-diff-row><void-diff-cell side="left" kind="empty"></void-diff-cell><void-diff-cell side="right" kind="add" line="12">if (sum &lt; 0) throw new RangeError('a total below zero is a mistake somewhere in the data, not a refund');</void-diff-cell></void-diff-row>
        <void-diff-row><void-diff-cell side="left" line="12">return sum;</void-diff-cell><void-diff-cell side="right" line="13">return sum;</void-diff-cell></void-diff-row>
      </void-diff-hunk>
    </void-diff>
  `,
};

/** A file in a review: sticky header with actions, expand bars, gutter comments and a thread. */
export const Review: Story = {
  render: () => html`
    <div style="height: 22rem; overflow: auto; max-width: 44rem">
      <void-diff
        commentable
        line-numbers
        @void-diff-comment=${(e: CustomEvent) => console.log('comment', e.detail)}
        @void-diff-expand=${(e: CustomEvent) => console.log('expand', e.detail)}
      >
        <void-diff-title>src/invoice.js</void-diff-title>
        <void-diff-actions>
          <void-badge color="warning">modified</void-badge>
          <span>+2 −1</span>
          <void-button size="sm">Viewed</void-button>
        </void-diff-actions>
        <void-diff-body>
          <void-diff-expand direction="up" start="1" end="9" hunk="h1"></void-diff-expand>
          <void-diff-hunk>
            <void-diff-header>@@ -10,4 +10,5 @@ export function total(items) {</void-diff-header>
            <void-diff-line old="10" new="10">  let sum = 0;</void-diff-line>
            <void-diff-line kind="del" old="11">  for (const item of items) sum += <del>item.price</del>;</void-diff-line>
            <void-diff-line kind="add" new="11">  for (const item of items) sum += <ins>item.price * item.quantity</ins>;</void-diff-line>
            <void-diff-thread>
              <p style="margin: 0 0 0.5rem">Should a negative quantity be rejected here?</p>
              <void-field label="Reply"><void-textarea rows="2"></void-textarea></void-field>
            </void-diff-thread>
            <void-diff-line kind="add" new="12">  if (sum &lt; 0) throw new RangeError('a total below zero is a mistake in the data');</void-diff-line>
            <void-diff-line old="12" new="13">  return sum;</void-diff-line>
            <void-diff-line old="13" new="14">}</void-diff-line>
          </void-diff-hunk>
          <void-diff-expand start="14" end="39" hunk="h2">
            <void-button size="sm"><button type="button" value="down">Show 10 more</button></void-button>
            <void-button size="sm"><button type="button" value="all">Show all 26</button></void-button>
          </void-diff-expand>
          <void-diff-hunk>
            <void-diff-header>@@ -40,2 +41,2 @@</void-diff-header>
            <void-diff-line old="40" new="41">export const currency = 'EUR';</void-diff-line>
            <void-diff-line kind="del" old="41">export const digits = <del>2</del>;</void-diff-line>
            <void-diff-line kind="add" new="42">export const digits = <ins>3</ins>;</void-diff-line>
          </void-diff-hunk>
        </void-diff-body>
      </void-diff>
    </div>
  `,
};

/** The title toggles the lines; find-in-page opens a closed diff. */
export const Collapsible: Story = {
  render: () => html`
    <void-diff collapsible line-numbers style="max-width: 40rem">
      <void-diff-title>package-lock.json</void-diff-title>
      <void-diff-actions><span>+412 −389</span></void-diff-actions>
      <void-diff-body>
        <void-diff-hunk>
          <void-diff-line kind="del" old="3">"version": "<del>1.4.0</del>",</void-diff-line>
          <void-diff-line kind="add" new="3">"version": "<ins>1.5.0</ins>",</void-diff-line>
        </void-diff-hunk>
      </void-diff-body>
    </void-diff>
  `,
};

export const Empty: Story = {
  render: () => html`
    <void-diff style="max-width: 32rem">
      <void-diff-title>assets/logo.png</void-diff-title>
      <void-diff-empty>Binary file not shown. <void-button size="sm">Load diff</void-button></void-diff-empty>
    </void-diff>
  `,
};

/** A highlighter's spans coloured with the syntax tokens keep 4.5:1 over the added and removed fills. */
export const SyntaxColours: Story = {
  render: () => html`
    <void-diff line-numbers style="max-width: 40rem">
      <void-diff-hunk>
        <void-diff-line kind="del" old="1"><span style="color: var(--void-color-syntax-keyword)">const</span> <span style="color: var(--void-color-syntax-function)">rate</span> <span style="color: var(--void-color-syntax-operator)">=</span> <del><span style="color: var(--void-color-syntax-number)">0.2</span></del><span style="color: var(--void-color-syntax-punctuation)">;</span> <span style="color: var(--void-color-syntax-comment)">// VAT</span></void-diff-line>
        <void-diff-line kind="add" new="1"><span style="color: var(--void-color-syntax-keyword)">const</span> <span style="color: var(--void-color-syntax-function)">rate</span> <span style="color: var(--void-color-syntax-operator)">=</span> <ins><span style="color: var(--void-color-syntax-function)">vatRate</span>(<span style="color: var(--void-color-syntax-string)">'FR'</span>)</ins><span style="color: var(--void-color-syntax-punctuation)">;</span> <span style="color: var(--void-color-syntax-type)">Rate</span></void-diff-line>
      </void-diff-hunk>
    </void-diff>
  `,
};
