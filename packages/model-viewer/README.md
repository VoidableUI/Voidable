# `@voidable/model-viewer`

`<void-model-viewer>`: a 3D view of STL, 3MF and OBJ parts for [Voidable UI](https://voidable.dev), on a build plate and with the part's dimensions as text.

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

Give the element a caption or an `aria-label`: it names the view. Both parts are optional. The buttons are yours; one with `data-action="reset"`, `"frame"` or `"wireframe"` does that to its view.

For a file the application already has, set the `model` property to an `ArrayBuffer`, `Blob` or `File`:

```ts
viewer.model = input.files[0];
```

A new `src` or `model` replaces the part and keeps the camera. To load a file again that changed at the same address, change its query: `part.stl?v=2`.

| Attribute | Default | What it does |
|---|---|---|
| `src` | | Address of the file |
| `format` | | `stl`, `3mf`, `obj` or a [registered](#embedding) format. Without it, the file extension decides, then the content |
| `mtl` | | Address of an OBJ's MTL file, for its colours |
| `units` | `mm` | Unit an STL or OBJ is written in: `mm`, `cm`, `m`, `in`, `um` or `ft`. 3MF files name their own |
| `up` | `z` | Axis of the file that points up: `z` or `y` |
| `wireframe` | off | Draws only the edges of the triangles |
| `hide-grid` | off | Leaves out the build plate |
| `hide-dimensions` | off | Leaves out the dimensions |
| `grid-cell` | `10` | Size of the plate's cells in millimetres |
| `crossorigin` | | `use-credentials` sends cookies to another origin |
| `keys` | | Rebinds or turns off key actions (JSON) |
| `state` | | Written by the element: `empty`, `loading`, `rendered` or `error` |
| `data-size` | | Written by the element: the dimensions in millimetres along the file's own axes, such as `40x20x30` |

`viewer.reset()` looks at the whole part from the starting angle, `viewer.frame()` from the current one.

| Event | Detail |
|---|---|
| `void-load` | `{ format, triangles, size: { x, y, z } }`: a model is shown. The size is in millimetres, along the file's own axes |
| `void-error` | `{ code, message }`: a model cannot be shown |
| `void-select` | `{ value, item: { name, index, point } }`: a mesh was clicked. `value` is its name |
| `void-camera-change` | `{ camera }`: the camera moved. At most once a frame; does not bubble |

| Code | Meaning |
|---|---|
| `FETCH_FAILED` | The file did not load |
| `UNSUPPORTED_FORMAT` | No format it can read, going by the attribute, the name and the content |
| `PARSE_FAILED` | The file is broken |
| `EMPTY_MODEL` | The file has no triangles |
| `WEBGL_UNAVAILABLE` | The browser has no WebGL 2 |
| `CONTEXT_LOST` | The browser took the graphics context away. The view comes back by itself, with another `void-load`: when the browser returns it, or with a new one a second later if the view is in sight |

`registerModelViewerMessages(locale, messages)` translates the built-in strings.

## Formats

| Format | What is read |
|---|---|
| STL | Binary and ASCII |
| 3MF | Several objects, their colours, and where the build places them |
| OBJ | Polygons, and the colours of an MTL file when `mtl` names one |

Textures are not drawn.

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

The part, its edges and the plate take their colours from the theme where the element is, and follow it when it changes: `--void-model-viewer-body-surface`, `--void-model-viewer-body-surface-selected`, `--void-model-viewer-body-border`, `--void-model-viewer-grid-border` and `--void-model-viewer-plate-surface`. Colours in the file win over the theme's. The frame takes `--void-model-viewer-surface`, `--void-model-viewer-border`, `--void-model-viewer-radius` and `--void-model-viewer-height`.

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

`positions` and `normals` hold three numbers for each vertex, and `indices` (a `Uint32Array` or `Uint16Array`) three vertices for each triangle. Without `indices`, every three vertices are a triangle; without `normals`, facets are flat. `color` is a CSS colour, which can be a `var(--…)`, or linear `[r, g, b]` from 0 to 1. The arrays are not copied: to show a change, set a new object. The camera stays.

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

`load` returns the same mesh data. The signal is aborted when a newer model replaces this one, and an error it throws arrives as `void-error` with `PARSE_FAILED`. The built-in formats are registered the same way; registering a name again replaces it.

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

In 3MF and OBJ files the names are those of the objects. Picking needs a pointer: also offer the names as a list or buttons that set `selection`, for people who use the keyboard.

## Limits

- A browser keeps about sixteen WebGL contexts for a page and drops the oldest beyond that. A removed viewer leaves its own to the next one, or gives it back after five seconds. A viewer in sight whose context the browser took draws again after a second, from the same place. More than sixteen in sight at once cannot all draw, so show a long list of parts a few at a time.
- STL and OBJ files over 1 MB are read in a worker. 3MF files are read in the page. Where a worker cannot start (a Content Security Policy without `worker-src`), files are read in the page.
- On a page that enforces Trusted Types, 3MF files need a `default` policy that lets their XML through: the loader of three.js parses it from a string. STL and OBJ files need nothing.
