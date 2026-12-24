// SPDX-License-Identifier: MIT
//
// 3MF. The loader reads XML with DOMParser, which workers do not have, so this always runs in the page.
import { Color, type Mesh, type MeshPhongMaterial, type Object3D } from 'three';
import { Unzip, UnzipInflate } from 'three/addons/libs/fflate.module.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import type { VoidModelUnit } from './format.js';
import type { Triple, VoidModelMesh, VoidModelMeshData } from './mesh.js';

const UNITS: Record<string, VoidModelUnit> = { micron: 'um', millimeter: 'mm', centimeter: 'cm', inch: 'in', foot: 'ft', meter: 'm' };

/** The unit the model part names: the loader reads it and leaves it out of what it returns. */
export function unitOf3mf(buffer: ArrayBuffer): VoidModelUnit {
  const bytes = new Uint8Array(buffer);
  let unit: string | undefined;
  let text = '';
  const unzip = new Unzip((file) => {
    if (unit !== undefined || !/^\/?3D\/[^/]+\.model$/i.test(file.name)) return;
    file.ondata = (error, chunk) => {
      if (error || unit !== undefined) return;
      text += new TextDecoder().decode(chunk);
      const tag = /<(?:\w+:)?model\b[^>]*>/.exec(text)?.[0];
      if (tag) unit = /\bunit\s*=\s*["'](\w+)["']/.exec(tag)?.[1] ?? 'millimeter';
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  const step = 1 << 16;
  for (let at = 0; at < bytes.length && unit === undefined; at += step) unzip.push(bytes.subarray(at, at + step), at + step >= bytes.length);
  return UNITS[unit ?? 'millimeter'] ?? 'mm';
}

/** The name of an object, or of the assembly it is in. */
const nameOf = (object: Object3D | null): string | undefined => (object ? object.name || nameOf(object.parent) : undefined);

/** Objects at the places the build items put them, with their colours. Textures are not drawn. */
export function parse3mf(buffer: ArrayBuffer): VoidModelMeshData {
  const group = new ThreeMFLoader().parse(buffer);
  group.updateMatrixWorld(true);
  const meshes: VoidModelMesh[] = [];
  group.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    // Objects used by several build items share one geometry.
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    const material = mesh.material as MeshPhongMaterial;
    // Objects without a colour come out white, under the loader's name for its own material.
    const plain = material.name === ThreeMFLoader.DEFAULT_MATERIAL_NAME || !!material.map;
    const index = geometry.getIndex()?.array;
    // A mirrored part is inside out; both sides are drawn, so only the lighting would show it, and facets have none of their own.
    meshes.push({
      name: nameOf(mesh),
      positions: geometry.getAttribute('position').array as Float32Array,
      colors: material.vertexColors ? (geometry.getAttribute('color')?.array as Float32Array | undefined) : undefined,
      indices: index && (index instanceof Uint32Array ? index : new Uint32Array(index)),
      color: plain || material.vertexColors ? undefined : (new Color().copy(material.color).toArray() as Triple),
      opacity: material.opacity < 1 ? material.opacity : undefined,
    });
  });
  return { meshes, units: unitOf3mf(buffer) };
}
