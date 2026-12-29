/**
 * Pure Wave 17 combat feel, ADS alignment, critical/headshot feedback,
 * and destructible pressurized medical canister hazard logic.
 * Zero Three.js or DOM dependencies so unit tests run directly in Vitest.
 */

export const ADS_SPREAD_MULT = 0.6;
export const CROUCH_SPREAD_MULT = 0.72;
export const BASE_FOV_DEG = 74;
export const ADS_FOV_DEG = 56;
export const SPRINT_FOV_DEG = 79;

export interface AdsInputState {
  mouseRight: boolean;
  shiftKey: boolean;
  touchAds: boolean;
  gamepadLt: boolean;
  isDowned: boolean;
}

export function computeAdsInputActive(input: AdsInputState): boolean {
  return !input.isDowned && (input.mouseRight || input.shiftKey || input.touchAds || input.gamepadLt);
}

export function computeEffectiveSpreadMult(isAds: boolean, isCrouching: boolean): number {
  if (isAds) return ADS_SPREAD_MULT;
  if (isCrouching) return CROUCH_SPREAD_MULT;
  return 1.0;
}

export function computeTargetFov(isAds: boolean, isSprinting: boolean): number {
  if (isAds) return ADS_FOV_DEG;
  if (isSprinting) return SPRINT_FOV_DEG;
  return BASE_FOV_DEG;
}

export interface ViewmodelPose {
  x: number;
  y: number;
  z: number;
  swayScale: number;
}

const HIP_POSE = { x: 0.25, y: -0.25, z: -0.48 } as const;

const WEAPON_ADS_OFFSETS: Record<string, { x: number; y: number; z: number }> = {
  squirtBottle: { x: 0, y: -0.104, z: -0.34 },
  bleachSoaker: { x: 0, y: -0.112, z: -0.36 },
  gelLauncher: { x: 0, y: -0.11, z: -0.36 },
  peroxideFoamer: { x: 0, y: -0.078, z: -0.38 },
  uvWand: { x: 0, y: -0.118, z: -0.38 },
  ionizer9000: { x: 0, y: -0.118, z: -0.38 },
  arcRailgun: { x: 0, y: -0.128, z: -0.36 },
  lysolFogger: { x: 0, y: -0.145, z: -0.4 },
  defib: { x: 0, y: -0.155, z: -0.4 },
};

