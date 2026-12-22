import * as THREE from 'three';
import type { BoxCollider, Interactable } from './clinicBuilder';
import { MED_CRATE_COST, MED_CRATE_ROLL_SEC, MED_CRATE_SITES, crateCycleWeapon, crateRiseLevel, type ClinicStatusRow, type StatusTone } from './wave18Clinic';

const BEAM_IDLE = 0xfde047;
const BEAM_ROLL = 0xc084fc;

/** Barrel length, body size and colour per weapon: enough silhouette to read at a glance. */
const PROP_SPECS: Record<string, { barrel: number; radius: number; tank: number; color: number }> = {
  bleachSoaker: { barrel: 0.5, radius: 0.045, tank: 0.1, color: 0xfacc15 },
  uvWand: { barrel: 0.62, radius: 0.028, tank: 0, color: 0xa855f7 },
  lysolFogger: { barrel: 0.3, radius: 0.085, tank: 0.12, color: 0x34d399 },
  peroxideFoamer: { barrel: 0.36, radius: 0.06, tank: 0.11, color: 0x7dd3fc },
  defib: { barrel: 0.14, radius: 0.1, tank: 0, color: 0x38bdf8 },
  gelLauncher: { barrel: 0.34, radius: 0.08, tank: 0.09, color: 0x22d3ee },
  ionizer9000: { barrel: 0.6, radius: 0.055, tank: 0.07, color: 0xe879f9 },
  arcRailgun: { barrel: 0.82, radius: 0.03, tank: 0.06, color: 0x8b5cf6 },
};

function buildWeaponProp(id: string, bodyMat: THREE.Material): THREE.Group {
  const spec = PROP_SPECS[id];
  const g = new THREE.Group();
  const glow = new THREE.MeshStandardMaterial({ color: spec.color, emissive: spec.color, emissiveIntensity: 0.55, roughness: 0.3 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, 0);
    g.add(m);
    return m;
  };
  if (id === 'arcRailgun') {
    for (const y of [-0.045, 0.045]) add(new THREE.BoxGeometry(spec.barrel, 0.03, 0.05), bodyMat, 0.18, y);
    add(new THREE.BoxGeometry(spec.barrel, 0.022, 0.022), glow, 0.18, 0);
  } else {
    add(new THREE.CylinderGeometry(spec.radius, spec.radius, spec.barrel, 14), glow, 0.18, 0).rotation.z = Math.PI / 2;
  }
  add(new THREE.BoxGeometry(0.32, 0.13, 0.09), bodyMat, -0.2, 0);
  add(new THREE.BoxGeometry(0.07, 0.18, 0.06), bodyMat, -0.24, -0.13).rotation.z = -0.25;
  if (spec.tank > 0) add(new THREE.CylinderGeometry(spec.tank, spec.tank, 0.2, 14), glow, -0.12, 0.12).rotation.z = Math.PI / 2;
  g.visible = false;
  return g;
}

export interface MedCrateMaterials {
  steel: THREE.Material;
  dark: THREE.Material;
  stencil: THREE.Texture;
  shadow: THREE.Texture;
  shaft: THREE.Texture;
  ceilingY: number;
}

