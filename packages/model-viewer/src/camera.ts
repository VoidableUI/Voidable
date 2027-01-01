// SPDX-License-Identifier: MIT
//
// The camera as a few numbers and the arithmetic on them. No three.js: this part loads with the element,
// and it can be tested without a GPU.
//
// The world is Z-up. The camera looks at `target` from `distance` away, at `azimuth` around the Z axis and
// `polar` down from it, and is turned by `roll` around its own axis (radians).

import { sphereOf, toFile, toView, type ParsedModel, type Placement, type UpAxis } from './mesh.js';

export type Vec3 = readonly [number, number, number];

export interface CameraState {
  target: Vec3;
  distance: number;
  azimuth: number;
  polar: number;
  roll: number;
  /** Vertical field of view. */
  fov: number;
}

type Angle = Pick<CameraState, 'azimuth' | 'polar'> & Partial<Pick<CameraState, 'roll' | 'fov'>>;

/** The camera as an application reads and sets it: millimetres in the file's own axes. */
export interface VoidModelViewerCamera {
  position: Point;
  target: Point;
  /** Which way is up on the screen. When it is set without one, the file's `up` axis. */
  up: Point;
  /** Vertical field of view, in degrees. */
  fov: number;
}

export interface Point {
  x: number;
  y: number;
  z: number;
}

/**
 * What a model looks like from one angle, as `frame` needs it: for each slice of its depth how far it reaches to the
 * sides, up and down, in millimetres from `center`. Small, so that a view of another shape is framed without going
 * through the points again.
 */
export interface Outline {
  center: Vec3;
  /** Of the sphere around the model. */
  radius: number;
  /** How many times as far away as it needs the camera stays: a `live` view does not zoom in on a smaller part. */
  away?: number;
  /** `near` is towards the camera. */
  slices: ReadonlyArray<{ near: number; right: number; left: number; up: number; down: number }>;
}

/** Vertical field of view. Narrow, so that a part keeps its proportions as in a CAD view. */
export const FOV = (30 * Math.PI) / 180;
/** Where reset() looks from: the front (-Y), a little from the right and from above. */
export const HOME = { azimuth: (-60 * Math.PI) / 180, polar: (62 * Math.PI) / 180 } as const;

const POLE = 0.001;
/** How much of the width or the height of the picture a framed part fills at most; the rest is an even space on both sides. */
export const FILL = 0.87;
/**
 * The closest a framed part comes, as a share of the distance at which the sphere around it would fill as much. In a wide
 * view a flat or long part could be framed from much closer, as a tall one in a narrow view, and would then reach out of
 * the picture when it is turned.
 */
export const CLOSEST = 0.6;
const SLICES = 64;
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
const add = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Unit vectors of the view: `back` from the target to the camera, `right` and `up` on the screen. */
export function axes({ azimuth, polar, roll = 0 }: Angle): { back: Vec3; right: Vec3; up: Vec3 } {
  const [sa, ca, sp, cp] = [Math.sin(azimuth), Math.cos(azimuth), Math.sin(polar), Math.cos(polar)];
  const back: Vec3 = [sp * ca, sp * sa, cp];
  const right: Vec3 = [-sa, ca, 0];
  const up: Vec3 = [-cp * ca, -cp * sa, sp];
  if (!roll) return { back, right, up };
  const [sr, cr] = [Math.sin(roll), Math.cos(roll)];
  return { back, right: add(scale(right, cr), up, sr), up: add(scale(up, cr), right, -sr) };
}

export const eye = (camera: CameraState): Vec3 => add(camera.target, axes(camera).back, camera.distance);

/** Turns the part by these angles, the way a drag to the right and down does. */
export function orbit(camera: CameraState, right: number, down: number): CameraState {
  return { ...camera, azimuth: camera.azimuth - right, polar: clamp(camera.polar - down, POLE, Math.PI - POLE) };
}

/** Moves the part by pixels on the screen, in a view `height` pixels tall. */
export function pan(camera: CameraState, dx: number, dy: number, height: number): CameraState {
  const { right, up } = axes(camera);
  const perPixel = (2 * camera.distance * Math.tan(camera.fov / 2)) / Math.max(1, height);
  return { ...camera, target: add(add(camera.target, right, -dx * perPixel), up, dy * perPixel) };
}

/**
 * Multiplies the distance by `factor` and keeps what is under (`x`, `y`) where it is. The point is in
 * units of half the view's height from its centre, y up. The distance stays in proportion to the part.
 */
