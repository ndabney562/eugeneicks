import * as THREE from 'three';
import { createLightShaftTexture } from './textures';

export type PowerUpKind = 'maxRefill' | 'instaKill' | 'doubleCopays' | 'nuke' | 'fullPurge' | 'carpenter';

export interface PowerUpMeta {
  kind: PowerUpKind;
  label: string;
  shortLabel: string;
  subtitle: string;
  color: number;
  hex: string;
  durationSec: number; // 0 = instant effect
}

export const POWERUP_META: Record<PowerUpKind, PowerUpMeta> = {
  maxRefill: {
    kind: 'maxRefill',
    label: 'MAX REFILL',
    shortLabel: 'MAX',
    subtitle: 'ALL BOTTLES & RESERVES TOPPED OFF',
    color: 0x38bdf8,
    hex: '#38bdf8',
    durationSec: 0,
  },
  instaKill: {
    kind: 'instaKill',
    label: 'INSTA-STERILIZE',
    shortLabel: 'INSTA',
    subtitle: '1-SHOT GERM ELIMINATIONS (20s)',
    color: 0xf43f5e,
    hex: '#f43f5e',
    durationSec: 20,
  },
  doubleCopays: {
    kind: 'doubleCopays',
    label: 'DOUBLE COPAYS',
    shortLabel: '2× $',
    subtitle: '2× COPAYS & SCORE (25s)',
    color: 0xfacc15,
    hex: '#facc15',
    durationSec: 25,
  },
  nuke: {
    kind: 'nuke',
    label: 'AUTOCLAVE NUKE',
    shortLabel: 'NUKE',
    subtitle: 'CLINIC-WIDE STERILIZATION +$400',
    color: 0x22c55e,
    hex: '#22c55e',
    durationSec: 0,
  },
  fullPurge: {
    kind: 'fullPurge',
    label: 'FULL PURGE',
    shortLabel: 'PURGE',
    subtitle: 'SINUS PURGE CHARGED +40 HP',
    color: 0xa855f7,
    hex: '#a855f7',
    durationSec: 0,
  },
  carpenter: {
    kind: 'carpenter',
    label: 'FULL BARRICADE',
    shortLabel: 'REPAIR',
    subtitle: 'ALL WINDOWS BOARDED +$200',
    color: 0xf59e0b,
    hex: '#f59e0b',
    durationSec: 0,
  },
};

const ALL_KINDS: PowerUpKind[] = ['maxRefill', 'instaKill', 'doubleCopays', 'nuke', 'fullPurge', 'carpenter'];

export interface ActiveDrop {
  id: number;
  kind: PowerUpKind;
  position: THREE.Vector3;
  group: THREE.Group;
  iconMesh: THREE.Object3D;
  ringMesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

export class PowerUpManager {
  private readonly scene: THREE.Scene;
  public readonly drops: ActiveDrop[] = [];
  private nextId = 1;
  private cooldown = 0;
  private readonly lightShaftTex: THREE.Texture;
  private readonly labelCache = new Map<PowerUpKind, THREE.CanvasTexture>();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.lightShaftTex = createLightShaftTexture();
  }

  private getLabelTexture(kind: PowerUpKind, meta: PowerUpMeta): THREE.CanvasTexture {
    const cached = this.labelCache.get(kind);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 72;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
    ctx.strokeStyle = meta.hex;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(12, 10, 232, 52, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.shortLabel, 128, 37);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.labelCache.set(kind, tex);
    return tex;
  }

  public clearAll(): void {
    for (const d of this.drops) {
      this.scene.remove(d.group);
    }
    this.drops.length = 0;
    this.cooldown = 0;
  }

  public maybeSpawnDrop(pos: THREE.Vector3, guaranteed = false): ActiveDrop | null {
    if (!guaranteed && (this.cooldown > 0 || this.drops.length >= 4 || Math.random() > 0.12)) {
      return null;
    }
    this.cooldown = guaranteed ? 4 : 9.5;
    const kind = ALL_KINDS[Math.floor(Math.random() * ALL_KINDS.length)];
    return this.spawnDrop(kind, pos);
  }

