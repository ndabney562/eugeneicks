import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { WaitingRoomSlots } from './clinicBuilder';
import type { SprayerArt } from './sprayerArt';
import { buildFittings, haloTexture } from './waitingRoomFittings';
import layout from './waitingRoomLayout.json';

/**
 * The Waiting Room's scanned look: Poly Haven models and surfaces, a baked lightmap for the shell and a
 * reflection probe shot inside the room. Everything loads together after the code-made room is up; if any
 * file fails, nothing is swapped and that room stays. The files come from scripts/waiting-room/.
 */

const DIR = `${import.meta.env.BASE_URL}assets/waiting-room/`;
/** Brightest value in the lightmap file; textures.py prints it when it writes one. */
const LIGHT_PEAK = 1.259;
const LIGHT_EXPOSURE = 1.55;
/** How much of the live lights the shell still takes, on top of its baked light. */
const SHELL_LIVE_LIGHT = 0.14;

const { room, atlas, troffers, elevator } = layout;
/** Takes the veneer scan from raw orange to a varnished mid brown. */
const OAK_STAIN = 0xb59f8a;
const PROBE_AT = new THREE.Vector3(9.4, 1.45, 23.4);

type Rect = keyof Omit<typeof atlas, 'size'>;
type Tex = Record<string, THREE.Texture>;

interface PartHeader {
  model: string;
  material: string;
  vertices: number;
  indices: number;
  min: number[];
  size: number[];
  a: [number, number];
  b: [number, number];
  i: [number, number];
}

const TEXTURES = [
  'chair-wood', 'chair-leather', 'chair-leather-n', 'desk', 'desk-n', 'side-table', 'pot', 'medical-box', 'leaves', 'extinguisher', 'night',
  'plaster', 'plaster-n', 'oak', 'light',
  'sprayer', 'sprayer-n', 'sprayer-orm',
] as const;
const DATA_TEXTURES = new Set<string>(['chair-leather-n', 'desk-n', 'plaster-n', 'light', 'sprayer-n', 'sprayer-orm']);

export interface WaitingRoomArt {
  /** Dress a gas canister group; its own meshes are hidden, not removed. */
  dressCanister(group: THREE.Group, kind: 'oxygen' | 'cryo'): void;
  /** The held sprayer, hand and sleeve. */
  sprayer: SprayerArt;
}

/** One buffer from many; rounded boxes come without an index, so all go without. */
function merge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false)!;
}

async function loadParts(): Promise<Map<string, THREE.BufferGeometry>> {
  const res = await fetch(`${DIR}props.bin`);
  if (!res.ok) throw new Error(`props.bin: ${res.status}`);
  const [buf] = await Promise.all([res.arrayBuffer(), MeshoptDecoder.ready]);
  const headerLength = new DataView(buf).getUint32(0, true);
  const { parts } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, headerLength))) as { parts: PartHeader[] };
  const base = 4 + headerLength;
  const out = new Map<string, THREE.BufferGeometry>();
  for (const p of parts) {
    const decode = (count: number, stride: number, [at, length]: [number, number], mode: string): ArrayBuffer => {
      const target = new Uint8Array(count * stride);
      MeshoptDecoder.decodeGltfBuffer(target, count, stride, new Uint8Array(buf, base + at, length), mode);
      return target.buffer as ArrayBuffer;
    };
    const a = new Uint16Array(decode(p.vertices, 8, p.a, 'ATTRIBUTES'));
    const b = decode(p.vertices, 8, p.b, 'ATTRIBUTES');
    const n8 = new Int8Array(b);
    const uv16 = new Uint16Array(b);
    const pos = new Float32Array(p.vertices * 3);
    const nor = new Float32Array(p.vertices * 3);
    const uv = new Float32Array(p.vertices * 2);
    const col = new Uint8Array(p.vertices * 3);
    for (let v = 0; v < p.vertices; v++) {
      for (let k = 0; k < 3; k++) {
        pos[v * 3 + k] = p.min[k] + (a[v * 4 + k] / 4095) * p.size[k];
        nor[v * 3 + k] = n8[v * 8 + k] / 127;
      }
      for (let k = 0; k < 2; k++) uv[v * 2 + k] = p.min[3 + k] + (uv16[v * 4 + 2 + k] / 4095) * p.size[3 + k];
      // Occlusion darkens crevices and undersides, lifted a little so bounce light still reaches them
      col.fill(Math.round(255 * (0.16 + 0.84 * Math.pow(a[v * 4 + 3] / 255, 0.75))), v * 3, v * 3 + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(decode(p.indices, 2, p.i, 'TRIANGLES')), 1));
    out.set(p.material, geo);
  }
  return out;
}

async function loadTextures(anisotropy: number): Promise<Tex> {
  const loader = new THREE.TextureLoader();
  const loaded = await Promise.all(TEXTURES.map((name) => loader.loadAsync(`${DIR}${name}.webp`)));
  const out: Tex = {};
  TEXTURES.forEach((name, i) => {
    const t = loaded[i];
    t.flipY = false;
    t.wrapS = t.wrapT = name === 'light' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.colorSpace = DATA_TEXTURES.has(name) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    out[name] = t;
  });
  out.light.channel = 1;
  out.light.generateMipmaps = false;
  out.light.minFilter = THREE.LinearFilter;
  return out;
}

/** Acoustic tiles in a T-bar grid, drawn once so the thin bars mip cleanly in the distance. */
function ceilingTile(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#dddcd6';
  ctx.fillRect(0, 0, 1024, 512);
  let seed = 41;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Mineral fibre: a soft mottle, pinholes, then short worm-eaten fissures that mostly run one way
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,252' : '170,167,158'},${0.05 + rnd() * 0.09})`;
    ctx.beginPath();
    ctx.arc(rnd() * 1024, rnd() * 512, 2 + rnd() * 9, 0, 7);
    ctx.fill();
  }
  for (let i = 0; i < 6400; i++) {
    ctx.fillStyle = `rgba(96,92,84,${0.18 + rnd() * 0.32})`;
    ctx.beginPath();
    ctx.arc(rnd() * 1024, rnd() * 512, 0.4 + rnd() * rnd() * 0.9, 0, 7);
    ctx.fill();
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 520; i++) {
    let [x, y] = [rnd() * 1024, rnd() * 512];
    const a = (rnd() - 0.5) * 0.9;
    ctx.strokeStyle = `rgba(98,94,86,${0.2 + rnd() * 0.28})`;
    ctx.lineWidth = 0.6 + rnd() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 4; k++) ctx.lineTo((x += Math.cos(a) * (1.5 + rnd() * 3.5)), (y += Math.sin(a) * 3 + (rnd() - 0.5) * 3));
    ctx.stroke();
  }
  const bar = 11;
  for (const [inset, style] of [[bar + 5, 'rgba(60,56,50,0.30)'], [bar + 2, 'rgba(40,38,34,0.42)']] as const) {
    ctx.strokeStyle = style;
    ctx.lineWidth = 5;
    ctx.strokeRect(inset, inset, c.width - inset * 2, c.height - inset * 2);
  }
  ctx.strokeStyle = '#efece4';
  ctx.lineWidth = bar * 2;
  ctx.strokeRect(0, 0, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

/**
 * Round contact shadow. The caster's edge falls at half the radius, so a plane twice as wide as the foot puts
 * the dark line just outside it, where it can be seen, and a soft penumbra beyond.
 */
function blobTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(10,9,9,1)');
  g.addColorStop(0.48, 'rgba(10,9,9,0.98)');
  g.addColorStop(0.53, 'rgba(10,9,9,0.74)');
  g.addColorStop(0.62, 'rgba(10,9,9,0.4)');
  g.addColorStop(0.76, 'rgba(10,9,9,0.15)');
  g.addColorStop(0.9, 'rgba(10,9,9,0.04)');
  g.addColorStop(1, 'rgba(10,9,9,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Soft contact shadow for a square-footed thing: a blurred rounded rectangle, its caster drawn off the canvas. */
function slabShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.shadowOffsetX = 300;
  ctx.fillStyle = '#000';
  // A wide penumbra, then a tight dark line hugging the foot
  for (const [blur, alpha] of [[24, 0.62], [7, 0.6]] as const) {
    ctx.shadowColor = `rgba(10,9,9,${alpha})`;
    ctx.shadowBlur = blur;
    ctx.beginPath();
    ctx.roundRect(-300 + 26, 26, 76, 76, 8);
    ctx.fill();
  }
  return new THREE.CanvasTexture(c);
}

/**
 * The scanned extinguisher stands in a squat red box. Drop the box's faces, keep the cylinder, and report how
 * high its foot now floats so a round base ring can close the gap.
 */
function stripExtinguisherStand(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  const index = geo.getIndex();
  if (!index) return 0;
  const [cx, cz] = [0, 0.03];
  const keep: number[] = [];
  let foot = Infinity;
  for (let i = 0; i < index.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    let low = true;
    let far = 0;
    for (const v of tri) {
      if (pos.getY(v) >= 0.16) low = false;
      far = Math.max(far, Math.hypot(pos.getX(v) - cx, pos.getZ(v) - cz));
    }
    if (low && far > 0.11) continue;
    keep.push(...tri);
    for (const v of tri) foot = Math.min(foot, pos.getY(v));
  }
  geo.setIndex(keep);
  return Number.isFinite(foot) ? foot : 0;
}

/** A small round pressure gauge face: white dial, green and red bands, needle well into the green. */
function gaugeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f3ee';
  g.beginPath();
  g.arc(64, 64, 63, 0, 7);
  g.fill();
  g.lineWidth = 9;
  g.strokeStyle = '#2f9e5b';
  g.beginPath();
  g.arc(64, 64, 46, Math.PI * 0.75, Math.PI * 1.85);
  g.stroke();
  g.strokeStyle = '#c8342c';
  g.beginPath();
  g.arc(64, 64, 46, Math.PI * 1.85, Math.PI * 2.25);
  g.stroke();
  g.strokeStyle = '#202224';
  g.lineWidth = 2.5;
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * 34, 64 + Math.sin(a) * 34);
    g.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54);
    g.stroke();
  }
  const a = Math.PI * 0.75 + 0.62 * Math.PI * 1.5;
  g.strokeStyle = '#111';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(64, 64);
  g.lineTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50);
  g.stroke();
  g.fillStyle = '#111';
  g.beginPath();
  g.arc(64, 64, 7, 0, 7);
  g.fill();
  g.font = '700 14px Helvetica, Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('PSI', 64, 100);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The wraparound label on a gas cylinder; the front of the cylinder (+z) shows the middle of the canvas. */
