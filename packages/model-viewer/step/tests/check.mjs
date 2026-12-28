// SPDX-License-Identifier: MIT
//
// Tests of the built STEP reader. `mise run model-viewer:step` runs them after the build, with `node --test`: the name
// keeps them out of the package's own tests, which run where no reader is built.
// `fixture.step`, a sample of the docs, is made by `scripts/samples.mjs`: a plate with two bores and a pin in each. `construction.step`
// has a pin, and a construction solid that no product uses and that cannot be read whole. The other file is a public
// domain part of NIST's MBE PMI Validation and Conformance Testing Project, as a CAD system exports it.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';

const FIXTURE = '../../../../docs/public/media/models/fixture.step';
const read = (path) => readFileSync(new URL(path, import.meta.url));
const module = new WebAssembly.Module(gunzipSync(read('../step.wasm.gz')));
const fixture = read(FIXTURE).toString('latin1');

/** What the reader answers: its JSON head, with the arrays of each mesh. See `step/src/lib.rs`. `skipped`: a solid to leave out, as after a trap. */
function parse(text, skipped) {
  const file = Buffer.from(text, 'latin1');
  const { memory, alloc, careful, skip, read: run, answer } = new WebAssembly.Instance(module, {}).exports;
  const start = alloc(file.length) >>> 0;
  new Uint8Array(memory.buffer, start, file.length).set(file);
  if (skipped) {
    careful();
    skip(skipped);
  }
  run();
  let at = answer() >>> 0;
  const length = new DataView(memory.buffer).getUint32(at, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(memory.buffer, at + 4, length)));
  at += 4 + length;
  const next = (Type, count) => new Type(memory.buffer.slice(at, (at += 4 * count)));
  for (const mesh of head.meshes ?? []) {
    mesh.positions = next(Float32Array, mesh.positions);
    mesh.normals = next(Float32Array, mesh.normals);
    mesh.indices = next(Uint32Array, mesh.indices);
  }
  return head;
}

/** The volume the triangles enclose: right only when they are closed and face outwards. */
const volume = ({ positions: p, indices }) => {
  let sum = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    sum += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return sum / 6;
};

const size = (meshes) => [0, 1, 2].map((axis) => {
  let [min, max] = [Infinity, -Infinity];
  for (const { positions } of meshes) for (let i = axis; i < positions.length; i += 3) [min, max] = [Math.min(min, positions[i]), Math.max(max, positions[i])];
  return Math.round((max - min) * 10) / 10;
});

const near = (actual, expected) => assert.ok(Math.abs(actual / expected - 1) < 0.005, `${actual} is not within 0.5 % of ${expected}`);

test('needs nothing from the page', () => {
  assert.deepEqual(WebAssembly.Module.imports(module), []);
});

test('places the parts of an assembly, with their names and colours', () => {
  const { meshes, notes } = parse(fixture);
  assert.deepEqual(notes, []);
  assert.deepEqual(meshes.map((m) => m.name).sort(), ['Pin', 'Pin', 'Plate']);
  assert.equal(new Set(meshes.map((m) => m.color)).size, 2);
  assert.deepEqual(size(meshes), [60, 30, 20]);
  near(meshes.reduce((sum, m) => sum + volume(m), 0), 17114.336);
});

test('reads a turned part as a CAD system exports it', () => {
  const { meshes } = parse(read('nist_ftc_11_asme1_rb.stp').toString('latin1'));
  assert.deepEqual(meshes.map((m) => m.name), ['nist_ftc_11_asme1']);
  assert.deepEqual(size(meshes), [63, 63, 3]);
  near(volume(meshes[0]), 5128.27);
});

test('is in the unit the file names', () => {
  assert.deepEqual(size(parse(fixture.replaceAll('.MILLI.', '.CENTI.')).meshes), [600, 300, 200]);
});

test('leaves out a face it cannot read, not the solid, and says so', () => {
  // One side of the plate, on a surface the file does not hold.
  const [face] = fixture.match(/ADVANCED_FACE\('',\([^)]*\),#\d+/);
  const { meshes, notes } = parse(fixture.replace(face, face.replace(/#\d+$/, '#99999')));
  const triangles = (of) => of.find((m) => m.name === 'Plate').indices.length / 3;
  assert.equal(triangles(meshes), triangles(parse(fixture).meshes) - 2);
  assert.match(notes.join('\n'), /is shown with 7 of its 8 faces/);
});

test('says nothing about a construction solid it does not draw', () => {
  const file = read('construction.step').toString('latin1');
  const [pin, construction] = ['Pin', 'Construction'].map((name) => Number(file.match(new RegExp(`#(\\d+)=MANIFOLD_SOLID_BREP\\('${name}'`))[1]));
  // Read whole or not, and left out after a trap.
  for (const { meshes, notes } of [parse(file), parse(file, construction)]) {
    assert.deepEqual(notes, []);
    assert.deepEqual(meshes.map((m) => m.name), ['Pin']);
    near(volume(meshes[0]), Math.PI * 6 ** 2 * 20);
  }
  // The same solids, both in the product: what is missing of either is missing from the view.
  const visible = file.replace(new RegExp(`(ADVANCED_BREP_SHAPE_REPRESENTATION\\(.*#${pin})\\)`), `$1,#${construction})`);
  assert.notEqual(visible, file);
  assert.match(parse(visible).notes.join('\n'), new RegExp(`^#${construction} is shown with 2 of its 3 faces`));
  assert.deepEqual(parse(visible, construction).notes, [`#${construction} is left out: it cannot be read`]);
  // A solid that no product uses is drawn, and noted, when there is no other.
  const alone = file.replace(/^#\d+=SHAPE_DEFINITION_REPRESENTATION.*\n/m, '');
  assert.notEqual(alone, file);
  const { meshes, notes } = parse(alone);
  assert.equal(meshes.length, 2);
  assert.match(notes.join('\n'), /is shown with 2 of its 3 faces/);
});

test('answers with an error when the file is broken', () => {
  assert.equal(typeof parse('ISO-10303-21;\nHEADER;\nnonsense').error, 'string');
});

// Not a limit: machines differ. It is there to compare builds made on the same kind of machine.
test('how long it takes', (t) => {
  for (const file of [FIXTURE, 'nist_ftc_11_asme1_rb.stp']) {
    const text = read(file).toString('latin1');
    const times = Array.from({ length: 5 }, () => { const start = performance.now(); parse(text); return performance.now() - start; });
    t.diagnostic(`${file}: ${Math.min(...times).toFixed(0)} ms at best of ${times.length}`);
  }
});

test('comes with the licences of what is in it, and with matching checksums', () => {
  const notices = read('../THIRD-PARTY.txt').toString();
  assert.ok(notices.includes(JSON.parse(read('../pins.json')).solidcore.commit));
  assert.match(notices, /Apache License/);
  assert.doesNotMatch(notices, /GNU (LESSER )?GENERAL PUBLIC/i);
  const sums = read('../checksums.txt').toString().trim().split('\n').map((line) => line.split('  '));
  assert.deepEqual(sums.map(([, file]) => file), ['step.wasm.gz', 'THIRD-PARTY.txt']);
  for (const [sum, file] of sums) assert.equal(createHash('sha256').update(read(`../${file}`)).digest('hex'), sum, file);
});
