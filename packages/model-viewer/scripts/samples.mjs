// SPDX-License-Identifier: MIT
//
// Writes the sample parts the docs, the stories and the tests show (docs/public/media/models). They are
// generated here so that they are ours to publish. Run with `pnpm samples` after changing this file.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'three/addons/libs/fflate.module.js';
import { GlbWriter } from './glb.ts';

const out = join(dirname(fileURLToPath(import.meta.url)), '../../../docs/public/media/models');
mkdirSync(out, { recursive: true });

// ── A 20 mm calibration cube with X, Y and Z cut 1 mm into its faces (binary STL) ──
const GLYPHS = {
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
};
const N = 20;
const cut = (glyph, u, v) => GLYPHS[glyph][6 - Math.floor((v - 3) / 2)]?.[Math.floor((u - 5) / 2)] === '#' && v >= 3 && u >= 5;
/** Whether the 1 mm cell is material. X is cut into the right face, Y into the front, Z into the top. */
const solid = (x, y, z) => {
  if (Math.min(x, y, z) < 0 || Math.max(x, y, z) >= N) return false;
  return !((x === N - 1 && cut('X', y, z)) || (y === 0 && cut('Y', x, z)) || (z === N - 1 && cut('Z', x, y)));
};
const facets = [];
/** Rectangles of exposed cell faces along each axis, merged so that the file stays small. */
for (const axis of [0, 1, 2]) {
  const [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
  for (const side of [0, 1]) {
    for (let layer = 0; layer < N; layer++) {
      const cell = (u, v) => { const p = []; p[axis] = layer; p[a] = u; p[b] = v; return p; };
      const open = Array.from({ length: N }, (_, v) => Array.from({ length: N }, (_, u) => {
        const p = cell(u, v);
        const q = [...p];
        q[axis] += side ? 1 : -1;
        return solid(...p) && !solid(...q);
      }));
      for (let v = 0; v < N; v++) {
        for (let u = 0; u < N; u++) {
          if (!open[v][u]) continue;
          let w = 1;
          while (u + w < N && open[v][u + w]) w++;
          let h = 1;
          while (v + h < N && open[v + h].slice(u, u + w).every(Boolean)) h++;
          for (let j = v; j < v + h; j++) open[j].fill(false, u, u + w);
          const at = (du, dv) => { const p = cell(u + du, v + dv); p[axis] += side; return p; };
          const quad = [at(0, 0), at(w, 0), at(w, h), at(0, h)];
          if (!side) quad.reverse();
          const normal = [0, 0, 0];
          normal[axis] = side ? 1 : -1;
          facets.push([normal, quad[0], quad[1], quad[2]], [normal, quad[0], quad[2], quad[3]]);
        }
      }
    }
  }
}
const stl = Buffer.alloc(84 + facets.length * 50);
stl.write('Calibration cube, 20 mm. Generated for Voidable UI, MIT.');
stl.writeUInt32LE(facets.length, 80);
facets.forEach((facet, i) => facet.flat().forEach((v, j) => stl.writeFloatLE(v, 84 + i * 50 + j * 4)));
writeFileSync(join(out, 'calibration-cube.stl'), stl);

// ── A dial: a base and a hand in two colours, placed by the build items (3MF) ──
/** A prism over a counter-clockwise polygon. */
const prism = (polygon, height) => {
  const n = polygon.length;
  const vertices = [0, height].flatMap((z) => polygon.map(([x, y]) => [x, y, z]));
  const triangles = [];
  for (let i = 1; i < n - 1; i++) triangles.push([0, i + 1, i], [n, n + i, n + i + 1]);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    triangles.push([i, j, n + j], [i, n + j, n + i]);
  }
  return { vertices, triangles };
};
const round = (v) => Math.round(v * 1000) / 1000;
const disc = Array.from({ length: 48 }, (_, i) => [round(20 * Math.cos((i / 24) * Math.PI)), round(20 * Math.sin((i / 24) * Math.PI))]);
const hand = [[-2, -4], [2, -4], [2, 8], [0, 14], [-2, 8]];
const object = (id, name, material, { vertices, triangles }) => `
    <object id="${id}" name="${name}" type="model" pid="1" pindex="${material}"><mesh>
      <vertices>${vertices.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')}</vertices>
      <triangles>${triangles.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')}</triangles>
    </mesh></object>`;
