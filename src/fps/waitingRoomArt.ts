import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { WaitingRoomSlots } from './clinicBuilder';
import type { SprayerArt } from './sprayerArt';
import { buildFittings } from './waitingRoomFittings';
import layout from './waitingRoomLayout.json';

/**
 * The Waiting Room's scanned look: Poly Haven models and surfaces, a baked lightmap for the shell and a
 * reflection probe shot inside the room. Everything loads together after the code-made room is up; if any
 * file fails, nothing is swapped and that room stays. The files come from scripts/waiting-room/.
 */

const DIR = `${import.meta.env.BASE_URL}assets/waiting-room/`;
/** Brightest value in the lightmap file; textures.py prints it when it writes one. */
const LIGHT_PEAK = 1.203;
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
  'chair-wood', 'chair-leather', 'chair-leather-n', 'desk', 'desk-n', 'side-table', 'pot', 'clock', 'medical-box', 'leaves', 'extinguisher', 'tank-oxygen', 'tank-cryo', 'night',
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

function blobTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(12,10,8,0.95)');
  g.addColorStop(0.5, 'rgba(12,10,8,0.8)');
  g.addColorStop(0.68, 'rgba(12,10,8,0.3)');
  g.addColorStop(1, 'rgba(12,10,8,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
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

/** Years of use over the whole floor. Red: dirt and heel marks. Green: where the wax has gone dull. */
function floorWearTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 556;
  const ctx = c.getContext('2d')!;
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
      vinyl *= 0.9 + 0.13 * gTile.w * gTile.w + 0.05 * gTile.y;
      vinyl *= mix(vec3(1.0), vec3(1.02, 0.99, 0.93), gTile.z);
      vinyl *= gTile.x * gTile.y > 0.88 ? 0.9 : 1.0;
      vec2 gap = min(inTile, 1.0 - inTile) * ${TILE};
      vec2 px = fwidth(tp) * ${TILE};
      vec2 line = (1.0 - smoothstep(vec2(0.0006), vec2(0.0012) + px, gap)) * min(vec2(1.0), 0.0026 / (px + 0.0012));
      gJoint = max(line.x, line.y);
      vec2 wuv = (vRoomPos.xz - uBoxMin.xz) / (uBoxMax.xz - uBoxMin.xz);
      gWear = texture2D(uWear, wuv).rgb;
      vinyl *= 1.0 - vec3(0.5, 0.54, 0.6) * gWear.r;
      vinyl = mix(vinyl, vinyl * 0.42, gJoint * 0.8);
      diffuseColor.rgb *= vinyl;`)
    .replace('#include <roughnessmap_fragment>', /* glsl */ `
      float roughnessFactor = clamp(roughness + 0.42 * gWear.g + 0.05 * (gTile.z - 0.5) + 0.3 * gJoint, 0.05, 1.0);`)
    .replace('#include <normal_fragment_maps>', /* glsl */ `
      {
        vec2 lean = (gTile.xw - 0.5) * 0.011;
        // Mop-on wax is never quite flat
        lean += 0.0035 * vec2(sin(vRoomPos.x * 9.1 + 3.0 * sin(vRoomPos.z * 5.3)), sin(vRoomPos.z * 8.3 + 3.0 * sin(vRoomPos.x * 6.1)));
        normal = normalize(normal + (viewMatrix * vec4(lean.x, 0.0, lean.y, 0.0)).xyz);
      }`);
}

/** Shell surfaces take the bake instead of the flat ambient fill, and only a little of the live lights. */
function bakeLit(mat: THREE.MeshStandardMaterial, light: THREE.Texture, wear?: THREE.Texture): void {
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
    if (wear) layTiles(shader, wear);
  };
  mat.customProgramCacheKey = () => (wear ? 'waiting-floor' : 'waiting-shell');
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
  const add = (geos: THREE.BufferGeometry[], params: THREE.MeshStandardMaterialParameters, wear?: THREE.Texture): THREE.Mesh => {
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
    map: chips, color: 0xd9d4ca, roughness: 0.15, metalness: 0, envMapIntensity: 2.1,
  }, floorWearTexture());

  const paint = new THREE.Color(0xdedacf);
  const dado = new THREE.Color(0x5f7a72);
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
      wallGeos.push(mapToShell(g, rect, [2.2, 2.2], colour));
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
    map: t.plaster, normalMap: t['plaster-n'], normalScale: new THREE.Vector2(0.5, 0.5), vertexColors: true, roughness: 0.72, metalness: 0,
  });
  add(trimGeos, { map: t.oak, color: OAK_STAIN, roughness: 0.42, metalness: 0 });
  add(coveGeos, { color: 0x2b2d2c, roughness: 0.5, metalness: 0 });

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
    wall_clock: std({ map: t.clock, roughness: 0.4 }),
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
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Desk screens, guard glass, magazines and other small things no model covers. */
function buildDressing(t: Tex, slots: WaitingRoomSlots): THREE.Group {
  const group = new THREE.Group();
  const plastic = new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.55 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9bcbd, roughness: 0.34, metalness: 0.9 });
  const oak = new THREE.MeshStandardMaterial({ map: t.oak, color: OAK_STAIN, roughness: 0.45 });
  const paper = new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.92 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x8fb0a6, map: smudgeTexture(), roughness: 0.03, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const add = (geos: THREE.BufferGeometry[], mat: THREE.Material): void => {
    group.add(new THREE.Mesh(merge(geos), mat));
    for (const g of geos) g.dispose();
  };
  const TOP = 0.736;
  const dark: THREE.BufferGeometry[] = [];
  const screens: THREE.BufferGeometry[] = [];
  const metal: THREE.BufferGeometry[] = [];
  const panes: THREE.BufferGeometry[] = [];
  const rims: THREE.BufferGeometry[] = [];
  for (const [x, turn] of [[11.75, 0.16], [13.15, -0.12]] as const) {
    const put = (g: THREE.BufferGeometry, y: number, z: number): THREE.BufferGeometry => g.translate(0, y, z).rotateY(turn).translate(x, TOP, 21.58);
    dark.push(
      put(new RoundedBoxGeometry(0.54, 0.33, 0.026, 2, 0.008), 0.31, 0),
      put(new RoundedBoxGeometry(0.3, 0.2, 0.03, 2, 0.012), 0.3, 0.024),
      put(new RoundedBoxGeometry(0.055, 0.2, 0.022, 1, 0.006), 0.11, 0.04),
      put(new THREE.CylinderGeometry(0.105, 0.115, 0.014, 24), 0.007, 0.03),
      put(new RoundedBoxGeometry(0.43, 0.018, 0.13, 1, 0.006), 0.012, -0.26),
    );
    screens.push(put(new THREE.PlaneGeometry(0.51, 0.3).rotateY(Math.PI), 0.31, -0.0145));
  }
  for (const x of [11.02, 12.4, 13.78]) {
    panes.push(new THREE.PlaneGeometry(1.3, 0.62).translate(x, TOP + 0.35, 21.945));
    // Float glass shows its thickness as a green line round the cut edge
    for (const s of [-1, 1]) {
      rims.push(new THREE.BoxGeometry(1.3, 0.006, 0.01).translate(x, TOP + 0.35 + s * 0.31, 21.94), new THREE.BoxGeometry(0.006, 0.62, 0.01).translate(x + s * 0.65, TOP + 0.35, 21.94));
      // Two cheeks and a grub screw pinch the pane to the counter
      for (const c of [-1, 1]) metal.push(new RoundedBoxGeometry(0.044, 0.062, 0.012, 1, 0.003).translate(x + s * 0.48, TOP + 0.035, 21.94 + c * 0.0115));
      metal.push(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 20).translate(x + s * 0.48, TOP + 0.004, 21.94), new THREE.CylinderGeometry(0.007, 0.007, 0.034, 10).rotateX(Math.PI / 2).translate(x + s * 0.48, TOP + 0.042, 21.94));
    }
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
  add(dark, plastic);
  add(metal, steel);
  add(front, calmLiveLight(oak));
  add(casing, roomLit(new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.5 })));
  add(leaves, roomLit(new THREE.MeshStandardMaterial({ map: brushedDoorTexture(), roughness: 0.42, metalness: 0.7 })));
  add(sheets, paper);
  add(panes, glass);
  add(rims, roomLit(new THREE.MeshStandardMaterial({ color: 0x2c4a40, roughness: 0.15 })));
  group.add(new THREE.Mesh(merge(screens), slots.screenMat));

  slots.magazineMats.forEach((mat, i) => {
    for (const [x, z, r, y] of [[[3.26, 22.86, 0.25, 0], [3.9, 22.97, -0.5, 0]], [[3.32, 22.93, -0.18, 1], [3.82, 22.86, 0.9, 1]]][i] ?? []) {
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.007, 0.28), mat);
      mag.position.set(x, 0.55 * 0.88 + 0.004 + y * 0.007, z);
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
  const y = room.height;
  for (const [n, [x, z]] of troffers.at.entries()) {
    const level = troffers.level[n];
    for (const s of [-1, 1]) {
      frames.push(new THREE.BoxGeometry(troffers.w, 0.02, 0.03).translate(x, y - 0.012, z + s * (troffers.d / 2 - 0.015)));
      frames.push(new THREE.BoxGeometry(0.03, 0.02, troffers.d).translate(x + s * (troffers.w / 2 - 0.015), y - 0.012, z));
    }
    panels[level < 0.3 ? 2 : level < 0.7 ? 1 : 0].push(new THREE.PlaneGeometry(troffers.w - 0.05, troffers.d - 0.05).rotateX(Math.PI / 2).translate(x, y - 0.01, z));
  }
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d9d4c8';
  ctx.fillRect(0, 0, 128, 64);
  // Two tubes glowing through the prismatic cover
  for (const ty of [20, 44]) {
    const g = ctx.createLinearGradient(0, ty - 15, 0, ty + 15);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, ty - 15, 128, 30);
  }
  const cover = new THREE.CanvasTexture(c);
  cover.colorSpace = THREE.SRGBColorSpace;
  // Fresh tubes, one pair on its way out, one all but dead
  const lamps = [[1, 0.95, 0.86, 2.6], [1, 0.86, 0.68, 1.25], [1, 0.7, 0.45, 0.32]].map(([r, g, b, power]) => new THREE.MeshStandardMaterial({
    color: 0x222222, roughness: 0.6, emissive: new THREE.Color(r, g, b).multiplyScalar(power), emissiveMap: cover, emissiveIntensity: 0.36,
  }));
  slots.rig.emissivePanels.push(...[...lamps].reverse());
  group.add(
    new THREE.Mesh(merge(frames), new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 0.5 })),
    ...lamps.map((lamp, i) => new THREE.Mesh(merge(panels[i]), lamp)),
  );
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

  const shell = buildShell(t, anisotropy);
  const mats = propMaterials(t);
  const props = buildProps(parts, mats);
  const dressing = buildDressing(t, slots);
  const art = new THREE.Group();
  const fittings = buildFittings(slots, { oak: t.oak, night: t.night }, OAK_STAIN, anisotropy);
  for (const m of fittings.reflective) if (m instanceof THREE.MeshStandardMaterial) roomLit(m);
  art.add(shell, props, dressing, fittings.group, buildTroffers(slots));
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
  // The only new footprint: filing cabinets flush in the north-east corner, off every route
  slots.addCollider('waiting_cabinet', 17.9, 17.94, 1.14, 0.5);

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

  const tankGeo = parts.get('propane_tank')!;
  const tankMat = (map: THREE.Texture): THREE.MeshStandardMaterial =>
    roomLit(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.4, metalness: 0.15, envMap: env }));
  const tankMats = { oxygen: tankMat(t['tank-oxygen']), cryo: tankMat(t['tank-cryo']) };
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, toneMapped: false });
  const blobGeo = new THREE.PlaneGeometry(0.86, 0.86).rotateX(-Math.PI / 2);
  return {
    sprayer: { parts, map: t.sprayer, normalMap: t['sprayer-n'], ormMap: t['sprayer-orm'], envMap: env },
    dressCanister(group, kind) {
      for (const child of group.children) child.visible = false;
      const tank = new THREE.Mesh(tankGeo, tankMats[kind]);
      const [sx, sy, sz] = layout.canister.scale;
      tank.scale.set(sx, sy, sz);
      const blob = new THREE.Mesh(blobGeo, blobMat);
      blob.position.y = 0.006;
      group.add(tank, blob);
    },
  };
}
