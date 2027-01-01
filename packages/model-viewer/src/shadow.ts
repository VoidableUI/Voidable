// SPDX-License-Identifier: MIT
//
// The soft shadow under the part. It is made once for a model and its place, in small textures that the floor then
// reads: turning the part costs one look into a texture.
import {
  DoubleSide,
  Mesh,
  NearestFilter,
  NoBlending,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type BufferGeometry,
  type Camera,
  type Matrix4,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { sphereOf, type Placement } from './mesh.js';

/** Pixels along each side of the textures, whatever the shape of the part. */
const SIZE = 256;
/** How far the two blurs spread, in radii of the part: the dark line where it touches, and the wide soft one. */
const SPREAD = [0.025, 0.16] as const;
/** From what height on, in radii of the part, nothing of it is left in each. */
const REACH = [0.12, 0.9] as const;
/** Half the width of the blur, in spreads: what is beyond it is too faint to be seen. */
const TAIL = 2.6;

const unlit = { blending: NoBlending, depthTest: false, depthWrite: false } as const;
const across = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
  }`;

/** `partHead` is the code that looks up a part in the texture `parts`, whose first texel ends in its opacity. */
export class FloorShadow {
  /** Where the floor finds the shadow: the line of contact in red, the wide one in green. */
  readonly shade = { value: null as Texture | null };
  /** The sides of what the textures show, in millimetres. Their middle is that of the part. */
  readonly size = new Vector2(1, 1);

  private _targets: WebGLRenderTarget[] = [];
  /** What is out of date: 2 is all of it, 1 what follows from the cut, 0 nothing. */
  private _due: 0 | 1 | 2 = 2;
  private _place = '';
  private _cut: number | null = null;

  /**
   * The part from below: how high its lowest surface is over each point of the floor, as a share of its height in two
   * bytes, and the opacity of that surface. What is solid wins over what is see-through, however high.
   */
  private readonly _heights: ShaderMaterial;
  /** Of that, what is below the cut, darker the lower it is. */
  private readonly _mask = new ShaderMaterial({
    ...unlit,
    uniforms: { heights: { value: null as Texture | null }, tall: { value: 1 }, cut: { value: 0 }, reach: { value: new Vector2() } },
    vertexShader: across,
    fragmentShader: `
      uniform sampler2D heights;
      uniform float tall;
      uniform float cut;
      uniform vec2 reach;
      varying vec2 vUv;
      void main() {
        vec4 seen = texture2D(heights, vUv);
        float height = (seen.r + seen.g / 255.0) * tall;
        vec2 dark = (1.0 - smoothstep(vec2(0.0), reach, vec2(height))) * seen.a * (height < cut ? 1.0 : 0.0);
        gl_FragColor = vec4(dark, 0.0, 1.0);
      }`,
  });
  private readonly _blur = new ShaderMaterial({
    ...unlit,
    uniforms: { from: { value: null as Texture | null }, near: { value: new Vector2() }, far: { value: new Vector2() } },
    vertexShader: across,
    fragmentShader: `
      uniform sampler2D from;
      uniform vec2 near;
      uniform vec2 far;
      varying vec2 vUv;
      void main() {
        vec3 sum = vec3(0.0);
        for (int i = -16; i <= 16; i++) {
          float at = float(i) * ${(TAIL / 16).toFixed(5)};
          sum += exp(-0.5 * at * at) * vec3(texture2D(from, vUv + near * at).r, texture2D(from, vUv + far * at).g, 1.0);
        }
        gl_FragColor = vec4(sum.xy / sum.z, 0.0, 1.0);
      }`,
  });
  private readonly _sheet: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly _page = new Scene();

  constructor(partHead: string, parts: { value: unknown }, square: BufferGeometry) {
    this._heights = new ShaderMaterial({
      blending: NoBlending,
      side: DoubleSide,
      uniforms: { parts, middle: { value: new Vector3() }, size: { value: this.size }, tall: { value: 1 } },
      vertexShader: `
        ${partHead}
        uniform vec3 middle;
        uniform vec2 size;
        uniform float tall;
        varying float vHeight;
        varying float vOpacity;
        void main() {
          vec3 at = (modelMatrix * vec4(position, 1.0)).xyz - middle;
          vHeight = at.z / tall;
          vOpacity = partTexel(0).a;
          gl_Position = vec4(at.xy / size * 2.0, vHeight * 0.9 - (vOpacity < 1.0 ? 0.0 : 0.95), 1.0);
        }`,
      fragmentShader: `
        varying float vHeight;
        varying float vOpacity;
        void main() {
          float bytes = clamp(vHeight, 0.0, 1.0) * 255.0;
          gl_FragColor = vec4(floor(bytes) / 255.0, fract(bytes), 0.0, vOpacity);
        }`,
    });
    this._sheet = new Mesh(square, this._mask);
    this._sheet.frustumCulled = false;
    this._page.add(this._sheet);
  }

  /** The textures hold nothing of use any more: another model, or a context that came back empty. */
  renew(): void {
    this._due = 2;
  }

  place(placement: Placement): void {
    const { scale, up, min, max } = placement;
    const key = [scale, up, ...min, ...max].join();
    if (key === this._place) return;
    this._place = key;
    this._due = 2;
    const { center, radius } = sphereOf(placement);
    const tall = max[2] - min[2] || 1;
    // Room for all of the blur, so that it ends before the texture does.
    const room = 2 * (TAIL + 0.4) * SPREAD[1] * radius;
    this.size.set(max[0] - min[0] + room, max[1] - min[1] + room);
    this._heights.uniforms['middle']!.value.set(center[0], center[1], min[2]);
    this._heights.uniforms['tall']!.value = this._mask.uniforms['tall']!.value = tall;
    this._mask.uniforms['reach']!.value.set(REACH[0] * radius, REACH[1] * radius);
    this._blur.userData['radius'] = radius;
  }

  /** How much of the part is there, in millimetres from its lowest point; null for all of it. */
  cut(height: number | null): void {
    if (height === this._cut) return;
    this._cut = height;
    // The lowest surface is the same with and without a cut: the triangles are not needed again.
    this._due ||= 1;
  }

  /** Brings the textures up to date, if they are not. */
  make(renderer: WebGLRenderer, camera: Camera, geometries: readonly BufferGeometry[], matrix: Matrix4): void {
    if (!this._due) return;
    if (!this._targets.length) {
      this._targets = [true, false, false].map((depthBuffer) => new WebGLRenderTarget(SIZE, SIZE, { depthBuffer, ...(depthBuffer ? { minFilter: NearestFilter, magFilter: NearestFilter } : {}) }));
    }
    const [heights, one, two] = this._targets as [WebGLRenderTarget, WebGLRenderTarget, WebGLRenderTarget];
    if (this._due === 2) {
      const scene = new Scene();
      scene.matrixAutoUpdate = false;
      scene.matrix.copy(matrix);
      for (const geometry of geometries) {
        const mesh = new Mesh(geometry, this._heights);
        mesh.frustumCulled = false;
        scene.add(mesh);
      }
      renderer.setRenderTarget(heights);
      renderer.render(scene, camera);
    }
    const draw = (material: ShaderMaterial, to: WebGLRenderTarget): void => {
      this._sheet.material = material;
      renderer.setRenderTarget(to);
      renderer.render(this._page, camera);
    };
    this._mask.uniforms['heights']!.value = heights.texture;
    this._mask.uniforms['cut']!.value = this._cut ?? 1e30;
    draw(this._mask, one);
    const { from, near, far } = this._blur.uniforms;
    const radius = this._blur.userData['radius'] as number;
    for (const [x, y, source, to] of [[1, 0, one, two], [0, 1, two, one]] as const) {
      from!.value = source.texture;
      [near!, far!].forEach(({ value }, i) => value.set(x, y).multiplyScalar(SPREAD[i]! * radius).divide(this.size));
      draw(this._blur, to);
    }
    renderer.setRenderTarget(null);
    this.shade.value = one.texture;
    this._due = 0;
  }

  /** Gives the textures back. The next `make` has new ones. */
  free(): void {
    for (const target of this._targets) target.dispose();
    this._targets = [];
    this.shade.value = null;
    this._due = 2;
  }

  dispose(): void {
    this.free();
    for (const material of [this._heights, this._mask, this._blur]) material.dispose();
  }
}
