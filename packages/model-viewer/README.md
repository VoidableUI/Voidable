# `@voidable/model-viewer`

`<void-model-viewer>`: a 3D view of STL, 3MF, OBJ, STEP and GLB parts and G-code for [Voidable UI](https://voidable.dev), on a build plate and with the part's dimensions as text.

## Install

```sh
pnpm add @voidable/model-viewer @voidable/ui @voidable/theme lit
```

```ts
import '@voidable/theme';
import '@voidable/model-viewer';
```

The styles are part of `@voidable/theme`. three.js is a dependency of this package and loads when the first model is shown.

## Use

```html
<void-model-viewer src="/models/bracket.stl">
  <void-model-viewer-caption>Bracket, revision 4</void-model-viewer-caption>
  <void-model-viewer-actions>
    <button type="button" data-action="wireframe">Wireframe</button>
    <button type="button" data-action="frame">Frame</button>
    <button type="button" data-action="reset">Reset view</button>
  </void-model-viewer-actions>
</void-model-viewer>
```

Give the element a caption or an `aria-label`: it names the view. Both parts are optional, and so is a [poster](#poster). The buttons are yours; one with `data-action="reset"`, `"frame"` or `"wireframe"` does that to its view.

For a file the application already has, set the `model` property to an `ArrayBuffer`, `Blob` or `File`:

```ts
viewer.model = input.files[0];
```

A new `src` or `model` replaces the part and keeps the camera; for a part that is replaced again and again, see [a design while it is made](#a-design-while-it-is-made). To load a file again that changed at the same address, change its query: `part.stl?v=2`.

| Attribute | Default | What it does |
|---|---|---|
| `src` | | Address of the file |
| `format` | | `stl`, `3mf`, `obj`, `step`, `glb`, `gcode` or a [registered](#embedding) format. Without it, the file extension decides, then the content |
| `mtl` | | Address of an OBJ's MTL file, for its colours |
| `units` | `mm` | Unit an STL or OBJ is written in: `mm`, `cm`, `m`, `in`, `um` or `ft`. 3MF, STEP and G-code files name their own, and a GLB is always in metres |
| `up` | `z` | Axis of the file that points up: `z` or `y`. Not used for a [GLB](#glb-files), which stands up by itself |
| `built-height` | | How far a print has got: solid up to here, a ghost above. Millimetres above the plate (`12.4`), or a share of the height (`38%`). See [Print progress](#print-progress) |
| `wireframe` | off | Draws only the edges of the triangles |
| `hide-grid` | off | Leaves out the build plate and the part's shadow on it |
| `hide-dimensions` | off | Leaves out the dimensions |
| `grid-cell` | `10` | Size of the plate's cells in millimetres. Where the cells are small on the screen, only [every fifth](#theme) stays |
| `live` | off | For a model that is replaced while it is designed ([a design while it is made](#a-design-while-it-is-made)) |
| `loading` | `eager` | `lazy` loads nothing until the view is near the viewport ([many models on one page](#many-models-on-one-page)) |
| `crossorigin` | | `use-credentials` sends cookies to another origin |
| `keys` | | Rebinds or turns off key actions (JSON) |
| `state` | | Written by the element: `empty`, `waiting` (`loading="lazy"`, out of sight), `loading`, `rendered` or `error` |
| `data-size` | | Written by the element: the dimensions in millimetres along the file's own axes, such as `40x20x30` |
| `data-drawn` | | Written by the element while a part is on the canvas, which is when the poster is hidden |
| `data-incomplete` | | Written by the element when some of the file could not be read |
| `data-failed` | | Written by a `live` view while the newest revision it read cannot be shown: the code of the error |
| `data-outside` | | Written by a `live` view while some of the part is out of the picture |

`viewer.reset()` looks at the whole part from the starting angle, `viewer.frame()` from the current one. Both fit the part to the view with an even space around it, as the first view does. `camera.target` is then the middle of the picture, which is not exactly the middle of the part. The camera keeps some distance, so that in a wide view only a long part can reach out of the picture when it is turned; `frame()` or a double-click fits it again. `viewer.toBlob()` gives a [still picture](#stills).

| Event | Detail |
|---|---|
| `void-load` | `{ format, triangles, size: { x, y, z }, warnings, layers? }`: a model is shown. The size is in millimetres, along the file's own axes. `warnings` lists what could not be read and is missing from the view; it is empty when nothing is. `layers` is the height of each layer of a [G-code](#g-code) file; other files have none. A `live` view adds `src` or `model`: the revision that is shown |
| `void-error` | `{ code, message }`: a model cannot be shown. A `live` view adds its `src` or `model` |
| `void-select` | `{ value, item: { name, index, point } }`: a mesh was clicked. `value` is its name |
| `void-camera-change` | `{ camera }`: the camera moved. At most once a frame; does not bubble |

| Code | Meaning |
|---|---|
| `FETCH_FAILED` | The file did not load |
| `UNSUPPORTED_FORMAT` | No format it can read, going by the attribute, the name and the content |
| `PARSE_FAILED` | The file is broken |
| `EMPTY_MODEL` | The file has nothing to draw |
| `TOO_LARGE` | A G-code file has more moves than can be drawn, a GLB places more triangles than fit in memory, or a model has more than 50,000 parts |
| `WEBGL_UNAVAILABLE` | The browser has no WebGL 2 |
| `CONTEXT_LOST` | The browser took the graphics context away. The view comes back by itself, with another `void-load`: when the browser returns it, or with a new one a second later if the view is in sight |

`registerModelViewerMessages(locale, messages)` translates the built-in strings.

## A design while it is made

With `live`, someone can watch a part while a person or a program designs it. Set a new `src` or `model` for each revision:

- **A broken revision does not empty the view.** The last good part stays and can still be turned, and `state` stays `rendered`. `void-error` fires, and the view has `data-failed` with the code of the error until a newer revision is shown. It says nothing about it itself. Before the first good part, an error shows as in any other view.
- **Fast revisions are shown.** A revision that is being read is finished and shown. Of those that arrive meanwhile, only the newest is read next. `void-load` and `void-error` have the `src` or the `model` they are about.
- **The part stays in the picture.** When it outgrows the view, the camera moves back, from the same angle. It never moves closer by itself. Once the camera was moved, by a person or by setting `camera`, it stays where it is, until `reset()`, `frame()` or a double-click.
- **"Show all".** When a moved camera leaves some of the part out of the picture, the view has `data-outside`. A button in the actions with `data-when="outside"` shows over the bottom of the view, and only then. With `data-action="frame"` it brings all of the part back.
- `selection`, `colors` and `built-height` stay. With neither `src` nor `model`, the view is empty, and the next part starts a new picture.

```html
<void-model-viewer id="design" live>
  <void-model-viewer-caption>Bracket</void-model-viewer-caption>
  <void-model-viewer-actions>
    <button type="button" data-action="reset">Reset view</button>
    <button type="button" data-action="frame" data-when="outside">Show all</button>
  </void-model-viewer-actions>
</void-model-viewer>
```

```ts
const viewer = document.querySelector('#design');
const revisions = new EventSource('/designs/bracket/revisions');

// Each message is the address of a new revision, such as /designs/bracket/12.step.
revisions.addEventListener('message', (e) => { viewer.src = e.data; });

// The people who watch keep the last good part. Whoever makes the model hears what is wrong with this one.
viewer.addEventListener('void-error', (e) => {
  const { src, code, message } = e.detail;
  if (code === 'CONTEXT_LOST' || code === 'WEBGL_UNAVAILABLE') return; // this browser, not the model
  void fetch('/designs/bracket/problems', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ src, code, message }),
  });
});
```

`units` and `up` belong to the view and not to a revision: a file that is written in another unit or stands on another axis needs them changed for all.

## Print progress

```html
<void-model-viewer src="/models/bracket.stl" built-height="38%" aria-label="Bracket"></void-model-viewer>
```

`built-height` (property `builtHeight`) draws the part solid up to a height and as a ghost above it: millimetres above the plate, or a percentage of the model's height. For layer 45 of 210, set `` `${(100 * 45) / 210}%` ``. A printer's percentage of the time is not the same as a share of the height. `0` is all ghost, the height of the model or more is all solid, and without the attribute the part is drawn as usual. A change draws one frame: it loads nothing, leaves the camera and fires no event. The line below the view says, for example, "Built to 12.4 of 40 mm".

## Many models on one page

A browser keeps about sixteen WebGL contexts for a page, and every view in 3D needs one. Show a list of parts as still pictures, and one part at a time in 3D.

Keep the stills as image files, and put the viewer in a dialog with `loading="lazy"`: it loads when the dialog opens and gives its context back when it closes.

```html
<img src="/stills/bracket.webp" alt="Bracket">
<void-button onclick="this.nextElementSibling.open = true">Bracket in 3D</void-button>
<void-dialog size="lg">
  <void-dialog-title>Bracket</void-dialog-title>
  <void-dialog-body>
    <void-model-viewer src="/models/bracket.stl" loading="lazy" aria-label="Bracket"></void-model-viewer>
  </void-dialog-body>
</void-dialog>
```

### Stills

`viewer.toBlob()` gives a picture of the view as a `Promise<Blob>`. The view does not have to be in sight, so an application can make the picture once, when a file is uploaded, and store it with the file:

```ts
async function still(file: File): Promise<Blob> {
  const viewer = document.createElement('void-model-viewer');
  viewer.hidden = true;
  viewer.model = file;
  document.body.append(viewer);
  try {
    await new Promise((resolve, reject) => {
      viewer.addEventListener('void-load', resolve, { once: true });
      viewer.addEventListener('void-error', (e) => reject(new Error(e.detail.message)), { once: true });
    });
    return await viewer.toBlob({ width: 640, height: 480, background: 'transparent' });
  } finally {
    viewer.remove();
  }
}
```

| Option | Default | What it does |
|---|---|---|
| `type` | `image/webp` | `image/webp`, `image/png` or `image/jpeg`. A browser that cannot write the type makes a PNG: `blob.type` says which it is |
| `quality` | the browser's | 0 to 1, for WebP and JPEG |
| `width`, `height` | the view's own | Size in pixels. With one of them, the other follows from the shape of the view. A view that is not laid out makes 512 × 512 |
| `background` | what is behind the part on the page | A CSS colour, or `transparent` (not for JPEG, which has no transparency) |

The picture shows the part from the current camera with the build plate, unless `hide-grid` is set, and in the colours of the theme where the viewer is. It rejects with an `InvalidStateError` while no part is shown (before `void-load`, after `void-error`, or in a `lazy` view that is out of sight) and when the browser took the WebGL context away, and with a `RangeError` for a size the browser cannot draw.

### Load when needed

With `loading="lazy"` a viewer fetches nothing, does not load three.js and has no WebGL context until it is about 200 pixels from the viewport. Its `state` is `waiting` until then, and again once it is out of sight: it gives the context back and keeps the model and the camera, so it returns without loading, with another `void-load`. In a closed dialog it waits until the dialog opens. More than sixteen small viewers in sight at once are still too many.

### Poster

`<void-model-viewer-poster>` holds your `<img>`. It shows where the part will be until the part is drawn, and when it cannot be. The viewer has the same size before and after. The picture is fitted into the view, so make the still in the shape of the view.

Without a `src` a viewer shows its poster and loads nothing. To load on a click, use a button of your own that sets it:

```html
<void-model-viewer id="bracket">
  <void-model-viewer-poster><img src="/stills/bracket.webp" alt="Bracket"></void-model-viewer-poster>
  <void-model-viewer-caption>Bracket, revision 4</void-model-viewer-caption>
  <void-model-viewer-actions><button type="button">Show in 3D</button></void-model-viewer-actions>
</void-model-viewer>
```

```ts
const viewer = document.querySelector('#bracket');
const button = viewer.querySelector('button');
button.addEventListener('click', () => {
  viewer.addEventListener('void-load', () => {
    // The same button now resets the view, and the keys work at once.
    button.textContent = 'Reset view';
    button.dataset.action = 'reset';
    viewer.focus();
  }, { once: true });
  viewer.src = '/models/bracket.stl';
}, { once: true });
```

## Formats

| Format | What is read |
|---|---|
| STL | Binary and ASCII |
| 3MF | Several objects, their colours, and where the build places them |
| OBJ | Polygons, and the colours of an MTL file when `mtl` names one |
| STEP | Solids, surfaces and tessellated shapes of AP203, AP214 and AP242 files, their assembly, names and colours |
| GLB | Triangles of binary glTF 2.0 files, their places, names, colours and transparency ([GLB files](#glb-files)) |
| G-code | What the nozzle lays down, with a mesh for each tool ([G-code](#g-code)) |

Textures are not drawn.

### STEP files

What reads STEP files is WebAssembly, 7 MB to download. It is fetched with the first STEP file, and only then, and runs in a worker. Each part of an assembly is a mesh of its own, with the name and colour of the file.

- **Its address.** Bundlers that understand `new URL('…', import.meta.url)` (Vite, webpack 5) copy it for you. Otherwise serve `@voidable/model-viewer/step.wasm.gz` yourself and say where:

  ```ts
  import { stepFormat, VoidModelViewer } from '@voidable/model-viewer';

  VoidModelViewer.registerFormat(stepFormat({ wasmUrl: '/assets/step.wasm.gz' }));
  ```

- **Content Security Policy.** `script-src` needs `'wasm-unsafe-eval'`, which allows WebAssembly and not `eval`.
- **Time.** Most parts take up to a few seconds, a large assembly a minute or more. Another `src` or `model` stops it, except in a [`live`](#a-design-while-it-is-made) view, and so does scrolling a `loading="lazy"` view out of sight.
- **What is missing.** The reader leaves out faces and solids it cannot make sense of and draws the rest. The view then says "Some of this model could not be read.", has the attribute `data-incomplete`, and `void-load` lists each problem in `warnings`:

  ```ts
  viewer.addEventListener('void-load', (e) => {
    for (const warning of e.detail.warnings) console.warn(warning);
    // #235 is shown with 7 of its 8 faces: …
  });
  ```

  `#235` is the number of the solid in the file. Do not measure or quote from a view that is not complete. Dimensions, notes and other annotations in a file are never shown, and are not in `warnings`.

The reader is built on [solidcore](https://github.com/tangency-labs/solidcraft) (Apache-2.0). `dist/THIRD-PARTY.txt` in the package holds its notices, which go with it when you serve it.

### GLB files

A GLB file (`.glb`) is binary glTF 2.0: triangles, which CAD and circuit board programs export next to STEP. What reads it is a few KB of JavaScript, fetched with the first GLB file, and runs in a worker. It needs no WebAssembly.

- **Parts.** Each node with a mesh is a part with the name of the node, or else of the mesh, which `selection`, `colors` and `void-select` use. A part in several colours is several meshes with one name.
- **Colours.** The base colour of the material, its transparency when the material blends (`alphaMode: "BLEND"`), and the colours of vertices. A part without a material has the theme's colour.
- **Size and direction.** glTF is in metres with Y up. The view turns it as it is read, so that Z is up as in a STEP file, and works in millimetres: `size`, `camera` and `item.point` are the same for a part in either format, `units` and `up` are not used, and a GLB can take the place of its STEP file under the same camera.
- **What is missing.** Textures are not drawn, only the base colour. Lines and points are left out, and a part with a skeleton or morph targets shows without its pose. `warnings` lists all of these, and the view then says that it is not complete. Animations, cameras and lights are ignored.
- **What is not read.** A file that requires compression (Draco, meshopt) ends in `void-error`, with the name of the extension in the message: export it without. A `.gltf` file works when its buffers are inside it. One that names other files does not: export it as GLB.

## G-code

A print job often has only its G-code (`.gcode`, `.gco`, `.g`), not the model it was sliced from. The view shows it as what the nozzle lays down: a flat bar along each path, as high as its layer. Travel moves are not drawn.

`void-load` gives the height of each layer's top in `layers`, in millimetres and in the order of the print. For a print at layer 45:

```ts
viewer.addEventListener('void-load', (e) => {
  viewer.builtHeight = e.detail.layers[45 - 1];
});
```

- **Colours.** Each tool (`T0`, `T1`, …) is a mesh of its own with that name. They have the theme's colour until you give them others with the `colors` property, which takes CSS colours by the name of the mesh, for any format:

  ```ts
  viewer.colors = { T0: 'white', T1: 'var(--void-color-accent)' };
  ```

- **Size.** The width and depth below the view, in `data-size` and in the `size` of `void-load` are those of the part, with its supports. What the slicer names in a `TYPE` or `FEATURE` comment as skirt, brim, prime tower or wipe tower is drawn, and is in the first view, but is not measured. The height is that of the whole print, also when a tower is higher than the part: `layers` and a percentage in `built-height` count in it. A file without such comments, or with nothing else in it, is measured as a whole.
- **What is read.** Absolute and relative moves and extrusion (`G90`, `G91`, `M82`, `M83`, `G92`), arcs in the plane of the plate (`G2`, `G3`), millimetres and inches. Layers are those the slicer marks with a comment, or else the heights at which something is laid down. When the file marks its layers, what comes before the first, such as the line that primes the nozzle, is not shown.
- **Large files.** The file is read in pieces, in a worker. With more than 600,000 stretches of path to draw, which is around 15 to 20 MB for a detailed part, inner walls and filling are left out above the first layer, where the slicer names them, and short moves are joined with a tolerance of 0.04 mm. Cut by `built-height`, such a print looks hollow. `layers` stays exact, and `warnings` does not mention it, because nothing you see from outside is missing. With more than 1,000,000 stretches left even so, the view shows an error with the code `TOO_LARGE`.
- **What is missing.** Moves that cannot be read are left out and listed in `warnings`, with their line. Binary G-code (`.bgcode`) is not read: export the job as text.

## Controls

Drag to turn the part. Drag with the right button, or with <kbd>Shift</kbd>, to move it. Double-click to fit it to the view. The wheel zooms toward the pointer once the view has been pressed or focused; until then it scrolls the page. On a touch screen, two fingers zoom and move, and one finger turns the part once the view has been tapped.

| Action | Keys | What it does |
|---|---|---|
| `orbitLeft`, `orbitRight`, `orbitUp`, `orbitDown` | Arrows | Turn the camera around the part |
| `panLeft`, `panRight`, `panUp`, `panDown` | <kbd>Shift</kbd> + arrows | Move the view |
| `zoomIn` | <kbd>+</kbd> or <kbd>=</kbd> | Zoom in |
| `zoomOut` | <kbd>-</kbd> | Zoom out |
| `reset` | <kbd>Home</kbd> | Look at the whole part from the starting angle |

The keys work while the view has the focus. Rebind or turn off an action with `keys='{"reset":["Home","0"],"zoomOut":[]}'`, or cancel the `keydown` event.

## Theme

The plate fades out around the part and towards the edges of the view, in any theme. How many of its lines show is the same all over it and depends on how large a cell is at the middle of the part: all of them from about 26 pixels on, and only every fifth, counted from the zero point of the file, at 20 pixels and below. Far away, lines too close to be told apart turn into an even tone. The part has a soft shadow on the plate, darkest where the two touch. It belongs to the plate, so `hide-grid` leaves it out too. See-through parts have a fainter one, and the ghost of `built-height` and a `wireframe` have none. From below, the plate shows only its lines. The part, its edges and the plate take their colours from the theme where the element is, and follow it when it changes: `--void-model-viewer-body-surface`, `--void-model-viewer-body-surface-selected`, `--void-model-viewer-body-border`, `--void-model-viewer-grid-border`, `--void-model-viewer-plate-surface` and `--void-model-viewer-ghost-surface` (what `built-height` leaves unbuilt). Colours in the file win over the theme's. The frame takes `--void-model-viewer-surface`, `--void-model-viewer-border`, `--void-model-viewer-radius` and `--void-model-viewer-height`.

## Embedding

An application with its own geometry or its own tools can drive the view without changing it. Points and directions are `{ x, y, z }`, in millimetres and in the model's own axes.

### Triangles

`model` also takes triangles, so nothing has to be written to a file first:

```ts
viewer.model = {
  units: 'mm',
  meshes: [
    { name: 'Lid', positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]), color: '#2f6fde' },
    { name: 'Base', positions, normals, indices },
  ],
};
```

`positions` and `normals` hold three numbers for each vertex, and `indices` (a `Uint32Array` or `Uint16Array`) three vertices for each triangle. Without `indices`, every three vertices are a triangle; without `normals`, facets are flat. `color` is a CSS colour, which can be a `var(--…)`, or linear `[r, g, b]` from 0 to 1. `open: true` says that a mesh is not a closed body: where `built-height` cuts it, its inside shows. `units` and `up` say what unit the numbers are in and which axis points up (`'z'` or `'y'`); without them, the attributes of the same name decide. To show a change, set a new object: a change inside the arrays is not picked up. The camera stays.

### Another file format

```ts
import { VoidModelViewer } from '@voidable/model-viewer';

VoidModelViewer.registerFormat({
  name: 'points',
  extensions: ['pts'],
  sniff: (buffer) => new Uint8Array(buffer)[0] === 0x50, // optional
  load: async (buffer, signal) => ({ meshes: [{ positions: await read(buffer, signal) }] }),
});
```

`load` returns the same mesh data. A format that can read a large file in pieces also has `loadBlob(file, signal)`, which is used instead when the attribute or the extension names the format. The signal is aborted when a newer model replaces this one, and an error it throws arrives as `void-error` with `PARSE_FAILED`. The built-in formats are registered the same way; registering a name again replaces it.

### Camera

`viewer.camera` is `{ position, target, up, fov }`, with `fov` in degrees from top to bottom. Set all of it or some of it. `void-camera-change` fires when the user, `reset()`, `frame()` or a new size of the view moves the camera, but not when you set it, so two views can follow each other:

```ts
a.addEventListener('void-camera-change', (e) => { b.camera = e.detail.camera; });
b.addEventListener('void-camera-change', (e) => { a.camera = e.detail.camera; });
```

### Picking

A click on a mesh fires `void-select`; `item.index` is its place in `meshes` and `item.point` is where it was hit. `selection` highlights meshes by name:

```ts
viewer.addEventListener('void-select', (e) => { viewer.selection = [e.detail.value]; });
```

In 3MF and OBJ files the names are those of the objects, in STEP and GLB files those of the parts, and in G-code `T0`, `T1` and so on, for the tools. Picking needs a pointer: also offer the names as a list or buttons that set `selection`, for people who use the keyboard.

## Limits

- A browser keeps about sixteen WebGL contexts for a page and drops the oldest beyond that. A viewer that is removed, or lazy and out of sight, leaves its own to the next one, or gives it back after five seconds. A viewer in sight whose context the browser took draws again after a second, from the same place. More than sixteen in sight at once cannot all draw, so show a long list of parts as [stills](#many-models-on-one-page).
- A model of 100 parts or more is drawn as a few large meshes, so it turns as smoothly as one part of the same size. Names, `selection`, `colors` and `void-select` work part by part as before. The triangles you set as `model` are copied then; with fewer parts your arrays are used as they are.
- STL and OBJ files over 1 MB are read in a worker, STEP, GLB and G-code files always. 3MF files are read in the page. Where a worker cannot start (a Content Security Policy without `worker-src`), files are read in the page.
- On a page that enforces Trusted Types, 3MF files need a `default` policy that lets their XML through: the loader of three.js parses it from a string. STL, OBJ, STEP, GLB and G-code files need nothing, but are read in the page unless that policy also allows the address of the worker (`createScriptURL`).
