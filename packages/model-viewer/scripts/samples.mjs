// SPDX-License-Identifier: MIT
//
// Writes the sample parts the docs, the stories and the tests show (docs/public/media/models). They are
// generated here so that they are ours to publish. Run with `pnpm samples` after changing this file.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'three/addons/libs/fflate.module.js';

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
