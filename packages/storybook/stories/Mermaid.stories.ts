import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import '@voidable/mermaid';
import '@voidable/mermaid/styles.css';

const meta: Meta = {
  title: 'Components/Mermaid',
  component: 'void-mermaid',
  parameters: {
    docs: {
      description: {
        component:
          'A Mermaid diagram from the `<pre><code>` written inside it, from the opt-in `@voidable/mermaid` package. The source is treated as untrusted.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <void-mermaid aria-label="Login flow" style="max-width: 36rem">
      <void-mermaid-source-trigger><button type="button">Source</button></void-mermaid-source-trigger>
      <void-mermaid-copy><button type="button"></button></void-mermaid-copy>
      <pre><code>flowchart LR
  A[Visit] --> B{Signed in?}
  B -->|no| C[Log in]
  B -->|yes| D[Dashboard]</code></pre>
    </void-mermaid>
  `,
};

export const Refused: Story = {
  render: () => html`
    <void-mermaid style="max-width: 36rem">
      <pre><code>flowchart LR
  A@{ img: "https://example.test/picture.png" }</code></pre>
    </void-mermaid>
  `,
};