  public spawnDrop(kind: PowerUpKind, pos: THREE.Vector3): ActiveDrop {
    const meta = POWERUP_META[kind];
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    // Glowing floor aura ring
    const ringGeo = new THREE.RingGeometry(0.42, 0.62, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: meta.color,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.04;
    group.add(ringMesh);

    // Volumetric CoD Zombies light beacon pillar
    const beamMat = new THREE.MeshBasicMaterial({
      color: meta.color,
      map: this.lightShaftTex,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 3.2, 12, 1, true), beamMat);
    beam.position.y = 1.6;
    group.add(beam);

    // Floating holographic label sprite
    const labelMat = new THREE.SpriteMaterial({
      map: this.getLabelTexture(kind, meta),
      transparent: true,
      depthWrite: false,
    });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.position.set(0, 1.72, 0);
    labelSprite.scale.set(0.95, 0.27, 1);
    group.add(labelSprite);

    // Distinct spinning 3D icon per power-up
    const iconMat = new THREE.MeshStandardMaterial({
      color: meta.color,
      emissive: meta.color,
      emissiveIntensity: 1.65,
      roughness: 0.2,
      metalness: 0.65,
    });

    const iconGroup = new THREE.Group();
    iconGroup.position.y = 1.05;

    if (kind === 'maxRefill') {
      // Glowing sanitizer jug silhouette
      const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.44, 10), iconMat);
      iconGroup.add(jug);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 8), iconMat);
      cap.position.y = 0.28;
      iconGroup.add(cap);
    } else if (kind === 'instaKill') {
      // Sharp crimson bio-star / skull octahedron + cross blades
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), iconMat);
      iconGroup.add(core);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.04, 8, 18), iconMat);
      halo.rotation.x = Math.PI / 3;
      iconGroup.add(halo);
    } else if (kind === 'doubleCopays') {
      // Thick gold coin medallion
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.09, 18), iconMat);
      coin.rotation.x = Math.PI / 2;
      iconGroup.add(coin);
    } else if (kind === 'nuke') {
      // Glowing radioactive autoclave canister + orbiting ring
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), iconMat);
      iconGroup.add(core);
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.035, 8, 20), iconMat);
      r1.rotation.x = Math.PI / 2;
      iconGroup.add(r1);
    } else if (kind === 'carpenter') {
      // Crossed golden barricade hammer emblem
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.56, 0.08), iconMat);
      iconGroup.add(handle);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.14), iconMat);
      head.position.y = 0.22;
      iconGroup.add(head);
    } else {
      // Electric violet lightning prism
      const prism = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.56, 6), iconMat);
      iconGroup.add(prism);
      const prismBot = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.36, 6), iconMat);
      prismBot.rotation.x = Math.PI;
      prismBot.position.y = -0.34;
      iconGroup.add(prismBot);
    }

    group.add(iconGroup);
    this.scene.add(group);

    const drop: ActiveDrop = {
      id: this.nextId++,
      kind,
      position: pos.clone(),
      group,
      iconMesh: iconGroup,
      ringMesh,
      age: 0,
      maxAge: 22,
    };
    this.drops.push(drop);
    return drop;
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    onCollect: (kind: PowerUpKind, pos: THREE.Vector3) => void,
  ): void {
    this.cooldown = Math.max(0, this.cooldown - dt);

    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;

      // Spin & hover bob
      d.iconMesh.rotation.y = elapsed * 2.4 + d.id;
      d.iconMesh.position.y = 1.05 + Math.sin(elapsed * 3.6 + d.id) * 0.16;
      const pulse = 1 + Math.sin(elapsed * 5 + d.id) * 0.1;
      d.ringMesh.scale.set(pulse, pulse, 1);

      // CoD Zombies despawn blink during final 4.5s
      const rem = d.maxAge - d.age;
      if (rem <= 0) {
        this.scene.remove(d.group);
        this.drops.splice(i, 1);
        continue;
      }
      if (rem < 4.5) {
        d.group.visible = Math.floor(rem * 9) % 2 === 0;
      }

      // Check player pickup (1.85m generous radius on same floor)
      const dx = playerPos.x - d.position.x;
      const dz = playerPos.z - d.position.z;
      if (dx * dx + dz * dz <= 1.85 * 1.85 && Math.abs(playerPos.y - (d.position.y + 1.65)) < 2.2) {
        const collectedKind = d.kind;
        const collectedPos = d.position.clone();
        this.scene.remove(d.group);
        this.drops.splice(i, 1);
        onCollect(collectedKind, collectedPos);
      }
    }
  }
}
