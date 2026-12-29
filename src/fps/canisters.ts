import * as THREE from 'three';
import type { CanisterRuntime } from './wave17Combat';
import type { FpsParticles } from './particles';

const COLORS = { oxygen: 0x22c55e, cryo: 0x38bdf8 } as const;
const LEAK_PUFF_SEC = 0.12;

/** Meshes and leak spray for the destructible gas canisters; rules live in wave17Combat. */
export class CanisterField {
  private readonly meshes = new Map<string, THREE.Group>();
  private readonly bodyGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.98, 18);
  private readonly domeGeo = new THREE.SphereGeometry(0.21, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  private readonly valveGeo = new THREE.CylinderGeometry(0.055, 0.07, 0.14, 10);
  private readonly bandGeo = new THREE.CylinderGeometry(0.215, 0.215, 0.16, 18);
  private readonly steel = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.3 });
  private readonly hazard = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 });
  private readonly bodyMats = {
    oxygen: new THREE.MeshStandardMaterial({ color: COLORS.oxygen, metalness: 0.55, roughness: 0.32 }),
    cryo: new THREE.MeshStandardMaterial({ color: COLORS.cryo, metalness: 0.55, roughness: 0.32 }),
  };

  constructor(
    private readonly scene: THREE.Scene,
    private readonly canisters: CanisterRuntime[],
  ) {
    for (const { spec } of canisters) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(this.bodyGeo, this.bodyMats[spec.kind]);
      body.position.y = 0.49;
      const dome = new THREE.Mesh(this.domeGeo, this.steel);
      dome.position.y = 0.98;
      const valve = new THREE.Mesh(this.valveGeo, this.steel);
      valve.position.y = 1.23;
      const band = new THREE.Mesh(this.bandGeo, this.hazard);
      band.position.y = 0.66;
      group.add(body, dome, valve, band);
      group.position.set(spec.x, spec.y, spec.z);
      scene.add(group);
      this.meshes.set(spec.id, group);
    }
  }

  /** Swap a canister's look; the rules and the leak spray stay as they are. */
  public dress(roomPrefix: string, dressOne: (group: THREE.Group, kind: 'oxygen' | 'cryo') => void): void {
    for (const { spec } of this.canisters) {
      const mesh = this.meshes.get(spec.id);
      if (mesh && spec.id.startsWith(roomPrefix)) dressOne(mesh, spec.kind);
    }
  }

  public update(dt: number, canisters: CanisterRuntime[], particles: FpsParticles): void {
    for (const c of canisters) {
      const mesh = this.meshes.get(c.spec.id);
      if (!mesh) continue;
      mesh.visible = c.state !== 'detonated';
      if (c.state !== 'leaking') continue;
      const puffs = Math.floor(c.leakElapsed / LEAK_PUFF_SEC);
      c.leakElapsed += dt;
      if (Math.floor(c.leakElapsed / LEAK_PUFF_SEC) > puffs) {
        particles.spawnBurst(
          new THREE.Vector3(c.spec.x, mesh.position.y + 1.28, c.spec.z),
          c.spec.kind === 'cryo' ? 0xbae6fd : 0xfef08a,
          3,
          0.22,
        );
      }
    }
  }

  public dispose(): void {
    for (const mesh of this.meshes.values()) this.scene.remove(mesh);
    for (const g of [this.bodyGeo, this.domeGeo, this.valveGeo, this.bandGeo]) g.dispose();
    for (const m of [this.steel, this.hazard, this.bodyMats.oxygen, this.bodyMats.cryo]) m.dispose();
  }
}
