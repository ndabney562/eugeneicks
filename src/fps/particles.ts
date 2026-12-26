import * as THREE from 'three';
import { createSoftParticleTexture } from './textures';
import type { AmmoModId } from './ammoMods';
import type { SpentShellSpec } from './tacticalFx';

interface SprayParticle {
  mesh: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  gravity: number;
  /** Opacity at birth; fades to 0 over its life. */
  peakOpacity: number;
}

interface BeamEffect {
  line: THREE.Mesh;
  life: number;
  maxLife: number;
  baseOpacity: number;
}

export interface FloorPuddle {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  radius: number;
  life: number;
  maxLife: number;
  isFriendly: boolean; // true = Gel Launcher (burns/slows germs), false = Sneezer mucus (slows player)
  dps: number;
  slowFactor: number;
}

export interface LobProjectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  isFriendly: boolean;
  damage: number;
  blastRadius: number;
  puddleRadius: number;
  puddleMs: number;
  puddleDps: number;
  puddleSlow: number;
  ammoMod?: AmmoModId;
  life: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface FloorSplatter {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  baseOpacity: number;
}

interface MicrobeGib {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  floorY: number;
  bounced: boolean;
}

interface SpentShell {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  floorY: number;
  bounced: boolean;
}

interface WallDecal {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  baseOpacity: number;
}

function createSplatterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  // Soft organic central splat blob
  const cx = 64;
  const cy = 64;
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 38);
  grad.addColorStop(0, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.72)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = 24 + Math.sin(a * 3.0) * 6 + Math.cos(a * 5.0 + 1.1) * 5;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  // Satellite organic droplets
  const drops = [
    [32, 30, 8], [96, 36, 7], [102, 84, 9], [34, 96, 7],
    [66, 18, 6], [20, 62, 5], [108, 60, 5], [64, 108, 6],
    [45, 22, 4], [86, 102, 5], [26, 78, 4], [92, 24, 4],
  ];
  for (const [dx, dy, dr] of drops) {
    const dg = ctx.createRadialGradient(dx, dy, 1, dx, dy, dr);
    dg.addColorStop(0, 'rgba(255,255,255,0.85)');
    dg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class FpsParticles {
  private readonly scene: THREE.Scene;
  private readonly spriteTex: THREE.CanvasTexture;
  private readonly splatterTex: THREE.CanvasTexture;
  private readonly splatterGeo: THREE.PlaneGeometry;
  private readonly gibGeo: THREE.IcosahedronGeometry;
  private readonly shellGeo: THREE.CylinderGeometry;
  private readonly particles: SprayParticle[] = [];
  private readonly beams: BeamEffect[] = [];
  public readonly puddles: FloorPuddle[] = [];
  public readonly projectiles: LobProjectile[] = [];
  private readonly rings: ShockwaveRing[] = [];
  private readonly splatters: FloorSplatter[] = [];
  private readonly gibs: MicrobeGib[] = [];
  private readonly shells: SpentShell[] = [];
  private readonly wallDecals: WallDecal[] = [];
  private readonly flashLights: Array<{ light: THREE.PointLight; life: number; maxLife: number; baseIntensity: number }> = [];
  private readonly maxParticles: number;
  private readonly maxSplatters: number;
  private readonly maxGibs: number;
  private readonly maxShells: number;
  private readonly maxWallDecals: number;

  constructor(scene: THREE.Scene, ultraQuality: boolean) {
    this.scene = scene;
    this.spriteTex = createSoftParticleTexture();
    this.splatterTex = createSplatterTexture();
    this.splatterGeo = new THREE.PlaneGeometry(1, 1);
    this.gibGeo = new THREE.IcosahedronGeometry(0.085, 0);
    this.shellGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
    this.maxParticles = ultraQuality ? 260 : 130;
    this.maxSplatters = ultraQuality ? 32 : 18;
    this.maxGibs = ultraQuality ? 48 : 22;
    this.maxShells = ultraQuality ? 36 : 16;
    this.maxWallDecals = ultraQuality ? 28 : 14;
  }

  /** Burst spinning glossy bioluminescent organic pathogen gibs on germ elimination. */
  public spawnMicrobeGibs(pos: THREE.Vector3, colorHex: number, count = 6, floorY = 0): void {
    for (let i = 0; i < count; i++) {
      if (this.gibs.length >= this.maxGibs) {
        const oldest = this.gibs.shift()!;
        this.scene.remove(oldest.mesh);
        (oldest.mesh.material as THREE.Material).dispose();
      }
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.08,
      });
      const mesh = new THREE.Mesh(this.gibGeo, mat);
      const sc = 0.72 + Math.random() * 0.65;
      mesh.scale.set(sc, sc * 0.85, sc);
      mesh.position.copy(pos);
      this.scene.add(mesh);

      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.2;
      this.gibs.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.2 + Math.random() * 2.8, Math.sin(ang) * spd),
        rotVel: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        life: 0,
        maxLife: 0.85,
        floorY,
        bounced: false,
      });
    }
  }

  /** Eject a spinning spent metallic/pressurized cartridge from the right-side weapon port (Wave 16). */
  public spawnSpentShell(
    origin: THREE.Vector3,
    rightDir: THREE.Vector3,
    forwardDir: THREE.Vector3,
    spec: SpentShellSpec,
    floorY = 0,
  ): void {
    if (this.shells.length >= this.maxShells) {
      const oldest = this.shells.shift()!;
      this.scene.remove(oldest.mesh);
      (oldest.mesh.material as THREE.Material).dispose();
    }
    const mat = new THREE.MeshStandardMaterial({
      color: spec.colorHex,
      emissive: spec.emissiveHex,
      emissiveIntensity: spec.emissiveHex ? 0.55 : 0,
      metalness: spec.metalness,
      roughness: spec.roughness,
    });
    const mesh = new THREE.Mesh(this.shellGeo, mat);
    mesh.scale.set(spec.radius, spec.length, spec.radius);
    mesh.position.copy(origin);
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    this.scene.add(mesh);

    const vel = rightDir
      .clone()
      .multiplyScalar(1.35 + Math.random() * 0.65)
      .addScaledVector(forwardDir, 0.25 + (Math.random() - 0.5) * 0.4);
    vel.y = 1.25 + Math.random() * 0.65;

    this.shells.push({
      mesh,
      vel,
      rotVel: new THREE.Vector3(
        (Math.random() - 0.5) * 26,
        (Math.random() - 0.5) * 22,
        (Math.random() - 0.5) * 26,
      ),
      life: 0,
      maxLife: 1.5,
      floorY,
      bounced: false,
    });
  }

  /** Tactile rebounding wall-impact mist, spark droplets, and persistent chemical impact decal. `soft` is a hand sprayer's fine mist. */
  public spawnWallImpact(pos: THREE.Vector3, normal: THREE.Vector3, colorHex: number, soft = false): void {
    const offset = pos.clone().addScaledVector(normal, 0.04);
    if (soft) {
      this.spawnMist(offset, normal, colorHex, 0.5, 2.2);
    } else {
      this.spawnSpray(offset, normal, colorHex, 5, 3.8, 0.85, 0.12);
      this.spawnSpray(offset, normal, 0xffffff, 1, 0.5, 0.1, 0.18);
    }

    // Persistent fading wall chemical/scorch impact decal oriented flush to the wall normal
    if (this.wallDecals.length >= this.maxWallDecals) {
      const oldest = this.wallDecals.shift()!;
      this.scene.remove(oldest.mesh);
      (oldest.mesh.material as THREE.Material).dispose();
    }
    const baseOpacity = soft ? 0.3 : 0.52;
    const mat = new THREE.MeshStandardMaterial({
      map: this.splatterTex,
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: soft ? 0.08 : 0.35,
      roughness: 0.3,
      metalness: 0.05,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const decal = new THREE.Mesh(this.splatterGeo, mat);
    const nNorm = normal.clone().normalize();
    decal.position.copy(pos).addScaledVector(nNorm, 0.016);
    decal.lookAt(decal.position.clone().add(nNorm));
    decal.rotateZ(Math.random() * Math.PI * 2);
    const sc = (0.22 + Math.random() * 0.12) * (soft ? 0.6 : 1);
    decal.scale.set(sc, sc, 1);
    this.scene.add(decal);

    this.wallDecals.push({
      mesh: decal,
      life: 0,
      maxLife: 5.5,
      baseOpacity,
    });
  }

  /** Pooled organic translucent floor splatter decal left behind on germ elimination. */
  public spawnSplatter(pos: THREE.Vector3, colorHex: number, size = 0.95): void {
    if (this.splatters.length >= this.maxSplatters) {
      const oldest = this.splatters.shift()!;
      this.scene.remove(oldest.mesh);
      (oldest.mesh.material as THREE.Material).dispose();
    }
    const baseOpacity = 0.56;
    const mat = new THREE.MeshStandardMaterial({
      map: this.splatterTex,
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.22,
      roughness: 0.24,
      metalness: 0.04,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.splatterGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    const sc = size * (0.85 + Math.random() * 0.35);
    mesh.scale.set(sc, sc * (0.88 + Math.random() * 0.24), 1);
    mesh.position.set(pos.x, pos.y + 0.016 + Math.random() * 0.004, pos.z);
    this.scene.add(mesh);

    this.splatters.push({
      mesh,
      life: 0,
      maxLife: 12.0,
      baseOpacity,
    });
  }

  public spawnSpray(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    colorHex: number,
    count: number,
    speed: number,
    spreadRad: number,
    size = 0.22,
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) {
        const oldest = this.particles.shift()!;
        this.scene.remove(oldest.mesh);
        (oldest.mesh.material as THREE.SpriteMaterial).dispose();
      }
      const mat = new THREE.SpriteMaterial({
        map: this.spriteTex,
        color: colorHex,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(origin);
      sprite.scale.setScalar(size);
      this.scene.add(sprite);

      const v = dir.clone();
      v.x += (Math.random() - 0.5) * spreadRad;
      v.y += (Math.random() - 0.5) * spreadRad;
      v.z += (Math.random() - 0.5) * spreadRad;
      v.normalize().multiplyScalar(speed * (0.75 + Math.random() * 0.45));

      this.particles.push({
        mesh: sprite,
        vel: v,
        life: 0,
        maxLife: 0.22 + Math.random() * 0.24,
        startScale: size,
        endScale: size * 2.6,
        gravity: 3.5,
        peakOpacity: 0.8,
      });
    }
  }

  /** Takes the oldest particle out once the pool is full. */
  private makeRoom(): void {
    if (this.particles.length < this.maxParticles) return;
    const oldest = this.particles.shift()!;
    this.scene.remove(oldest.mesh);
    (oldest.mesh.material as THREE.SpriteMaterial).dispose();
  }

  /**
   * A hand trigger sprayer's aerosol: a narrow translucent cone of haze plus many tiny droplets that
   * scatter and fall. Normal blending and low opacity, so it reads as mist instead of white light orbs and
   * never blinds the crosshair. `strength` scales the count; `reach` is how far (m) the cone carries.
   */
  public spawnMist(origin: THREE.Vector3, dir: THREE.Vector3, colorHex: number, strength = 1, reach = 3.2): void {
    const tint = new THREE.Color(colorHex).lerp(new THREE.Color(0xf4fbff), 0.55);
    const droplets = Math.max(3, Math.round(11 * strength));
    const along = dir.clone().normalize();
    for (let i = 0; i < droplets; i++) {
      this.makeRoom();
      const mat = new THREE.SpriteMaterial({
        map: this.spriteTex,
        color: tint,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(origin);
      const size = 0.006 + Math.random() * Math.random() * 0.014;
      sprite.scale.setScalar(size);
      this.scene.add(sprite);
      // A tight cone: most droplets stay near the axis, a few stray wide
      const spread = 0.05 + Math.random() * Math.random() * 0.16;
      const v = along.clone();
      v.x += (Math.random() - 0.5) * spread;
      v.y += (Math.random() - 0.5) * spread;
      v.z += (Math.random() - 0.5) * spread;
      v.normalize().multiplyScalar(reach * (2.0 + Math.random() * 1.6));
      this.particles.push({
        mesh: sprite,
        vel: v,
        life: 0,
        maxLife: 0.24 + Math.random() * 0.22,
        startScale: size,
        endScale: size * 1.8,
        gravity: 5.5,
        peakOpacity: 0.55 + Math.random() * 0.2,
      });
    }
    // The haze itself: every puff leaves the nozzle as a pinpoint and widens with the distance it has covered. The
    // slow ones stay near the mouth while the quick ones run ahead, so the cone is unbroken from the tip outward
    const puffs = Math.max(2, Math.round(7 * strength));
    for (let i = 0; i < puffs; i++) {
      this.makeRoom();
      const mat = new THREE.SpriteMaterial({
        map: this.spriteTex,
        color: tint,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(origin);
      const far = i / Math.max(1, puffs - 1);
      const size = 0.012;
      sprite.scale.setScalar(size);
      this.scene.add(sprite);
      const speed = reach * (0.12 + far * 1.5);
      const maxLife = 0.2 + far * 0.18;
      this.particles.push({
        mesh: sprite,
        vel: along.clone().multiplyScalar(speed),
        life: 0,
        maxLife,
        startScale: size,
        endScale: size + speed * maxLife * 0.34,
        gravity: 0.35,
        peakOpacity: 0.2 - far * 0.1,
      });
    }
  }

  public spawnBurst(pos: THREE.Vector3, colorHex: number, count = 14, radius = 0.45): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) {
        const oldest = this.particles.shift()!;
        this.scene.remove(oldest.mesh);
        (oldest.mesh.material as THREE.SpriteMaterial).dispose();
      }
      const mat = new THREE.SpriteMaterial({
        map: this.spriteTex,
        color: colorHex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(pos);
      const sz = 0.16 + Math.random() * 0.26;
      sprite.scale.setScalar(sz);
      this.scene.add(sprite);

      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        Math.random() * 1.4 + 0.3,
        (Math.random() - 0.5) * 2,
      )
        .normalize()
        .multiplyScalar(2.4 + Math.random() * 4.2 * (radius / 0.45));

      this.particles.push({
        mesh: sprite,
        vel,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.34,
        startScale: sz,
        endScale: sz * 0.2,
        gravity: 9.2,
        peakOpacity: 0.8,
      });
    }
  }

  /** Glowing volumetric beam (UV Wand, Defib chain arc, or laser telegraph). */
  public spawnBeam(from: THREE.Vector3, to: THREE.Vector3, colorHex: number, radius = 0.03, duration = 0.12, opacity = 0.95): void {
    const delta = new THREE.Vector3().subVectors(to, from);
    const len = delta.length();
    if (len < 0.05) return;

    const geo = new THREE.CylinderGeometry(radius, radius, len, 8, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(from).addScaledVector(delta, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    this.scene.add(mesh);

    this.beams.push({ line: mesh, life: 0, maxLife: duration, baseOpacity: opacity });
  }

  /** Dynamic pooled point-light flash for explosions, Sinus Purge, and Ionizer arcs. */
  public spawnFlashLight(pos: THREE.Vector3, colorHex: number, intensity = 7.5, distance = 12, duration = 0.24): void {
    if (this.flashLights.length >= 3) {
      const oldest = this.flashLights.shift()!;
      this.scene.remove(oldest.light);
    }
    const light = new THREE.PointLight(colorHex, intensity, distance, 1.8);
    light.position.set(pos.x, pos.y + 0.65, pos.z);
    this.scene.add(light);
    this.flashLights.push({ light, life: 0, maxLife: duration, baseIntensity: intensity });
  }

  /** Expanding shockwave ring on the floor (Sinus Purge / Gel explosion). */
  public spawnShockwave(center: THREE.Vector3, colorHex: number, maxRadius = 8.5, duration = 0.45): void {
    this.spawnFlashLight(center, colorHex, Math.min(9.5, 4.5 + maxRadius * 0.5), Math.max(10, maxRadius * 1.8), 0.26);
    const geo = new THREE.RingGeometry(0.45, 0.78, 32);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(center.x, center.y + 0.12, center.z);
    this.scene.add(mesh);

    this.rings.push({ mesh, life: 0, maxLife: duration, maxRadius });
  }

  public spawnPuddle(
    pos: THREE.Vector3,
    radius: number,
    colorHex: number,
    durationSec: number,
    isFriendly: boolean,
    dps: number,
    slowFactor: number,
  ): void {
    const geo = new THREE.CircleGeometry(radius, 24);
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: isFriendly ? 1.15 : 0.7,
      roughness: 0.12,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, pos.y + 0.03, pos.z);
    this.scene.add(mesh);

    this.puddles.push({
      mesh,
      position: new THREE.Vector3(pos.x, pos.y, pos.z),
      radius,
      life: 0,
      maxLife: durationSec,
      isFriendly,
      dps,
      slowFactor,
    });
  }

  public spawnProjectile(opts: Omit<LobProjectile, 'mesh' | 'life'>, colorHex: number, radius = 0.16): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 12, 12),
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 1.8,
        roughness: 0.15,
      }),
    );
    mesh.position.copy(opts.pos);
    this.scene.add(mesh);
    this.projectiles.push({ ...opts, mesh, life: 0 });
  }

  public update(
    dt: number,
    onProjectileImpact: (p: LobProjectile) => void,
    getFloorHeightAt?: (x: number, z: number) => number,
  ): void {
    const floorAt = getFloorHeightAt ?? (() => 0);
    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.SpriteMaterial).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.life / p.maxLife;
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.06) {
        p.mesh.position.y = 0.06;
        p.vel.multiplyScalar(0.5);
      }
      const sc = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.mesh.scale.setScalar(sc);
      (p.mesh.material as THREE.SpriteMaterial).opacity = (1 - t) * p.peakOpacity;
    }

    // Update beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.scene.remove(b.line);
        b.line.geometry.dispose();
        (b.line.material as THREE.Material).dispose();
        this.beams.splice(i, 1);
        continue;
      }
      (b.line.material as THREE.MeshBasicMaterial).opacity = (1 - b.life / b.maxLife) * b.baseOpacity;
    }

    // Update shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life >= r.maxLife) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - t, 2);
      r.mesh.scale.setScalar(1 + eased * r.maxRadius);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
    }

    // Update floor puddles
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const pud = this.puddles[i];
      pud.life += dt;
      if (pud.life >= pud.maxLife) {
        this.scene.remove(pud.mesh);
        pud.mesh.geometry.dispose();
        (pud.mesh.material as THREE.Material).dispose();
        this.puddles.splice(i, 1);
        continue;
      }
      const remaining = pud.maxLife - pud.life;
      if (remaining < 0.7) {
        (pud.mesh.material as THREE.MeshStandardMaterial).opacity = (remaining / 0.7) * 0.68;
      }
    }

    // Update flash lights
    for (let i = this.flashLights.length - 1; i >= 0; i--) {
      const fl = this.flashLights[i];
      fl.life += dt;
      if (fl.life >= fl.maxLife) {
        this.scene.remove(fl.light);
        this.flashLights.splice(i, 1);
      } else {
        fl.light.intensity = fl.baseIntensity * (1 - fl.life / fl.maxLife);
      }
    }

    // Update floor splatter decals
    for (let i = this.splatters.length - 1; i >= 0; i--) {
      const sp = this.splatters[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.splatters.splice(i, 1);
        continue;
      }
      const remaining = sp.maxLife - sp.life;
      if (remaining < 2.5) {
        (sp.mesh.material as THREE.MeshStandardMaterial).opacity = (remaining / 2.5) * sp.baseOpacity;
      }
    }

    // Update microbe disintegration gibs
    for (let i = this.gibs.length - 1; i >= 0; i--) {
      const gib = this.gibs[i];
      gib.life += dt;
      if (gib.life >= gib.maxLife) {
        this.scene.remove(gib.mesh);
        (gib.mesh.material as THREE.Material).dispose();
        this.gibs.splice(i, 1);
        continue;
      }
      gib.vel.y -= 14.5 * dt;
      gib.mesh.position.addScaledVector(gib.vel, dt);
      gib.mesh.rotation.x += gib.rotVel.x * dt;
      gib.mesh.rotation.y += gib.rotVel.y * dt;
      gib.mesh.rotation.z += gib.rotVel.z * dt;
      const bounceY = gib.floorY + 0.06;
      if (gib.mesh.position.y <= bounceY) {
        gib.mesh.position.y = bounceY;
        if (!gib.bounced) {
          gib.bounced = true;
          gib.vel.y = Math.abs(gib.vel.y) * 0.35;
          gib.vel.x *= 0.55;
          gib.vel.z *= 0.55;
        } else {
          gib.vel.set(0, 0, 0);
        }
      }
      const t = gib.life / gib.maxLife;
      const fadeScale = Math.max(0.05, 1 - t);
      gib.mesh.scale.setScalar(fadeScale);
    }

    // Update ejected spent shells / mist cartridges
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.life += dt;
      if (sh.life >= sh.maxLife) {
        this.scene.remove(sh.mesh);
        (sh.mesh.material as THREE.Material).dispose();
        this.shells.splice(i, 1);
        continue;
      }
      sh.vel.y -= 13.8 * dt;
      sh.mesh.position.addScaledVector(sh.vel, dt);
      sh.mesh.rotation.x += sh.rotVel.x * dt;
      sh.mesh.rotation.y += sh.rotVel.y * dt;
      sh.mesh.rotation.z += sh.rotVel.z * dt;
      const floorClamp = sh.floorY + 0.015;
      if (sh.mesh.position.y <= floorClamp) {
        sh.mesh.position.y = floorClamp;
        if (!sh.bounced) {
          sh.bounced = true;
          sh.vel.y = Math.abs(sh.vel.y) * 0.36;
          sh.vel.x *= 0.45;
          sh.vel.z *= 0.45;
          sh.rotVel.multiplyScalar(0.4);
        } else {
          sh.vel.set(0, 0, 0);
          sh.rotVel.set(0, 0, 0);
        }
      }
    }

    // Update persistent wall impact decals
    for (let i = this.wallDecals.length - 1; i >= 0; i--) {
      const wd = this.wallDecals[i];
      wd.life += dt;
      if (wd.life >= wd.maxLife) {
        this.scene.remove(wd.mesh);
        (wd.mesh.material as THREE.Material).dispose();
        this.wallDecals.splice(i, 1);
        continue;
      }
      const remaining = wd.maxLife - wd.life;
      if (remaining < 1.5) {
        (wd.mesh.material as THREE.MeshStandardMaterial).opacity = (remaining / 1.5) * wd.baseOpacity;
      }
    }

    // Update lobbed projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.life += dt;
      proj.vel.y -= 13.5 * dt;
      proj.pos.addScaledVector(proj.vel, dt);
      proj.mesh.position.copy(proj.pos);

      const groundY = floorAt(proj.pos.x, proj.pos.z);
      if (proj.pos.y <= groundY + 0.12 || proj.life > 3.5) {
        proj.pos.y = groundY + 0.08;
        onProjectileImpact(proj);
        this.scene.remove(proj.mesh);
        proj.mesh.geometry.dispose();
        (proj.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  public clearAll(): void {
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.SpriteMaterial).dispose();
    }
    this.particles.length = 0;

    for (const b of this.beams) {
      this.scene.remove(b.line);
      b.line.geometry.dispose();
      (b.line.material as THREE.Material).dispose();
    }
    this.beams.length = 0;

    for (const pud of this.puddles) {
      this.scene.remove(pud.mesh);
      pud.mesh.geometry.dispose();
      (pud.mesh.material as THREE.Material).dispose();
    }
    this.puddles.length = 0;

    for (const sp of this.splatters) {
      this.scene.remove(sp.mesh);
      (sp.mesh.material as THREE.Material).dispose();
    }
    this.splatters.length = 0;

    for (const gib of this.gibs) {
      this.scene.remove(gib.mesh);
      (gib.mesh.material as THREE.Material).dispose();
    }
    this.gibs.length = 0;

    for (const sh of this.shells) {
      this.scene.remove(sh.mesh);
      (sh.mesh.material as THREE.Material).dispose();
    }
    this.shells.length = 0;

    for (const wd of this.wallDecals) {
      this.scene.remove(wd.mesh);
      (wd.mesh.material as THREE.Material).dispose();
    }
    this.wallDecals.length = 0;

    for (const proj of this.projectiles) {
      this.scene.remove(proj.mesh);
      proj.mesh.geometry.dispose();
      (proj.mesh.material as THREE.Material).dispose();
    }
    this.projectiles.length = 0;

    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mesh.geometry.dispose();
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings.length = 0;

    for (const fl of this.flashLights) {
      this.scene.remove(fl.light);
    }
    this.flashLights.length = 0;
  }
}
