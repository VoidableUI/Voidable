import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { measure, withBounds } from '../src/mesh.js';
import { parseGcode, type GcodeData } from '../src/parse-gcode.js';
import { findFormat, formatByName } from '../src/registry.js';
import { text } from './files.js';

const read = (lines: string, full?: number, max?: number): Promise<GcodeData> => parseGcode(new Blob([lines]), undefined, full, max);
/** What is drawn, rounded: positions are 32-bit numbers. */
const drawn = ({ meshes }: GcodeData) => meshes.map(({ name, positions, indices }) => ({ name, positions: Array.from(positions, (v) => Math.round(v * 1000) / 1000), indices: [...indices!] }));
const segments = ({ meshes }: GcodeData): number => meshes.reduce((n, { indices }) => n + indices!.length / 18, 0);
const size = ({ bounds }: GcodeData) => [0, 1, 2].map((i) => Math.round((bounds[0]!.max[i]! - bounds[0]!.min[i]!) * 100) / 100);

/** A square of 10 mm on each of two layers. */
const SQUARE = [[10, 0], [10, 10], [0, 10], [0, 0]] as const;
const E = 0.5;
const absolute = ['G21', 'G90', 'M82', 'G92 E0', ...[0.2, 0.4].flatMap((z, l) => [`G0 X0 Y0 Z${z}`, ...SQUARE.map(([x, y], i) => `G1 X${x} Y${y} E${E * (l * 4 + i + 1)}`)])].join('\n');
const relativeE = ['G90', 'M83', ...[0.2, 0.4].flatMap((z) => [`G0 X0 Y0 Z${z}`, ...SQUARE.map(([x, y]) => `G1 X${x} Y${y} E${E}`)])].join('\n');
const relative = ['G91', 'M83', 'G0 Z0.2', ...['G1 X10', 'G1 Y10', 'G1 X-10', 'G1 Y-10'].map((m) => `${m} E${E}`), 'G0 Z0.2', ...['G1 X10', 'G1 Y10', 'G1 X-10', 'G1 Y-10'].map((m) => `${m} E${E}`)].join('\n');