/** One physical crate that relocates between sites, so light count and collider count never change. */
export class MedCrateRig {
  private readonly crate = new THREE.Group();
  private readonly lidPivot = new THREE.Group();
  private readonly beaconMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x22d3ee, emissiveIntensity: 1.8 });
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly ringMat = new THREE.MeshBasicMaterial({ color: BEAM_IDLE, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
  private readonly ring: THREE.Mesh;
  private readonly glow = new THREE.PointLight(0x38bdf8, 1.3, 6.5, 2.0);
  private readonly prize = new THREE.Group();
  private readonly props = new Map<string, THREE.Group>();
  private readonly collider: BoxCollider;
  private readonly interactable: Interactable;
  private site = 0;
  private roll: { elapsed: number; finalId: string } | null = null;

  constructor(parent: THREE.Group, colliders: BoxCollider[], interactables: Interactable[], mats: MedCrateMaterials) {
    this.buildPads(parent, mats);

    const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      into.add(m);
      return m;
    };
    box(1.5, 0.7, 0.9, new THREE.MeshStandardMaterial({ map: mats.stencil, roughness: 0.46, metalness: 0.42 }), 0, 0.35, 0, this.crate).castShadow = true;
    for (const sx of [-0.74, 0.74]) for (const sz of [-0.44, 0.44]) box(0.08, 0.72, 0.08, mats.steel, sx, 0.36, sz, this.crate);
    for (const hx of [-0.36, 0.36]) box(0.08, 0.16, 0.05, mats.steel, hx, 0.66, 0.47, this.crate);
    this.lidPivot.position.set(0, 0.7, -0.45);
    box(1.58, 0.14, 0.98, mats.dark, 0, 0.07, 0.45, this.lidPivot);
    box(1.2, 0.08, 0.62, this.beaconMat, 0, 0.16, 0.45, this.lidPivot);
    this.crate.add(this.lidPivot);

    this.glow.position.set(0, 0.95, 0);
    this.crate.add(this.glow);

    // Sky-beam from the lid to a glowing ring on the ceiling tiles
    this.beamMat = new THREE.MeshBasicMaterial({
      map: mats.shaft,
      color: BEAM_IDLE,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamH = mats.ceilingY - 0.85;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, beamH, 18, 1, true), this.beamMat);
    beam.position.y = 0.85 + beamH / 2;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 36), this.ringMat);
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = mats.ceilingY - 0.05;
    this.crate.add(beam, this.ring);

    for (const id of Object.keys(PROP_SPECS)) {
      const prop = buildWeaponProp(id, mats.dark);
      this.props.set(id, prop);
      this.prize.add(prop);
    }
    this.prize.scale.setScalar(1.35);
    this.crate.add(this.prize);
    parent.add(this.crate);

    this.collider = { id: 'medcrate', minX: 0, maxX: 0, minZ: 0, maxZ: 0, active: true, blocksLos: false };
    colliders.push(this.collider);
    this.interactable = {
      id: 'medcrate',
      kind: 'crate',
      position: new THREE.Vector3(),
      radius: 2.6,
      label: 'MYSTERY MED-CRATE',
      cost: MED_CRATE_COST,
      mesh: this.crate,
    };
    interactables.push(this.interactable);
    this.moveTo(0);
  }

  public get siteIndex(): number {
    return this.site;
  }

  public moveTo(index: number): void {
    const s = MED_CRATE_SITES[index];
    this.site = index;
    this.crate.position.set(s.x, s.baseY, s.z);
    this.crate.rotation.y = s.rotY;
    this.interactable.position.set(s.x, s.baseY + 1.0, s.z);
    this.collider.minX = s.x - 0.8;
    this.collider.maxX = s.x + 0.8;
    this.collider.minZ = s.z - 0.5;
    this.collider.maxZ = s.z + 0.5;
    this.cancelRoll();
  }

  /** Turns the floating prize side-on to the player, whichever way they walk up. */
  public facePrizeTo(viewer: THREE.Vector3): void {
    const c = this.crate.position;
    this.prize.rotation.y = Math.atan2(viewer.x - c.x, viewer.z - c.z) - this.crate.rotation.y;
  }

  public startRoll(finalId: string): void {
    this.roll = { elapsed: 0, finalId };
  }

  public cancelRoll(): void {
    this.roll = null;
    this.showProp(null);
  }

  public update(dt: number, elapsed: number): void {
    if (this.roll) {
      this.roll.elapsed += dt;
      this.showProp(crateCycleWeapon(this.roll.elapsed, this.roll.finalId));
      this.prize.position.y = 0.75 + crateRiseLevel(this.roll.elapsed) * 0.75;
      if (this.roll.elapsed >= MED_CRATE_ROLL_SEC) this.cancelRoll();
    }
    const rolling = this.roll !== null;
    this.lidPivot.rotation.x = THREE.MathUtils.lerp(this.lidPivot.rotation.x, rolling ? -1.45 : 0, Math.min(1, dt * 7));
    this.beaconMat.emissiveIntensity = (rolling ? 2.6 : 1.4) + Math.sin(elapsed * 4.5) * 0.5;
    this.glow.color.setHex(rolling ? BEAM_ROLL : 0x38bdf8);
    this.glow.intensity = rolling ? 3.4 : 1.3 + Math.sin(elapsed * 3.0) * 0.25;
    this.beamMat.color.setHex(rolling ? BEAM_ROLL : BEAM_IDLE);
    this.beamMat.opacity = (rolling ? 0.4 : 0.2) + Math.sin(elapsed * 2.4) * 0.04;
    this.ringMat.color.setHex(rolling ? BEAM_ROLL : BEAM_IDLE);
    this.ring.scale.setScalar(1 + Math.sin(elapsed * 2.4) * 0.08);
  }

  private showProp(id: string | null): void {
    for (const [propId, prop] of this.props) prop.visible = propId === id;
  }

  /** Dim floor markings at every site, so players learn where the crate can turn up. */
  private buildPads(parent: THREE.Group, mats: MedCrateMaterials): void {
    const shadowMat = new THREE.MeshBasicMaterial({ map: mats.shadow, transparent: true, opacity: 0.6, depthWrite: false });
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xb45309, transparent: true, opacity: 0.55 });
    for (const s of MED_CRATE_SITES) {
      const pad = new THREE.Group();
      pad.position.set(s.x, s.baseY, s.z);
      const flat = (w: number, d: number, mat: THREE.Material, x: number, y: number, z: number): void => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(x, y, z);
        pad.add(m);
      };
      flat(1.9, 1.3, shadowMat, 0, 0.012, 0);
      for (const z of [-0.58, 0.58]) flat(1.76, 0.05, edgeMat, 0, 0.016, z);
      for (const x of [-0.88, 0.88]) flat(0.05, 1.21, edgeMat, x, 0.016, 0);
      parent.add(pad);
    }
  }
}

