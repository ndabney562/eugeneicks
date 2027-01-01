import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { WaitingRoomSlots } from './clinicBuilder';
import layout from './waitingRoomLayout.json';
import { letterTexture, PrintSheet, soakerSign } from './waitingRoomPrint';

/**
 * Everything screwed, taped or standing against the Waiting Room's walls: signs, framed prints, the
 * television, safety kit, filing cabinets. Built as real thicknesses with printed faces; only the screen,
 * the exit signs and two pilot lamps give off light.
 */

const { room, elevator } = layout;
/** Plaster stands this far off the room's bounds. */
const SKIN = 0.005;
const NORTH = 0;
const SOUTH = Math.PI;
const WEST = Math.PI / 2;
const EAST = -Math.PI / 2;

type Mats = ReturnType<typeof materials>;
type MatName = keyof Mats;

function shadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  // A shadow with its caster drawn off the canvas
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetX = 300;
  ctx.fillStyle = '#000';
  ctx.fillRect(-300 + 24, 24, 80, 80);
  return new THREE.CanvasTexture(c);
}

/** Soft additive halo: a blurred rounded rectangle, white, for lamp bleed on the wall or ceiling around a fitting. */
export function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.shadowColor = '#fff';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetX = 300;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(-300 + 34, 40, 60, 48, 14);
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Vision panes: a faint smoked tint with two broad diagonal reflections from the ceiling lamps. */
function sheenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(24,30,31,0.3)';
  ctx.fillRect(0, 0, 128, 256);
  for (const [at, wide, alpha] of [[70, 46, 0.2], [150, 14, 0.26], [200, 30, 0.1]] as const) {
    const g = ctx.createLinearGradient(0, at - wide, 0, at + wide);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.translate(64, 128);
    ctx.transform(1, -0.9, 0, 1, 0, 0);
    ctx.translate(-64, -128);
    ctx.fillStyle = g;
    ctx.fillRect(-200, at - wide, 528, wide * 2);
    ctx.restore();
  }
  // Brighter cut edge round the pane
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, 125, 253);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function materials(print: THREE.Texture, broadcast: THREE.Texture, oak: THREE.Texture, oakStain: number, anisotropy: number) {
  const std = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ metalness: 0, ...p });
  const letters = letterTexture(anisotropy, false);
  return {
    white: std({ color: 0xd8d5cb, roughness: 0.42 }),
    steel: std({ color: 0xb2b4b3, roughness: 0.36, metalness: 0.92 }),
    black: std({ color: 0x141516, roughness: 0.42 }),
    red: std({ color: 0x8f1d16, roughness: 0.36 }),
    enamel: std({ color: 0xa8a493, roughness: 0.46, metalness: 0.1 }),
    board: std({ color: 0xb9b8ae, roughness: 0.5 }),
    seam: std({ color: 0x3b3a34, roughness: 0.8 }),
    oak: std({ map: oak, color: oakStain, roughness: 0.42 }),
    paperEdge: std({ color: 0xdcd6c6, roughness: 0.9 }),
    print: std({ map: print, roughness: 0.62 }),
    /** Behind a pane: the print under a clean reflection. */
    glazed: std({ map: print, roughness: 0.09 }),
    glass: std({ map: sheenTexture(), roughness: 0.05, transparent: true, depthWrite: false }),
    /** LED exit face: the print's letters burn well past white so the bloom picks them up. */
    lit: std({ map: print, color: 0x8a948e, emissive: 0xffffff, emissiveMap: print, emissiveIntensity: 2.3, roughness: 0.2 }),
    exitGlow: new THREE.MeshBasicMaterial({
      map: haloTexture(), color: 0x2cff8a, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }),
    screen: std({ color: 0x050607, emissive: 0xffffff, emissiveMap: broadcast, emissiveIntensity: 0.68, roughness: 0.08 }),
    pilot: std({ color: 0x0c3a1e, emissive: 0x39c26a, emissiveIntensity: 0.8, roughness: 0.3 }),
    letterEdge: std({ color: 0x9a9c9a, map: letters, alphaTest: 0.5, roughness: 0.34, metalness: 0.85, side: THREE.DoubleSide }),
    // Blended, so the front keeps a smooth outline
    letterFace: std({ color: 0x1f5a52, map: letters, alphaTest: 0.04, transparent: true, roughness: 0.22 }),
    letterShadow: new THREE.MeshBasicMaterial({ color: 0x000000, map: letterTexture(anisotropy, true), transparent: true, opacity: 0.55, depthWrite: false }),
    shadow: new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, opacity: 0.34, depthWrite: false }),
    vent: std({ color: 0x6d6a61, roughness: 0.75 }),
  };
}

/** Collects geometry per material; `at` sets the spot the next pieces hang from, with +z out into the room. */
class Kit {
  private readonly bins = new Map<MatName, THREE.BufferGeometry[]>();
  private readonly frame = new THREE.Matrix4();

  at(x: number, y: number, z: number, rotY: number): this {
    this.frame.makeRotationY(rotY).setPosition(x, y, z);
    return this;
  }

  /** A spot on one of the four walls, `along` it in room coordinates. */
  wall(side: number, along: number, y: number): this {
    if (side === NORTH) return this.at(along, y, room.north + SKIN, side);
    if (side === SOUTH) return this.at(along, y, room.south - SKIN, side);
    if (side === WEST) return this.at(room.west + SKIN, y, along, side);
    return this.at(room.east - SKIN, y, along, side);
  }

  add(mat: MatName, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.translate(x, y, z).applyMatrix4(this.frame);
    if (!this.bins.has(mat)) this.bins.set(mat, []);
    this.bins.get(mat)!.push(g);
    return this;
  }

  /** A rounded box standing on the wall: its back is at `z`. */
  box(mat: MatName, w: number, h: number, d: number, x = 0, y = 0, z = 0, r = 0.004): this {
    const round = Math.min(r, w / 2.2, h / 2.2, d / 2.2);
    return this.add(mat, new RoundedBoxGeometry(w, h, d, 2, round), x, y, z + d / 2);
  }

