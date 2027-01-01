import { describe, expect, it } from 'vitest';
import { axes, between, CLOSEST, eye, FILL, FOV, frame, fromCamera, HOME, orbit, outline, outside, pan, toCamera, zoom, type CameraState, type Vec3 } from '../src/camera.js';
import { measure, place, sphereOf, type UpAxis } from '../src/mesh.js';

/** A box from `from`, in the file's own axes. */
const box = (from: Vec3, size: Vec3) =>
  measure({ meshes: [{ positions: new Float32Array([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => size.map((v, axis) => from[axis]! + (i & (1 << axis) ? v : 0)))), indices: new Uint16Array([0, 1, 2, 3, 4, 5, 5, 6, 7]) }] });
const disc = measure({ meshes: [{ positions: new Float32Array(Array.from({ length: 360 }, (_, i) => [20 * Math.cos((i * Math.PI) / 180), 20 * Math.sin((i * Math.PI) / 180), i % 2 ? 9 : 0]).flat()) }] });
const sphere = { center: [1, 2, 3] as Vec3, radius: Math.hypot(3, 3, 3) };
const small = box([-2, -1, 0], [6, 6, 6]);
const home = { ...frame(HOME, outline(HOME, small, place(small, 1, 'z')), 1.5), target: sphere.center };
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Where a point of the world is in the view, in units of half its height. */
function project(camera: CameraState, p: Vec3): [number, number] {
  const e = eye(camera);
  const v: Vec3 = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
  const { back, right, up } = axes(camera);
  const depth = -dot(v, back) * Math.tan(camera.fov / 2);
  return [dot(v, right) / depth, dot(v, up) / depth];
}

/** The closest a framed part may come: a share of the distance at which the sphere around it fills as much. */
const closestOf = ({ fov }: CameraState, radius: number, aspect: number): number => (CLOSEST * radius) / FILL / Math.sin(Math.atan(Math.tan(fov / 2) * Math.min(1, aspect)));