const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <resources>
    <basematerials id="1"><base name="Blue" displaycolor="#2F6FDE"/><base name="Orange" displaycolor="#F08A24"/></basematerials>${object(2, 'Base', 0, prism(disc, 6))}${object(3, 'Hand', 1, prism(hand, 3))}
  </resources>
  <build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 20 20 0"/><item objectid="3" transform="0.7071068 -0.7071068 0 0.7071068 0.7071068 0 0 0 1 20 20 6"/></build>
</model>
`;
const relations = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>
`;
const types = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>
`;
const mtime = new Date(2026, 0, 1);
writeFileSync(join(out, 'dial.3mf'), zipSync(Object.fromEntries(Object.entries({ '[Content_Types].xml': types, '_rels/.rels': relations, '3D/3dmodel.model': model }).map(([name, text]) => [name, [strToU8(text), { mtime }]]))));

// ── A clip in the unit and axes many modelling programs use (OBJ and MTL) ──
const clip = [[0, 0], [24, 0], [24, 4], [4, 4], [4, 12], [24, 12], [24, 16], [0, 16]];
/** Fans do not work for a concave outline, so its caps are given as rectangles. */
const caps = [[0, 1, 2, 3], [0, 3, 4, 7], [4, 5, 6, 7]];
const depth = 10;
const n = clip.length;
const obj = [
  '# A clip. Generated for Voidable UI, MIT. Y is up.',
  'mtllib clip.mtl',
  ...[0, depth].flatMap((z) => clip.map(([x, y]) => `v ${x} ${y} ${z}`)),
  'o Clip',
  'usemtl sides',
  ...clip.map((_, i) => { const j = (i + 1) % n; return `f ${i + 1} ${j + 1} ${n + j + 1} ${n + i + 1}`; }),
  'usemtl caps',
  ...caps.flatMap((c) => [`f ${[...c].reverse().map((i) => i + 1).join(' ')}`, `f ${c.map((i) => n + i + 1).join(' ')}`]),
  '',
].join('\n');
writeFileSync(join(out, 'clip.obj'), obj);
writeFileSync(join(out, 'clip.mtl'), 'newmtl sides\nKd 0.85 0.85 0.88\n\nnewmtl caps\nKd 0.1 0.55 0.45\n');

// ── A plate with two bores and the pin that stands in each (STEP AP214): an assembly, in colours ──
const step = (() => {
  const lines = [];
  /** Writes an entity and returns its reference. */
  const e = (text) => `#${lines.push(text)}`;
  const n = (v) => (Number.isInteger(v) ? `${v}.` : String(v));
  const list = (items) => `(${items.join(',')})`;
  const point = (p) => e(`CARTESIAN_POINT('',${list(p.map(n))})`);
  const direction = (d) => e(`DIRECTION('',${list(d.map(n))})`);
  const frame = (at, z = [0, 0, 1], x = [1, 0, 0]) => e(`AXIS2_PLACEMENT_3D('',${point(at)},${direction(z)},${direction(x)})`);
  const vertex = (p) => ({ p, ref: e(`VERTEX_POINT('',${point(p)})`) });
  const line = (a, b) => {
    const d = b.p.map((v, i) => v - a.p[i]);
    const length = Math.hypot(...d);
    return e(`EDGE_CURVE('',${a.ref},${b.ref},${e(`LINE('',${point(a.p)},${e(`VECTOR('',${direction(d.map((v) => v / length))},${n(length)})`)})`)},.T.)`);
  };
  const circle = (at, r, v) => e(`EDGE_CURVE('',${v.ref},${v.ref},${e(`CIRCLE('',${frame(at)},${n(r)})`)},.T.)`);
  /** Edges in order, each with whether it is followed in its own direction. */
  const loop = (edges) => e(`EDGE_LOOP('',${list(edges.map(([edge, along]) => e(`ORIENTED_EDGE('',*,*,${edge},${along ? '.T.' : '.F.'})`)))})`);
  const face = (surface, along, outer, inner = []) =>
    e(`ADVANCED_FACE('',${list([e(`FACE_OUTER_BOUND('',${loop(outer)},.T.)`), ...inner.map((edges) => e(`FACE_BOUND('',${loop(edges)},.T.)`))])},${surface},${along ? '.T.' : '.F.'})`);
  const plane = (at, z, x) => e(`PLANE('',${frame(at, z, x)})`);
  /** The two rims, the seam between them and the surface of an upright cylinder. */
  const cylinder = ([x, y], r, h) => {
    const [low, high] = [vertex([x + r, y, 0]), vertex([x + r, y, h])];
    return { low: circle([x, y, 0], r, low), high: circle([x, y, h], r, high), seam: line(low, high), surface: e(`CYLINDRICAL_SURFACE('',${frame([x, y, 0])},${n(r)})`) };
  };
  const solid = (name, faces) => e(`MANIFOLD_SOLID_BREP('${name}',${e(`CLOSED_SHELL('',${list(faces)})`)})`);
  const plate = (w, d, h, bores) => {
    const corners = [[0, 0], [w, 0], [w, d], [0, d]];
    const [low, high] = [0, h].map((z) => corners.map(([x, y]) => vertex([x, y, z])));
    const next = (i) => (i + 1) % 4;
    const [bottom, top] = [low, high].map((ring) => ring.map((v, i) => line(v, ring[next(i)])));
    const up = low.map((v, i) => line(v, high[i]));
    const holes = bores.map(([at, r]) => cylinder(at, r, h));
    const walls = [[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]].map((z, i) =>
      face(plane(low[i].p, z, [0, 0, 1]), true, [[bottom[i], true], [up[next(i)], true], [top[i], false], [up[i], false]]));
    return [
      face(plane([0, 0, h], [0, 0, 1], [1, 0, 0]), true, top.map((edge) => [edge, true]), holes.map((c) => [[c.high, false]])),
      face(plane([0, 0, 0], [0, 0, -1], [1, 0, 0]), true, bottom.map((edge) => [edge, false]).reverse(), holes.map((c) => [[c.low, true]])),
      ...walls,
      ...holes.map((c) => face(c.surface, false, [[c.seam, true], [c.high, true], [c.seam, false], [c.low, false]])),
    ];
  };
  const pin = (r, h) => {
    const c = cylinder([0, 0], r, h);
    return [
      face(c.surface, true, [[c.low, true], [c.seam, true], [c.high, false], [c.seam, false]]),
      face(plane([0, 0, h], [0, 0, 1], [1, 0, 0]), true, [[c.high, true]]),
      face(plane([0, 0, 0], [0, 0, -1], [1, 0, 0]), true, [[c.low, false]]),
    ];
  };

  const app = e(`APPLICATION_CONTEXT('automotive design')`);
  e(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const units = [`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`, `(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))`, `(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())`].map(e);
  const accuracy = e(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-05),${units[0]},'distance_accuracy_value','')`);
  const context = e(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT(${list([accuracy])}) GLOBAL_UNIT_ASSIGNED_CONTEXT(${list(units)}) REPRESENTATION_CONTEXT('',''))`);
  const product = (name, kind, items) => {
    const made = e(`PRODUCT('${name}','${name}','',${list([e(`PRODUCT_CONTEXT('',${app},'mechanical')`)])})`);
    const definition = e(`PRODUCT_DEFINITION('design','',${e(`PRODUCT_DEFINITION_FORMATION('','',${made})`)},${e(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`)})`);
    const shape = e(`${kind}('${name}',${list(items)},${context})`);
    e(`SHAPE_DEFINITION_REPRESENTATION(${e(`PRODUCT_DEFINITION_SHAPE('','',${definition})`)},${shape})`);
    return { definition, shape };
  };
  const part = (name, faces, rgb) => {
    const body = solid(name, faces);
    const paint = e(`FILL_AREA_STYLE_COLOUR('',${e(`COLOUR_RGB('',${rgb.join(',')})`)})`);
    const side = e(`SURFACE_SIDE_STYLE('',${list([e(`SURFACE_STYLE_FILL_AREA(${e(`FILL_AREA_STYLE('',${list([paint])})`)})`)])})`);
    const styled = e(`STYLED_ITEM('',${list([e(`PRESENTATION_STYLE_ASSIGNMENT(${list([e(`SURFACE_STYLE_USAGE(.BOTH.,${side})`)])})`)])},${body})`);
    e(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',${list([styled])},${context})`);
    const own = frame([0, 0, 0]);
    return { ...product(name, 'ADVANCED_BREP_SHAPE_REPRESENTATION', [own, body]), own };
  };

  const base = part('Plate', plate(60, 30, 8, [[[15, 15], 6], [[45, 15], 6]]), [0.18, 0.44, 0.87]);
  const peg = part('Pin', pin(6, 20), [0.95, 0.55, 0.15]);
  const uses = [[base, 'Plate', [0, 0, 0]], [peg, 'Pin 1', [15, 15, 0]], [peg, 'Pin 2', [45, 15, 0]]].map(([of, name, at]) => ({ of, name, at: frame(at) }));
  const whole = product('Fixture', 'SHAPE_REPRESENTATION', [frame([0, 0, 0]), ...uses.map((use) => use.at)]);
  uses.forEach(({ of, name, at }, i) => {
    const use = e(`NEXT_ASSEMBLY_USAGE_OCCURRENCE('${i + 1}','${name}','',${whole.definition},${of.definition},$)`);
    const move = e(`ITEM_DEFINED_TRANSFORMATION('','',${of.own},${at})`);
    const relation = e(`(REPRESENTATION_RELATIONSHIP('','',${of.shape},${whole.shape}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(${move}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
    e(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(${relation},${e(`PRODUCT_DEFINITION_SHAPE('','',${use})`)})`);
  });
  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('Generated for Voidable UI, MIT'),'2;1');
