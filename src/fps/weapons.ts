import * as THREE from 'three';
import { EQUIPMENT, TIER_NAMES, type EquipmentDef } from '../data/equipment';
import { FPS_ONLY_EQUIPMENT } from './wave18Clinic';
import {
  createBottleLabelTexture,
  createPressureGaugeTexture,
  createSoftParticleTexture,
  createWatchFaceTexture,
} from './textures';
import type { AmmoModId } from './ammoMods';
import { getPapCamoSpec } from './aaaMaterials';
import { getTacticalLaserSpec } from './tacticalFx';
import type { HipOffset } from './portraitView';
import { buildSprayer, SPRAYER_MUZZLE_Z, type SprayerArt } from './sprayerArt';
import { computeAdsLaserBoost, computeAdsViewmodelPose } from './wave17Combat';

export interface WeaponState {
  id: string;
  tier: number; // 0 = Generic, 1 = Brand Name, 2 = Prescription Strength
  mag: number;
  reserve: number;
  maxMag: number;
  maxReserve: number;
  ammoMod?: AmmoModId;
}

export function getEffectiveEquipment(id: string, tier: number): EquipmentDef {
  const base = EQUIPMENT[id] ?? FPS_ONLY_EQUIPMENT[id] ?? EQUIPMENT.squirtBottle;
  let merged: EquipmentDef = { ...base };
  if (base.tiers) {
    for (let i = 0; i < Math.min(tier, base.tiers.length); i++) {
      merged = { ...merged, ...base.tiers[i].mods };
    }
  }
  return merged;
}

export function getTierLabel(tier: number): string {
  return TIER_NAMES[Math.min(tier, TIER_NAMES.length - 1)] ?? 'GENERIC';
}

const PACK_A_PUNCH_NAMES: Record<string, [string, string, string]> = {
  squirtBottle: ['ISOPROPYL SPRAYER', 'CLINICAL MISTER', 'BIO-PURIFIER 9000'],
  bleachSoaker: ['BLEACH SOAKER', 'CHLORINE CARBINE', 'HYPOCHLORITE CANNON'],
  lysolFogger: ['LYSOL FOGGER', 'AEROSOL STORM', 'NEBULIZER OMEGA'],
  uvWand: ['UV-C WAND', 'UV-C LANCE', 'SOLAR STERILIZER'],
  gelLauncher: ['GEL LAUNCHER', 'CRYO-GEL MORTAR', 'PURELL SINGULARITY'],
  defib: ['DEFIB PADDLES', 'CODE BLUE ARC', 'ZEUS PADDLES'],
  peroxideFoamer: ['PEROXIDE FOAMER', 'OXYGEN FOAM LANCE', 'HYDROGEN TSUNAMI'],
  ionizer9000: ['IONIZER 9000', 'IONIZER 9000-MK2', 'IONIZER 9000-X'],
  arcRailgun: ['UV-C ARC RAILGUN', 'ARC RAILGUN OVERVOLT', 'VIOLET EXTINCTION'],
};

export function getPackAPunchName(id: string, tier: number): string {
  const row = PACK_A_PUNCH_NAMES[id];
  if (row) return row[Math.max(0, Math.min(2, tier))];
  return getEffectiveEquipment(id, tier).name.toUpperCase();
}

/** Length of the sanitizing wipe swing; the melee cooldown (0.52 s) is a touch longer. */
const MELEE_SWING_SEC = 0.46;
/** The wipe's mist trail: how far from the eye the nozzle swings, and how much of the arc behind it stays wet (radians). */
const WIPE_RADIUS = 0.28;
const WIPE_ARC = 0.7;
/** Wipe keyframes: progress, then x, y, z, pitch, yaw, roll added to the hip pose. */
const MELEE_KEYS: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0],
  // Wind-up: cocked slightly right and down so the sleeve stays anchored off the right edge
  [0.16, 0.05, 0.005, 0.03, 0.12, -0.24, -0.2],
  // Strike: the forearm sweeps across level. Yaw stays under 0.4 so the coat sleeve's open end never swings into view
  [0.42, -0.08, -0.015, -0.06, -0.1, 0.36, 0.26],
  // Follow-through sinks a little and settles, arm still running off the right edge
  [0.6, -0.085, -0.045, -0.03, -0.17, 0.39, 0.29],
  [1, 0, 0, 0, 0, 0, 0],
];

/** Pose offset for a wipe at progress t (0 to 1); zeros when idle. Smooth between keys, eased on the way back. */
function meleePose(t: number): number[] {
  if (t < 0 || t >= 1) return [0, 0, 0, 0, 0, 0];
  let i = 0;
  while (i < MELEE_KEYS.length - 2 && t > MELEE_KEYS[i + 1][0]) i++;
  const a = MELEE_KEYS[i];
  const b = MELEE_KEYS[i + 1];
  const k = THREE.MathUtils.clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  // Snappy into the strike, a soft settle afterwards
  const e = i === 1 ? 1 - Math.pow(1 - k, 3) : k * k * (3 - 2 * k);
  const out: number[] = [];
  for (let c = 1; c < 7; c++) out.push(a[c] + (b[c] - a[c]) * e);
  return out;
}

