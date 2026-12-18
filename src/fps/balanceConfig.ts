export type DifficultyId = 'walkIn' | 'urgent' | 'trauma';

export interface DifficultyBalance {
  label: string;
  baseMaxHp: number;
  germHpMult: number;
  germDmgMult: number;
  germSpeedMult: number;
}

export const DIFFICULTY_BALANCE: Record<DifficultyId, DifficultyBalance> = {
  walkIn: { label: 'WALK-IN', baseMaxHp: 150, germHpMult: 0.72, germDmgMult: 0.65, germSpeedMult: 0.80 },
  urgent: { label: 'URGENT', baseMaxHp: 125, germHpMult: 0.90, germDmgMult: 0.85, germSpeedMult: 0.88 },
  trauma: { label: 'TRAUMA CENTER', baseMaxHp: 100, germHpMult: 1.25, germDmgMult: 1.25, germSpeedMult: 1.04 },
};

export const PLAYER_WALK_SPEED = 4.5;
export const PLAYER_SPRINT_SPEED = 6.2;
export const PLAYER_ADS_SPEED = 3.0;
export const PLAYER_HIT_IFRAMES_SEC = 0.45;
export const REGEN_DELAY_BASE = 2.6;
export const REGEN_DELAY_JUG = 1.9;
export const REGEN_RATE_BASE = 22;
export const REGEN_RATE_JUG = 30;
export const WINDOW_TEAR_INTERVAL_SEC = 1.55;

/** Gentle early-round damage ramp so Round 1-3 feel welcoming instead of punishing. */
export function getEarlyRoundDmgMult(round: number): number {
  if (round <= 2) return 0.72;
  if (round === 3) return 0.85;
  return 1.0;
}

/** Boosts the starter squirt bottle so early rounds feel punchy and responsive. */
export function getStarterWeaponBoost(weaponId: string, round: number): number {
  if (weaponId !== 'squirtBottle') return 1.0;
  return round <= 2 ? 1.85 : 1.55;
}
