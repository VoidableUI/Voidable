import { describe, expect, it } from 'vitest';
import { unitScale } from '../src/format.js';
import { VoidModelViewer, type VoidModelMeshData } from '../src/index.js';
import { findFormat } from '../src/registry.js';
import { asciiStl, binaryStl, text, threeMf } from './files.js';

const nothing = new ArrayBuffer(0);
const unsupported = expect.objectContaining({ code: 'UNSUPPORTED_FORMAT' });
const named = (name: string | null) => findFormat(name, null, nothing).name;
const ofFile = (name: string | null) => findFormat(null, name, nothing).name;
const ofContent = (buffer: ArrayBuffer) => findFormat(null, null, buffer).name;

describe('the format of a model', () => {
  it('is what the attribute names, whatever the file is called', () => {
    expect(['stl', ' 3MF ', 'obj', 'step'].map(named)).toEqual(['stl', '3mf', 'obj', 'step']);
    expect(findFormat('obj', 'part.stl', binaryStl(1)).name).toBe('obj');
    for (const name of ['iges', 'gltf', 'constructor']) expect(() => findFormat(name, 'part.stl', binaryStl(1)), name).toThrow(unsupported);
  });

  it('is what the file extension says, whatever the query', () => {
    expect(ofFile('/parts/Bracket.STL?v=2#top')).toBe('stl');
    expect(ofFile('a.b/bracket.3mf')).toBe('3mf');
    for (const name of ['blob:https://example.test/6f1', '/download?file=a.stl', 'part.constructor', 'part', null]) expect(() => ofFile(name), String(name)).toThrow(unsupported);
  });

  it('is what the content shows', () => {
    expect(ofContent(binaryStl(3))).toBe('stl');
    expect(ofContent(asciiStl)).toBe('stl');
    expect(ofContent(threeMf('millimeter'))).toBe('3mf');
    expect(ofContent(text('# made by hand\nmtllib a.mtl\nv 0 0 0\n'))).toBe('obj');
    for (const other of ['', '<!doctype html><title>Not found</title>', 'a solid block of text']) expect(() => ofContent(text(other)), other).toThrow(unsupported);
  });

  it('is STEP by either extension and by the first line', () => {
    expect(['part.step', 'part.STP'].map(ofFile)).toEqual(['step', 'step']);
    expect(ofContent(text('ISO-10303-21;\nHEADER;\nENDSEC;'))).toBe('step');
  });

  it('is STL when the length fits, even if the header holds the words of another format', () => {
    for (const header of ['solid made by a CAD program', 'PK', 'v 1 2 3']) expect(ofContent(binaryStl(2, header)), header).toBe('stl');
  });

  it('can be an application\'s own, registered any number of times, before the built-in ones', () => {
    const data: VoidModelMeshData = { meshes: [] };
    const sniff = (buffer: ArrayBuffer) => new TextDecoder().decode(buffer.slice(0, 4)) === 'PK!!';
    for (let i = 0; i < 2; i++) VoidModelViewer.registerFormat({ name: 'Parts', extensions: ['.PRT', 'parts'], sniff, load: () => data });
    expect([named('parts'), ofFile('/a.prt?x'), ofFile('a.parts'), ofContent(text('PK!!'))].map((n) => n.toLowerCase())).toEqual(Array(4).fill('parts'));
    expect(ofContent(threeMf('millimeter'))).toBe('3mf');

    VoidModelViewer.registerFormat({ name: 'parts', extensions: ['p2'], load: () => data });
    expect(ofFile('a.p2')).toBe('parts');
    expect(() => ofFile('a.prt')).toThrow(unsupported);
    expect(() => VoidModelViewer.registerFormat({ name: ' ', extensions: [], load: () => data })).toThrow(TypeError);
  });

  it('has a unit in millimetres', () => {
    expect(['um', 'mm', 'cm', 'm', 'in', 'ft', 'ell', 'toString', null].map(unitScale)).toEqual([0.001, 1, 10, 1000, 25.4, 304.8, 1, 1, 1]);
  });
});
