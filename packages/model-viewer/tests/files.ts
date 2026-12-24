import { strToU8, zipSync } from 'three/addons/libs/fflate.module.js';

const bufferOf = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;
export const text = (value: string): ArrayBuffer => bufferOf(new TextEncoder().encode(value));

/** A binary STL of `count` facets, each a right triangle of 1 x 1 at its own height. */
export function binaryStl(count: number, header = ''): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(84 + 50 * count));
  [...header].forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
  view.setUint32(80, count, true);
  for (let i = 0; i < count; i++) {
    [0, 0, 0, 0, 0, i, 1, 0, i, 0, 1, i].forEach((v, j) => view.setFloat32(84 + 50 * i + 4 * j, v, true));
  }
  return view.buffer;
}

export const asciiStl = text(`solid t
facet normal 0 0 1
outer loop
vertex 0 0 0
vertex 2 0 0
vertex 0 3 4
endloop
endfacet
endsolid t
`);

const TETRA = '<vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/><vertex x="0" y="0" z="1"/></vertices><triangles><triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3"/><triangle v1="1" v2="2" v3="3"/><triangle v1="2" v2="0" v3="3"/></triangles>';

/** A red tetrahedron and a plain one ten units along X. */
export function threeMf(unit: string): ArrayBuffer {
  const model = `<?xml version="1.0"?><model unit="${unit}" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><basematerials id="1"><base name="Red" displaycolor="#FF0000"/></basematerials><object id="2" name="Tetra" type="model" pid="1" pindex="0"><mesh>${TETRA}</mesh></object><object id="3" type="model"><mesh>${TETRA}</mesh></object></resources><build><item objectid="2"/><item objectid="3" transform="1 0 0 0 1 0 0 0 1 10 0 0"/></build></model>`;
  const rels = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="r" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
  return bufferOf(zipSync({ '_rels/.rels': strToU8(rels), '3D/3dmodel.model': strToU8(model) }));
}