export function zoom(camera: CameraState, factor: number, x: number, y: number, radius: number): CameraState {
  const distance = clamp(camera.distance * factor, radius * 0.02, radius * 100);
  const move = Math.tan(camera.fov / 2) * (camera.distance - distance);
  const { right, up } = axes(camera);
  return { ...camera, distance, target: add(add(camera.target, right, x * move), up, y * move) };
}

/** Goes through the points of the model once. */
export function outline(angle: Angle, { meshes }: Pick<ParsedModel, 'meshes'>, placement: Placement): Outline {
  const { scale: unit, up: axis } = placement;
  const { center, radius } = sphereOf(placement);
  const view = axes(angle);
  // The view's axes in the file's, so that no point has to be turned.
  const inFile = (v: Vec3): Vec3 => scale(toFile([...v], axis), unit);
  const [[rx, ry, rz], [ux, uy, uz], [bx, by, bz]] = [inFile(view.right), inFile(view.up), inFile(view.back)];
  const [r0, u0, b0] = [dot(center, view.right), dot(center, view.up), dot(center, view.back)];
  const made = Array.from({ length: SLICES }, () => ({ near: -Infinity, right: -Infinity, left: Infinity, up: -Infinity, down: Infinity }));
  const perSlice = SLICES / (2 * radius);
  for (const { positions } of meshes) {
    for (let i = 0; i + 2 < positions.length; i += 3) {
      const [x, y, z] = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
      const near = x * bx + y * by + z * bz - b0;
      const right = x * rx + y * ry + z * rz - r0;
      const up = x * ux + y * uy + z * uz - u0;
      const slice = made[clamp(Math.floor((near + radius) * perSlice), 0, SLICES - 1)]!;
      if (near > slice.near) slice.near = near;
      if (right > slice.right) slice.right = right;
      if (right < slice.left) slice.left = right;
      if (up > slice.up) slice.up = up;
      if (up < slice.down) slice.down = up;
    }
  }
  return { center, radius, slices: made.filter(({ near }) => near > -Infinity) };
}

/** Looks at the whole outline, which is of this angle, with an even space around it. */
export function frame({ azimuth, polar, roll = 0, fov = FOV }: Angle, { center, radius, slices, away = 1 }: Outline, aspect: number): CameraState {
  const tall = Math.tan(fov / 2) * FILL;
  const sides = [
    { slope: tall * (aspect || 1), ends: slices.map(({ near, right, left }) => ({ near, high: right, low: left })) },
    { slope: tall, ends: slices.map(({ near, up, down }) => ({ near, high: up, low: down })) },
  ];
  // Two planes through the camera that touch the part on either side meet where the camera has to be. The direction
  // that needs more room decides. A part seen along its length is not entered by the near plane either.
  let distance = Math.max(...slices.map(({ near }) => near)) + radius * 0.05;
  const middles = sides.map(({ slope, ends }) => {
    const high = Math.max(...ends.map((end) => end.high + slope * end.near));
    const low = Math.min(...ends.map((end) => end.low - slope * end.near));
    distance = Math.max(distance, (high - low) / (2 * slope));
    return (high + low) / 2;
  });
  const half = Math.atan(Math.tan(fov / 2) * Math.min(1, aspect || 1));
  distance = Math.max(distance, (CLOSEST * radius) / (FILL * Math.sin(half))) * away;
  // Where there is room left, what is nearer looks larger, so the middle of the part is not the middle of its picture.
  // Each step puts the two ends that reach furthest at the same distance from the middle.
  const [x, y] = sides.map(({ ends }, i) => {
    let middle = middles[i]!;
    for (let step = 0; step < 8; step++) {
      const share = (reach: number, near: number): number => reach / (distance - near);
      const high = ends.reduce((a, b) => (share(b.high - middle, b.near) > share(a.high - middle, a.near) ? b : a));
      const low = ends.reduce((a, b) => (share(b.low - middle, b.near) < share(a.low - middle, a.near) ? b : a));
      const [h, l] = [distance - high.near, distance - low.near];
      middle = (high.high * l + low.low * h) / (h + l);
    }
    return middle;
  }) as [number, number];
  const { right, up } = axes({ azimuth, polar, roll });
  return { azimuth, polar, roll, fov, target: add(add(center, right, x), up, y), distance };
}

/**
 * Whether some of the model is not in the picture. Boxes answer for most models and most cameras; only where a box
 * reaches out of the picture are the points of its mesh looked at, up to the first that is outside.
 */
