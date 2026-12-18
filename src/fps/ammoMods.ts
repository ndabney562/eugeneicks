export type AmmoModId = 'cryo' | 'shock' | 'burn';

export interface AmmoModDef {
  id: AmmoModId;
  label: string;
  shortLabel: string;
  subtitle: string;
  color: number;
  hex: string;
  cost: number;
}

export const AMMO_MOD_COST = 400;

export const AMMO_MODS: Record<AmmoModId, AmmoModDef> = {
  cryo: {
    id: 'cryo',
    label: 'CRYO-MIST',
    shortLabel: 'CRYO',
    subtitle: 'CHILLS & SLOWS HOSTILES (35% FOR 2.5s)',
    color: 0x38bdf8,
    hex: '#38bdf8',
    cost: AMMO_MOD_COST,
  },
  shock: {
    id: 'shock',
    label: 'BIO-SHOCK',
    shortLabel: 'SHOCK',
    subtitle: 'EVERY 3RD HIT CHAINS STUNNING ARC (2 TARGETS)',
    color: 0x22d3ee,
    hex: '#22d3ee',
    cost: AMMO_MOD_COST,
  },
  burn: {
    id: 'burn',
    label: 'CHLORINE BURN',
    shortLabel: 'BURN',
    subtitle: 'IGNITES HOSTILES FOR 14 DPS CORROSIVE BURN (3s)',
    color: 0xf59e0b,
    hex: '#f59e0b',
    cost: AMMO_MOD_COST,
  },
};

const MOD_ORDER: AmmoModId[] = ['cryo', 'shock', 'burn'];

/** Deterministically cycles through the 3 chemical ammo mods so players can choose their favorite. */
export function nextAmmoMod(current?: AmmoModId): AmmoModId {
  if (!current) return MOD_ORDER[0];
  const idx = MOD_ORDER.indexOf(current);
  return MOD_ORDER[(idx + 1) % MOD_ORDER.length];
}

/** Triggers Bio-Shock chain lightning strictly on every 3rd hit. */
export function shouldProcShockChain(hitCounter: number): boolean {
  return hitCounter > 0 && hitCounter % 3 === 0;
}
