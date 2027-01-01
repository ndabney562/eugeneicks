import type { AmmoModId } from './ammoMods';

export interface TacticalLaserSpec {
  enabled: boolean;
  colorHex: number;
  beamOpacity: number;
  beamRadius: number;
  beamLength: number;
  dotScale: number;
}

export interface SpentShellSpec {
  colorHex: number;
  emissiveHex: number;
  metalness: number;
  roughness: number;
  length: number;
  radius: number;
}

const AMMO_MOD_LASER_COLORS: Record<AmmoModId, number> = {
  cryo: 0x38bdf8,
  shock: 0xa855f7,
  burn: 0xf59e0b,
};

/**
 * Pure tactical laser sight specification by weapon, Pack-a-Punch tier, and Ammo Mod.
 * Pure energy/melee weapons (`defib`) disable the rail laser. The stock spray bottle has no rail either:
 * it only gains a sight once it is Pack-a-Punched or carries an Ammo Mod.
 */
export function getTacticalLaserSpec(
  weaponId: string,
  papTier: number,
  ammoMod?: AmmoModId,
): TacticalLaserSpec {
  if (weaponId === 'defib' || (weaponId === 'squirtBottle' && papTier < 1 && !ammoMod)) {
    return {
      enabled: false,
      colorHex: 0x22c55e,
      beamOpacity: 0,
      beamRadius: 0.002,
      beamLength: 0,
      dotScale: 0,
    };
  }

  let colorHex = 0x22c55e; // Tactical emerald green default
  if (ammoMod && AMMO_MOD_LASER_COLORS[ammoMod] !== undefined) {
    colorHex = AMMO_MOD_LASER_COLORS[ammoMod];
  } else if (papTier >= 2) {
    colorHex = 0xfacc15; // PaP Tier 2 solar gold
  } else if (papTier >= 1) {
    colorHex = 0xf0abfc; // PaP Tier 1 iridescent magenta
  }

  return {
    enabled: true,
    colorHex,
    beamOpacity: papTier >= 1 || ammoMod ? 0.36 : 0.28,
    beamRadius: papTier >= 1 ? 0.0026 : 0.0021,
    beamLength: 6.5,
    dotScale: papTier >= 1 ? 0.045 : 0.036,
  };
}

/**
 * Pure spent cartridge / pressurized capsule ejection spec per weapon.
 * Pure energy/melee tools return `null`, and so does the hand-pumped plastic spray bottle: it has nothing to eject.
 */
export function getSpentShellSpec(weaponId: string, papTier: number): SpentShellSpec | null {
  if (
    weaponId === 'defib' ||
    weaponId === 'uvWand' ||
    weaponId === 'ionizer9000' ||
    weaponId === 'arcRailgun' ||
    weaponId === 'squirtBottle'
  ) {
    return null;
  }

  const emissiveHex = papTier >= 2 ? 0xfacc15 : papTier >= 1 ? 0xe879f9 : 0x000000;

  if (weaponId === 'bleachSoaker') {
    return {
      colorHex: 0xd97706,
      emissiveHex,
      metalness: 0.72,
      roughness: 0.24,
      length: 0.068,
      radius: 0.014,
    };
  }
  if (weaponId === 'gelLauncher') {
    return {
      colorHex: 0x0284c7,
      emissiveHex,
      metalness: 0.65,
      roughness: 0.28,
      length: 0.082,
      radius: 0.02,
    };
  }
  if (weaponId === 'peroxideFoamer') {
    return {
      colorHex: 0x38bdf8,
      emissiveHex,
      metalness: 0.45,
      roughness: 0.22,
      length: 0.056,
      radius: 0.013,
    };
  }
  if (weaponId === 'lysolFogger') {
    return {
      colorHex: 0xca8a04,
      emissiveHex,
      metalness: 0.82,
      roughness: 0.2,
      length: 0.044,
      radius: 0.009,
    };
  }

  // Any other pressurised sprayer: a small mist cartridge
  return {
    colorHex: 0x14b8a6,
    emissiveHex,
    metalness: 0.58,
    roughness: 0.26,
    length: 0.048,
    radius: 0.01,
  };
}

/**
 * Deterministic GTA 6-style Ambulance Bay night storm double-flash lightning intensity in [0, 1].
 * Fires a crisp primary sheet-lightning spike followed by a secondary after-flicker every 16 seconds.
 */
export function computeStormLightning(elapsedSec: number): number {
  const period = 16.0;
  const phase = ((elapsedSec % period) + period) % period;

  // Primary flash: 14.20s .. 14.42s
  if (phase >= 14.2 && phase <= 14.42) {
    const t = (phase - 14.2) / 0.22;
    return Math.sin(t * Math.PI);
  }
  // Secondary after-flicker: 14.54s .. 14.78s
  if (phase >= 14.54 && phase <= 14.78) {
    const t = (phase - 14.54) / 0.24;
    return 0.62 * Math.sin(t * Math.PI);
  }
  return 0;
}

/**
 * Angular rotation speed (rad/s) for clinic ceiling ventilation fans.
 */
export function computeCeilingFanSpeed(powerOn: boolean, bossActive: boolean): number {
  if (!powerOn) return 0.45;
  return bossActive ? 4.4 : 2.6;
}
