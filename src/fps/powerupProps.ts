import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { PowerUpKind } from './powerups';

/** The pickups as things a clinic has lying about: real materials, printed labels, no glow. Sizes in metres. */

type Paint = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function printed(w: number, h: number, paint: Paint, roughness = 0.5): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  paint(ctx, w, h);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, roughness });
}

const FONT = '"Helvetica Neue", Arial, sans-serif';

/** A label with a coloured head band, wrapped `turns` times round a bottle. */
function label(title: string, sub: string, band: string, turns = 1): THREE.MeshStandardMaterial {
  return printed(256 * turns, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c9c6bc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, w, 62);
    ctx.fillRect(0, h - 22, w, 22);
    for (let i = 0; i < turns; i++) {
      const x = 128 + i * 256;
      ctx.fillStyle = '#f2f0ea';
      ctx.font = `700 24px ${FONT}`;
      ctx.fillText('EUGENELAND', x, 33, 210);
      ctx.fillStyle = '#1d2226';
      ctx.font = `800 40px ${FONT}`;
      ctx.fillText(title, x, 100, 224);
      ctx.font = `500 22px ${FONT}`;
      ctx.fillText(sub, x, 134, 220);
      ctx.fillStyle = '#7c7f7e';
      for (let k = 0; k < 5; k++) ctx.fillRect(x - 100, 158 + k * 12, 200 - ((k * 53) % 70), 4);
    }
  });
}