function cylinderLabel(kind: 'oxygen' | 'cryo'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = kind === 'oxygen' ? '#f1efe7' : '#e9eef0';
  g.fillRect(0, 0, 1024, 160);
  const sans = 'Helvetica, Arial, sans-serif';
  g.textAlign = 'center';
  if (kind === 'oxygen') {
    g.fillStyle = '#0d5e3a';
    g.fillRect(0, 0, 1024, 14);
    g.fillRect(0, 146, 1024, 14);
    g.font = `700 54px ${sans}`;
    g.fillText('OXYGEN U.S.P.', 512, 82);
    g.font = `500 24px ${sans}`;
    g.fillStyle = '#3d4643';
    g.fillText('MEDICAL GAS  ·  Rx ONLY  ·  NO SMOKING', 512, 124);
    // Oxidizer diamond
    g.save();
    g.translate(330, 80);
    g.rotate(Math.PI / 4);
    g.fillStyle = '#e8c21c';
    g.fillRect(-34, -34, 68, 68);
    g.restore();
    g.fillStyle = '#1d1d1b';
    g.font = `700 20px ${sans}`;
    g.fillText('5.1', 330, 98);
  } else {
    // Hazard stripes along both edges, kept thin
    for (const y of [0, 144]) {
      g.fillStyle = '#d9b21f';
      g.fillRect(0, y, 1024, 16);
      g.fillStyle = '#2a2a28';
      for (let x = -20; x < 1044; x += 36) {
        g.beginPath();
        g.moveTo(x, y + 16);
        g.lineTo(x + 16, y);
        g.lineTo(x + 28, y);
        g.lineTo(x + 12, y + 16);
        g.fill();
      }
    }
    g.fillStyle = '#1f4d66';
    g.font = `700 48px ${sans}`;
    g.fillText('LIQUID NITROGEN', 512, 84);
    g.font = `500 24px ${sans}`;
    g.fillStyle = '#3e4a50';
    g.fillText('CRYOGENIC  ·  −196 °C  ·  WEAR FACE SHIELD', 512, 124);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Rime on the cold dewar: dense white at the foot, thinning upward into flecks. */
function frostTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 128, 0, 0);
  grad.addColorStop(0, 'rgba(240,248,255,0.85)');
  grad.addColorStop(0.45, 'rgba(236,246,255,0.35)');
  grad.addColorStop(1, 'rgba(236,246,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 128);
  let seed = 17;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) {
    const y = 128 - rnd() * rnd() * 128;
    g.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.4})`;
    g.fillRect(rnd() * 256, y, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

const v2 = (pts: number[][]): THREE.Vector2[] => pts.map(([r, y]) => new THREE.Vector2(r, y));

/**
 * Medical gas, built here rather than scanned: a tall emerald oxygen cylinder on a wheeled steel cart with a
 * chrome regulator and gauge, and a frosted sky-blue liquid-nitrogen dewar with its plumbing head and collar.
 * Both stand on the canister's own spot; the leak spray still comes out at its head (about 1.28 m up).
 */
function buildMedicalCylinders(env: THREE.Texture): Record<'oxygen' | 'cryo', THREE.Group> {
  const lit = <T extends THREE.MeshStandardMaterial>(m: T): T => {
    m.envMap = env;
    return roomLit(m);
  };
  const mats = {
    o2: lit(new THREE.MeshPhysicalMaterial({ color: 0x0d7448, roughness: 0.3, metalness: 0.12, clearcoat: 0.9, clearcoatRoughness: 0.1 })),
    cryo: lit(new THREE.MeshPhysicalMaterial({ color: 0x9ccbe8, roughness: 0.36, metalness: 0.5, clearcoat: 0.55, clearcoatRoughness: 0.22 })),
    alu: lit(new THREE.MeshStandardMaterial({ color: 0xc4cacd, roughness: 0.3, metalness: 0.9 })),
    chrome: lit(new THREE.MeshStandardMaterial({ color: 0xeef1f3, roughness: 0.08, metalness: 1 })),
    steel: lit(new THREE.MeshStandardMaterial({ color: 0x8f979c, roughness: 0.38, metalness: 0.85 })),
    rubber: lit(new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.78 })),
    gauge: lit(new THREE.MeshStandardMaterial({ map: gaugeTexture(), roughness: 0.2 })),
    o2Label: lit(new THREE.MeshStandardMaterial({ map: cylinderLabel('oxygen'), roughness: 0.45 })),
    cryoLabel: lit(new THREE.MeshStandardMaterial({ map: cylinderLabel('cryo'), roughness: 0.4 })),
    frost: lit(new THREE.MeshStandardMaterial({ map: frostTexture(), roughness: 0.85, transparent: true, depthWrite: false })),
  };
  type Bins = Partial<Record<keyof typeof mats, THREE.BufferGeometry[]>>;
  const finish = (bins: Bins): THREE.Group => {
    const g = new THREE.Group();
    for (const [name, geos] of Object.entries(bins) as [keyof typeof mats, THREE.BufferGeometry[]][]) {
      const mesh = new THREE.Mesh(merge(geos), mats[name]);
      for (const geo of geos) geo.dispose();
      if (name === 'frost') mesh.renderOrder = 2;
      g.add(mesh);
    }
    return g;
  };
  const torus = (r: number, tube: number, y: number, seg = 40): THREE.BufferGeometry => new THREE.TorusGeometry(r, tube, 8, seg).rotateX(Math.PI / 2).translate(0, y, 0);
  const rod = (r: number, from: THREE.Vector3, to: THREE.Vector3): THREE.BufferGeometry => {
    const len = from.distanceTo(to);
    const geo = new THREE.CylinderGeometry(r, r, len, 10);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
    return geo.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  };
  const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  /** Gauge facing +z at a point: chrome case, printed dial, a lens bead. */
  const gauge = (bins: Bins, x: number, y: number, z: number, r: number): void => {
    bins.chrome!.push(new THREE.CylinderGeometry(r, r, 0.016, 28).rotateX(Math.PI / 2).translate(x, y, z));
    bins.gauge!.push(new THREE.CircleGeometry(r * 0.86, 28).translate(x, y, z + 0.0085));
    bins.chrome!.push(new THREE.CylinderGeometry(0.006, 0.006, 0.02, 10).translate(x, y - r - 0.006, z));
  };

  // Oxygen: E-size aluminium cylinder in green, smooth dome shoulder, brushed neck
  const R = 0.11;
  const shoulder: number[][] = [];
  for (let i = 1; i <= 10; i++) {
    const t = (i / 10) * (Math.PI / 2);
    shoulder.push([0.031 + (R - 0.031) * Math.cos(t), 0.94 + 0.14 * Math.sin(t)]);
  }
  const o2: Bins = { o2: [], o2Label: [], alu: [], chrome: [], steel: [], rubber: [], gauge: [] };
  o2.o2!.push(new THREE.LatheGeometry(v2([[0.0001, 0.04], [R - 0.014, 0.04], [R - 0.003, 0.048], [R, 0.062], [R, 0.94], ...shoulder]), 40));
  o2.o2Label!.push(new THREE.CylinderGeometry(R + 0.0015, R + 0.0015, 0.17, 40, 1, true, Math.PI).translate(0, 0.62, 0));
  o2.alu!.push(new THREE.LatheGeometry(v2([[0.033, 1.07], [0.033, 1.1], [0.028, 1.106], [0.028, 1.16], [0.0001, 1.166]]), 24));
  // Post valve, regulator body off to the side, gauge facing out, flow knob and toggle on top
  o2.chrome!.push(
    new THREE.CylinderGeometry(0.024, 0.027, 0.075, 20).translate(0, 1.2, 0),
    new THREE.CylinderGeometry(0.021, 0.021, 0.075, 20).rotateZ(Math.PI / 2).translate(0.05, 1.2, 0),
    new THREE.CylinderGeometry(0.014, 0.014, 0.03, 16).rotateX(Math.PI / 2).translate(0.05, 1.2, 0.03),
    new THREE.CylinderGeometry(0.006, 0.006, 0.05, 10).translate(0, 1.255, 0),
    new THREE.CylinderGeometry(0.0055, 0.0055, 0.07, 10).rotateZ(Math.PI / 2).translate(0, 1.278, 0),
  );
  o2.rubber!.push(new THREE.CylinderGeometry(0.016, 0.016, 0.018, 18).rotateZ(Math.PI / 2).translate(0.096, 1.2, 0));
  gauge(o2, -0.045, 1.215, 0.022, 0.03);
  o2.chrome!.push(new THREE.CylinderGeometry(0.008, 0.008, 0.04, 10).rotateZ(Math.PI / 2).translate(-0.024, 1.205, 0.01));
  // Wheeled cart: low cup and base ring, a retaining ring, two rear uprights with a handle, rear wheels, front glide
  const back = -(R + 0.035);
  o2.steel!.push(
    new THREE.CylinderGeometry(R + 0.014, R + 0.018, 0.075, 40, 1, true).translate(0, 0.06, 0),
    torus(R + 0.016, 0.006, 0.098),
    torus(R + 0.03, 0.008, 0.024),
    torus(R + 0.014, 0.007, 0.74),
    rod(0.009, V(-0.06, 0.03, back), V(-0.06, 1.0, back)),
    rod(0.009, V(0.06, 0.03, back), V(0.06, 1.0, back)),
    rod(0.009, V(-0.066, 1.0, back), V(0.066, 1.0, back)),
    rod(0.006, V(-0.05, 0.74, -R - 0.01), V(-0.06, 0.74, back)),
    rod(0.006, V(0.05, 0.74, -R - 0.01), V(0.06, 0.74, back)),
    rod(0.006, V(-0.05, 0.06, -R - 0.012), V(-0.06, 0.06, back)),
    rod(0.006, V(0.05, 0.06, -R - 0.012), V(0.06, 0.06, back)),
    rod(0.008, V(-0.095, 0.045, back), V(0.095, 0.045, back)),
  );
  // Rubber grip on the handle
  o2.rubber!.push(rod(0.012, V(-0.05, 1.0, back), V(0.05, 1.0, back)));
  for (const s of [-1, 1]) {
    o2.rubber!.push(new THREE.CylinderGeometry(0.045, 0.045, 0.028, 24).rotateZ(Math.PI / 2).translate(s * 0.11, 0.045, back));
    o2.chrome!.push(new THREE.CylinderGeometry(0.014, 0.014, 0.032, 12).rotateZ(Math.PI / 2).translate(s * 0.11, 0.045, back));
  }
  o2.rubber!.push(new THREE.SphereGeometry(0.018, 12, 8).translate(0, 0.018, R + 0.03));
  o2.steel!.push(rod(0.006, V(0, 0.03, R + 0.006), V(0, 0.03, R + 0.03)));

  // Cryo: a wider dewar, sky-blue lower body, stainless dome, plumbing head inside a protective collar
  const D = 0.165;
  const dome: number[][] = [];
  for (let i = 1; i <= 12; i++) {
    const t = (i / 12) * (Math.PI / 2);
    dome.push([0.05 + (D - 0.05) * Math.cos(t), 0.86 + 0.15 * Math.sin(t)]);
  }
  const cryo: Bins = { cryo: [], cryoLabel: [], alu: [], chrome: [], steel: [], rubber: [], gauge: [], frost: [] };
  cryo.cryo!.push(new THREE.LatheGeometry(v2([[0.0001, 0.045], [D - 0.018, 0.045], [D - 0.004, 0.055], [D, 0.072], [D, 0.86]]), 44));
  cryo.alu!.push(new THREE.LatheGeometry(v2([[D, 0.86], ...dome, [0.05, 1.02], [0.045, 1.03], [0.045, 1.07], [0.0001, 1.072]]), 44));
  // Seam band where blue paint meets steel, and a polished foot ring
  cryo.chrome!.push(torus(D + 0.002, 0.004, 0.86, 48), torus(D - 0.004, 0.006, 0.052, 48));
  cryo.cryoLabel!.push(new THREE.CylinderGeometry(D + 0.0015, D + 0.0015, 0.13, 44, 1, true, Math.PI).translate(0, 0.6, 0));
  cryo.frost!.push(new THREE.CylinderGeometry(D + 0.004, D + 0.005, 0.3, 44, 1, true).translate(0, 0.2, 0));
  // Head: valve block, two handwheels, relief stack and a gauge facing the room
  cryo.chrome!.push(
    new RoundedBoxGeometry(0.08, 0.05, 0.06, 2, 0.008).translate(0, 1.1, 0),
    new THREE.CylinderGeometry(0.012, 0.012, 0.06, 12).translate(0.03, 1.15, -0.012),
    new THREE.CylinderGeometry(0.016, 0.016, 0.014, 14).translate(0.03, 1.185, -0.012),
    rod(0.006, V(-0.03, 1.1, 0), V(-0.07, 1.1, 0)),
    rod(0.006, V(0.03, 1.1, 0), V(0.07, 1.1, 0)),
  );
  for (const s of [-1, 1]) {
    cryo.rubber!.push(new THREE.TorusGeometry(0.022, 0.0055, 8, 24).rotateY(Math.PI / 2).translate(s * 0.075, 1.1, 0));
    cryo.rubber!.push(rod(0.003, V(s * 0.075, 1.08, 0), V(s * 0.075, 1.12, 0)));
  }
  gauge(cryo, -0.02, 1.16, 0.034, 0.028);
  cryo.frost!.push(new THREE.CylinderGeometry(0.052, 0.05, 0.05, 24, 1, true).translate(0, 1.045, 0));
  // Protective collar on three posts, and a low dolly ring on casters
  cryo.steel!.push(torus(0.13, 0.011, 1.2, 48));
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + (i / 3) * Math.PI * 2;
    cryo.steel!.push(rod(0.01, V(Math.cos(a) * 0.13, 0.975, Math.sin(a) * 0.13), V(Math.cos(a) * 0.13, 1.2, Math.sin(a) * 0.13)));
  }
  cryo.steel!.push(torus(D + 0.022, 0.013, 0.042, 48), new THREE.CylinderGeometry(D + 0.02, D + 0.02, 0.012, 44).translate(0, 0.036, 0));
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i / 4) * Math.PI * 2;
    cryo.rubber!.push(new THREE.CylinderGeometry(0.02, 0.02, 0.016, 14).rotateZ(Math.PI / 2).rotateY(a).translate(Math.cos(a) * (D - 0.02), 0.02, Math.sin(a) * (D - 0.02)));
  }
  return { oxygen: finish(o2), cryo: finish(cryo) };
}

const lightUniforms = {
  uTint: { value: new THREE.Color(1, 1, 1) },
  uBoxMin: { value: new THREE.Vector3(room.west, 0, room.north) },
  uBoxMax: { value: new THREE.Vector3(room.east, room.height, room.south) },
  uProbeAt: { value: PROBE_AT },
};

/** Box-corrected probe lookup, so the floor mirrors the real lamps and doors where they hang. */
const BOX_RADIANCE = /* glsl */ `
#ifdef USE_ENVMAP
vec3 boxRadiance(const in vec3 viewDir, const in vec3 normal, const in float rough) {
  vec3 r = normalize(mix(reflect(-viewDir, normal), normal, pow4(rough)));
  r = transformDirectionByInverseViewMatrix(r, viewMatrix);
  vec3 safe = r + vec3(1e-5);
  vec3 far = max((uBoxMax - vRoomPos) / safe, (uBoxMin - vRoomPos) / safe);
  vec3 hit = vRoomPos + r * min(min(far.x, far.y), far.z) - uProbeAt;
  return textureLod(envMap, envMapRotation * hit, roughnessToMip(rough)).rgb * envMapIntensity;
}
#endif
`;

/** One vinyl composition tile's worth of chips: many small flecks pressed into a base colour, tiling. */
function chipTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c3bba9';
  ctx.fillRect(0, 0, 512, 512);
  let seed = 11;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const inks = ['#b3aa96', '#d3ccbc', '#a89f8c', '#ddd7ca', '#988f7e', '#bdb49f'];
  for (let i = 0; i < 5200; i++) {
    const [x, y, a] = [rnd() * 512, rnd() * 512, rnd() * 6.3];
    const [long, thin] = [1.5 + rnd() * rnd() * 11, 0.8 + rnd() * 2.6];
    ctx.fillStyle = inks[Math.floor(rnd() * inks.length)];
    ctx.globalAlpha = 0.25 + rnd() * 0.5;
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
      if (Math.abs(x + ox - 256) > 270 || Math.abs(y + oy - 256) > 270) continue;
      ctx.beginPath();
      ctx.ellipse(x + ox, y + oy, long, thin, a, 0, 7);
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Years of use over the whole floor. Red: dirt and heel marks. Green: where the wax has gone dull. Blue: still wet. */
function floorWearTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1536;
  c.height = 834;
  const ctx = c.getContext('2d')!;
  // Drawn in 1024-wide units, kept half as fine again so scuffs stay crisp underfoot
  ctx.scale(1.5, 1.5);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 1024, 556);
  let seed = 5;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const PX = 1024 / (room.east - room.west);
  const at = (x: number, z: number): [number, number] => [(x - room.west) * PX, (z - room.north) * PX];
  ctx.globalCompositeOperation = 'lighter';
  const blotch = (x: number, y: number, r: number, colour: string): void => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, colour);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (let i = 0; i < 260; i++) blotch(rnd() * 1024, rnd() * 556, 12 + rnd() * 80, `rgba(${rnd() < 0.5 ? 255 : 0},255,0,${0.02 + rnd() * 0.05})`);
  // Walked lanes between the doors and the desk
  const lanes: [number, number][][] = [
    [[8, 17.8], [8.2, 20.5], [7.4, 23], [4, 27.4]], [[8, 17.8], [8.6, 21], [9.3, 24], [8.3, 27.4]],
    [[0.6, 22.8], [5.6, 23], [9.6, 23], [15, 23.8], [18.6, 24.8]], [[9.4, 21], [9.8, 19.4], [13, 19.2], [17, 20]],
  ];
  for (const lane of lanes) {
    for (const [wide, alpha] of [[70, 0.05], [44, 0.06], [22, 0.07]]) {
      ctx.strokeStyle = `rgba(120,255,0,${alpha})`;
      ctx.lineWidth = wide;
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.beginPath();
      lane.forEach(([x, z], i) => (i ? ctx.lineTo(...at(x, z)) : ctx.moveTo(...at(x, z))));
      ctx.stroke();
    }
  }
  // Heel and trolley marks
  for (let i = 0; i < 280; i++) {
    const lane = lanes[Math.floor(rnd() * lanes.length)];
    const s = Math.floor(rnd() * (lane.length - 1));
    const k = rnd();
    const [x, y] = at(lane[s][0] + (lane[s + 1][0] - lane[s][0]) * k + (rnd() - 0.5) * 2, lane[s][1] + (lane[s + 1][1] - lane[s][1]) * k + (rnd() - 0.5) * 2);
    ctx.strokeStyle = `rgba(255,120,0,${0.12 + rnd() * 0.3})`;
    ctx.lineWidth = 0.7 + rnd() * 0.9;
    const a = rnd() * 6.3;
    ctx.beginPath();
    ctx.arc(x, y, 5 + rnd() * 26, a, a + 0.15 + rnd() * 0.4);
    ctx.stroke();
  }
  // The gurney's usual run from the hall doors to the ambulance doors, and the cart's to the desk: paired wheel lines
  for (const [run, gauge] of [[[[8.4, 17.8], [8.0, 20.2], [6.9, 23.2], [4.4, 25.6], [3.6, 27.6]], 0.56], [[[9.2, 17.8], [9.5, 19.6], [9.3, 21.8], [9.6, 24.4]], 0.42]] as [number[][], number][]) {
    for (const side of [-0.5, 0.5]) {
      for (const [wide, colour] of [[5, 'rgba(26,70,0,0.3)'], [1.5, 'rgba(120,40,0,0.34)']] as const) {
        ctx.strokeStyle = colour;
        ctx.lineWidth = wide;
        ctx.lineJoin = ctx.lineCap = 'round';
        ctx.setLineDash(wide < 2 ? [46, 9, 90, 22] : []);
        ctx.beginPath();
        run.forEach(([x, z], i) => {
          const [px, py] = at(x + side * gauge, z);
          if (i === 0) return ctx.moveTo(px, py);
          const [qx, qy] = at(run[i - 1][0] + side * gauge, run[i - 1][1]);
          ctx.bezierCurveTo(qx, (qy + py) / 2, px, (qy + py) / 2, px, py);
        });
        ctx.stroke();
      }
    }
  }
  ctx.setLineDash([]);
  // The spill the wet-floor sign is standing guard over
  for (const [x, z, r] of [[8.55, 20.55, 17], [8.95, 20.8, 12], [8.25, 20.85, 10], [8.75, 21.1, 9]]) blotch(...at(x, z), r, 'rgba(0,0,255,0.9)');
  // Last mopping, dried in overlapping swipes
  for (let i = 0; i < 70; i++) {
    const [x, y, turn] = [rnd() * 1024, rnd() * 556, rnd() * 6.3];
    ctx.strokeStyle = `rgba(${18 + rnd() * 30},${50 + rnd() * 70},0,0.16)`;
    ctx.lineWidth = 9 + rnd() * 10;
    ctx.beginPath();
    ctx.arc(x, y, 26 + rnd() * 34, turn, turn + 1 + rnd() * 1.6);
    ctx.stroke();
  }
  // Old drips and rings: by the seats, the bin and the desk
  for (const [x, z, n, spread] of [[3.6, 22.9, 26, 1.5], [1.3, 18.8, 16, 0.6], [12, 22.8, 14, 1.4], [8.2, 26.8, 12, 0.9], [15.6, 25.6, 10, 0.8]] as const) {
    for (let i = 0; i < n; i++) {
      const [px, py] = at(x + (rnd() - 0.5) * 2 * spread, z + (rnd() - 0.5) * 2 * spread);
      const size = 0.7 + rnd() * rnd() * 7;
      ctx.beginPath();
      ctx.ellipse(px, py, size, size * (0.7 + rnd() * 0.3), rnd() * 3, 0, 7);
      ctx.fillStyle = `rgba(${90 + rnd() * 90},90,0,${0.16 + rnd() * 0.2})`;
      ctx.fill();
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = 'rgba(200,60,0,0.3)';
      ctx.stroke();
    }
  }
  // Dirt gathers along the walls
  for (const reach of [5, 10, 18, 30]) {
    ctx.strokeStyle = 'rgba(46,60,0,0.42)';
    ctx.lineWidth = reach * 2;
    ctx.strokeRect(0, 0, 1024, 556);
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}

const TILE = '0.3048';
/** Foot-square vinyl tiles: each is cut from a different part of the sheet, turned, and laid a hair out of level. */
function layTiles(shader: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }, wear: THREE.Texture): void {
  shader.uniforms.uWear = { value: wear };
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', /* glsl */ `#include <common>
      uniform sampler2D uWear;
      vec3 gWear;
      vec4 gTile;
      float gJoint;
      float gWet;
      vec4 tileHash(vec2 p) {
        vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
        q += dot(q, q.wzxy + 33.33);
        return fract((q.xxyz + q.yzzw) * q.zywx);
      }`)
    .replace('#include <map_fragment>', /* glsl */ `
      vec2 tp = vRoomPos.xz / ${TILE};
      vec2 cell = floor(tp);
      gTile = tileHash(cell + 7.0);
      vec2 inTile = tp - cell;
      vec2 chip = gTile.x > 0.5 ? tp : vec2(tp.y, -tp.x);
      vec2 gx = dFdx(chip) * 0.62, gy = dFdy(chip) * 0.62;
      vec3 vinyl = textureGrad(map, chip * 0.62 + gTile.yz * 7.0, gx, gy).rgb;
      // A darker course two tiles in from the walls, as these floors are laid
      vec2 edge = min(floor(uBoxMax.xz / ${TILE}) - cell, cell - floor(uBoxMin.xz / ${TILE}));
      float course = min(edge.x, edge.y) == 2.0 ? 1.0 : 0.0;
      vinyl = mix(vinyl, vinyl * vec3(0.36, 0.43, 0.40), course);
      // Boxes of tile from different batches, and the odd replacement
      vinyl *= 0.86 + 0.18 * gTile.w * gTile.w + 0.06 * gTile.y;
      vinyl *= mix(vec3(1.0), vec3(1.02, 0.99, 0.93), gTile.z);
      vinyl *= gTile.x * gTile.y > 0.88 ? 0.9 : 1.0;
      vec2 gap = min(inTile, 1.0 - inTile) * ${TILE};
      vec2 px = fwidth(tp) * ${TILE};
      vec2 line = (1.0 - smoothstep(vec2(0.0009), vec2(0.0018) + px, gap)) * min(vec2(1.0), 0.0036 / (px + 0.0018));
      gJoint = max(line.x, line.y);
      vec2 wuv = (vRoomPos.xz - uBoxMin.xz) / (uBoxMax.xz - uBoxMin.xz);
      gWear = texture2D(uWear, wuv).rgb;
      vinyl *= 1.0 - vec3(0.5, 0.54, 0.6) * gWear.r;
      vinyl = mix(vinyl, vinyl * 0.34, gJoint * 0.85);
      gWet = smoothstep(0.3, 0.5, gWear.b);
      vinyl *= 1.0 - 0.26 * gWet;
      diffuseColor.rgb *= vinyl;`)
    .replace('#include <roughnessmap_fragment>', /* glsl */ `
      // Buffed lanes, thin coats and bare tiles: the wax never shines the same way twice
      float coat = 0.5 + 0.5 * sin(vRoomPos.x * 1.7 + 2.2 * sin(vRoomPos.z * 0.9)) * sin(vRoomPos.z * 2.3 + 1.6 * sin(vRoomPos.x * 1.1));
      float roughnessFactor = roughness + 0.46 * gWear.g + 0.22 * gWear.r + 0.11 * (gTile.z - 0.5) + 0.09 * coat + 0.34 * gJoint;
      roughnessFactor = clamp(mix(roughnessFactor, 0.04, gWet), 0.04, 1.0);`)
    .replace('#include <normal_fragment_maps>', /* glsl */ `
      {
        vec2 lean = (gTile.xw - 0.5) * 0.014 * (1.0 - gWet);
        // Mop-on wax is never quite flat
        lean += 0.0035 * vec2(sin(vRoomPos.x * 9.1 + 3.0 * sin(vRoomPos.z * 5.3)), sin(vRoomPos.z * 8.3 + 3.0 * sin(vRoomPos.x * 6.1)));
        normal = normalize(normal + (viewMatrix * vec4(lean.x, 0.0, lean.y, 0.0)).xyz);
      }`);
}

/** What the shell's upright faces have been through: walls get roller texture and trolley scuffs, the cove gets mop dirt. */
type Wear = 'wall' | 'cove';
function wearShell(shader: { fragmentShader: string }, kind: Wear): void {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', /* glsl */ `#include <common>
      float gScuff;
      float wearHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wearNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(wearHash(i), wearHash(i + vec2(1.0, 0.0)), f.x), mix(wearHash(i + vec2(0.0, 1.0)), wearHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }`)
    .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      // Every face runs along x or z, so the sum moves along the wall
      vec2 onWall = vec2(vRoomPos.x + vRoomPos.z, vRoomPos.y);
      float mottle = wearNoise(onWall * vec2(1.6, 1.3));
      ${kind === 'wall' ? /* glsl */ `
      diffuseColor.rgb *= 0.95 + 0.07 * mottle;
      // Splashed and kicked darker toward the floor
      float low = 1.0 - smoothstep(0.1, 0.62, onWall.y);
      diffuseColor.rgb *= 1.0 - low * low * (0.1 + 0.26 * wearNoise(onWall * vec2(4.0, 7.0)));
      // Chair backs, wheel hubs and gurney bumpers leave long level rubs
      float fine = 1.0 - smoothstep(0.25, 0.8, fwidth(onWall.y) * 64.0);
      float band = smoothstep(0.1, 0.16, onWall.y) * (1.0 - smoothstep(0.62, 0.86, onWall.y));
      gScuff = smoothstep(0.66, 0.86, wearNoise(onWall * vec2(2.6, 64.0))) * smoothstep(0.5, 0.72, wearNoise(onWall * vec2(0.8, 3.4) + 17.0)) * band * fine;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5 + 0.045, gScuff * 0.62);` : /* glsl */ `
      gScuff = smoothstep(0.56, 0.8, wearNoise(onWall * vec2(5.0, 38.0)));
      float dust = smoothstep(0.085, 0.118, onWall.y) + 0.7 * (1.0 - smoothstep(0.0, 0.03, onWall.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.185, 0.16), clamp(0.34 * gScuff + 0.4 * dust * (0.4 + mottle), 0.0, 0.6));`}`)
    .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + 0.2 * (mottle - 0.5) - 0.18 * gScuff, 0.2, 1.0);`);
}

/** Shell surfaces take the bake instead of the flat ambient fill, and only a little of the live lights. */
function bakeLit(mat: THREE.MeshStandardMaterial, light: THREE.Texture, wear?: THREE.Texture | Wear): void {
  mat.lightMap = light;
  mat.lightMapIntensity = LIGHT_PEAK * Math.PI * LIGHT_EXPOSURE;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lightUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoomPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRoomPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoomPos;\nuniform vec3 uTint, uBoxMin, uBoxMax, uProbeAt;')
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${BOX_RADIANCE}`)
      .replace('#include <lights_fragment_maps>', /* glsl */ `
        vec3 bakedRoot = texture2D(lightMap, vLightMapUv).rgb;
        vec3 baked = bakedRoot * bakedRoot;
        // Deepen the falloff between lamps and the contact shadows, and ease off right beside a lamp
        baked = 2.15 * pow(baked, vec3(2.3)) / (1.0 + 0.85 * baked + 0.5 * baked * baked * baked);
        // Warm under the lamps, cooler where only the hall and the windows reach
        baked *= mix(vec3(0.84, 0.97, 1.14), vec3(1.05, 1.0, 0.93), smoothstep(0.03, 0.5, baked.g));
        irradiance = irradiance * 0.05 + baked * lightMapIntensity * uTint;
        #ifdef USE_ENVMAP
          radiance += boxRadiance(geometryViewDir, geometryNormal, material.roughness) * uTint
            * smoothstep(0.0, 0.32, bakedRoot.g);
        #endif`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        // Soft limit: a lamp hung close to a surface would otherwise burn a disc into it
        vec3 live = reflectedLight.directDiffuse * ${SHELL_LIVE_LIGHT.toFixed(2)};
        reflectedLight.directDiffuse = live / (1.0 + 9.0 * max(live.r, max(live.g, live.b)));
        reflectedLight.directSpecular *= 0.12;`);
    if (typeof wear === 'string') wearShell(shader, wear);
    else if (wear) layTiles(shader, wear);
  };
  mat.customProgramCacheKey = () => (typeof wear === 'string' ? `waiting-${wear}` : wear ? 'waiting-floor' : 'waiting-shell');
}

/** Props take their fill from the room's own probe; the clinic-wide fill is cold and would tint them blue. */
function roomLit<T extends THREE.MeshStandardMaterial>(mat: T): T {
  mat.envMapIntensity = 1.25;
  return calmLiveLight(mat, 'irradiance *= 0.25;');
}

/** The live lights ignore walls, so next door's sirens and lamps reach in here: take out most of their colour and cap them. */
function calmLiveLight<T extends THREE.MeshStandardMaterial>(mat: T, fill = ''): T {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        vec3 calm(vec3 c, float knee) {
          c = mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))) * vec3(1.03, 1.0, 0.94), c, 0.2);
          return c / (1.0 + max(c.r, max(c.g, c.b)) / knee);
        }`)
      .replace('#include <lights_fragment_maps>', `${fill}\n#include <lights_fragment_maps>`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse = calm(reflectedLight.directDiffuse, 1.2);
        reflectedLight.directSpecular = calm(reflectedLight.directSpecular, 0.35);`);
  };
  mat.customProgramCacheKey = () => `waiting-prop${fill}`;
  return mat;
}

/** Lift doors: a vertical grain, hand smears at push height and trolley scuffs low down. */
function brushedDoorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 768;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b4b6b6';
  ctx.fillRect(0, 0, 256, 768);
  let seed = 23;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = `rgba(${rnd() < 0.5 ? '70,72,74' : '236,236,232'},${0.015 + rnd() * 0.03})`;
    ctx.fillRect(rnd() * 256, rnd() * 768 - 200, 0.4 + rnd() * 0.7, 120 + rnd() * 500);
  }
  for (let i = 0; i < 46; i++) {
    const low = i > 16;
    const [x, y, r] = [rnd() * 256, low ? 600 + rnd() * 160 : 330 + rnd() * 130, 10 + rnd() * 34];
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(62,60,56,${0.03 + rnd() * 0.07})`);
    g.addColorStop(1, 'rgba(62,60,56,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    if (!low) continue;
    ctx.fillStyle = `rgba(40,40,40,${0.06 + rnd() * 0.14})`;
    ctx.fillRect(x, y, 6 + rnd() * 34, 0.6 + rnd() * 0.7);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Lightmap uv for a point on one of the shell's faces, held inside that face's patch of the atlas. */
function lightUv(rect: Rect, x: number, y: number, z: number): [number, number] {
  const [ax, ay, aw, ah] = atlas[rect];
  const alongX = (x - room.west) / (room.east - room.west);
  const alongZ = (z - room.north) / (room.south - room.north);
  const up = 1 - y / room.height;
  let u: number;
  let v: number;
  switch (rect) {
    case 'floor': [u, v] = [alongX, alongZ]; break;
    case 'ceiling': [u, v] = [alongX, 1 - alongZ]; break;
    case 'north': [u, v] = [alongX, up]; break;
    case 'south': [u, v] = [1 - alongX, up]; break;
    case 'west': [u, v] = [1 - alongZ, up]; break;
    case 'east': [u, v] = [alongZ, up]; break;
    case 'elevWest': [u, v] = [(z - elevator.z0) / (room.south - elevator.z0), up]; break;
    case 'elevNorth': [u, v] = [1 - (x - elevator.x0) / (room.east - elevator.x0), up]; break;
  }
  const hold = (t: number, size: number): number => Math.min(size - 1, Math.max(1, t * size));
  return [(ax + hold(u, aw)) / atlas.size[0], (ay + hold(v, ah)) / atlas.size[1]];
}

/** Adds the lightmap uv, and optionally world-scaled texture uv, to geometry already in room space. */
function mapToShell(geo: THREE.BufferGeometry, rect: Rect, metres?: [number, number], colour?: THREE.Color): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const uv1 = new Float32Array(pos.count * 2);
  const flat = rect === 'floor' || rect === 'ceiling';
  const alongZ = rect === 'west' || rect === 'east' || rect === 'elevWest';
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    uv1.set(lightUv(rect, x, y, z), i * 2);
    if (metres) uv.setXY(i, (alongZ ? z : x) / metres[0], (flat ? z : -y) / metres[1]);
  }
  geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  if (colour) {
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) colour.toArray(col, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  return geo;
}

