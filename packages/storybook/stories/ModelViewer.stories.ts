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
          'A 3D view of an STL, 3MF, OBJ, STEP or GLB part, or of G-code, from the opt-in `@voidable/model-viewer` package.',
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

/** An assembly: each part has its own name and colour. The STEP reader loads with the first STEP file. */
export const Step: Story = {
  render: () => html`
    <void-model-viewer src="media/models/fixture.step" aria-label="Plate with two pins" style="max-width: 40rem"></void-model-viewer>
  `,
};

/** The same part as triangles: read without WebAssembly, in the same place and size. */
export const Glb: Story = {
  render: () => html`
    <void-model-viewer src="media/models/fixture.glb" aria-label="Plate with two pins" style="max-width: 40rem"></void-model-viewer>
  `,
};

/** A solid with a face the reader cannot make sense of: the rest is drawn, and the view says that something is missing. */
export const StepWithMissingFaces: Story = {
  render: () => html`<void-model-viewer aria-label="Plate with two pins" style="max-width: 40rem"></void-model-viewer>`,
  play: async ({ canvasElement }) => {
    const file = await (await fetch('media/models/fixture.step')).text();
    // The top of the plate, on a surface the file does not hold.
    canvasElement.querySelector('void-model-viewer')!.model = new File([file.replace(/(ADVANCED_FACE\('',\([^)]*\),)#\d+/, '$1#99999')], 'broken.step');
  },
};

/** G-code: what the nozzle lays down, a mesh for each tool in the colours given, built up to layer 24 of 40. */
export const Gcode: Story = {
  render: () => html`
    <void-model-viewer
      src="media/models/box.gcode"
      aria-label="Box with a lid"
      style="max-width: 40rem"
      .colors=${{ T1: '#f08a24' }}
      @void-load=${(e: CustomEvent<{ layers?: number[] }>) => { (e.target as HTMLElementTagNameMap['void-model-viewer']).builtHeight = e.detail.layers![23]!; }}
    ></void-model-viewer>
  `,
};

/** How far a print has got: solid up to `built-height`, a ghost above. Millimetres, or a share of the height. */
export const PrintProgress: Story = {
  render: () => html`
    <void-model-viewer src="media/models/calibration-cube.stl" built-height="38%" aria-label="Calibration cube" style="max-width: 40rem"></void-model-viewer>
    <void-field
      label="Built height (%)"
      style="max-width: 40rem; margin-block-start: 1rem"
      @input=${(e: Event) => {
        const viewer = (e.currentTarget as HTMLElement).parentElement!.querySelector('void-model-viewer')!;
        viewer.builtHeight = `${(e.target as HTMLInputElement).value}%`;
      }}
    >
      <void-slider min="0" max="100" value="38" show-value></void-slider>
    </void-field>
  `,
};

/** A design while it is made: a broken revision leaves the last good part, and the view zooms out for a larger one. "Show all" shows while some of the part is out of the picture. */
export const Live: Story = {
  args: { live: true },
  argTypes: { live: { control: 'boolean', description: 'For a model that is replaced again and again while it is designed' } },
  render: ({ live }) => {
    const revise = (src: string) => (e: Event) => { (e.currentTarget as HTMLElement).closest('void-model-viewer')!.src = src; };
    return html`
      <void-model-viewer ?live=${live} src="media/models/calibration-cube.stl" style="max-width: 40rem">
        <void-model-viewer-caption>Design</void-model-viewer-caption>
        <void-model-viewer-actions>
          <button type="button" @click=${revise('media/models/dial.3mf')}>Larger</button>
          <button type="button" @click=${revise('media/models/calibration-cube.stl')}>Smaller</button>
          <button type="button" @click=${revise('media/CREDITS.txt')}>Broken</button>
          <button type="button" data-action="frame" data-when="outside">Show all</button>
        </void-model-viewer-actions>
      </void-model-viewer>
    `;
  },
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
