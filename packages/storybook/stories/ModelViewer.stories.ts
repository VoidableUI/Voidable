import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '@voidable/ui';
import '@voidable/theme';
import '@voidable/model-viewer';

const meta: Meta = {
  title: 'Components/Model Viewer',
  component: 'void-model-viewer',
  parameters: {
    docs: {
      description: {
        component:
          'A 3D view of an STL, 3MF or OBJ part, from the opt-in `@voidable/model-viewer` package.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <void-model-viewer src="media/models/calibration-cube.stl" style="max-width: 40rem">
      <void-model-viewer-caption>Calibration cube</void-model-viewer-caption>
      <void-model-viewer-actions>
        <button type="button" data-action="wireframe">Wireframe</button>
        <button type="button" data-action="frame">Frame</button>
        <button type="button" data-action="reset">Reset view</button>
      </void-model-viewer-actions>
    </void-model-viewer>
  `,
};

export const ColoursFromTheFile: Story = {
  render: () => html`
    <void-model-viewer src="media/models/dial.3mf" aria-label="Dial with its pointer" style="max-width: 40rem"></void-model-viewer>
  `,
};

export const ObjWithMaterials: Story = {
  render: () => html`
    <void-model-viewer src="media/models/clip.obj" mtl="media/models/clip.mtl" up="y" aria-label="Clip" style="max-width: 40rem"></void-model-viewer>
  `,
};

export const Wireframe: Story = {
  render: () => html`
    <void-model-viewer src="media/models/calibration-cube.stl" wireframe hide-grid hide-dimensions aria-label="Calibration cube" style="max-width: 40rem"></void-model-viewer>
  `,
};

/** A mesh is picked with a click: `void-select` names it, and `selection` highlights it. */
export const Picking: Story = {
  render: () => html`
    <void-model-viewer
      src="media/models/dial.3mf"
      aria-label="Dial with its pointer"
      style="max-width: 40rem"
      .selection=${['Hand']}
      @void-select=${(e: CustomEvent<{ value: string }>) => {
        (e.currentTarget as HTMLElement & { selection: string[] }).selection = [e.detail.value];
      }}
    ></void-model-viewer>
  `,
};

/** Nothing loads until the view is near the viewport; the poster holds its place, and shows when the file cannot be. */
export const LazyWithPoster: Story = {
  render: () => html`
    <void-model-viewer src="media/models/dial.3mf" loading="lazy" style="max-width: 40rem">
      <void-model-viewer-poster><img src="media/models/dial.webp" alt="Dial with its pointer" /></void-model-viewer-poster>
      <void-model-viewer-caption>Dial with its pointer</void-model-viewer-caption>
    </void-model-viewer>
  `,
};

/** Without a `src` only the poster shows: your button sets it. */
export const LoadOnClick: Story = {
  render: () => html`
    <void-model-viewer style="max-width: 40rem">
      <void-model-viewer-poster><img src="media/models/calibration-cube.webp" alt="Calibration cube" /></void-model-viewer-poster>
      <void-model-viewer-caption>Calibration cube</void-model-viewer-caption>
      <void-model-viewer-actions>
        <button
          type="button"
          @click=${(e: Event) => {
            const button = e.currentTarget as HTMLButtonElement;
            if (button.dataset.action) return;
            const viewer = button.closest('void-model-viewer')!;
            viewer.addEventListener('void-load', () => {
              button.textContent = 'Reset view';
              button.dataset.action = 'reset';
              viewer.focus();
            }, { once: true });
            viewer.src = 'media/models/calibration-cube.stl';
          }}
        >Show in 3D</button>
      </void-model-viewer-actions>
    </void-model-viewer>
  `,
};

export const FileThatIsNotAModel: Story = {
  render: () => html`
    <void-model-viewer src="media/CREDITS.txt" aria-label="Bracket" style="max-width: 40rem"></void-model-viewer>
  `,
};