describe('the camera', () => {
  it('frames every shape of part with an even space around it, in every shape of view', () => {
    const limited = new Set<string>();
    const shapes = { flat: box([5, -90, 30], [100, 60, 2]), tall: box([0, 0, 0], [20, 20, 120]), long: box([-300, 7, 0], [300, 20, 20]), cube: box([0, 0, 0], [20, 20, 20]), disc };
    const angles = [HOME, { ...HOME, roll: 0.6, fov: 1 }, { azimuth: 2, polar: 2.4 }, { azimuth: 0.3, polar: 0.01 }];
    for (const [name, model] of Object.entries(shapes)) for (const aspect of [3.5, 1, 0.5]) for (const up of ['z', 'y'] as UpAxis[]) for (const unit of [1, 25.4]) for (const angle of angles) {
      const placement = place(model, unit, up);
      const camera = frame(angle, outline(angle, model, placement), aspect);
      const named = `${name}, ${aspect}, ${up}, ${unit}, ${JSON.stringify(angle)}`;
      const { positions } = model.meshes[0]!;
      const [xs, ys]: [number[], number[]] = [[], []];
      for (let i = 0; i < positions.length; i += 3) {
        const [x, y, z] = [0, 1, 2].map((j) => positions[i + j]! * unit) as [number, number, number];
        const [px, py] = project(camera, up === 'y' ? [x, -z, y] : [x, y, z]);
        xs.push(px / aspect);
        ys.push(py);
      }
      const reach = [xs, ys].map((v) => [Math.max(...v), -Math.min(...v)] as const);
      // Never fuller than this, and neither direction has more room on one side than on the other.
      expect(Math.max(...reach.flat()), named).toBeLessThanOrEqual(FILL + 1e-6);
      for (const [a, b] of reach) expect(Math.abs(a - b), named).toBeLessThan(0.03);
      // The direction that decides is full, unless the camera is as close as it comes.
      const closest = closestOf(camera, sphereOf(placement).radius, aspect);
      if (camera.distance > closest * (1 + 1e-9)) expect(Math.max(...reach.map(([a, b]) => (a + b) / 2)), named).toBeGreaterThan(FILL - 0.02);
      else {
        expect(camera.distance / closest, named).toBeCloseTo(1, 9);
        if (angle === HOME && up === 'z') limited.add(`${name}, ${aspect}`);
      }
    }
    // From the first angle the limit decides only for a flat or long part in a wide view and a tall one in a narrow view.
    // (Y up lays the tall one down.)
    expect([...limited].sort()).toEqual(['disc, 3.5', 'flat, 3.5', 'long, 3.5', 'tall, 0.5']);
  });

  it('keeps a flat part in a wide view when it is turned all the way around', () => {
    const aspect = 1344 / 384;
    for (const [name, model] of Object.entries({ disc, plate: box([0, 0, 0], [100, 60, 2]) })) {
      const placement = place(model, 1, 'z');
      const first = frame(HOME, outline(HOME, model, placement), aspect);
      const left = Array.from({ length: 360 }, (_, degrees) => degrees).filter((degrees) => outside(orbit(first, (degrees * Math.PI) / 180, 0), aspect, model, placement));
      expect(left, name).toEqual([]);
    }
  });

  it('stays in front of a part it sees along its length', () => {
    const rod = box([0, 0, 0], [0.2, 0.2, 200]);
    const angle = { azimuth: 0, polar: 0.001 };
    const camera = frame(angle, outline(angle, rod, place(rod, 1, 'z')), 1);
    // The near plane is at a hundredth of the distance.
    expect(eye(camera)[2] - 200).toBeGreaterThan(camera.distance / 100);
  });

  it('keeps the middle of the part in the middle when it stays further away', () => {
    const long = box([0, 0, 0], [300, 20, 20]);
    const seen = outline(HOME, long, place(long, 1, 'z'));
    const camera = frame(HOME, { ...seen, away: 2 }, 3.5);
    expect(camera.distance).toBeCloseTo(frame(HOME, seen, 3.5).distance * 2);
    const ends = ([[0, 0, 0], [300, 0, 0], [0, 20, 0], [300, 20, 0], [0, 0, 20], [300, 0, 20], [0, 20, 20], [300, 20, 20]] as Vec3[]).map((p) => project(camera, p)[0]);
    expect(Math.max(...ends) + Math.min(...ends)).toBeCloseTo(0, 1);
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
    expect(between(home, { ...home, target: [0, 0, 0], distance: 1 }, 0)).toEqual(home);
  });

  it('says when some of a model is out of the picture, by its points and not by its box', () => {
    // An octahedron, whose box has corners where it has none.
    const points = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].flatMap((p) => p.map((v) => v * 10));
    const model = measure({ meshes: [{ positions: new Float32Array(points), indices: new Uint16Array([0, 2, 4, 1, 3, 5]) }] });
    const front = { target: [0, 0, 0] as Vec3, azimuth: -Math.PI / 2, polar: Math.PI / 2, roll: 0, fov: FOV };
    const near = 10 / Math.tan(FOV / 2);
    for (const up of ['z', 'y'] as const) {
      for (const unit of [1, 25.4]) {
        const placement = place(model, unit, up);
        const at = (distance: number, aspect = 1) => outside({ ...front, distance: distance * unit }, aspect, model, placement);
        expect(at(near * 1.01)).toBe(false);
        expect(at(near * 0.99)).toBe(true);
        expect(at(near * 1.01, 0.5)).toBe(true);
        expect(outside(frame(HOME, outline(HOME, model, placement), 0.7), 0.7, model, placement)).toBe(false);
        // Behind the camera is outside too.
        expect(outside({ ...front, distance: near * unit, target: [0, 500 * unit, 0] }, 1, model, placement)).toBe(true);
      }
    }
  });
});