/** A soft crescent streak, bright on its leading edge and fading behind, for the wipe's motion smear. */
function createWipeSmearTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  // u runs along the arc (0 trailing, 1 leading), v across its width
  const along = ctx.createLinearGradient(0, 0, 128, 0);
  along.addColorStop(0, 'rgba(255,255,255,0)');
  along.addColorStop(0.7, 'rgba(255,255,255,0.55)');
  along.addColorStop(0.94, 'rgba(255,255,255,1)');
  along.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = along;
  ctx.fillRect(0, 0, 128, 32);
  ctx.globalCompositeOperation = 'destination-in';
  const across = ctx.createLinearGradient(0, 0, 0, 32);
  across.addColorStop(0, 'rgba(0,0,0,0)');
  across.addColorStop(0.5, 'rgba(0,0,0,1)');
  across.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = across;
  ctx.fillRect(0, 0, 128, 32);
  // Broken into fine strands, so it reads as wiped spray and not a solid band
  ctx.globalCompositeOperation = 'destination-out';
  let seed = 19;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.15 + rnd() * 0.4})`;
    ctx.fillRect(rnd() * 100 - 20, rnd() * 32, 20 + rnd() * 60, 0.5 + rnd() * 1.4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * First-person 3D weapon viewmodel controller with sculpted LatheGeometry clinical
 * hardware, nitrile-gloved hands, lab-coat cuffs, animated triggers/pumps/drums/paddles,
 * dynamic muzzle flash + light, 3-stage reload choreography, equip raise, walk/sprint bob,
 * ADS alignment, and Pack-a-Punch emissive trims.
 */
export class WeaponViewModel {
  public readonly root = new THREE.Group();
  private readonly swayGroup = new THREE.Group();
  private readonly modelHolder = new THREE.Group();
  /** Extra hip position for tall screens; see portraitHipOffset. */
  public hipOffset: HipOffset = { x: 0, y: 0, z: 0 };
  private readonly muzzleLight = new THREE.PointLight(0x7dd3fc, 0, 6.5, 1.8);
  private readonly muzzleSprite: THREE.Sprite;
  private readonly muzzleSpriteMat: THREE.SpriteMaterial;
  private readonly laserGroup = new THREE.Group();
  private readonly laserBeam: THREE.Mesh;
  private readonly laserBeamMat: THREE.MeshBasicMaterial;
  private readonly laserLensMat: THREE.MeshStandardMaterial;
  private readonly ejectionPortAnchor = new THREE.Object3D();
  private readonly bottleLabelTex = createBottleLabelTexture();
  private readonly watchFaceTex = createWatchFaceTexture();
  private readonly pressureGaugeTex = createPressureGaugeTexture();
  private currentId = '';
  private currentTier = -1;
  private currentAmmoMod: AmmoModId | undefined = undefined;
  private laserEnabled = true;
  private laserBaseOpacity = 0.28;
  private laserBaseRadiusScale = 1;

  private activeTrigger: THREE.Object3D | null = null;
  /** Trigger angle at rest and how far a shot turns it. */
  private triggerRest = 0.28;
  private triggerPull = 0.36;
  private sprayerArt: SprayerArt | null = null;
  private activeDrum: THREE.Object3D | null = null;
  private activePump: THREE.Object3D | null = null;
  private activePumpBaseZ = -0.34;
  private activePaddleLeft: THREE.Object3D | null = null;
  private activePaddleRight: THREE.Object3D | null = null;
  private activePlasmaCoils: THREE.Object3D[] = [];
  private ventMat: THREE.MeshStandardMaterial | null = null;
  private ventHeat = 0;
  private papGlowMats: THREE.MeshStandardMaterial[] = [];

  private drumTargetRot = 0;
  private pumpKick = 0;
  private paddleClap = 0;
  private meleeSlashTimer = 0;
  /** How far through the wipe we are, 0 to 1; negative when idle. */
  private meleeT = -1;
  private readonly wipeArc: THREE.Mesh;
  private readonly wipeArcMat: THREE.MeshBasicMaterial;
  /** How bright the nozzle flash burns: a trigger sprayer barely glints. */
  private flashStrength = 1;
  private inspectTimer = 0;
  private recoilZ = 0;
  private recoilPitch = 0;
  private muzzleFlash = 0;
  private equipBlend = 0;
  private bobTime = 0;
  private adsBlend = 0;
  private reloadBlend = 0;
  private swayX = 0;
  private swayY = 0;

  constructor() {
    this.root.add(this.swayGroup);
    this.swayGroup.add(this.modelHolder);

    this.muzzleLight.position.set(0.0, 0.05, -0.58);
    this.swayGroup.add(this.muzzleLight);

    this.muzzleSpriteMat = new THREE.SpriteMaterial({
      map: createSoftParticleTexture(),
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.muzzleSprite = new THREE.Sprite(this.muzzleSpriteMat);
    this.muzzleSprite.position.set(0.0, 0.055, -0.42);
    this.muzzleSprite.scale.set(0.24, 0.24, 1);
    this.swayGroup.add(this.muzzleSprite);

    // Tactical rail laser sight module + additive laser beam (Wave 16)
    const laserBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, 0.02, 0.068),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.78 }),
    );
    this.laserGroup.add(laserBody);

    this.laserLensMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.2,
    });
    const laserLens = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.008, 10), this.laserLensMat);
    laserLens.rotation.x = Math.PI / 2;
    laserLens.position.set(0, 0, -0.036);
    this.laserGroup.add(laserLens);

    this.laserBeamMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beamGeo = new THREE.CylinderGeometry(0.0021, 0.0021, 6.5, 6, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, -3.286);
    this.laserBeam = new THREE.Mesh(beamGeo, this.laserBeamMat);
    this.laserGroup.add(this.laserBeam);

    this.laserGroup.position.set(0.044, 0.044, -0.26);
    this.swayGroup.add(this.laserGroup);

    // Right-side cartridge/capsule ejection port anchor
    this.ejectionPortAnchor.position.set(0.055, 0.04, -0.22);
    this.swayGroup.add(this.ejectionPortAnchor);

    // Mist trailed by the wipe: a curved ribbon whose leading edge is the nozzle itself, so it moves with the hand
    this.wipeArcMat = new THREE.MeshBasicMaterial({
      map: createWipeSmearTexture(),
      color: 0xd9fff6,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    // The arm swings about the eye, so the trail lies on a cylinder round it, from the nozzle (-z) back to the right
    const arcGeo = new THREE.CylinderGeometry(WIPE_RADIUS, WIPE_RADIUS, 0.075, 28, 1, true, Math.PI - WIPE_ARC, WIPE_ARC);
    this.wipeArc = new THREE.Mesh(arcGeo, this.wipeArcMat);
    this.wipeArc.position.set(0, 0.035, 0);
    this.wipeArc.visible = false;
    this.wipeArc.renderOrder = 5;
    this.swayGroup.add(this.wipeArc);

    this.setWeapon('squirtBottle', 0);
  }

  public setAmmoMod(ammoMod?: AmmoModId): void {
    if (this.currentAmmoMod === ammoMod) return;
    this.currentAmmoMod = ammoMod;
    this.applyTacticalLaserSpec();
  }

  private applyTacticalLaserSpec(): void {
    const spec = getTacticalLaserSpec(this.currentId, Math.max(0, this.currentTier), this.currentAmmoMod);
    this.laserEnabled = spec.enabled;
    this.laserBaseOpacity = spec.beamOpacity;
    this.laserGroup.visible = spec.enabled;
    this.laserLensMat.color.setHex(spec.colorHex);
    this.laserLensMat.emissive.setHex(spec.colorHex);
    this.laserBeamMat.color.setHex(spec.colorHex);
    this.laserBeamMat.opacity = spec.beamOpacity;
    this.laserBaseRadiusScale = spec.beamRadius / 0.0021;
    this.laserBeam.scale.set(this.laserBaseRadiusScale, this.laserBaseRadiusScale, 1);
  }

  /** Swaps the code-made sprayer for the modelled one, now and whenever it is picked up again. */
  public setSprayerArt(art: SprayerArt): void {
    this.sprayerArt = art;
    if (this.currentId !== 'squirtBottle') return;
    const { currentTier, currentAmmoMod, equipBlend } = this;
    this.currentId = '';
    this.setWeapon('squirtBottle', currentTier, currentAmmoMod);
    this.equipBlend = equipBlend;
  }

  public setWeapon(id: string, tier: number, ammoMod?: AmmoModId): void {
    if (this.currentId === id && this.currentTier === tier) {
      if (ammoMod !== this.currentAmmoMod) {
        this.setAmmoMod(ammoMod);
      }
      return;
    }
    this.currentId = id;
    this.currentTier = tier;
    this.currentAmmoMod = ammoMod;
    this.equipBlend = 1.0; // smooth raise-from-hip animation
    this.activeTrigger = null;
    this.triggerRest = 0.28;
    this.triggerPull = 0.36;
    this.activeDrum = null;
    this.activePump = null;
    this.activePaddleLeft = null;
    this.activePaddleRight = null;
    this.activePlasmaCoils = [];
    this.ventMat = null;
    this.ventHeat = 0;
    this.papGlowMats = [];
    this.drumTargetRot = 0;
    this.pumpKick = 0;
    this.paddleClap = 0;

    while (this.modelHolder.children.length > 0) {
      this.modelHolder.remove(this.modelHolder.children[0]);
    }

    const mesh = this.buildWeaponMesh(id, tier);
    this.modelHolder.add(mesh);
    if (tier >= 2) {
      mesh.traverse((obj) => {
        const m = (obj as THREE.Mesh).material;
        if (m instanceof THREE.MeshStandardMaterial && m.emissiveIntensity > 0) {
          this.papGlowMats.push(m);
        }
      });
    }

    const def = getEffectiveEquipment(id, tier);
    const fxCol = tier >= 2 ? 0xe879f9 : def.color;
    this.muzzleLight.color.setHex(fxCol);
    this.muzzleSpriteMat.color.setHex(fxCol);
    this.flashStrength = id === 'squirtBottle' ? 0.22 : 1;

    // Position muzzle flash sprite accurately per weapon barrel length
    const modelled = id === 'squirtBottle' && this.sprayerArt !== null;
    const muzzleZ = modelled ? SPRAYER_MUZZLE_Z : id === 'bleachSoaker' || id === 'uvWand' ? -0.66
      : id === 'ionizer9000' ? -0.64
        : id === 'arcRailgun' ? -0.74
        : id === 'lysolFogger' || id === 'gelLauncher' || id === 'peroxideFoamer' ? -0.56
          : id === 'defib' ? -0.38
            : -0.39;
    this.muzzleSprite.position.set(0, 0.05, muzzleZ);
    this.muzzleLight.position.set(0, 0.05, muzzleZ - 0.12);
    this.laserGroup.position.set(modelled ? 0 : 0.044, 0.046, modelled ? muzzleZ - 0.02 : muzzleZ + 0.14);
    // A spray bottle has no rail, so the modelled one shows the beam without the sight module
    for (const part of this.laserGroup.children) part.visible = part === this.laserBeam || !modelled;
    this.ejectionPortAnchor.position.set(0.055, 0.042, muzzleZ + 0.2);
    this.applyTacticalLaserSpec();
  }

  public triggerRecoil(id: string): void {
    const heavy = id === 'bleachSoaker' || id === 'gelLauncher' || id === 'defib' || id === 'arcRailgun';
    // Squeezing a hand sprayer barely moves it; a kick would pull the nozzle back out of its own mist
    const light = id === 'squirtBottle' && this.sprayerArt !== null;
    this.recoilZ = Math.min(0.14, this.recoilZ + (heavy ? 0.085 : light ? 0.01 : 0.038));
    this.recoilPitch = Math.min(0.22, this.recoilPitch + (heavy ? 0.12 : light ? 0.022 : 0.05));
    this.muzzleFlash = 1.0;
    if (this.ventMat) this.ventHeat = 1;

    if (this.activeDrum) {
      this.drumTargetRot += Math.PI / 3;
    }
    if (id === 'bleachSoaker' && this.activePump) {
      this.pumpKick = 1.0;
    }
    if (id === 'defib' && this.activePaddleLeft && this.activePaddleRight) {
      this.paddleClap = 1.0;
    }
  }

  public triggerMeleeSlash(): void {
    this.meleeSlashTimer = 1.0;
    this.meleeT = 0;
  }

  public triggerInspect(): void {
    this.inspectTimer = 1.4;
  }

  public addLookSway(dx: number, dy: number): void {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00028, -0.055, 0.055);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00028, -0.045, 0.045);
  }

  public update(
    dt: number,
    moveSpeedRatio: number,
    isSprinting: boolean,
    isAds: boolean,
    isReloading: boolean,
    reloadProgress = 0,
    slideBlend = 0,
  ): void {
    this.adsBlend = THREE.MathUtils.lerp(this.adsBlend, isAds && !isReloading ? 1 : 0, Math.min(1, dt * 12));
    this.reloadBlend = THREE.MathUtils.lerp(this.reloadBlend, isReloading ? 1 : 0, Math.min(1, dt * 10));
    this.equipBlend = Math.max(0, this.equipBlend - dt * 4.5);

    this.recoilZ = THREE.MathUtils.lerp(this.recoilZ, 0, Math.min(1, dt * 14));
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, dt * 12));
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, Math.min(1, dt * 9));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, Math.min(1, dt * 9));

    if (this.muzzleFlash > 0) {
      this.muzzleFlash = Math.max(0, this.muzzleFlash - dt * 16);
    }
    this.muzzleLight.intensity = this.muzzleFlash * 6.2 * this.flashStrength;
    this.muzzleSpriteMat.opacity = this.muzzleFlash * 0.88 * this.flashStrength;
    const flashScale = (0.16 + this.muzzleFlash * 0.24) * (0.5 + this.flashStrength * 0.5);
    this.muzzleSprite.scale.set(flashScale, flashScale, 1);

    // Per-weapon mechanical animations
    if (this.activeTrigger) {
      this.activeTrigger.rotation.x = this.triggerRest + this.muzzleFlash * this.triggerPull;
    }
    if (this.activeDrum) {
      this.activeDrum.rotation.z = THREE.MathUtils.lerp(
        this.activeDrum.rotation.z,
        this.drumTargetRot,
        Math.min(1, dt * 18),
      );
    }
    if (this.activePump) {
      this.pumpKick = Math.max(0, this.pumpKick - dt * 4.2);
      // Smooth back-and-forward pump stroke
      const stroke = Math.sin(this.pumpKick * Math.PI) * 0.085;
      this.activePump.position.z = this.activePumpBaseZ + stroke;
    }
    if (this.activePaddleLeft && this.activePaddleRight) {
      this.paddleClap = Math.max(0, this.paddleClap - dt * 6.5);
      const clap = Math.sin(this.paddleClap * Math.PI);
      this.activePaddleLeft.position.x = -0.155 + clap * 0.075;
      this.activePaddleLeft.rotation.y = -clap * 0.42;
      this.activePaddleLeft.position.z = -clap * 0.05;
      this.activePaddleRight.position.x = 0.065 - clap * 0.075;
      this.activePaddleRight.rotation.y = clap * 0.42;
      this.activePaddleRight.position.z = -clap * 0.05;
    }
    if (this.ventMat) {
      this.ventHeat = Math.max(0, this.ventHeat - dt * 1.3);
      this.ventMat.emissiveIntensity = 0.4 + this.ventHeat * 3.2;
    }
    if (this.activePlasmaCoils.length > 0) {
      const spinSpeed = 3.2 + this.muzzleFlash * 11.0;
      for (let i = 0; i < this.activePlasmaCoils.length; i++) {
        this.activePlasmaCoils[i].rotation.z += dt * spinSpeed * (i % 2 === 0 ? 1 : -1.25);
      }
    }
    if (this.meleeT >= 0) {
      this.meleeT += dt / MELEE_SWING_SEC;
      if (this.meleeT >= 1) this.meleeT = -1;
    }
    this.meleeSlashTimer = this.meleeT >= 0 ? 1 - this.meleeT : 0;
    if (this.inspectTimer > 0) {
      this.inspectTimer = Math.max(0, this.inspectTimer - dt);
      if (isAds || isReloading || this.muzzleFlash > 0.2) this.inspectTimer = 0;
    }
    if (this.papGlowMats.length > 0) {
      const pulse = 0.8 + Math.sin(this.bobTime * 1.1) * 0.35;
      const hue = 0.82 + Math.sin(this.bobTime * 0.45) * 0.1;
      for (const mat of this.papGlowMats) {
        mat.emissive.setHSL(hue, 0.9, 0.55);
        mat.emissiveIntensity = pulse;
      }
    }

    const freq = isSprinting ? 11.0 : 7.2;
    if (moveSpeedRatio > 0.05) {
      this.bobTime += dt * freq * Math.min(1.2, moveSpeedRatio);
    } else {
      this.bobTime += dt * 1.2;
    }

    const bobAmp = moveSpeedRatio > 0.05 ? (isAds ? 0.002 : isSprinting ? 0.014 : 0.0075) : 0.0018;
    const bobX = Math.cos(this.bobTime) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobTime)) * bobAmp * 1.15;

    const equipDrop = this.equipBlend * this.equipBlend * 0.24;

    // 3-Stage Reload Choreography (Stage 1: dip/tilt -> Stage 2: twist/refill pulse -> Stage 3: snappy rack/seat)
    let reloadDropY = 0;
    let reloadShiftX = 0;
    let reloadShiftZ = 0;
    let reloadPitch = 0;
    let reloadRoll = 0;
    if (this.reloadBlend > 0.005) {
      const p = THREE.MathUtils.clamp(reloadProgress, 0, 1);
      if (p < 0.28) {
        const t = p / 0.28;
        const ease = t * t * (3 - 2 * t);
        reloadDropY = ease * 0.19;
        reloadShiftX = -ease * 0.05;
        reloadPitch = -ease * 0.48;
        reloadRoll = ease * 0.45;
      } else if (p < 0.72) {
        const t = (p - 0.28) / 0.44;
        const shake = Math.sin(t * Math.PI * 4) * 0.014;
        reloadDropY = 0.19 + Math.sin(t * Math.PI) * 0.035;
        reloadShiftX = -0.05 + shake;
        reloadShiftZ = Math.sin(t * Math.PI) * 0.04;
        reloadPitch = -0.48 + Math.sin(t * Math.PI * 2) * 0.08;
        reloadRoll = 0.45 + Math.sin(t * Math.PI * 3) * 0.12;
      } else {
        const t = (p - 0.72) / 0.28;
        const ease = 1 - Math.pow(1 - t, 3);
        const rackBump = Math.sin(t * Math.PI) * 0.035;
        reloadDropY = (1 - ease) * 0.19 - rackBump * 0.4;
        reloadShiftX = -(1 - ease) * 0.05;
        reloadShiftZ = rackBump;
        reloadPitch = -(1 - ease) * 0.48 + rackBump * 2.4;
        reloadRoll = (1 - ease) * 0.45;
      }
      reloadDropY *= this.reloadBlend;
      reloadShiftX *= this.reloadBlend;
      reloadShiftZ *= this.reloadBlend;
      reloadPitch *= this.reloadBlend;
      reloadRoll *= this.reloadBlend;
    }

    const slash = meleePose(this.meleeT);
    const slashX = slash[0];
    const slashY = slash[1];
    const slashZ = slash[2];
    const slashPitch = slash[3];
    const slashYaw = slash[4];
    const slashRoll = slash[5];
    // The smear shows only while the arm is moving fastest, sweeping right to left
    const strikeT = this.meleeT >= 0 ? THREE.MathUtils.clamp((this.meleeT - 0.14) / 0.38, 0, 1) : 0;
    const smear = this.meleeT >= 0 ? Math.sin(strikeT * Math.PI) : 0;
    this.wipeArc.visible = smear > 0.02;
    if (this.wipeArc.visible) {
      this.wipeArcMat.opacity = smear * 0.26;
      // Thins as it hangs in the air
      this.wipeArc.scale.y = 0.7 + strikeT * 0.6;
    }

    const inspectWave = this.inspectTimer > 0 ? Math.sin((this.inspectTimer / 1.4) * Math.PI) : 0;
    const inspX = -inspectWave * 0.14;
    const inspY = inspectWave * 0.06;
    const inspYaw = inspectWave * 0.72;
    const inspRoll = -inspectWave * 0.42;

    const slideDropY = 0.045 * slideBlend;
    const slideYaw = 0.14 * slideBlend;
    const slideRoll = -0.26 * slideBlend;

    const adsPose = computeAdsViewmodelPose(this.currentId, this.adsBlend);
    const dampedSwayX = this.swayX * adsPose.swayScale;
    const dampedSwayY = this.swayY * adsPose.swayScale;

    this.swayGroup.position.set(
      adsPose.x + this.hipOffset.x * (1 - this.adsBlend) + dampedSwayX + bobX + reloadShiftX + slashX + inspX,
      adsPose.y + this.hipOffset.y * (1 - this.adsBlend) + dampedSwayY - bobY - reloadDropY - equipDrop + slashY + inspY - slideDropY,
      adsPose.z + this.hipOffset.z * (1 - this.adsBlend) + this.recoilZ + reloadShiftZ + slashZ,
    );

    const sprintRoll = isSprinting && !isAds ? 0.24 : 0;
    const sprintYaw = isSprinting && !isAds ? 0.28 : 0;
    this.swayGroup.rotation.set(
      this.recoilPitch + reloadPitch - equipDrop * 1.6 + slashPitch,
      sprintYaw - dampedSwayX * 1.8 + slashYaw + inspYaw + slideYaw,
      sprintRoll + dampedSwayX * 1.2 + reloadRoll + slashRoll + inspRoll + slideRoll,
    );

    // Tactical laser beam visibility & ADS focus boost
    const laserActive =
      this.laserEnabled &&
      this.reloadBlend < 0.15 &&
      this.meleeSlashTimer <= 0 &&
      this.inspectTimer <= 0 &&
      this.equipBlend < 0.35;
    this.laserBeam.visible = laserActive;
    if (laserActive) {
      const laserBoost = computeAdsLaserBoost(this.laserBaseOpacity, this.adsBlend);
      this.laserBeamMat.opacity = laserBoost.opacity * (this.currentId === 'squirtBottle' && this.sprayerArt ? 0.4 : 1);
      const rs = this.laserBaseRadiusScale * laserBoost.radiusScale;
      this.laserBeam.scale.set(rs, rs, 1);
      this.laserLensMat.emissiveIntensity = laserBoost.lensEmissive;
    }
  }

  public getMuzzleWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    this.muzzleSprite.getWorldPosition(target);
    return target;
  }

  public getEjectionPortWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    this.ejectionPortAnchor.getWorldPosition(target);
    return target;
  }

  /** Smooth sculpted nitrile-gloved clinical hand + teal scrubs cuff + tailored lab-coat sleeve. */
  private buildGlovedHand(
    side: 'right' | 'left',
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
  ): THREE.Group {
    const hand = new THREE.Group();
    hand.position.set(pos[0], pos[1], pos[2]);
    hand.rotation.set(rot[0], rot[1], rot[2]);

    const gloveMat = new THREE.MeshPhysicalMaterial({
      color: 0x0369a1, // tactical nitrile blue
      roughness: 0.34,
      metalness: 0.12,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
    });
    const scrubsMat = new THREE.MeshStandardMaterial({
      color: 0x0f5156, // deep EugeneLand teal scrubs
      roughness: 0.85,
    });
    const coatMat = new THREE.MeshStandardMaterial({
      color: 0x26313b, // sleek dark charcoal tactical medical jacket (never blows out white!)
      roughness: 0.82,
      metalness: 0.08,
    });

    // Ergonomic rounded palm (no blocky cubes)
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 12), gloveMat);
    palm.scale.set(0.84, 0.72, 1.08);
    hand.add(palm);

    // Smooth curled fingers gripping the handle
    const dirX = side === 'right' ? -1 : 1;
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0082, 0.032, 6, 10), gloveMat);
      f.rotation.z = Math.PI / 2;
      f.rotation.y = dirX * 0.18;
      f.position.set(dirX * 0.022, -0.015 + i * 0.013, -0.032 + Math.abs(i - 1.5) * 0.003);
      hand.add(f);
    }

    // Natural thumb wrapping over upper grip
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.034, 6, 10), gloveMat);
    thumb.rotation.x = Math.PI / 2.3;
    thumb.rotation.z = dirX * -0.25;
    thumb.position.set(dirX * 0.03, 0.024, -0.014);
    hand.add(thumb);

    // Tapered gloved wrist + rolled glove bead + scrub cuff + lab coat forearm
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.033, 0.075, 14), gloveMat);
    wrist.rotation.x = Math.PI / 2;
    wrist.position.set(0, -0.008, 0.064);
    hand.add(wrist);

    const gloveBead = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.0035, 8, 16), gloveMat);
    gloveBead.position.set(0, -0.009, 0.101);
    hand.add(gloveBead);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.039, 0.048, 14), scrubsMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, -0.012, 0.12);
    hand.add(cuff);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.054, 0.26, 16), coatMat);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(side === 'right' ? 0.014 : -0.014, -0.022, 0.25);
    hand.add(sleeve);

    if (side === 'right') {
      const watchBand = new THREE.Mesh(
        new THREE.TorusGeometry(0.035, 0.005, 6, 14),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }),
      );
      watchBand.position.set(0, -0.01, 0.082);
      const watchGroup = new THREE.Group();
      watchGroup.position.set(-0.026, 0.016, 0.082);
      watchGroup.rotation.set(-0.18, 0, 0.65);
      const watchBezel = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, 0.008, 0.028),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.32, metalness: 0.68 }),
      );
      const watchScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.018, 0.023),
        new THREE.MeshStandardMaterial({
          map: this.watchFaceTex,
          emissive: 0xffffff,
          emissiveMap: this.watchFaceTex,
          emissiveIntensity: 0.95,
          roughness: 0.18,
        }),
      );
      watchScreen.rotation.x = -Math.PI / 2;
      watchScreen.position.y = 0.0045;
      watchGroup.add(watchBezel, watchScreen);
      hand.add(watchBand, watchGroup);
    }

    return hand;
  }

  private buildWeaponMesh(id: string, tier: number): THREE.Group {
    const g = new THREE.Group();

    const pap = getPapCamoSpec(tier);
    if (id === 'squirtBottle' && this.sprayerArt) {
      const glow = tier > 0 ? { color: getEffectiveEquipment(id, tier).color, emissive: pap.emissiveHex, intensity: pap.emissiveIntensity } : null;
      const sprayer = buildSprayer(this.sprayerArt, glow);
      this.activeTrigger = sprayer.trigger;
      this.triggerRest = 0;
      this.triggerPull = -0.2;
      return sprayer.group;
    }
    const papEmissive = pap.emissiveHex;
    const papIntensity = pap.emissiveIntensity;

    const darkPolymer = new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      roughness: Math.max(0.06, 0.42 * pap.roughnessScale),
      metalness: Math.min(1, 0.32 + pap.metalnessBoost),
      emissive: papEmissive,
      emissiveIntensity: papIntensity * 0.35,
      clearcoat: pap.clearcoat,
      clearcoatRoughness: pap.clearcoatRoughness,
      iridescence: pap.iridescence,
      iridescenceIOR: pap.iridescenceIOR,
      envMapIntensity: 1.45,
    });
    const brushedSteel = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: Math.max(0.06, 0.2 * pap.roughnessScale),
      metalness: Math.min(1, 0.86 + pap.metalnessBoost),
      emissive: papEmissive,
      emissiveIntensity: papIntensity * 0.4,
      clearcoat: pap.clearcoat,
      clearcoatRoughness: pap.clearcoatRoughness,
      iridescence: pap.iridescence,
      iridescenceIOR: pap.iridescenceIOR,
      envMapIntensity: 1.45,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.26,
      metalness: 0.82,
    });
    // Zero-transmission translucent polymer (no extra scene render pass on iPhone)
    const translucentShellMat = new THREE.MeshStandardMaterial({
      color: 0xe6f4fa,
      roughness: 0.24,
      metalness: 0.08,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });

    if (id === 'bleachSoaker') {
      // Tactical Bleach Super Soaker Hydro-Carbine with Sculpted Tanks, Pressure Gauge & Sliding Pump
      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: tier >= 2 ? 0x3b0764 : 0xeab308,
        roughness: Math.max(0.06, 0.32 * pap.roughnessScale),
        metalness: Math.min(1, 0.22 + pap.metalnessBoost),
        emissive: papEmissive,
        emissiveIntensity: papIntensity * 0.4,
        clearcoat: pap.clearcoat,
        clearcoatRoughness: pap.clearcoatRoughness,
        iridescence: pap.iridescence,
        iridescenceIOR: pap.iridescenceIOR,
        envMapIntensity: 1.45,
      });

      // Contoured cylindrical-oval main receiver
      const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 0.52, 18), bodyMat);
      receiver.rotation.x = Math.PI / 2;
      receiver.scale.set(0.92, 1.0, 1.12);
      receiver.position.set(0, -0.005, -0.08);
      g.add(receiver);

      const receiverCap = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 12), darkPolymer);
      receiverCap.scale.set(0.92, 1.08, 0.65);
      receiverCap.position.set(0, -0.005, 0.18);
      g.add(receiverCap);

      // Matte top rail + notched picatinny ribs + reflex sight ring + rear tritium dots
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.018, 0.38), darkPolymer);
      rail.position.set(0, 0.068, -0.14);
      g.add(rail);
      for (let r = 0; r < 6; r++) {
        const notch = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.006, 0.016), brushedSteel);
        notch.position.set(0, 0.079, 0.02 - r * 0.052);
        g.add(notch);
      }
      const tritiumMat = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x14b8a6, emissiveIntensity: 1.5 });
      for (const tx of [-0.012, 0.012]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.016, 0.014), darkPolymer);
        post.position.set(tx, 0.088, -0.05);
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 6, 6), tritiumMat);
        dot.position.set(tx, 0.092, -0.042);
        g.add(post, dot);
      }

      const sight = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0045, 8, 18), brushedSteel);
      sight.position.set(0, 0.108, -0.26);
      g.add(sight);

      const sightDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.0038, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0x7fffd4 }),
      );
      sightDot.position.set(0, 0.108, -0.26);
      g.add(sightDot);

      // Textured brass 85 PSI pressure gauge mounted on upper left receiver facing the eye
      const gaugeGroup = new THREE.Group();
      gaugeGroup.position.set(-0.042, 0.068, 0.038);
      gaugeGroup.rotation.set(-0.28, -0.26, 0);
      const gaugeHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 16), brassMat);
      gaugeHousing.rotation.x = Math.PI / 2;
      const gaugeFace = new THREE.Mesh(
        new THREE.CircleGeometry(0.018, 16),
        new THREE.MeshStandardMaterial({ map: this.pressureGaugeTex, roughness: 0.28 }),
      );
      gaugeFace.position.z = 0.009;
      gaugeGroup.add(gaugeHousing, gaugeFace);
      g.add(gaugeGroup);

      // Dual sculpted LatheGeometry translucent pressurized bleach tanks + glowing inner fluid
      const tankProfile = [
        new THREE.Vector2(0.0, -0.16),
        new THREE.Vector2(0.024, -0.16),
        new THREE.Vector2(0.033, -0.13),
        new THREE.Vector2(0.034, 0.12),
        new THREE.Vector2(0.024, 0.155),
        new THREE.Vector2(0.014, 0.165),
      ];
      const tankGeo = new THREE.LatheGeometry(tankProfile, 18);
      const fluidMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: tier >= 2 ? 0xe879f9 : 0xfacc15,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      });
      for (const sx of [-0.052, 0.052]) {
        const tankFluid = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.25, 14), fluidMat);
        tankFluid.rotation.x = Math.PI / 2;
        tankFluid.position.set(sx, 0.064, -0.05);
        g.add(tankFluid);

        const tankShell = new THREE.Mesh(tankGeo, translucentShellMat);
        tankShell.rotation.x = Math.PI / 2;
        tankShell.position.set(sx, 0.064, -0.05);
        g.add(tankShell);

        for (const bz of [-0.14, 0.06]) {
          const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.004, 8, 16), brushedSteel);
          clamp.position.set(sx, 0.064, bz);
          g.add(clamp);
        }
      }

      // Extended high-pressure lance barrel + cooling shroud + brass nozzle tip
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.39, 14), brushedSteel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.014, -0.47);
      g.add(barrel);

      const muzzleCollar = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0045, 8, 16), darkPolymer);
      muzzleCollar.position.set(0, 0.014, -0.63);
      g.add(muzzleCollar);

      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.02, 0.065, 12), brassMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(0, 0.014, -0.68);
      g.add(tip);

      // Ergonomic contoured pistol grip + curved trigger
      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.085, 6, 10), darkPolymer);
      grip.position.set(0, -0.095, 0.045);
      grip.rotation.x = 0.24;
      g.add(grip);

      const trig = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.032, 6, 8), brassMat);
      trig.position.set(0, -0.055, -0.005);
      trig.rotation.x = 0.28;
      this.activeTrigger = trig;
      g.add(trig);

      // Animated sliding pump foregrip + left hand attached to pump group!
      const pumpGroup = new THREE.Group();
      this.activePumpBaseZ = -0.34;
      pumpGroup.position.set(0, -0.042, this.activePumpBaseZ);

      const pumpBody = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.16, 14), darkPolymer);
      pumpBody.rotation.x = Math.PI / 2;
      pumpGroup.add(pumpBody);

      for (let r = -2; r <= 2; r++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.0035, 6, 14), bodyMat);
        rib.position.set(0, 0, r * 0.028);
        pumpGroup.add(rib);
      }
      pumpGroup.add(this.buildGlovedHand('left', [-0.045, -0.022, 0.02], [0.08, 0.38, -0.2]));
      this.activePump = pumpGroup;
      g.add(pumpGroup);

      g.add(this.buildGlovedHand('right', [0.02, -0.105, 0.07], [0.15, -0.08, 0]));
      return g;
    }

    if (id === 'uvWand') {
      // Clinical UV-C Dual-Tube Sterilizer Emitter with Protective Chrome Cage & Power LED Bar
      const bodyProfile = [
        new THREE.Vector2(0.0, -0.18),
        new THREE.Vector2(0.036, -0.18),
        new THREE.Vector2(0.046, -0.14),
        new THREE.Vector2(0.044, 0.14),
        new THREE.Vector2(0.034, 0.19),
        new THREE.Vector2(0.028, 0.21),
      ];
      const body = new THREE.Mesh(new THREE.LatheGeometry(bodyProfile, 20), darkPolymer);
      body.rotation.x = Math.PI / 2;
      body.position.set(0, 0.008, -0.06);
      g.add(body);

      // Glowing power charge LED bar on top spine
      for (let i = 0; i < 4; i++) {
        const led = new THREE.Mesh(
          new THREE.BoxGeometry(0.016, 0.006, 0.022),
          new THREE.MeshStandardMaterial({
            color: 0xe9d5ff,
            emissive: tier >= 2 ? 0xf0abfc : 0xa855f7,
            emissiveIntensity: 1.8,
          }),
        );
        led.position.set(0, 0.052, 0.05 - i * 0.038);
        g.add(led);
      }

      // Dual parallel glowing quartz UV-C cathode tubes
      const quartzMat = new THREE.MeshStandardMaterial({
        color: 0xf3e8ff,
        emissive: tier >= 2 ? 0xe879f9 : 0xa855f7,
        emissiveIntensity: 2.3,
        roughness: 0.12,
      });
      for (const sx of [-0.016, 0.016]) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.44, 14), quartzMat);
        tube.rotation.x = Math.PI / 2;
        tube.position.set(sx, 0.01, -0.45);
        g.add(tube);

        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), brushedSteel);
        cap.position.set(sx, 0.01, -0.67);
        g.add(cap);
      }

      // Brushed aluminum emitter rings + 4-rail protective cage
      for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.005, 8, 18), brushedSteel);
        ring.position.set(0, 0.01, -0.26 - i * 0.125);
        g.add(ring);
      }
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2 + Math.PI / 4;
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.43, 8), brushedSteel);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(Math.cos(ang) * 0.04, 0.01 + Math.sin(ang) * 0.04, -0.46);
        g.add(rail);
      }

      g.add(this.buildGlovedHand('right', [0.025, -0.068, 0.06], [0.1, -0.06, 0]));
      g.add(this.buildGlovedHand('left', [-0.045, -0.048, -0.18], [0.06, 0.35, -0.18]));
      return g;
    }

    if (id === 'lysolFogger') {
      // Heavy Pressurized Aerosol Fogger with LatheGeometry Canister, Brass Regulator & Dispersion Bell
      const canisterProfile = [
        new THREE.Vector2(0.0, -0.19),
        new THREE.Vector2(0.062, -0.19),
        new THREE.Vector2(0.072, -0.165),
        new THREE.Vector2(0.072, 0.145),
        new THREE.Vector2(0.056, 0.185),
        new THREE.Vector2(0.036, 0.205),
      ];
      const canister = new THREE.Mesh(
        new THREE.LatheGeometry(canisterProfile, 22),
        new THREE.MeshStandardMaterial({
          color: 0x15803d,
          roughness: 0.28,
          metalness: 0.48,
          emissive: papEmissive,
          emissiveIntensity: papIntensity * 0.4,
        }),
      );
      canister.rotation.x = Math.PI / 2;
      canister.position.set(0, -0.02, -0.08);
      g.add(canister);

      // Matte clinical band + hazard warning label collar around canister + top carry handle/sight bar
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.074, 0.074, 0.095, 22, 1, true),
        new THREE.MeshStandardMaterial({ map: this.bottleLabelTex, roughness: 0.44 }),
      );
      band.rotation.x = Math.PI / 2;
      band.rotation.y = Math.PI * 0.7;
      band.position.set(0, -0.02, -0.08);
      g.add(band);

      const carryBar = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.28, 10), brushedSteel);
      carryBar.rotation.x = Math.PI / 2;
      carryBar.position.set(0, 0.092, -0.22);
      g.add(carryBar);
      for (const cz of [-0.09, -0.35]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.042, 0.022), darkPolymer);
        post.position.set(0, 0.07, cz);
        g.add(post);
      }

      // Brass pressure regulator valve + side PSI dial
      const valveStem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.042, 14), brassMat);
      valveStem.position.set(0, 0.065, -0.02);
      g.add(valveStem);

      const valveWheel = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0055, 8, 16), darkPolymer);
      valveWheel.rotation.x = Math.PI / 2;
      valveWheel.position.set(0, 0.088, -0.02);
      g.add(valveWheel);

      const foggerGauge = new THREE.Group();
      foggerGauge.position.set(-0.042, 0.056, -0.02);
      foggerGauge.rotation.y = -Math.PI * 0.32;
      const fGBody = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.014, 16), brassMat);
      fGBody.rotation.x = Math.PI / 2;
      const fGDial = new THREE.Mesh(
        new THREE.CircleGeometry(0.015, 16),
        new THREE.MeshStandardMaterial({ map: this.pressureGaugeTex, roughness: 0.3 }),
      );
      fGDial.position.z = 0.008;
      foggerGauge.add(fGBody, fGDial);
      g.add(foggerGauge);

      // Sculpted LatheGeometry flared dispersion bell
      const bellProfile = [
        new THREE.Vector2(0.036, -0.12),
        new THREE.Vector2(0.044, -0.06),
        new THREE.Vector2(0.064, 0.04),
        new THREE.Vector2(0.092, 0.12),
        new THREE.Vector2(0.086, 0.125),
      ];
      const cone = new THREE.Mesh(new THREE.LatheGeometry(bellProfile, 22), brushedSteel);
      cone.rotation.x = -Math.PI / 2;
      cone.position.set(0, -0.02, -0.39);
      g.add(cone);

      const glowTip = new THREE.Mesh(
        new THREE.TorusGeometry(0.089, 0.0075, 8, 22),
        new THREE.MeshStandardMaterial({
          color: 0xbef264,
          emissive: tier >= 2 ? 0xe879f9 : 0x84cc16,
          emissiveIntensity: 1.8,
        }),
      );
      glowTip.position.set(0, -0.02, -0.51);
      g.add(glowTip);

      // Ergonomic side trigger handle
      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.07, 6, 10), darkPolymer);
      grip.position.set(0, -0.105, 0.05);
      grip.rotation.x = 0.22;
      g.add(grip);

      g.add(this.buildGlovedHand('right', [0.03, -0.095, 0.08], [0.12, -0.1, 0]));
      g.add(this.buildGlovedHand('left', [-0.06, -0.04, -0.2], [0.05, 0.35, -0.22]));
      return g;
    }

    if (id === 'defib') {
      // Sculpted Dual High-Voltage AED Paddles that Clap Inward on Fire!
      const plateMat = new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: tier >= 2 ? 0xe879f9 : 0x38bdf8,
        emissiveIntensity: 2.0,
        metalness: 0.85,
        roughness: 0.15,
      });
      const chargeMat = new THREE.MeshStandardMaterial({
        color: 0x7fffd4,
        emissive: 0x10b981,
        emissiveIntensity: 1.8,
      });

      const buildPaddle = (side: 'left' | 'right'): THREE.Group => {
        const pGroup = new THREE.Group();
        pGroup.position.set(side === 'left' ? -0.155 : 0.065, -0.01, 0);

        // Sculpted rounded polymer paddle housing
        const housing = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.056, 8, 14), darkPolymer);
        housing.scale.set(1.05, 1.08, 0.56);
        housing.position.set(0, 0, -0.3);
        pGroup.add(housing);

        // Conductive brushed-steel + glowing electric front plate
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.016, 18), plateMat);
        plate.rotation.x = Math.PI / 2;
        plate.scale.set(0.95, 1.32, 1);
        plate.position.set(0, 0, -0.334);
        pGroup.add(plate);

        // Top LED charge bar
        const ledBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.008, 0.012), chargeMat);
        ledBar.position.set(0, 0.062, -0.305);
        pGroup.add(ledBar);

        // Curved ergonomic brass grip arch behind paddle
        const gripLoop = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.011, 8, 16, Math.PI), brassMat);
        gripLoop.rotation.y = Math.PI / 2;
        gripLoop.rotation.z = -Math.PI / 2;
        gripLoop.position.set(0, 0, -0.255);
        pGroup.add(gripLoop);

        // Coiled power cord tail dropping off the bottom
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.08, 8), darkPolymer);
        cord.position.set(0, -0.085, -0.27);
        pGroup.add(cord);

        pGroup.add(
          this.buildGlovedHand(
            side,
            [side === 'right' ? 0.022 : -0.022, -0.035, -0.19],
            [0.12, side === 'right' ? -0.12 : 0.12, 0],
          ),
        );
        return pGroup;
      };

      const leftP = buildPaddle('left');
      const rightP = buildPaddle('right');
      this.activePaddleLeft = leftP;
      this.activePaddleRight = rightP;
      g.add(leftP);
      g.add(rightP);
      return g;
    }

    if (id === 'gelLauncher') {
      // Sculpted Sanitizer Rotary 6-Chamber Gel Launcher with Steel Endplates & Top Rail
      const drumGroup = new THREE.Group();
      drumGroup.position.set(0, -0.015, -0.15);

      const drumCore = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.175, 14), darkPolymer);
      drumCore.rotation.x = Math.PI / 2;
      drumGroup.add(drumCore);

      // Front & rear brushed steel rotary endplates
      for (const ez of [-0.082, 0.082]) {
        const endplate = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.012, 18), brushedSteel);
        endplate.rotation.x = Math.PI / 2;
        endplate.position.set(0, 0, ez);
        drumGroup.add(endplate);
      }

      const podMat = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: tier >= 2 ? 0xe879f9 : 0x06b6d4,
        emissiveIntensity: 1.4,
        roughness: 0.16,
      });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.115, 6, 10), podMat);
        pod.rotation.x = Math.PI / 2;
        pod.position.set(Math.cos(a) * 0.053, Math.sin(a) * 0.053, 0);
        drumGroup.add(pod);
      }
      this.activeDrum = drumGroup;
      g.add(drumGroup);

      // Top bridge rail + notched ribs + reflex sight ring + cyan reticle dot
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.018, 0.44), darkPolymer);
      topRail.position.set(0, 0.074, -0.22);
      g.add(topRail);
      for (let r = 0; r < 6; r++) {
        const notch = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.006, 0.016), brushedSteel);
        notch.position.set(0, 0.085, -0.04 - r * 0.06);
        g.add(notch);
      }

      const sightRing = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 8, 16), brushedSteel);
      sightRing.position.set(0, 0.106, -0.34);
      const reticleDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.004, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
      );
      reticleDot.position.set(0, 0.106, -0.34);
      g.add(sightRing, reticleDot);

      // Fluted launcher barrel + 3 cooling rings + steel muzzle brake
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.35, 18), darkPolymer);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, 0.022, -0.37);
      g.add(tube);
      for (const rz of [-0.26, -0.36, -0.46]) {
        const cool = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.0045, 8, 18), brushedSteel);
        cool.position.set(0, 0.022, rz);
        g.add(cool);
      }

      const muzzleRing = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.007, 8, 18), brushedSteel);
      muzzleRing.position.set(0, 0.022, -0.545);
      g.add(muzzleRing);

      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.08, 6, 10), darkPolymer);
      grip.position.set(0, -0.095, 0.035);
      grip.rotation.x = 0.24;
      g.add(grip);

      g.add(this.buildGlovedHand('right', [0.025, -0.1, 0.06], [0.14, -0.08, 0]));
      g.add(this.buildGlovedHand('left', [-0.05, -0.07, -0.28], [0.08, 0.36, -0.2]));
      return g;
    }

    if (id === 'ionizer9000') {
      // Wonder Weapon: Ionizer 9000 — Sci-Fi Plasma-Coil Cannon with Rotating Magnetic Coils
      const chassisMat = new THREE.MeshPhysicalMaterial({
        color: tier >= 2 ? 0x2e1065 : 0x0f172a,
        roughness: Math.max(0.06, 0.26 * pap.roughnessScale),
        metalness: Math.min(1, 0.68 + pap.metalnessBoost),
        emissive: papEmissive,
        emissiveIntensity: papIntensity * 0.45,
        clearcoat: pap.clearcoat,
        clearcoatRoughness: pap.clearcoatRoughness,
        iridescence: pap.iridescence,
        iridescenceIOR: pap.iridescenceIOR,
        envMapIntensity: 1.45,
      });
      const plasmaMat = new THREE.MeshStandardMaterial({
        color: 0xf0abfc,
        emissive: tier >= 2 ? 0x22d3ee : 0xe879f9,
        emissiveIntensity: 2.3,
        roughness: 0.12,
      });
      const cyanTrimMat = new THREE.MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.75,
        roughness: 0.2,
      });

      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.48, 16), chassisMat);
      body.rotation.x = Math.PI / 2;
      body.position.set(0, -0.004, -0.12);
      g.add(body);

      const coreTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 16), plasmaMat);
      coreTube.rotation.x = Math.PI / 2;
      coreTube.position.set(0, 0.026, -0.34);
      g.add(coreTube);

      // 3 Rotating Sci-Fi Plasma Coils along the emitter barrel
      for (let i = 0; i < 3; i++) {
        const coilGroup = new THREE.Group();
        coilGroup.position.set(0, 0.026, -0.27 - i * 0.145);
        const torus = new THREE.Mesh(new THREE.TorusGeometry(0.052 - i * 0.005, 0.007, 8, 18), cyanTrimMat);
        coilGroup.add(torus);
        for (let f = 0; f < 3; f++) {
          const ang = (f / 3) * Math.PI * 2;
          const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.022, 0.028), brushedSteel);
          fin.position.set(Math.cos(ang) * (0.05 - i * 0.005), Math.sin(ang) * (0.05 - i * 0.005), 0);
          fin.rotation.z = ang;
          coilGroup.add(fin);
        }
        g.add(coilGroup);
        this.activePlasmaCoils.push(coilGroup);
      }

      // Twin energy rails & cyan holo sight
      for (const sx of [-0.044, 0.044]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.018, 0.52), brushedSteel);
        rail.position.set(sx, 0.026, -0.36);
        g.add(rail);
      }
      const holoRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.004, 8, 18), cyanTrimMat);
      holoRing.position.set(0, 0.095, -0.22);
      g.add(holoRing);

      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.08, 6, 10), darkPolymer);
      grip.position.set(0, -0.095, 0.045);
      grip.rotation.x = 0.24;
      g.add(grip);

      const trig = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.03, 6, 8), cyanTrimMat);
      trig.position.set(0, -0.055, -0.005);
      trig.rotation.x = 0.28;
      this.activeTrigger = trig;
      g.add(trig);

      g.add(this.buildGlovedHand('right', [0.022, -0.1, 0.065], [0.15, -0.08, 0]));
      g.add(this.buildGlovedHand('left', [-0.052, -0.052, -0.24], [0.06, 0.36, -0.18]));
      return g;
    }

    if (id === 'arcRailgun') {
      // Wonder Weapon: UV-C Arc Railgun — twin accelerator rails around a violet arc, with heat vents that flare per shot
      const chassisMat = new THREE.MeshPhysicalMaterial({
        color: tier >= 2 ? 0x3b0764 : 0x1e1b2e,
        roughness: Math.max(0.06, 0.28 * pap.roughnessScale),
        metalness: Math.min(1, 0.7 + pap.metalnessBoost),
        emissive: papEmissive,
        emissiveIntensity: papIntensity * 0.45,
        clearcoat: pap.clearcoat,
        clearcoatRoughness: pap.clearcoatRoughness,
        iridescence: pap.iridescence,
        iridescenceIOR: pap.iridescenceIOR,
        envMapIntensity: 1.45,
      });
      const arcMat = new THREE.MeshStandardMaterial({
        color: 0xc4b5fd,
        emissive: tier >= 2 ? 0xe879f9 : 0x8b5cf6,
        emissiveIntensity: 2.4,
        roughness: 0.12,
      });
      this.ventMat = new THREE.MeshStandardMaterial({ color: 0x3b0764, emissive: 0xc084fc, emissiveIntensity: 0.4, roughness: 0.4 });

      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.092, 0.2), chassisMat);
      receiver.position.set(0, 0, -0.13);
      // Round breech with a glowing cell, so the back of the gun reads as a machine from the player's eye
      const breech = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.06, 20), brushedSteel);
      breech.rotation.x = Math.PI / 2;
      breech.position.set(0, 0.002, -0.005);
      const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.066, 20), this.ventMat);
      cell.rotation.x = Math.PI / 2;
      cell.position.copy(breech.position);
      g.add(receiver, breech, cell);
      for (const sy of [-0.012, 0.062]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.022, 0.54), chassisMat);
        rail.position.set(0, sy, -0.46);
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.005, 0.5), brushedSteel);
        edge.position.set(0, sy + (sy > 0 ? 0.013 : -0.013), -0.46);
        g.add(rail, edge);
      }
      const arc = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.52, 10), arcMat);
      arc.rotation.x = Math.PI / 2;
      arc.position.set(0, 0.025, -0.46);
      g.add(arc);
      for (let i = 0; i < 4; i++) {
        const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.1, 0.018), brushedSteel);
        clamp.position.set(0, 0.025, -0.27 - i * 0.15);
        const core = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.034, 0.008), arcMat);
        core.position.copy(clamp.position);
        g.add(clamp, core);
      }
      for (const sx of [-0.04, 0.04]) {
        for (let i = 0; i < 4; i++) {
          const vent = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.05, 0.014), this.ventMat);
          vent.position.set(sx, 0.004, -0.06 - i * 0.045);
          vent.rotation.x = 0.35;
          g.add(vent);
        }
      }
      for (const [w, h, x, y] of [[0.044, 0.004, 0, 0.112], [0.004, 0.036, -0.022, 0.095], [0.004, 0.036, 0.022, 0.095]] as const) {
        const sight = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), brushedSteel);
        sight.position.set(x, y, -0.16);
        g.add(sight);
      }

      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.08, 6, 10), darkPolymer);
      grip.position.set(0, -0.095, 0.045);
      grip.rotation.x = 0.24;
      const trig = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.03, 6, 8), arcMat);
      trig.position.set(0, -0.062, -0.005);
      trig.rotation.x = 0.28;
      this.activeTrigger = trig;
      g.add(grip, trig);

      g.add(this.buildGlovedHand('right', [0.022, -0.1, 0.065], [0.15, -0.08, 0]));
      g.add(this.buildGlovedHand('left', [-0.052, -0.066, -0.26], [0.06, 0.36, -0.18]));
      return g;
    }

    if (id === 'peroxideFoamer') {
      // Pressurized Hydrogen Peroxide Foamer with Translucent Fizzy Tank & Wide Foam Diffuser
      const tankMat = new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: tier >= 2 ? 0xe879f9 : 0x38bdf8,
        emissiveIntensity: 0.75,
        roughness: 0.18,
      });
      const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.062, 0.34, 18), tankMat);
      canister.rotation.x = Math.PI / 2;
      canister.position.set(0, -0.01, -0.1);
      g.add(canister);

      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.068, 0.35, 18), translucentShellMat);
      shell.rotation.x = Math.PI / 2;
      shell.position.set(0, -0.01, -0.1);
      g.add(shell);

      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.036, 0.28, 16), brushedSteel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.018, -0.39);
      g.add(barrel);

      const foamBell = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.028, 0.1, 16), darkPolymer);
      foamBell.rotation.x = Math.PI / 2;
      foamBell.position.set(0, 0.018, -0.53);
      g.add(foamBell);

      const fizzRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.062, 0.0065, 8, 18),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: tier >= 2 ? 0xe879f9 : 0x7dd3fc, emissiveIntensity: 1.9 }),
      );
      fizzRing.position.set(0, 0.018, -0.58);
      g.add(fizzRing);

      // Left-flank brass PSI pressure gauge + hooded cyan front sight bead
      const foamGauge = new THREE.Group();
      foamGauge.position.set(-0.046, 0.06, -0.14);
      foamGauge.rotation.y = -Math.PI * 0.32;
      const fmBody = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.012, 16), brassMat);
      fmBody.rotation.x = Math.PI / 2;
      const fmDial = new THREE.Mesh(
        new THREE.CircleGeometry(0.014, 16),
        new THREE.MeshStandardMaterial({ map: this.pressureGaugeTex, roughness: 0.3 }),
      );
      fmDial.position.z = 0.007;
      foamGauge.add(fmBody, fmDial);
      const hood = new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.0024, 6, 12, Math.PI * 1.25), darkPolymer);
      hood.position.set(0, 0.056, -0.49);
      hood.rotation.z = -Math.PI * 0.125;
      const sightBead = new THREE.Mesh(
        new THREE.SphereGeometry(0.004, 6, 6),
        new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 1.4 }),
      );
      sightBead.position.set(0, 0.056, -0.49);
      g.add(foamGauge, hood, sightBead);

      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.075, 6, 10), darkPolymer);
      grip.position.set(0, -0.095, 0.045);
      grip.rotation.x = 0.22;
      g.add(grip);

      const trig = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.03, 6, 8), brassMat);
      trig.position.set(0, -0.055, -0.005);
      trig.rotation.x = 0.28;
      this.activeTrigger = trig;
      g.add(trig);

      g.add(this.buildGlovedHand('right', [0.024, -0.1, 0.065], [0.14, -0.08, 0]));
      g.add(this.buildGlovedHand('left', [-0.052, -0.045, -0.25], [0.06, 0.36, -0.2]));
      return g;
    }

    // Default: Ergonomic Contoured Clinical Isopropyl Spray Bottle (LatheGeometry) + Sculpted Hand
    const bottleProfile = [
      new THREE.Vector2(0.0, -0.11),
      new THREE.Vector2(0.052, -0.11),
      new THREE.Vector2(0.056, -0.092),
      new THREE.Vector2(0.054, -0.025),
      new THREE.Vector2(0.044, 0.025),
      new THREE.Vector2(0.036, 0.065),
      new THREE.Vector2(0.026, 0.095),
      new THREE.Vector2(0.024, 0.115),
    ];
    // Translucent tinted clinical-glass body + tactical wraparound medical label
    const tintedBottleMat = new THREE.MeshStandardMaterial({
      color: 0x164e63,
      roughness: 0.28,
      metalness: 0.12,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const bottle = new THREE.Mesh(new THREE.LatheGeometry(bottleProfile, 24), tintedBottleMat);
    bottle.position.set(0, -0.085, -0.14);
    g.add(bottle);

    const labelWrap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0555, 0.0565, 0.085, 22, 1, true),
      new THREE.MeshStandardMaterial({ map: this.bottleLabelTex, roughness: 0.48, metalness: 0.06 }),
    );
    labelWrap.position.set(0, -0.145, -0.14);
    labelWrap.rotation.y = Math.PI * 0.68;
    g.add(labelWrap);

    // Contoured subtle cyan isopropyl fluid level inside (controlled emissive so zero bloom blowout)
    const liquidProfile = [
      new THREE.Vector2(0.0, -0.104),
      new THREE.Vector2(0.047, -0.104),
      new THREE.Vector2(0.049, -0.025),
      new THREE.Vector2(0.04, 0.022),
      new THREE.Vector2(0.0, 0.022),
    ];
    const liquid = new THREE.Mesh(
      new THREE.LatheGeometry(liquidProfile, 20),
      new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        emissive: tier >= 2 ? 0xd946ef : 0x0369a1,
        emissiveIntensity: 0.42,
        roughness: 0.24,
      }),
    );
    liquid.position.set(0, -0.085, -0.14);
    g.add(liquid);

    // Knurled metallic bottom base cap + braided steel internal siphon tube inside translucent bottle
    const baseCap = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.053, 0.014, 20), brushedSteel);
    baseCap.position.set(0, -0.192, -0.14);
    g.add(baseCap);

    const siphonTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.195, 8), brushedSteel);
    siphonTube.position.set(0.008, -0.088, -0.132);
    siphonTube.rotation.set(0.14, 0, -0.16);
    g.add(siphonTube);

    // Knurled metallic screw collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.031, 0.028, 18), brushedSteel);
    collar.position.set(0, 0.034, -0.14);
    g.add(collar);

    // Sleek contoured ergonomic sprayer shroud (tapered cylinder + curved back hump, no chunky box)
    const shroudMat = new THREE.MeshPhysicalMaterial({
      color: 0x263445,
      roughness: Math.max(0.06, 0.42 * pap.roughnessScale),
      metalness: Math.min(1, 0.28 + pap.metalnessBoost),
      emissive: papEmissive,
      emissiveIntensity: papIntensity * 0.35,
      clearcoat: pap.clearcoat,
      clearcoatRoughness: pap.clearcoatRoughness,
      iridescence: pap.iridescence,
      iridescenceIOR: pap.iridescenceIOR,
      envMapIntensity: 1.45,
    });
    const shroudMain = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.028, 0.165, 16), shroudMat);
    shroudMain.rotation.x = Math.PI / 2;
    shroudMain.scale.set(0.95, 1.0, 1.15);
    shroudMain.position.set(0, 0.068, -0.185);
    g.add(shroudMain);

    const shroudBack = new THREE.Mesh(new THREE.SphereGeometry(0.027, 14, 12), shroudMat);
    shroudBack.scale.set(0.94, 1.08, 1.1);
    shroudBack.position.set(0, 0.064, -0.108);
    g.add(shroudBack);

    // Side-mounted brass/steel PSI pressure gauge facing left-back toward the player
    const gaugeGroup = new THREE.Group();
    gaugeGroup.position.set(-0.028, 0.064, -0.145);
    gaugeGroup.rotation.y = -Math.PI * 0.32;
    const gaugeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 16), brassMat);
    gaugeBody.rotation.x = Math.PI / 2;
    const gaugeDial = new THREE.Mesh(
      new THREE.CircleGeometry(0.0135, 16),
      new THREE.MeshStandardMaterial({ map: this.pressureGaugeTex, roughness: 0.3, metalness: 0.1 }),
    );
    gaugeDial.position.z = 0.0068;
    gaugeGroup.add(gaugeBody, gaugeDial);
    g.add(gaugeGroup);

    // Top picatinny sight rail + notched ribs + dual hooded tritium rear sights + hooded front post
    const picRail = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.007, 0.13), darkPolymer);
    picRail.position.set(0, 0.091, -0.185);
    g.add(picRail);
    for (let r = 0; r < 4; r++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.004, 0.012), brushedSteel);
      slot.position.set(0, 0.095, -0.135 - r * 0.028);
      g.add(slot);
    }

    const rearTritiumMat = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x14b8a6, emissiveIntensity: 1.4 });
    for (const sx of [-0.011, 0.011]) {
      const rearPost = new THREE.Mesh(new THREE.BoxGeometry(0.0055, 0.015, 0.016), darkPolymer);
      rearPost.position.set(sx, 0.101, -0.115);
      const tDot = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 6, 6), rearTritiumMat);
      tDot.position.set(sx, 0.104, -0.106);
      g.add(rearPost, tDot);
    }
    const frontHood = new THREE.Mesh(
      new THREE.TorusGeometry(0.0085, 0.002, 6, 12, Math.PI * 1.25),
      darkPolymer,
    );
    frontHood.position.set(0, 0.098, -0.252);
    frontHood.rotation.z = -Math.PI * 0.125;
    const ironSight = new THREE.Mesh(
      new THREE.SphereGeometry(0.0042, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.2 }),
    );
    ironSight.position.set(0, 0.099, -0.252);
    g.add(frontHood, ironSight);

    // Precision tapered metallic spray barrel + dual-ring stainless atomizer muzzle flange
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.017, 0.095, 14), brushedSteel);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0.07, -0.31);
    g.add(nozzle);

    for (const fz of [-0.352, -0.376]) {
      const flange = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0026, 8, 16), brushedSteel);
      flange.position.set(0, 0.07, fz);
      g.add(flange);
    }
    const nozzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.022, 6), brassMat);
    nozzleTip.rotation.x = Math.PI / 2;
    nozzleTip.position.set(0, 0.07, -0.365);
    g.add(nozzleTip);

    // Ergonomic curved red squeeze trigger + dark-metal trigger guard bow
    const redTrigger = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.0075, 0.056, 6, 8),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38 }),
    );
    redTrigger.position.set(0, 0.016, -0.222);
    redTrigger.rotation.x = 0.28;
    this.activeTrigger = redTrigger;
    const triggerGuard = new THREE.Mesh(
      new THREE.TorusGeometry(0.028, 0.0036, 6, 14, Math.PI * 0.9),
      darkPolymer,
    );
    triggerGuard.rotation.y = Math.PI / 2;
    triggerGuard.rotation.x = Math.PI * 0.55;
    triggerGuard.position.set(0, 0.026, -0.195);
    g.add(redTrigger, triggerGuard);

    // Smooth sculpted nitrile-gloved right hand gripping the tapered bottle neck
    g.add(this.buildGlovedHand('right', [0.026, -0.048, -0.078], [0.16, -0.14, 0.06]));

    return g;
  }
}