function buildShell(t: Tex, anisotropy: number): THREE.Group {
  const group = new THREE.Group();
  const add = (geos: THREE.BufferGeometry[], params: THREE.MeshStandardMaterialParameters, wear?: THREE.Texture | Wear): THREE.Mesh => {
    const mat = new THREE.MeshStandardMaterial(params);
    bakeLit(mat, t.light, wear);
    const mesh = new THREE.Mesh(merge(geos), mat);
    for (const g of geos) g.dispose();
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    return mesh;
  };

  // Floor: runs under the door frames, where its light is held at the room's edge
  const floorGeos: THREE.BufferGeometry[] = [];
  const xs = [0, room.west, room.east, 19];
  const zs = [17.5, room.north, room.south, 28];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const [w, d] = [xs[i + 1] - xs[i], zs[j + 1] - zs[j]];
      const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(xs[i] + w / 2, 0.002, zs[j] + d / 2);
      floorGeos.push(mapToShell(g, 'floor', [1.8, 1.8]));
    }
  }
  const chips = chipTexture();
  chips.anisotropy = anisotropy;
  add(floorGeos, {
    map: chips, color: 0xd0ccc3, roughness: 0.12, metalness: 0, envMapIntensity: 2.1,
  }, floorWearTexture());

  const paint = new THREE.Color(0xdcddd6);
  const dado = new THREE.Color(0x4f6f68);
  const wallGeos: THREE.BufferGeometry[] = [];
  const trimGeos: THREE.BufferGeometry[] = [];
  const coveGeos: THREE.BufferGeometry[] = [];
  const RAIL_Y = 0.98;
  // rotY 0 faces +z, PI faces -z, PI/2 faces +x, -PI/2 faces -x
  const face = (rect: Rect, a0: number, a1: number, y0: number, y1: number, fixed: number, rotY: number): void => {
    const alongX = rotY === 0 || rotY === Math.PI;
    const place = (g: THREE.BufferGeometry, y: number, out: number): THREE.BufferGeometry => {
      g.rotateY(rotY);
      const mid = (a0 + a1) / 2;
      const f = fixed + out * (rotY === 0 || rotY === Math.PI / 2 ? 1 : -1);
      return g.translate(alongX ? mid : f, y, alongX ? f : mid);
    };
    for (const [lo, hi, colour] of [[y0, Math.min(y1, RAIL_Y), dado], [Math.max(y0, RAIL_Y), y1, paint]] as const) {
      if (hi - lo < 0.01) continue;
      const g = place(new THREE.PlaneGeometry(a1 - a0, hi - lo), (lo + hi) / 2, 0.004);
      wallGeos.push(mapToShell(g, rect, [1.5, 1.5], colour));
    }
    if (y0 < 0.01) coveGeos.push(mapToShell(place(new RoundedBoxGeometry(a1 - a0, 0.12, 0.024, 1, 0.008), 0.058, 0.012), rect));
    if (y0 < RAIL_Y && y1 > RAIL_Y) {
      const rail = place(new RoundedBoxGeometry(a1 - a0, 0.1, 0.044, 2, 0.012), RAIL_Y, 0.02);
      const mapped = mapToShell(rail, rect, [1.1, 1.1]);
      // Turn the grain to run along the rail
      const uv = mapped.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
      trimGeos.push(mapped);
    }
  };
  const wall = (rect: Rect, a0: number, a1: number, fixed: number, rotY: number, windowAt?: number): void => {
    if (windowAt === undefined) return face(rect, a0, a1, 0, room.height, fixed, rotY);
    const [w0, w1] = [windowAt - 0.95, windowAt + 0.95];
    face(rect, a0, w0, 0, room.height, fixed, rotY);
    face(rect, w1, a1, 0, room.height, fixed, rotY);
    face(rect, w0, w1, 0, 0.25, fixed, rotY);
    face(rect, w0, w1, 2.4, room.height, fixed, rotY);
  };
  const { west, east, north, south } = room;
  wall('north', west, 6.4, north, 0);
  wall('north', 9.6, east, north, 0);
  wall('south', west, 2.4, south, Math.PI);
  wall('south', 4.8, elevator.x0, south, Math.PI, 8.2);
  wall('west', north, 21.6, west, Math.PI / 2, 20.4);
  wall('west', 24.0, south, west, Math.PI / 2, 25.2);
  wall('east', north, 23.4, east, -Math.PI / 2);
  wall('elevWest', elevator.z0, 25.66, elevator.x0, -Math.PI / 2);
  wall('elevWest', 27.14, south, elevator.x0, -Math.PI / 2);
  face('elevWest', 25.66, 27.14, 2.18, room.height, elevator.x0, -Math.PI / 2);
  wall('elevNorth', elevator.x0, east, elevator.z0, Math.PI);
  add(wallGeos, {
    map: t.plaster, normalMap: t['plaster-n'], normalScale: new THREE.Vector2(0.85, 0.85), vertexColors: true, roughness: 0.66, metalness: 0,
  }, 'wall');
  add(trimGeos, { map: t.oak, color: OAK_STAIN, roughness: 0.42, metalness: 0 });
  add(coveGeos, { color: 0x343837, roughness: 0.46, metalness: 0 }, 'cove');

  const ceil = new THREE.PlaneGeometry(east - west, south - north).rotateX(Math.PI / 2).translate((west + east) / 2, room.height - 0.004, (north + south) / 2);
  mapToShell(ceil, 'ceiling', [1.2, 0.6]);
  const uv = ceil.getAttribute('uv') as THREE.BufferAttribute;
  // Grid lines pass along the lamp edges: x = 2.0 + 1.2n, z = 19.6 + 0.6n
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) - 2 / 1.2, uv.getY(i) - 19.6 / 0.6);
  add([ceil], { map: ceilingTile(anisotropy), color: new THREE.Color(1.3, 1.44, 1.7), roughness: 0.95, metalness: 0, envMapIntensity: 0.3 });
  return group;
}