describe('G-code', () => {
  it('GcodeAbsoluteAndRelativeGiveTheSamePicture', async () => {
    const whole = await read(absolute);
    expect(segments(whole)).toBe(8);
    expect(whole.layers).toEqual([0.2, 0.4]);
    expect(drawn(await read(relativeE))).toEqual(drawn(whole));
    expect(drawn(await read(relative))).toEqual(drawn(whole));
    // The same with the origin moved and the filament counted from anew.
    expect(drawn(await read(absolute.replace('G0 X0 Y0 Z0.4', 'G92 X5 Y5 E100\nG0 X5 Y5 Z0.4').replace(/G1 X(\d+) Y(\d+) E(2\.5|3|3\.5|4)$/gm, (_, x, y, e) => `G1 X${+x + 5} Y${+y + 5} E${+e + 98}`)))).toEqual(drawn(whole));
  });

  it('GcodeG90AfterM83KeepsTheFilamentRelative', async () => {
    expect(drawn(await read(relativeE.replace('G90\nM83', 'M83\nG90')))).toEqual(drawn(await read(absolute)));
  });

  it('GcodeDrawsNoTravelAndNoRetraction', async () => {
    const data = await read(`${relativeE}\nG1 E-2\nG0 X100 Y100 Z50\nG1 X120 F6000\nG1 X90 E-0.4\nG1 E2`);
    expect(drawn(data)).toEqual(drawn(await read(relativeE)));
  });

  it('GcodeArcs', async () => {
    const start = 'G90\nM83\nG0 X10 Y0 Z0.2\n';
    const ring = await read(`${start}G3 X10 Y0 I-10 J0 E3`);
    // Every point is on the circle; the width of the strand is around it.
    const { positions } = ring.meshes[0]!;
    for (let i = 0; i < positions.length; i += 3) expect(Math.abs(Math.hypot(positions[i]!, positions[i + 1]!) - 10)).toBeLessThan(0.5);
    expect(size(ring)[0]).toBeCloseTo(size(ring)[1]!, 1);
    expect(size(ring)[0]).toBeGreaterThan(20);
    const quarter = await read(`${start}G3 X0 Y10 I-10 J0 E1`);
    expect(drawn(await read(`${start}G3 X0 Y10 R10 E1`))).toEqual(drawn(quarter));
    expect(quarter.bounds[0]!.max[0]).toBeLessThan(10.6);
    // Clockwise is the long way round to the same point.
    expect(size(await read(`${start}G2 X0 Y10 I-10 J0 E3`))[0]).toBeGreaterThan(20);
    expect(quarter.warnings).toEqual([]);
    expect((await read(`${start}G3 X0 Y10 E1`)).warnings).toEqual(['Line 4: an arc without a centre is drawn straight.']);
  });

  it('GcodeInches', async () => {
    const inches = relative.replace(/([XYZE])(-?[\d.]+)/g, (_, axis: string, v: string) => `${axis}${(+v / 25.4).toFixed(7)}`);
    expect(size(await read(`G20\n${inches}`))).toEqual(size(await read(relative)));
    expect((await read(`G20\n${inches}`)).layers).toEqual([0.2, 0.4]);
  });

  it('GcodeLayerHeights', async () => {
    // The file's own layers: not the hop between two of them, nor what primes the nozzle; an empty one keeps its number.
    const marked = await read(['M83', 'G0 X50 Y0 Z0.8', 'G1 X90 E5', ';LAYER_CHANGE', 'G0 X0 Y0 Z0.3', 'G1 X10 E1', 'G0 Z5', ';LAYER_CHANGE', ';LAYER_CHANGE', 'G0 X0 Z0.5', 'G1 X10 E1'].join('\n'));
    expect(marked.layers).toEqual([0.3, 0.3, 0.5]);
    expect(marked.bounds[0]!.max[0]).toBeLessThan(11);
    const cura = await read(['M83', ';LAYER_COUNT:2', ';LAYER:0', 'G0 Z0.2', 'G1 X10 E1', ';LAYER:1', 'G0 Z0.4', 'G1 X0 E1'].join('\n'));
    expect(cura.layers).toEqual([0.2, 0.4]);
    // A spiral rises all the time: a layer is one turn.
    const spiral = ['M83', 'G0 X10 Y0 Z0.2', ...Array.from({ length: 20 }, (_, i) => `G1 X${10 * Math.cos((i + 1) * 0.314159)} Y${10 * Math.sin((i + 1) * 0.314159)} E0.1`)];
    for (let i = 1; i <= 100; i++) spiral.push(`G1 X${(10 * Math.cos(i * 0.314159)).toFixed(4)} Y${(10 * Math.sin(i * 0.314159)).toFixed(4)} Z${(0.2 + i * 0.01).toFixed(4)} E0.1`);
    expect((await read(spiral.join('\n'))).layers).toEqual([0.2, 0.4, 0.6, 0.8, 1, 1.2]);
  });

  it('GcodeToolsAreMeshes', async () => {
    const data = await read(['M83', 'T0', 'G0 Z0.2', 'G1 X10 E1', 'T1', 'G1 X20 E1', 'T0', 'G1 X30 E1', 'T1000', 'G1 X40 E1'].join('\n'));
    expect(data.meshes.map(({ name, open }) => [name, open])).toEqual([['T0', true], ['T1', true]]);
    expect(data.meshes.map(({ indices }) => indices!.length / 18)).toEqual([2, 1]);
  });

  it('GcodeBrokenFiles', async () => {
    const broken = (lines: string) => expect(read(lines).then(measure));
    await broken('<!doctype html>\n<title>Not found</title>').rejects.toMatchObject({ code: 'PARSE_FAILED' });
    await broken('GCDE\u0001\u0000').rejects.toMatchObject({ code: 'PARSE_FAILED', message: expect.stringContaining('binary') });
    await broken('G28\nG0 X10\n').rejects.toMatchObject({ code: 'EMPTY_MODEL' });
    const partly = await read(`${relativeE}\nG1 X10 Y1..2 E1\nG1 Xten\n\u0000\u0000`);
    expect(partly.warnings).toEqual(['Line 13: a move that cannot be read was left out.', 'Line 14: a move that cannot be read was left out.', 'Line 15: is not text.']);
    expect(segments(partly)).toBe(8);
    const many = await read(`${relativeE}\n${'G1 X\n'.repeat(50)}`);
    expect(many.warnings).toHaveLength(21);
    expect(many.warnings!.at(-1)).toBe('30 more lines cannot be read.');
  });

  it('GcodeSyntax', async () => {
    const odd = relativeE.split('\n').map((line, i) => `N${i} ${line.toLowerCase().replaceAll(' ', '')} (a note) *${i}\r`).join('\n');
    const data = await read(`${odd}\nEXCLUDE_OBJECT_START NAME=part\nM117 X1 Y2 E3\nG29.1 X5 E5\nTIMELAPSE_TAKE_FRAME`);
    expect(drawn(data)).toEqual(drawn(await read(relativeE)));
    expect(data.warnings).toEqual([]);
  });

  it('GcodeLargeFilesDrawTheOutsideWithEveryLayer', async () => {
    const lines = ['M83'];
    for (let l = 1; l <= 10; l++) {
      lines.push(';LAYER_CHANGE', `G0 X0 Y0 Z${(l * 0.2).toFixed(1)}`, ';TYPE:External perimeter', ...SQUARE.map(([x, y]) => `G1 X${x} Y${y} E${E}`), ';TYPE:Internal infill');
      for (let y = 1; y < 10; y++) lines.push(`G0 X1 Y${y}`, `G1 X9 E${E}`);
    }
    const file = lines.join('\n');
    const whole = await read(file);
    expect(segments(whole)).toBe(130);
    const outside = await read(file, 100);
    // The first layer is seen from below: it keeps its filling.
    expect(segments(outside)).toBe(49);
    expect(outside.layers).toEqual(whole.layers);
    expect(outside.bounds).toEqual(whole.bounds);
    expect(outside.warnings).toEqual([]);
    await expect(read(file, 100, 40)).rejects.toMatchObject({ code: 'TOO_LARGE' });
  });

  it('GcodeJoinsShortMovesWithinTheTolerance', async () => {
    const points = Array.from({ length: 1000 }, (_, i) => [20 * Math.cos(i / 160), 20 * Math.sin(i / 160)] as const);
    const data = await read(['M83', 'G0 X20 Y0 Z0.2', ...points.slice(1).map(([x, y]) => `G1 X${x.toFixed(3)} Y${y.toFixed(3)} E0.01`)].join('\n'));
    expect(segments(data)).toBeLessThan(200);
    const { positions } = data.meshes[0]!;
    for (let i = 0; i < positions.length; i += 12) expect(Math.abs(Math.hypot((positions[i]! + positions[i + 6]!) / 2, (positions[i + 1]! + positions[i + 7]!) / 2) - 20)).toBeLessThan(0.012);
  });

  it('GcodeBoundsAreThoseOfTheTriangles', async () => {
    const data = await read(readFileSync('../../docs/public/media/models/box.gcode', 'utf8'));
    expect(data.meshes.map(({ name }) => name)).toEqual(['T0', 'T1']);
    expect(data.layers).toHaveLength(40);
    expect(data.layers!.at(-1)).toBe(10);
    const { bounds, ...plain } = data;
    const [own, gone] = [measure(withBounds(data, bounds)), measure(plain)];
    for (const end of ['min', 'max'] as const) own[end].forEach((v, i) => expect(v).toBeCloseTo(gone[end][i]!, 4));
    expect(own.triangles).toBe(gone.triangles);
  });

  /** The square, with `beside` around or next to it on the first layers, under the name a slicer gives it. */
  const withBeside = (comment: string, layers = 1, part = ';TYPE:External perimeter'): string => {
    const lines = ['G90', 'M83'];
    for (let l = 1; l <= Math.max(2, layers); l++) {
      lines.push(';LAYER_CHANGE', `G0 X-5 Y-5 Z${(l * 0.2).toFixed(1)}`);
      if (l <= layers) lines.push(comment, ...[[15, -5], [15, 15], [-5, 15], [-5, -5]].map(([x, y]) => `G1 X${x} Y${y} E1`));
      if (l <= 2) lines.push(part, 'G0 X0 Y0', ...SQUARE.map(([x, y]) => `G1 X${x} Y${y} E${E}`));
    }
    return lines.join('\n');
  };
  /** The size the view shows, and the bounds of all that is drawn. */
  const measured = (data: GcodeData) => {
    const { part, min, max } = measure(withBounds(data, data.bounds, data.part));
    const span = (a: readonly number[], b: readonly number[]) => a.map((v, i) => Math.round((b[i]! - v) * 100) / 100);
    return { size: span(part.min, part.max), all: span(min, max) };
  };

  it('SkirtDoesNotCountInTheSize', async () => {
    const plain = measured(await read(absolute));
    for (const name of [';TYPE:Skirt', ';TYPE:SKIRT', ';TYPE:Skirt/Brim', '; FEATURE: Skirt', '; feature skirt']) {
      const data = await read(withBeside(name));
      expect(measured(data).size, name).toEqual(plain.size);
      // Still drawn, and in what the camera is fitted to.
      expect(segments(data), name).toBe(12);
      expect(measured(data).all[0], name).toBeGreaterThan(20);
      expect(data.layers, name).toEqual([0.2, 0.4]);
    }
    // Without a travel between them, the strand is cut where the part begins.
    const joined = await read('M83\nG0 X0 Y0 Z0.2\n;TYPE:Skirt\nG1 X50 E2\n;TYPE:Perimeter\nG1 X60 E0.4');
    expect(measured(joined).size[0]).toBe(10);
    expect(measured(joined).all[0]).toBe(60);
  });

  it('BrimDoesNotCountInTheSize', async () => {
    const plain = measured(await read(absolute));
    for (const name of [';TYPE:Brim', '; FEATURE: Brim']) expect(measured(await read(withBeside(name))).size, name).toEqual(plain.size);
  });

  it('PrimeTowerHigherThanThePart', async () => {
    const plain = measured(await read(absolute));
    for (const name of [';TYPE:Prime tower', ';TYPE:PRIME-TOWER', ';TYPE:Wipe tower', '; FEATURE: Prime tower', '; feature prime pillar']) {
      const data = await read(withBeside(name, 5));
      // The height is of the whole print: that is what the layers and a share of it count in.
      expect(measured(data).size, name).toEqual([plain.size[0], plain.size[1], 1]);
      expect(measured(data).all[2], name).toBe(1);
      expect(data.layers, name).toEqual([0.2, 0.4, 0.6, 0.8, 1]);
    }
  });

  it('SizeOfAFileThatNamesNoPart', async () => {
    // No comments; other names, also those that only begin alike; nothing but a skirt.
    for (const file of [withBeside('', 1, ''), withBeside(';TYPE:Support material'), withBeside(';TYPE:Skirting board'), withBeside(';TYPE:Skirt', 1, ';TYPE:Brim')]) {
      const { size, all } = measured(await read(file));
      expect(size).toEqual(all);
      expect(size[0]).toBeGreaterThan(20);
    }
  });

  it('GcodeIsRecognised', () => {
    const nothing = new ArrayBuffer(0);
    for (const file of ['a.gcode', '/b.GCO?v=2', 'c.g']) expect(formatByName(null, file)?.name, file).toBe('gcode');
    expect(formatByName('gcode', 'a.stl')?.name).toBe('gcode');
    for (const start of ['; generated by a slicer\n', ';FLAVOR:Marlin\n', '; HEADER_BLOCK_START\n', 'G28\nG1 X1', 'N1 G21*2\n', 'M104 S200']) expect(findFormat(null, null, text(start)).name, start).toBe('gcode');
    for (const other of ['Good morning', 'M25 is a road', '<svg>']) expect(() => findFormat(null, null, text(other)), other).toThrow();
    expect(() => findFormat(null, null, nothing)).toThrow();
  });
});