  /** Soft contact shadow on the wall behind a w by h thing, thrown down a little by the ceiling lamps. */
  shade(w: number, h: number, spread = 0.05): this {
    return this.add('shadow', new THREE.PlaneGeometry((w + spread) * 1.6, (h + spread) * 1.6), 0, -spread * 0.55, 0.0015);
  }

  screw(x: number, y: number, z: number): this {
    return this.add('steel', new THREE.CylinderGeometry(0.0045, 0.0052, 0.003, 10).rotateX(Math.PI / 2), x, y, z);
  }

  flush(parent: THREE.Object3D, mats: Mats): void {
    for (const [name, geos] of this.bins) {
      const mesh = new THREE.Mesh(mergeGeometries(geos, false)!, mats[name]);
      for (const g of geos) g.dispose();
      if (name === 'shadow' || name === 'letterShadow') mesh.renderOrder = -1;
      if (name === 'exitGlow' || name === 'glass') mesh.renderOrder = 2;
      parent.add(mesh);
    }
    this.bins.clear();
  }
}

function plate(k: Kit, sheet: PrintSheet, cell: string, w: number, h: number, y = 0, x = 0, z = 0): void {
  k.box('steel', w + 0.012, h + 0.012, 0.007, x, y, z, 0.002).add('print', sheet.face(cell, w, h), x, y, z + 0.0078);
  for (const s of [-1, 1]) k.screw(x + s * (w / 2 - 0.012), y, z + 0.0085);
}

/** Paper held by tape: a hair off the surface, with its lower corners lifting. */
function taped(k: Kit, sheet: PrintSheet, cell: string, w: number, h: number, x = 0, y = 0, z = 0, tilt = 0.02): void {
  const curl = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const [px, py] = [p.getX(i) / w, p.getY(i) / h];
      p.setZ(i, 0.0015 + 0.013 * Math.max(0, -py - 0.1) ** 2 * 4 * (0.4 + Math.abs(px + 0.2)));
    }
    g.computeVertexNormals();
    return g.rotateZ(tilt);
  };
  const face = sheet.face(cell, w, h);
  const fine = new THREE.PlaneGeometry(w, h, 6, 8);
  const [from, to] = [face.getAttribute('uv') as THREE.BufferAttribute, fine.getAttribute('uv') as THREE.BufferAttribute];
  for (let i = 0; i < to.count; i++) {
    to.setXY(i, THREE.MathUtils.lerp(from.getX(2), from.getX(3), to.getX(i)), THREE.MathUtils.lerp(from.getY(2), from.getY(0), to.getY(i)));
  }
  k.add('shadow', new THREE.PlaneGeometry((w + 0.01) * 1.6, (h + 0.01) * 1.6).rotateZ(tilt), x + 0.002, y - 0.008, z + 0.001);
  k.add('print', curl(fine), x, y, z);
}

function framed(k: Kit, sheet: PrintSheet, cell: string, w: number, h: number, wood: MatName): void {
  const b = 0.028;
  k.shade(w + b * 2, h + b * 2, 0.06);
  for (const s of [-1, 1]) {
    k.box(wood, w + b * 2, b, 0.03, 0, s * (h / 2 + b / 2), 0, 0.003);
    k.box(wood, b, h, 0.03, s * (w / 2 + b / 2), 0, 0, 0.003);
  }
  k.add('glazed', sheet.face(cell, w, h), 0, 0, 0.018);
}

/** What stands behind a door's panes: half width, height, depth, and how strongly its lamps burn. */
const BEYOND = {
  hall: { size: [1.5, 2.75, 13], lamp: [0.82, 0.95, 1], power: 0.64, stairs: 0 },
  stairs: { size: [1.15, 4.6, 4.6], lamp: [1, 0.82, 0.56], power: 0.34, stairs: 1 },
  xray: { size: [2.4, 2.75, 6], lamp: [0.62, 0.82, 1], power: 0.2, stairs: 0 },
  bay: { size: [3.2, 3.4, 9], lamp: [1, 0.62, 0.32], power: 0.16, stairs: 0 },
} as const;