export function outside(camera: CameraState, aspect: number, model: Pick<ParsedModel, 'meshes' | 'min' | 'max'>, { scale: unit, up: axis }: Pick<Placement, 'scale' | 'up'>): boolean {
  const { back, right, up } = axes(camera);
  const at = eye(camera);
  const tall = Math.tan(camera.fov / 2);
  // The four sides of the picture, as planes through the camera that face away from it.
  return ([[right, tall * aspect], [scale(right, -1), tall * aspect], [up, tall], [scale(up, -1), tall]] as const).some(([side, slope]) => {
    const normal = add(side, back, slope);
    const [x, y, z] = toFile([...normal], axis);
    const limit = dot(at, normal) / unit;
    const reaches = ({ min, max }: Pick<ParsedModel, 'min' | 'max'>): boolean => (x > 0 ? max : min)[0] * x + (y > 0 ? max : min)[1] * y + (z > 0 ? max : min)[2] * z > limit;
    return reaches(model) && model.meshes.some((mesh) => {
      if (!reaches(mesh)) return false;
      const { positions } = mesh;
      for (let i = 0; i + 2 < positions.length; i += 3) if (positions[i]! * x + positions[i + 1]! * y + positions[i + 2]! * z > limit) return true;
      return false;
    });
  });
}

/** The same view in a picture of another shape: all of it is in there, with more above and below in a narrower one. */
export function widen(camera: CameraState, from: number, to: number): CameraState {
  return to < from ? { ...camera, fov: 2 * Math.atan((Math.tan(camera.fov / 2) * from) / to) } : camera;
}

/** Between two cameras, the short way around. */
export function between(from: CameraState, to: CameraState, t: number): CameraState {
  const turn = Math.PI * 2;
  const around = (a: number, b: number): number => a + ((((((b - a) % turn) + turn * 1.5) % turn) - Math.PI) * t);
  return {
    azimuth: around(from.azimuth, to.azimuth),
    roll: around(from.roll, to.roll),
    fov: from.fov + (to.fov - from.fov) * t,
    polar: from.polar + (to.polar - from.polar) * t,
    distance: from.distance * (to.distance / from.distance) ** t,
    target: add(from.target, [to.target[0] - from.target[0], to.target[1] - from.target[1], to.target[2] - from.target[2]], t),
  };
}

export const same = (a: CameraState, b: CameraState | null): boolean =>
  !!b && a.distance === b.distance && a.azimuth === b.azimuth && a.polar === b.polar && a.roll === b.roll && a.fov === b.fov && a.target.every((v, i) => v === b.target[i]);

export const point = ([x, y, z]: Vec3): Point => ({ x, y, z });

export function toCamera(state: CameraState, axis: UpAxis): VoidModelViewerCamera {
  const out = (v: Vec3): Point => point(toFile([...v], axis));
  return { position: out(eye(state)), target: out(state.target), up: out(axes(state).up), fov: (state.fov * 180) / Math.PI };
}

/** The state an application's camera describes, with what it leaves out from `now`; null when it describes none. */
export function fromCamera(value: Partial<VoidModelViewerCamera>, now: VoidModelViewerCamera | null, axis: UpAxis): CameraState | null {
  const read = (p: Point | undefined): Vec3 | null => (p && [p.x, p.y, p.z].every(Number.isFinite) ? toView([p.x, p.y, p.z], axis) : null);
  const position = read(value.position ?? now?.position);
  const target = read(value.target ?? now?.target);
  const fov = ((value.fov ?? now?.fov ?? (FOV * 180) / Math.PI) * Math.PI) / 180;
  if (!position || !target || !(fov > 0 && fov < Math.PI)) return null;
  const away = add(position, target, -1);
  const distance = Math.hypot(...away);
  if (!(distance > 0)) return null;
  const back = scale(away, 1 / distance);
  const level = Math.hypot(back[0], back[1]);
  const up = value.up ? read(value.up) : null;
  if (value.up && !up) return null;
  const polar = clamp(Math.atan2(level, back[2]), POLE, Math.PI - POLE);
  // Straight above or below there is no direction around the axis but the one `up` gives.
  if (level < 1e-6) return { target, distance, polar, roll: 0, fov, azimuth: up && Math.hypot(up[0], up[1]) > 1e-6 ? Math.atan2(-up[1] * back[2], -up[0] * back[2]) : HOME.azimuth };
  const azimuth = Math.atan2(back[1], back[0]);
  const level0 = axes({ azimuth, polar });
  const [r, u] = up ? [dot(up, level0.right), dot(up, level0.up)] : [0, 1];
  // An `up` along the line of sight says nothing.
  const roll = Math.hypot(r, u) > 1e-6 ? Math.atan2(-r, u) : 0;
  return { target, distance, azimuth, polar, roll: Math.abs(roll) < 1e-9 ? 0 : roll, fov };
}