const TONE_HEX: Record<StatusTone, string> = { good: '#4ade80', warn: '#fbbf24', bad: '#fb7185' };

/** Wall monitor in the Central Hall. Redraws only when a row changes. */
export class ClinicStatusMonitor {
  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor(parent: THREE.Group, frameMat: THREE.Material, x: number, y: number, z: number, rotY: number) {
    this.canvas.width = 1024;
    this.canvas.height = 512;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.24, 1.16, 0.07), frameMat);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.12, 1.06), new THREE.MeshBasicMaterial({ map: this.texture }));
    screen.position.z = 0.04;
    g.add(frame, screen);
    parent.add(g);
  }

  public render(rows: readonly ClinicStatusRow[]): void {
    const key = rows.map((r) => `${r.label}:${r.value}:${r.tone}`).join('|');
    if (key === this.lastKey) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    this.lastKey = key;
    ctx.fillStyle = '#04141c';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#0e3a46';
    ctx.fillRect(0, 0, 1024, 84);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ccfbf1';
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillText('EUGENELAND CLINIC STATUS', 36, 44);
    rows.forEach((row, i) => {
      const y = 140 + i * 102;
      ctx.fillStyle = TONE_HEX[row.tone];
      ctx.fillRect(36, y - 28, 12, 56);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#a5c9d1';
      ctx.font = '700 44px system-ui, sans-serif';
      ctx.fillText(row.label, 72, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = TONE_HEX[row.tone];
      ctx.font = '900 52px system-ui, sans-serif';
      ctx.fillText(row.value, 988, y, 600);
    });
    this.texture.needsUpdate = true;
  }
}