function build(kind: PowerUpKind): THREE.Group {
  const g = new THREE.Group();
  const std = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial(p);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  const turned = (profile: number[][], seg = 40): THREE.LatheGeometry =>
    new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const steel = std({ color: 0xaeb1b0, roughness: 0.32, metalness: 0.75 });

  if (kind === 'maxRefill') {
    // One-gallon jug: a squared bottle that shoulders in to the neck, with a cast handle
    const hdpe = std({ color: 0xa9b1b3, roughness: 0.42 });
    const body = turned([[0.0001, 0], [0.074, 0], [0.084, 0.006], [0.087, 0.02], [0.087, 0.17], [0.082, 0.195], [0.062, 0.232], [0.036, 0.256], [0.024, 0.262], [0.024, 0.276]], 48);
    const p = body.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const [x, z] = [p.getX(i), p.getZ(i)];
      const r = Math.hypot(x, z);
      const t = Math.atan2(z, x);
      const square = 1 / Math.pow(Math.abs(Math.cos(t)) ** 5 + Math.abs(Math.sin(t)) ** 5, 0.2);
      const k = 1 + (square - 1) * Math.min(1, Math.max(0, (r - 0.03) / 0.04));
      p.setXYZ(i, x * k, p.getY(i), z * k);
    }
    body.computeVertexNormals();
    add(body, hdpe);
    const grip = new THREE.CatmullRomCurve3([[0.026, 0.262], [0.062, 0.268], [0.088, 0.246], [0.091, 0.205], [0.082, 0.176]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
    add(new THREE.TubeGeometry(grip, 24, 0.0115, 10), hdpe);
    const cap = std({ color: 0x1d4f8c, roughness: 0.45 });
    add(turned([[0.0001, 0.026], [0.027, 0.026], [0.029, 0.023], [0.029, 0]], 28), cap, 0, 0.27);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      add(new THREE.BoxGeometry(0.002, 0.018, 0.002), cap, Math.cos(a) * 0.029, 0.281, Math.sin(a) * 0.029);
    }
    const print = label('REFILL', '70% Isopropyl · 3.78 L', '#1d4f8c');
    for (const s of [0, Math.PI]) add(new RoundedBoxGeometry(0.132, 0.128, 0.002, 1, 0.0008).translate(0, 0, 0.0872).rotateY(s), print, 0, 0.095);
  } else if (kind === 'nuke') {
    // Sealed steriliser cylinder: dished ends, valve and guard, hazard wrap
    const green = std({ color: 0x2f6b45, roughness: 0.38, metalness: 0.25 });
    add(turned([[0.0001, 0], [0.05, 0.002], [0.066, 0.012], [0.07, 0.028], [0.07, 0.215], [0.064, 0.238], [0.046, 0.256], [0.02, 0.264], [0.016, 0.278]]), green);
    const wrap = printed(512, 170, (ctx, w, h) => {
      ctx.fillStyle = '#c9a51f';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#191a18';
      for (const y of [0, h - 20]) for (let x = -20; x < w; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, y + 20);
        ctx.lineTo(x + 20, y);
        ctx.lineTo(x + 40, y);
        ctx.lineTo(x + 20, y + 20);
        ctx.fill();
      }
      for (const x of [128, 384]) {
        ctx.font = `800 38px ${FONT}`;
        ctx.fillText('STERILANT', x, 62, 220);
        ctx.font = `600 20px ${FONT}`;
        ctx.fillText('PRESSURIZED · CLEAR THE ROOM', x, 98, 220);
        ctx.fillRect(x - 90, 116, 180, 4);
        ctx.fillRect(x - 90, 126, 130, 4);
      }
    });
    add(new THREE.CylinderGeometry(0.0706, 0.0706, 0.11, 40, 1, true), wrap, 0, 0.12);
    add(new THREE.CylinderGeometry(0.014, 0.017, 0.05, 20), steel, 0, 0.296);
    add(new THREE.TorusGeometry(0.03, 0.0052, 10, 28).rotateX(Math.PI / 2), std({ color: 0x8c1f18, roughness: 0.4 }), 0, 0.328);
    for (const r of [0, Math.PI / 2]) add(new THREE.BoxGeometry(0.058, 0.004, 0.007).rotateY(r), steel, 0, 0.328);
    add(new THREE.CylinderGeometry(0.008, 0.008, 0.036, 14).rotateZ(Math.PI / 2), steel, 0.026, 0.3);
  } else if (kind === 'instaKill') {
    // Loaded syringe, needle up
    const clear = std({ color: 0xc8d4d6, roughness: 0.08, transparent: true, opacity: 0.16, depthWrite: false });
    const white = std({ color: 0xdcdcd6, roughness: 0.4 });
    add(new THREE.CylinderGeometry(0.0215, 0.0215, 0.13, 28), std({ color: 0x8c0f1c, roughness: 0.12 }), 0, 0.16);
    add(new THREE.CylinderGeometry(0.0252, 0.0252, 0.19, 32, 1, true), clear, 0, 0.14).castShadow = false;
    add(new THREE.CylinderGeometry(0.0225, 0.0225, 0.016, 28), std({ color: 0x161718, roughness: 0.6 }), 0, 0.087);
    for (const r of [0, Math.PI / 2]) add(new THREE.BoxGeometry(0.026, 0.09, 0.003).rotateY(r), white, 0, 0.035);
    add(new THREE.CylinderGeometry(0.026, 0.026, 0.005, 28), white, 0, -0.012);
    add(new RoundedBoxGeometry(0.092, 0.006, 0.05, 2, 0.0028), white, 0, 0.044);
    add(turned([[0.0252, 0], [0.018, 0.01], [0.007, 0.014], [0.0055, 0.036], [0.0001, 0.036]], 28), white, 0, 0.235);
    add(new THREE.CylinderGeometry(0.0009, 0.0014, 0.075, 10), steel, 0, 0.307);
    const marks = printed(128, 256, (ctx) => {
      ctx.clearRect(0, 0, 128, 256);
      ctx.fillStyle = '#121416';
      for (let i = 0; i <= 20; i++) ctx.fillRect(20, 12 + i * 11.5, i % 5 ? 30 : 58, 3);
    });
    marks.transparent = true;
    marks.depthWrite = false;
    add(new THREE.CylinderGeometry(0.0256, 0.0256, 0.13, 24, 1, true, 0, 1.6), marks, 0, 0.155).castShadow = false;
  } else if (kind === 'doubleCopays') {
    // Two banded bundles of notes, one skewed on the other
    const edge = printed(64, 64, (ctx) => {
      ctx.fillStyle = '#8d8f72';
      ctx.fillRect(0, 0, 64, 64);
      for (let y = 0; y < 64; y += 2) {
        ctx.fillStyle = `rgba(60,72,52,${0.12 + ((y * 37) % 11) / 34})`;
        ctx.fillRect(0, y, 64, 1);
      }
    }, 0.9);
    const note = printed(512, 220, (ctx, w, h) => {
      ctx.fillStyle = '#8b9170';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#2c4030';
      ctx.lineWidth = 10;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 26; i++) ctx.strokeRect(24 + i * 1.6, 24 + i * 1.6, w - 48 - i * 3.2, h - 48 - i * 3.2);
      ctx.fillStyle = '#76805e';
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2, 62, 76, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#22382a';
      ctx.font = '700 54px Georgia, serif';
      for (const [x, y] of [[66, 54], [w - 66, 54], [66, h - 52], [w - 66, h - 52]]) ctx.fillText('20', x, y);
      ctx.font = '700 84px Georgia, serif';
      ctx.fillText('$', w / 2, h / 2 + 4);
    }, 0.85);
    const band = std({ color: 0xcdb98a, roughness: 0.8 });
    for (const [y, turn] of [[0.06, 0.1], [0.094, -0.22]] as const) {
      const bundle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.032, 0.086), [edge, edge, note, note, edge, edge]);
      bundle.position.y = y;
      bundle.rotation.y = turn;
      bundle.castShadow = true;
      bundle.add(new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.0332, 0.0872), band));
      g.add(bundle);
    }
  } else if (kind === 'carpenter') {
    // Claw hammer
    const ash = std({ color: 0x9a6f43, roughness: 0.55 });
    const shaft = add(turned([[0.0001, 0], [0.0145, 0.002], [0.0165, 0.012], [0.0135, 0.07], [0.0125, 0.13], [0.0095, 0.2], [0.0105, 0.29]], 20), ash);
    shaft.scale.z = 1.35;
    const forged = std({ color: 0x6d6f70, roughness: 0.36, metalness: 0.7 });
    add(new RoundedBoxGeometry(0.05, 0.032, 0.03, 2, 0.006), forged, 0, 0.282);
    add(new THREE.CylinderGeometry(0.0115, 0.0135, 0.026, 20).rotateZ(-Math.PI / 2), forged, 0.036, 0.283);
    add(turned([[0.0001, 0.012], [0.0165, 0.011], [0.018, 0.008], [0.018, -0.008], [0.013, -0.011]], 24).rotateZ(-Math.PI / 2), steel, 0.057, 0.283);
    for (const s of [-1, 1]) {
      const claw = new THREE.CatmullRomCurve3([[-0.018, 0.286, 0.005], [-0.048, 0.284, 0.008], [-0.074, 0.268, 0.011], [-0.09, 0.244, 0.013]].map(([x, y, z]) => new THREE.Vector3(x, y, z * s)));
      const tine = new THREE.TubeGeometry(claw, 16, 0.0058, 8);
      add(tine, forged);
    }
  } else {
    // Saline squeeze bottle for the sinuses
    const soft = std({ color: 0x64498c, roughness: 0.3, transparent: true, opacity: 0.86 });
    add(turned([[0.0001, 0], [0.036, 0], [0.043, 0.008], [0.044, 0.05], [0.038, 0.09], [0.038, 0.12], [0.044, 0.155], [0.041, 0.182], [0.024, 0.2], [0.02, 0.21]]), soft);
    add(new THREE.CylinderGeometry(0.0446, 0.0432, 0.052, 40, 1, true), label('PURGE', 'Isotonic saline rinse', '#5a3f8c', 2), 0, 0.031);
    const white = std({ color: 0xdedcd6, roughness: 0.4 });
    add(turned([[0.025, 0], [0.025, 0.022], [0.018, 0.028], [0.0165, 0.04], [0.012, 0.052], [0.006, 0.057], [0.0001, 0.057]], 32), white, 0, 0.206);
  }
  const size = new THREE.Box3().setFromObject(g);
  const mid = size.getCenter(new THREE.Vector3());
  for (const c of g.children) c.position.sub(mid);
  const turn = new THREE.Group();
  turn.add(g);
  // Larger than life so it reads across the room, and tipped to show its shape as it turns
  turn.scale.setScalar(0.46 / size.getSize(new THREE.Vector3()).length());
  g.rotation.z = kind === 'doubleCopays' ? 0.2 : -0.2;
  return turn;
}

const templates = new Map<PowerUpKind, THREE.Group>();

/** A copy sharing the first one's geometry and materials. */
export function pickupProp(kind: PowerUpKind): THREE.Group {
  let t = templates.get(kind);
  if (!t) templates.set(kind, (t = build(kind)));
  return t.clone();
}
