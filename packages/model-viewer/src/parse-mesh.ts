// SPDX-License-Identifier: MIT
//
// STL and OBJ. Needs no DOM, so it runs in worker.ts as well as in the page.
import type { BufferGeometry, Material, Mesh } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ModelError, isAsciiStl, isBinaryStl } from './format.js';
import type { VoidModelMesh, VoidModelMeshData } from './mesh.js';

const floats = (geometry: BufferGeometry, name: string): Float32Array | undefined => geometry.getAttribute(name)?.array as Float32Array | undefined;

function parseStl(buffer: ArrayBuffer): VoidModelMeshData {
  // The loader takes anything that is not text for binary and allocates what the facet count asks for.
  if (!isBinaryStl(buffer) && !isAsciiStl(buffer)) throw new ModelError('PARSE_FAILED', 'The length of the file does not match the number of facets it declares.');
  const geometry = new STLLoader().parse(buffer);
  // The file's facet normals are often zero or wrong; without normals each facet is lit from its own corners.
  return { meshes: [{ positions: floats(geometry, 'position')!, colors: floats(geometry, 'color') }] };
}

function parseObj(buffer: ArrayBuffer): VoidModelMeshData {
  const meshes: VoidModelMesh[] = [];
  // Without its loose lines and points: the loader draws an object that has one as lines only, faces and all.
  const text = new TextDecoder().decode(buffer).replace(/^[ \t]*[lp][ \t].*$/gm, '');
  new OBJLoader().parse(text).traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const [positions, normals, colors] = ['position', 'normal', 'color'].map((name) => floats(mesh.geometry, name));
    const materials: Material[] = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = Array.isArray(mesh.material) ? mesh.geometry.groups : [{ start: 0, count: positions!.length / 3, materialIndex: 0 }];
    for (const { start, count, materialIndex } of groups) {
      const slice = (array: Float32Array | undefined) => array?.slice(start * 3, (start + count) * 3);
      meshes.push({ name: mesh.name || undefined, positions: slice(positions)!, normals: slice(normals), colors: slice(colors), material: materials[materialIndex ?? 0]?.name || undefined });
    }
  });
  return { meshes };
}

export const parseMesh = (format: 'stl' | 'obj', buffer: ArrayBuffer): VoidModelMeshData => (format === 'stl' ? parseStl(buffer) : parseObj(buffer));