export function getWeaponAdsOffsets(weaponId: string): { x: number; y: number; z: number } {
  const off = WEAPON_ADS_OFFSETS[weaponId] ?? WEAPON_ADS_OFFSETS.defib;
  return { x: off.x, y: off.y, z: off.z };
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function computeAdsViewmodelPose(weaponId: string, adsBlend: number): ViewmodelPose {
  const t = clamp01(adsBlend);
  const target = getWeaponAdsOffsets(weaponId);
  return {
    x: HIP_POSE.x + (target.x - HIP_POSE.x) * t,
    y: HIP_POSE.y + (target.y - HIP_POSE.y) * t,
    z: HIP_POSE.z + (target.z - HIP_POSE.z) * t,
    swayScale: 1 - t * 0.65,
  };
}

export function computeAdsLaserBoost(
  baseOpacity: number,
  adsBlend: number,
): { opacity: number; radiusScale: number; lensEmissive: number } {
  const t = clamp01(adsBlend);
  return {
    opacity: Math.min(0.72, baseOpacity * (1 + t * 0.6)),
    radiusScale: 1 + t * 0.22,
    lensEmissive: 2.2 + t * 1.4,
  };
}

export const CRIT_HEADSHOT_MULT = 1.5;

export type DamageNumberKind = 'hit' | 'crit' | 'kill' | 'critKill' | 'blocked';
export type HitmarkerKind = 'hit' | 'crit' | 'kill' | 'critKill';

export function resolveHitFeedbackKind(
  killed: boolean,
  crit: boolean,
  blocked: boolean,
): { hitmarker: HitmarkerKind; dmgKind: DamageNumberKind } {
  const hitmarker: HitmarkerKind = killed && crit ? 'critKill' : killed ? 'kill' : crit ? 'crit' : 'hit';
  const dmgKind: DamageNumberKind = blocked
    ? 'blocked'
    : killed && crit
      ? 'critKill'
      : killed
        ? 'kill'
        : crit
          ? 'crit'
          : 'hit';
  return { hitmarker, dmgKind };
}

export function formatFloatingDamageText(amount: number, kind: DamageNumberKind): string {
  if (kind === 'blocked') return 'ARMOR';
  const rounded = Math.max(1, Math.round(amount));
  if (kind === 'crit' || kind === 'critKill') return `CRIT ${rounded}`;
  return `${rounded}`;
}

export type CanisterKind = 'oxygen' | 'cryo';
export type CanisterRoomId = 'waiting' | 'lab' | 'ambulanceBay';
export type CanisterState = 'intact' | 'leaking' | 'detonated';

export interface CanisterSpec {
  id: string;
  kind: CanisterKind;
  roomId: CanisterRoomId;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  blastRadius: number;
  blastDamage: number;
  cryoSlowDurationSec: number;
  cryoSlowFactor: number;
  shakeAmount: number;
}

export interface CanisterRuntime {
  spec: CanisterSpec;
  state: CanisterState;
  hits: number;
  leakElapsed: number;
}

export const CLINIC_CANISTER_SPECS: readonly CanisterSpec[] = [
  {
    id: 'canister_waiting_o2',
    kind: 'oxygen',
    roomId: 'waiting',
    x: 11.05,
    y: 0,
    z: 18.02,
    radius: 0.42,
    height: 1.28,
    blastRadius: 4.8,
    blastDamage: 240,
    cryoSlowDurationSec: 0,
    cryoSlowFactor: 1.0,
    shakeAmount: 0.28,
  },
  {
    id: 'canister_waiting_cryo',
    kind: 'cryo',
    roomId: 'waiting',
    x: 15.8,
    y: 0,
    z: 19.6,
    radius: 0.42,
    height: 1.28,
    blastRadius: 5.2,
    blastDamage: 185,
    cryoSlowDurationSec: 4.5,
    cryoSlowFactor: 0.42,
    shakeAmount: 0.24,
  },
  {
    id: 'canister_lab_cryo',
    kind: 'cryo',
    roomId: 'lab',
    x: 12.2,
    y: 0,
    z: 13.7,
    radius: 0.42,
    height: 1.28,
    blastRadius: 5.2,
    blastDamage: 185,
    cryoSlowDurationSec: 4.5,
    cryoSlowFactor: 0.42,
    shakeAmount: 0.24,
  },
  {
    id: 'canister_lab_o2',
    kind: 'oxygen',
    roomId: 'lab',
    x: 20.6,
    y: 0,
    z: 13.7,
    radius: 0.42,
    height: 1.28,
    blastRadius: 4.8,
    blastDamage: 240,
    cryoSlowDurationSec: 0,
    cryoSlowFactor: 1.0,
    shakeAmount: 0.28,
  },
  {
    id: 'canister_bay_o2',
    kind: 'oxygen',
    roomId: 'ambulanceBay',
    x: 5.6,
    y: 0,
    z: 29.5,
    radius: 0.42,
    height: 1.28,
    blastRadius: 4.8,
    blastDamage: 240,
    cryoSlowDurationSec: 0,
    cryoSlowFactor: 1.0,
    shakeAmount: 0.28,
  },
  {
    id: 'canister_bay_cryo',
    kind: 'cryo',
    roomId: 'ambulanceBay',
    x: 2.2,
    y: 0,
    z: 33.4,
    radius: 0.42,
    height: 1.28,
    blastRadius: 5.2,
    blastDamage: 185,
    cryoSlowDurationSec: 4.5,
    cryoSlowFactor: 0.42,
    shakeAmount: 0.24,
  },
];

export function createCanisterRuntimes(
  specs: readonly CanisterSpec[] = CLINIC_CANISTER_SPECS,
  floorAt?: (x: number, z: number) => number,
): CanisterRuntime[] {
  return specs.map((spec) => ({
    spec: floorAt ? { ...spec, y: floorAt(spec.x, spec.z) } : spec,
    state: 'intact',
    hits: 0,
    leakElapsed: 0,
  }));
}

/** A rapid-fire sprayer can't detonate a canister before the leak has been seen. */
export const CANISTER_MIN_LEAK_SEC = 0.35;

export function applyCanisterHit(canister: CanisterRuntime): 'ignored' | 'hiss' | 'detonate' {
  if (canister.state === 'detonated') return 'ignored';
  if (canister.state === 'intact') {
    canister.state = 'leaking';
    canister.hits = 1;
    canister.leakElapsed = 0;
    return 'hiss';
  }
  if (canister.leakElapsed < CANISTER_MIN_LEAK_SEC) return 'ignored';
  canister.state = 'detonated';
  canister.hits = 2;
  return 'detonate';
}

/** Player-only boxes for standing tanks. Germs skip them so none can get wedged behind one. */
export function canisterColliders(canisters: readonly CanisterRuntime[]) {
  const half = 0.2;
  return canisters.map(({ spec, state }) => ({
    id: spec.id,
    minX: spec.x - half,
    maxX: spec.x + half,
    minZ: spec.z - half,
    maxZ: spec.z + half,
    active: state !== 'detonated',
    blocksLos: false,
  }));
}

export function respawnCanistersForWave(canisters: CanisterRuntime[]): number {
  let count = 0;
  for (const c of canisters) {
    if (c.state !== 'intact') {
      c.state = 'intact';
      c.hits = 0;
      c.leakElapsed = 0;
      count++;
    }
  }
  return count;
}

export function raycastCanisterCylinder(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  canister: CanisterRuntime,
  extraRadius = 0.14,
): { dist: number; hitX: number; hitY: number; hitZ: number } | null {
  if (canister.state === 'detonated') return null;
  const len = Math.hypot(dx, dy, dz);
  if (len <= 1e-6) return null;
  const ndx = dx / len;
  const ndy = dy / len;
  const ndz = dz / len;

  const { spec } = canister;
  const cx = spec.x;
  const cy = spec.y + spec.height * 0.5;
  const cz = spec.z;

  const proj = (cx - ox) * ndx + (cy - oy) * ndy + (cz - oz) * ndz;
  if (proj < 0.15 || proj > maxDist) return null;

  const hitX = ox + ndx * proj;
  const hitY = oy + ndy * proj;
  const hitZ = oz + ndz * proj;

  if (hitY < spec.y - 0.05 || hitY > spec.y + spec.height + 0.18) return null;
  if (Math.hypot(hitX - cx, hitZ - cz) > spec.radius + extraRadius) return null;

  return { dist: proj, hitX, hitY, hitZ };
}

export function computeRadialBlastFalloff(dist: number, blastRadius: number, maxDamage: number): number {
  if (blastRadius <= 0 || dist > blastRadius) return 0;
  const clampedDist = Math.max(0, dist);
  const coreRadius = blastRadius * 0.35;
  if (clampedDist <= coreRadius) return Math.round(maxDamage);
  const t = (clampedDist - coreRadius) / (blastRadius - coreRadius);
  const factor = 1.0 - t * 0.55;
  return Math.max(1, Math.round(maxDamage * factor));
}

/** Shift aims only while not moving forward; Shift + forward stays sprint. */
export function shiftCountsAsAds(shiftHeld: boolean, forwardIn: number): boolean {
  return shiftHeld && forwardIn <= 0.2;
}

export interface AimRay {
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
}

/** Nearest canister on the aim ray closer than `maxDist` (the first wall or germ). */
export function pickCanisterTarget(
  canisters: CanisterRuntime[],
  ray: AimRay,
  maxDist: number,
): { canister: CanisterRuntime; dist: number } | null {
  let best: { canister: CanisterRuntime; dist: number } | null = null;
  for (const c of canisters) {
    const hit = raycastCanisterCylinder(ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz, maxDist, c);
    if (hit && (!best || hit.dist < best.dist)) best = { canister: c, dist: hit.dist };
  }
  return best;
}

/** Hits every other canister inside the source's blast and returns the ones affected. */
export function blastCanisters(canisters: CanisterRuntime[], source: CanisterRuntime): CanisterRuntime[] {
  return canisters.filter(
    (c) =>
      c !== source &&
      Math.hypot(c.spec.x - source.spec.x, c.spec.z - source.spec.z) <= source.spec.blastRadius &&
      applyCanisterHit(c) !== 'ignored',
  );
}