/** Traces a plain clinic space behind the pane per pixel, so it shifts with the player's eye like a real one. */
function beyondMaterial(kind: keyof typeof BEYOND, floorY: number): THREE.ShaderMaterial {
  const b = BEYOND[kind];
  return new THREE.ShaderMaterial({
    uniforms: {
      uSize: { value: new THREE.Vector3(...b.size) },
      uLamp: { value: new THREE.Color(...b.lamp).multiplyScalar(b.power) },
      uStairs: { value: b.stairs },
      uFloor: { value: floorY },
    },
    vertexShader: /* glsl */ `
      varying vec3 vAt, vEye;
      void main() {
        vAt = position;
        vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSize, uLamp;
      uniform float uStairs, uFloor;
      varying vec3 vAt, vEye;
      const float GAP = 3.2;
      float inside(float v, float lo, float hi, float soft) {
        return smoothstep(lo - soft, lo + soft, v) * (1.0 - smoothstep(hi - soft, hi + soft, v));
      }
      // Lamps sit every GAP metres along the ceiling; the second is out
      float lampAt(vec3 p, float soft) {
        float n = floor(p.z / GAP), at = fract(p.z / GAP) - 0.5;
        return inside(p.x, -0.3, 0.3, soft) * inside(at * GAP, -0.6, 0.6, soft) * (n == 1.0 ? 0.03 : 1.0);
      }
      float lightOn(vec3 p) {
        float sum = 0.022;
        for (int i = 0; i < 5; i++) {
          float z = (float(i) + 0.5) * GAP;
          if (i == 1 || z > uSize.z + 0.5) continue;
          vec3 to = vec3(0.0, uSize.y, z) - p;
          float d2 = dot(to, to);
          sum += 2.1 / (1.0 + 1.1 * d2 + 0.22 * d2 * d2);
        }
        return sum;
      }
      void main() {
        // Into the space: x across, y up from its floor, z away from the pane
        vec3 d = normalize((vAt - vEye) * vec3(1.0, 1.0, -1.0));
        d.z = max(d.z, 0.02);
        vec3 o = vec3(vAt.x, vAt.y - uFloor, 0.0);
        vec3 inv = 1.0 / (d + vec3(1e-5));
        vec3 far = max((vec3(uSize.x, uSize.y, uSize.z) - o) * inv, (vec3(-uSize.x, 0.0, 0.0) - o) * inv);
        float t = min(min(far.x, far.y), far.z);
        vec3 p = o + d * t;
        float soft = 0.006 + 0.0035 * t;
        vec3 paint = mix(vec3(0.16, 0.22, 0.2), vec3(0.66, 0.63, 0.55), smoothstep(0.98 - soft, 0.98 + soft, p.y));
        paint = mix(paint, vec3(0.16, 0.09, 0.05), inside(p.y, 0.93, 1.03, soft));
        paint *= 1.0 - 0.8 * (1.0 - smoothstep(0.1 - soft, 0.1 + soft, p.y));
        vec3 c;
        if (t == far.y) {
          if (d.y < 0.0) {
            vec2 tile = abs(fract(p.xz / 0.305) - 0.5);
            c = vec3(0.5, 0.48, 0.42) * (0.92 + 0.08 * step(0.5, fract(sin(dot(floor(p.xz / 0.305), vec2(12.9, 78.2))) * 437.5)));
            c *= 1.0 - 0.35 * smoothstep(0.5 - 0.01 - soft, 0.5, max(tile.x, tile.y)) / (1.0 + 0.4 * t);
            c *= lightOn(p) * uLamp;
            // Waxed: the lamps lie in it, smeared toward the eye
            float up = uSize.y / max(-d.y, 0.02);
            c += uLamp * lampAt(p + vec3(d.x, -d.y, d.z) * up, 0.28) * (0.1 + 0.5 * pow(1.0 + d.y, 4.0));
          } else {
            vec2 grid = abs(fract(p.xz / vec2(0.6, 0.6)) - 0.5);
            c = vec3(0.6, 0.59, 0.54) * (1.0 - 0.3 * smoothstep(0.47 - soft, 0.49, max(grid.x, grid.y)) / (1.0 + 0.25 * t));
            c *= (0.16 + 0.5 * lightOn(p)) * uLamp;
            c = mix(c, uLamp * 5.0, uStairs > 0.5 ? 0.0 : lampAt(p, soft));
          }
        } else if (t == far.x) {
          // Side rooms, their doors shut
          float at = fract((p.z + 0.7) / 2.7) * 2.7 - 1.35;
          float frame = inside(at, -0.54, 0.54, soft) * (1.0 - smoothstep(2.12 - soft, 2.12 + soft, p.y)) * (1.0 - uStairs);
          float leaf = inside(at, -0.46, 0.46, soft) * (1.0 - smoothstep(2.05 - soft, 2.05 + soft, p.y));
          vec3 door = mix(vec3(0.3, 0.29, 0.26), vec3(0.3, 0.17, 0.09), leaf);
          door = mix(door, vec3(0.03, 0.04, 0.045), inside(at, 0.12, 0.32, soft) * inside(p.y, 1.2, 1.8, soft));
          c = mix(paint, door, frame) * lightOn(p) * uLamp;
        } else {
          float leaf = inside(abs(p.x), 0.02, 0.9, soft) * (1.0 - smoothstep(2.1 - soft, 2.1 + soft, p.y)) * (1.0 - uStairs);
          vec3 door = mix(vec3(0.3, 0.17, 0.09), vec3(0.05, 0.07, 0.08), inside(abs(p.x), 0.2, 0.7, soft) * inside(p.y, 1.15, 1.85, soft));
          c = mix(paint, door, leaf) * lightOn(p) * uLamp;
        }
        if (uStairs > 0.5) {
          // One flight going up and away, with a rail down the right
          for (int i = 0; i < 12; i++) {
            float z = 1.0 + 0.28 * float(i), y = 0.17 * float(i);
            float a = z / d.z;
            vec3 q = o + d * a;
            if (a < t && q.y >= y && q.y < y + 0.17) {
              t = a;
              c = vec3(0.3, 0.29, 0.26) * mix(1.0, 0.25, inside(q.y, y + 0.135, y + 0.18, 0.008)) * lightOn(vec3(q.xy, 1.6)) * uLamp;
            }
            a = (y + 0.17 - o.y) / min(d.y, -1e-4);
            q = o + d * a;
            if (d.y < 0.0 && a < t && q.z >= z && q.z < z + 0.28) {
              t = a;
              c = vec3(0.44, 0.42, 0.37) * mix(1.0, 0.3, 1.0 - smoothstep(0.03, 0.045, q.z - z)) * lightOn(vec3(q.xy, 1.6)) * uLamp;
            }
          }
          float a = (0.98 - o.x) / d.x;
          vec3 q = o + d * a;
          float line = q.y - 0.92 - max(0.0, q.z - 1.0) * 0.607;
          if (a > 0.0 && a < t && q.z > 0.5) c = mix(c, vec3(0.2, 0.19, 0.17) * uLamp * 2.0, inside(line, -0.022, 0.022, 0.005));
        }
        c = mix(c, uLamp * 0.07, 1.0 - exp(-0.045 * t));
        // Wire cast in the glass, and years of wiping
        vec2 mesh = abs(fract(vec2(vAt.x + vAt.y, vAt.x - vAt.y) / 0.036) - 0.5);
        vec2 px = fwidth(vec2(vAt.x + vAt.y, vAt.x - vAt.y)) / 0.036;
        vec2 wire = smoothstep(0.5 - 0.022 - px, vec2(0.5), mesh) * min(vec2(1.0), 0.05 / (px + 0.02));
        c = mix(c, vec3(0.05, 0.05, 0.047), 0.55 * max(wire.x, wire.y));
        c += vec3(0.012, 0.012, 0.011);
        gl_FragColor = vec4(c * 2.2, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function buildDoors(slots: WaitingRoomSlots, sheet: PrintSheet, mats: Mats): void {
  slots.doors.forEach((door, i) => {
    const turn = door.roomSide === 1 ? 0 : Math.PI;
    const leaf = new Kit().at(0, 0, 0, turn);
    const z = door.leafDepth / 2;
    const mid = door.leafWidth / 2 + 0.0225;
    plate(leaf, sheet, `door${i}-plate`, 0.42, 0.15, -0.13, -mid, z);
    taped(leaf, sheet, `door${i}-note`, 0.21, 0.272, mid + 0.02, -0.16, z + 0.001, i % 2 ? 0.025 : -0.03);
    // The view through the panes, behind a sheet of real reflections
    const kind = door.label.startsWith('HALL') ? 'hall' : door.label.startsWith('UP') ? 'stairs' : door.label.startsWith('AMB') ? 'bay' : 'xray';
    const beyond = beyondMaterial(kind, -door.leaf.position.y);
    for (const s of [-1, 1]) {
      const pane = new THREE.PlaneGeometry(door.leafWidth * 0.66, 0.86);
      const x = s * mid;
      const view = new THREE.Mesh(pane.clone().translate(x, 0.6, z + 0.006), beyond);
      const holder = new THREE.Group();
      holder.rotation.y = turn;
      holder.add(view);
      door.leaf.add(holder);
      leaf.add('glass', pane, x, 0.6, z + 0.0085);
    }
    leaf.flush(door.leaf, mats);

    const frame = new Kit().at(0, 0, 0, turn);
    // Magnetic lock under the header, its pilot lamp still wired to the clinic
    frame.box('steel', 0.52, 0.06, 0.05, 0, 2.578, z + 0.022, 0.004);
    frame.box('black', 0.05, 0.03, 0.004, 0.18, 2.578, z + 0.071, 0.001);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), door.lockLamp);
    lamp.position.set(0.18, 2.578, z + 0.0755).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
    door.frame.add(lamp);
    // Ribbed threshold
    const span = door.leafWidth * 2;
    frame.box('steel', span, 0.007, 0.2, 0, 0.0045, -0.1, 0.002);
    for (let r = -3; r <= 3; r++) frame.box('steel', span, 0.004, 0.007, 0, 0.0095, r * 0.026 - 0.0035, 0.001);
    // Exit sign: moulded housing with a stencil face
    const hall = door.label.startsWith('HALL');
    const ex = hall ? 1.12 : 0;
    const face = door.frameDepth / 2;
    frame.add('exitGlow', new THREE.PlaneGeometry(0.95, 0.62), ex, 2.82, face + 0.004);
    frame.box('white', 0.36, 0.225, 0.052, ex, 2.835, face, 0.012);
    frame.add('lit', sheet.face('exit', 0.3, 0.178), ex, 2.838, face + 0.0528);
    frame.box('pilot', 0.006, 0.006, 0.003, ex + 0.155, 2.74, face + 0.051, 0.001);
    if (hall) plate(frame, sheet, 'directory', 1.45, 0.261, 2.83, -0.42, face);
    frame.flush(door.frame, mats);
  });
}

function buildWalls(k: Kit, sheet: PrintSheet): void {
  // Clinic name: cut letters standing off the wall on pins
  k.wall(NORTH, 15.1, 2.42);
  const sign = (): THREE.BufferGeometry => new THREE.PlaneGeometry(3.05, 0.7625);
  k.add('letterShadow', sign(), 0.006, -0.022, 0.001);
  for (let i = 0; i < 12; i++) k.add('letterEdge', sign(), 0, 0, 0.016 + i * 0.0018);
  k.add('letterFace', sign(), 0, 0, 0.0368);

  // Television on a wall arm
  k.wall(NORTH, 5.1, 2.05).shade(1.26, 0.73, 0.1).box('black', 0.42, 0.3, 0.05, 0, 0, 0);
  k.box('black', 1.29, 0.756, 0.034, 0, 0, 0.045, 0.008);
  k.add('screen', new THREE.PlaneGeometry(1.24, 0.6975), 0, 0.009, 0.0802);
  // Raised bezel round a sunk screen, a bright metal trim inside it, and a chin with a badge plate
  for (const s of [-1, 1]) {
    k.box('black', 0.024, 0.756, 0.014, s * 0.633, 0, 0.077, 0.004).box('steel', 0.0035, 0.7, 0.003, s * 0.6195, 0.009, 0.0805, 0.001);
    k.box('steel', 1.24, 0.0035, 0.003, 0, 0.009 + s * 0.349, 0.0805, 0.001);
  }
  k.box('black', 1.29, 0.019, 0.014, 0, 0.3685, 0.077, 0.004).box('black', 1.29, 0.036, 0.014, 0, -0.36, 0.077, 0.004);
  k.box('steel', 0.07, 0.009, 0.002, 0, -0.36, 0.0905, 0.001);
  k.box('pilot', 0.006, 0.003, 0.002, 0.58, -0.36, 0.0905, 0.001);
  // Extinguishers on their brackets (waitingRoomArt.ts hangs them): the shade they throw on the plaster
  for (const [x, y, z, rot] of layout.props.korean_fire_extinguisher_01) k.wall(rot, rot === NORTH ? x : z, y + 0.33).shade(0.2, 0.62, 0.05);

  framed(k.wall(NORTH, 1.6, 1.72), sheet, 'hands', 0.63, 0.84, 'black');
  framed(k.wall(NORTH, 3.0, 1.72), sheet, 'copay', 0.63, 0.84, 'black');
  framed(k.wall(SOUTH, 10.75, 1.72), sheet, 'hillsA', 0.6, 0.785, 'oak');
  framed(k.wall(SOUTH, 12.15, 1.72), sheet, 'hillsB', 0.6, 0.785, 'oak');
  framed(k.wall(SOUTH, 13.55, 1.72), sheet, 'hillsC', 0.6, 0.785, 'oak');
  framed(k.wall(WEST, 18.5, 1.72), sheet, 'hillsC', 0.5, 0.654, 'oak');

  // Notice board
  k.wall(EAST, 20.1, 1.68).shade(1.3, 0.9, 0.05).add('print', sheet.face('cork', 1.26, 0.84), 0, 0, 0.012);
  for (const s of [-1, 1]) {
    k.box('steel', 1.3, 0.024, 0.022, 0, s * 0.431, 0, 0.002).box('steel', 0.024, 0.84, 0.022, s * 0.638, 0, 0, 0.002);
  }

  // Leaflets in a clear wall rack
  k.wall(SOUTH, 6.0, 1.5).shade(0.62, 0.62, 0.05).box('black', 0.6, 0.62, 0.012, 0, 0, 0, 0.004);
  const leaflets = ['broA', 'broB', 'broC', 'broD', 'broB', 'broA'];
  leaflets.forEach((cell, i) => {
    const [x, y] = [((i % 3) - 1) * 0.19, i < 3 ? 0.15 : -0.16];
    k.box('paperEdge', 0.1, 0.205, 0.016 - (i % 2) * 0.007, x, y + 0.01, 0.018, 0.001);
    k.add('print', sheet.face(cell, 0.1, 0.205), x, y + 0.01, 0.0347 - (i % 2) * 0.007);
    k.box('black', 0.17, 0.012, 0.045, x, y - 0.1, 0.012, 0.002).box('black', 0.17, 0.05, 0.003, x, y - 0.075, 0.054, 0.001);
  });

  // Hand gel by the main entrance, and by the hall door
  for (const [side, x] of [[SOUTH, 9.75], [NORTH, 6.15]] as const) {
    k.wall(side, x, 1.24).shade(0.13, 0.27, 0.03).box('white', 0.125, 0.265, 0.1, 0, 0, 0, 0.024);
    k.box('black', 0.07, 0.1, 0.004, 0, 0.035, 0.0985, 0.002).box('black', 0.05, 0.018, 0.03, 0, -0.13, 0.05, 0.004);
    k.box('white', 0.13, 0.012, 0.1, 0, -0.3, 0, 0.004);
  }

  // Defibrillator case
  k.wall(NORTH, 10.4, 1.42).shade(0.36, 0.42, 0.07).box('white', 0.35, 0.41, 0.15, 0, 0, 0, 0.016);
  k.box('seam', 0.318, 0.378, 0.002, 0, 0, 0.1488, 0.001).box('white', 0.31, 0.37, 0.008, 0, 0, 0.149, 0.003);
  k.add('glazed', sheet.face('aed', 0.2, 0.2), 0, 0.045, 0.1578);
  k.box('red', 0.02, 0.1, 0.02, 0.125, -0.11, 0.156, 0.006).box('pilot', 0.007, 0.007, 0.003, -0.12, -0.14, 0.156, 0.001);
  plate(k, sheet, 'aed', 0.17, 0.17, 0.36);

  // Framed panel behind the wall dispenser's sign
  k.wall(NORTH, 12.25, 1.66).shade(1.52, 0.86, 0.05).box('board', 1.5, 0.84, 0.008, 0, 0, -0.004, 0.002);
  for (const s of [-1, 1]) {
    k.box('steel', 1.524, 0.016, 0.014, 0, s * 0.42, 0, 0.002).box('steel', 0.016, 0.84, 0.014, s * 0.754, 0, 0, 0.002);
    for (const e of [-1, 1]) k.screw(s * 0.71, e * 0.385, 0.0055);
  }

  // Fire strobe: the clinic flashes its lens
  k.wall(NORTH, 10.2, 2.43).shade(0.12, 0.15, 0.03).box('red', 0.115, 0.145, 0.036, 0, 0, 0, 0.008);
  k.add('print', sheet.face('fire', 0.034, 0.096), -0.034, 0, 0.0366).box('steel', 0.05, 0.1, 0.008, 0.02, 0, 0.034, 0.002);

  // Main entrance
  k.wall(SOUTH, 8.2, 2.66);
  plate(k, sheet, 'entrance', 0.96, 0.1755);
  taped(k.wall(SOUTH, 6.93, 1.62), sheet, 'closed', 0.22, 0.28, 0, 0, 0, 0.03);

  // Lift: name plate, call buttons, and the notice someone taped across the doors
  k.at(elevator.x0 - SKIN, 0, 26.4, EAST);
  plate(k, sheet, 'elevator', 0.42, 0.105, 2.33);
  taped(k, sheet, 'outOfService', 0.3, 0.227, -0.16, 1.5, -0.057, -0.04);
  k.box('steel', 0.1, 0.24, 0.006, -0.9, 1.12, 0, 0.002);
  for (const s of [-1, 1]) {
    k.add('black', new THREE.CylinderGeometry(0.018, 0.018, 0.006, 20).rotateX(Math.PI / 2), -0.9, 1.12 + s * 0.045, 0.007);
    k.add('white', new THREE.CylinderGeometry(0.0135, 0.0135, 0.008, 20).rotateX(Math.PI / 2), -0.9, 1.12 + s * 0.045, 0.008);
  }

  // Switches, sockets, thermostat
  for (const [side, x] of [[NORTH, 9.85], [SOUTH, 5.05], [EAST, 23.15], [WEST, 24.12]] as const) {
    k.wall(side, x, 1.2).shade(0.08, 0.12, 0.012).box('white', 0.076, 0.12, 0.006, 0, 0, 0, 0.003).box('white', 0.034, 0.066, 0.005, 0, 0, 0.005, 0.002);
  }
  for (const [side, x] of [[NORTH, 4.1], [NORTH, 13.9], [SOUTH, 11.4], [SOUTH, 15.1], [EAST, 21.3], [SOUTH, 6.5]] as const) {
    k.wall(side, x, 0.36).box('white', 0.076, 0.12, 0.006, 0, 0, 0, 0.003);
    for (const s of [-1, 1]) {
      k.box('white', 0.034, 0.03, 0.004, 0, s * 0.02, 0.005, 0.002);
      for (const e of [-1, 1]) k.box('black', 0.0025, 0.009, 0.0006, e * 0.0065, s * 0.02 + 0.002, 0.0088, 0.0002);
    }
  }
  k.wall(EAST, 22.75, 1.45).shade(0.12, 0.09, 0.02).box('white', 0.115, 0.085, 0.024, 0, 0, 0, 0.006).box('black', 0.05, 0.028, 0.002, 0, 0.012, 0.0235, 0.001);
}

/** Two lateral files with the clutter that collects on top of them. */
function buildFiles(k: Kit, sheet: PrintSheet, x: number, z: number): void {
  const [w, h, d] = [0.55, 1.33, 0.45];
  for (const s of [-1, 1]) {
    k.at(x + s * (w / 2 + 0.003), 0, z - d / 2, 0);
    k.box('enamel', w, h, d - 0.012, 0, h / 2 + 0.03, 0, 0.005).box('seam', w - 0.03, 0.05, d - 0.05, 0, 0.025, 0);
    k.box('seam', w - 0.02, h - 0.03, 0.004, 0, h / 2 + 0.03, d - 0.014, 0.001);
    for (let i = 0; i < 4; i++) {
      const y = 0.03 + 0.17 + i * 0.32;
      // One drawer never shuts all the way
      const out = s === 1 && i === 2 ? 0.045 : 0;
      k.box('enamel', w - 0.028, 0.306, 0.016 + out, 0, y, d - 0.012, 0.004);
      k.box('seam', 0.15, 0.022, 0.002, 0, y + 0.09, d + 0.0035 + out, 0.001).box('steel', 0.156, 0.008, 0.014, 0, y + 0.101, d + 0.003 + out, 0.002);
      k.box('steel', 0.092, 0.042, 0.003, 0, y + 0.036, d + 0.0035 + out, 0.001).add('print', sheet.face('label', 0.082, 0.0342), 0, y + 0.036, d + 0.0072 + out);
    }
    k.add('steel', new THREE.CylinderGeometry(0.011, 0.011, 0.008, 16).rotateX(Math.PI / 2), w / 2 - 0.05, h - 0.02, d + 0.007);
  }
  const top = h + 0.031;
  // Exam gloves
  k.at(x - 0.33, top, z + 0.05, 0.2).box('white', 0.24, 0.12, 0.12, 0, 0.06, -0.06, 0.002).add('print', sheet.face('gloves', 0.236, 0.118), 0, 0.06, 0.0605);
  // Ring binders, one fallen against the next
  const spines: [MatName, number, number][] = [['black', 0.06, 0], ['red', 0.045, 0], ['black', 0.06, 0], ['white', 0.05, 0], ['black', 0.045, -0.16]];
  let at = x + 0.06;
  for (const [mat, wide, lean] of spines) {
    k.at(at, top, z - 0.06, 0);
    k.add(mat, new RoundedBoxGeometry(wide, 0.31, 0.25, 1, 0.004).translate(0, 0.155, 0).rotateZ(-lean), lean ? 0.028 : 0, 0, 0);
    k.add('print', sheet.face('label', 0.075, 0.03).rotateZ(Math.PI / 2).translate(0, 0.2, 0.1262).rotateZ(-lean), lean ? 0.028 : 0, 0, 0);
    at += wide + 0.004;
  }
}

function buildFloorStanding(k: Kit, sheet: PrintSheet): void {
  // Pedal bin
  k.at(0.86, 0, 18.3, 0.9);
  k.add('steel', new THREE.CylinderGeometry(0.148, 0.148, 0.54, 40, 1, true), 0, 0.31);
  k.add('black', new THREE.CylinderGeometry(0.152, 0.156, 0.045, 40), 0, 0.0225).add('black', new THREE.CylinderGeometry(0.152, 0.152, 0.03, 40), 0, 0.592);
  const lid = new THREE.LatheGeometry([[0.0001, 0.05], [0.06, 0.046], [0.11, 0.033], [0.14, 0.014], [0.15, 0]].map(([r, y]) => new THREE.Vector2(r, y)).reverse(), 40);
  k.add('steel', lid, 0, 0.607).box('black', 0.07, 0.014, 0.06, 0, 0.025, 0.14, 0.004).box('black', 0.06, 0.05, 0.03, 0, 0.59, -0.17, 0.006);

  buildFiles(k, sheet, 17.9, room.north + SKIN + 0.235);

  // Dispatch radio on its stand, facing the desk
  k.at(12.6, 1.05, 25.2, Math.PI);
  k.box('oak', 0.52, 0.026, 0.48, 0, 0.013, -0.24, 0.005).box('black', 0.42, 0.07, 0.38, 0, -1.015, -0.19, 0.002);
  k.box('black', 0.36, 0.158, 0.23, 0, 0.113, -0.12, 0.01).add('print', sheet.face('dial', 0.322, 0.134), 0, 0.113, 0.1106);
  for (const s of [0, 1]) k.add('black', new THREE.CylinderGeometry(0.011, 0.013, 0.016, 20).rotateX(Math.PI / 2), 0.075 + s * 0.05, 0.066, 0.119);
  k.box('pilot', 0.006, 0.006, 0.003, 0.03, 0.066, 0.11, 0.001);
  k.add('black', new THREE.CylinderGeometry(0.0022, 0.0045, 0.36, 8), 0.145, 0.37, -0.09).add('black', new THREE.CylinderGeometry(0.009, 0.011, 0.03, 12), 0.145, 0.2, -0.09);
  // Hand microphone on a curled lead
  k.box('black', 0.055, 0.09, 0.026, -0.215, 0.075, 0.06, 0.009);
  const lead = Array.from({ length: 90 }, (_, i) => {
    const t = i / 89;
    const a = t * 26 * Math.PI;
    return new THREE.Vector3(-0.215 + 0.06 * t + 0.006 * Math.cos(a), 0.034 - 0.06 * Math.sin(t * Math.PI) * 0.1, 0.09 + 0.028 * t + 0.006 * Math.sin(a));
  });
  k.add('black', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lead), 180, 0.0018, 5));
  plate(k, sheet, 'dispatch', 0.3, 0.125, -0.2, 0, 0.21);

  // Ceiling: air grilles in the tile grid, sprinkler heads, smoke heads
  const y = room.height - 0.006;
  for (const [x, z] of [[5.0, 22.3], [9.8, 22.3], [14.6, 22.3], [5.0, 26.5], [9.8, 26.5], [14.0, 26.5]] as const) {
    for (let i = 0; i < 4; i++) {
      const s = 0.56 - i * 0.13;
      k.at(x, y - 0.004 - i * 0.004, z, 0);
      for (const e of [-1, 1]) {
        k.add('vent', new THREE.BoxGeometry(s, 0.012, 0.034).rotateX(e * 0.5), 0, 0, (e * s) / 2);
        k.add('vent', new THREE.BoxGeometry(0.034, 0.012, s).rotateZ(-e * 0.5), (e * s) / 2, 0, 0);
      }
    }
    k.at(x, y, z, 0).add('seam', new THREE.PlaneGeometry(0.56, 0.56).rotateX(Math.PI / 2), 0, 0.001, 0);
  }
  for (const [x, z] of [[3.8, 20.8], [8.6, 20.8], [13.4, 20.8], [3.8, 25.6], [8.6, 25.6], [13.4, 25.6]] as const) {
    k.at(x, y, z, 0).add('white', new THREE.CylinderGeometry(0.034, 0.04, 0.008, 24), 0, -0.004).add('steel', new THREE.CylinderGeometry(0.007, 0.007, 0.03, 10), 0, -0.022).add('steel', new THREE.CylinderGeometry(0.015, 0.015, 0.002, 14), 0, -0.038);
  }
  for (const [x, z] of [[6.2, 23.2], [12.2, 23.2]] as const) {
    k.at(x, y, z, 0).add('white', new THREE.CylinderGeometry(0.058, 0.05, 0.034, 32), 0, -0.017).add('white', new THREE.CylinderGeometry(0.03, 0.022, 0.018, 24), 0, -0.042);
  }
}

/**
 * The car park as if it lay far off: every surface of the recess shows the one picture by view direction, so
 * it slides behind the boards as the player walks instead of looking like a photo on a wall.
 */
function windowViews(slots: WaitingRoomSlots, night: THREE.Texture): void {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { night: { value: night } },
    vertexShader: /* glsl */ `
      varying vec3 vAt, vEye;
      void main() {
        vAt = position;
        vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D night;
      varying vec3 vAt, vEye;
      void main() {
        vec3 d = vAt - vEye;
        // Rain on the pane: fixed beads and a few runs, each a small lens over the view
        vec2 pane = vEye.xy + d.xy * (-vEye.z / min(d.z, -0.001));
        float far = smoothstep(7.0, 2.0, vEye.z);
        vec2 bend = vec2(0.0);
        float shine = 0.0;
        for (int i = 0; i < 2; i++) {
          vec2 g = pane * (i == 0 ? vec2(26.0, 22.0) : vec2(58.0, 52.0));
          vec2 id = floor(g), at = fract(g) - 0.5;
          vec3 h = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9)))) * 43758.5453);
          vec2 off = at - (h.xy - 0.5) * 0.5;
          float r = 0.08 + 0.2 * h.z;
          float drop = step(0.52, h.x) * smoothstep(r, r * 0.55, length(off));
          bend += drop * off / r * 0.16;
          shine += drop * smoothstep(0.35, 0.0, length(off / r - vec2(-0.3, 0.45))) * 0.05;
        }
        float lane = floor(pane.x * 13.0), run = fract(sin(lane * 91.7) * 4375.5);
        float trail = step(0.72, run) * smoothstep(0.16, 0.0, abs(fract(pane.x * 13.0) - 0.5 + 0.12 * sin(pane.y * 9.0 + lane)));
        bend.x += trail * 0.03;
        bend *= far;
        vec2 look = vec2(atan(d.x, -d.z), atan(d.y, length(d.xz))) + bend;
        vec2 uv = vec2(0.5 + look.x / 0.5, 0.56 - look.y / 0.69);
        uv.x = abs(mod(uv.x + 1.0, 2.0) - 1.0);
        uv.y = clamp(uv.y, 0.004, 0.996);
        vec3 c = textureLod(night, uv, 0.0).rgb * 2.6;
        // Mist, grime in the corners, and a ghost of the lit room in the glass
        c = mix(c, vec3(0.018, 0.024, 0.032), 0.14);
        vec2 rim = smoothstep(vec2(0.0), vec2(0.35, 0.5), vec2(0.93 - abs(pane.x), min(pane.y - 0.1, 2.45 - pane.y)));
        c = mix(vec3(0.02, 0.019, 0.016), c, 0.45 + 0.55 * rim.x * rim.y);
        float glance = pow(1.0 - abs(normalize(d).z), 3.0);
        c += vec3(0.05, 0.046, 0.038) * (0.12 + glance) + shine * far;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const grime = new THREE.MeshBasicMaterial({ color: 0x0b0d0d, transparent: true, opacity: 0.88, depthWrite: false });
  const box = new THREE.BoxGeometry(1.86, 2.4, 3.0).translate(0, 1.28, -1.62);
  // Leave the side facing the room open
  const index = Array.from(box.index!.array).filter((_, i) => Math.floor(i / 6) !== 4);
  box.setIndex(index);
  // Painted lining that closes the bare wall ends either side of each opening
  // Unlit: it sits in the frame's shade, where the clinic-wide fill would turn it blue
  const lining = new THREE.MeshBasicMaterial({ color: 0x120f0c });
  const jamb = new THREE.BoxGeometry(0.05, 2.3, 0.5);
  for (const w of slots.windows) {
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(jamb, lining);
      side.position.set(s * 0.875, 1.3, -0.3);
      w.root.add(side);
    }
    if (w.seesStreet) w.root.add(new THREE.Mesh(box, mat));
    else {
      // The ambulance bay lies beyond real glass, gone dark and dirty
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 2.4).translate(0, 1.28, -0.19), grime);
      pane.renderOrder = 2;
      w.root.add(pane);
    }
    w.lights[0].intensity = 0.5;
    w.lights[1].intensity = 0.12;
  }
}

