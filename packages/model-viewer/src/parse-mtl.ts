// SPDX-License-Identifier: MIT
//
// The colours of an OBJ's MTL. Only `Kd` and `d` are used: no texture is fetched.
import { Color, SRGBColorSpace } from 'three';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { changed, type Triple, type VoidModelMeshData } from './mesh.js';

export function applyMtl(data: VoidModelMeshData, text: string): void {
  const infos = new MTLLoader().parse(text, '').materialsInfo as Record<string, { kd?: number[]; d?: string | number } | undefined>;
  for (const mesh of data.meshes) {
    const info = mesh.material !== undefined && Object.hasOwn(infos, mesh.material) ? infos[mesh.material] : undefined;
    if (!info) continue;
    if (info.kd?.length === 3 && info.kd.every(Number.isFinite)) {
      const [r, g, b] = info.kd as Triple;
      mesh.color = new Color().setRGB(r, g, b, SRGBColorSpace).toArray() as Triple;
    }
    const opacity = Number(info.d ?? 1);
    if (!(opacity > 0 && opacity < 1)) continue;
    mesh.opacity = opacity;
    // See-through parts are not drawn with the others.
    changed(data);
  }
}
