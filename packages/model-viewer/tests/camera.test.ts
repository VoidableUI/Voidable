import { describe, expect, it } from 'vitest';
import { axes, between, eye, FOV, frame, fromCamera, HOME, orbit, pan, toCamera, zoom, type CameraState, type Vec3 } from '../src/camera.js';

const sphere = { center: [1, 2, 3] as Vec3, radius: 5 };
const home = frame(HOME, sphere, 1.5);
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Where a point of the world is in the view, in units of half its height. */
function project(camera: CameraState, p: Vec3): [number, number] {
  const e = eye(camera);
  const v: Vec3 = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
  const { back, right, up } = axes(camera);
  const depth = -dot(v, back) * Math.tan(FOV / 2);
  return [dot(v, right) / depth, dot(v, up) / depth];
}

describe('the camera', () => {
  it('frames the whole sphere, in a wide view and in a tall one', () => {
    for (const aspect of [1.5, 0.5]) {
      const half = Math.atan(Math.tan(FOV / 2) * Math.min(1, aspect));
      const { distance, target } = frame(HOME, sphere, aspect);
      expect(target).toEqual(sphere.center);
      expect(Math.asin(sphere.radius / distance)).toBeLessThan(half);
    }
  });

  it('turns the part with the drag, and never over the pole', () => {
    const point: Vec3 = [1 + Math.cos(HOME.azimuth), 2 + Math.sin(HOME.azimuth), 3];
    const before = project(home, point);
    expect(project(orbit(home, 0.2, 0), point)[0]).toBeGreaterThan(before[0]);
    expect(orbit(home, 0, 0.2).polar).toBeLessThan(home.polar);
    expect(orbit(home, 0, 99).polar).toBeGreaterThan(0);
    expect(orbit(home, 0, -99).polar).toBeLessThan(Math.PI);
  });

  it('moves the part by the pixels dragged', () => {
    const [x, y] = project(pan(home, 40, 30, 400), sphere.center);
    expect(x * 200).toBeCloseTo(40);
    expect(y * 200).toBeCloseTo(-30);
  });

  it('zooms with what is under the pointer staying there', () => {
    const { right, up } = axes(home);
    const half = home.distance * Math.tan(FOV / 2);
    const under = [0, 1, 2].map((i) => sphere.center[i]! + right[i]! * half * 0.6 - up[i]! * half * 0.4) as unknown as Vec3;
    const near = zoom(home, 0.5, 0.6, -0.4, sphere.radius);
    expect(near.distance).toBeCloseTo(home.distance / 2);
    expect(project(near, under)[0]).toBeCloseTo(0.6);
    expect(project(near, under)[1]).toBeCloseTo(-0.4);
    expect(zoom(home, 0, 0, 0, 5).distance).toBeGreaterThan(0);
    expect(zoom(home, 1e9, 0, 0, 5).distance).toBe(500);
  });

  it('is the same after a trip through the application, in either axes and rolled', () => {
    for (const axis of ['z', 'y'] as const) {
      for (const state of [home, { ...home, roll: 0.7, fov: 1 }, { ...home, polar: 2.5, azimuth: 3, roll: -2 }]) {
        const back = fromCamera(toCamera(state, axis), null, axis)!;
        for (const key of ['distance', 'azimuth', 'polar', 'roll', 'fov'] as const) expect(back[key], key).toBeCloseTo(state[key], 9);
        expect(back.target.map((v, i) => Math.abs(v - state.target[i]!) < 1e-9)).toEqual([true, true, true]);
      }
    }
    // From straight above, `up` says which way the view is turned.
    const above = fromCamera({ position: { x: 0, y: 0, z: 9 }, target: { x: 0, y: 0, z: 0 }, up: { x: 1, y: 0, z: 0 } }, null, 'z')!;
    expect(axes(above).up[0]).toBeCloseTo(1, 4);
  });

  it('takes some of its fields, and none that make no camera', () => {
    const now = toCamera(home, 'z');
    expect(fromCamera({ fov: 60 }, now, 'z')).toMatchObject({ fov: expect.closeTo(Math.PI / 3), distance: expect.closeTo(home.distance) });
    const p = { x: 1, y: 1, z: 1 };
    for (const bad of [{ position: p, target: p }, { target: { x: NaN, y: 0, z: 0 } }, { fov: 0 }, { fov: 180 }, { up: {} as typeof p }]) expect(fromCamera(bad, now, 'z'), JSON.stringify(bad)).toBeNull();
    expect(fromCamera({ position: p }, null, 'z')).toBeNull();
  });

  it('goes the short way around', () => {
    const to = { ...home, azimuth: home.azimuth + 2 * Math.PI - 0.2 };
    expect(between(home, to, 0.5).azimuth).toBeCloseTo(home.azimuth - 0.1);
    expect(between(home, frame(HOME, { center: [0, 0, 0], radius: 1 }, 1), 0)).toEqual(home);
  });
});