function propMaterials(t: Tex): Record<string, THREE.MeshStandardMaterial> {
  const std = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, ...p });
    // These maps carry no tangents; the derivative path wants the green channel turned over
    m.normalScale.y *= -1;
    return roomLit(m);
  };
  return {
    modern_arm_chair_01_legs: std({ map: t['chair-wood'], roughness: 0.5 }),
    modern_arm_chair_01_pillow: std({ map: t['chair-leather'], normalMap: t['chair-leather-n'], roughness: 0.46 }),
    metal_office_desk: std({ map: t.desk, normalMap: t['desk-n'], roughness: 0.42, metalness: 0.25 }),
    side_table_01: std({ map: t['side-table'], roughness: 0.5 }),
    korean_fire_extinguisher_01_body: std({ map: t.extinguisher, roughness: 0.5 }),
    potted_plant_02_pot: std({ map: t.pot, roughness: 0.86 }),
    potted_plant_02_leaves: std({ map: t.leaves, roughness: 0.48, side: THREE.DoubleSide }),
    medical_box: std({ map: t['medical-box'], roughness: 0.4, metalness: 0.2 }),
  };
}

function buildProps(parts: Map<string, THREE.BufferGeometry>, mats: Record<string, THREE.MeshStandardMaterial>): THREE.Group {
  const group = new THREE.Group();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (const [model, places] of Object.entries(layout.props)) {
    for (const [name, geo] of parts) {
      if (!name.startsWith(model)) continue;
      const mesh = new THREE.InstancedMesh(geo, mats[name], places.length);
      places.forEach(([x, y, z, rot, scale], i) => {
        mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, rot), new THREE.Vector3(scale, scale, scale)));
      });
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return group;
}

