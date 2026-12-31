// SPDX-License-Identifier: MIT
//
// 3MF. The loader reads XML with DOMParser, which workers do not have, so this always runs in the page.
import { Color, type Mesh, type MeshPhongMaterial, type Object3D } from 'three';
import { Unzip, UnzipInflate } from 'three/addons/libs/fflate.module.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import type { VoidModelUnit } from './format.js';
import { limitParts, type Triple, type VoidModelMesh, type VoidModelMeshData } from './mesh.js';

const UNITS: Record<string, VoidModelUnit> = { micron: 'um', millimeter: 'mm', centimeter: 'cm', inch: 'in', foot: 'ft', meter: 'm' };

/** The tags that decide how many parts there are, and the one that names the unit. */
const TAG = /<(?:\w+:)?(?:(object|component|item)\b[^<>]*?\s(?:object)?id\s*=\s*["']([^"']*)["']|model\b[^>]*>)/g;

/**
 * Looks through the file before the loader does: for the unit, which that reads and leaves out of what it returns, and
 * for the number of parts. Assemblies of assemblies can name millions of them in a few lines, and the loader makes them all.
 */
export function look3mf(buffer: ArrayBuffer): { unit: VoidModelUnit; parts: number } {
  const bytes = new Uint8Array(buffer);
  let unit: string | undefined;
  /** What each object is made of, by its id: nothing but itself, or others. */
  const objects = new Map<string, string[]>();
  const items: string[] = [];
  const unzip = new Unzip((file) => {
    if (!/^\/?3D\/.*\.model$/i.test(file.name)) return;
    const main = /^\/?3D\/[^/]+$/.test(file.name);
    const decoder = new TextDecoder();
    let text = '';
    let inside: string[] = [];
    file.ondata = (error, chunk, last) => {
      if (error) return;
      text += decoder.decode(chunk, { stream: !last });
      // A tag at the end may go on in the next piece.
      const end = last ? text.length : text.lastIndexOf('<');
      if (end < 0) return;
      for (const [tag, kind, id] of text.slice(0, end).matchAll(TAG)) {
        if (kind === 'object') objects.set(id!, (inside = []));
        else if (kind === 'component') inside.push(id!);
        else if (kind === 'item') items.push(id!);
        else if (main) unit ??= /\bunit\s*=\s*["'](\w+)["']/.exec(tag)?.[1] ?? 'millimeter';
      }
      text = text.slice(end);
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  const step = 1 << 16;
  for (let at = 0; at < bytes.length; at += step) unzip.push(bytes.subarray(at, at + step), at + step >= bytes.length);

  const counts = new Map<string, number>();
  const count = (id: string): number => {
    let parts = counts.get(id);
    if (parts === undefined) {
      // One that is inside itself ends here.
      counts.set(id, 0);
      const made = objects.get(id) ?? [];
      counts.set(id, (parts = made.length ? made.reduce((sum, each) => sum + count(each), 0) : 1));
    }
    return parts;
  };
  // The loader makes every object once, and again for each place it is in.
  const parts = [...objects.keys(), ...items].reduce((sum, id) => sum + count(id), 0);
  return { unit: UNITS[unit ?? 'millimeter'] ?? 'mm', parts };
}

/** The name of an object, or of the assembly it is in. */
const nameOf = (object: Object3D | null): string | undefined => (object ? object.name || nameOf(object.parent) : undefined);

/** Objects at the places the build items put them, with their colours. Textures are not drawn. */
export function parse3mf(buffer: ArrayBuffer): VoidModelMeshData {
  const { unit, parts } = look3mf(buffer);
  limitParts(parts);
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
  return { meshes, units: unit };
}