FILE_NAME('fixture.step','2026-01-01T00:00:00',(''),(''),'','','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));
ENDSEC;
DATA;
${lines.map((text, i) => `#${i + 1}=${text};`).join('\n')}
ENDSEC;
END-ISO-10303-21;
`;
})();
writeFileSync(join(out, 'fixture.step'), step);

// ── The plate and its pins again, as triangles: in metres, Y up, the pins one shape in two places (GLB) ──
const fixture = (() => {
  const file = new GlbWriter();
  const turn = Array.from({ length: 49 }, (_, i) => (i / 48) * 2 * Math.PI);
  /** Corners in millimetres with Z up, each with its normal. */
  const surface = () => {
    const [positions, normals, indices] = [[], [], []];
    const corner = ([x, y, z], [nx, ny, nz]) => {
      normals.push(nx, nz, -ny);
      return positions.push(x / 1000, z / 1000, -y / 1000) / 3 - 1;
    };
    return {
      /** Quads between two rows of points, seen from the side where `low` runs to the right. */
      band(low, high, normal) {
        const rows = [low, high].map((row) => row.map((p, i) => corner(p, normal(i))));
        for (let i = 0; i + 1 < low.length; i++) {
          const [a, b, c, d] = [rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]];
          indices.push(a, b, c, a, c, d);
        }
      },
      mesh(name, colour) {
        const flat = new Float32Array(positions);
        const range = (pick) => [0, 1, 2].map((axis) => pick(...flat.filter((_, i) => i % 3 === axis)));
        const { json } = file;
        (json.materials ??= []).push({ name, pbrMetallicRoughness: { baseColorFactor: [...colour, 1], metallicFactor: 0 } });
        const attributes = { POSITION: file.accessor(flat, 'VEC3', { min: range(Math.min), max: range(Math.max) }), NORMAL: file.accessor(new Float32Array(normals), 'VEC3') };
        return (json.meshes ??= []).push({ name, primitives: [{ attributes, indices: file.accessor(new Uint16Array(indices), 'SCALAR'), material: json.materials.length - 1 }] }) - 1;
      },
    };
  };
  const [r, h] = [6, 8];
  const ring = (radius, [x, y], z) => turn.map((a) => [x + radius * Math.cos(a), y + radius * Math.sin(a), z]);
  const [up, down] = [() => [0, 0, 1], () => [0, 0, -1]];

  const plate = surface();
  for (const at of [[15, 15], [45, 15]]) {
    // From the bore to the square around it.
    const square = (z) => turn.map((a) => { const k = 15 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); return [at[0] + k * Math.cos(a), at[1] + k * Math.sin(a), z]; });
    plate.band(square(h), ring(r, at, h), up);
    plate.band(ring(r, at, 0), square(0), down);
    plate.band(ring(r, at, h), ring(r, at, 0), (i) => [-Math.cos(turn[i]), -Math.sin(turn[i]), 0]);
  }
  const corners = [[0, 0], [60, 0], [60, 30], [0, 30], [0, 0]];
  [[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]].forEach((normal, i) => {
    const side = (z) => [corners[i], corners[i + 1]].map(([x, y]) => [x, y, z]);
    plate.band(side(0), side(h), () => normal);
  });
  const pin = surface();
  const middle = (z) => turn.map(() => [0, 0, z]);
  pin.band(ring(r, [0, 0], 0), ring(r, [0, 0], 20), (i) => [Math.cos(turn[i]), Math.sin(turn[i]), 0]);
  pin.band(ring(r, [0, 0], 20), middle(20), up);
  pin.band(middle(0), ring(r, [0, 0], 0), down);

  const [base, peg] = [plate.mesh('Plate', [0.027, 0.162, 0.73]), pin.mesh('Pin', [0.89, 0.263, 0.019])];
  Object.assign(file.json, {
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Fixture', children: [1, 2, 3] }, { name: 'Plate', mesh: base }, { name: 'Pin 1', mesh: peg, translation: [0.015, 0, -0.015] }, { name: 'Pin 2', mesh: peg, translation: [0.045, 0, -0.015] }],
  });
  return file.glb();
})();
writeFileSync(join(out, 'fixture.glb'), Buffer.from(fixture));

// ── A box with a lid in a second colour, as a slicer writes it: walls with arcs, a sparse filling, two tools (G-code) ──
const print = (() => {
  const [wide, deep, corner, layers, high, line] = [40, 30, 6, 40, 0.25, 0.45];
  const [cx, cy] = [60, 60];
  const f = (v) => String(Math.round(v * 1000) / 1000);
  const fed = (length) => (length * line * high) / (Math.PI * 0.875 ** 2);
  const out = ['; generated for Voidable UI, MIT', '; layer_height = 0.25', 'G21', 'G90', 'M83', 'G28', 'T0', 'G1 X10 Y5 Z0.3 F6000', 'G1 X60 E6 F1200 ; primes the nozzle, not part of the box'];
  let at = [60, 5];
  const travel = (x, y) => { out.push(`G0 X${f(x)} Y${f(y)}`); at = [x, y]; };
  const lay = (x, y) => { out.push(`G1 X${f(x)} Y${f(y)} E${fed(Math.hypot(x - at[0], y - at[1])).toFixed(4)}`); at = [x, y]; };
  /** Once around, `inset` from the outline, counter-clockwise from the bottom left. */
  const wall = (inset) => {
    const r = corner - inset;
    const [x0, x1, y0, y1] = [cx - wide / 2 + inset, cx + wide / 2 - inset, cy - deep / 2 + inset, cy + deep / 2 - inset];
    const turn = (x, y, i, j) => { out.push(`G3 X${f(x)} Y${f(y)} I${f(i)} J${f(j)} E${fed((Math.PI / 2) * r).toFixed(4)}`); at = [x, y]; };
    travel(x0 + r, y0);
    lay(x1 - r, y0); turn(x1, y0 + r, 0, r);
    lay(x1, y1 - r); turn(x1 - r, y1, -r, 0);
    lay(x0 + r, y1); turn(x0, y1 - r, 0, -r);
    lay(x0, y0 + r); turn(x0 + r, y0, r, 0);
  };
  /** Lines `step` apart inside the walls, along X or along Y. */
  const fill = (step, along) => {
    const inset = line * 1.8;
    const r = corner - inset;
    const [long, short] = (along ? [wide, deep] : [deep, wide]).map((v) => v / 2 - inset);
    const count = Math.floor((2 * short) / step);
    for (let n = 0; n <= count; n++) {
      const v = -short + n * ((2 * short) / count);
      const over = Math.max(0, Math.abs(v) - (short - r));
      const end = (long - r + Math.sqrt(Math.max(0, r * r - over * over))) * (n % 2 ? -1 : 1);
      const point = (u) => (along ? [cx + u, cy + v] : [cx + v, cy + u]);
      travel(...point(-end));
      lay(...point(end));
    }
  };
  for (let n = 1; n <= layers; n++) {
    out.push(';LAYER_CHANGE', `;Z:${f(n * high)}`);
    if (n === layers - 5) out.push('T1');
    out.push(`G0 Z${f(n * high)}`, ';TYPE:External perimeter');
    wall(line / 2);
    out.push(';TYPE:Perimeter');
    wall(line * 1.5);
    const closed = n <= 2 || n > layers - 2;
    out.push(closed ? ';TYPE:Solid infill' : ';TYPE:Internal infill');
    fill(closed ? line : 6, n % 2 === 0);
  }
  return [...out, 'G91', 'G1 Z10 E-1', 'G90', 'M104 S0', ''].join('\n');
})();
writeFileSync(join(out, 'box.gcode'), print);