/** Barely there glass: a breath of tint, wiped streaks and a few hand prints. */
function smudgeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, 0, 512, 256);
  let seed = 77;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    ctx.strokeStyle = `rgba(255,255,255,${0.008 + rnd() * 0.02})`;
    ctx.lineWidth = 3 + rnd() * 16;
    ctx.beginPath();
    ctx.arc(rnd() * 512, 260 + rnd() * 120, 90 + rnd() * 200, 3.6 + rnd() * 0.6, 4.6 + rnd() * 1.2);
    ctx.stroke();
  }
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.02 + rnd() * 0.035})`;
    ctx.beginPath();
    ctx.ellipse(rnd() * 512, 90 + rnd() * 150, 3 + rnd() * 3, 5 + rnd() * 5, rnd() - 0.5, 0, 7);
    ctx.fill();
  }
  // Two crisp slanting reflections of the ceiling lamps: what makes a clear pane read as glass
  for (const [x, w, a] of [[96, 46, 0.1], [158, 12, 0.13], [370, 26, 0.07]]) {
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.beginPath();
    ctx.moveTo(x + 84, 0);
    ctx.lineTo(x + 84 + w, 0);
    ctx.lineTo(x + w, 256);
    ctx.lineTo(x, 256);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Clear glass fades its own colour, but a reflection stays as bright as it is: alpha follows the sheen and the angle. */
function sheenGlass(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
      float facing = clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
      float fresnel = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
      vec3 sheen = totalSpecular / (1.0 + 0.8 * max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)));
      sheen += vec3(0.5, 0.62, 0.6) * fresnel * 0.55;
      float clear = diffuseColor.a;
      diffuseColor.a = clamp(clear + 0.7 * fresnel + 0.8 * max(sheen.r, max(sheen.g, sheen.b)), clear, 0.92);
      outgoingLight = (totalDiffuse * clear + sheen) / max(diffuseColor.a, 0.02);
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'waiting-glass';
  return mat;
}

/** The folding yellow sign that lives wherever someone last mopped. */
function wetFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#edb90c';
  g.fillRect(0, 0, 256, 512);
  g.fillStyle = '#1b1a17';
  g.textAlign = 'center';
  g.font = '800 43px "Helvetica Neue", Helvetica, Arial, sans-serif';
  g.fillText('CAUTION', 128, 116);
  g.fillRect(24, 130, 208, 5);
  // Warning triangle with a figure losing its footing
  g.lineWidth = 11;
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = '#1b1a17';
  g.beginPath();
  g.moveTo(128, 164);
  g.lineTo(222, 326);
  g.lineTo(34, 326);
  g.closePath();
  g.stroke();
  g.beginPath();
  g.arc(112, 226, 13, 0, 7);
  g.fill();
  g.lineWidth = 12;
  for (const limb of [[[120, 244], [140, 276]], [[140, 276], [116, 296], [96, 284]], [[140, 276], [168, 288], [184, 276]], [[124, 250], [98, 262]], [[126, 250], [152, 240]]]) {
    g.beginPath();
    limb.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }
  g.font = '800 40px "Helvetica Neue", Helvetica, Arial, sans-serif';
  g.fillText('WET', 128, 384);
  g.fillText('FLOOR', 128, 426);
  // Scuffed at the foot from being kicked about
  let seed = 31;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 130; i++) {
    g.fillStyle = `rgba(${rnd() < 0.6 ? '58,46,20' : '255,236,170'},${0.05 + rnd() * 0.16})`;
    g.fillRect(rnd() * 256, 512 - rnd() * rnd() * 380, 3 + rnd() * 26, 0.8 + rnd() * 1.8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Where the wet-floor sign stands: in plain view of the door lane, a step to its side. */
const WET_SIGN = { x: 8.75, z: 20, turn: 0.22 };

/** Patient check-in tablet on the counter: a lit, friendly screen that faces the waiting room. */
function checkInTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 224;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, 224);
  bg.addColorStop(0, '#16444a');
  bg.addColorStop(1, '#0c2a30');
  g.fillStyle = bg;
  g.fillRect(0, 0, 320, 224);
  const sans = '"Helvetica Neue", Helvetica, Arial, sans-serif';
  g.fillStyle = '#d9f3ee';
  g.font = `700 30px ${sans}`;
  g.textAlign = 'center';
  g.fillText('Welcome', 160, 58);
  g.font = `400 18px ${sans}`;
  g.fillStyle = '#9fd3ca';
  g.fillText('Please check in for your visit', 160, 88);
  g.fillStyle = '#3fb8a2';
  g.beginPath();
  g.roundRect(70, 116, 180, 46, 23);
  g.fill();
  g.fillStyle = '#062420';
  g.font = `700 20px ${sans}`;
  g.fillText('CHECK IN', 160, 146);
  g.fillStyle = 'rgba(217,243,238,0.5)';
  g.font = `400 13px ${sans}`;
  g.fillText('Eugeneland Urgent Care', 160, 196);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function sanitizerSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1f5c5b';
  g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#eef3ef';
  g.beginPath();
  g.moveTo(128, 18);
  g.bezierCurveTo(150, 52, 160, 66, 160, 80);
  g.arc(128, 80, 32, 0, Math.PI);
  g.bezierCurveTo(96, 66, 106, 52, 128, 18);
  g.fill();
  g.font = '700 26px "Helvetica Neue", Helvetica, Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('HAND SANITIZER', 128, 146);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Desk screens, guard glass, magazines and other small things no model covers. */
function buildDressing(t: Tex, slots: WaitingRoomSlots, extFoot: number): THREE.Group {
  const group = new THREE.Group();
  const plastic = new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.55 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9bcbd, roughness: 0.34, metalness: 0.9 });
  const oak = new THREE.MeshStandardMaterial({ map: t.oak, color: OAK_STAIN, roughness: 0.45 });
  const paper = new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.92 });
  const glass = sheenGlass(new THREE.MeshStandardMaterial({ color: 0x8fb0a6, map: smudgeTexture(), roughness: 0.02, envMapIntensity: 1.5, transparent: true, depthWrite: false }));
  const add = (geos: THREE.BufferGeometry[], mat: THREE.Material): void => {
    group.add(new THREE.Mesh(merge(geos), mat));
    for (const g of geos) g.dispose();
  };
  const TOP = 0.736;
  const dark: THREE.BufferGeometry[] = [];
  const shells: THREE.BufferGeometry[] = [];
  const screens: THREE.BufferGeometry[] = [];
  const metal: THREE.BufferGeometry[] = [];
  const polished: THREE.BufferGeometry[] = [];
  const panes: THREE.BufferGeometry[] = [];
  const rims: THREE.BufferGeometry[] = [];
  for (const [x, turn] of [[11.75, 0.16], [13.15, -0.12]] as const) {
    const put = (g: THREE.BufferGeometry, y: number, z: number): THREE.BufferGeometry => g.translate(0, y, z).rotateY(turn).translate(x, TOP, 21.58);
    // Satin grey office monitors, so their backs read as equipment rather than holes in the picture
    shells.push(
      put(new RoundedBoxGeometry(0.54, 0.33, 0.026, 2, 0.008), 0.31, 0),
      put(new RoundedBoxGeometry(0.3, 0.2, 0.03, 2, 0.012), 0.3, 0.024),
      put(new RoundedBoxGeometry(0.055, 0.2, 0.022, 1, 0.006), 0.11, 0.04),
      put(new THREE.CylinderGeometry(0.105, 0.115, 0.014, 24), 0.007, 0.03),
    );
    dark.push(put(new RoundedBoxGeometry(0.43, 0.018, 0.13, 1, 0.006), 0.012, -0.26));
    screens.push(put(new THREE.PlaneGeometry(0.51, 0.3).rotateY(Math.PI), 0.31, -0.0145));
  }
  for (const x of [11.02, 12.4, 13.78]) {
    // 10 mm toughened glass: a real slab, its polished edge catching the light as a frosted line
    panes.push(new THREE.BoxGeometry(1.296, 0.616, 0.01).translate(x, TOP + 0.35, 21.945));
    for (const s of [-1, 1]) {
      rims.push(new THREE.BoxGeometry(1.3, 0.008, 0.013).translate(x, TOP + 0.35 + s * 0.31, 21.945), new THREE.BoxGeometry(0.008, 0.62, 0.013).translate(x + s * 0.65, TOP + 0.35, 21.945));
      // Two cheeks and a grub screw pinch the pane to the counter
      for (const c of [-1, 1]) metal.push(new RoundedBoxGeometry(0.044, 0.062, 0.012, 1, 0.003).translate(x + s * 0.48, TOP + 0.035, 21.94 + c * 0.0115));
      metal.push(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 20).translate(x + s * 0.48, TOP + 0.004, 21.94), new THREE.CylinderGeometry(0.007, 0.007, 0.034, 10).rotateX(Math.PI / 2).translate(x + s * 0.48, TOP + 0.042, 21.94));
    }
    // Polished cap along the top edge: a bright specular line that outlines the guard from across the room
    polished.push(new RoundedBoxGeometry(1.3, 0.01, 0.018, 1, 0.004).translate(x, TOP + 0.665, 21.945));
  }
  // Counter front over the desks' bare metal backs: four veneer panels on a recessed plinth
  const front: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const g = new RoundedBoxGeometry(0.928, 0.6, 0.022, 1, 0.004).translate(10.996 + i * 0.936, 0.4, 22.058);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) * 0.85 + i * 0.37, uv.getY(v) * 0.55 + i * 0.21);
    front.push(g);
  }
  for (const x of [10.522, 14.278]) front.push(new RoundedBoxGeometry(0.022, 0.7, 0.9, 1, 0.004).translate(x, 0.35, 21.61));
  // Casing where the stairs door sits back behind the plaster
  const casing: THREE.BufferGeometry[] = [new RoundedBoxGeometry(0.3, 0.1, 2.52, 1, 0.006).translate(0.155, room.height - 0.045, 22.8)];
  for (const z of [21.585, 24.015]) casing.push(new RoundedBoxGeometry(0.3, room.height, 0.09, 1, 0.006).translate(0.155, room.height / 2, z));
  dark.push(new THREE.BoxGeometry(3.7, 0.1, 0.02).translate(12.4, 0.05, 22.03), new THREE.BoxGeometry(3.72, 0.6, 0.006).translate(12.4, 0.4, 22.046));
  // Lift doors in a folded steel frame
  const leaves: THREE.BufferGeometry[] = [];
  const doorX = elevator.x0;
  for (const z of [26.035, 26.765]) leaves.push(new THREE.BoxGeometry(0.03, 2.1, 0.714).translate(doorX + 0.07, 1.05, z));
  for (const z of [25.66, 27.14]) metal.push(new RoundedBoxGeometry(0.16, 2.2, 0.08, 1, 0.006).translate(doorX + 0.03, 1.1, z));
  metal.push(new RoundedBoxGeometry(0.16, 0.08, 1.56, 1, 0.006).translate(doorX + 0.03, 2.16, 26.4));
  dark.push(new THREE.BoxGeometry(0.02, 2.16, 1.5).translate(doorX + 0.1, 1.08, 26.4));

  const sheets: THREE.BufferGeometry[] = [];
  for (const [x, z, r] of [[11.2, 21.45, 0.3], [11.24, 21.47, 0.12], [12.55, 21.5, -0.4]] as const) {
    sheets.push(new THREE.BoxGeometry(0.21, 0.004, 0.297).rotateY(r).translate(x, TOP + 0.004 + sheets.length * 0.002, z));
  }

  // Counter clutter on the patients' side of the glass: sign-in clipboard and pen, a cup of pens, the desk phone
  const hardboard: THREE.BufferGeometry[] = [new RoundedBoxGeometry(0.23, 0.006, 0.32, 1, 0.003).rotateY(0.12).translate(11.88, TOP + 0.003, 21.8)];
  sheets.push(new THREE.BoxGeometry(0.205, 0.002, 0.27).rotateY(0.12).translate(11.885, TOP + 0.007, 21.81));
  metal.push(new RoundedBoxGeometry(0.1, 0.014, 0.03, 1, 0.004).rotateY(0.12).translate(11.9, TOP + 0.011, 21.655));
  const ink: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(0.0045, 0.0045, 0.14, 8).rotateZ(Math.PI / 2).rotateY(0.5).translate(11.84, TOP + 0.013, 21.86),
  ];
  dark.push(new THREE.CylinderGeometry(0.036, 0.032, 0.1, 20, 1, true).translate(12.95, TOP + 0.05, 21.82), new THREE.CylinderGeometry(0.032, 0.032, 0.004, 20).translate(12.95, TOP + 0.002, 21.82));
  for (const [tx, tz, lean] of [[-0.01, 0.006, 0.12], [0.012, -0.008, -0.16], [0.004, 0.012, 0.05]] as const) {
    ink.push(new THREE.CylinderGeometry(0.0045, 0.0045, 0.15, 8).translate(0, 0.075, 0).rotateZ(lean).rotateX(lean * 0.6).translate(12.95 + tx, TOP + 0.01, 21.82 + tz));
  }
  {
    const phone = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateY(Math.PI - 0.35).translate(13.62, TOP, 21.4);
    dark.push(
      phone(new RoundedBoxGeometry(0.19, 0.05, 0.17, 2, 0.012).rotateX(-0.18).translate(0, 0.03, 0)),
      phone(new RoundedBoxGeometry(0.05, 0.032, 0.2, 2, 0.012).translate(-0.065, 0.068, 0)),
    );
    shells.push(phone(new THREE.BoxGeometry(0.08, 0.004, 0.08).rotateX(-0.18).translate(0.03, 0.057, 0.01)));
  }
  // Check-in tablet on a short stand, angled up at the waiting room
  const tablet: THREE.BufferGeometry[] = [];
  {
    const lean = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateX(-0.42).translate(12.4, TOP + 0.13, 21.86);
    dark.push(
      lean(new RoundedBoxGeometry(0.25, 0.18, 0.014, 2, 0.006)),
      new THREE.CylinderGeometry(0.012, 0.012, 0.1, 10).translate(12.4, TOP + 0.05, 21.83),
      new RoundedBoxGeometry(0.14, 0.012, 0.1, 1, 0.005).translate(12.4, TOP + 0.006, 21.83),
    );
    tablet.push(lean(new THREE.PlaneGeometry(0.228, 0.16).translate(0, 0, 0.0075)));
  }

  // Receptionist's swivel chair, pushed back from the desk
  const fabric: THREE.BufferGeometry[] = [];
  {
    const chair = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateY(0.28).translate(12.2, 0, 20.62);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      metal.push(chair(new RoundedBoxGeometry(0.034, 0.026, 0.3, 1, 0.008).translate(0, 0.07, 0.15).rotateY(a)));
      dark.push(chair(new THREE.SphereGeometry(0.026, 12, 8).translate(Math.sin(a) * 0.29, 0.026, Math.cos(a) * 0.29)));
    }
    metal.push(chair(new THREE.CylinderGeometry(0.024, 0.03, 0.34, 16).translate(0, 0.24, 0)));
    dark.push(chair(new RoundedBoxGeometry(0.28, 0.03, 0.26, 1, 0.01).translate(0, 0.41, 0)));
    fabric.push(
      chair(new RoundedBoxGeometry(0.5, 0.08, 0.47, 3, 0.035).translate(0, 0.465, 0.01)),
      chair(new RoundedBoxGeometry(0.44, 0.5, 0.07, 3, 0.03).rotateX(-0.12).translate(0, 0.84, -0.24)),
    );
    dark.push(chair(new RoundedBoxGeometry(0.05, 0.32, 0.025, 1, 0.01).rotateX(-0.12).translate(0, 0.6, -0.27)));
    for (const s of [-1, 1]) {
      dark.push(
        chair(new RoundedBoxGeometry(0.03, 0.2, 0.05, 1, 0.01).translate(s * 0.255, 0.58, 0)),
        chair(new RoundedBoxGeometry(0.06, 0.028, 0.25, 1, 0.012).translate(s * 0.255, 0.69, 0.01)),
      );
    }
  }

  // Clinic bin by the desk, and a floor-standing hand gel station on the way in
  const bin: THREE.BufferGeometry[] = [
    new THREE.LatheGeometry(v2([[0.0001, 0.004], [0.122, 0.004], [0.13, 0.016], [0.148, 0.4], [0.154, 0.412], [0.146, 0.418], [0.14, 0.406], [0.122, 0.03], [0.0001, 0.03]]), 36).translate(10.2, 0, 21.32),
  ];
  dark.push(new THREE.TorusGeometry(0.149, 0.006, 6, 36).rotateX(Math.PI / 2).translate(10.2, 0.405, 21.32));
  const whitePlastic: THREE.BufferGeometry[] = [];
  const signFace: THREE.BufferGeometry[] = [];
  {
    const [sx, sz] = [9.92, 22.62];
    metal.push(
      new THREE.CylinderGeometry(0.165, 0.175, 0.022, 32).translate(sx, 0.011, sz),
      new THREE.CylinderGeometry(0.014, 0.014, 1.12, 12).translate(sx, 0.58, sz),
    );
    whitePlastic.push(
      new RoundedBoxGeometry(0.125, 0.23, 0.1, 2, 0.02).translate(sx, 1.2, sz + 0.035),
      new RoundedBoxGeometry(0.12, 0.012, 0.085, 1, 0.005).translate(sx, 0.95, sz + 0.04),
      new RoundedBoxGeometry(0.17, 0.11, 0.008, 1, 0.003).translate(sx, 1.43, sz + 0.01),
    );
    dark.push(new RoundedBoxGeometry(0.06, 0.02, 0.03, 1, 0.006).translate(sx, 1.1, sz + 0.07), new THREE.BoxGeometry(0.06, 0.08, 0.004).translate(sx, 1.22, sz + 0.086));
    signFace.push(new THREE.PlaneGeometry(0.156, 0.097).translate(sx, 1.43, sz + 0.0145));
  }

  // Extinguishers hang on the wall: back plate and hook at the neck, a steel strap round the body, a rubber foot
  const boot: THREE.BufferGeometry[] = [];
  const foot = Math.max(0, extFoot);
  for (const [x, y, z, rot] of layout.props.korean_fire_extinguisher_01) {
    // Cylinder axis is 3 cm in front of the scan's origin; the plaster is about 10 cm behind it
    const hang = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateY(rot).translate(x, y, z);
    boot.push(hang(new THREE.LatheGeometry(v2([[0.0001, foot - 0.014], [0.084, foot - 0.014], [0.094, foot - 0.006], [0.095, foot + 0.02], [0.09, foot + 0.026]]), 32).translate(0, 0, 0.03)));
    metal.push(
      hang(new RoundedBoxGeometry(0.085, 0.5, 0.006, 1, 0.002).translate(0, 0.3, -0.097)),
      hang(new RoundedBoxGeometry(0.05, 0.03, 0.09, 1, 0.004).translate(0, 0.5, -0.05)),
      hang(new RoundedBoxGeometry(0.06, 0.012, 0.075, 1, 0.003).translate(0, 0.07, -0.06)),
      hang(new THREE.CylinderGeometry(0.0945, 0.0945, 0.024, 36, 1, true).translate(0, 0.27, 0.03)),
      hang(new RoundedBoxGeometry(0.03, 0.034, 0.012, 1, 0.003).translate(0, 0.27, 0.127)),
    );
  }

  // Wet-floor sign: two leaning boards on a hinge, with moulded feet
  const signBoards: THREE.BufferGeometry[] = [];
  const signPrint: THREE.BufferGeometry[] = [];
  for (const side of [0, Math.PI]) {
    const stand = (g: THREE.BufferGeometry): THREE.BufferGeometry => (
      g.translate(0, -0.64, 0).rotateX(-0.2).rotateY(side + WET_SIGN.turn).translate(WET_SIGN.x, 0.632, WET_SIGN.z));
    signBoards.push(
      stand(new RoundedBoxGeometry(0.29, 0.6, 0.014, 2, 0.006).translate(0, 0.335, 0)),
      stand(new RoundedBoxGeometry(0.05, 0.05, 0.02, 1, 0.005).translate(-0.12, 0.026, 0)),
      stand(new RoundedBoxGeometry(0.05, 0.05, 0.02, 1, 0.005).translate(0.12, 0.026, 0)),
    );
    signPrint.push(stand(new THREE.PlaneGeometry(0.27, 0.54).translate(0, 0.34, 0.0076)));
  }
  signBoards.push(new RoundedBoxGeometry(0.12, 0.034, 0.03, 2, 0.01).rotateY(WET_SIGN.turn).translate(WET_SIGN.x, 0.632, WET_SIGN.z));
  add(dark, plastic);
  add(shells, roomLit(new THREE.MeshStandardMaterial({ color: 0x5a6066, roughness: 0.4, metalness: 0.25 })));
  add(metal, steel);
  add(polished, roomLit(new THREE.MeshStandardMaterial({ color: 0xf2f4f5, roughness: 0.06, metalness: 1 })));
  add(front, calmLiveLight(oak));
  add(casing, roomLit(new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.5 })));
  add(leaves, roomLit(new THREE.MeshStandardMaterial({ map: brushedDoorTexture(), roughness: 0.42, metalness: 0.7 })));
  add(sheets, paper);
  add(hardboard, roomLit(new THREE.MeshStandardMaterial({ color: 0x8a6a46, roughness: 0.7 })));
  add(ink, roomLit(new THREE.MeshStandardMaterial({ color: 0x24479a, roughness: 0.35 })));
  add(fabric, roomLit(new THREE.MeshStandardMaterial({ color: 0x272b30, roughness: 0.88 })));
  add(bin, roomLit(new THREE.MeshStandardMaterial({ color: 0x6d7478, roughness: 0.58, side: THREE.DoubleSide })));
  add(whitePlastic, roomLit(new THREE.MeshStandardMaterial({ color: 0xe9e7e0, roughness: 0.4 })));
  add(signFace, roomLit(new THREE.MeshStandardMaterial({ map: sanitizerSignTexture(), roughness: 0.5 })));
  add(boot, roomLit(new THREE.MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.7 })));
  add(signBoards, roomLit(new THREE.MeshStandardMaterial({ color: 0xe4ab08, roughness: 0.42 })));
  add(signPrint, roomLit(new THREE.MeshStandardMaterial({ map: wetFloorTexture(), roughness: 0.42 })));
  add(tablet, new THREE.MeshStandardMaterial({ color: 0x050607, emissive: 0xffffff, emissiveMap: checkInTexture(), emissiveIntensity: 0.95, roughness: 0.12 }));
  const paneMesh = new THREE.Mesh(merge(panes), glass);
  paneMesh.renderOrder = 2;
  group.add(paneMesh);
  for (const g of panes) g.dispose();
  add(rims, roomLit(new THREE.MeshStandardMaterial({ color: 0xd2e4dc, roughness: 0.28, transparent: true, opacity: 0.78, depthWrite: false })));
  group.add(new THREE.Mesh(merge(screens), slots.screenMat));

  slots.magazineMats.forEach((mat, i) => {
    const spots = [
      [[3.26, 22.86, 0.25, 0], [3.9, 22.97, -0.5, 0], [4.32, 18.02, 0.35, 0], [5.62, 19.66, 0.42, 0, 1], [5.88, 19.78, -0.3, 0, 1]],
      [[3.32, 22.93, -0.18, 1], [3.82, 22.86, 0.9, 1], [4.42, 18.08, -0.2, 1], [5.66, 19.7, -0.12, 1, 1]],
    ][i] ?? [];
    for (const [x, z, r, y, scale = 0.88] of spots) {
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.007, 0.28), mat);
      mag.position.set(x, 0.551 * scale + 0.004 + y * 0.007, z);
      mag.rotation.y = r;
      group.add(mag);
    }
  });

  slots.radioPedestal.material = oak;
  return group;
}

function buildTroffers(slots: WaitingRoomSlots): THREE.Group {
  const group = new THREE.Group();
  const frames: THREE.BufferGeometry[] = [];
  const panels: THREE.BufferGeometry[][] = [[], [], []];
  const halos: THREE.BufferGeometry[] = [];
  const y = room.height;
  for (const [n, [x, z]] of troffers.at.entries()) {
    const level = troffers.level[n];
    for (const s of [-1, 1]) {
      frames.push(new THREE.BoxGeometry(troffers.w, 0.02, 0.03).translate(x, y - 0.012, z + s * (troffers.d / 2 - 0.015)));
      frames.push(new THREE.BoxGeometry(0.03, 0.02, troffers.d).translate(x + s * (troffers.w / 2 - 0.015), y - 0.012, z));
    }
    panels[level < 0.3 ? 2 : level < 0.7 ? 1 : 0].push(new THREE.PlaneGeometry(troffers.w - 0.05, troffers.d - 0.05).rotateX(Math.PI / 2).translate(x, y - 0.01, z));
    // Bleed onto the tiles round each lamp, stronger the brighter its tubes
    const halo = new THREE.PlaneGeometry(troffers.w + 1.1, troffers.d + 1.0).rotateX(Math.PI / 2).translate(x, y - 0.006, z);
    const col = new Float32Array(halo.getAttribute('position').count * 3).fill(Math.min(1, level) * 0.95);
    halo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    halos.push(halo);
  }
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  // Prismatic cover: darker toward the frame, so the bright tubes stand out against it
  const edge = ctx.createLinearGradient(0, 0, 0, 64);
  edge.addColorStop(0, '#8d8a82');
  edge.addColorStop(0.18, '#c9c4b8');
  edge.addColorStop(0.5, '#d9d4c8');
  edge.addColorStop(0.82, '#c9c4b8');
  edge.addColorStop(1, '#8d8a82');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, 128, 64);
  // Two tubes glowing through the prismatic cover, hot in the core
  for (const ty of [20, 44]) {
    const g = ctx.createLinearGradient(0, ty - 15, 0, ty + 15);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.38, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(4, ty - 15, 120, 30);
  }
  // Fine prism dots
  ctx.fillStyle = 'rgba(120,116,108,0.18)';
  for (let px = 2; px < 128; px += 4) for (let py = 2; py < 64; py += 4) ctx.fillRect(px, py, 1, 1);
  const cover = new THREE.CanvasTexture(c);
  cover.colorSpace = THREE.SRGBColorSpace;
  // Fresh tubes, one pair on its way out, one all but dead
  const lamps = [[1, 0.95, 0.86, 2.6], [1, 0.86, 0.68, 1.25], [1, 0.7, 0.45, 0.32]].map(([r, g, b, power]) => new THREE.MeshStandardMaterial({
    color: 0x222222, roughness: 0.6, emissive: new THREE.Color(r, g, b).multiplyScalar(power), emissiveMap: cover, emissiveIntensity: 0.42,
  }));
  slots.rig.emissivePanels.push(...[...lamps].reverse());
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTexture(), color: 0xfff1d6, vertexColors: true, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const haloMesh = new THREE.Mesh(merge(halos), haloMat);
  haloMesh.renderOrder = 1;
  group.add(
    new THREE.Mesh(merge(frames), new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 0.5 })),
    ...lamps.map((lamp, i) => new THREE.Mesh(merge(panels[i]), lamp)),
    haloMesh,
  );
  return group;
}

/**
 * Soft contact shadows under everything that stands on the floor, so nothing floats. Round blobs for round feet,
 * blurred slabs for boxy ones; alpha per shadow rides in the vertex colour.
 */
function buildContactShadows(): THREE.Group {
  const round: THREE.BufferGeometry[] = [];
  const slab: THREE.BufferGeometry[] = [];
  const put = (into: THREE.BufferGeometry[], x: number, z: number, w: number, d: number, rot: number, alpha: number, y = 0.005): void => {
    const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(rot).translate(x, y, z);
    const col = new Float32Array(g.getAttribute('position').count * 4);
    for (let i = 0; i < col.length; i += 4) col.set([1, 1, 1, alpha], i);
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    into.push(g);
  };
  const { props } = layout;
  /** A round foot of this radius, with the texture's dark line just outside it. */
  const foot = (x: number, z: number, radius: number, alpha: number): void => put(round, x, z, radius * 4, radius * 4, 0, alpha);
  for (const [x, , z, rot, s] of props.modern_arm_chair_01) {
    // Shade under the seat, then a tight mark at each leg (the legs' footprint is x +-0.38, z -0.53..0.38)
    put(slab, x - 0.075 * s * Math.sin(rot), z - 0.075 * s * Math.cos(rot), 0.82 * s * 1.5, 0.97 * s * 1.45, rot, 0.62);
    for (const [lx, lz] of [[-0.37, -0.5], [0.37, -0.5], [-0.37, 0.36], [0.37, 0.36]]) {
      foot(x + s * (lx * Math.cos(rot) + lz * Math.sin(rot)), z + s * (lz * Math.cos(rot) - lx * Math.sin(rot)), 0.04, 0.7);
    }
  }
  for (const [x, y, z, rot, s] of props.side_table_01) if (y === 0) put(slab, x, z, 0.55 * s * 1.6, 0.45 * s * 1.6, rot, 0.66);
  for (const [x, y, z, , s] of props.potted_plant_02) if (y === 0) foot(x, z, 0.2 * s, 0.9);
  // Reception counter, filing cabinets, the radio stand, the pedal bin
  put(slab, 12.4, 21.62, 4.9, 1.62, 0, 0.7);
  put(slab, 17.9, 17.9, 1.75, 0.82, 0, 0.75);
  put(slab, 12.6, 25.25, 0.76, 0.7, 0, 0.8);
  foot(0.86, 18.3, 0.148, 0.92);
  // Swivel chair: soft shade under the seat, a mark under every caster (they sit 0.29 out, turned 0.28)
  foot(12.2, 20.62, 0.24, 0.6);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.28;
    foot(12.2 + Math.sin(a) * 0.29, 20.62 + Math.cos(a) * 0.29, 0.03, 0.85);
  }
  // Desk bin, gel station, and the two feet of the wet-floor sign
  foot(10.2, 21.32, 0.126, 0.95);
  foot(9.92, 22.62, 0.178, 0.85);
  put(slab, WET_SIGN.x, WET_SIGN.z, 0.5, 0.48, WET_SIGN.turn, 0.75);
  const group = new THREE.Group();
  for (const [geos, map] of [[round, blobTexture()], [slab, slabShadowTexture()]] as const) {
    const mat = new THREE.MeshBasicMaterial({
      map, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(merge(geos), mat);
    for (const g of geos) g.dispose();
    mesh.renderOrder = -1;
    group.add(mesh);
  }
  return group;
}

/** Shoots the finished room into a reflection probe from head height, without the player's own gear in it. */
function captureProbe(renderer: THREE.WebGLRenderer, scene: THREE.Scene, lamp: THREE.MeshStandardMaterial, hide: THREE.Object3D[]): THREE.Texture {
  const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const cube = new THREE.CubeCamera(0.05, 60, target);
  cube.position.copy(PROBE_AT);
  const shown = hide.map((o) => o.visible);
  hide.forEach((o) => (o.visible = false));
  const intensity = scene.environmentIntensity;
  const fog = scene.fog;
  scene.environmentIntensity = 0.35;
  scene.fog = null;
  // A lamp is far brighter than the screen can show; the probe keeps that, so wax and metal catch it
  const glow = lamp.emissiveIntensity;
  lamp.emissiveIntensity = 3.2;
  cube.update(renderer, scene);
  lamp.emissiveIntensity = glow;
  scene.environmentIntensity = intensity;
  scene.fog = fog;
  hide.forEach((o, i) => (o.visible = shown[i]));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromCubemap(target.texture as THREE.CubeTexture).texture;
  pmrem.dispose();
  target.dispose();
  return env;
}

/** Door hardware and the radio share metals with the rest of the clinic, so this room gets its own copies. */
function reflectInKeptMetal(root: THREE.Object3D, env: THREE.Texture): void {
  const copies = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const at = new THREE.Vector3();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial)) return;
    const mat = o.material;
    if (mat.metalness < 0.3 || mat.envMap || mat.emissive.getHex() !== 0) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    at.copy(o.geometry.boundingSphere!.center).applyMatrix4(o.matrixWorld);
    if (at.x < 0 || at.x > 19.1 || at.z < 17.4 || at.z > 28.1) return;
    let copy = copies.get(mat);
    if (!copy) {
      copy = calmLiveLight(mat.clone());
      copy.envMap = env;
      // Brushed steel, not the blue-grey the other rooms' cold light asks for
      const l = (copy.color.r + copy.color.g + copy.color.b) / 3;
      copy.color.lerp(new THREE.Color(l, l, l), 0.75);
      copies.set(mat, copy);
    }
    o.material = copy;
  });
}

export async function installWaitingRoomArt(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  slots: WaitingRoomSlots,
  playerRig: THREE.Object3D[],
  cancelled: () => boolean,
): Promise<WaitingRoomArt | null> {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const [parts, t] = await Promise.all([loadParts(), loadTextures(anisotropy)]);
  if (cancelled()) return null;

  const extFoot = stripExtinguisherStand(parts.get('korean_fire_extinguisher_01_body')!);
  const shell = buildShell(t, anisotropy);
  const mats = propMaterials(t);
  const props = buildProps(parts, mats);
  const dressing = buildDressing(t, slots, extFoot);
  const art = new THREE.Group();
  const fittings = buildFittings(slots, { oak: t.oak, night: t.night }, OAK_STAIN, anisotropy);
  for (const m of fittings.reflective) if (m instanceof THREE.MeshStandardMaterial) roomLit(m);
  art.add(shell, props, dressing, fittings.group, buildTroffers(slots), buildContactShadows());
  for (const o of slots.standIns) o.visible = false;
  for (const m of slots.oakMats) {
    m.map = t.oak;
    m.color.setHex(OAK_STAIN);
    m.roughness = 0.46;
    m.needsUpdate = true;
  }
  slots.oakMats.forEach((m) => calmLiveLight(m));
  slots.probeMats.forEach((m) => roomLit(m));
  scene.add(art);
  // The only new footprints: filing cabinets flush in the north-east corner, the chair row along the north wall's
  // west end, a two-chair reading corner beside the hall doors that leaves a metre to the row south of it, and
  // the wet-floor sign
  slots.addCollider('waiting_cabinet', 17.9, 17.94, 1.14, 0.5);
  slots.addCollider('waiting_chairs_north', 3.15, room.north + 0.38, 3.3, 0.76);
  slots.addCollider('waiting_reading_chair_n', 5.78, room.north + 0.74, 0.74, 1.48);
  slots.addCollider('waiting_reading_chair_w', 4.84, 19.36, 0.8, 0.74);
  slots.addCollider('waiting_reading_table', 5.74, 19.7, 0.56, 0.46);
  slots.addCollider('waiting_wet_sign', WET_SIGN.x, WET_SIGN.z, 0.3, 0.26);

  const baseLight = slots.rig.baseIntensity;
  const white = new THREE.Color(1, 1, 1);
  slots.onLight = () => {
    const live = slots.rig.lights[0];
    lightUniforms.uTint.value.copy(white).lerp(live.color, 0.2).multiplyScalar(live.intensity / baseLight);
  };
  slots.onLight();

  const env = captureProbe(renderer, scene, slots.rig.emissivePanels[slots.rig.emissivePanels.length - 1], playerRig);
  const reflectRoom = (m: THREE.Material): void => {
    if (!(m instanceof THREE.MeshStandardMaterial)) return;
    m.envMap = env;
    m.needsUpdate = true;
  };
  art.traverse((o) => {
    if (o instanceof THREE.Mesh) [o.material].flat().forEach(reflectRoom);
  });
  [...fittings.reflective, ...slots.oakMats, ...slots.probeMats, slots.radioPedestal.material as THREE.Material].forEach(reflectRoom);
  reflectInKeptMetal(slots.root, env);

  const cylinders = buildMedicalCylinders(env);
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.94, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  // Twice the width of each cart's base ring
  const blobGeo = { oxygen: new THREE.PlaneGeometry(0.66, 0.66).rotateX(-Math.PI / 2).translate(0, 0, -0.02), cryo: new THREE.PlaneGeometry(0.82, 0.82).rotateX(-Math.PI / 2) };
  return {
    sprayer: { parts, map: t.sprayer, normalMap: t['sprayer-n'], ormMap: t['sprayer-orm'], envMap: env },
    dressCanister(group, kind) {
      for (const child of group.children) child.visible = false;
      const blob = new THREE.Mesh(blobGeo[kind], blobMat);
      blob.position.y = 0.006;
      blob.renderOrder = -1;
      group.add(cylinders[kind].clone(), blob);
    },
  };
}
