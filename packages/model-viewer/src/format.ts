// SPDX-License-Identifier: MIT
//
// What the content of a file shows, units, and what can go wrong with a model.

/** The unit of a model. 3MF and STEP files name their own, GLB files are in metres, STL and OBJ files do not say. */
export type VoidModelUnit = 'um' | 'mm' | 'cm' | 'm' | 'in' | 'ft';

/** `void-error`'s `detail.code`. */
export type VoidModelErrorCode =
  | 'FETCH_FAILED'
  | 'UNSUPPORTED_FORMAT'
  | 'PARSE_FAILED'
  | 'EMPTY_MODEL'
  | 'TOO_LARGE'
  | 'WEBGL_UNAVAILABLE'
  | 'CONTEXT_LOST';

export class ModelError extends Error {
  constructor(
    readonly code: VoidModelErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ModelError';
  }
}

const UNITS: Record<VoidModelUnit, number> = { um: 0.001, mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };

/** Millimetres in one `unit`; anything else reads as millimetres. */
export const unitScale = (unit: string | null | undefined): number => (unit && Object.hasOwn(UNITS, unit) ? UNITS[unit as VoidModelUnit] : 1);

const STL_HEADER = 84;
const STL_FACET = 50;

/** Whether the length is exactly what a binary STL's facet count asks for. */
export function isBinaryStl(buffer: ArrayBuffer): boolean {
  return buffer.byteLength >= STL_HEADER && buffer.byteLength === STL_HEADER + STL_FACET * new DataView(buffer).getUint32(80, true);
}

const headOf = (buffer: ArrayBuffer): string => new TextDecoder('latin1').decode(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 4096)));

/** Whether the text of an STL starts here (after a byte order mark or blank lines). */
export const isAsciiStl = (buffer: ArrayBuffer): boolean => /^[^a-z]{0,16}solid/i.test(headOf(buffer));

/** Whether this is a zip archive, which a 3MF file is. */
export const isZip = (buffer: ArrayBuffer): boolean => headOf(buffer).startsWith('PK');

/** Whether this is binary glTF, which a GLB file is. */
export const isBinaryGltf = (buffer: ArrayBuffer): boolean => headOf(buffer).startsWith('glTF');

/** Whether this is glTF, binary or as JSON. */
export const isGltf = (buffer: ArrayBuffer): boolean => isBinaryGltf(buffer) || /^[^\w"]{0,16}\{[^]*"asset"\s*:\s*\{[^}]*"version"/.test(headOf(buffer));

/** Whether lines of the text are an OBJ's. */
export function isObj(buffer: ArrayBuffer): boolean {
  const head = headOf(buffer);
  return /^[ \t]*(v|vn|vt|f)[ \t]+-?[\d.]/m.test(head) || /^[ \t]*(mtllib|usemtl)[ \t]+\S/m.test(head);
}

/** Whether the text starts as G-code does: with a slicer's comment, or with commands. */
export const isGcode = (buffer: ArrayBuffer): boolean => {
  const head = headOf(buffer);
  return /^;[ \t]*(generated (by|with)|FLAVOR:|HEADER_BLOCK_START|THUMBNAIL)/im.test(head) || /^[ \t]*(N\d+[ \t]*)?(G([0-4]|2[01]|28|9[0-2])|M(82|83|10[4-9]|140|190))(?=[\s;(*]|[XYZEFS][-\d.]|$)/im.test(head);
};

/** Whether this is an ISO 10303-21 exchange file, which a STEP file is. */
export const isStep = (buffer: ArrayBuffer): boolean => /^[^a-z]{0,16}ISO-10303-21\s*;/i.test(headOf(buffer));