/** Clinic wall clock: dark bezel, white dial with ticks and numerals, live hands. Faces +z off the north wall. */
function buildClock(group: THREE.Group, x: number, y: number, z: number): THREE.Material[] {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(256, 230, 40, 256, 256, 256);
  g.addColorStop(0, '#fbfaf6');
  g.addColorStop(1, '#e4e2da');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  ctx.translate(256, 256);
  for (let i = 0; i < 60; i++) {
    const major = i % 5 === 0;
    ctx.save();
    ctx.rotate((i / 60) * Math.PI * 2);
    ctx.fillStyle = '#1b1d1f';
    ctx.fillRect(major ? -5 : -1.6, -246, major ? 10 : 3.2, major ? 34 : 15);
    ctx.restore();
  }
  ctx.fillStyle = '#1b1d1f';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 52px "Helvetica Neue", Helvetica, Arial, sans-serif';
  for (let n = 1; n <= 12; n++) {
    const a = (n / 12) * Math.PI * 2;
    ctx.fillText(String(n), Math.sin(a) * 172, -Math.cos(a) * 172 + 2);
  }
  ctx.font = '500 20px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillStyle = '#5b605f';
  ctx.fillText('EUGENELAND', 0, -78);
  ctx.font = '400 15px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText('QUARTZ', 0, 84);
  const dial = new THREE.CanvasTexture(c);
  dial.colorSpace = THREE.SRGBColorSpace;
  dial.anisotropy = 4;

  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x1d2022, roughness: 0.38, metalness: 0.1, side: THREE.DoubleSide });
  const faceMat = new THREE.MeshStandardMaterial({ map: dial, roughness: 0.5 });
  const handMat = new THREE.MeshStandardMaterial({ color: 0x151719, roughness: 0.4 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc4232b, roughness: 0.35 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.08, depthWrite: false });
  const clock = new THREE.Group();
  clock.position.set(x, y, z);
  // Bezel: rounded ring standing 45 mm off the wall
  const ring = [[0.166, 0.0], [0.184, 0.0], [0.19, 0.012], [0.19, 0.032], [0.184, 0.044], [0.172, 0.046], [0.166, 0.04]];
  const bezel = new THREE.LatheGeometry(ring.map(([r, h]) => new THREE.Vector2(r, h)), 48).rotateX(Math.PI / 2);
  clock.add(new THREE.Mesh(bezel, bezelMat));
  const back = new THREE.Mesh(new THREE.CircleGeometry(0.17, 48), bezelMat);
  back.position.z = 0.002;
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.167, 64), faceMat);
  face.position.z = 0.028;
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.168, 48), lensMat);
  lens.position.z = 0.042;
  lens.renderOrder = 2;
  clock.add(back, face, lens);

  const hand = (len: number, tail: number, wide: number, depth: number, mat: THREE.Material, z: number): THREE.Mesh => {
    const geo = new RoundedBoxGeometry(wide, len + tail, depth, 1, Math.min(wide, depth) / 2.2).translate(0, (len - tail) / 2, 0);
    const m = new THREE.Mesh(geo, mat);
    m.position.z = z;
    clock.add(m);
    return m;
  };
  const hour = hand(0.088, 0.018, 0.011, 0.003, handMat, 0.031);
  const minute = hand(0.132, 0.022, 0.007, 0.003, handMat, 0.0345);
  const second = hand(0.142, 0.04, 0.0026, 0.002, redMat, 0.038);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 20).rotateX(Math.PI / 2), redMat);
  cap.position.z = 0.0395;
  clock.add(cap);
  // Local time once, then the frame clock: no Date per frame
  const now = new Date();
  const start = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds() + now.getMilliseconds() / 1000;
  const t0 = performance.now();
  const TAU = Math.PI * 2;
  face.onBeforeRender = () => {
    const s = start + (performance.now() - t0) / 1000;
    // The second hand steps once a second, as a quartz movement does
    second.rotation.z = -(Math.floor(s % 60) / 60) * TAU;
    minute.rotation.z = -((s / 60) % 60 / 60) * TAU;
    hour.rotation.z = -((s / 3600) % 12 / 12) * TAU;
  };
  group.add(clock);
  return [bezelMat, faceMat, handMat, redMat, lensMat];
}

