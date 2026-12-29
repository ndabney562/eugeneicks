// Pack step for the Waiting Room art, after bake.py. Run:
//   node scripts/waiting-room/pack.mjs <work dir>
// Simplifies each baked model, quantizes it to 16 bytes a vertex, meshopt-compresses it and writes one file,
// public/assets/waiting-room/props.bin: u32 header length, JSON header, then the streams.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const work = process.argv[2];
const out = new URL('../../public/assets/waiting-room/props.bin', import.meta.url);
const TRIANGLES = {
  modern_arm_chair_01_legs: 1300,
  modern_arm_chair_01_pillow: 1500,
  metal_office_desk: 2400,
  korean_fire_extinguisher_01_body: 1900,
  medical_box: 700,
  potted_plant_02_leaves: 3900,
  potted_plant_02_pot: 1300,
  propane_tank: 1700,
  // Already light: sprayer.py makes these, with a baked atlas over them
  sprayer_hand: 6000,
  sprayer_body: 6000,
  sprayer_sleeve: 6000,
  sprayer_trigger: 6000,
  side_table_01: 500,
  wall_clock: 900,
};
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

const streams = [];
let offset = 0;
const push = (bytes) => {
  const at = [offset, bytes.length];
  streams.push(bytes);
  offset += bytes.length;
  return at;
};
const parts = [];
for (const file of readdirSync(work).filter((f) => f.includes('@')).sort()) {
  const [model, material] = file.replace('.f32', '').split('@');
  const raw = readFileSync(`${work}/${file}`);
  const src = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const seen = new Map();
  const rows = [];
  const index = new Uint32Array(src.length / 9);
  for (let i = 0; i < index.length; i++) {
    const r = Array.from(src.subarray(i * 9, i * 9 + 9), (v, k) => Math.round(v * (k < 3 ? 2e4 : k < 6 ? 60 : 8192)));
    const key = r.slice(0, 8).join();
    let id = seen.get(key);
    if (id === undefined) {
      id = rows.length;
      seen.set(key, id);
      rows.push(src.subarray(i * 9, i * 9 + 9));
    }
    index[i] = id;
  }
  const pos = new Float32Array(rows.flatMap((r) => [r[0], r[1], r[2]]));
  const attr = new Float32Array(rows.flatMap((r) => [r[3], r[4], r[5], r[6], r[7]]));
  const target = TRIANGLES[material] * 3;
  let [simple, error] = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attr, 5, [0.3, 0.3, 0.3, 0.6, 0.6], null, Math.min(target, index.length), 0.06);
  if (simple.length > target * 1.25) {
    [simple, error] = MeshoptSimplifier.simplify(index, pos, 3, target, 0.05, ['Permissive']);
  }
  simple = new Uint32Array(simple);
  const [remap, count] = MeshoptEncoder.reorderMesh(simple, true, true);
  const min = [Infinity, Infinity, Infinity, Infinity, Infinity];
  const max = min.map(() => -Infinity);
  const value = (r, k) => (k < 3 ? r[k] : r[k + 3]);
  rows.forEach((r, i) => {
    if (remap[i] === 0xffffffff) return;
    for (let k = 0; k < 5; k++) {
      min[k] = Math.min(min[k], value(r, k));
      max[k] = Math.max(max[k], value(r, k));
    }
  });
  const size = min.map((m, k) => Math.max(1e-6, max[k] - m));
  const a = new DataView(new ArrayBuffer(count * 8));
  const b = new DataView(new ArrayBuffer(count * 8));
  rows.forEach((r, i) => {
    const v = remap[i];
    if (v === 0xffffffff) return;
    // 12-bit positions and uvs are under half a millimetre here and compress far better than 16-bit
    const q = (k) => Math.round(((value(r, k) - min[k]) / size[k]) * 4095);
    for (let k = 0; k < 3; k++) a.setUint16(v * 8 + k * 2, q(k), true);
    a.setUint16(v * 8 + 6, Math.round(Math.min(1, Math.max(0, r[8])) * 255), true);
    for (let k = 0; k < 3; k++) b.setInt8(v * 8 + k, Math.round(r[3 + k] * 127));
    b.setUint16(v * 8 + 4, q(3), true);
    b.setUint16(v * 8 + 6, q(4), true);
  });
  const bytes = (view) => new Uint8Array(view.buffer);
  const idx16 = Uint16Array.from(simple);
  parts.push({
    model,
    material,
    vertices: count,
    indices: simple.length,
    min: min.map((v) => +v.toFixed(5)),
    size: size.map((v) => +v.toFixed(5)),
    a: push(MeshoptEncoder.encodeGltfBuffer(bytes(a), count, 8, 'ATTRIBUTES')),
    b: push(MeshoptEncoder.encodeGltfBuffer(bytes(b), count, 8, 'ATTRIBUTES')),
    i: push(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(idx16.buffer), simple.length, 2, 'TRIANGLES')),
  });
  console.log(material.padEnd(36), `${index.length / 3} -> ${simple.length / 3} tris, ${count} verts, error ${error.toFixed(4)}`);
}
const header = Buffer.from(JSON.stringify({ parts }));
const length = Buffer.alloc(4);
length.writeUInt32LE(header.length);
const file = Buffer.concat([length, header, ...streams.map((s) => Buffer.from(s))]);
writeFileSync(out, file);
console.log(`props.bin ${(file.length / 1024).toFixed(0)} KB`);
