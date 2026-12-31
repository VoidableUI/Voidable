// SPDX-License-Identifier: MIT
//
// The file formats a view can read. STL, 3MF, OBJ, STEP, GLB and G-code are registered the same way as an application's own.
import { isAsciiStl, isBinaryStl, isGcode, isGltf, isObj, isZip, ModelError } from './format.js';
import type { VoidModelMeshData } from './mesh.js';
import { stepFormat } from './step.js';

/** A file format: how to recognise it and how to read it into triangles. */
export interface VoidModelFormat {
  /** What the `format` attribute and `void-load` call it. Registering a name again replaces the format. */
  name: string;
  /** File name extensions, without the dot. */
  extensions: readonly string[];
  /** Whether the content is in this format. Asked when neither the `format` attribute nor the extension decides. */
  sniff?(buffer: ArrayBuffer): boolean;
  /** Reads a file. The buffer is this function's to keep or transfer. A newer load aborts the signal. */
  load(buffer: ArrayBuffer, signal: AbortSignal): VoidModelMeshData | Promise<VoidModelMeshData>;
  /** Used instead of `load` when the `format` attribute or the extension decides: for formats that can read a large file in pieces. */
  loadBlob?(file: Blob, signal: AbortSignal): VoidModelMeshData | Promise<VoidModelMeshData>;
}

/** Recognised last to first: a binary STL's header can hold any text, that of another format included. */
const builtIn = (): VoidModelFormat[] => [
  {
    name: 'gcode',
    extensions: ['gcode', 'gco', 'g'],
    sniff: isGcode,
    load: async (buffer, signal) => (await import('./read-gcode.js')).readGcode(new Blob([buffer]), signal),
    loadBlob: async (file, signal) => (await import('./read-gcode.js')).readGcode(file, signal),
  },
  { name: 'obj', extensions: ['obj'], sniff: isObj, load: async (buffer, signal) => (await import('./parse.js')).readMesh('obj', buffer, signal) },
  { name: 'glb', extensions: ['glb', 'gltf'], sniff: isGltf, load: async (buffer, signal) => (await import('./read-glb.js')).readGlb(buffer, signal) },
  { name: '3mf', extensions: ['3mf'], sniff: isZip, load: async (buffer) => (await import('./parse-3mf.js')).parse3mf(buffer) },
  { name: 'stl', extensions: ['stl'], sniff: (buffer) => isBinaryStl(buffer) || isAsciiStl(buffer), load: async (buffer, signal) => (await import('./parse.js')).readMesh('stl', buffer, signal) },
  stepFormat(),
];

/** One registry for the document, also when two copies of this package are loaded. */
function registry(): Map<string, VoidModelFormat> {
  const key = Symbol.for('@voidable/model-viewer:formats');
  const g = globalThis as Record<PropertyKey, unknown>;
  return (g[key] ??= new Map(builtIn().map((format) => [format.name, format]))) as Map<string, VoidModelFormat>;
}

const tidy = (name: string): string => name.trim().toLowerCase();

export function registerFormat(format: VoidModelFormat): void {
  const name = tidy(String(format?.name ?? ''));
  if (!name || typeof format.load !== 'function') throw new TypeError('registerFormat needs a name and a load function.');
  const formats = registry();
  // Last again: the newest is asked first, so a format can be more particular than a built-in one.
  formats.delete(name);
  formats.set(name, format);
}

const extensionOf = (file: string | null): string | undefined => /\.([a-z0-9]+)$/i.exec((file ?? '').split(/[?#]/, 1)[0]!)?.[1]?.toLowerCase();

/** The format the attribute names, else the extension of the file name or URL (without its query). */
export function formatByName(named: string | null, file: string | null): VoidModelFormat | undefined {
  if (named?.trim()) return registry().get(tidy(named));
  const extension = extensionOf(file);
  return [...registry().values()].reverse().find((format) => extension && format.extensions?.some((e) => tidy(e).replace(/^\./, '') === extension));
}

/** The format the names say, else the one the content is in. */
export function findFormat(named: string | null, file: string | null, buffer: ArrayBuffer): VoidModelFormat {
  const refuse = (what: string): never => {
    throw new ModelError('UNSUPPORTED_FORMAT', `${what} Formats: ${[...registry().keys()].sort().join(', ')}.`);
  };
  const known = formatByName(named, file);
  if (known) return known;
  if (named?.trim()) refuse(`No format is called "${named}".`);
  const extension = extensionOf(file);
  return (
    [...registry().values()].reverse().find((format) => format.sniff?.(buffer)) ??
    refuse(extension ? `No format reads .${extension} files, and the content is in none of them.` : 'The content is in no known format.')
  );
}