/** Adds everything; returns the materials that should mirror the room. */
export function buildFittings(
  slots: WaitingRoomSlots,
  tex: { oak: THREE.Texture; night: THREE.Texture },
  oakStain: number,
  anisotropy: number,
): { group: THREE.Group; reflective: THREE.Material[] } {
  const footage = tex.night.image as HTMLImageElement;
  const sheet = new PrintSheet(anisotropy, footage, [footage.width, footage.height], slots.doors);
  const mats = materials(sheet.texture, sheet.broadcast, tex.oak, oakStain, anisotropy);
  const group = new THREE.Group();
  const kit = new Kit();
  buildWalls(kit, sheet);
  buildFloorStanding(kit, sheet);
  kit.flush(group, mats);
  buildDoors(slots, sheet, mats);
  windowViews(slots, tex.night);
  const clockMats = buildClock(group, 11.1, 2.36, room.north + SKIN);

  const lens = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.082, 0.022, 3, 0.01), slots.alarmLens);
  lens.position.set(10.22, 2.43, room.north + SKIN + 0.05);
  group.add(lens);
  // A printed equipment schematic, not neon: no glow and a satin laminate so the lamps don't wash it out
  slots.chalkMat.map = soakerSign(slots.chalkMat.userData.cost as number, anisotropy);
  slots.chalkMat.emissiveIntensity = 0;
  slots.chalkMat.emissive.setHex(0x000000);
  slots.chalkMat.color.setHex(0xd4d1c8);
  slots.chalkMat.roughness = 0.62;
  slots.chalkMat.needsUpdate = true;
  const reflective = Object.values(mats).filter((m) => m instanceof THREE.MeshStandardMaterial) as THREE.Material[];
  return { group, reflective: [...reflective, ...clockMats] };
}
